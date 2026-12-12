const usersRepository = require('../features/users/users.repository');
const usage = require('../lib/usage');

const LAST_SEEN_RESOLUTION_MS = 60 * 60 * 1000;

// Keeps users.last_seen_at roughly current (at most one write per user per hour) and records
// an "active" usage event each time it moves. Failures are logged, never shown to the user.
async function noteActivity(user) {
  const lastSeen = user.last_seen_at ? new Date(user.last_seen_at).getTime() : 0;
  if (Date.now() - lastSeen < LAST_SEEN_RESOLUTION_MS) return;
  try {
    if (await usersRepository.touchLastSeen(user.id)) await usage.record('active', { userId: user.id });
  } catch (error) {
    console.error('Unable to update last seen:', error.message);
  }
}

// Loads the signed-in user (if any) onto req.user on every request.
// A deleted or disabled account is treated as signed out.
async function loadUser(req, res, next) {
  const userId = req.session?.userId;
  if (!userId) return next();

  const user = await usersRepository.findById(userId);
  if (!user || user.is_disabled) {
    delete req.session.userId;
    return next();
  }

  req.user = user;
  await noteActivity(user);
  return next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in' });
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in' });
  }
  if (!req.user.is_admin) {
    return res.status(403).json({ error: 'Admins only' });
  }
  return next();
}

module.exports = { loadUser, requireAuth, requireAdmin };
