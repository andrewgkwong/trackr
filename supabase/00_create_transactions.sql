-- Base table for Trackr. Run the files in this folder in number order on a new
-- Supabase project: 00 creates the transactions table, and 01–04 add security,
-- the daily allowance, spending days and quick-add buttons on top of it.
--
-- This is the table as it was originally made by hand in the Supabase
-- dashboard. The later files add user_id, allowance_date and spent_on, so
-- after running all of them the table matches the live definition.
-- Safe to run on an existing project: it does nothing if the table exists.

CREATE TABLE IF NOT EXISTS public.transactions (
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  title      text        NOT NULL,
  -- Pounds; negative for expenses, positive for allowances and top-ups.
  amount     numeric(12, 2) NOT NULL,
  category   text        NOT NULL,
  type       text        NOT NULL,
  CONSTRAINT transactions_pkey PRIMARY KEY (id),
  CONSTRAINT transactions_type_check CHECK (type IN ('allowance', 'expense', 'manual'))
);
