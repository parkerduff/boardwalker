-- Recent tiles and reverse board membership lookups.
CREATE INDEX "Tile_owner_id_deleted_at_created_at_idx" ON "Tile" ("owner_id", "deleted_at", "created_at");
CREATE INDEX "BoardTile_tile_id_idx" ON "BoardTile" ("tile_id");

-- Broad searches can stop at the page limit; selective searches can use the vectors.
CREATE INDEX "Tile_created_at_id_idx" ON "Tile" ("created_at", "id");
CREATE INDEX "Tile_search_vector_idx" ON "Tile" USING GIN ("search_vector");
CREATE INDEX "Board_search_vector_idx" ON "Board" USING GIN ("search_vector");
