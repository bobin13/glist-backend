const { pool } = require('../config/db');

// Records something that happened, for the admin analytics. Never throws: a failed write
// is logged and the request carries on, so analytics can't break the app.
// Awaited by callers (rather than fire-and-forget) because serverless hosts may freeze the
// process as soon as the response is sent.
async function record(type, { userId = null, listId = null, detail = null } = {}) {
  try {
    await pool.query(
      'INSERT INTO public.usage_events (type, user_id, list_id, detail) VALUES ($1, $2, $3, $4)',
      [type, userId, listId, detail]
    );
  } catch (error) {
    console.error(`Unable to record usage event "${type}":`, error.message);
  }
}

module.exports = { record };
