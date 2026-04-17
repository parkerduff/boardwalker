# Boardwalker Product, API, and Database Design

This document consolidates the current product scope from `README.md` and `IMPLEMENTATION.md` into a single reference for features, API design, and database design.

## Product Summary

Boardwalker is a tool for collecting, arranging, and sharing visual material without feeds, algorithmic ranking, or social pressure.

Core product objects:
- Tiles: individual visual artifacts with stable URLs, attribution, and lightweight metadata.
- Boards: ordered collections of tiles with clear ownership and share controls.
- Private navigation: bookmarks and search for finding material later.
- Public access where appropriate: public boards, link-shared boards, tile pages, and embed previews.

## Product Principles

- No home feed.
- No algorithmic ranking or recommendation surfaces.
- No trending, popularity metrics, likes, or notifications.
- No follower graph or social-network behavior.
- No infinite-scroll passive consumption loops.
- No forced login for viewing shared/public resources when avoidable.
- No automatic organization or AI-imposed structure.
- No implicit collaboration.

## Feature Set

### 1. Authentication and Access Control

- Email/password authentication via Supabase Auth.
- OAuth login via Google and GitHub.
- Invite-only registration controlled by `INVITE_ONLY` and an `AllowedEmail` table.
- Session-based auth for the web UI via Server Actions.
- API key auth for private `/api/*` endpoints.
- Password reset flow.
- Session persistence in cookies.
- Optional test auth bypass is allowed only when `APP_ENV` is explicitly set to `local` or `test` AND `ENABLE_TEST_AUTH_BYPASS=true` AND `TEST_USER_ID` is non-empty. `APP_ENV` is the primary trust boundary; `NODE_ENV` alone is not sufficient (Vercel preview/staging runs with `NODE_ENV=production` but is not local/test). Request-aware header checks (host/origin, loopback-only filters) may be used only as supplemental guards, never as proof by themselves. The server must refuse to start if `APP_ENV` is anything other than `local`/`test` and the bypass variables are configured.
- Server-enforced authorization for all reads and writes.
- Shared-private-board access via explicit viewer grants.

### 2. Tile Features

- Create a tile by:
  - file upload
  - drag-and-drop upload
  - direct image URL
  - page URL with extracted candidate images
- Multi-image extraction from a page URL.
- The first-party UI uses a Server Action for preview/extraction; external clients use the API-key route `POST /api/tiles/preview`; both call the same service-layer logic.
- Stable tile URL at `/tiles/[id]`.
- Title, caption, source attribution, and metadata (public-facing).
- Notes: owner-only freeform text, rendered only when the requester owns the tile; stripped from all non-owner responses, embeds, and search indexing. Owner-initiated exports may include notes.
- Automatic extraction of source metadata from URL ingest.
- Duplicate tile.
- Soft-delete tile.
- Restore tile from trash.
- Tile detail page with boardless rendering.
- Tile visibility derived from ownership and board access.
- Signed image URLs generated at read time.

### 3. Image Processing Features

- Validate uploads by content type, size, magic bytes, and dimensions.
- Reject SVG uploads.
- Detect and constrain animated images.
- Generate optimized variants:
  - thumbnail
  - display
  - original
- Extract authoritative image width and height server-side.
- Private storage bucket with signed URL access.

### 4. Board Features

- Create board with name, description, and visibility.
- Stable board URL at `/boards/[id]`.
- Link-sharing URLs at `/b/[share_token]`, where each share link has its own token and the raw token is shown only at link creation time.
- Visibility modes:
  - `private`
  - `public`
  - `link_shared`
- Paginated board display.
- Sortable board lists (`updated_at_desc`, `created_at_desc`, `name_asc`, `name_desc`).
- Masonry layout using `@chenglou/pretext`.
- Add, remove, move, and copy tiles across boards.
- Rename board.
- Soft-delete board.
- Restore board from trash.
- Shared-with-me board listing for invited viewers.

### 5. Sharing Features

- Public boards viewable without login.
- Link-shared boards accessible via high-entropy tokens stored as tracked `BoardShareLink` records; only `token_prefix` + `token_hash` are stored server-side.
- Boards may have multiple active share links, each with an optional owner-defined name.
- Link-shared URLs do not expire automatically; each tokenized URL remains valid until the owner deletes/revokes that specific link.
- Anonymous viewing of `link_shared` boards requires the tokenized URL; the plain `/boards/[id]` route is not sufficient unless the board is also `public`.
- Viewer grants via `BoardViewer` apply only to `private` boards and do not bypass token-only access for `link_shared` boards.
- Owners can list active share links and delete individual links without affecting the board's other links.
- Private-board viewer invites for existing users only.
- Viewer invites resolve to an existing user by canonicalized email or username; there is no pending/pre-invite-by-email record in MVP.
- Viewer revocation.
- Read-only access for non-owners.
- oEmbed endpoint for tiles.
- Open Graph previews.

### 6. Discovery and Navigation Features

- Search tiles by keyword.
- Search boards by keyword.
- Search within a board.
- Browse all of a user's own tiles, including unboarded tiles.
- Browse own boards.
- Browse public boards by owner.
- Browse tiles within a board.
- Bookmark tiles, boards, and users.
- Private bookmarks list grouped by type.

### 7. API and Automation Features

- Public JSON API for core operations.
- API key creation, listing, and revocation.
- LLM-friendly API behaviors such as:
  - board suggestions when tile placement is omitted
  - optional `board_hint`
  - optional `multi` extraction behavior
  - clear action-oriented errors
- MCP server exposing board and tile operations.
- Health endpoint.
- Cleanup cron endpoint.

### 8. Safety, Limits, and Operational Features

- SSRF protections for URL ingest, including public-IP-only resolution, internal-host blocking, rebinding checks, and a redirect limit of 5.
- HTML fetches allow only `text/html` and `application/xhtml+xml` and enforce a 2MB streaming byte cap.
- Image fetches allow only `image/*` and enforce a 20MB streaming byte cap.
- Image uploads are re-encoded into validated variants and strip EXIF, GPS, XMP, and IPTC metadata.
- CORS for `/api/*` defaults to same-origin; explicit browser allowlists are opt-in, and authenticated routes never use `Access-Control-Allow-Origin: *`.
- Rate limiting for auth, uploads, and API usage fails closed outside local/test if Upstash configuration is missing.
- Cleanup cron uses `CRON_SECRET` with constant-time comparison, no-store/noindex responses, and redacted request logging.
- Storage quota tracking per user.
- Soft-delete retention with scheduled purge after 30 days.
- Retryable cleanup for failed storage deletions.

### 9. Nice-to-Have Features

- Board export as JSON, ZIP, or PDF.
- Mobile-optimized interactions.
- Help/FAQ page.
- Accessibility improvements.
- Batch tile operations.

## API Design

### API Architecture

Boardwalker uses two server entrypoint styles backed by the same service-layer business logic:

- Server Actions:
  - used by the first-party web UI
  - authenticated via cookies/session
- Route Handlers under `/api/*`:
  - used by external clients, scripts, MCP, and terminal testing
  - authenticated via API key unless explicitly public or operationally secured

This keeps business rules centralized while allowing both browser and programmatic clients.

When the UI needs a capability that is also useful to external clients, expose both a Server Action and a Route Handler that delegate to the same service function rather than letting the first-party UI call a private API-key-only endpoint directly.

### Authentication Model

- UI mutations use cookie/session auth.
- Private `/api/*` routes use `Authorization: Bearer <api_key>`.
- API keys authenticate as the key owner and inherit that user's normal permissions; they do not bypass ownership, visibility, or viewer-grant checks.
- Public routes allow anonymous access only where explicitly documented, including conditionally public detail reads for `public` boards and tiles reachable from `public` boards.
- Operational routes may use non-user secrets instead of API keys, such as `CRON_SECRET` for scheduled cleanup.
- Cookie auth and API key auth should not be mixed on the same private endpoint.

### Authorization Model

- Authorization is enforced server-side only.
- Ownership and visibility checks are included in every query path.
- Inaccessible private resources return `404` instead of `403` to avoid leaking existence.

### API Conventions

- RESTful JSON endpoints.
- Consistent structured JSON responses with a top-level `data` field for resource payloads.
- List endpoints return `data: [...]` plus pagination metadata such as `next_cursor` when applicable.
- Single-resource reads and writes return `data: { ... }`. Exception: `POST /api/tiles` always returns `data: Tile[]` (see below).
- `POST /api/tiles` uses a stable success envelope for both single-create and `multi: true` flows; shape is `data: Tile[]`, with one element for normal create and multiple elements for multi-save.
- `GET /api/bookmarks` returns a grouped object (`data: { tiles: [...], boards: [...], users: [...] }`) rather than a flat array, since bookmarks span three resource types.
- Cursor-based pagination for tile and board listing surfaces.
- Rate-limit headers on throttled routes:
  - `X-RateLimit-Limit`
  - `X-RateLimit-Remaining`
  - `X-RateLimit-Reset`
- Signed image URLs are generated at response time rather than stored in the database.

### Public Endpoints

#### System

- `GET /api/health` returns only a minimal liveness payload such as `{ status: "ok" }`; it does not expose version or database connectivity details

#### Public sharing and embeds

- `GET /api/boards/by-token/:token`
- `GET /api/oembed` — the `url` query parameter must resolve to an app-origin tile URL (`<APP_ORIGIN>/tiles/:id`); board URLs, share URLs, and foreign URLs are rejected with 404 and are never fetched or resolved
- `GET /api/users/:id/boards`
- `GET /api/boards/:id` for `public` boards when called anonymously
- `GET /api/tiles/:id` when the tile is reachable from at least one `public` board and called anonymously

#### Public search behavior

- `GET /api/search/tiles`
- `GET /api/search/boards`
- `GET /api/search/boards/:id/tiles` is a conditional endpoint: anonymous access is allowed for `public` boards and for `link_shared` boards when a valid share token is presented in request context; authenticated owners/viewers may search boards they can access.

Public search is limited to `public` content and still respects board access rules. `link_shared` boards are intentionally excluded from search and discovery surfaces.

### Private API-Key Endpoints

These `/api/*` Route Handlers use `Authorization: Bearer <api_key>` authentication. Cookie/session auth is reserved for Server Actions in the first-party UI and is not accepted on these private API routes.

#### User profile

- `GET /api/me`
- `PATCH /api/me`

#### Tiles

- `GET /api/tiles`
- `GET /api/tiles/:id` for owner/authorized reads when anonymous public-read conditions do not apply
- `POST /api/tiles`
- `POST /api/tiles/preview`
- `PATCH /api/tiles/:id`
- `DELETE /api/tiles/:id`
- `POST /api/tiles/:id/duplicate`
- `POST /api/tiles/:id/restore`

#### Boards

- `GET /api/boards`
- `GET /api/boards/:id` for owner/viewer reads when anonymous public-read conditions do not apply
- `POST /api/boards`
- `PATCH /api/boards/:id`
- `DELETE /api/boards/:id`
- `POST /api/boards/:id/restore`
- `POST /api/boards/:id/tiles`
- `DELETE /api/boards/:id/tiles/:tileId`
- `POST /api/boards/:id/tiles/:tileId/move` (body: `{ destination_board_id }`)

#### Sharing

- `GET /api/boards/:id/share-links` (owner-only)
- `POST /api/boards/:id/share-links` (owner-only; returns the raw share token once in `data.share_token`)
- `DELETE /api/boards/:id/share-links/:linkId` (owner-only; sets `revoked_at`, row retained for audit)
- `GET /api/boards/:id/viewers` (owner-only)
- `POST /api/boards/:id/viewers` (owner-only) for `private` boards only, resolving to an existing user by canonicalized email or username and returning a validation error if no user matches
- `DELETE /api/boards/:id/viewers/:userId` (owner-only)

#### Bookmarks

- `GET /api/bookmarks` (returns grouped object: `data: { tiles, boards, users }`)
- `POST /api/bookmarks` (body: `{ type, target_id }`)
- `DELETE /api/bookmarks/:type/:targetId` (type is `tile`, `board`, or `user`)

#### Trash

- `GET /api/trash` (returns mixed list with a `type` discriminator on each item: `"tile"` or `"board"`)
- `DELETE /api/trash/tiles/:id` (permanently delete one soft-deleted tile, freeing storage quota immediately)
- `DELETE /api/trash/boards/:id` (permanently delete one soft-deleted board)
- `DELETE /api/trash` (permanently delete all soft-deleted items for the requesting user)

#### API keys

- `POST /api/keys` (returns plaintext once in `data.key`)
- `GET /api/keys`
- `DELETE /api/keys/:id`

#### Export

- `GET /api/boards/:id/export?format=json|zip|pdf`

#### Cron / operations

- `GET /api/cron/cleanup` — Vercel Cron only supports GET; acceptable here because the operation is idempotent and the endpoint is hardened with `CRON_SECRET` (constant-time comparison), redacted auth logging, `Cache-Control: no-store`, and `X-Robots-Tag: noindex`

### Endpoint Behavior Notes

#### Tile creation

`POST /api/tiles` supports multiple creation modes:
- upload
- direct image URL
- page URL extraction
- multi-image extraction with `multi: true`

Response contract:
- success responses should keep the same top-level shape across creation modes
- recommended shape: `data: Tile[]`
- single-image creation returns one tile in the array; `multi: true` returns one element per saved tile

Optional request helpers:
- `board_id`
- `board_hint`
- `multi`

Multi-image semantics:
- `multi: true` creation is atomic. If the set of qualifying candidates would exceed the requester's remaining upload quota or storage quota, the server rejects the whole batch (HTTP 429 for upload quota, 413 for storage quota) and saves no tiles. The error payload includes the remaining upload slots and bytes available so the client can narrow the candidate set and retry.

The first-party UI should use a Server Action for preview/extraction, while `POST /api/tiles/preview` exposes the same behavior to API-key clients without persisting a tile.

#### Board listing

`GET /api/boards` supports `filter` values:
- `owned`
- `shared`
- `all`

`GET /api/boards` supports `sort` values:
- `updated_at_desc` (default)
- `created_at_desc`
- `name_asc`
- `name_desc`

`Board.updated_at` must be explicitly bumped whenever tiles are added to, removed from, moved to, or copied to the board. Prisma's `@updatedAt` only fires on direct row updates to the `Board` table, so tile-related `BoardTile` changes require a manual `Board.updated_at = now()` update in the same transaction. Without this, the default `updated_at_desc` sort will not reflect recent tile activity.

Board-list cursors must encode the active sort's resume value plus `boardId` as a stable tiebreaker so pagination works correctly across all supported sort modes.

#### Share-token handling

- `GET /api/boards/:id` and board list responses never return raw share tokens.
- `GET /api/boards/by-token/:token` performs candidate lookup by `BoardShareLink.token_prefix` and verifies `BoardShareLink.token_hash` in constant time.
- Boards may have multiple active share links; deleting one link invalidates only that token.
- Share links do not expire automatically; a tokenized board URL remains valid until that specific link is deleted/revoked.
- If a raw share token is lost, the owner creates a new link rather than retrieving the old token.

#### Search

- Tile search covers `title` and `caption`.
- Board search covers `name` and `description`.
- Anonymous search includes only `public` boards and tiles reachable from `public` boards.
- `link_shared` boards are intentionally unlisted and excluded from search/discovery.
- Tiles that are reachable only via `link_shared` boards are not anonymously available through standalone tile endpoints.
- Board-scoped search must still honor board visibility rules, including valid presented share-token access for `link_shared` boards.

#### Pagination

List endpoints use cursor pagination with signed cursors.

Board-detail tile cursor payload:
- `boardId`
- `createdAt`
- `tileId`
- `direction`
- `pageSize`
- `issuedAt`

Board-list cursor payload:
- `sort`
- `sortValue`
- `boardId`
- `filter`
- `direction`
- `pageSize`
- `issuedAt`

`sortValue` stores the active resume value for the selected board-list sort (`updated_at`, `created_at`, or `name`), and `boardId` is the stable tiebreaker when multiple boards share the same sort value.

All Tiles cursor payload:
- `ownerId`
- `createdAt`
- `tileId`
- `direction`
- `pageSize`
- `issuedAt`

Cursors are HMAC-signed and expire after 24 hours.

### LLM- and MCP-Oriented Design

The API is explicitly designed to be friendly to agents and scripted clients:
- clear resource names
- predictable endpoint layout
- board names and descriptions returned for context
- optional placement hints on tile creation
- clear validation and remediation errors
- MCP tools for listing boards, retrieving boards, creating tiles, searching, and organizing content

## Database Design

### Database Platform

- PostgreSQL via Supabase.
- Prisma as the primary ORM.
- Prisma raw SQL migrations where needed for generated columns and full-text search.

### Core Tables

#### `User`

Purpose:
- application user profile and quota tracking

Fields:
- `id`
- `email`
- `username`
- `storage_used`
- `created_at`
- `updated_at`

Notes:
- `username` is optional and stored canonicalized to lowercase ASCII; allowed characters are `[a-z0-9_]`, length 3–30. Uniqueness is enforced on the canonical form (case-insensitive unique index or `CITEXT`); `NULL` usernames are allowed and excluded from the uniqueness check. All lookups and invites match against the canonical form.
- Default storage limit is 100 GB at the product level and is exposed to clients as a configuration-derived constant (for example in `GET /api/me` responses), not as a per-user column.

#### `AllowedEmail`

Purpose:
- invite-only registration allowlist

Fields:
- `id`
- `email`
- `created_by`
- `note`
- `created_at`

Notes:
- email is canonicalized and unique.

#### `Tile`

Purpose:
- canonical record for an uploaded or ingested visual artifact

Fields:
- `id`
- `owner_id`
- `image_sizes`
- `image_width`
- `image_height`
- `bytes_original`
- `bytes_thumbnail`
- `bytes_display`
- `source_url`
- `title`
- `caption`
- `notes`
- `metadata`
- `deleted_at`
- `purge_pending`
- `created_at`
- `updated_at`

Notes:
- `image_sizes` stores storage paths, not public URLs.
- `metadata` may include page-derived values such as page title and description.
- `notes` is owner-only; response serializers must omit it for non-owner viewers, and the search vector never indexes it.
- Stored image variants do not preserve embedded EXIF/GPS/XMP/IPTC metadata from the original upload.
- `deleted_at` implements soft delete.

#### `Board`

Purpose:
- named collection of tiles with visibility and ordering policy

Fields:
- `id`
- `owner_id`
- `name`
- `description`
- `visibility`
- `deleted_at`
- `created_at`
- `updated_at`

Notes:
- `visibility` is one of `private`, `public`, `link_shared`.
- Visibility changes via `PATCH /api/boards/:id` trigger side-effects: **any transition *→ `private` auto-revokes all active `BoardShareLink` records** (symmetric across `link_shared → private` and `public → private`); `link_shared → public` leaves share-link rows active but token URLs dormant until visibility returns to `link_shared`; other transitions leave existing share-link and viewer records as-is (dormant or redundant).
- Share-token access additionally requires `Board.visibility = 'link_shared'` AND `Board.deleted_at IS NULL`; visibility is the primary gate and revocation is belt-and-suspenders.

#### `BoardShareLink`

Purpose:
- tracked capability link for anonymous `link_shared` board access

Fields:
- `id`
- `board_id`
- `name`
- `token_prefix`
- `token_hash`
- `created_at`
- `revoked_at`

Notes:
- `name` is optional and owner-defined for management/UI labeling.
- raw tokens are never stored; verification uses `token_prefix` candidate lookup plus constant-time compare on `token_hash`.
- active links are rows where `revoked_at IS NULL`.

#### `BoardTile`

Purpose:
- many-to-many join between boards and tiles with ordering

Fields:
- `board_id`
- `tile_id`
- `created_at`

Notes:
- composite primary key `@@id([board_id, tile_id])`.
- board detail views sort tiles by `created_at` descending in MVP.

#### `TileBookmark`

Fields:
- `id`
- `user_id`
- `tile_id`
- `created_at`

Constraint:
- unique on `(user_id, tile_id)`.

#### `BoardBookmark`

Fields:
- `id`
- `user_id`
- `board_id`
- `created_at`

Constraint:
- unique on `(user_id, board_id)`.

#### `UserBookmark`

Fields:
- `id`
- `user_id`
- `bookmarked_user_id`
- `created_at`

Constraint:
- unique on `(user_id, bookmarked_user_id)`.

#### `ApiKey`

Purpose:
- programmatic auth for private API access

Fields:
- `id`
- `user_id`
- `key_prefix`
- `key_hash`
- `name`
- `last_used_at`
- `revoked_at`
- `created_at`

Notes:
- plaintext key is shown once.
- keys are stored hashed, with a server-side pepper.

#### `BoardViewer`

Purpose:
- explicit read-only sharing of private boards

Fields:
- `board_id`
- `user_id`
- `invited_by`
- `invited_at`

Notes:
- stores `user_id`, not email, for durable references.
- composite primary key `@@id([board_id, user_id])` to prevent duplicate invites.

### Relationships

- One `User` owns many `Tile` records.
- One `User` owns many `Board` records.
- One `Board` can have many `BoardShareLink` records.
- `Board` and `Tile` are many-to-many through `BoardTile`.
- One `User` can bookmark many tiles, boards, and users.
- One `Board` can have many invited viewers through `BoardViewer`.
- One `User` can have many `ApiKey` records.
- One `User` can create many `AllowedEmail` records.

### Access and Visibility Model in the Database

- Ownership is always explicit through foreign keys.
- Board access is determined by:
  - ownership
  - `visibility`
  - `BoardViewer` for `private` boards only
  - valid presented share token verified against an active `BoardShareLink` for `link_shared` boards
- Tile visibility is not independently shared; it is derived from ownership or accessible board membership.
- Standalone tile URLs and `GET /api/tiles/:id` do not accept share-token context; anonymous standalone access requires at least one containing `public` board.
- Bookmarks are always private to the bookmarking user.

### Ordering Design

Board detail views sort tiles by `BoardTile.created_at` descending in MVP.

Board lists support server-side sorting by:
- `updated_at_desc`
- `created_at_desc`
- `name_asc`
- `name_desc`

Manual drag reordering is intentionally deferred to a future enhancement.

### Search Design

Boardwalker uses PostgreSQL full-text search with generated `tsvector` columns.

Search coverage:
- `Tile`: `title`, `caption`
- `Board`: `name`, `description`

Implementation notes:
- generated columns are stored in Postgres
- GIN indexes are added for search performance
- Prisma raw SQL migrations are used for the generated-column setup
- English text search configuration is the MVP default

### Soft Delete and Cleanup Design

Soft-deleted entities:
- `Tile`
- `Board`

Rules:
- soft delete sets `deleted_at`
- related `BoardTile` rows are hard-deleted on tile or board delete
- restore brings back the entity, but not previous board placements
- scheduled cleanup permanently deletes records older than 30 days
- failed storage cleanup is retried using `purge_pending`

### Storage Accounting Design

- `storage_used` is tracked on `User`.
- Tile records store byte sizes for original and derived assets.
- Quota is incremented after successful object writes.
- Quota is decremented only when purge permanently removes files.
- A future admin reconciliation path can recompute storage if drift occurs.

### Key Indexes and Constraints

Primary/important indexes:
- `Tile.owner_id`
- `Board.owner_id`
- `BoardShareLink.token_prefix` (non-unique index; collisions resolved by hash comparison)
- `BoardShareLink(board_id, revoked_at)`
- `BoardTile(board_id, created_at, tile_id)`
- `BoardTile(board_id, tile_id)` — uniqueness enforced by composite PK
- `BoardViewer(board_id)`
- `BoardViewer(user_id)`
- `BoardViewer(board_id, user_id)` — uniqueness enforced by composite PK
- `ApiKey(key_prefix)`
- `TileBookmark(user_id)`
- `BoardBookmark(user_id)`
- `UserBookmark(user_id)`
- unique bookmark composites per bookmark table
- partial indexes for active rows where `deleted_at IS NULL`
- GIN indexes for `search_vector` columns

## Implementation Notes and Invariants

- Middleware should not query the database.
- Service-layer functions are the authoritative location for business logic.
- Server Actions and Route Handlers are thin adapters over the same services.
- Signed image URLs are generated dynamically and expire.
- Private resources should fail closed.
- Empty allowlist with `INVITE_ONLY=true` intentionally blocks all signups.
- `link_shared` is not truly private; possession of the link grants access.

## Recommended Use of This Document

Use this file as the concise product and systems reference for:
- planning implementation work
- reviewing feature completeness
- aligning API routes with domain behavior
- aligning Prisma schema and migrations with product requirements
- onboarding future contributors or agents
