const { pool } = require('../../config/db');
const { guessCategory, itemKey } = require('../../lib/categories');

// Every item comes back with the names of who added / crossed it off.
const ITEM_COLUMNS = `
  i.id, i.list_id, i.name, i.quantity, i.unit, i.category, i.created_at, i.removed_at,
  i.created_by, COALESCE(creator.display_name, creator.email) AS added_by_name,
  i.removed_by, COALESCE(remover.display_name, remover.email) AS removed_by_name`;
const ITEM_JOINS = `
  LEFT JOIN public.users creator ON creator.id = i.created_by
  LEFT JOIN public.users remover ON remover.id = i.removed_by`;

// Items added before sections existed have no category yet; guess one when they're read.
function withCategory(row) {
  if (row && !row.category) row.category = guessCategory(row.name);
  return row;
}

async function findByList(listId) {
  // Crossed-off items are kept for 24 hours, then purged.
  await pool.query(
    `DELETE FROM public.grocery_items
     WHERE list_id = $1 AND removed_at <= NOW() - INTERVAL '24 hours'`,
    [listId]
  );
  const { rows } = await pool.query(
    `SELECT ${ITEM_COLUMNS} FROM public.grocery_items i ${ITEM_JOINS}
     WHERE i.list_id = $1
     ORDER BY i.created_at`,
    [listId]
  );
  return rows.map(withCategory);
}

// The item goes in the section this list last moved an item with the same name to,
// or else the guessed section.
async function create({ listId, name, quantity, unit, createdBy }) {
  const { rows } = await pool.query(
    `WITH i AS (
       INSERT INTO public.grocery_items (list_id, name, quantity, unit, created_by, category)
       VALUES ($1, $2, $3, $4, $5, COALESCE(
         (SELECT category FROM public.list_item_categories WHERE list_id = $1 AND item_key = $6),
         $7
       ))
       RETURNING *
     )
     SELECT ${ITEM_COLUMNS} FROM i ${ITEM_JOINS}`,
    [listId, name, quantity, unit, createdBy, itemKey(name), guessCategory(name)]
  );
  return rows[0];
}

// Moves an item to another section and remembers the choice for items with the same name.
async function updateCategory(listId, itemId, category) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `WITH i AS (
         UPDATE public.grocery_items
         SET category = $3, updated_at = NOW()
         WHERE id = $2 AND list_id = $1
         RETURNING *
       )
       SELECT ${ITEM_COLUMNS} FROM i ${ITEM_JOINS}`,
      [listId, itemId, category]
    );
    const item = rows[0];
    const key = item ? itemKey(item.name) : '';
    if (key) {
      await client.query(
        `INSERT INTO public.list_item_categories (list_id, item_key, category)
         VALUES ($1, $2, $3)
         ON CONFLICT (list_id, item_key) DO UPDATE SET category = EXCLUDED.category, updated_at = NOW()`,
        [listId, key, category]
      );
    }
    await client.query('COMMIT');
    return item || null;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Only matches items on the given list, so a member of one list can't touch another's.
async function markRemoved(listId, itemId, removedBy) {
  const { rows } = await pool.query(
    `WITH i AS (
       UPDATE public.grocery_items
       SET removed_at = COALESCE(removed_at, NOW()),
           removed_by = CASE WHEN removed_at IS NULL THEN $3 ELSE removed_by END,
           updated_at = NOW()
       WHERE id = $2 AND list_id = $1
       RETURNING *
     )
     SELECT ${ITEM_COLUMNS} FROM i ${ITEM_JOINS}`,
    [listId, itemId, removedBy]
  );
  return withCategory(rows[0]) || null;
}

module.exports = { findByList, create, updateCategory, markRemoved };
