ALTER TABLE steam_app_details
  ADD COLUMN IF NOT EXISTS screenshots JSONB;
