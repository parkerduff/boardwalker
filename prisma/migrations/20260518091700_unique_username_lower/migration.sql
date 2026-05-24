-- Enforce case-insensitive uniqueness on username at the DB layer.
-- Usernames are stored canonicalized to lowercase, but the previous
-- @@index([username]) only prevented index-scan-level dupes — concurrent
-- PATCH /api/me requests could both pass the application-level findFirst
-- check and write the same name. A unique index on LOWER(username)
-- closes the race; NULL is excluded so users without a handle don't
-- collide.

CREATE UNIQUE INDEX IF NOT EXISTS "User_username_lower_key"
  ON "User" (LOWER(username))
  WHERE username IS NOT NULL;
