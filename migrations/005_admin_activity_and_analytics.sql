-- Admin activity log, per-user "last active", and usage events for the admin analytics.
-- Additive and idempotent: safe to run more than once.

-- When the user last used the app. Updated at sign-in and at most once an hour after that.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

-- Best guess for existing users: sessions last 30 days and their expiry moves forward on
-- every request, so the latest expiry minus 30 days is roughly the last request.
UPDATE public.users u
SET last_seen_at = s.last_seen
FROM (
  SELECT sess ->> 'userId' AS user_id, MAX(expire) - INTERVAL '30 days' AS last_seen
  FROM public.session
  WHERE sess ->> 'userId' IS NOT NULL
  GROUP BY 1
) s
WHERE u.last_seen_at IS NULL
  AND s.user_id = u.id::text
  AND s.last_seen <= NOW();

-- Who changed what in the admin panel. Emails are copied so entries stay readable after
-- either account is deleted.
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES public.users (id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  target_user_id UUID REFERENCES public.users (id) ON DELETE SET NULL,
  target_email TEXT,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx ON public.admin_audit_log (created_at DESC);

-- One row per thing that happened, for the analytics charts:
-- registered, signed_in, active (at most hourly per user), list_created, item_added, item_crossed_off.
-- list_id has no foreign key so counts survive a list being deleted.
CREATE TABLE IF NOT EXISTS public.usage_events (
  id BIGSERIAL PRIMARY KEY,
  type TEXT NOT NULL,
  user_id UUID REFERENCES public.users (id) ON DELETE SET NULL,
  list_id UUID,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS usage_events_type_created_idx ON public.usage_events (type, created_at);
CREATE INDEX IF NOT EXISTS usage_events_created_idx ON public.usage_events (created_at);

-- Backfill from what the database still remembers (only on the first run, while the table is empty).
-- Crossed-off items are purged after 24 hours, so item history before this migration is partial.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.usage_events) THEN
    INSERT INTO public.usage_events (type, user_id, created_at)
    SELECT 'registered', id, created_at FROM public.users;

    INSERT INTO public.usage_events (type, user_id, list_id, created_at)
    SELECT 'list_created', created_by, id, created_at FROM public.grocery_lists;

    INSERT INTO public.usage_events (type, user_id, list_id, detail, created_at)
    SELECT 'item_added', created_by, list_id, category, created_at FROM public.grocery_items;

    INSERT INTO public.usage_events (type, user_id, list_id, detail, created_at)
    SELECT 'item_crossed_off', removed_by, list_id, category, removed_at
    FROM public.grocery_items WHERE removed_at IS NOT NULL;

    INSERT INTO public.usage_events (type, user_id, created_at)
    SELECT 'active', id, last_seen_at FROM public.users WHERE last_seen_at IS NOT NULL;
  END IF;
END $$;
