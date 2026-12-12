const { pool } = require('../../config/db');
const usersRepository = require('../users/users.repository');

const ADMIN_COLUMNS = 'u.id, u.email, u.display_name, u.is_admin, u.is_disabled, u.created_at, u.last_seen_at';
const INACTIVE_AFTER = "INTERVAL '90 days'";

class AdminError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// What the admin panel sees for a user: the public fields plus when they were last active.
function toAdminUser(row) {
  return { ...usersRepository.toPublicUser(row), last_seen_at: row.last_seen_at || null };
}

// ---------------------------------------------------------------------------
// Overview and user search
// ---------------------------------------------------------------------------

async function getSystemStats() {
  const { rows: [stats] } = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM public.users)::int AS users,
       (SELECT COUNT(*) FROM public.users WHERE is_admin)::int AS admins,
       (SELECT COUNT(*) FROM public.users WHERE is_disabled)::int AS disabled_users,
       (SELECT COUNT(*) FROM public.users WHERE created_at > NOW() - INTERVAL '7 days')::int AS new_users_7d,
       (SELECT COUNT(*) FROM public.grocery_lists)::int AS lists,
       (SELECT COUNT(*) FROM (
          SELECT list_id FROM public.list_members GROUP BY list_id HAVING COUNT(*) > 1
        ) shared)::int AS shared_lists,
       (SELECT COUNT(*) FROM public.grocery_items WHERE removed_at IS NULL)::int AS open_items,
       (SELECT COUNT(DISTINCT user_id) FROM public.usage_events
         WHERE created_at > NOW() - INTERVAL '1 day')::int AS active_1d,
       (SELECT COUNT(DISTINCT user_id) FROM public.usage_events
         WHERE created_at > NOW() - INTERVAL '7 days')::int AS active_7d,
       (SELECT COUNT(DISTINCT user_id) FROM public.usage_events
         WHERE created_at > NOW() - INTERVAL '30 days')::int AS active_30d`
  );
  return stats;
}

const USER_FILTERS = {
  all: 'TRUE',
  admins: 'u.is_admin',
  disabled: 'u.is_disabled',
  active: 'NOT u.is_disabled',
  inactive: `(u.last_seen_at IS NULL OR u.last_seen_at < NOW() - ${INACTIVE_AFTER})`
};

// `search` matches name or email (case-insensitive, partial).
// Returns one page of users plus the total number of matches.
async function searchUsers({ search: term = '', filter = 'all', limit = 25, offset = 0 }) {
  // Escape LIKE wildcards so "%" or "_" in the search box match literally.
  const pattern = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const where = `WHERE ${USER_FILTERS[filter] || USER_FILTERS.all}
       AND ($1 = '%%' OR u.email ILIKE $1 OR u.display_name ILIKE $1)`;

  const [{ rows }, { rows: [{ total }] }] = await Promise.all([
    pool.query(
      `SELECT ${ADMIN_COLUMNS},
              COUNT(m.list_id) FILTER (WHERE m.role = 'owner')::int AS owned_list_count,
              COUNT(m.list_id) FILTER (WHERE m.role <> 'owner')::int AS shared_list_count
       FROM public.users u
       LEFT JOIN public.list_members m ON m.user_id = u.id
       ${where}
       GROUP BY u.id
       ORDER BY u.created_at
       LIMIT $2 OFFSET $3`,
      [pattern, limit, offset]
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM public.users u ${where}`, [pattern])
  ]);

  return {
    total,
    users: rows.map((row) => ({
      ...toAdminUser(row),
      owned_list_count: row.owned_list_count,
      shared_list_count: row.shared_list_count
    }))
  };
}

// ---------------------------------------------------------------------------
// Changes (each one guarded and written to the activity log in the same transaction)
// ---------------------------------------------------------------------------

async function runInTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function logAction(client, actor, target, action, details = {}) {
  return client.query(
    `INSERT INTO public.admin_audit_log (actor_id, actor_email, target_user_id, target_email, action, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [actor.id, actor.email, target?.id || null, target?.email || null, action, details]
  );
}

// Every admin change starts here. It locks the active admin rows (always in id order, so two
// admins acting at once queue up instead of deadlocking), then checks the person making the
// change is still an active admin: if another admin removed their access a moment ago,
// their in-flight request is refused rather than applied. Returns the active admin ids.
async function lockAdmins(client, actor) {
  const { rows } = await client.query(
    'SELECT id FROM public.users WHERE is_admin AND NOT is_disabled ORDER BY id FOR UPDATE'
  );
  const adminIds = rows.map((row) => row.id);
  if (!adminIds.includes(actor.id)) throw new AdminError('Admins only', 403);
  return adminIds;
}

// Refuses a change that would leave Glist with no active admin.
function ensureAnotherActiveAdmin(adminIds, targetId) {
  if (!adminIds.some((id) => id !== targetId)) {
    throw new AdminError('Glist needs at least one active admin. Make someone else an admin first.', 409);
  }
}

// Applies an admin's edit to a user. `fields` may hold display_name, email, is_admin,
// is_disabled and password_hash. Returns the updated user, or null if they don't exist.
async function updateUser(actor, userId, fields) {
  return runInTransaction(async (client) => {
    const adminIds = await lockAdmins(client, actor);
    const { rows: [before] } = await client.query(
      `SELECT ${ADMIN_COLUMNS} FROM public.users u WHERE u.id = $1 FOR UPDATE`,
      [userId]
    );
    if (!before) return null;

    const losesAdmin = before.is_admin && !before.is_disabled
      && (fields.is_admin === false || fields.is_disabled === true);
    if (losesAdmin) ensureAnotherActiveAdmin(adminIds, userId);

    const columns = Object.keys(fields);
    if (columns.length === 0) return before;
    const assignments = columns.map((column, index) => `${column} = $${index + 2}`);
    const { rows: [after] } = await client.query(
      `UPDATE public.users u SET ${assignments.join(', ')}, updated_at = NOW()
       WHERE u.id = $1
       RETURNING ${ADMIN_COLUMNS}`,
      [userId, ...columns.map((column) => fields[column])]
    );

    // One activity entry per real change.
    const target = { id: after.id, email: after.email };
    const changed = (field) => fields[field] !== undefined && fields[field] !== before[field];
    if (changed('is_admin')) await logAction(client, actor, target, after.is_admin ? 'admin_granted' : 'admin_revoked');
    if (changed('is_disabled')) await logAction(client, actor, target, after.is_disabled ? 'user_disabled' : 'user_enabled');
    if (fields.password_hash) await logAction(client, actor, target, 'password_reset');
    const detailChanges = {};
    ['display_name', 'email'].forEach((field) => {
      if (changed(field)) detailChanges[field] = { from: before[field], to: after[field] };
    });
    if (Object.keys(detailChanges).length > 0) {
      await logAction(client, actor, target, 'details_changed', detailChanges);
    }

    // Sign the user out everywhere after an admin disables them or resets their password.
    const disabledNow = changed('is_disabled') && after.is_disabled;
    if (actor.id !== userId && (disabledNow || fields.password_hash)) {
      await usersRepository.deleteSessions(userId, client);
    }
    return after;
  });
}

// What deleting a user would do to their lists. Lists they own go to the longest-standing
// editor (or, failing that, viewer); lists nobody else is on are deleted.
async function previewDelete(userId, client = pool) {
  const { rows: [user] } = await client.query(`SELECT ${ADMIN_COLUMNS} FROM public.users u WHERE u.id = $1`, [userId]);
  if (!user) return null;

  const { rows } = await client.query(
    `SELECT l.id, l.name,
            (SELECT COUNT(*) FROM public.list_members x WHERE x.list_id = l.id)::int AS member_count,
            (SELECT COUNT(*) FROM public.grocery_items i WHERE i.list_id = l.id AND i.removed_at IS NULL)::int AS open_items,
            heir.user_id AS heir_id,
            COALESCE(heir_user.display_name, heir_user.email) AS heir_name
     FROM public.list_members m
     JOIN public.grocery_lists l ON l.id = m.list_id
     LEFT JOIN LATERAL (
       SELECT user_id FROM public.list_members h
       WHERE h.list_id = l.id AND h.user_id <> $1
       ORDER BY (h.role = 'editor') DESC, h.joined_at
       LIMIT 1
     ) heir ON TRUE
     LEFT JOIN public.users heir_user ON heir_user.id = heir.user_id
     WHERE m.user_id = $1 AND m.role = 'owner'
     ORDER BY l.name`,
    [userId]
  );

  return {
    user: toAdminUser(user),
    handed_over: rows.filter((row) => row.heir_id)
      .map((row) => ({ id: row.id, name: row.name, to_user_id: row.heir_id, to_name: row.heir_name, member_count: row.member_count })),
    deleted: rows.filter((row) => !row.heir_id)
      .map((row) => ({ id: row.id, name: row.name, open_items: row.open_items }))
  };
}

// Deletes a user, handing over or deleting their lists as previewDelete describes.
// Returns that summary, or null if the user doesn't exist.
async function deleteUser(actor, userId) {
  return runInTransaction(async (client) => {
    const adminIds = await lockAdmins(client, actor);
    const plan = await previewDelete(userId, client);
    if (!plan) return null;
    if (plan.user.is_admin && !plan.user.is_disabled) ensureAnotherActiveAdmin(adminIds, userId);

    for (const list of plan.handed_over) {
      await client.query(
        `UPDATE public.list_members SET role = 'owner' WHERE list_id = $1 AND user_id = $2`,
        [list.id, list.to_user_id]
      );
      await client.query(
        'UPDATE public.grocery_lists SET created_by = $2, updated_at = NOW() WHERE id = $1',
        [list.id, list.to_user_id]
      );
    }
    for (const list of plan.deleted) {
      await client.query('DELETE FROM public.grocery_lists WHERE id = $1', [list.id]);
    }

    // Lists the user created but no longer owns (ownership is tracked in list_members).
    await client.query(
      `UPDATE public.grocery_lists l
       SET created_by = m.user_id, updated_at = NOW()
       FROM public.list_members m
       WHERE l.created_by = $1 AND m.list_id = l.id AND m.role = 'owner'`,
      [userId]
    );

    await usersRepository.deleteSessions(userId, client);
    await client.query('DELETE FROM public.users WHERE id = $1', [userId]);
    await logAction(client, actor, { id: null, email: plan.user.email }, 'user_deleted', {
      lists_handed_over: plan.handed_over.map((list) => ({ name: list.name, to: list.to_name })),
      lists_deleted: plan.deleted.map((list) => list.name)
    });
    return plan;
  });
}

// ---------------------------------------------------------------------------
// Activity log and analytics
// ---------------------------------------------------------------------------

// Newest first. `hasMore` says whether another page exists.
async function listActivity({ limit = 20, offset = 0 }) {
  const { rows } = await pool.query(
    `SELECT id, actor_id, actor_email, target_user_id, target_email, action, details, created_at
     FROM public.admin_audit_log
     ORDER BY created_at DESC, id DESC
     LIMIT $1 OFFSET $2`,
    [limit + 1, offset]
  );
  return { entries: rows.slice(0, limit), hasMore: rows.length > limit };
}

const ACTIVE_EVENT_TYPES = ['active', 'signed_in', 'registered', 'list_created', 'item_added', 'item_crossed_off'];

// Usage over the last `days` (7, 30 or 90) in the admin's time zone: one bucket per day,
// or per week for 90 days. Buckets with nothing in them are included as zeros.
async function getAnalytics({ days, timeZone }) {
  const unit = days > 31 ? 'week' : 'day';
  const bucketCount = unit === 'week' ? Math.ceil(days / 7) : days;

  const { rows: series } = await pool.query(
    `WITH buckets AS (
       SELECT generate_series(
         date_trunc('${unit}', NOW() AT TIME ZONE $1) - ($2::int - 1) * INTERVAL '1 ${unit}',
         date_trunc('${unit}', NOW() AT TIME ZONE $1),
         INTERVAL '1 ${unit}'
       ) AS start
     ),
     events AS (
       SELECT type, user_id, date_trunc('${unit}', created_at AT TIME ZONE $1) AS bucket
       FROM public.usage_events
       WHERE created_at >= (SELECT MIN(start) FROM buckets) AT TIME ZONE $1
     )
     SELECT to_char(b.start, 'YYYY-MM-DD') AS start,
            COUNT(DISTINCT e.user_id) FILTER (WHERE e.type = ANY($3))::int AS active_users,
            COUNT(*) FILTER (WHERE e.type = 'registered')::int AS signups,
            COUNT(*) FILTER (WHERE e.type = 'item_added')::int AS items_added,
            COUNT(*) FILTER (WHERE e.type = 'item_crossed_off')::int AS items_crossed_off,
            COUNT(*) FILTER (WHERE e.type = 'list_created')::int AS lists_created
     FROM buckets b
     LEFT JOIN events e ON e.bucket = b.start
     GROUP BY b.start
     ORDER BY b.start`,
    [timeZone, bucketCount, ACTIVE_EVENT_TYPES]
  );

  const from = `${series[0].start}`;
  const { rows: [totals] } = await pool.query(
    `SELECT COUNT(DISTINCT user_id) FILTER (WHERE type = ANY($3))::int AS active_users,
            COUNT(*) FILTER (WHERE type = 'registered')::int AS signups,
            COUNT(*) FILTER (WHERE type = 'item_added')::int AS items_added,
            COUNT(*) FILTER (WHERE type = 'item_crossed_off')::int AS items_crossed_off,
            COUNT(*) FILTER (WHERE type = 'list_created')::int AS lists_created
     FROM public.usage_events
     WHERE created_at >= $2::timestamp AT TIME ZONE $1`,
    [timeZone, from, ACTIVE_EVENT_TYPES]
  );

  const { rows: sections } = await pool.query(
    `SELECT COALESCE(detail, 'unknown') AS category, COUNT(*)::int AS items
     FROM public.usage_events
     WHERE type = 'item_added' AND created_at >= $2::timestamp AT TIME ZONE $1
     GROUP BY 1
     ORDER BY 2 DESC`,
    [timeZone, from]
  );

  return { unit, from, series, totals, sections };
}

module.exports = {
  AdminError,
  getSystemStats,
  searchUsers,
  updateUser,
  previewDelete,
  deleteUser,
  listActivity,
  getAnalytics
};
