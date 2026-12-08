-- Exact money + quick-add buttons.
-- Run this once in the Supabase SQL Editor (after 03_spending_day.sql).

-- 1. Store amounts as exact decimals (pounds with 2 decimal places) instead of
--    floating point, so £0.10 + £0.20 is exactly £0.30. Existing values are
--    rounded to the nearest penny. Safe to run if the column is already numeric.
ALTER TABLE public.transactions
  ALTER COLUMN amount TYPE numeric(12, 2) USING round(amount::numeric, 2);

-- 2. Quick-add buttons: one tap logs a saved transaction.
--    amount is always positive; type decides the sign when it is logged.
CREATE TABLE IF NOT EXISTS public.quick_transactions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title      text NOT NULL CHECK (length(trim(title)) > 0),
  amount     numeric(12, 2) NOT NULL CHECK (amount > 0),
  type       text NOT NULL CHECK (type IN ('expense', 'manual')),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quick_transactions_user_order
  ON public.quick_transactions (user_id, sort_order, created_at);

ALTER TABLE public.quick_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.quick_transactions FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quick_transactions TO authenticated;

DROP POLICY IF EXISTS "Users manage own quick transactions" ON public.quick_transactions;
CREATE POLICY "Users manage own quick transactions"
  ON public.quick_transactions
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
