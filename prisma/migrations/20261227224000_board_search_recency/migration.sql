-- Match the stable search order so frequent prefixes can stop at the page boundary.
CREATE INDEX "Board_updated_at_id_idx" ON "Board" ("updated_at", "id");
