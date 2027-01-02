-- People the owner lets add tiles to a board. Existing viewers can still only look.
ALTER TABLE "BoardViewer" ADD COLUMN "can_add" BOOLEAN NOT NULL DEFAULT false;
