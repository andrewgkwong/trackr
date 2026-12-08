-- Spending days: a "day" runs from day_start_hour (default 04:00) UK time to the
-- same time the next morning, so anything logged just after midnight still
-- counts towards the evening before. Every transaction stores the day it
-- belongs to in spent_on, which can also be set by hand to back-date it.
-- Run this once in the Supabase SQL Editor (after 02_allowance.sql).

-- 1. Hour the spending day rolls over (0 = midnight).
ALTER TABLE public.allowance_settings
  ADD COLUMN IF NOT EXISTS day_start_hour smallint NOT NULL DEFAULT 4
    CHECK (day_start_hour BETWEEN 0 AND 12);

-- 2. The spending day for a user right now. Computed as "UK date of
--    (now - day_start_hour hours)", which is what the dashboard does too.
CREATE OR REPLACE FUNCTION public.current_spending_day(p_user_id uuid DEFAULT auth.uid())
RETURNS date
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT ((now() - make_interval(hours => coalesce(
            (SELECT day_start_hour FROM public.allowance_settings WHERE user_id = p_user_id),
            4)))
          AT TIME ZONE 'Europe/London')::date;
$$;

-- 3. Which day each transaction counts towards.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS spent_on date;

-- Backfill: allowances keep their allowance day; everything else uses the
-- 4am rule, so past entries logged between midnight and 4am move to the
-- evening before.
UPDATE public.transactions
SET spent_on = coalesce(
      allowance_date,
      ((created_at - interval '4 hours') AT TIME ZONE 'Europe/London')::date)
WHERE spent_on IS NULL;

ALTER TABLE public.transactions
  ALTER COLUMN spent_on SET DEFAULT ((now() - interval '4 hours') AT TIME ZONE 'Europe/London')::date,
  ALTER COLUMN spent_on SET NOT NULL;

CREATE INDEX IF NOT EXISTS transactions_user_spent_on
  ON public.transactions (user_id, spent_on DESC, created_at DESC);

-- 4. The allowance follows spending days too (today's £40 arrives at 04:00,
--    not midnight) and records spent_on.
CREATE OR REPLACE FUNCTION public.ensure_allowance(p_user_id uuid DEFAULT auth.uid())
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_today    date;
  v_settings public.allowance_settings%ROWTYPE;
  v_last     date;
  v_start    date;
  v_added    integer;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'ensure_allowance: no user';
  END IF;

  INSERT INTO public.allowance_settings (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_settings FROM public.allowance_settings WHERE user_id = p_user_id;
  IF v_settings.paused THEN
    RETURN 0;
  END IF;

  v_today := public.current_spending_day(p_user_id);

  SELECT max(allowance_date) INTO v_last
  FROM public.transactions
  WHERE user_id = p_user_id AND type = 'allowance';

  -- greatest() ignores NULL, so with no previous allowance we start at resume_from.
  v_start := greatest(v_last + 1, v_settings.resume_from);

  INSERT INTO public.transactions
    (title, amount, category, type, user_id, allowance_date, spent_on, created_at)
  SELECT 'Daily Allowance',
         v_settings.daily_amount,
         'Allowance',
         'allowance',
         p_user_id,
         d::date,
         d::date,
         CASE WHEN d::date = v_today THEN now()
              ELSE ((d::date::timestamp + make_interval(hours => v_settings.day_start_hour))
                    AT TIME ZONE 'Europe/London') END
  FROM generate_series(v_start::timestamp, v_today::timestamp, interval '1 day') AS d
  ON CONFLICT (user_id, allowance_date) WHERE type = 'allowance' DO NOTHING;

  GET DIAGNOSTICS v_added = ROW_COUNT;
  RETURN v_added;
END;
$$;

-- 5. Resuming starts from the current spending day.
CREATE OR REPLACE FUNCTION public.set_allowance_paused(p_paused boolean)
RETURNS public.allowance_settings
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_row public.allowance_settings;
BEGIN
  INSERT INTO public.allowance_settings AS s (user_id, paused)
  VALUES (auth.uid(), p_paused)
  ON CONFLICT (user_id) DO UPDATE
    SET paused      = excluded.paused,
        resume_from = CASE
                        WHEN s.paused AND NOT excluded.paused
                          THEN public.current_spending_day(auth.uid())
                        ELSE s.resume_from
                      END,
        updated_at  = now()
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.current_spending_day(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_spending_day(uuid) TO authenticated, service_role;
