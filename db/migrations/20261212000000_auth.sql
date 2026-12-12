-- Sign-in for plain Postgres (Neon), in place of Supabase Auth.
-- The API server checks passwords and tokens, then runs each request as the role `authenticated`
-- with the user's id in `request.user_id`. auth.uid() reads it, so every rule below works unchanged.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;
-- The API connects as the database owner and switches to `authenticated` for each request.
GRANT authenticated TO CURRENT_USER;

CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO authenticated;

CREATE TABLE auth.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  -- scrypt$<salt>$<hash>, written by the API. Never readable by `authenticated`.
  password_hash TEXT NOT NULL,
  raw_user_meta_data JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
REVOKE ALL ON auth.users FROM PUBLIC, anon, authenticated;

CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.user_id', true), '')::uuid
$$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
