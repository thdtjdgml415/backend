-- Run this as a superuser (example: postgres)
-- Adjust user/password to your environment.

-- 1) Create app user (optional if you already have one)
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'steam_app') THEN
    CREATE ROLE steam_app LOGIN PASSWORD 'steam_app_password';
  END IF;
END
$$;

-- 2) Create database
CREATE DATABASE steam_catalog OWNER steam_app;

-- 3) Grant privileges
GRANT ALL PRIVILEGES ON DATABASE steam_catalog TO steam_app;

-- After DB creation, connect to steam_catalog and run:
-- \i migrations/001_catalog.sql
