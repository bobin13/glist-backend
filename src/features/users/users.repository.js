const { pool } = require('../../config/db');

const PUBLIC_COLUMNS = 'id, email, display_name, is_admin, is_disabled, created_at, updated_at, last_seen_at';

// Shape sent to the browser. Never includes password_hash.
function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    display_name: user.display_name,
    is_admin: user.is_admin,
    is_disabled: user.is_disabled,
    created_at: user.created_at
  };
}

async function findById(id) {
  const { rows } = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM public.users WHERE id = $1`, [id]);
  return rows[0] || null;
}

async function findByEmailWithPassword(email) {
  const { rows } = await pool.query(
    `SELECT ${PUBLIC_COLUMNS}, password_hash FROM public.users WHERE lower(email) = lower($1)`,
    [email]
  );
  return rows[0] || null;
}

async function findPasswordHash(id) {
  const { rows } = await pool.query('SELECT password_hash FROM public.users WHERE id = $1', [id]);
  return rows[0]?.password_hash || null;
}

async function create({ email, passwordHash, displayName }) {
  const { rows } = await pool.query(
    `INSERT INTO public.users (email, password_hash, display_name)
     VALUES ($1, $2, $3)
     RETURNING ${PUBLIC_COLUMNS}`,
    [email, passwordHash, displayName]
  );
  return rows[0];
}

// `fields` keys are trusted column names chosen by callers, never user input.
async function update(id, fields) {
  const columns = Object.keys(fields);
  if (columns.length === 0) return findById(id);

  const assignments = columns.map((column, index) => `${column} = $${index + 2}`);
  const { rows } = await pool.query(
    `UPDATE public.users
     SET ${assignments.join(', ')}, updated_at = NOW()
     WHERE id = $1
     RETURNING ${PUBLIC_COLUMNS}`,
    [id, ...columns.map((column) => fields[column])]
  );
  return rows[0] || null;
}

// Marks the user as active now, at most once an hour. Returns true when it wrote,
// so callers can record one "active" usage event per user per hour.
async function touchLastSeen(id) {
  const { rowCount } = await pool.query(
    `UPDATE public.users SET last_seen_at = NOW()
     WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < NOW() - INTERVAL '1 hour')`,
    [id]
  );
  return rowCount > 0;
}

// Logs a user out everywhere (used after disabling, password resets and deletion).
async function deleteSessions(userId, client = pool) {
  await client.query(`DELETE FROM public.session WHERE sess ->> 'userId' = $1`, [userId]);
}

module.exports = {
  toPublicUser,
  findById,
  findByEmailWithPassword,
  findPasswordHash,
  create,
  update,
  touchLastSeen,
  deleteSessions
};
