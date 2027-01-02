# Boardwalker Product, API, and Database Design

This document consolidates the current product scope from `README.md` and `IMPLEMENTATION.md` into a single reference for features, API design, and database design.
- This file is the **canonical source of truth** for product behavior, API contracts, and database invariants. `IMPLEMENTATION.md` defines build order, checkpoints, and validation workflow; if the two documents ever diverge on behavior or wire format, this file wins.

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
- Tile visibility inherits from containing boards by default; the owner may independently mark a tile `public` to loosen visibility (e.g. share a single tile from an otherwise private board). Tile visibility never tightens board access, and `link_shared` is not a valid tile visibility.
- Signed image URLs generated at read time.

### 3. Image Processing Features

- Validate uploads by content type, size, magic bytes, and dimensions.
- Reject SVG uploads.
- Detect and constrain animated images.
- Generate optimized variants:
  - thumbnail
  - display
  - original
- Output encoding policy for MVP:
  - `thumbnail`: static WebP for all accepted assets
  - `display`: static WebP for non-animated assets only
  - `original`: metadata-stripped master at original resolution; non-animated assets preserve their supported raster family (`jpeg`, `png`, or `webp`), while animated assets preserve their animated container and omit `display`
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
- Owner-toggleable per-tile public sharing: an owner may mark a single tile `public` (`PATCH /api/tiles/:id` with `{ "visibility": "public" }`) to share that tile anonymously without changing the visibility of any containing board. Tile visibility never tightens board access; toggling back to `private` only restores inheritance.
- Link-shared boards accessible via high-entropy tokens stored as tracked `BoardShareLink` records; only `token_prefix` + `token_hash` are stored server-side.
- Boards may have multiple active share links, each with an optional owner-defined name.
- Link-shared URLs do not expire automatically; each tokenized URL remains valid until the owner deletes/revokes that specific link.
- Anonymous viewing of `link_shared` boards requires the tokenized URL; the plain `/boards/[id]` route is not sufficient unless the board is also `public`.
- Viewer grants via `BoardViewer` apply only to `private` boards and do not bypass token-only access for `link_shared` boards, unless the grant has `can_add`.
- A grant with `can_add` opens the board at any visibility and lets that person add their own tiles and take them back. They cannot edit the board, its sharing or other people's tiles. The board owner can remove any tile from the board but not edit it. `notes` stay with the tile's owner.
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
- MVP bookmarks do **not** preserve share-token context; non-owners therefore cannot bookmark `link_shared` boards or tiles whose only visibility path is a share token.

### 7. API and Automation Features

- Public JSON API for core operations.
- Scoped API key creation, listing, and revocation.
- Default API key scopes support non-destructive integrations (`boards:read`, `boards:write`, `tiles:read`, `tiles:write`, `search:read`) without granting destructive access.
- Destructive scopes such as `boards:delete` and `tiles:delete` are explicit opt-ins rather than defaults.
- Permanent delete and other security-sensitive account operations are not part of the public API-key surface.
- LLM-friendly API behaviors such as:
  - board suggestions when tile placement is omitted
  - optional `board_hint`
  - optional `multi` extraction behavior
  - clear action-oriented errors
- MCP server exposing board and tile operations.
- Health endpoint.
- Cleanup cron endpoint.
- Board export as JSON, ZIP, or PDF for MVP.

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
- API keys authenticate as the key owner, but only within the scopes explicitly granted to that key; they do not bypass ownership, visibility, or viewer-grant checks.
- New API keys default to non-destructive integration scopes (`boards:read`, `boards:write`, `tiles:read`, `tiles:write`, `search:read`).
- Destructive scopes such as `boards:delete` and `tiles:delete` require explicit opt-in at key creation time and should be visually warned in the UI.
- Permanent delete, API key lifecycle management via API key, and comparable security-sensitive operations remain session-authenticated or operational-secret-only rather than API-key-authenticated.
- Public routes allow anonymous access only where explicitly documented, including conditionally public detail reads for `public` boards and tiles reachable from `public` boards.
- Public Route Handlers that optionally accept API keys use an explicit optional-auth pattern: no `Authorization` header means anonymous access, a valid bearer key authenticates the caller, and a malformed or invalid bearer key returns `401` rather than falling back to anonymous behavior.
- On conditional public routes that also accept a `share_token` query parameter, authentication is evaluated first: an invalid bearer header is always a hard `401`; a valid bearer key contributes authenticated user context; and a presented `share_token` may be evaluated as a supplemental access path for `link_shared` boards after successful bearer parsing.
- Operational routes may use non-user secrets instead of API keys, such as `CRON_SECRET` for scheduled cleanup.
- Cookie auth and API key auth should not be mixed on the same private endpoint.
- Route Handlers never consult cookies; cookie/session auth remains exclusive to Server Actions and SSR page requests.

### Authorization Model

- Authorization is enforced server-side only.
- Ownership and visibility checks are included in every query path.
- API-key-authenticated requests must satisfy both the normal ownership/visibility rules and the key's granted scopes.
- Missing or invalid credentials return `401`; valid credentials without the required scope return `403`.
- Board owners can view, edit, delete, export, and share their own boards.
- `BoardViewer` grants allow authenticated invitees to view private boards shared with them.
- Public board access never implies mutation rights.

### API Conventions

- RESTful JSON endpoints.
- Consistent structured JSON responses with a top-level `data` field for resource payloads.
- Top-level collection endpoints use `PaginatedListResponseDto<T>`, shaped as `{ data: T[], next_cursor: string | null }`.
- Single-resource reads and writes return `data: { ... }`. Exception: `POST /api/tiles` always returns `data: TileDetailDto[]` (see below).
- `POST /api/tiles` uses a stable success envelope for both single-create and `multi: true` flows; shape is `data: TileDetailDto[]`, with one element for normal create and multiple elements for multi-save.
- `POST /api/tiles/preview` returns `data: { images: [{ src, alt, width, height }], page_title, page_url }`.
- `GET /api/bookmarks` returns a grouped object (`data: { tiles, boards, users }`) rather than a flat array, since bookmarks span three resource types.
- Cursor-based pagination applies to top-level tile/board/search list surfaces; `GET /api/boards/:id` and `GET /api/boards/by-token/:token` are the intentional nested-pagination exception, where the embedded `tiles` subcollection carries its own `next_cursor` field inside `BoardDetailDto`.
- Standard list/search query params use `cursor` and `pageSize`; search endpoints additionally use `q`, board lists additionally use `sort` and `filter`, board-scoped search additionally accepts `share_token`, and share-link management accepts `include_revoked` where documented.
- Rate-limit headers on throttled routes:
  - `X-RateLimit-Limit`
  - `X-RateLimit-Remaining`
  - `X-RateLimit-Reset`
- Signed image URLs are generated at response time rather than stored in the database.

Wire-format exceptions:
- `GET /api/health` returns `{ "status": "ok" }` directly, with no `data` envelope.
- `GET /api/oembed` returns a standards-compliant oEmbed JSON document directly, with no `data` envelope.
- `GET /api/boards/:id/export?format=json` returns `data: BoardExportDto`.
- `GET /api/boards/:id/export?format=zip|pdf` returns binary bodies (`application/zip` or `application/pdf`), not JSON envelopes.

Successful mutation conventions:
- Unless documented otherwise, successful `POST` / `PATCH` / restore / duplicate routes return the mutated canonical resource DTO under `data`.
- Successful `DELETE` / revoke routes return `data: SuccessDto`.
- Association-only mutations return compact DTOs rather than whole-resource re-fetch payloads:
  - board add-to-board: `BoardTilePlacementDto`
  - board move-between-boards: `BoardTileMoveDto`
  - bookmark create: `BookmarkCreatedDto`

Canonical error envelope:
- All non-2xx responses omit `data`.
- Error shape: `{ "error": { "code": string, "message": string, "details"?: [{ "field"?: string, "code"?: string, "message": string }] } }`
- Status mapping:
  - `400` malformed JSON, unsupported export format, invalid query param, invalid/expired cursor
  - `401` missing or invalid API key/session/cron secret
  - `404` resource missing or not accessible to the caller
  - `409` duplicate association or duplicate bookmark / already-present relation
  - `413` upload too large or storage quota exceeded
  - `422` field validation or semantic input failure (for example no viewer identifier match, invalid visibility transition input)
  - `429` rate-limited requests
  - `503` required infrastructure missing outside `local` / `test` (for example rate-limit backend misconfiguration)

### Canonical DTOs

Use these wire contracts consistently across Server Actions and `/api/*` Route Handlers. All `id`, `*_id`, and owner references are UUID strings. All timestamps are ISO-8601 strings.

```typescript
type UUID = string
type IsoDateTime = string
type Visibility = 'private' | 'public' | 'link_shared'

type PaginatedListResponseDto<T> = {
  data: T[]
  next_cursor: string | null
}

type TileImageDto = {
  thumbnail_url: string
  display_url: string | null
  original_url: string
  width: number
  height: number
  animated: boolean
}

type TileListItemDto = {
  id: UUID
  owner_id: UUID
  title: string | null
  caption: string | null
  source_url: string | null
  image: TileImageDto
  created_at: IsoDateTime
  updated_at: IsoDateTime
}

type TileDetailDto = TileListItemDto & {
  metadata: {
    page_title?: string
    page_description?: string
    extracted_from?: string
  } | null
  notes?: string | null
  accessible_boards?: Array<{ id: UUID; name: string }>
}

type BoardPlacementSuggestionDto = {
  id: UUID
  name: string
  description: string | null
  visibility: Visibility
}

type BoardListItemDto = {
  id: UUID
  owner_id: UUID
  name: string
  description: string | null
  visibility: Visibility
  tile_count: number
  created_at: IsoDateTime
  updated_at: IsoDateTime
}

type BoardTileDto = TileListItemDto & {
  board_tile_created_at: IsoDateTime
}

type BoardDetailDto = {
  id: UUID
  owner_id: UUID
  name: string
  description: string | null
  visibility: Visibility
  owner: { id: UUID; username: string | null }
  tiles: BoardTileDto[]
  next_cursor: string | null
  created_at: IsoDateTime
  updated_at: IsoDateTime
}

type TilePreviewImageDto = {
  src: string
  alt: string | null
  width: number | null
  height: number | null
}

type TilePreviewDto = {
  images: TilePreviewImageDto[]
  page_title: string | null
  page_url: string
}

type ShareLinkListItemDto = {
  id: UUID
  name: string | null
  created_at: IsoDateTime
  revoked_at: IsoDateTime | null
}

type ShareLinkCreatedDto = ShareLinkListItemDto & {
  share_token: string
  share_url: string
}

type ViewerListItemDto = {
  user_id: UUID
  email: string
  username: string | null
  invited_at: IsoDateTime
}

type BookmarkGroupsDto = {
  tiles: TileListItemDto[]
  boards: BoardListItemDto[]
  users: Array<{ id: UUID; username: string | null; created_at: IsoDateTime }>
}

type TrashItemDto =
  | ({ type: 'tile'; deleted_at: IsoDateTime } & TileListItemDto)
  | ({ type: 'board'; deleted_at: IsoDateTime } & BoardListItemDto)

type ApiKeyScope =
  | 'boards:read'
  | 'boards:write'
  | 'boards:delete'
  | 'tiles:read'
  | 'tiles:write'
  | 'tiles:delete'
  | 'search:read'

type ApiKeyListItemDto = {
  id: UUID
  name: string
  scopes: ApiKeyScope[]
  key_prefix: string
  last_used_at: IsoDateTime | null
  revoked_at: IsoDateTime | null
  created_at: IsoDateTime
}

type ApiKeyCreatedDto = ApiKeyListItemDto & {
  key: string
}

type SuccessDto = {
  success: true
}

type BoardTilePlacementDto = {
  board_id: UUID
  tile_id: UUID
}

type BoardTileMoveDto = {
  tile_id: UUID
  source_board_id: UUID
  destination_board_id: UUID
}

type BookmarkCreatedDto = {
  type: 'tile' | 'board' | 'user'
  target_id: UUID
}

type MeDto = {
  id: UUID
  email: string
  username: string | null
  storage_used: number
  storage_limit: number
  created_at: IsoDateTime
}

type BoardExportDto = {
  exported_at: IsoDateTime
  board: Omit<BoardDetailDto, 'tiles' | 'next_cursor'>
  tiles: TileDetailDto[]
}

type TileCreateResponseDto = {
  data: TileDetailDto[]
  suggestions?: {
    boards: BoardPlacementSuggestionDto[]
  }
}

```
DTO serialization rules:
- `notes` is omitted entirely for non-owners, not returned as `null`.
- `GET /api/boards/:id/share-links` returns active links by default (`revoked_at IS NULL`); revoked rows remain stored for audit/history and may be included explicitly via `include_revoked=true`.
- Share-link list/detail DTOs never include raw tokens except the one-time create response `ShareLinkCreatedDto`.
- Top-level paginated collection routes return `PaginatedListResponseDto<T>`; `GET /api/boards/:id` and `GET /api/boards/by-token/:token` intentionally keep `next_cursor` nested inside `BoardDetailDto` because the cursor paginates the embedded `tiles` array, not the board resource itself.
- `GET /api/boards/:id` and `GET /api/boards/by-token/:token` share the same `BoardDetailDto` body shape.
- Search endpoints reuse `TileListItemDto` and `BoardListItemDto` item shapes rather than inventing search-only payloads.
- `GET /api/boards/:id/export?format=json` uses `BoardExportDto`; `zip` and `pdf` are not JSON DTOs.
- Successful `DELETE` / revoke routes return `data: SuccessDto`; resource-creation/update routes return the canonical resource DTO unless the endpoint explicitly uses `ShareLinkCreatedDto`, `ApiKeyCreatedDto`, `BoardTilePlacementDto`, `BoardTileMoveDto`, or `BookmarkCreatedDto`.

### Public Endpoints

#### System

- `GET /api/health` returns only a minimal liveness payload such as `{ status: "ok" }`; it does not expose version or database connectivity details

#### Public sharing and embeds

- `GET /api/boards/by-token/:token`
- `GET /api/oembed` — the `url` query parameter must resolve to an app-origin tile URL (`<APP_ORIGIN>/tiles/:id`); board URLs, share URLs, and foreign URLs are rejected with 404 and are never fetched or resolved
- `GET /api/users/:id/boards`
- `GET /api/boards/:id` for `public` boards when called anonymously
- `GET /api/tiles/:id` when called anonymously and either `Tile.visibility = 'public'` or the tile is reachable from at least one `public` board

#### Public search behavior

- `GET /api/search/tiles`
- `GET /api/search/boards`
- `GET /api/search/boards/:id/tiles` is a conditional endpoint: anonymous access is allowed for `public` boards and for `link_shared` boards when a valid `share_token` query parameter is presented; authenticated owners/viewers may search boards they can access.

Anonymous search is limited to `public` content and still respects board access rules.
Authenticated global search (`GET /api/search/tiles`, `GET /api/search/boards`) searches the requester's accessible resources via ownership, `public` visibility, and `BoardViewer` access to `private` boards.
`link_shared` boards are intentionally excluded from global discovery/search for non-owners; token-based access is supported only on the board-scoped endpoint via `share_token`.
For `GET /api/search/boards/:id/tiles`, a valid bearer key and a valid `share_token` may be combined on the same request: the bearer key contributes `userId`, the token contributes link-share capability, and board access succeeds if either authorized path is sufficient after bearer parsing completes.

### Private API-Key Endpoints

These `/api/*` Route Handlers use `Authorization: Bearer <api_key>` authentication. Cookie/session auth is reserved for Server Actions in the first-party UI and is not accepted on these private API routes.

#### Tiles

- `GET /api/tiles`
- `GET /api/tiles/:id` for owner/authorized reads when anonymous public-read conditions do not apply
- `POST /api/tiles`
- `POST /api/tiles/preview`
- `PATCH /api/tiles/:id`
- `DELETE /api/tiles/:id` (returns `data: SuccessDto`)
- `POST /api/tiles/:id/duplicate` (returns `data: TileDetailDto`)
- `POST /api/tiles/:id/restore` (returns `data: TileDetailDto`)

#### Tile creation

`POST /api/tiles` supports multiple creation modes:
- upload
- direct image URL
- page URL extraction
- multi-image extraction with `multi: true`

Request contract:
- Upload mode uses `multipart/form-data` with file field `file`.
- Upload mode may include optional form fields `board_id` or `board_hint`.
- URL mode uses JSON body `{ url, selected_image_url?, board_id?, board_hint?, multi? }`.
- `url` may point either to a direct image resource or to an HTML page to extract from.
- `file` and `url` are mutually exclusive.
- `board_id` and `board_hint` are mutually exclusive.
- `multi` is allowed only in JSON URL mode and only when `url` resolves to an HTML page; it is invalid for direct-image URLs and file uploads.
- `selected_image_url` is allowed only when `url` resolves to an HTML page and `multi` is not `true`; it identifies which preview candidate image to save.
- If `url` resolves to HTML and `selected_image_url` is omitted, the server saves the top-ranked qualifying candidate by default.

Response contract:
- success responses must keep the same top-level shape across creation modes
- response shape: `data: TileDetailDto[]`
- single-image creation returns one tile in the array; `multi: true` returns one element per saved tile

Preview contract:
- The first-party UI should use a Server Action for preview/extraction, while `POST /api/tiles/preview` exposes the same behavior to API-key clients without persisting a tile.
- `POST /api/tiles/preview` accepts JSON body `{ url }`, where `url` must resolve to an HTML page, not a direct image.
- Success response shape is `data: { images: [{ src, alt, width, height }], page_title, page_url }`.
- Each returned `images[].src` is a normalized absolute remote image URL, not a persisted asset reference; clients may pass one of those values back as `selected_image_url` to `POST /api/tiles`.
- Source attribution rule: direct-image ingests store the direct image URL in `source_url`; page ingests store the page URL in `source_url` and the chosen remote image URL in `metadata.extracted_from`.

#### Boards

- `GET /api/boards` (query params: `cursor?`, `pageSize?`, `sort?`, `filter?`). `filter` values: `owned` (boards the requester owns), `shared` (boards the requester can access via `BoardViewer` on `private` boards, or any board with `can_add`; excludes `link_shared` token-based access), `writable` (boards the requester owns or has `can_add` on), `all` (`owned` + `shared`, default). `sort` values: `updated_at_desc` (default), `created_at_desc`, `name_asc`, `name_desc`
- `GET /api/boards/:id` for owner/viewer reads when anonymous public-read conditions do not apply
- `POST /api/boards`
- `PATCH /api/boards/:id`
- `DELETE /api/boards/:id` (returns `data: SuccessDto`)
- `POST /api/boards/:id/restore` (returns `data: BoardDetailDto`)
- `POST /api/boards/:id/tiles` (body: `{ tile_id }`; returns `data: BoardTilePlacementDto`; also used for copy-to-board because copy attaches the same owned tile to another board rather than cloning the `Tile` record). Requester must own both the destination board and the tile; if the tile is already on the board, return `409`; enforce a hard limit of 50,000 tiles per board
- `DELETE /api/boards/:id/tiles/:tileId` (returns `data: SuccessDto`)
- `POST /api/boards/:id/tiles/:tileId/move` (body: `{ destination_board_id }`; returns `data: BoardTileMoveDto`)

#### Sharing

- `GET /api/boards/:id/share-links` (owner-only; default returns active links only, optional query param `include_revoked=true` includes revoked rows)
- `POST /api/boards/:id/share-links` (owner-only; returns `data: ShareLinkCreatedDto`, including the one-time `share_token` and canonical `share_url`)
- `DELETE /api/boards/:id/share-links/:linkId` (owner-only; sets `revoked_at`, row retained for audit; returns `data: SuccessDto`)
- `GET /api/boards/:id/viewers` (owner-only; returns `data: ViewerListItemDto[]`)
- `POST /api/boards/:id/viewers` (owner-only) for `private` boards, or any board with `can_add: true`, resolving to an existing user by canonicalized email or username from body `{ identifier: string, can_add?: boolean }`, returning a validation error if no user matches, and returning `data: ViewerListItemDto`
- `PATCH /api/boards/:id/viewers/:userId` (owner-only; body `{ can_add: boolean }`; returns `data: SuccessDto`)
- `DELETE /api/boards/:id/viewers/:userId` (owner-only; returns `data: SuccessDto`)

#### Bookmarks

- `GET /api/bookmarks` (returns grouped object: `data: { tiles, boards, users }`)
- `POST /api/bookmarks` (body: `{ type, target_id }`; returns `data: BookmarkCreatedDto`) — bookmark creation requires direct resource access that does not depend on share-token context, so non-owners cannot bookmark `link_shared` boards or tiles whose only visibility path is a `share_token`
- `DELETE /api/bookmarks/:type/:targetId` (type is `tile`, `board`, or `user`; returns `data: SuccessDto`)

#### Trash

- `GET /api/trash` (returns mixed list with a `type` discriminator on each item: `"tile"` or `"board"`)
- `DELETE /api/trash/tiles/:id` (permanently delete one soft-deleted tile, freeing storage quota immediately; returns `data: SuccessDto`)
- `DELETE /api/trash/boards/:id` (permanently delete one soft-deleted board; returns `data: SuccessDto`)
- `DELETE /api/trash` (permanently delete all soft-deleted items for the requesting user; returns `data: SuccessDto`)

#### Session-Only Endpoints

These routes require session/cookie authentication and reject API keys. They cover security-sensitive account operations.

- `GET /api/me` — current user profile
- `PATCH /api/me` — update profile (username)
- `POST /api/keys` (returns plaintext once in `data.key`)
- `GET /api/keys`
- `DELETE /api/keys/:id` (returns `data: SuccessDto`)

#### Export

- `GET /api/boards/:id/export?format=json|zip|pdf` — MVP feature; JSON returns `data: BoardExportDto`, while ZIP/PDF return binary bodies

#### Cron / operations

- `GET /api/cron/cleanup` — Vercel Cron only supports GET; acceptable here because the operation is idempotent and the endpoint is hardened with `CRON_SECRET` (constant-time comparison), redacted auth logging, `Cache-Control: no-store`, and `X-Robots-Tag: noindex`

### Endpoint Behavior Notes

#### Tile creation

Tile-creation request, response, and preview contracts are defined above in the private endpoint section and are authoritative for wire format.

Additional behavior note:
- Tile creation is atomic across storage, DB row creation, and quota accounting: only commit the `Tile` row plus `storage_used` increment after all required object writes and metadata extraction succeed. If any later step fails after object writes begin, perform best-effort synchronous cleanup of the written objects before returning an error; do not leave a successful quota increment or visible `Tile` row behind a failed create.

#### Share-token handling

- `GET /api/boards/:id` and board list responses never return raw share tokens.
- `GET /api/boards/by-token/:token` performs candidate lookup by `BoardShareLink.token_prefix` and verifies `BoardShareLink.token_hash` in constant time.
- Revoked share-link rows remain stored for audit/history; default share-link list responses omit them unless `include_revoked=true` is requested.
- `GET /api/search/boards/:id/tiles` accepts share-token access only via `?share_token=...`; token-bearing requests are never supported on global search endpoints.
- On conditional public routes, malformed bearer credentials still return `401` before any share-token evaluation; valid bearer credentials may coexist with `share_token` as supplemental board access context.
- Boards may have multiple active share links; deleting one link invalidates only that token.
- Share links do not expire automatically; a tokenized board URL remains valid until that specific link is deleted/revoked.
- If a raw share token is lost, the owner creates a new link rather than retrieving the old token.

#### Search

- Tile search covers `title` and `caption`.
- Board search covers `name` and `description`.
- Anonymous search includes only `public` boards and tiles reachable from `public` boards.
- Authenticated global search includes the requester's accessible resources via ownership, `public` visibility, and `BoardViewer` access.
- `link_shared` boards are intentionally unlisted and excluded from token-less global discovery/search for non-owners.
- Tiles that are reachable only via `link_shared` boards are not anonymously available through standalone tile endpoints.
- Board-scoped search must still honor board visibility rules, including valid `share_token` query-param access for `link_shared` boards.

#### Pagination

List endpoints use cursor pagination with signed cursors.
Default request params are `cursor` and `pageSize` (default 50, max 100). Board lists additionally accept `sort` and `filter`; search endpoints additionally accept `q`; board-scoped search may also accept `share_token`.
- Top-level list/search responses use `{ data, next_cursor }`; board detail is the intentional exception where `next_cursor` paginates the embedded `tiles` collection inside `data`.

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

ID strategy:
- Every primary key in the application database is a UUID string.
- `User.id` mirrors the Supabase Auth UUID.
- All app-owned rows (`Tile`, `Board`, `BoardShareLink`, bookmark tables, API keys, etc.) also use UUID primary keys.
- Seed/test fixtures use fixed deterministic UUID literals so tests exercise the same schema types as production.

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
- `id` is the Supabase Auth UUID and is stored as a UUID-shaped string in Prisma/Postgres.
- `email` is canonicalized via lowercase + trim and is unique on the canonical form in the app DB.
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
- `image_sizes.display` and `bytes_display` are nullable for animated assets; animated formats store `thumbnail` plus `original`, and display contexts fall back to the original asset.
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
- `Board.updated_at` must be explicitly bumped (manual `updated_at = now()` in the same transaction) whenever tiles are added to, removed from, moved to, or copied to the board. Prisma's `@updatedAt` only fires on direct `Board` row updates, not on `BoardTile` changes. Without this, the default `updated_at_desc` sort will not reflect recent tile activity.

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
- raw token format is `bws_` + 24 random bytes (base64url encoded, ~36 chars total); the raw token is shown only once at link creation time.
- `token_prefix` stores the first 8 chars after `bws_` for candidate lookup.
- `token_hash` stores `HMAC-SHA256` of the full raw token using server-side `SHARE_TOKEN_PEPPER`; verification uses candidate lookup plus constant-time compare.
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
- `user_id` must differ from `bookmarked_user_id` (self-bookmarks are rejected).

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

`name_asc` and `name_desc` use case-insensitive ordering on `LOWER(Board.name)`; the stored name casing is preserved for display, and `boardId` is the stable tiebreaker in both SQL ordering and cursor payloads.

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
- Quota is incremented only in the same database transaction that commits the `Tile` row after all required object writes succeed.
- Quota is decremented only when purge permanently removes files.
- If object writes succeed but DB persistence fails, the create flow must synchronously attempt to delete the uploaded objects before returning an error; failed creates must not leave a committed `Tile` row or quota increment behind.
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
- Public anonymous routes other than `/api/health` are rate-limited with IP-based throttles in MVP; missing Upstash config is allowed only in `local`/`test` and otherwise fails closed.

## Recommended Use of This Document

Use this file as the concise product and systems reference for:
- planning implementation work
- reviewing feature completeness
- aligning API routes with domain behavior
- aligning Prisma schema and migrations with product requirements
- onboarding future contributors or agents
