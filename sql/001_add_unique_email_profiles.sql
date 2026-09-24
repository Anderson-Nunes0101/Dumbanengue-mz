-- Add UNIQUE constraint on profiles.email
-- Run this in Supabase SQL editor (or your Postgres client).

-- 1) Find duplicate emails (if any) before adding constraint
-- SELECT email, count(*) FROM profiles GROUP BY email HAVING count(*) > 1;

-- 2) If duplicates exist, resolve them (delete/merge) before proceeding.

-- 3) Add unique constraint
ALTER TABLE public.profiles
ADD CONSTRAINT profiles_email_unique UNIQUE (email);

-- NOTE: If your project uses auth.users.email (Supabase Auth) as the source-of-truth,
-- ensure sync between auth.users and profiles. In many setups profiles.email mirrors auth user email.
