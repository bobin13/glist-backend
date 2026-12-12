const adminRepository = require('./admin.repository');
const authService = require('../auth/auth.service');
const validate = require('../../lib/validate');

const USER_FILTERS = ['all', 'admins', 'disabled', 'active', 'inactive'];
const MAX_PAGE_SIZE = 100;
const ANALYTICS_RANGES = [7, 30, 90];

function pageParams(query, defaultLimit) {
  return {
    limit: Math.min(Math.max(Number.parseInt(query.limit, 10) || defaultLimit, 1), MAX_PAGE_SIZE),
    offset: Math.max(Number.parseInt(query.offset, 10) || 0, 0)
  };
}

function isTimeZone(value) {
  if (typeof value !== 'string' || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value }); // eslint-disable-line no-new
    return true;
  } catch {
    return false;
  }
}

async function getStats(req, res) {
  return res.json({ stats: await adminRepository.getSystemStats() });
}

// GET /api/admin/users?search=ali&filter=admins&limit=25&offset=0
async function listUsers(req, res) {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  const filter = USER_FILTERS.includes(req.query.filter) ? req.query.filter : 'all';
  const { limit, offset } = pageParams(req.query, 25);

  const { users, total } = await adminRepository.searchUsers({ search, filter, limit, offset });
  return res.json({ users, total, limit, offset });
}

async function updateUser(req, res) {
  const { userId } = req.params;
  if (!validate.isUuid(userId)) {
    return res.status(404).json({ error: 'User not found' });
  }

  const isSelf = userId === req.user.id;
  const { display_name, email, is_admin, is_disabled, password } = req.body || {};
  const fields = {};

  if (display_name !== undefined) fields.display_name = validate.name(display_name, 'Name', 50);
  if (email !== undefined) fields.email = validate.email(email);
  if (is_admin !== undefined) fields.is_admin = validate.boolean(is_admin, 'is_admin');
  if (is_disabled !== undefined) fields.is_disabled = validate.boolean(is_disabled, 'is_disabled');
  if (password !== undefined) {
    fields.password_hash = await authService.hashPassword(validate.password(password));
  }

  // Guard against locking yourself out of the admin panel.
  if (isSelf && fields.is_admin === false) {
    return res.status(400).json({ error: 'You can\'t remove your own admin access' });
  }
  if (isSelf && fields.is_disabled === true) {
    return res.status(400).json({ error: 'You can\'t disable your own account' });
  }

  let user;
  try {
    user = await adminRepository.updateUser(req.user, userId, fields);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'Another account already uses that email' });
    }
    throw error;
  }
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }
  return res.json({ user });
}

// GET /api/admin/users/:userId/delete-preview: which lists a delete would hand over or remove.
async function previewDeleteUser(req, res) {
  const preview = validate.isUuid(req.params.userId)
    ? await adminRepository.previewDelete(req.params.userId)
    : null;
  if (!preview) {
    return res.status(404).json({ error: 'User not found' });
  }
  return res.json(preview);
}

async function deleteUser(req, res) {
  const { userId } = req.params;
  if (userId === req.user.id) {
    return res.status(400).json({ error: 'You can\'t delete your own account from the admin panel' });
  }

  const result = validate.isUuid(userId) ? await adminRepository.deleteUser(req.user, userId) : null;
  if (!result) {
    return res.status(404).json({ error: 'User not found' });
  }
  return res.json(result);
}

// GET /api/admin/activity?limit=20&offset=0
async function listActivity(req, res) {
  const { limit, offset } = pageParams(req.query, 20);
  const { entries, hasMore } = await adminRepository.listActivity({ limit, offset });
  return res.json({ entries, has_more: hasMore, limit, offset });
}

// GET /api/admin/analytics?days=30&tz=America/Toronto
async function getAnalytics(req, res) {
  const days = Number.parseInt(req.query.days, 10);
  if (!ANALYTICS_RANGES.includes(days)) {
    return res.status(400).json({ error: `days must be one of ${ANALYTICS_RANGES.join(', ')}` });
  }
  const timeZone = req.query.tz === undefined ? 'UTC' : req.query.tz;
  if (!isTimeZone(timeZone)) {
    return res.status(400).json({ error: 'Unknown time zone' });
  }
  return res.json({ days, time_zone: timeZone, ...await adminRepository.getAnalytics({ days, timeZone }) });
}

module.exports = {
  getStats,
  listUsers,
  updateUser,
  previewDeleteUser,
  deleteUser,
  listActivity,
  getAnalytics
};
