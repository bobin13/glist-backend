-- Grocery sections (produce, pantry, meat, ...) for grouping a list.
-- Additive and idempotent: safe to run more than once.

-- The item's section. NULL on items added before this migration; the API guesses one for them.
-- Allowed values are checked in the API (src/lib/categories.js) so sections can change without a migration.
ALTER TABLE public.grocery_items
  ADD COLUMN IF NOT EXISTS category TEXT;

-- Where a list's members moved an item, so the next item with the same name lands there too.
-- item_key is the normalized name (see itemKey in src/lib/categories.js).
CREATE TABLE IF NOT EXISTS public.list_item_categories (
  list_id UUID NOT NULL REFERENCES public.grocery_lists (id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  category TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (list_id, item_key)
);
