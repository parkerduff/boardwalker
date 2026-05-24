-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "username" TEXT,
    "storage_used" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllowedEmail" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "created_by" UUID,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AllowedEmail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tile" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "source_url" TEXT,
    "title" TEXT,
    "caption" TEXT,
    "notes" VARCHAR(2000),
    "metadata" JSONB,
    "deleted_at" TIMESTAMP(3),
    "purge_pending" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "search_vector" tsvector GENERATED ALWAYS AS (setweight(to_tsvector('english'::regconfig, COALESCE(title, ''::text)), 'A'::"char") || setweight(to_tsvector('english'::regconfig, COALESCE(caption, ''::text)), 'B'::"char")) STORED,
    "visibility" TEXT NOT NULL DEFAULT 'private',
    "cover_media_id" UUID,

    CONSTRAINT "Tile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'image',
    "image_hash" VARCHAR(64),
    "image_sizes" JSONB NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes_original" BIGINT NOT NULL,
    "bytes_thumbnail" BIGINT NOT NULL,
    "bytes_display" BIGINT,
    "signed_urls" JSONB,
    "signed_urls_expire_at" TIMESTAMP(3),
    "purge_pending" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TileMedia" (
    "id" UUID NOT NULL,
    "tile_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TileMedia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Board" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'private',
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "search_vector" tsvector GENERATED ALWAYS AS (setweight(to_tsvector('english'::regconfig, COALESCE(name, ''::text)), 'A'::"char") || setweight(to_tsvector('english'::regconfig, COALESCE(description, ''::text)), 'B'::"char")) STORED,

    CONSTRAINT "Board_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardShareLink" (
    "id" UUID NOT NULL,
    "board_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(100),
    "token_prefix" VARCHAR(12) NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "BoardShareLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardTile" (
    "board_id" UUID NOT NULL,
    "tile_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardTile_pkey" PRIMARY KEY ("board_id","tile_id")
);

-- CreateTable
CREATE TABLE "BoardViewer" (
    "board_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "invited_by" UUID NOT NULL,
    "invited_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardViewer_pkey" PRIMARY KEY ("board_id","user_id")
);

-- CreateTable
CREATE TABLE "TileBookmark" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "tile_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TileBookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardBookmark" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "board_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardBookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserBookmark" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "bookmarked_user_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserBookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "key_prefix" VARCHAR(12) NOT NULL,
    "key_hash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scopes" TEXT[] DEFAULT ARRAY['boards:read', 'boards:write', 'tiles:read', 'tiles:write', 'search:read']::TEXT[],

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_username_idx" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "AllowedEmail_email_key" ON "AllowedEmail"("email");

-- CreateIndex
CREATE INDEX "Tile_owner_id_idx" ON "Tile"("owner_id");

-- CreateIndex
CREATE INDEX "Tile_deleted_at_idx" ON "Tile"("deleted_at");

-- CreateIndex
CREATE INDEX "MediaAsset_owner_id_idx" ON "MediaAsset"("owner_id");

-- CreateIndex
CREATE INDEX "MediaAsset_purge_pending_idx" ON "MediaAsset"("purge_pending");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_owner_id_image_hash_key" ON "MediaAsset"("owner_id", "image_hash");

-- CreateIndex
CREATE INDEX "TileMedia_asset_id_idx" ON "TileMedia"("asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "TileMedia_tile_id_asset_id_key" ON "TileMedia"("tile_id", "asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "TileMedia_tile_id_position_key" ON "TileMedia"("tile_id", "position");

-- CreateIndex
CREATE INDEX "Board_owner_id_idx" ON "Board"("owner_id");

-- CreateIndex
CREATE INDEX "Board_deleted_at_idx" ON "Board"("deleted_at");

-- CreateIndex
CREATE INDEX "BoardShareLink_token_prefix_idx" ON "BoardShareLink"("token_prefix");

-- CreateIndex
CREATE INDEX "BoardShareLink_board_id_revoked_at_idx" ON "BoardShareLink"("board_id", "revoked_at");

-- CreateIndex
CREATE INDEX "BoardTile_board_id_created_at_tile_id_idx" ON "BoardTile"("board_id", "created_at", "tile_id");

-- CreateIndex
CREATE INDEX "BoardViewer_board_id_idx" ON "BoardViewer"("board_id");

-- CreateIndex
CREATE INDEX "BoardViewer_user_id_idx" ON "BoardViewer"("user_id");

-- CreateIndex
CREATE INDEX "TileBookmark_user_id_idx" ON "TileBookmark"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "TileBookmark_user_id_tile_id_key" ON "TileBookmark"("user_id", "tile_id");

-- CreateIndex
CREATE INDEX "BoardBookmark_user_id_idx" ON "BoardBookmark"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "BoardBookmark_user_id_board_id_key" ON "BoardBookmark"("user_id", "board_id");

-- CreateIndex
CREATE INDEX "UserBookmark_user_id_idx" ON "UserBookmark"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "UserBookmark_user_id_bookmarked_user_id_key" ON "UserBookmark"("user_id", "bookmarked_user_id");

-- CreateIndex
CREATE INDEX "ApiKey_key_prefix_idx" ON "ApiKey"("key_prefix");

-- AddForeignKey
ALTER TABLE "AllowedEmail" ADD CONSTRAINT "AllowedEmail_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tile" ADD CONSTRAINT "Tile_cover_media_id_fkey" FOREIGN KEY ("cover_media_id") REFERENCES "TileMedia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tile" ADD CONSTRAINT "Tile_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TileMedia" ADD CONSTRAINT "TileMedia_tile_id_fkey" FOREIGN KEY ("tile_id") REFERENCES "Tile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TileMedia" ADD CONSTRAINT "TileMedia_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Board" ADD CONSTRAINT "Board_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardShareLink" ADD CONSTRAINT "BoardShareLink_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardShareLink" ADD CONSTRAINT "BoardShareLink_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardTile" ADD CONSTRAINT "BoardTile_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardTile" ADD CONSTRAINT "BoardTile_tile_id_fkey" FOREIGN KEY ("tile_id") REFERENCES "Tile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardViewer" ADD CONSTRAINT "BoardViewer_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardViewer" ADD CONSTRAINT "BoardViewer_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardViewer" ADD CONSTRAINT "BoardViewer_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TileBookmark" ADD CONSTRAINT "TileBookmark_tile_id_fkey" FOREIGN KEY ("tile_id") REFERENCES "Tile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TileBookmark" ADD CONSTRAINT "TileBookmark_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardBookmark" ADD CONSTRAINT "BoardBookmark_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardBookmark" ADD CONSTRAINT "BoardBookmark_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBookmark" ADD CONSTRAINT "UserBookmark_bookmarked_user_id_fkey" FOREIGN KEY ("bookmarked_user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBookmark" ADD CONSTRAINT "UserBookmark_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
