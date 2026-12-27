ALTER TABLE "BoardTile" ADD COLUMN "is_cover" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "BoardTile_one_cover" ON "BoardTile" ("board_id") WHERE "is_cover";
