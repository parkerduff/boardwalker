# Boardwalker Implementation Plan

## Phase 1: Foundation

**Dependencies**: None (start here)

### 1.1 Project Setup
- [ ] Initialize Next.js project with TypeScript
- [ ] Set up Tailwind CSS v4
- [ ] Configure ESLint and Prettier
- [ ] Set up test framework (Vitest for unit/integration, Playwright for E2E)
- [ ] Set up CI pipeline (GitHub Actions: lint, typecheck, test on PR)
- [ ] Enable Dependabot for automated security updates
- [ ] Set up Supabase project (Postgres + Auth + Storage)
- [ ] Configure Prisma with Supabase Postgres connection

### 1.2 Adapter Layer
- [ ] Create `StorageAdapter` interface (upload, delete, getSignedUrl)
- [ ] Implement `SupabaseStorageAdapter`
- [ ] Create `AuthAdapter` interface (signIn, signOut, getSession, getUser)
- [ ] Implement `SupabaseAuthAdapter`
- [ ] Set up dependency injection / provider pattern for adapters

### 1.3 Authentication
- [ ] User registration and login (via AuthAdapter)
- [ ] **Invite-only registration**: Gate signup via email allowlist
  - Allowlist stored in DB table `AllowedEmail` (manageable via Prisma Studio or admin API, no code changes needed)
  - `AllowedEmail`: id, email (unique, canonicalized), created_by (user_id FK, nullable for seed data), note (optional), created_at
  - Canonicalize emails before matching: lowercase, trim whitespace
  - For OAuth: gate *after* provider returns identity, *before* creating internal Prisma User
  - If non-allowed email OAuths: do not create internal app user; immediately sign out/invalidate Supabase session; show clear error. (Note: Supabase Auth may still create an auth.users row during OAuth exchange; we cannot prevent that without custom hooks, but we prevent app-level access.)
  - Support exact email match; domain wildcards (e.g., `*@company.com`) optional future enhancement
  - **Gating control**: `INVITE_ONLY` env flag
    - In production (`NODE_ENV=production`): defaults to `true`; **fail closed** if flag is missing (treat as `true`)
    - In non-production: defaults to `false` unless explicitly set to `true`
    - Empty allowlist + `INVITE_ONLY=true` = all signups blocked (intentional fail-safe)
- [ ] Session management (persist session in cookies, refresh tokens, logout clears session)
- [ ] Password reset flow (email link, token expiry, password update)
- [ ] OAuth providers (Google, GitHub) via Supabase Auth — note: these may require occasional reauthorization if providers change policies
- [ ] Sync Supabase Auth user to Prisma User model (on first access or via webhook)
- [ ] CSRF protection for state-changing requests

**CSRF notes**:
- Session-authenticated routes (cookies): use Next.js Server Actions (built-in CSRF protection) or double-submit cookie pattern for custom Route Handlers
- API key routes (`Authorization: Bearer`): CSRF not applicable (no ambient credentials)
- Same-site cookies (`SameSite=Lax`) provide baseline protection for most cases

### 1.4 Auth + Data Access Policy

**Architecture**: Server-first auth with Supabase Auth SSR.

**Session handling**:
- Session is read from cookies server-side via `@supabase/ssr` in middleware and Server Components
- Client components receive session as props or via React context (read-only, advisory)
- Never trust client-provided session data for authorization decisions
- **Middleware does no database queries**; it only establishes SSR auth client and handles route gating. All authorization checks happen in Route Handlers, Server Actions, or RSC data fetching.

**Authorization enforcement**:
- All data reads/writes are authorized **server-side only** (Route Handlers, Server Actions, RSC data fetching)
- UI may hide elements based on permissions, but this is cosmetic—server enforces truth
- Every database query includes ownership/permission checks (no "fetch all, filter later")

**API routes**:
- Session-authenticated routes: validate session from cookies, reject if missing/invalid
- API key routes: validate key from `Authorization: Bearer` header, reject if invalid
- Never mix cookie auth and API key auth on the same endpoint

### 1.5 Data Access Helpers

To enforce "server enforces truth" consistently, define reusable helpers:

```typescript
// lib/auth/helpers.ts
async function requireSessionUser(): Promise<User>
// Throws 401 if no valid session; returns authenticated user

async function requireApiKeyUser(request: Request): Promise<User>
// Parses Authorization header, validates key, throws 401 if invalid

async function requireBoardAccess(boardId: string, userId?: string): Promise<Board>
// Returns board if accessible (owner, public, or valid share_token in request)
// Throws 404 if not accessible (never 403, to avoid leaking existence)

async function requireTileAccess(tileId: string, userId?: string): Promise<{ tile: Tile, accessibleBoards: Board[] }>
// Returns tile + list of boards the requester can access that contain this tile
// Throws 404 if no accessible boards contain the tile
```

Use these in all Route Handlers, Server Actions, and RSC data fetching. Prevents permission drift across endpoints.

### 1.6 Permissions Matrix

**Board visibility modes**:
| Mode | Owner | Logged-in non-owner | Anonymous |
|------|-------|---------------------|----------|
| `private` | Full access | Invited viewers only (404 otherwise) | No access (404) |
| `public` | Full access | Read-only | Read-only |
| `link_shared` | Full access | Read-only (with token) | Read-only (with token) |

**Board access rules**:
- `private`: Only owner and invited viewers (via `BoardViewer`) can view. Truly private — no public access. Returns 404 to others.
- `public`: Anyone can view via `/boards/[id]`. Fully public, indexed, discoverable.
- `link_shared`: Anyone with the `/b/[share_token]` URL can view — **not private**. The link is unguessable but grants access to anyone who has it. Treat as "unlisted public."

**Privacy clarification**:
- Only `private` boards are truly private (restricted to owner + explicitly invited users)
- `link_shared` is **not private** — anyone with the link can view, no login required
- If privacy matters, use `private` + invite specific users via `BoardViewer`

**View-only sharing** (for private boards):
- Owner can invite specific users to view a private board
- **Invite rules (MVP)**:
  - Only existing users can be invited (no pre-invites for non-existent accounts)
  - Search/invite by canonicalized email; username is optional convenience for UI
  - `BoardViewer` stores `user_id` FK only (not email) to avoid stale references if email changes
  - `BoardViewer.invited_by` is a user_id FK (not freeform)
- Invited users must be logged in to access
- No accept/decline flow needed — invite grants immediate view access
- Owner can revoke access at any time
- Invited viewers see the board at `/boards/[id]` (same as owner, but read-only)
- **Terminology note**: "Invite to view" (board sharing) is distinct from "invite to register" (allowlist). UI copy must not conflate these.

**URL routing**:
- `/boards/[id]`: returns 404 unless `public` OR owner OR in `BoardViewer`
- `/b/[share_token]`: returns board for `link_shared` (and optionally `public`)
- `/tiles/[id]`: stable, ID-based

**Tile visibility** (derived from boards, no independent tile sharing):
- A tile is viewable if the requester can view *any* board containing it
- If tile is only on private boards, non-owners get 404
- **`/tiles/[id]` rendering rules**:
  - Page never requires a board param; always renders tile in "boardless" context
  - Shows tile image, title, caption, source attribution, metadata
  - For authenticated users: shows "Appears on: [list of accessible board names]" (names only, no descriptions or other metadata)
  - For anonymous users: "Appears on" list is **omitted entirely** (prevents any board metadata leakage)
  - Never leak private board names to users who can't access them
  - Never show board count or any hint about inaccessible boards

**Bookmarks**: Always private to the bookmarking user. Not visible to others.

**API key scope**: Keys grant access only to the key owner's resources. No cross-user access.

### 1.7 Security & Trust Boundaries

**URL ingest protections** (two-phase fetch):

All fetches:
- **Scheme allowlist**: `http`, `https` only (reject `file://`, `ftp://`, `data:`, etc.)
- **Port allowlist**: 80, 443 only (reject non-standard ports)
- **Reject URLs with credentials**: no `user:pass@host` patterns
- Block private IP ranges: `10.x.x.x`, `172.16-31.x.x`, `192.168.x.x`, `127.x.x.x`, `169.254.x.x`, `::1`, `fc00::/7`
- Block `localhost`, `*.local`, and other internal hostnames
- Re-resolve DNS immediately before fetch (prevent DNS rebinding)
- Timeout: 10s connect, 30s total
- Max redirects: 5
- Store `source_url` but never render it as executable content

*Phase 1: HTML page fetch* (to extract og:image):
- Content-Type allowlist: `text/html`, `application/xhtml+xml`
- Max size: 2MB — **enforce via streaming byte counter**, abort when exceeded (do not trust Content-Length header)
- Parse only; do not execute scripts or follow iframes

*Phase 2: Image fetch* (extracted URL or direct image URL):
- Content-Type allowlist: `image/*`
- Max size: 20MB — **enforce via streaming byte counter**, abort when exceeded (do not trust Content-Length header)

**Upload validation**:
- Max file size: 20MB
- Max pixel dimensions: 16384 x 16384 (guard against decompression bombs)
- **Fail-early strategy**: Read image headers/metadata first (via Sharp) to check dimensions *before* full decode; reject oversized images without buffering full file into memory
- Stream uploads to temp storage with byte cap; do not buffer entire file in memory
- Validate magic bytes match declared content-type
- For animated images: max 500 frames, max 30s duration
- Reject files that fail Sharp decode (catches malformed/malicious files)

**Storage bucket policy**:
- Bucket is private; all access via signed URLs
- Signed URLs expire after 1 hour (configurable)
- Upload paths are namespaced by user ID to prevent enumeration
- Delete operations require ownership verification server-side

**General**:
- All secrets in environment variables, never in code
- API keys hashed before storage (see 6.4)
- Rate limiting enforced server-side (see 7.4)

### 1.8 Core Data Models
- [ ] User: id, email, username, storage_used (default 0, max 100GB), created_at, updated_at
- [ ] AllowedEmail: id, email (unique, canonicalized), created_by (user_id FK, nullable), note (optional), created_at
- [ ] Tile: id, owner_id, image_path (base path), image_sizes (JSON: {thumbnail, display, original}), bytes_original, bytes_thumbnail, bytes_display, source_url, title, caption, metadata, deleted_at, purge_pending (default false), created_at, updated_at
- [ ] Board: id, owner_id, name, description, visibility, share_token, deleted_at, created_at, updated_at
- [ ] BoardTile: board_id, tile_id, position (Decimal for fractional ordering), created_at
- [ ] TileBookmark: user_id, tile_id, created_at
- [ ] BoardBookmark: user_id, board_id, created_at
- [ ] UserBookmark: user_id, bookmarked_user_id, created_at
- [ ] ApiKey: id, user_id, key_prefix, key_hash, name, last_used_at, revoked_at, created_at
- [ ] BoardViewer: board_id, user_id (FK), invited_by (user_id FK), invited_at (view-only access for specific users)

**Design decisions**:
- Tiles can exist on multiple boards (many-to-many via BoardTile). "Move" removes from source board; "Copy" creates new BoardTile entry.
- BoardTile.position uses Decimal/fractional ordering to avoid cascading updates on reorder (insert between 1.0 and 2.0 → 1.5).
- Soft-deleted records: Use Prisma middleware or DB views to filter `deleted_at IS NULL` by default.
- Soft-deleted records are automatically purged after 30 days via scheduled cleanup job (minimizes manual maintenance).
- API keys are stored as hashed values; the plaintext key is shown only once on creation.

**Soft-delete and join table rules**:
- `Tile.deleted_at` set on delete; `BoardTile` rows are **hard-deleted** (no need to restore tile-board associations).
- `Board.deleted_at` set on delete; `BoardTile` rows are **hard-deleted**.
- Restore from "Recently Deleted" restores the entity only; user must re-add to boards manually.
- Rationale: simpler implementation, avoids orphan join rows, and "restore" is rare enough that manual re-association is acceptable.
- **UI note**: Restore confirmation should warn: "Restoring brings the item back, but not its previous board placements."

**Decimal position rebalancing**:
- When inserting between two positions with <0.001 gap, trigger a rebalance of the entire board.
- Rebalance assigns positions 1.0, 2.0, 3.0... to all tiles in current order.
- Rebalance is rare (requires ~10+ insertions in same gap) and fast (single UPDATE).
- Image sizes stored as JSON object with paths to each variant (e.g., `{thumbnail: "tiles/abc/thumb.webp", display: "tiles/abc/display.webp", original: "tiles/abc/original.jpg"}`).

### 1.9 Database Setup
- [ ] Create Prisma schema file with all models
- [ ] Configure Prisma connection to Supabase Postgres
- [ ] Run initial migration (`prisma migrate dev`)
- [ ] Create seed script for development data
- [ ] Set up Prisma middleware for soft-delete filtering
- [ ] Define database indexes:
  - `Tile.owner_id`, `Board.owner_id` (foreign key lookups)
  - `Tile.search_vector`, `Board.search_vector` (GIN index for full-text search)
  - `Board.share_token` (unique, for link sharing lookups)
  - `BoardTile(board_id, position)` (composite, for ordered tile queries)
  - `deleted_at` partial indexes where `deleted_at IS NULL` (for soft-delete filtering)

### 1.10 Validation Checkpoint

**Automated checks (run all, expect success):**
```bash
# Project builds without errors
npm run build

# TypeScript compiles cleanly
npx tsc --noEmit

# Linting passes
npm run lint

# Prisma schema is valid
npx prisma validate

# Database connection works
npx prisma db pull --print

# Migrations are in sync
npx prisma migrate status
```

**Manual verification:**
- [ ] Dev server starts: `npm run dev` → opens without errors
- [ ] Can sign up a new user via UI
- [ ] Can sign in with created user
- [ ] Can sign out
- [ ] Session persists on page refresh when logged in
- [ ] Prisma Studio shows User record: `npx prisma studio`

**Adapter verification:**
```bash
# Run adapter unit tests
npm test -- --grep "StorageAdapter"
npm test -- --grep "AuthAdapter"
```

---

## Phase 2: Tile Management

**Dependencies**: Phase 1 (1.1-1.2 minimum; 1.7-1.9 for storage/models)

### 2.1 Tile Creation
- [ ] Image upload via drag-and-drop
- [ ] Image upload via file picker
- [ ] Paste/enter URL to create tile:
  - Fetch page and extract image (priority: `og:image` → `twitter:image` → largest image on page)
  - If image found: create tile with extracted image + source URL
  - If no image found: reject with clear error message
- [ ] Direct image URL: fetch and store the image directly
- [ ] Auto-populate source attribution from URL
- [ ] Generate stable tile URLs

### 2.2 Image Processing Pipeline
- [ ] Validate image format and size on upload
- [ ] Generate optimized versions via Sharp (thumbnail, display, original)
- [ ] Store all sizes in storage adapter
- [ ] Serve appropriate size based on context

**Supported formats**:

*Static raster formats* (JPEG, PNG, WebP, AVIF):
- Generate all three sizes: thumbnail (200px), display (1200px), original (preserved)
- Convert to WebP for thumbnail/display; keep original format for original
- AVIF decode requires Sharp with libvips built with AVIF support (verify on Vercel)

*Animated formats* (GIF, animated WebP):
- Store original + static thumbnail (first frame extracted as WebP)
- No display variant (serve original for display contexts)
- Detect animation via Sharp metadata (`pages > 1` for GIF/WebP)
- Thumbnail generation: extract first frame, resize to 200px, save as WebP
- Rationale: resizing animated images while preserving animation is complex and slow; static thumbnail + original is acceptable for MVP

**Processing approach**: Synchronous on upload. Sharp is fast enough for single-image processing (<500ms for typical images). Thumbnails are generated immediately before returning success to the user. If processing fails, the upload fails with a clear error. No background job queue needed for MVP.

### 2.3 Tile Display
- [ ] Single tile view page
- [ ] Title and caption display
- [ ] Source attribution with link back
- [ ] Metadata display

### 2.4 Tile Actions
- [ ] Edit tile metadata
- [ ] Delete tile (with confirmation, removes from all boards)
- [ ] Duplicate tile

**Validation rules**:
- Title: max 200 characters, optional
- Caption: max 2000 characters, optional
- Trim whitespace; reject if over limit after trim

### 2.5 Validation Checkpoint

**Automated checks:**
```bash
# Build still passes
npm run build

# Image processing tests
npm test -- --grep "image processing"
npm test -- --grep "Sharp"

# Tile API route tests
npm test -- --grep "tiles"
```

**Manual verification (via UI):**
- [ ] Upload image via drag-and-drop → tile created, visible in UI
- [ ] Upload image via file picker → tile created
- [ ] Paste a webpage URL with og:image → tile created with extracted image
- [ ] Paste a direct image URL → tile created
- [ ] Reject URL with no extractable image → clear error message shown
- [ ] View single tile page → title, caption, source link displayed
- [ ] Edit tile metadata → changes persist on refresh
- [ ] Delete tile → removed from UI, soft-deleted in DB
- [ ] Duplicate tile → new tile created with same image

**Storage verification:**
```bash
# Check Supabase Storage bucket has uploaded files
# (manual: open Supabase dashboard → Storage → verify files exist)

# Verify multiple image sizes generated
npx prisma studio
# Check Tile record has image_path, verify thumbnail/display/original exist in storage
```

**Database verification:**
```bash
npx prisma studio
# Verify: Tile records created with correct owner_id, image_path, source_url
```

---

## Phase 3: Board Management

**Dependencies**: Phase 2 (tiles exist to add to boards)

### 3.1 Board Creation
- [ ] Create new board (name, description)
- [ ] Set visibility (private/public/link-shared)
- [ ] Generate stable board URLs
- [ ] Generate unguessable share_token for link-shared boards

### 3.2 Board Display
- [ ] Grid layout view
- [ ] Responsive tile sizing
- [ ] Board header (name, description, owner)
- [ ] Paginated display (finite pages, no infinite scroll)
- [ ] Clear "end of board" indicator

**Pagination strategy**: Cursor-based (not page/limit).
- Cursor payload: `{ boardId, position, tileId, direction, pageSize, issuedAt }`
- Cursor is HMAC-signed (SHA-256 with server secret) to prevent client forgery
- **Server-side validation**: Always verify that referenced `boardId` matches the endpoint being called; reject cursor replay across different boards
- Handles deletions and reorderings gracefully (no skipped/duplicate items)
- Default page size: 50 tiles; max: 100

### 3.3 Board Organization
- [ ] Drag to reorder tiles
- [ ] Add tiles to board (creates BoardTile)
- [ ] Remove tiles from board (deletes BoardTile, tile remains)
- [ ] Move tile between boards (remove + add)
- [ ] Copy tile to another board (add only)
- [ ] Rename board
- [ ] Delete board (with confirmation; tiles remain, BoardTile entries deleted)

### 3.4 Undo & Recovery
- [ ] Undo last reorder action (client-side, session-scoped)
- [ ] "Recently deleted" view for recovery (30-day retention, see 1.8)

### 3.5 Validation Checkpoint

**Automated checks:**
```bash
npm run build
npm test -- --grep "boards"
npm test -- --grep "BoardTile"
```

**Manual verification (via UI):**
- [ ] Create new board with name and description → appears in board list
- [ ] Board URL is stable and accessible
- [ ] Add tile to board → tile appears in board grid
- [ ] Drag to reorder tiles → new order persists on refresh
- [ ] Remove tile from board → tile gone from board, still exists in "All Tiles"
- [ ] Move tile to another board → removed from source, added to destination
- [ ] Copy tile to another board → exists in both boards
- [ ] Rename board → name updates, URL unchanged
- [ ] Delete board → board removed, tiles still exist
- [ ] Undo reorder → previous order restored (within session)
- [ ] "Recently deleted" shows deleted boards/tiles
- [ ] Restore from "Recently deleted" → item reappears

**Database verification:**
```bash
npx prisma studio
# Verify: Board records, BoardTile join records with position values
# Verify: deleted_at set on soft-deleted items
# Verify: fractional positions (e.g., 1.0, 1.5, 2.0) after reordering
```

---

## Phase 4: Sharing

**Dependencies**: Phase 3 (boards exist to share)

### 4.1 Link Sharing
- [ ] Public board URLs (no login required to view)
- [ ] Link-shared boards via unguessable token URL (`/b/[share_token]`)
- [ ] Regenerate share token (invalidates old links)

### 4.2 View-Only Sharing (Private Boards)
- [ ] Invite users by email or username to view a private board
- [ ] Manage viewers list (add/remove) from board settings
- [ ] Invited users see board in their "Shared with me" list
- [ ] Revoke access removes from BoardViewer table

### 4.3 Embedding
- [ ] oEmbed support for tiles
- [ ] Open Graph meta tags for previews

### 4.4 Validation Checkpoint

**Automated checks:**
```bash
npm run build
npm test -- --grep "sharing"
npm test -- --grep "permissions"
```

**Manual verification:**
- [ ] Set board to public → accessible without login (incognito window)
- [ ] Set board to private → returns 404 or redirect when not logged in
- [ ] Set board to link-shared → accessible via share token URL, not via regular URL
- [ ] Regenerate share token → old link returns 404, new link works
- [ ] Tile on public/link-shared board → tile page accessible without login
- [ ] Tile only on private boards → tile page returns 404 for non-owners
- [ ] Invite user to view private board → they can access at `/boards/[id]`
- [ ] Revoke viewer access → they get 404
- [ ] Invited viewer cannot edit board

**Open Graph verification:**
```bash
# Test OG tags (use curl or online validator)
curl -s "http://localhost:3000/tiles/[tile-id]" | grep -E "og:|twitter:"
curl -s "http://localhost:3000/boards/[board-id]" | grep -E "og:|twitter:"

# Or use: https://www.opengraph.xyz/ with your URLs
```

**oEmbed verification:**
```bash
curl "http://localhost:3000/api/oembed?url=http://localhost:3000/tiles/[tile-id]"
# Should return valid oEmbed JSON
```

---

## Phase 5: Discovery & Navigation

**Dependencies**: Phase 3 (boards/tiles exist to search and browse)

### 5.1 Search
- [ ] Search tiles by keyword (title, caption)
- [ ] Search boards by name/description
- [ ] Search within a specific board

**Implementation**: PostgreSQL full-text search using `tsvector` columns. Add `search_vector` column to Tile (title + caption) and Board (name + description). Create GIN indexes for performance. Use Prisma raw queries for full-text search until Prisma adds native support. No external search service needed for MVP scale.

**Write strategy**: Use PostgreSQL generated columns (not triggers or app-side writes).
```sql
search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(caption, '')), 'B')
) STORED
```
- Vectors update automatically on INSERT/UPDATE
- No application code needed to maintain search index
- Define via Prisma raw SQL migration (Prisma doesn't support generated columns natively)

**Language note**: Hardcoded to `'english'` for MVP. Future enhancement: support `'simple'` config for language-agnostic search or per-user language preference.

### 5.2 Browsing
- [ ] Browse user's own boards
- [ ] Browse public boards by owner (if bookmarked)
- [ ] Browse tiles within a board

### 5.3 Bookmarks
- [ ] Bookmark tiles, boards, and users (all private)
- [ ] Bookmarks list view (grouped by type)

### 5.4 Validation Checkpoint

**Automated checks:**
```bash
npm run build
npm test -- --grep "search"
npm test -- --grep "bookmarks"
```

**Search verification:**
```bash
# Create test data with known keywords, then:
curl "http://localhost:3000/api/search/tiles?q=testword"
curl "http://localhost:3000/api/search/boards?q=testword"

# Verify full-text search works:
npx prisma studio
# Check that search_vector columns are populated
```

**Manual verification (via UI):**
- [ ] Search tiles by title → matching tiles returned
- [ ] Search tiles by caption → matching tiles returned
- [ ] Search boards by name → matching boards returned
- [ ] Search within specific board → only tiles from that board returned
- [ ] No results → clear "no results" message
- [ ] Browse own boards → all user's boards listed
- [ ] Browse public boards by bookmarked user → their public boards shown
- [ ] Bookmark a tile → appears in bookmarks list
- [ ] Bookmark a board → appears in bookmarks list
- [ ] Bookmark a user → appears in bookmarks list, can navigate to their public boards
- [ ] Unbookmark → removed from bookmarks list
- [ ] Bookmarks are private → not visible to other users

---

## Phase 6: Public API

**Dependencies**: Phase 3 (core CRUD exists to expose via API)

### 6.1 API Design Principles
- RESTful JSON API for all core operations
- API key authentication (per-user, revocable)
- Designed for LLM/bot consumption: clear error messages, discoverable resources
- All endpoints return structured JSON with consistent schema

### 6.2 Core API Endpoints
- [ ] `GET /api/health` - Health check (returns status, version, db connectivity)
- [ ] `GET /api/tiles` - List user's tiles (paginated)
- [ ] `POST /api/tiles` - Create tile (accepts image URL or upload)
- [ ] `GET /api/tiles/:id` - Get tile details
- [ ] `DELETE /api/tiles/:id` - Delete tile
- [ ] `GET /api/boards` - List user's boards (for discovery/auto-classification)
- [ ] `POST /api/boards` - Create board
- [ ] `GET /api/boards/:id` - Get board with tiles
- [ ] `POST /api/boards/:id/tiles` - Add tile to board
- [ ] `DELETE /api/boards/:id/tiles/:tileId` - Remove tile from board

### 6.3 LLM-Friendly Features
- [ ] `GET /api/boards` returns board names + descriptions for LLM context
- [ ] `POST /api/tiles` accepts optional `board_id`; if omitted, returns available boards for caller to choose
- [ ] `POST /api/tiles` accepts optional `board_hint` (string); API attempts fuzzy match to existing board
- [ ] Clear, actionable error responses (e.g., "board_id required, available boards: [...]")
- [ ] Rate limiting with clear headers (`X-RateLimit-Remaining`)

### 6.4 API Key Management
- [ ] Generate API key from settings page
- [ ] Revoke/regenerate API key
- [ ] API key scoped to user's resources only

**Implementation details**:
- Key format: `bwk_` prefix + 32 random bytes (base64url encoded) → ~48 chars total
- Store `key_prefix` (first 8 chars after prefix) for identification without full scan
- Store `API_KEY_PEPPER` in env (prevents offline attacks if DB leaks)
- Hash: `SHA-256(pepper || rawKeyBytes)` — fast, sufficient for high-entropy keys
- Verification flow:
  1. Parse key, extract prefix
  2. Query DB by `key_prefix` (returns candidate rows)
  3. For each candidate: compute `SHA-256(pepper || presentedKey)`, constant-time compare to stored `key_hash`
  4. If match found and not revoked, authenticate
- `last_used_at` updates batched async (queue writes, flush every 60s) to avoid write load on every request
- Keys shown once on creation; user must regenerate if lost

### 6.5 MCP Server
- [ ] Implement MCP server exposing Boardwalker tools
- [ ] Tools:
  - `list_boards` - List user's boards with names/descriptions
  - `get_board` - Get board details and tiles
  - `create_tile` - Create tile from URL or image, optional board placement
  - `add_tile_to_board` - Add existing tile to a board
  - `remove_tile_from_board` - Remove tile from board
  - `create_board` - Create new board
  - `search_tiles` - Search tiles by keyword
  - `search_boards` - Search boards by keyword
- [ ] Authentication via API key (configured in MCP client)
- [ ] Publish as npm package (`boardwalker-mcp-server` on personal npm account)
- [ ] Documentation for Claude Desktop, Cursor, and other MCP clients

### 6.6 Validation Checkpoint

**Automated checks:**
```bash
npm run build
npm test -- --grep "api"
npm test -- --grep "API"
```

**API endpoint verification (replace [API_KEY] with generated key):**
```bash
# List boards
curl -H "Authorization: Bearer [API_KEY]" \
  "http://localhost:3000/api/boards"

# Create board
curl -X POST -H "Authorization: Bearer [API_KEY]" \
  -H "Content-Type: application/json" \
  -d '{"name": "Test Board", "description": "API test"}' \
  "http://localhost:3000/api/boards"

# Get board
curl -H "Authorization: Bearer [API_KEY]" \
  "http://localhost:3000/api/boards/[board-id]"

# Create tile from URL
curl -X POST -H "Authorization: Bearer [API_KEY]" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com/image.jpg", "board_id": "[board-id]"}' \
  "http://localhost:3000/api/tiles"

# Get tile
curl -H "Authorization: Bearer [API_KEY]" \
  "http://localhost:3000/api/tiles/[tile-id]"

# Delete tile
curl -X DELETE -H "Authorization: Bearer [API_KEY]" \
  "http://localhost:3000/api/tiles/[tile-id]"

# Test invalid API key
curl -H "Authorization: Bearer invalid-key" \
  "http://localhost:3000/api/boards"
# Should return 401 Unauthorized

# Test rate limiting
for i in {1..100}; do curl -s -o /dev/null -w "%{http_code}\n" \
  -H "Authorization: Bearer [API_KEY]" \
  "http://localhost:3000/api/boards"; done
# Should see 429 responses after limit exceeded
```

**API key management verification (via UI):**
- [ ] Generate API key from settings → key displayed once
- [ ] API key works for requests (test with curl above)
- [ ] Revoke API key → old key returns 401
- [ ] Generate new API key → new key works

**MCP Server verification:**
```bash
# Run MCP server locally
npx @boardwalker/mcp-server --api-key [API_KEY]

# Test with MCP inspector or configure in Claude Desktop
# Verify each tool works:
# - list_boards returns user's boards
# - create_tile creates tile from URL
# - add_tile_to_board adds tile to specified board
```

**LLM-friendly response verification:**
```bash
# Test board_hint fuzzy matching
curl -X POST -H "Authorization: Bearer [API_KEY]" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com/img.jpg", "board_hint": "my board name"}' \
  "http://localhost:3000/api/tiles"
# Should match existing board or return suggestions

# Test missing board_id response
curl -X POST -H "Authorization: Bearer [API_KEY]" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com/img.jpg"}' \
  "http://localhost:3000/api/tiles"
# Should return available boards in error response
```

---

## Phase 7: Polish & Production Readiness

**Dependencies**: Phase 4 (sharing works); can parallelize with Phase 5-6

### 7.1 MVP-Critical: Safety & Limits
- [ ] Rate limiting (see details below)

**Rate limiting enforcement locations**:
- **Auth attempt limits (IP-based)**: Middleware — catches all auth routes including RSC/Server Actions
- **API key limits**: Route handlers for `/api/*` routes only — not middleware (API keys only used for explicit API calls)
- **Upload limits**: Route handler where uploads are processed (not middleware) — ensures limit applies to actual upload, not just route hit
- [ ] Storage quotas per user (tracked in User model, default: 100GB)
- [ ] Board size limits (max tiles per board): **No product limit**, but enforce technical safety cap of 50,000 tiles per board (prevents pathological queries and abuse)

**Storage quota accounting**:
- Record `bytes_original`, `bytes_thumbnail`, `bytes_display` on Tile at creation time
- **Increment** `storage_used` after successful upload of each object size (sum of all three)
- **Do not decrement** on soft-delete (user still "owns" the bytes until purge)
- **Decrement** only when purge job hard-deletes objects, using recorded byte sizes
- **Drift mitigation**: Periodic reconciliation endpoint (admin-only) can recompute `storage_used` from actual Tile records if drift suspected; not automated for MVP

**Rate limiting strategy**:
- Backend store: Upstash Redis (serverless-friendly, works with Vercel Edge)
- Algorithm: sliding window (token bucket alternative; simpler, good enough)
- Separate limits:
  - Uploads: 20/hour per user
  - API reads: 1000/hour per API key
  - API writes: 100/hour per API key
  - **Per-user aggregate**: 2000 reads/hour, 200 writes/hour across all keys (prevents key multiplication abuse)
  - Auth attempts: 10/minute per IP
- Headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`
- Vercel Edge Middleware handles IP-based limits; API key limits enforced in route handlers

**Deployment note**: Rate limiting code will be implemented but **disabled by default** until Upstash credentials are configured. When `UPSTASH_REDIS_REST_URL` is not set, rate limiting is bypassed (logged as warning in dev). This allows local development and initial deployment without Upstash, while keeping the code ready to enable.

### 7.2 MVP-Critical: Scheduled Cleanup Job
- [ ] Implement cleanup cron endpoint
- [ ] Configure Vercel Cron to run daily

**Implementation**:
- Endpoint: `POST /api/cron/cleanup` (secured via `CRON_SECRET` header)
- Use POST (not GET) for destructive action; Vercel Cron supports POST
- **Security**: Ensure request logging excludes `CRON_SECRET` header to prevent secret leakage
- Vercel Cron config in `vercel.json`:
```json
{
  "crons": [{
    "path": "/api/cron/cleanup",
    "schedule": "0 3 * * *"
  }]
}
```
- Job steps (idempotent):
  1. Find records where `deleted_at < NOW() - 30 days`
  2. For each expired Tile:
     a. Attempt to delete storage files (all sizes)
     b. If storage delete succeeds: decrement owner's `storage_used` by recorded bytes, then hard-delete DB row
     c. If storage delete fails: set `purge_pending = true` on Tile, log error, continue (will retry next run)
  3. Retry any Tiles with `purge_pending = true` (from previous failed runs)
  4. For each expired Board: hard-delete DB row (BoardTile already gone from soft-delete)
  5. Log counts; return success
- Batch deletes in chunks (100 at a time) to avoid timeouts
- **Retry mechanism**: `purge_pending` boolean on Tile ensures failed storage deletes are retried; prevents permanent orphaned files from bugs

### 7.3 Nice-to-Have: Notes
- [ ] Add short notes to tiles
- [ ] Notes visible on tile detail view

### 7.4 Nice-to-Have: Export
- [ ] Export board as ZIP (images + metadata)
- [ ] Export board as JSON
- [ ] Export board as PDF

### 7.5 Nice-to-Have: Mobile Experience
- [ ] Touch-friendly reordering
- [ ] Responsive layouts
- [ ] Mobile-optimized upload flow

### 7.6 Nice-to-Have: Help Page
- [ ] Static help/FAQ page covering:
  - How to create and organize boards
  - How to share boards (public vs link-shared vs private)
  - Where to find deleted items (Recently Deleted)
  - Storage limits and what counts against quota
  - How to use the API/MCP server
- [ ] Link to help page in footer/nav

### 7.7 MVP-Critical: Error Handling & Loading States
- [ ] Global error boundary
- [ ] Toast notifications for actions (success/error)
- [ ] Skeleton loaders for boards and tiles
- [ ] Optimistic UI updates for reordering
- [ ] Retry logic for failed uploads

### 7.8 Nice-to-Have: Accessibility
- [ ] Keyboard navigation for all interactions
- [ ] Screen reader support (ARIA labels, roles)
- [ ] Alt text field for tiles (optional but encouraged)
- [ ] Focus management for modals and dialogs
- [ ] Sufficient color contrast

### 7.9 Nice-to-Have: Batch Operations
- [ ] Bulk select tiles
- [ ] Bulk move/copy to another board
- [ ] Bulk delete (with explicit confirmation)
- [ ] All batch operations require user confirmation

### 7.10 Validation Checkpoint

**Automated checks:**
```bash
npm run build
npm run lint
npx tsc --noEmit

# Run full test suite
npm test
```

**Export verification:**
```bash
# Download and inspect exports
curl -H "Authorization: Bearer [API_KEY]" \
  "http://localhost:3000/api/boards/[board-id]/export?format=json" > export.json
cat export.json | jq '.tiles | length'  # Should match tile count

curl -H "Authorization: Bearer [API_KEY]" \
  "http://localhost:3000/api/boards/[board-id]/export?format=zip" > export.zip
unzip -l export.zip  # Should list images + metadata.json
```

**Accessibility verification:**
```bash
# Run axe accessibility audit
npx playwright test --grep "accessibility"

# Or use browser DevTools Lighthouse audit
```

**Manual verification:**
- [ ] Add note to tile → visible on tile detail page
- [ ] Export board as JSON → valid JSON with all tile data
- [ ] Export board as ZIP → contains images and metadata
- [ ] Mobile: touch reorder works on phone/tablet
- [ ] Mobile: upload flow works
- [ ] Rate limit exceeded → clear error message with retry-after
- [ ] Storage quota exceeded → clear error message
- [ ] Error boundary catches crashes → friendly error page shown
- [ ] Toast notifications appear for actions
- [ ] Skeleton loaders show during data fetch
- [ ] Keyboard: can navigate entire app without mouse
- [ ] Screen reader: all interactive elements have labels
- [ ] Bulk select tiles → selection UI visible
- [ ] Bulk move/copy → confirmation dialog, then action completes
- [ ] Bulk delete → confirmation required, then items deleted

---

## Phase 8: Testing

**Dependencies**: Phase 6 (all features exist to test); can start unit tests earlier

### 8.1 Unit Tests
- [ ] Adapter implementations (storage, auth)
- [ ] Data model utilities
- [ ] Image processing functions

### 8.2 Integration Tests
- [ ] API routes (CRUD for tiles, boards)
- [ ] Auth flows
- [ ] Sharing permissions

### 8.3 E2E Tests (Playwright)
- [ ] User registration and login
- [ ] Create board, add tiles, reorder
- [ ] Share board via link, view as anonymous user
- [ ] Delete and recover from soft delete

### 8.4 Validation Checkpoint

**Run full test suite:**
```bash
# Unit tests
npm test

# Integration tests
npm run test:integration

# E2E tests
npx playwright test

# Coverage report
npm run test:coverage
```

**Verify test coverage:**
- [ ] Adapters: >90% coverage
- [ ] API routes: >80% coverage
- [ ] Critical paths (auth, sharing): 100% coverage

**CI verification:**
- [ ] All tests pass in CI pipeline
- [ ] No flaky tests (run 3x to verify)

---

## Phase 9: Deployment

**Dependencies**: Phase 8 (tests pass); Phase 7.1-7.2 (MVP-critical items complete)

### 9.1 Environment Configuration
- [ ] Document all required environment variables
- [ ] Set up Vercel project and link to repository
- [ ] Configure Vercel environment variables (production + preview)
- [ ] Set up Supabase production project (separate from dev)
- [ ] Configure production Postgres connection string
- [ ] Configure production Supabase Storage bucket
- [ ] Set up Supabase Auth redirect URLs for production domain

### 9.2 Domain & DNS
- [ ] Configure custom domain in Vercel: `boardwalker.app`
- [ ] Set up DNS records
- [ ] Verify SSL certificate provisioning

### 9.3 Production Database
- [ ] Run Prisma migrations against production database
- [ ] Verify database indexes are created
- [ ] Set up database backups (Supabase handles this)

### 9.4 Monitoring & Observability
- [ ] ~~Set up error tracking (Sentry or similar)~~ — Skipped for MVP
- [ ] Configure Vercel Analytics (optional)
- [ ] Set up uptime monitoring (optional)

### 9.5 Validation Checkpoint

**Pre-deployment checks:**
```bash
# Ensure production build works
npm run build

# Check for environment variable issues
npx vercel env pull .env.production.local
cat .env.production.local | grep -E "^[A-Z]" | cut -d= -f1
# Verify all required vars are set

# Validate Prisma schema against production
DATABASE_URL="[production-url]" npx prisma validate
```

**Post-deployment verification:**
```bash
# Health check
curl -s "https://[your-domain.com]/api/health" | jq

# Verify SSL
curl -I "https://[your-domain.com]" 2>&1 | grep -E "HTTP|SSL"

# Test auth flow on production
# (manual: sign up, sign in, sign out)

# Test API on production
curl -H "Authorization: Bearer [PROD_API_KEY]" \
  "https://[your-domain.com]/api/boards"
```

**Database verification:**
```bash
# Check migration status on production
DATABASE_URL="[production-url]" npx prisma migrate status

# Verify indexes exist
DATABASE_URL="[production-url]" npx prisma db execute --stdin <<< "
  SELECT indexname FROM pg_indexes WHERE schemaname = 'public';
"
```

**Monitoring verification:**
- [ ] Trigger a test error → appears in Sentry/error tracker
- [ ] Vercel Analytics shows page views (if enabled)
- [ ] Uptime monitor pings successfully (if configured)

**Production smoke test (manual):**
- [ ] Sign up new user on production
- [ ] Create board
- [ ] Upload image → tile created
- [ ] Share board via link → accessible in incognito
- [ ] API key generation works
- [ ] API requests work with production key

---

## Technical Stack

- **Framework**: Next.js 16 (App Router)
- **Styling**: Tailwind CSS v4
- **UI Components**: shadcn/ui
- **Database**: PostgreSQL via Prisma 7
- **Image Processing**: Sharp for resizing/optimization
- **Hosting**: Vercel

### Initial Providers (via Adapter Pattern)

| Layer | Interface | Initial Implementation | Alternatives |
|-------|-----------|------------------------|---------------|
| **Storage** | `StorageAdapter` | Supabase Storage | Cloudflare R2, S3 |
| **Auth** | `AuthAdapter` | Supabase Auth | Auth.js v5, Clerk |
| **Database** | Prisma ORM | Supabase Postgres | Any Postgres host |

### Adapter Interfaces

```typescript
// lib/adapters/storage.ts
type UploadInput = Buffer | Blob | ReadableStream<Uint8Array>

interface StorageAdapter {
  upload(data: UploadInput, path: string, contentType: string): Promise<{ url: string }>
  delete(path: string): Promise<void>
  getSignedUrl(path: string, expiresIn?: number): Promise<string>
  getPublicUrl(path: string): string
}

// lib/adapters/auth.ts
interface AuthAdapter {
  signIn(email: string, password: string): Promise<Session>
  signUp(email: string, password: string): Promise<Session>
  signOut(): Promise<void>
  getSession(): Promise<Session | null>
  getUser(): Promise<User | null>
  signInWithOAuth(provider: 'google' | 'github'): Promise<void>
  resetPassword(email: string): Promise<void>
}
```

Switching providers = implement new adapter + change one import.

---

## UI/UX Principles

- **Functional, not expressive**: UI copy is clear and factual. No emotional, aspirational, or "vibes" language.
- **Explicit user control**: All organization happens via explicit user action. No auto-sorting, AI tagging, or system-imposed structure.
- **No passive consumption**: Finite pages, clear endpoints. No infinite scroll or autoplay.
- **Minimal friction for sharing**: Share a board or tile in as few clicks as possible. No login walls for viewing.
- **Transparency in collaboration**: When edit collaboration is added (Future Work), all edits on shared boards will be visible. No silent changes.

---

## Anti-Pattern Checklist (Reference)

Before shipping any feature, verify:
- [ ] No feed-like surfaces
- [ ] No algorithmic ranking or recommendations
- [ ] No trending content or popularity-driven discovery
- [ ] No popularity metrics visible (likes, reactions, view counts)
- [ ] No infinite scroll or passive consumption loops
- [ ] No follower/following mechanics or social networks
- [ ] No notifications about others' activity
- [ ] No gamification, streaks, or engagement rewards
- [ ] No forced login for viewing shared content when avoidable
- [ ] No emotional/aspirational UI language (inspiration, mood, vibes)
- [ ] No storytelling, commentary threads, or discussion-first interactions
- [ ] No automatic organization or AI tagging
- [ ] No rearranging or reinterpreting user content without explicit user action
- [ ] No implicit collaboration
- [ ] No silent edits on shared boards
- [ ] No friction blocking simple link sharing

---

## Future Work

### Open Registration & Billing
- [ ] Remove invite-only gate (delete allowlist check)
- [ ] Stripe integration for metered billing
- [ ] Usage tracking dashboard for users
- [ ] Billing UI (plan selection, payment method, invoices)
- [ ] Upgrade storage quotas for paid users

### Collaborative Editing (Edit Access)
Note: View-only sharing is in MVP (see Phase 4.2). This section covers *edit* collaboration.

- [ ] BoardCollaborator model: board_id, user_id, role (editor), invited_at, accepted_at
- [ ] ActivityLog model: id, board_id, user_id, action, target_type, target_id, metadata, created_at
- [ ] Invite collaborators with edit access by email/username
- [ ] Explicit accept/decline for edit collaboration (unlike view-only which is immediate)
- [ ] Activity log for shared boards (who changed what)
- [ ] Visible change indicators (no silent edits)
- [ ] Optional change notifications for collaborators (opt-in, not push)
- [ ] Version history or diff view for shared boards
