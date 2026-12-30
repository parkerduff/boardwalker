# Boardwalker Implementation Plan

**Execution tracks**:
- **Core Build Track (agent-first)**: Phases 1-7 plus Phase 8.1-8.3. Optimize for long autonomous runs with tight validation loops, local/dev infrastructure, and terminal-verifiable checkpoints.
- **Endgame Track (manual / real-environment)**: Phase 8.4 and Phase 9. Reserve browser-only, provider-dependent, and deployment-dependent verification for the end, after the core build is stable.
- **Rule**: If a capability can be proven via unit, integration, contract, curl smoke, or controlled local E2E, keep it in the Core Build Track. Only defer work that truly depends on real browsers, third-party providers, email delivery, or deployed infrastructure.
- **Contract ownership**: `PRODUCT_API_DB_DESIGN.md` is the canonical source of truth for product behavior, API contracts, and database invariants. This file defines implementation order, checkpoints, and validation workflow. If the two documents ever diverge on behavior or wire format, follow `PRODUCT_API_DB_DESIGN.md` and update this plan to match.

## Phase 1: Foundation

**Dependencies**: None (start here)

**Recommended build order** (complete each sprint's gate before starting the next):

| Sprint | Sections | What to build |
|--------|----------|---------------|
| **1A** | 1.1 → 1.8 → 1.9 → 1.2 | Project setup, Prisma schema + migrations, adapter interfaces + implementations |
| **1B** | 1.3 → 1.4 → 1.5 → 1.7 | Auth flows, service-layer pattern, access helpers, security/SSRF |
| **1C** | 1.10 | Mock adapters, seed data, test helpers, dev auth bypass |

§1.6 is reference-only (authorization rules for §1.5 helpers). Read it during Sprint 1B but nothing to implement separately.

**Sprint gates:**
- **1A**: `npm run build && npx tsc --noEmit && npx prisma validate && npx prisma migrate status`
- **1B**: `npm run build && npm run test:unit -- -t "auth" && npm run test:unit -- -t "SSRF" && npm run test:unit -- -t "upload validation"`
- **1C**: Run the full §1.11 validation checkpoint

### 1.1 Project Setup
- [x] Initialize Next.js project with TypeScript
- [x] Set up Tailwind CSS v4
- [x] Install `@chenglou/pretext` for text measurement / masonry tile layout
- [x] Configure ESLint and Prettier
- [x] Set up test framework (Vitest for unit/integration, Playwright for E2E)
- [ ] Set up CI pipeline (GitHub Actions: lint, typecheck, test on PR)
- [ ] Enable Dependabot for automated security updates
- [ ] Set up Supabase project (Postgres + Auth + Storage)
- [x] Configure Prisma with Supabase Postgres connection

### 1.2 Adapter Layer
- [x] Create `StorageAdapter` interface (upload, delete, getSignedUrl)
- [x] Implement `SupabaseStorageAdapter`
- [x] Create `AuthAdapter` interface (signIn, signOut, getSession, getUser)
- [x] Implement `SupabaseAuthAdapter`
- [x] Set up dependency injection / provider pattern for adapters

### 1.3 Authentication
- [x] User registration and login (via AuthAdapter)
- [x] **Invite-only registration**: Gate signup via email allowlist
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
- [x] Session management (persist session in cookies, refresh tokens, logout clears session)
- [x] Password reset flow (email link, token expiry, password update)
- [x] OAuth providers (Google, GitHub) via Supabase Auth — note: these may require occasional reauthorization if providers change policies
- [x] Sync Supabase Auth user to Prisma User model (on first authenticated request only; lazy materialization in MVP; no webhook sync path in MVP)
- [x] CSRF protection for state-changing requests (Server Actions provide built-in CSRF protection)

**CSRF notes**:
- Session-authenticated routes (cookies): use Next.js Server Actions (built-in CSRF protection) or double-submit cookie pattern for custom Route Handlers
- API key routes (`Authorization: Bearer`): CSRF not applicable (no ambient credentials)
- Same-site cookies (`SameSite=Lax`) provide baseline protection for most cases

### 1.4 Auth + Data Access Policy

> **Reference only** — no standalone implementation tasks. This section defines the service-layer architecture pattern applied throughout Phases 2–6 as each feature is built. Review it before starting Sprint 1B.

**Architecture**: Server-first auth with Supabase Auth SSR.

**Authoritative backend layer**:
- Business logic lives in application/domain service functions (for example: `createTileFromUrl`, `listBoards`, `createBoardShareLink`, `addBookmark`)
- Server Actions are thin adapters for cookie/session-authenticated UI mutations
- `/api/*` Route Handlers are thin adapters for API key or public HTTP access
- MCP tools, cron jobs, and any future automation entrypoints should call the same service functions rather than re-implementing business rules
- Keep service functions application-specific and lightweight; avoid generic repository/abstraction layers that add indirection without improving correctness or reuse

**Session handling**:
- Session is read from cookies server-side via `@supabase/ssr` in middleware and Server Components
- Client components receive session as props or via React context (read-only, advisory)
- Never trust client-provided session data for authorization decisions
- **Middleware does no database queries**; it only establishes SSR auth client and handles route gating. All authorization checks happen in Route Handlers, Server Actions, or RSC data fetching.

**Authorization enforcement**:
- All data reads/writes are authorized **server-side only** (application services called from Route Handlers, Server Actions, and RSC data fetching)
- UI may hide elements based on permissions, but this is cosmetic—server enforces truth
- Every database query includes ownership/permission checks (no "fetch all, filter later")

**API routes**:
- **UI mutations**: use Server Actions (cookie/session auth). No API key needed.
- **Private `/api/*` routes**: API key auth via `Authorization: Bearer` header, with per-key scopes enforced server-side. No cookie auth.
- **Public `/api/*` routes**: anonymous access allowed where explicitly documented (`/api/health`, `/api/oembed`, `/api/boards/by-token/:token`) plus conditionally public read routes (`GET /api/boards/:id` for `public` boards, `GET /api/tiles/:id` when the tile is `public` itself or reachable from at least one `public` board). These routes use an explicit **optional API-key** pattern: no `Authorization` header = anonymous request; valid bearer key = authenticated-as-owner request; malformed or invalid bearer key = `401`. Public Route Handlers never consult cookies.
- **Conditional public routes with `share_token`**: parse bearer auth first. Invalid bearer credentials are always a hard `401`, never ignored because a share token is present. After successful bearer parsing, a valid `share_token` may be evaluated as a supplemental access path for `link_shared` boards.
- Never mix cookie auth and API key auth on the same private endpoint. The boundary is: Server Actions for the web UI, Route Handlers for the external/public API.
- When the web UI needs a capability that also exists for external clients (for example, URL preview/extraction), expose it twice: a Server Action for the first-party UI and a private `/api/*` Route Handler for API-key clients. Both adapters must call the same service-layer function.
- Default API-key scopes should support common integrations without destructive access: `boards:read`, `boards:write`, `tiles:read`, `tiles:write`, `search:read`.
- Destructive scopes such as `boards:delete` and `tiles:delete` must be explicit opt-ins rather than defaults.
- Permanent delete, API-key lifecycle mutations via API key, and similarly security-sensitive operations should remain session-authenticated or use operational secrets only.
- Server Actions and Route Handlers should validate/authenticate at the edge, then delegate to the same service-layer function for the actual operation.

### 1.5 Data Access Helpers

**Tasks**:
- [x] Implement `requireSessionUser()` — throws 401 if no valid session; returns authenticated user
- [x] Replace `requireApiKeyUser()` with scoped API-key auth context that returns the owner plus the key's granted scopes
- [x] Replace `getOptionalApiKeyUser()` with an optional scoped-auth helper for public routes
- [x] Implement `requireBoardAccess()` — check order: owner → public → BoardViewer → link_shared+token; else 404
- [x] Implement `requireTileAccess()` — returns tile + accessible boards; 404 if no access
- [x] Add centralized scope guards (for example `requireApiKeyScope(...)`) that return `403` for insufficient scope
- [x] Update destructive Route Handlers so API keys require explicit delete scopes, and keep permanent delete/session-security operations unavailable to API keys

To enforce "server enforces truth" consistently, define reusable helpers:

```typescript
// lib/auth/helpers.ts
async function requireSessionUser(context: { headers: Headers }): Promise<User>
// Throws 401 if no valid session; returns authenticated user
// Dev/test bypass, when enabled, may use request-aware header context as a supplemental localhost-only check,
// but must never trust Host/Origin alone as the primary security boundary because those headers are user-controlled

async function requireApiKeyAuth(request: Request): Promise<{ user: User, apiKeyId: string, scopes: ApiKeyScope[] }>
// Parses Authorization header, validates key, returns scoped auth context, throws 401 if invalid

async function getOptionalApiKeyAuth(request: Request): Promise<{ user: User, apiKeyId: string, scopes: ApiKeyScope[] } | null>
// Returns null when Authorization header is absent, returns scoped auth context when a valid API key is presented,
// and throws 401 when a bearer header is present but invalid. Public Route Handlers should use this instead of
// silently treating malformed credentials as anonymous. Never reads cookies.

function requireApiKeyScope(auth: { scopes: ApiKeyScope[] }, scope: ApiKeyScope): void
// Throws 403 when the key is valid but does not include the required scope

async function requireBoardAccess(boardId: string, options?: { userId?: string, shareToken?: string }): Promise<Board>
// Check order: (1) owner → always allowed, (2) public → read-only, (3) private + BoardViewer → read-only, (4) link_shared + valid shareToken → read-only
// All other cases → 404 (never 403, to avoid leaking existence)
// Note: authenticated non-owners accessing a link_shared board via /boards/[id] without a shareToken fall through all checks and get 404; this is intentional

async function requireTileAccess(tileId: string, userId?: string): Promise<{ tile: Tile, accessibleBoards: Board[] }>
// Returns tile + list of boards the requester can access for standalone tile reads (owner, public, or invited-viewer access; no share-token context)
// Owner can always access their own tiles, even if not on any board
// Tiles that are reachable only via link_shared boards are not anonymously accessible via /tiles/[id] or GET /api/tiles/:id
// Throws 404 if not owner AND no accessible boards contain the tile
```

Use these in service-layer functions and any edge adapters that need auth/bootstrap context. Prevents permission drift across endpoints.

### 1.6 Permissions Matrix

> **Reference only** — no implementation tasks. This matrix defines the authorization rules enforced by the §1.5 helpers and tested in the §1.11 checkpoint.

**Board visibility modes**:
| Mode | Owner | Logged-in non-owner | Anonymous |
|------|-------|---------------------|----------|
| `private` | Full access | Invited viewers only (404 otherwise) | No access (404) |
| `public` | Full access | Read-only | Read-only |
| `link_shared` | Full access | Read-only (with token) | Read-only (with token) |

**Board access rules**:
- `private`: Only owner and invited viewers (via `BoardViewer`) can view. Truly private — no public access. Returns 404 to others.
- `public`: Anyone can view via `/boards/[id]`. Fully public, indexed, discoverable.
- `link_shared`: Anyone with an active `/b/[share_token]` URL can view — **not private**. The link is unguessable but grants access to anyone who has it. Treat as "unlisted public."
- `BoardViewer` grants apply only to `private` boards; viewer invites are not used to bypass `public` or `link_shared` routing rules.
- Boards may have multiple active share links. Each link is tracked separately and may have an optional owner-defined name for management.
- Share links do **not** expire automatically. Each tokenized URL remains stable until that specific link is explicitly deleted/revoked by the owner.
- Anonymous viewing requires the tokenized URL; the plain `/boards/[id]` URL is not sufficient unless the board is also `public`.
- **Gating control**: See §1.3 for `INVITE_ONLY` rules.

**Visibility change side-effects** (when `PATCH /api/boards/:id` changes `visibility`):
- **Any transition *→ `private` auto-revokes all active `BoardShareLink` records** (set `revoked_at = now()` in the same transaction). Applies to `link_shared → private` and `public → private` alike. This makes owner intent ("the board is now private") the single source of truth and prevents dormant share links from resurrecting if the access check logic ever changes.
- `link_shared` → `public`: Active `BoardShareLink` records are left as-is, but share-token URLs no longer grant access while the board is `public` because visibility is the primary gate. If the board later returns to `link_shared`, any still-active links become usable again.
- `private` → `public`: Existing `BoardViewer` records are left as-is (they become redundant but harmless; owner can clean up manually).
- `private` → `link_shared`: Existing `BoardViewer` records are left as-is (they become dormant; `BoardViewer` applies only to `private` boards).
- `public` → `link_shared`: No automatic side-effects; board becomes token-only for non-owners immediately.

**Access-check invariant**: Regardless of side-effects above, a presented share token grants board access **only when** `Board.visibility = 'link_shared'` AND the matching `BoardShareLink.revoked_at IS NULL` AND `Board.deleted_at IS NULL`. Visibility is the primary gate; revocation is belt-and-suspenders.

**URL routing**:
- `/boards/[id]`: returns 404 unless `public` OR owner OR in `BoardViewer` for a `private` board
- `/b/[share_token]`: returns board only when `Board.visibility = 'link_shared'` and the link is not revoked; otherwise 404
- `/tiles/[id]`: stable, ID-based

**Tile visibility** (inherits from boards by default; owners may independently loosen a single tile to `public`):
- Owner can always view their own tiles (even if not on any board)
- **Default (inherited)**: `Tile.visibility = 'private'`. Non-owners may view the tile only when they can view at least one containing board; anonymous standalone access requires at least one containing `public` board. Tiles that exist only on `private` or `link_shared` boards remain hidden from non-owners on this default path.
- **Owner override**: `Tile.visibility = 'public'` makes the tile itself anonymously readable and discoverable even when none of its containing boards are `public`. This is a one-way loosening; tile visibility never tightens what its boards already grant. Setting a tile back to `private` only restores inheritance — non-owners can still see it via any containing `public` board.
- `Tile.visibility = 'link_shared'` is **not supported**; tiles do not have their own share tokens. The PATCH validator accepts only `private` or `public`.
- Independent tile publication never exposes containing boards: anonymous viewers of a publicly toggled tile see only the tile itself, not the names, descriptions, or existence of any board it lives on.
- Loosening a tile to `public` does **not** expose owner-only `notes`; the notes-stripping rules apply uniformly to every non-owner response, including standalone public-tile reads.
- **`/tiles/[id]` rendering rules**:
  - Page never requires a board param; always renders tile in "boardless" context
  - Shows tile image, title, caption, source attribution, metadata
  - For authenticated users: shows "Appears on: [list of accessible board names]" (names only, no descriptions or other metadata)
  - For anonymous users: "Appears on" list is **omitted entirely** (prevents any board metadata leakage)
  - Never leak private board names to users who can't access them
  - Never show board count or any hint about inaccessible boards

**Bookmarks**: Always private to the bookmarking user. Not visible to others.
- MVP bookmarks do **not** preserve share-token context; non-owners therefore cannot bookmark `link_shared` boards or tiles whose only visibility path is a share token.

**API key scope**: Keys authenticate as the key owner within explicitly granted scopes. Default scopes support non-destructive integrations (`boards:read`, `boards:write`, `tiles:read`, `tiles:write`, `search:read`); destructive scopes such as `boards:delete` and `tiles:delete` are explicit opt-ins; permanent delete and comparable security-sensitive operations remain unavailable to API keys. Scoped keys still never bypass ownership/visibility rules or gain admin-style cross-user access.

### 1.7 Security & Trust Boundaries

**Tasks**:
- [x] Implement URL validation module (scheme allowlist, port allowlist, credential rejection)
- [x] Implement SSRF protection (DNS resolution, private IP blocking, DNS rebinding prevention)
- [x] Implement streaming byte counter for HTML fetch (2MB) and image fetch (20MB) size limits
- [x] Implement upload validation pipeline (magic bytes, SVG rejection, max dimensions, EXIF stripping, animated image limits)
- [ ] Configure storage bucket as private with signed URL access
- [x] Set Content-Security-Policy headers (`img-src`, `default-src`, `script-src`)
- [x] Configure CORS for `/api/*` routes (default same-origin, never `*` on authenticated routes)

**URL ingest protections** (two-phase fetch):

All fetches:
- **Scheme allowlist**: `http`, `https` only (reject `file://`, `ftp://`, `data:`, etc.)
- **Port allowlist**: 80, 443 only (reject non-standard ports)
- **Reject URLs with credentials**: no `user:pass@host` patterns
- Resolve the hostname before connect and allow only **globally routable public IPs** for every returned A/AAAA record
- Reject loopback, private, link-local, unique-local, carrier-grade NAT, multicast, unspecified, reserved/test/documentation ranges, and IPv4-mapped IPv6 forms that resolve to non-public targets
- Block `localhost`, `*.local`, and other internal hostnames even before DNS resolution
- Re-resolve DNS immediately before fetch and verify the final connection target is still public (prevent DNS rebinding)
- Timeout: 10s connect, 30s total
- Max redirects: 5

**Phase 1: HTML page fetch** (to extract metadata and image candidates):
- Content-Type allowlist: `text/html`, `application/xhtml+xml`
- Max size: 2MB — **enforce via streaming byte counter**, abort when exceeded (do not trust `Content-Length`)
- Parse only; do not execute scripts or follow iframes

**Phase 2: Image fetch** (extracted image URL or direct image URL):
- Content-Type allowlist: `image/*`
- Max size: 20MB — **enforce via streaming byte counter**, abort when exceeded (do not trust `Content-Length`)

**Upload validation**:
- **Reject SVGs**: SVG is an XSS vector (embedded scripts, external references); not supported. Only raster and animated formats accepted.
- Max file size: 20MB
- Max pixel dimensions: 16384 x 16384 (guard against decompression bombs)
- **Fail-early strategy**: Read image headers/metadata first (via Sharp) to check dimensions *before* full decode; reject oversized images without buffering full file into memory
- Stream uploads to temp storage with byte cap; do not buffer entire file in memory
- Validate magic bytes match declared content-type
- Strip EXIF, GPS, XMP, and IPTC metadata from all stored image variants; the `original` variant preserves original resolution, not original embedded metadata
- For animated images: max 500 frames, max 30s duration
- Reject files that fail Sharp decode (catches malformed/malicious files)

**Storage bucket policy**:
- Bucket is private; all access via signed URLs
- Signed URLs expire after 1 hour (configurable)
- Never serve a user-uploaded blob verbatim; all served variants should come from validated, metadata-stripped outputs
- Upload paths are namespaced by user ID to prevent enumeration
- Delete operations require ownership verification server-side

**General**:
- All secrets in environment variables, never in code
- API keys hashed before storage (see 6.4)
- Rate limiting enforced server-side (see 7.1)
- **Content Security Policy**: Set `img-src 'self' <supabase-storage-domain>` to restrict image sources; `default-src 'self'`; `script-src 'self'`. Note: `InMemoryStorageAdapter` returns `data:` URLs in test/dev — if CSP is enforced in dev, add `data:` to `img-src` conditionally or skip CSP enforcement in test environments. Tune as needed for OAuth redirects and CDN.
- **CORS**: Default `/api/*` routes to same-origin. Most MCP/external clients are server-side and do not need browser CORS. Only allow explicit browser origins when required, and never use `Access-Control-Allow-Origin: *` on authenticated routes.

### 1.8 Core Data Models

- [x] User: id (**mirrors Supabase Auth `auth.users.id` UUID**), email (**canonicalized via lowercase + trim and unique on the canonical form in the app DB**), username (optional; stored **canonicalized to lowercase ASCII**; allowed characters `[a-z0-9_]` only, 3–30 chars; unique on the canonical form via a case-insensitive unique index such as `CREATE UNIQUE INDEX user_username_lower_idx ON "User" (LOWER(username))` or a `CITEXT` column; `NULL` allowed and excluded from the uniqueness check), storage_used (default 0; enforced against a config-derived `storage_limit` defaulting to 100GB, not a per-user DB column), created_at, updated_at
- [x] AllowedEmail: id, email (unique, canonicalized), created_by (user_id FK, nullable), note (optional), created_at
- [x] Tile: id, owner_id, image_sizes (JSON storage paths: {thumbnail, display?, original}; `display` is nullable for animated assets, which store `thumbnail` + `original` and fall back to `original` in display contexts), image_width (int, NOT NULL, extracted via Sharp), image_height (int, NOT NULL, extracted via Sharp), bytes_original, bytes_thumbnail, bytes_display (nullable for animated assets), source_url, title, caption, notes (optional, max 2000 chars, user-editable, **owner-only** — excluded from all non-owner response serializers and search indexing), metadata (JSON, optional: {page_title, page_description, extracted_from} — auto-populated from URL ingest, not user-editable), deleted_at, purge_pending (default false), created_at, updated_at
- [x] Board: id, owner_id, name, description, visibility, deleted_at, created_at, updated_at
- [x] BoardShareLink: id, board_id, name (optional, max 100 chars), token_prefix (**first 8 chars after the `bws_` prefix for candidate lookup**), token_hash (**HMAC-SHA256 of the full raw token using server-side `SHARE_TOKEN_PEPPER`**), created_at, revoked_at (nullable)
- [x] BoardTile: board_id, tile_id, created_at (**@@id([board_id, tile_id])** composite PK)
- [x] TileBookmark: id, user_id, tile_id, created_at (**UNIQUE(user_id, tile_id)**)
- [x] BoardBookmark: id, user_id, board_id, created_at (**UNIQUE(user_id, board_id)**)
- [x] UserBookmark: id, user_id, bookmarked_user_id, created_at (**UNIQUE(user_id, bookmarked_user_id)**)
- [x] ApiKey: id, user_id, key_prefix, key_hash, name, last_used_at, revoked_at, created_at
- [x] BoardViewer: board_id, user_id (FK), invited_by (user_id FK), invited_at (view-only access for specific users) (**@@id([board_id, user_id])** composite PK)

**Design decisions**:
- Tiles can exist on multiple boards (many-to-many via BoardTile). "Move" removes from source board; "Copy" creates new BoardTile entry.
- Link-shared access is modeled as a one-to-many `Board` → `BoardShareLink` relationship rather than a single token on `Board`.
- Each `BoardShareLink` has its own stable token, optional owner-defined name, and independent revocation/deletion lifecycle.
- Raw share-token format: `bws_` prefix + 24 random bytes (base64url encoded, ~36 chars total). The raw token is shown only once at link creation time; verification uses `token_prefix` candidate lookup plus `HMAC-SHA256` with `SHARE_TOKEN_PEPPER` and constant-time comparison.
- **ID strategy**: every primary key in the application database is a UUID string. `User.id` mirrors the Supabase Auth UUID, and all app-owned rows (`Tile`, `Board`, `BoardShareLink`, bookmarks, API keys, etc.) also use UUID primary keys. Seed/test fixtures must therefore use **fixed deterministic UUID literals**, not human-readable non-UUID placeholders, so migrations and tests exercise the real production type shape.
- Tiles within a board are ordered by `BoardTile.created_at` DESC in MVP (newest first).
- `GET /api/boards` supports server-side sorting for board lists: `updated_at_desc` (default), `created_at_desc`, `name_asc`, `name_desc`, plus `filter=owned|shared|all` for list scope.
- `Board.updated_at` must be explicitly bumped (manual `updated_at = now()` in the same transaction) whenever tiles are added, removed, moved, or copied on the board. Prisma's `@updatedAt` only fires on direct `Board` row updates, not on `BoardTile` changes.
- Manual drag reordering of tiles is deferred; treat it as a future enhancement rather than an MVP requirement.
- Soft-deleted records: Use Prisma Client Extensions (query component) or DB views to filter `deleted_at IS NULL` by default.
- Soft-deleted records are automatically purged after 30 days via scheduled cleanup job (minimizes manual maintenance).
- API keys are stored as hashed values; the plaintext key is shown only once on creation.

**Soft-delete and join table rules**:
- `Tile.deleted_at` set on delete; `BoardTile` rows are **hard-deleted** (no need to restore tile-board associations).
- `Board.deleted_at` set on delete; `BoardTile` rows are **hard-deleted**.
- Restore from "Recently Deleted" restores the entity only; user must re-add to boards manually.
- Rationale: simpler implementation, avoids orphan join rows, and "restore" is rare enough that manual re-association is acceptable.
- **UI note**: Restore confirmation should warn: "Restoring brings the item back, but not its previous board placements."

**Ordering notes**:
- Board tiles paginate in `BoardTile.created_at` DESC order.
- Board lists paginate in the selected sort/filter view; board-list cursors must encode the active sort resume value plus `boardId`, and include both the chosen `sort` and `filter` in cursor validation to prevent replay across different list modes.
- `name_asc` and `name_desc` use case-insensitive ordering on `LOWER(Board.name)`; the stored name casing is preserved for display, and `boardId` is the stable tiebreaker in both SQL ordering and cursor payloads.
- Manual drag reordering is intentionally deferred to a future enhancement pass.
- Image sizes stored as JSON object with paths to each variant (e.g., `{thumbnail: "tiles/abc/thumb.webp", display: "tiles/abc/display.webp", original: "tiles/abc/original.jpg"}`).

### 1.9 Database Setup

- [x] Create Prisma schema file with all models
- [x] Configure Prisma connection to Supabase Postgres
- [x] Run initial migration (`prisma migrate dev`)
- [x] Create seed script for development data
- [x] Set up Prisma Client Extension for soft-delete filtering
- [x] Define database indexes:
  - `Tile.owner_id`, `Board.owner_id` (foreign key lookups)
  - `BoardShareLink.token_prefix` (non-unique index, for candidate link lookups — collisions are resolved by hash comparison, same pattern as `ApiKey.key_prefix`)
  - `BoardShareLink(board_id, revoked_at)` (active link management queries)
  - `BoardTile(board_id, created_at, tile_id)` (composite, for board tile ordering and pagination)
  - `BoardTile(board_id, tile_id)` — uniqueness enforced by composite PK
  - `BoardViewer(board_id)`, `BoardViewer(user_id)` (viewer list and "Shared with me" queries)
  - `BoardViewer(board_id, user_id)` — uniqueness enforced by composite PK
  - `ApiKey(key_prefix)` (candidate lookup during API key auth)
  - `TileBookmark(user_id)`, `BoardBookmark(user_id)`, `UserBookmark(user_id)` (bookmark list queries)
  - `TileBookmark(user_id, tile_id)`, `BoardBookmark(user_id, board_id)`, `UserBookmark(user_id, bookmarked_user_id)` unique constraints (prevent duplicate bookmarks)
  - `deleted_at` partial indexes where `deleted_at IS NULL` (for soft-delete filtering)
  - Note: `search_vector` GIN indexes are added in Phase 5.1 alongside the generated columns

### 1.10 Testing Infrastructure

**Purpose**: Enable an AI agent (or any developer) to fully test every product capability from the terminal, without needing a browser, OAuth provider, or manual UI interaction. Browser-only and real-auth flows are deferred to Phase 8. Every user-facing or externally consumed feature should have at least one automated test at the lowest stable layer.

**Testing approach**:
- Keep the main testing model simple: **unit**, **integration**, **smoke**, **Playwright E2E**, and **manual/ops**
- Use **unit tests** for pure/domain logic and validation helpers
- Use **integration tests** as the main backend proof surface for service functions, DB-backed helpers, Route Handlers, and Server Actions
- Treat API/MCP compatibility checks as a focused subtype of integration when needed (`*.contract.test.ts`), not a separate planning track
- Use **smoke tests** for seeded API and dev-server verification (`curl`, startup, headers, auth gates)
- Use **Playwright E2E** for browser-only UX and real auth/provider behavior
- Use **manual/ops** checklists for deployment- or provider-dependent tasks that are not meaningful product test cases
- Phase checkpoints are implementation milestones only; test suites should be organized by capability so they remain stable as features move or expand

**Test suite organization & naming**:
- Organize tests by capability, not by implementation phase
- File suffixes:
  - `*.unit.test.ts` — pure logic and validation helpers
  - `*.integration.test.ts` — DB-backed services, server actions, and route handlers
  - `*.contract.test.ts` — optional integration subtype for public API/MCP schema, header, and protocol compatibility
  - `*.e2e.spec.ts` — Playwright end-to-end tests
- Use durable capability names in filenames, `describe()` titles, and tags. Examples:
  - `auth.invite-only.unit.test.ts`
  - `tiles.create-from-url.integration.test.ts`
  - `boards.sort.integration.test.ts`
  - `sharing.link-token.contract.test.ts`
  - `bookmarks.privacy.integration.test.ts`
  - `api-keys.revoke.contract.test.ts`
  - `cleanup.cron.integration.test.ts`
  - `help.page.e2e.spec.ts`
- Never include phase numbers in test filenames, suite names, or grep tags
- Prefer capability tags/selectors such as `@auth`, `@tiles`, `@boards`, `@sharing`, `@search`, `@bookmarks`, `@api`, `@cleanup`, `@a11y` instead of phase-oriented labels
- Coverage rule:
  - Every product capability must have at least one automated test
  - If a behavior can be proven below the browser, prefer unit/integration/contract coverage there
  - Add Playwright only for browser-only UX, real auth/session/provider flows, accessibility, responsive/mobile behavior, and critical end-to-end journeys
  - Use config validation or deployment smoke checks for operational tasks that are not meaningful product test cases

**Default agent execution loop**:
- Work in small vertical slices (one capability or sub-capability at a time), not large multi-feature batches
- Before implementing a slice, identify the exact validation commands that must pass for that slice
- After each slice, run the narrowest relevant tests first (targeted unit/integration/contract tests), then run broader regression checks (`build`, `typecheck`, `lint`, and/or related integration smoke tests) before moving on
- Do not begin the next slice while the current slice has failing targeted tests or unexplained regressions
- If a capability cannot be fully validated yet because a dependency is missing, stop at the smallest safe checkpoint and record exactly what remains unverified
- Prefer adding tests before or alongside implementation for high-risk logic (permissions, auth boundaries, deletion/recovery, sharing, quota/rate limiting, parsing/extraction)

**Validation loop expectations**:
- Every task or handoff should end with an explicit validation summary containing:
  - `Implemented`
  - `Tested`
  - `Not tested yet`
  - `Known risks / assumptions`
  - `Next validation step`
- `Tested` entries should name the exact layer used: unit, integration, smoke, Playwright, or manual (optionally note `contract` when that distinction matters)
- `Not tested yet` should be treated as a first-class output, not omitted
- Manual verification should be deferred as long as possible, then done intentionally at the end from a small, clearly enumerated checklist
- No capability should be described as "done" if it lacks either automated coverage or an explicit note explaining why it is still awaiting verification
- Prefer proving backend behavior at the service-layer test surface, then using Route Handlers and Server Actions mainly for adapter/integration coverage

**Canonical test commands**:
- `npm run check` — lint + typecheck + build
- `npm run test:unit` — unit tests only
- `npm run test:integration` — integration tests only
- `npm run test:contract` — focused integration subtype for public API/MCP schema, header, and protocol compatibility
- `npm run test:smoke` — local dev-server smoke tests (including curl-based checks)
- `npm run test:coverage` — coverage report
- `npm run test:e2e` — Playwright end-to-end tests
- `npm run test:accessibility` — accessibility-focused Playwright checks
- Use these canonical commands in CI, agent workflows, and handoff notes. When you need a narrow local run, prefer runner-native targeted filters (for Vitest: `npm run test:unit -- -t "..."` or `npm run test:integration -- -t "..."`) rather than making ad hoc commands the primary automation interface.

**Tasks**:
- [x] Standardize package scripts for validation:
  - `check`, `test:unit`, `test:integration`, `test:contract`, `test:smoke`, `test:coverage`, `test:e2e`, `test:accessibility`
  - Prefer these scripts in CI, agent workflows, and handoff notes
  - Reserve runner-native targeted filtering for local debugging and temporary narrowing only
- [x] Implement `InMemoryStorageAdapter` (`lib/adapters/storage-memory.ts`)
  - Stores files in a `Map<string, Buffer>`
  - `getSignedUrl` returns a deterministic `data:` URL for non-browser unit/integration tests
  - Do not return raw local file paths; keep the adapter contract URL-shaped so tests match production call sites
  - Used in all unit/integration tests; never in production
- [x] Implement `MockAuthAdapter` (`lib/adapters/auth-mock.ts`)
  - Returns a configurable test user for `getSession()` / `getUser()`
  - `signIn`/`signUp` are no-ops that succeed
  - Used in unit tests; never in production
- [x] Dev auth bypass for `requireSessionUser()`:
  - Gate the bypass on an **explicit positive environment classification**, not on the absence of `NODE_ENV=production`. Use a dedicated `APP_ENV` variable with allowed values `local`, `test`, `preview`, `staging`, `production`. The bypass is **only** honored when all of the following are true:
    1. `APP_ENV === 'local' || APP_ENV === 'test'` (fail closed if `APP_ENV` is unset or any other value).
    2. `ENABLE_TEST_AUTH_BYPASS === 'true'`.
    3. `TEST_USER_ID` is set to a non-empty string.
  - `NODE_ENV` alone is insufficient because Vercel preview/staging deployments run with `NODE_ENV=production` but are not local/test.
  - `requireSessionUser()` must receive request/header context for supplemental defense-in-depth checks (for example, a loopback-only request filter), but those checks must **not** replace the `APP_ENV` gate. `Host` and `Origin` are user-controlled and can only augment the decision, never drive it.
  - Allows curl testing of session-protected routes in `APP_ENV=local` or `APP_ENV=test` runtimes only.
  - **Startup check**: if `APP_ENV` is anything other than `local` or `test` and either `ENABLE_TEST_AUTH_BYPASS=true` or `TEST_USER_ID` is set to a non-empty value, the server must **refuse to start** (throw during bootstrap) rather than boot with the bypass disabled-but-configured.
- [x] Seed script (`prisma/seed.ts`):
  - Creates test user: `{ id: "11111111-1111-4111-8111-111111111111", email: "test@boardwalker.dev", username: "testuser" }`
  - Creates a second test user: `{ id: "22222222-2222-4222-8222-222222222222", email: "test2@boardwalker.dev", username: "testuser2" }`
  - Creates API key for test-user-1 with known plaintext: `bwk_test_key_for_development_only_do_not_use_in_prod` (hashed in DB like real keys)
  - Creates API key for test-user-2 with known plaintext: `bwk_test_key_2_for_development_only` (for cross-user permission testing)
  - Creates sample boards with fixed UUIDs (public, private, link-shared) for user-1, plus one public board for user-2
  - Creates tiles with known searchable titles/captions (see seed data table below)
  - Populates `AllowedEmail` table with test emails
  - Idempotent: safe to run multiple times (`upsert` all records)
  - **Safety guard**: refuse to run unless `APP_ENV === 'local' || APP_ENV === 'test'` (same classification used for the auth bypass). Additionally verify `DATABASE_URL` host is a loopback/Docker-service hostname (`localhost`, `127.0.0.1`, `host.docker.internal`, or a known local Docker service name) before writing any rows. Known test credentials must never reach preview/staging/production databases.
- [x] Set `CRON_SECRET` environment variable for cleanup job testing
- [x] `npm run seed` command in `package.json` (runs `prisma db seed` through the same local/test-only safety guard; must refuse non-local/test targets)
- [x] Test helper module (`lib/test/helpers.ts`):
  - `getTestApiKey()` — returns the known test API key
  - `getTestUserId()` — returns the seeded user UUID
  - `resetTestData()` — clears all test data and re-seeds
  - `createTestRequest()` — creates a Request with optional API key
  - `hashApiKey()` / `hashShareToken()` — hashing utilities for tests
  - Note: `callServerAction()` deferred until needed
- [x] Vitest config (`vitest.config.ts`):
  - Sets `APP_ENV=test`, `ENABLE_TEST_AUTH_BYPASS=true`, `TEST_USER_ID=11111111-1111-4111-8111-111111111111` automatically
  - Configures mock adapters as defaults
  - Sets up test database (same Postgres, separate schema or test prefix)

**Seeded test data summary** (frozen — do not change IDs or keys after Phase 1 lands; all later phases reference these fixtures):
| Entity | ID / Key | Notes |
|--------|----------|-------|
| User 1 | `11111111-1111-4111-8111-111111111111` | Primary test user, owns most test data |
| User 2 | `22222222-2222-4222-8222-222222222222` | Secondary user for permission/sharing tests |
| API Key (user 1) | `bwk_test_key_for_development_only_do_not_use_in_prod` | For curl testing as user 1 |
| API Key (user 2) | `bwk_test_key_2_for_development_only` | For curl testing as user 2 (cross-user tests) |
| CRON_SECRET | `test-cron-secret-for-dev` | For cleanup job curl testing |
| Public Board | `33333333-3333-4333-8333-333333333331` | Owned by user 1, visibility=public, has 3 tiles |
| Private Board | `33333333-3333-4333-8333-333333333332` | Owned by user 1, visibility=private |
| Link-shared Board | `33333333-3333-4333-8333-333333333333` | Owned by user 1, visibility=`link_shared`, has active share links |
| Share Link 1 | `44444444-4444-4444-8444-444444444441` | Belongs to the link-shared board, name: `Main Link`, raw token available in seed fixtures |
| User 2 Board | `33333333-3333-4333-8333-333333333334` | Owned by user 2, visibility=public (for browse-by-user tests) |
| Tile 1 | `55555555-5555-4555-8555-555555555551` | Owned by user 1, on the public board, title: "Architecture Photo", caption: "Modern building facade" |
| Tile 2 | `55555555-5555-4555-8555-555555555552` | Owned by user 1, on the public board, title: "Sunset Beach", caption: "Golden hour at the coast" |
| Tile 3 | `55555555-5555-4555-8555-555555555553` | Owned by user 1, on the public board, title: "Vintage Design", caption: "Retro typography poster" |
| Tile 4 | `55555555-5555-4555-8555-555555555554` | Owned by user 1, on the link-shared board |
| Tile 5 | `55555555-5555-4555-8555-555555555555` | Owned by user 1, **only** on the private board (for permission tests) |

### 1.11 Validation Checkpoint

**Terminal-verifiable:**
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

# Local/test seed data loads successfully
# Command must refuse non-local/test databases because it creates known test users and API keys
npm run seed

# Adapter unit tests pass (mock implementations)
npm run test:unit -- -t "StorageAdapter"
npm run test:unit -- -t "AuthAdapter"
npm run test:unit -- -t "InMemoryStorageAdapter"
npm run test:unit -- -t "MockAuthAdapter"

# Data access helper tests pass
npm run test:integration -- -t "requireSessionUser"
npm run test:integration -- -t "requireBoardAccess"
npm run test:integration -- -t "requireApiKeyUser"

# Security & SSRF protection unit tests (1.7)
npm run test:unit -- -t "URL validation"
npm run test:unit -- -t "SSRF"
# Tests: scheme allowlist, port allowlist, private IP blocking, credential rejection,
#        DNS rebinding, redirect limits, streaming byte counter

# Invite-only gate logic unit tests (1.3)
npm run test:unit -- -t "invite-only"
npm run test:unit -- -t "email canonicalization"
# Tests: allowlist check, case-insensitive matching, trim whitespace,
#        INVITE_ONLY=true blocks non-listed, INVITE_ONLY=false allows all,
#        empty allowlist + INVITE_ONLY=true blocks everyone

# Upload validation unit tests (1.7)
npm run test:unit -- -t "upload validation"
# Tests: magic byte verification, SVG rejection, max file size, max dimensions

# Dev auth bypass integration tests (exercise requireSessionUser directly)
npm run test:integration -- -t "requireSessionUser"
npm run test:integration -- -t "dev auth bypass"
# Tests: bypass honored only in explicit local/test runtime with ENABLE_TEST_AUTH_BYPASS=true,
#        TEST_USER_ID present, optional localhost request checks treated as defense-in-depth only,
#        and hard-blocked elsewhere

# Optional local dev smoke: start dev server with bypass env enabled, then hit a route/page
# that is known to call requireSessionUser() from localhost
APP_ENV=local ENABLE_TEST_AUTH_BYPASS=true TEST_USER_ID=11111111-1111-4111-8111-111111111111 npm run dev &
DEV_PID=$!
sleep 5

# Public health check
curl -s http://localhost:3000/api/health | jq

# API key auth works independently of the session bypass
curl -s -H "Authorization: Bearer bwk_test_key_for_development_only_do_not_use_in_prod" \
  http://localhost:3000/api/boards | jq
# Should return test-user-1 boards

# Unauthenticated request is rejected
curl -s http://localhost:3000/api/boards
# Should return 401

# Invalid API key is rejected
curl -s -H "Authorization: Bearer invalid" http://localhost:3000/api/boards
# Should return 401

# /api/me is session-only — API keys are rejected
curl -s -H "Authorization: Bearer bwk_test_key_for_development_only_do_not_use_in_prod" \
  http://localhost:3000/api/me | jq
# Should return 403

# CSP headers present
curl -s -D - http://localhost:3000 2>&1 | grep -i "content-security-policy"
# Should include img-src, default-src, script-src

# CORS headers on API routes
curl -s -D - -H "Origin: https://evil.com" http://localhost:3000/api/health 2>&1 | grep -i "access-control"
# Should NOT include evil.com in allow-origin

kill $DEV_PID
```

**Browser-verifiable (deferred to Phase 8):**
- See Phase 8 `Auth flows` for the centralized browser verification suite.

---

## Shared Primitives (build during or immediately after Phase 1)

The following cross-cutting utilities are consumed by multiple phases. Build them once in Phase 1 (or the earliest phase that needs them) so later work can import rather than reinvent:

- [x] **Canonical error envelope helper** — `apiError(status, code, message, details?)` in `src/lib/api/errors.ts`
- [x] **DTO serializer layer** — `toTileListItemDto`, `toTileDetailDto`, `toBoardListItemDto`, `toBoardDetailDto` in `src/lib/dto/`
- [x] **Cursor sign / parse helpers** — `signCursor(payload, secret)` and `parseCursor(token, secret)` with HMAC-SHA256 signing, TTL enforcement, and cross-resource replay rejection; reused by every paginated endpoint
- [x] **`FIXTURE_ORIGIN` test server** — a minimal static file server at `http://127.0.0.1:4010` serving deterministic test images for URL-ingest curl checks; start it in the test harness or as an npm script so fixture URLs are stable across phases

These items already appear as tasks inside Phase 1 (§1.5, §1.10) or Phase 6 (§6.1); this list is a build-order reminder, not new scope.

---

## Phase 2: Tile Management

**Dependencies**: Phase 1 (1.1-1.2 minimum; 1.7-1.10 for storage/models/testing)

### 2.1 Tile Creation
- [x] Image upload via drag-and-drop (`UploadDropzone` component on dashboard)
- [x] Image upload via file picker (API: `POST /api/tiles` with `multipart/form-data`)
- [x] Paste/enter URL to create tile:
  - Fetch page and extract images (priority: `og:image` → `twitter:image` → largest images on page)
  - Default (UI): present top candidate; create tile with extracted image + source URL
  - If no image found: reject with clear error message
- [x] Multi-image extraction from URL:
  - UI: a Server Action preview helper returns all candidate images; user picks which to save
  - External/API clients: `POST /api/tiles/preview` returns the same candidate set via API key auth
  - API: `POST /api/tiles` with `"multi": true` extracts and saves all qualifying images as separate tiles
  - Qualifying images: filter out icons, tracking pixels, and images below minimum size threshold (e.g., 100x100px)
- [x] Direct image URL: fetch and store the image directly
- [x] Auto-populate source attribution from URL
- [x] Generate stable tile URLs (`/tiles/[id]`)

**API request contract**:
- `POST /api/tiles` supports two input modes only:
  - `multipart/form-data` with file field `file` for uploads; may also include optional `board_id` or `board_hint` form fields
  - JSON body `{ url, selected_image_url?, board_id?, board_hint?, multi? }` for direct-image or page-URL ingest
- `file` and `url` are mutually exclusive
- `board_id` and `board_hint` are mutually exclusive
- `multi` is valid only for JSON URL mode when `url` resolves to an HTML page; reject it for direct-image URLs and file uploads
- `selected_image_url` is valid only when `url` resolves to an HTML page and `multi` is not `true`; it tells the server which preview candidate to persist
- Page-ingest defaulting rule: if `url` resolves to HTML and `selected_image_url` is omitted, the server persists the top-ranked qualifying candidate
- `POST /api/tiles/preview` accepts JSON body `{ url }` only, and `url` must resolve to an HTML page
- `POST /api/tiles/preview` success shape is `data: { images: [{ src, alt, width, height }], page_title, page_url }`
- Each preview `images[].src` is the normalized absolute remote image URL discovered during extraction after SSRF-safe fetching/redirect resolution. It is **not** a proxied URL, a signed storage URL, or a persisted asset reference; clients must call `POST /api/tiles` to save anything.
- Source attribution rule: for direct-image ingest, persist the image URL as `source_url`; for page-URL ingest, persist the page URL as `source_url` and the chosen remote image URL in `metadata.extracted_from`

### 2.2 Image Processing Pipeline
- [x] Validate image format and size on upload
- [x] Record original image dimensions (`image_width`, `image_height`) via Sharp metadata at processing time — required for masonry layout aspect ratio calculations. Always server-extracted; never accepted from client input (API or UI).
- [x] Generate optimized versions via Sharp (thumbnail, display, original)
- [x] Store all sizes in storage adapter
- [x] Serve appropriate size based on context (signed URLs generated at read time)

**Signed URL serving & caching**: DB stores storage paths (not URLs) in `image_sizes`. To avoid per-request latency from Supabase signed URL generation (~500ms), signed URLs are pre-generated and cached:

- **Pre-generated URLs**: `Tile.signed_urls` (JSON: `{thumbnail, display?, original}`) and `Tile.signed_urls_expire_at` store cached signed URLs with 7-day expiry
- **Lazy refresh**: `getTileSignedUrls()` returns cached URLs if valid (with 1-hour buffer before expiry); otherwise regenerates and persists new URLs
- **Upload-time generation**: New tiles get signed URLs generated immediately after storage upload
- **Fallback**: If cached URLs are missing or expired, they're regenerated on first access

This eliminates the ~500ms per-tile latency that would occur with on-demand signing, while maintaining security (URLs still require valid signatures).

**StorageAdapter interface** also supports `getAuthenticatedUrl()` for cookie-based auth (useful for fetch() requests but not `<img>` tags which can't send Authorization headers).

**Supported formats**:

*Static raster formats* (JPEG, PNG, WebP, AVIF):
- Generate all three sizes: thumbnail (200px), display (1200px), original (preserved)
- Convert to WebP for thumbnail/display; keep original format for original
- AVIF decode requires Sharp with libvips built with AVIF support (verify on Vercel)

*Animated formats* (GIF, animated WebP):
- Store original + static thumbnail (first frame extracted as WebP)
- `image_sizes.display` / `bytes_display` remain `NULL`; display contexts fall back to the original asset
- Detect animation via Sharp metadata (`pages > 1` for GIF/WebP)
- Thumbnail generation: extract first frame, resize to 200px, save as WebP
- Rationale: resizing animated images while preserving animation is complex and slow; static thumbnail + original is acceptable for MVP

**Processing approach**: Synchronous on upload. Sharp is fast enough for single-image processing (<500ms for typical images). Thumbnails are generated immediately before returning success to the user. If processing fails, the upload fails with a clear error. No background job queue needed for MVP.
- **Output encoding policy**: `thumbnail` is always static WebP. `display` is static WebP for non-animated assets only. `original` is a metadata-stripped master at original resolution; non-animated assets preserve their supported raster family, while animated assets preserve their animated container and omit `display`.
- **Create atomicity**: Tile creation is atomic across storage writes, DB persistence, and quota accounting. Only commit the `Tile` row plus `storage_used` increment after all required object writes and metadata extraction succeed. If any later step fails after object writes begin, perform best-effort synchronous cleanup of written objects before returning an error.

### 2.3 Tile Display
- [x] Single tile view page (`/tiles/[id]`)
- [x] Title and caption display
- [x] Source attribution with link back (store `source_url` but never render it as executable content — validate scheme is `http`/`https` before rendering as a clickable link to prevent `javascript:` or `data:` XSS)
- [x] Metadata display

### 2.4 Tile Actions
- [x] Edit tile fields (title, caption, notes — all via `PATCH /api/tiles/:id`; the `metadata` JSON column is auto-populated from URL ingest and is not user-editable)
- [x] Delete tile (with confirmation, removes from all boards)
- [x] Duplicate tile (creates new Tile record with copied image files; counts against storage quota)

**Validation rules**:
- Title: max 200 characters, optional
- Caption: max 2000 characters, optional
- Notes: max 2000 characters, optional (user-editable freeform text; **owner-only** — rendered on tile detail view only when the requester is the tile owner, stripped from all non-owner responses including `GET /api/tiles/:id`, board tile lists, and OG/oEmbed previews; owner-initiated exports may include notes; excluded from search indexing)
- Trim whitespace; reject if over limit after trim

**Response-shape rule**:
- `POST /api/tiles` should return a stable envelope for both single-image and `multi: true` creation flows
- Contract: always return `data: TileDetailDto[]` (explicit exception to the single-resource `data: { ... }` convention); single-image creation returns an array of length 1, multi-image creation returns one element per saved tile
- Optional metadata such as placement suggestions belongs in sibling fields (for example `suggestions`), not in a different top-level success shape

### 2.5 Validation Checkpoint

**Terminal-verifiable:**
```bash
# Build still passes
npm run build

# Image processing unit tests (Sharp resize, format detection, validation)
npm run test:unit -- -t "image processing"
npm run test:unit -- -t "Sharp"

# Format-specific processing tests
npm run test:unit -- -t "SVG rejection"
npm run test:unit -- -t "animated GIF"
npm run test:unit -- -t "decompression bomb"
npm run test:unit -- -t "magic bytes"
npm run test:unit -- -t "AVIF"
# Tests: SVG upload rejected, GIF first-frame thumbnail, oversized dimensions rejected,
#        magic bytes vs content-type mismatch rejected, animated WebP detected

# Tile CRUD unit/integration tests
npm run test:integration -- -t "tiles"

# --- curl integration tests ---
# Prerequisites (if not already running from §1.11):
#   npm run seed
#   APP_ENV=local ENABLE_TEST_AUTH_BYPASS=true TEST_USER_ID=11111111-1111-4111-8111-111111111111 npm run dev &
#   sleep 5
API_KEY="bwk_test_key_for_development_only_do_not_use_in_prod"
BASE="http://localhost:3000"
# For URL-ingest curl checks, use a deterministic local fixture server rather than public internet.
FIXTURE_ORIGIN="${FIXTURE_ORIGIN:-http://127.0.0.1:4010}"

# Create tile from direct image URL
CREATE_TILE_RESPONSE=$(curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"url\": \"$FIXTURE_ORIGIN/direct-image.jpg\"}" \
  "$BASE/api/tiles")
echo "$CREATE_TILE_RESPONSE" | jq
# Should return `data` with one created tile including id, image dimensions, and signed image URLs
TILE_ID=$(echo "$CREATE_TILE_RESPONSE" | jq -r '.data[0].id')

# Create tile from page URL (og:image extraction)
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"url\": \"$FIXTURE_ORIGIN/page-with-og-image.html\"}" \
  "$BASE/api/tiles" | jq
# Should return `data` with one created tile using the extracted og:image

# Preview candidates from URL without saving
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"url\": \"$FIXTURE_ORIGIN/page-with-og-image.html\"}" \
  "$BASE/api/tiles/preview" | jq
# Should return { data: { images: [...], page_title, page_url } }

# List user's tiles
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/tiles" | jq

# Get single tile
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/tiles/$TILE_ID" | jq
# Should return tile details with title, caption, source_url, image dimensions

# Update tile metadata
curl -s -X PATCH -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"title": "Updated Title", "caption": "Updated caption"}' \
  "$BASE/api/tiles/$TILE_ID" | jq
# Should return updated tile

# Verify update persisted
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/tiles/$TILE_ID" | jq '.data.title'
# Should return "Updated Title"

# Duplicate tile
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  "$BASE/api/tiles/$TILE_ID/duplicate" | jq
# Should return new tile with different ID but same image

# Delete tile (soft-delete)
curl -s -X DELETE -H "Authorization: Bearer $API_KEY" \
  "$BASE/api/tiles/$TILE_ID" | jq
# Should return success

# Verify tile is gone from list
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/tiles" | jq '.data[] | select(.id == "'$TILE_ID'")'
# Should return empty

# Verify tile appears in trash
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/trash" | jq

# Restore tile
curl -s -X POST -H "Authorization: Bearer $API_KEY" "$BASE/api/tiles/$TILE_ID/restore" | jq
# Should return restored tile

# Validation: reject URL with no image
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"url\": \"$FIXTURE_ORIGIN/page-without-images.html\"}" \
  "$BASE/api/tiles" | jq
# Should return error about no extractable image

# Validation: reject oversized title
curl -s -X PATCH -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"title\": \"$(python3 -c 'print("x"*201)')\"}" \
  "$BASE/api/tiles/$TILE_ID" | jq
# Should return validation error

# Storage verification: check image sizes exist
npm run test:integration -- -t "image sizes"
```

**Browser-verifiable (deferred to Phase 8):**
- See Phase 8 `Tile UI` for the centralized browser verification suite.

---

## Phase 3: Board Management

**Dependencies**: Phase 2 (tiles exist to add to boards)

### 3.1 Board Creation
- [x] Create new board (name, description)
- [x] Set visibility (private/public/link_shared)
- [x] Generate stable board URLs
- [x] Support multiple tracked share links for `link_shared` boards (Conversation 9)
- [x] Each share link has an optional owner-defined name and a high-entropy token stored only as `token_prefix` + `token_hash` (Conversation 9)
- [x] Show the raw share URL only at link creation time; if lost, create a new link rather than reading the raw token back from the database (Conversation 9)

**Board validation rules**:
- Name: max 100 characters, required (non-empty after trim)
- Description: max 2000 characters, optional
- Trim whitespace; reject if over limit after trim

### 3.2 Board Display
- [x] Masonry grid layout powered by `@chenglou/pretext`
- [x] Responsive tile sizing (columns adapt to viewport width)
- [x] Board header (name, description, owner)
- [x] Paginated display (finite pages, no infinite scroll)
- [x] Board tiles display newest first in MVP (`BoardTile.created_at` DESC)
- [x] Clear "end of board" indicator

**Masonry layout with pretext**:

Tile layout uses a JavaScript-driven masonry algorithm. Each tile's height = image height (from known aspect ratio + column width) + text height (title + caption, predicted by pretext). No DOM measurement is needed to position tiles.

*Setup (one-time per page of tiles):*
1. On board data load, call `prepare(text, font)` for each tile's title and caption
2. Store the `PreparedText` handles alongside tile data (client-side)
3. `prepare()` costs ~17ms for 500 texts — run once per page load, not per resize

*Layout (on every render and resize):*
1. Determine column count from viewport width (e.g., 2–5 columns)
2. For each tile, compute total height as a sum of measured parts plus explicit gap constants:
   - Image height: `(imageHeight / imageWidth) * columnWidth` (simple ratio from stored dimensions)
   - Title height: `layout(preparedTitle, columnWidth - CARD_PADDING_X * 2, TITLE_LINE_HEIGHT).height` (0 when no title)
   - Caption height: `layout(preparedCaption, columnWidth - CARD_PADDING_X * 2, CAPTION_LINE_HEIGHT).height` (0 when no caption)
   - `IMG_TEXT_GAP` added between the image and the first text block (title if present, else caption) when any text block exists
   - `TITLE_CAPTION_GAP` added between title and caption only when both blocks are present
   - `CARD_PADDING_Y * 2` for vertical card padding (top + bottom)
   - **Total** = `imgH + (hasAnyText ? IMG_TEXT_GAP : 0) + titleH + (hasTitle && hasCaption ? TITLE_CAPTION_GAP : 0) + captionH + CARD_PADDING_Y * 2`
3. Place tile in the shortest column (standard masonry algorithm), separating columns by `COL_GAP` and successive tiles in the same column by `ROW_GAP`
4. `layout()` costs ~0.1ms for 500 texts — resize is effectively free

*Why pretext over DOM measurement or a masonry CSS/JS library:*
- No layout thrashing: avoids `getBoundingClientRect()` interleaving that causes 30ms+ reflow per frame
- Predictable: heights computed before any DOM rendering, enabling correct first-paint positioning
- Fast resize: `layout()` is pure arithmetic over cached widths — sub-millisecond for hundreds of tiles
- No hidden elements or off-screen measurement hacks

```typescript
// Pseudocode for board masonry layout
import { prepare, layout } from '@chenglou/pretext'

// Phase 1: prepare texts (on data load)
const preparedTiles = tiles.map(tile => ({
  ...tile,
  preparedTitle: tile.title ? prepare(tile.title, titleFont) : null,
  preparedCaption: tile.caption ? prepare(tile.caption, captionFont) : null,
}))

// Phase 2: compute layout (on render/resize)
// Layout constants (pixels). Tune visually; tests should read them from the same module.
const CARD_PADDING_X = 12
const CARD_PADDING_Y = 12
const IMG_TEXT_GAP = 8       // between image and first text block
const TITLE_CAPTION_GAP = 4  // between title and caption (only when both present)
const COL_GAP = 16
const ROW_GAP = 16

function computeMasonryLayout(tiles: PreparedTile[], columnWidth: number, columnCount: number) {
  const columnHeights = new Array(columnCount).fill(0)
  const textWidth = columnWidth - CARD_PADDING_X * 2
  return tiles.map(tile => {
    const imgH = (tile.imageHeight / tile.imageWidth) * columnWidth
    const titleH = tile.preparedTitle
      ? layout(tile.preparedTitle, textWidth, TITLE_LINE_HEIGHT).height
      : 0
    const captionH = tile.preparedCaption
      ? layout(tile.preparedCaption, textWidth, CAPTION_LINE_HEIGHT).height
      : 0
    const hasTitle = titleH > 0
    const hasCaption = captionH > 0
    const hasAnyText = hasTitle || hasCaption
    const imgToTextGap = hasAnyText ? IMG_TEXT_GAP : 0
    const titleToCaptionGap = hasTitle && hasCaption ? TITLE_CAPTION_GAP : 0
    const totalH = imgH + imgToTextGap + titleH + titleToCaptionGap + captionH + CARD_PADDING_Y * 2

    const shortestCol = columnHeights.indexOf(Math.min(...columnHeights))
    const position = { x: shortestCol * (columnWidth + COL_GAP), y: columnHeights[shortestCol] }
    columnHeights[shortestCol] += totalH + ROW_GAP

    return { ...tile, position, width: columnWidth, height: totalH }
  })
}
```

**Pagination strategy**: Cursor-based (not page/limit).
- Cursor payload: `{ boardId, createdAt, tileId, direction, pageSize, issuedAt }`
- Cursor is HMAC-signed (SHA-256 with server secret) to prevent client forgery
- Cursor TTL: 24 hours from `issuedAt`; expired cursors are rejected with 400
- **Server-side validation**: Always verify that referenced `boardId` matches the endpoint being called; reject cursor replay across different boards
- Handles insertions and deletions gracefully (no skipped/duplicate items)
- Default page size: 50 tiles; max: 100

### 3.3 Board Organization
- [x] Add tiles to board (creates BoardTile) — `POST /api/boards/:id/tiles`
- [x] Remove tiles from board (deletes BoardTile, tile remains) — `DELETE /api/boards/:id/tiles/:tileId`
- [x] Move tile between boards (atomic `POST /api/boards/:id/tiles/:tileId/move` with `{destination_board_id}`)
- [x] Copy tile to another board (add only) — same as add; tile can be on multiple boards
- [x] Rename board (via `PATCH /api/boards/:id`)
- [x] Delete board (with confirmation; tiles remain, BoardTile entries deleted)
- [ ] Future enhancement: manual drag-to-reorder tiles within a board

**Board association rules**:
- `POST /api/boards/:id/tiles` requires the requester to own both the destination board and the tile being attached; visibility or public readability never grants reuse rights to another user's tile in MVP
- If the tile is already on the board, return `409 conflict` rather than silently succeeding
- Enforce a hard limit of 50,000 tiles per board; reject the add with a validation error when exceeded
- The same add endpoint is used for "copy to another board" because copy means attaching the existing owned tile to an additional board, not cloning the `Tile` record

### 3.4 Undo & Recovery
- [x] "Recently deleted" view for recovery (30-day retention, see 1.8) — `GET /api/trash?type=boards` + `POST /api/boards/:id/restore`

### 3.5 Validation Checkpoint

**Terminal-verifiable:**
```bash
npm run build
npm run test:integration -- -t "boards"
npm run test:integration -- -t "BoardTile"
npm run test:unit -- -t "masonry"

# Cursor pagination unit tests
npm run test:unit -- -t "cursor"
npm run test:unit -- -t "pagination"
# Tests: HMAC signing/verification, expired cursor rejection,
#        cross-board cursor replay rejected, correct page size enforcement

# Board sorting integration tests
npm run test:integration -- -t "board sort"
# Tests: default updated_at_desc, created_at_desc, name_asc, name_desc

# Soft-delete filtering extension
npm run test:integration -- -t "soft-delete"
# Tests: deleted_at IS NULL filtered by default, include-deleted flag works

# --- curl integration tests ---
API_KEY="bwk_test_key_for_development_only_do_not_use_in_prod"
BASE="http://localhost:3000"

# Create board
CREATE_BOARD_RESPONSE=$(curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "Test Board", "description": "Created via curl", "visibility": "private"}' \
  "$BASE/api/boards")
echo "$CREATE_BOARD_RESPONSE" | jq
BOARD_ID=$(echo "$CREATE_BOARD_RESPONSE" | jq -r '.data.id')

# List boards
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards" | jq

# List boards sorted alphabetically
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards?sort=name_asc" | jq

# Get board
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/$BOARD_ID" | jq

# Add tile to board
TILE_ID="55555555-5555-4555-8555-555555555551"
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"tile_id\": \"$TILE_ID\"}" \
  "$BASE/api/boards/$BOARD_ID/tiles" | jq

# Verify tile is on board
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/$BOARD_ID" | jq '.data.tiles'

# Remove tile from board (tile still exists)
curl -s -X DELETE -H "Authorization: Bearer $API_KEY" \
  "$BASE/api/boards/$BOARD_ID/tiles/$TILE_ID" | jq
# Verify tile still exists independently
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/tiles/$TILE_ID" | jq

# Rename board
curl -s -X PATCH -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "Renamed Board"}' \
  "$BASE/api/boards/$BOARD_ID" | jq

# Delete board (soft-delete)
curl -s -X DELETE -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/$BOARD_ID" | jq

# Verify board in trash
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/trash" | jq

# Restore board
curl -s -X POST -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/$BOARD_ID/restore" | jq

# Move tile between boards (remove from source + add to destination)
CREATE_BOARD_2_RESPONSE=$(curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "Destination Board", "visibility": "private"}' \
  "$BASE/api/boards")
BOARD2_ID=$(echo "$CREATE_BOARD_2_RESPONSE" | jq -r '.data.id')
# Add tile to first board
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"tile_id\": \"$TILE_ID\"}" \
  "$BASE/api/boards/$BOARD_ID/tiles" | jq
# Move (atomic endpoint)
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"destination_board_id\": \"$BOARD2_ID\"}" \
  "$BASE/api/boards/$BOARD_ID/tiles/$TILE_ID/move" | jq
# Verify tile is on destination, not source
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/$BOARD2_ID" | jq '.data.tiles | length'
# Should be 1
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/$BOARD_ID" | jq '.data.tiles | length'
# Should be 0

# Copy tile to another board (tile on both)
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"tile_id\": \"$TILE_ID\"}" \
  "$BASE/api/boards/$BOARD_ID/tiles" | jq
# Now tile is on both boards
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/$BOARD_ID" | jq '.data.tiles | length'
# Should be 1
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/$BOARD2_ID" | jq '.data.tiles | length'
# Should be 1

# Pagination: verify cursor-based pagination works
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/33333333-3333-4333-8333-333333333331?pageSize=2" | jq '.data.next_cursor'
# Should return a cursor string (if board has >2 tiles)

# Validation: reject empty board name
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "", "visibility": "private"}' \
  "$BASE/api/boards" | jq
# Should return validation error

# Board size limit (unit test)
npm run test:unit -- -t "board size limit"
# Tests: reject adding tile when board has 50,000 tiles

# Masonry layout unit test (pure function, no DOM needed)
npm run test:unit -- -t "computeMasonryLayout"
# Tests: correct column assignment, column-height balancing, text height calculation
```

**Browser-verifiable (deferred to Phase 8):**
- See Phase 8 `Board UI` and `Recovery UI` for the centralized browser verification suite.

---

## Phase 4: Sharing

**Dependencies**: Phase 3 (boards exist to share)

### 4.1 Link Sharing
- [x] Public board URLs (no login required to view) — handled by `requireBoardAccess` in Conversation 7
- [x] Link-shared boards via unguessable token URLs (`/b/[share_token]`) — `GET /api/boards/by-token/:token`
- [x] Create multiple share links per board, each with an optional name — `POST /api/boards/:id/share-links`
- [x] List active share links for a board in settings/management UI — `GET /api/boards/:id/share-links`
  - [x] Revoke an individual share link (sets `revoked_at`) without affecting other links on the same board — `DELETE /api/boards/:id/share-links/:linkId`
  - [x] Share links remain valid until individually revoked; no automatic expiration

### 4.2 View-Only Sharing (Private Boards)
- [x] Invite existing users by email or username to view a private board — `POST /api/boards/:id/viewers`
  - [x] Manage viewers list (add/remove) from board settings — `GET/DELETE /api/boards/:id/viewers`
  - [x] Invited users see board in their "Shared with me" list — `GET /api/boards?filter=shared`
  - [x] Revoke access removes from BoardViewer table — `DELETE /api/boards/:id/viewers/:userId`

**Viewer invite rule**:
- Share-link management and viewer-management endpoints are **owner-only** even when a board is otherwise readable by invited viewers or the public
- `BoardViewer` applies only to `private` boards
- Invites resolve to an existing user before insert; there is no pending/pre-invite record keyed by email in MVP
- Email invites are matched by canonicalized email (lowercased + trimmed); username lookups are matched by the canonical lowercase form stored in `User.username`
- `POST /api/boards/:id/viewers` must reject `public` and `link_shared` boards
- `POST /api/boards/:id/viewers` returns an explicit validation error when no existing user matches the submitted identifier; do not use a neutral success response that implies access was granted
- `link_shared` access remains token-only on `/b/[share_token]`; inviting a viewer must not make `/boards/[id]` readable for a non-public `link_shared` board

### 4.3 Embedding
- [x] oEmbed support for tiles — `GET /api/oembed?url=...`
- [x] Open Graph meta tags for previews — boards and tiles have og: and twitter: tags

### 4.4 Validation Checkpoint

**Terminal-verifiable:**
```bash
npm run build
npm run test:integration -- -t "sharing"
npm run test:integration -- -t "permissions"

# --- curl integration tests ---
API_KEY="bwk_test_key_for_development_only_do_not_use_in_prod"
BASE="http://localhost:3000"

# --- Visibility tests ---
# Use seeded boards or create new ones for each visibility mode

# Public board: accessible without auth
curl -s "$BASE/api/boards/33333333-3333-4333-8333-333333333331" | jq
# Should return board data (no auth header needed)

# Private board: 404 without auth
curl -s "$BASE/api/boards/33333333-3333-4333-8333-333333333332" | jq
# Should return 404

# Private board: accessible by owner
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/33333333-3333-4333-8333-333333333332" | jq
# Should return board data

# Create a named share link
SHARE_LINK_RESPONSE=$(curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "Main Link"}' \
  "$BASE/api/boards/33333333-3333-4333-8333-333333333333/share-links")
echo "$SHARE_LINK_RESPONSE" | jq
SHARE_TOKEN=$(echo "$SHARE_LINK_RESPONSE" | jq -r '.data.share_token')
LINK_ID=$(echo "$SHARE_LINK_RESPONSE" | jq -r '.data.id')
curl -s "$BASE/api/boards/by-token/$SHARE_TOKEN" | jq
# Should return board data

# List share links for the board
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards/33333333-3333-4333-8333-333333333333/share-links" | jq
# Should include a link named "Main Link"

# Link-shared board: NOT accessible via regular URL without auth
curl -s "$BASE/api/boards/33333333-3333-4333-8333-333333333333" | jq
# Should return 404

# Create a second share link; both should work independently
SHARE_LINK_2_RESPONSE=$(curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "Backup Link"}' \
  "$BASE/api/boards/33333333-3333-4333-8333-333333333333/share-links")
SHARE_TOKEN_2=$(echo "$SHARE_LINK_2_RESPONSE" | jq -r '.data.share_token')
curl -s "$BASE/api/boards/by-token/$SHARE_TOKEN_2" | jq
# Should return board data

# Delete the first link only
curl -s -X DELETE -H "Authorization: Bearer $API_KEY" \
  "$BASE/api/boards/33333333-3333-4333-8333-333333333333/share-links/$LINK_ID" | jq
# Deleted token no longer works
curl -s "$BASE/api/boards/by-token/$SHARE_TOKEN" | jq
# Should return 404
# Second token still works
curl -s "$BASE/api/boards/by-token/$SHARE_TOKEN_2" | jq
# Should return board data

# --- Tile visibility (derived from boards) ---
# Tile on public board: accessible without auth
TILE_ON_PUBLIC="55555555-5555-4555-8555-555555555551"
curl -s "$BASE/api/tiles/$TILE_ON_PUBLIC" | jq
# Should return tile data

# Tile only on private board: 404 without auth
# (seed data includes test-tile-5 which is only on test-board-private)
curl -s "$BASE/api/tiles/55555555-5555-4555-8555-555555555555" | jq
# Should return 404

# Tile only on private board: accessible by owner
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/tiles/55555555-5555-4555-8555-555555555555" | jq
# Should return tile data

# --- View-only sharing ---
# Invite test-user-2 to view private board
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"identifier": "test2@boardwalker.dev"}' \
  "$BASE/api/boards/33333333-3333-4333-8333-333333333332/viewers" | jq

# List viewers
curl -s -H "Authorization: Bearer $API_KEY" \
  "$BASE/api/boards/33333333-3333-4333-8333-333333333332/viewers" | jq
# Should include test-user-2

# test-user-2 can now access the private board (via their own API key)
API_KEY_2="bwk_test_key_2_for_development_only"
curl -s -H "Authorization: Bearer $API_KEY_2" "$BASE/api/boards/33333333-3333-4333-8333-333333333332" | jq
# Should return board data (user-2 is an invited viewer)

# Verify via unit test too:
npm run test:integration -- -t "BoardViewer"
npm run test:integration -- -t "requireBoardAccess"

# Revoke viewer
curl -s -X DELETE -H "Authorization: Bearer $API_KEY" \
  "$BASE/api/boards/33333333-3333-4333-8333-333333333332/viewers/22222222-2222-4222-8222-222222222222" | jq

# Verify revoked: test-user-2 no longer has access
curl -s -H "Authorization: Bearer $API_KEY_2" "$BASE/api/boards/33333333-3333-4333-8333-333333333332" | jq
# Should return 404

# --- Cross-user permission tests ---
# test-user-2 cannot edit test-user-1's board
curl -s -X PATCH -H "Authorization: Bearer $API_KEY_2" \
  -H "Content-Type: application/json" \
  -d '{"name": "Hacked Name"}' \
  "$BASE/api/boards/33333333-3333-4333-8333-333333333331" | jq
# Should return 404 (not 403, to avoid leaking existence)

# test-user-2 cannot delete test-user-1's tile
curl -s -X DELETE -H "Authorization: Bearer $API_KEY_2" \
  "$BASE/api/tiles/55555555-5555-4555-8555-555555555551" | jq
# Should return 404

# --- OG tags ---
curl -s "$BASE/tiles/55555555-5555-4555-8555-555555555551" | grep -E "og:|twitter:"
curl -s "$BASE/boards/33333333-3333-4333-8333-333333333331" | grep -E "og:|twitter:"

# --- oEmbed ---
curl -s "$BASE/api/oembed?url=$BASE/tiles/55555555-5555-4555-8555-555555555551" | jq
# Should return valid oEmbed JSON with type, title, thumbnail_url
```

**Browser-verifiable (deferred to Phase 8):**
- See Phase 8 `Sharing UI` for the centralized browser verification suite.

---

## Phase 5: Discovery & Navigation

**Dependencies**: Phase 3-4 (core CRUD and sharing exist before discovery features build on them)

### 5.1 Search
- [x] Search tiles by keyword (title, caption) — `GET /api/search/tiles?q=...`
- [x] Search boards by name/description — `GET /api/search/boards?q=...`
- [x] Search within a specific board — `GET /api/search/boards/:id/tiles?q=...`

**Implementation**: PostgreSQL full-text search using `tsvector` columns. Add `search_vector` column to Tile (title + caption — `notes` excluded because it is owner-only and never surfaced on discovery paths) and Board (name + description). Create GIN indexes for performance. Use Prisma raw queries for full-text search until Prisma adds native support. No external search service needed for MVP scale.

**Search visibility rule**: Anonymous global search includes only `public` boards and tiles reachable from `public` boards. Authenticated global search includes the requester's accessible resources via ownership, `public` visibility, and `BoardViewer` access to `private` boards. `link_shared` boards remain intentionally unlisted and excluded from token-less global discovery/search for non-owners, but board-scoped search may allow them when the request presents a valid `share_token` query parameter.

**Write strategy**: Use PostgreSQL generated columns (not triggers or app-side writes).
```sql
-- Tile search vector (notes intentionally excluded — notes are owner-only and never surfaced in non-owner responses or discovery)
search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(caption, '')), 'B')
) STORED

-- Board search vector
search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(description, '')), 'B')
) STORED
```
- Vectors update automatically on INSERT/UPDATE
- No application code needed to maintain search index
- Define via Prisma raw SQL migration (Prisma doesn't support generated columns natively)

**Language note**: Hardcoded to `'english'` for MVP. Future enhancement: support `'simple'` config for language-agnostic search or per-user language preference.

### 5.2 Browsing
- [x] "All Tiles" view: browse all of user's own tiles (including tiles not on any board), paginated — `GET /api/tiles` (existing)
- [x] Browse user's own boards — `GET /api/boards` (existing)
- [x] Browse public boards by owner — `GET /api/users/:id/boards`
- [x] Browse tiles within a board — `GET /api/boards/:id` (existing)

**Pagination**: "All Tiles" uses the same signed-cursor approach as board tile pagination (default 50 tiles, max 100, 24-hour TTL), but with its own payload: `{ ownerId, createdAt, tileId, direction, pageSize, issuedAt }`.

### 5.3 Bookmarks
- [x] Bookmark tiles, boards, and users (all private; reject self-bookmarks for `UserBookmark` — `user_id` must differ from `bookmarked_user_id`) — `POST /api/bookmarks`
- [x] Bookmarks list view (grouped by type) — `GET /api/bookmarks`
- [x] Delete bookmark — `DELETE /api/bookmarks/:type/:targetId`

**Bookmark eligibility rule**:
- Bookmark creation requires direct resource access that does not depend on share-token context
- Non-owners cannot bookmark `link_shared` boards or tiles whose only visibility path is a `share_token`
- Owners may bookmark their own boards/tiles normally; authenticated users may bookmark directly accessible `public` or invited-viewer resources

### 5.4 Validation Checkpoint

**Terminal-verifiable:**
```bash
npm run build
npm run test:integration -- -t "search"
npm run test:integration -- -t "bookmarks"

# --- curl integration tests ---
API_KEY="bwk_test_key_for_development_only_do_not_use_in_prod"
BASE="http://localhost:3000"

# --- Search ---
# First ensure seed data has tiles/boards with known keywords
# (seed script should create tiles with titles like "Architecture Photo", "Sunset Beach")

# Search tiles by title keyword
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/search/tiles?q=architecture" | jq
# Should return matching tiles

# Search tiles by caption keyword
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/search/tiles?q=sunset" | jq

# Search boards by name
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/search/boards?q=test" | jq

# Search within specific board
curl -s -H "Authorization: Bearer $API_KEY" \
  "$BASE/api/search/boards/33333333-3333-4333-8333-333333333331/tiles?q=architecture" | jq
# Should only return tiles from that board

# No results case
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/search/tiles?q=zzzznonexistent" | jq
# Should return empty results array (not an error)

# Verify search_vector columns are populated
npm run test:integration -- -t "search_vector"

# --- Browsing ---
# List own boards
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards" | jq

# All Tiles view (including tiles not on any board)
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/tiles" | jq

# Browse public boards by another user
curl -s "$BASE/api/users/22222222-2222-4222-8222-222222222222/boards" | jq
# Should return test-board-user2-public (no auth needed)
# Should NOT include any private boards owned by test-user-2

# --- Bookmarks ---
# Bookmark a tile
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"type": "tile", "target_id": "55555555-5555-4555-8555-555555555551"}' \
  "$BASE/api/bookmarks" | jq

# Bookmark a board
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"type": "board", "target_id": "33333333-3333-4333-8333-333333333331"}' \
  "$BASE/api/bookmarks" | jq

# Bookmark a user
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"type": "user", "target_id": "22222222-2222-4222-8222-222222222222"}' \
  "$BASE/api/bookmarks" | jq

# List bookmarks (grouped by type)
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/bookmarks" | jq
# Should show tiles, boards, users sections

# Unbookmark (typed delete: /bookmarks/:type/:targetId)
curl -s -X DELETE -H "Authorization: Bearer $API_KEY" "$BASE/api/bookmarks/tile/55555555-5555-4555-8555-555555555551" | jq

# Verify bookmark removed
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/bookmarks" | jq

# Bookmarks are private: unauthenticated request gets 401
curl -s "$BASE/api/bookmarks" | jq
# Should return 401

# Bookmarks are private: test-user-2 cannot see test-user-1's bookmarks
npm run test:integration -- -t "bookmarks private"
```

**Browser-verifiable (deferred to Phase 8):**
- See Phase 8 `Discovery UI` for the centralized browser verification suite.

---

## Phase 6: API & Automation

**Dependencies**: Phase 3-5 (core CRUD, sharing, search, and bookmarks exist to expose via API)

### 6.1 API Design Principles
- RESTful JSON API for all core operations
- API key authentication (per-user, revocable)
- Designed for LLM/bot consumption: clear error messages, discoverable resources
- All endpoints return structured JSON with a consistent top-level `data` field for resource payloads
- Top-level list/search responses use `{ data, next_cursor }`; board detail is the intentional nested-pagination exception where `next_cursor` paginates the embedded `tiles` collection inside `BoardDetailDto`

**Canonical error envelope**:
- All non-2xx responses omit `data`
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

**Route-handler auth rule**:
- Private Route Handlers call `requireApiKeyUser(request)`
- Public Route Handlers that optionally accept API keys call `getOptionalApiKeyUser(request)`
- No `Authorization` header on a public route means anonymous access
- An invalid bearer key on a public route is still a hard `401`, not a silent fallback to anonymous
- On public routes that also accept `share_token`, bearer parsing happens first; only after successful bearer parsing may the handler evaluate the token as supplemental `link_shared` access context
- Route Handlers never read cookies; cookie/session auth remains exclusive to Server Actions and SSR page requests

**Wire-format exceptions**:
- `GET /api/health` returns `{ "status": "ok" }` directly (no `data` envelope)
- `GET /api/oembed` returns a standards-compliant oEmbed JSON document directly (no `data` envelope)
- `GET /api/boards/:id/export?format=zip|pdf` returns binary bodies with `application/zip` or `application/pdf`
- `GET /api/boards/:id/export?format=json` returns JSON with `data: BoardExportDto`

**Successful mutation conventions**:
- Unless documented otherwise, successful `POST` / `PATCH` / `restore` / `duplicate` routes return the mutated canonical resource DTO under `data`
- Successful `DELETE` / revoke routes return `data: SuccessDto`
- Association-only mutations return compact DTOs rather than whole-resource re-fetch payloads:
  - board add-to-board: `BoardTilePlacementDto`
  - board move-between-boards: `BoardTileMoveDto`
  - bookmark create: `BookmarkCreatedDto`

### 6.1a Canonical DTOs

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

type ApiKeyListItemDto = {
  id: UUID
  name: string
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

**DTO serialization rules**:
- `notes` is omitted entirely for non-owners, not returned as `null`
- `GET /api/boards/:id/share-links` returns active links by default (`revoked_at IS NULL`). Optional query param `include_revoked=true` may include revoked rows for management/history views. Responses never include raw tokens.
- Share-link list/detail DTOs never include raw tokens except the one-time create response `ShareLinkCreatedDto`
- Top-level paginated collection routes return `PaginatedListResponseDto<T>`. `GET /api/boards/:id` and `GET /api/boards/by-token/:token` intentionally keep `next_cursor` nested inside `BoardDetailDto` because the cursor paginates the embedded `tiles` array rather than the board resource itself.
- `GET /api/boards/:id` and `GET /api/boards/by-token/:token` share the same `BoardDetailDto` body shape
- Search endpoints reuse `TileListItemDto` and `BoardListItemDto` item shapes rather than inventing separate search-only payloads
- `GET /api/boards/:id/export?format=json` uses `BoardExportDto`. `zip` and `pdf` are not JSON DTOs
- Successful `DELETE` / revoke routes return `data: SuccessDto`. Resource-creation/update routes return the canonical resource DTO unless the endpoint explicitly uses `ShareLinkCreatedDto`, `ApiKeyCreatedDto`, `BoardTilePlacementDto`, `BoardTileMoveDto`, or `BookmarkCreatedDto`

### 6.2 API Endpoints

User-facing resource operations are available as **Server Actions** (cookie auth, used by UI) and as **`/api/*` Route Handlers** (used by external consumers and terminal testing). System/public/operational endpoints such as `/api/health`, `/api/oembed`, and `/api/cron/cleanup` are Route Handlers only. Private resource `/api/*` routes use API key auth; public and operational exceptions follow their documented access rules.

**System:**
- [x] `GET /api/health` - Public liveness check (returns only a minimal payload such as `{ status: "ok" }`; do not expose version or database connectivity details)

**Tiles:**
- [x] `GET /api/tiles` - List the requesting user's own non-deleted tiles only (paginated, cursor-based, including unboarded tiles; excludes tiles merely visible through other users' public or shared boards). Query params: `cursor?`, `pageSize?` (default 50, max 100).
- [x] `POST /api/tiles` - Create tile. Upload mode uses `multipart/form-data` with file field `file` and may include optional `board_id` or `board_hint` form fields; URL mode uses JSON body `{ url, selected_image_url?, board_id?, board_hint?, multi? }`. `file`/`url` are mutually exclusive, `board_id`/`board_hint` are mutually exclusive, `selected_image_url` is valid only for page-URL ingest with `multi !== true`, and `multi` is valid only for page-URL JSON requests. For page ingests, `source_url` stores the page URL and `metadata.extracted_from` stores the chosen remote image URL; direct-image ingests store the direct image URL as `source_url`. Multi-image requests are **atomic**: if saving all candidates would exceed the remaining upload quota (20/hour) or the user's storage quota (`bytes_total > storage_limit - storage_used`), the server returns 429/413 without saving any tiles (see §7.1).
- [x] `POST /api/tiles/preview` - Extract candidate images from a page URL without saving (accepts JSON `{ url }`; returns `data: { images: [{ src, alt, width, height }], page_title, page_url }`). Clients may pass one returned `images[].src` back as `selected_image_url` to `POST /api/tiles`.
- [x] `GET /api/tiles/:id` - Get tile details (anonymous access allowed when `Tile.visibility = 'public'` or the tile is reachable via at least one `public` board; tiles reachable only via `link_shared` or `private` boards remain hidden from anonymous callers; otherwise API key auth required)
- [x] `PATCH /api/tiles/:id` - Update tile metadata (title, caption, notes, `source_url`, and `visibility`). Only the tile owner may mutate; the only accepted values for `visibility` are `private` and `public` (the loosened-tile override described in §1.6). `link_shared` is rejected with `400` because tiles do not have their own share tokens.
- [x] `DELETE /api/tiles/:id` - Soft-delete tile
- [x] `POST /api/tiles/:id/duplicate` - Duplicate tile
- [x] `POST /api/tiles/:id/restore` - Restore soft-deleted tile

**Boards:**
- [x] `GET /api/boards` - List the requesting user's boards (paginated, cursor-based, sortable via `sort=updated_at_desc|created_at_desc|name_asc|name_desc`, filterable via `filter=owned|shared|all`). Query params: `cursor?`, `pageSize?`, `sort?`, `filter?`. `shared` means boards the requester can access via `BoardViewer` on `private` boards only; `all` means `owned + shared` and is the default filter when omitted. This endpoint excludes public boards owned by other users and excludes non-owner `link_shared` access from discovery.
- [x] `GET /api/boards/:id` - Get board details (`public` boards are anonymous-readable; `link_shared` access remains token-only; otherwise owner/viewer auth required)
- [x] `POST /api/boards` - Create board
- [x] `PATCH /api/boards/:id` - Update board metadata (name, description, visibility — see §1.6 visibility change side-effects for auto-revocation rules)
- [x] `DELETE /api/boards/:id` - Soft-delete board
- [x] `POST /api/boards/:id/restore` - Restore soft-deleted board
- [x] `POST /api/boards/:id/tiles` - Add tile to board (body: `{ tile_id }`). This is also the copy-to-board operation because copy means attaching the existing owned tile to an additional board, not cloning the `Tile` record.
- [x] `DELETE /api/boards/:id/tiles/:tileId` - Remove tile from board
- [x] `POST /api/boards/:id/tiles/:tileId/move` - Atomically move tile to another board (body: `{ destination_board_id }`). **Authorization**: requester must own both the source board `:id` and `destination_board_id`, the tile `:tileId` must currently be on the source board, and neither board may be soft-deleted; otherwise return 404.

**Sharing:**
- [x] `GET /api/boards/by-token/:token` - Get board by share token (public, no auth required; returns JSON for link-shared boards). Lookup must additionally filter `BoardShareLink.revoked_at IS NULL` AND `Board.deleted_at IS NULL` AND `Board.visibility = 'link_shared'`; any other state returns 404.
- [x] `GET /api/boards/:id/share-links` - Owner-only. List share links for a board. Default behavior returns active links only (`revoked_at IS NULL`). Optional query param `include_revoked=true` may include revoked rows for management/history views. Responses never include raw tokens.
- [x] `POST /api/boards/:id/share-links` - Owner-only. Create a new share link (optional `name`; returns `data: ShareLinkCreatedDto`, including the one-time `share_token` and canonical `share_url`)
- [x] `DELETE /api/boards/:id/share-links/:linkId` - Owner-only. Revoke one share link (sets `revoked_at`; row is retained for audit) without affecting the board's other links
- [x] `GET /api/boards/:id/viewers` - Owner-only. List invited viewers
- [x] `POST /api/boards/:id/viewers` - Owner-only. Invite an existing user to view a `private` board only (body `{ identifier: string }`; resolve by canonicalized email or username, return a validation error if no user matches, and reject `public` and `link_shared` boards)
- [x] `DELETE /api/boards/:id/viewers/:userId` - Owner-only. Revoke viewer access
- [x] `GET /api/oembed` - oEmbed endpoint (public, no auth). **Must validate the `url` query param resolves to an app-origin tile URL** (`<APP_ORIGIN>/tiles/:id`). Compare against the configured canonical origin (scheme + host + optional port) after URL parsing; reject board URLs, share URLs, and any foreign URL with 404. The endpoint must never fetch or resolve foreign URLs.

**Share-token handling**:
- `GET /api/boards/:id` and board list endpoints never return raw share tokens
- `GET /api/boards/by-token/:token` verifies `token_hash` using a constant-time comparison after candidate lookup by `BoardShareLink.token_prefix`
- Revoked share-link rows remain persisted for audit/history; default list responses suppress them unless the caller explicitly opts into history
- `GET /api/search/boards/:id/tiles` accepts share-token access only via `?share_token=...`; token-bearing access is never supported on global search endpoints
- On conditional public routes, malformed bearer credentials still return `401` before any share-token evaluation; valid bearer credentials may coexist with `share_token` as supplemental board access context
- Boards may have multiple active share links; revoking one link invalidates only that token
- Raw share tokens are shown only on link creation; if lost, the owner creates a new link rather than reading the raw token back from the database

**Users (session-only — API keys rejected):**
- [x] `GET /api/me` - Get current user profile (`username`, `email`, `storage_used`, `storage_limit`, `created_at`). `storage_limit` is **not** a per-user column — it's returned from a server configuration constant (default 100 GB, see §7.1) so future paid-plan overrides can be added without a response-shape change.
- [x] `PATCH /api/me` - Update profile (username)
- [x] `GET /api/users/:id/boards` - List that user's public non-deleted boards only (no auth required). This route remains public-only even when the caller is the owner; owners should use `GET /api/boards` for private/shared management views.

**Search:**
- [x] `GET /api/search/tiles` - Search tiles by keyword (title, caption). Query params: `q`, `cursor?`, `pageSize?` (default 50, max 100). Authenticated: searches the requester's accessible tiles, including any tile with `Tile.visibility = 'public'`. Unauthenticated: searches tiles with `Tile.visibility = 'public'` plus tiles reachable from `public` boards. Tiles that are reachable only via `link_shared` or `private` boards (and that have not been independently set `public`) are excluded from anonymous search.
- [x] `GET /api/search/boards` - Search boards by keyword (name, description). Query params: `q`, `cursor?`, `pageSize?` (default 50, max 100). Authenticated: searches the requester's accessible boards. Unauthenticated: `public` boards only. `link_shared` boards are excluded from search/discovery.
- [x] `GET /api/search/boards/:id/tiles` - Search within a specific board. Query params: `q`, `cursor?`, `pageSize?`, `share_token?`. Anonymous access is allowed for `public` boards and for `link_shared` boards when a valid `share_token` query parameter is presented; authenticated owners/viewers may search boards they can access. A valid bearer key and a valid `share_token` may be combined on the same request; access succeeds if either authorized path is sufficient after bearer parsing completes.

**Bookmarks:**
- [x] `GET /api/bookmarks` - List user's bookmarks (returns grouped object: `data: { tiles: [...], boards: [...], users: [...] }`)
- [x] `POST /api/bookmarks` - Add bookmark (body: `{ type, target_id }`). Bookmark creation requires direct resource access that does not depend on share-token context, so non-owners cannot bookmark `link_shared` boards or tiles whose only visibility path is a `share_token`.
- [x] `DELETE /api/bookmarks/:type/:targetId` - Remove bookmark (type is `tile`, `board`, or `user`)

**Trash:**
- [x] `GET /api/trash` - List soft-deleted tiles and boards (30-day retention; each item includes a `type` discriminator: `"tile"` or `"board"`)
- [x] `DELETE /api/trash/tiles/:id` - Permanently delete one soft-deleted tile (frees storage quota immediately; requires ownership)
- [x] `DELETE /api/trash/boards/:id` - Permanently delete one soft-deleted board (requires ownership)
- [x] `DELETE /api/trash` - Permanently delete all soft-deleted items for the requesting user

**API Keys:**
- [x] `POST /api/keys` - Generate new API key (returns plaintext once in `data.key`)
- [x] `GET /api/keys` - List API keys (prefix, name, last_used_at, created_at — no secrets)
- [x] `DELETE /api/keys/:id` - Revoke API key

**Export (MVP):**
- [x] `GET /api/boards/:id/export?format=json|zip|pdf` - Export an API-key-accessible board in MVP (PDF deferred). Public readability does not make export anonymous; callers still authenticate with an API key and must pass the normal board read-permission check. `json` returns `data: BoardExportDto`, `zip` returns `application/zip` with board images plus `metadata.json`, and `pdf` returns `application/pdf` with a print-oriented board snapshot. Owner exports may include owner-only tile notes for owned tiles; non-owner exports must omit notes.

### 6.3 LLM-Friendly Features
- [x] `GET /api/boards` returns board names + descriptions for LLM context (already in BoardListItemDto)
- [x] `POST /api/tiles` accepts optional `board_id`; if omitted, tile is created without board placement and response includes `suggestions.boards` listing available boards
- [x] `POST /api/tiles` accepts optional `board_hint` (string); API attempts fuzzy match to existing board for placement
- [x] `POST /api/tiles` accepts optional `multi` (boolean); when `true` with a page URL, extracts and saves all qualifying images as separate tiles on the specified board
- [x] Clear, actionable error responses (e.g., "No image found at URL" or "board_hint matched no boards, available: [...]")
- [ ] Rate limiting with clear headers (`X-RateLimit-Remaining`)

### 6.4 API Key Management
- [x] Generate API key from settings page (`/settings`)
- [x] Revoke/regenerate API key (API: `POST /api/keys`, `DELETE /api/keys/:id`)
- [x] API key inherits the owner's normal permissions only (no admin bypass or cross-user override)

**Implementation details**:
- Key format: `bwk_` prefix + 32 random bytes (base64url encoded) → ~48 chars total
- Store `key_prefix` (first 8 chars after prefix) for identification without full scan
- Store `API_KEY_PEPPER` in env (prevents offline attacks if DB leaks)
- Hash: `HMAC-SHA256(pepper, rawKeyBytes)` — fast, sufficient for high-entropy keys, avoids length-extension issues
- Verification flow:
  1. Parse key, extract prefix
  2. Query DB by `key_prefix` (returns candidate rows)
  3. For each candidate: compute `HMAC-SHA256(pepper, presentedKey)`, constant-time compare to stored `key_hash`
  4. If match found and not revoked, authenticate
- `last_used_at` updated on each request (single UPDATE, acceptable at MVP scale; batch via Upstash Redis + cron if write volume becomes an issue)
- Keys shown once on creation; user must regenerate if lost

### 6.5 MCP Server
> Capture shipped first as a repo-local stdio server (`npm run --silent mcp`, `scripts/capture.mjs`). It exposes `list_boards`, `save_post` and `save_image`. The other tools below are not built. See `CAPTURE.md`.

- [x] Implement a local MCP server for capture
- [ ] Tools:
  - [x] `list_boards` - List owned boards with names, IDs and visibility
  - [x] `save_post` - Save a post or page to a board by its link
  - [x] `save_image` - Save an image from a URL, bytes or file to a board (with `save_post`, covers `create_tile`)
  - [ ] `get_board` - Get board details and tiles
  - [ ] `add_tile_to_board` - Add existing tile to a board
  - [ ] `remove_tile_from_board` - Remove tile from board
  - [ ] `create_board` - Create new board
  - [ ] `search_tiles` - Search tiles by keyword
  - [ ] `search_boards` - Search boards by keyword
- [x] Authentication via API key for hosted accounts (configured in MCP client)
- [ ] Publish as npm package (`@boardwalker/mcp-server` on personal npm account)
- [x] Generic MCP client setup in `CAPTURE.md`
- [ ] Client-specific documentation for Claude Desktop and Cursor

### 6.6 Validation Checkpoint

**Terminal-verifiable:**
```bash
npm run build
npm run test:integration -- -t "api"
npm run test:contract
npm run test:integration -- -t "api key"
npm run test:integration -- -t "rate limit"

# --- curl integration tests ---
API_KEY="bwk_test_key_for_development_only_do_not_use_in_prod"
BASE="http://localhost:3000"
FIXTURE_ORIGIN="${FIXTURE_ORIGIN:-http://127.0.0.1:4010}"

# --- Full API CRUD lifecycle ---
# (Most CRUD is already tested in Phase 2-5 checkpoints; this focuses on API-specific features)

# List boards
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/boards" | jq

# Create board via API
CREATE_API_BOARD_RESPONSE=$(curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "API Test Board", "description": "Created via API"}' \
  "$BASE/api/boards")
echo "$CREATE_API_BOARD_RESPONSE" | jq
BOARD_ID=$(echo "$CREATE_API_BOARD_RESPONSE" | jq -r '.data.id')

# Create tile from URL with board placement
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"url\": \"$FIXTURE_ORIGIN/direct-image.jpg\", \"board_id\": \"$BOARD_ID\"}" \
  "$BASE/api/tiles" | jq
# Should return tile AND it should be placed on the board

# --- Auth enforcement ---
# Invalid API key → 401
curl -s -H "Authorization: Bearer invalid-key" "$BASE/api/boards" | jq
# Should return 401

# No auth header → 401
curl -s "$BASE/api/tiles" | jq
# Should return 401 (for user-specific endpoints)

# --- API key management (via API, not UI) ---
# Generate new API key
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "Test Key 2"}' \
  "$BASE/api/keys" | jq
# Should return key with plaintext shown once

# Capture the new key's ID from the creation response
NEW_KEY_RESPONSE=$(curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "Key To Revoke"}' \
  "$BASE/api/keys")
NEW_KEY=$(echo "$NEW_KEY_RESPONSE" | jq -r '.data.key')
NEW_KEY_ID=$(echo "$NEW_KEY_RESPONSE" | jq -r '.data.id')

# New key works
curl -s -H "Authorization: Bearer $NEW_KEY" "$BASE/api/boards" | jq
# Should return test-user-1 boards

# List keys (no secrets shown)
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/keys" | jq
# Should show key_prefix, name, last_used_at — no key_hash or plaintext

# Revoke key by its known ID
curl -s -X DELETE -H "Authorization: Bearer $API_KEY" "$BASE/api/keys/$NEW_KEY_ID" | jq

# Revoked key no longer works
curl -s -H "Authorization: Bearer $NEW_KEY" "$BASE/api/boards" | jq
# Should return 401

# --- LLM-friendly features ---
# board_hint fuzzy matching
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"url\": \"$FIXTURE_ORIGIN/direct-image-2.jpg\", \"board_hint\": \"API Test\"}" \
  "$BASE/api/tiles" | jq
# Should match "API Test Board" or return suggestions

# No board_id → tile created without board placement, response includes board suggestions
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"url\": \"$FIXTURE_ORIGIN/direct-image-3.jpg\"}" \
  "$BASE/api/tiles" | jq
# Should return created tile + suggestions.boards listing available boards

# Multi-image extraction
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"url\": \"$FIXTURE_ORIGIN/page-with-multiple-images.html\", \"multi\": true, \"board_id\": \"$BOARD_ID\"}" \
  "$BASE/api/tiles" | jq
# Should return multiple tiles

# --- Rate limiting ---
# (Only works when UPSTASH_REDIS_REST_URL is configured)
npm run test:integration -- -t "rate limit"

# Rate limit headers present
curl -s -D - -H "Authorization: Bearer $API_KEY" "$BASE/api/boards" 2>&1 | grep -i "x-ratelimit"
# Should show X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset

# --- Health check ---
curl -s "$BASE/api/health" | jq
# Should return only a minimal liveness payload such as { status: "ok" }

# --- MCP Server ---
# Use the repo-local MCP server entrypoint for implementation-time checks; do not depend on a published npm package here.
npm run test:contract -- -t "mcp"
```

**Browser-verifiable (deferred to Phase 8):**
- See Phase 8 `API key management UI` and `MCP client integration` for the centralized browser verification suite.

---

## Phase 7: Polish & Production Readiness

**Dependencies**: Phase 4 (sharing works); can parallelize with Phase 5-6

**Build order**: Complete all MVP-critical sections (7.1, 7.2, 7.3, 7.6) before starting any nice-to-have sections. Nice-to-have sections (7.4, 7.5, 7.7, 7.8) can be done in any order after MVP-critical items pass, or deferred/skipped entirely for initial launch.

### 7.1 MVP-Critical: Safety & Limits
- [x] Rate limiting — **DEFERRED** until high usage (existing protections: storage quota, auth required, upload size limits)

**Rate limiting enforcement locations**:
- **Auth attempt limits (IP-based)**: Middleware — catches all auth routes including RSC/Server Actions
- **API key limits**: Route handlers for `/api/*` routes only — not middleware (API keys only used for explicit API calls)
- **Upload limits**: Route handler where uploads are processed (not middleware) — ensures limit applies to actual upload, not just route hit
- [x] Storage quotas per user (tracked in User model, default: 100GB)
- [x] Board size limits (max tiles per board): 50,000 tile cap enforced in `board-service.ts`

**Storage quota accounting**:
- Record `bytes_original`, `bytes_thumbnail`, `bytes_display` on Tile at creation time
- **Increment** `storage_used` only in the same database transaction that commits the `Tile` row after all required object writes succeed
- **Do not decrement** on soft-delete (user still "owns" the bytes until purge)
- **Decrement** only when purge job hard-deletes objects, using recorded byte sizes
- If object writes succeed but DB persistence fails, synchronously attempt to delete the written objects before returning an error; failed creates must not leave behind a committed `Tile` row or quota increment
- **Drift mitigation**: Periodic reconciliation endpoint (admin-only) can recompute `storage_used` from actual Tile records if drift suspected; not automated for MVP
- **Empty trash**: Users may permanently delete individual soft-deleted items (or all trash) before the 30-day auto-purge via `DELETE /api/trash/tiles/:id` or `DELETE /api/trash/boards/:id` (force-purge one item) or `DELETE /api/trash` (force-purge all). This immediately deletes storage files, decrements `storage_used`, and hard-deletes the DB row. Requires ownership verification.

**Rate limiting strategy**:
- Backend store: Upstash Redis (serverless-friendly, works with Vercel Edge)
- Algorithm: sliding window (token bucket alternative; simpler, good enough)
- Separate limits:
  - Uploads: 20/hour per user. `multi: true` extraction counts each qualifying candidate image toward this limit **before** any file is persisted. If saving all candidates would exceed the remaining upload quota or the user's storage quota (`bytes_total > storage_limit - storage_used`), the server returns 429/413 without saving any tiles (see §7.1).
  - API reads: 1000/hour per API key
  - API writes: 100/hour per API key
  - **Per-user aggregate**: 2000 reads/hour, 200 writes/hour across all keys (prevents key multiplication abuse)
  - Public anonymous routes other than `/api/health`: IP-based throttling in MVP (applies to public detail reads, public search, token-based board reads, and oEmbed)
  - Auth attempts: 10/minute per IP
- Headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`
- Vercel Edge Middleware handles IP-based limits; API key limits enforced in route handlers

**Deployment note**: Missing Upstash config is allowed only in local dev/test, where rate limiting may be bypassed with a warning. In preview/staging/production, missing `UPSTASH_REDIS_REST_URL` / credentials is a misconfiguration and must fail closed (startup error or `503` on protected routes) rather than silently disabling throttling.

**Page load performance optimizations**:
- [x] **Parallel data fetching**: Auth checks and database queries run concurrently via `Promise.all()` rather than sequentially. The access check still happens before any data is sent to the browser. Example: board page fetches user session and board data in parallel, then checks authorization before rendering.
- [x] **Signed URL caching**: Pre-generated signed URLs stored in DB (see §2.2) eliminate ~500ms per-tile latency from on-demand Supabase signing.
- **Expected latency**: Local dev ~800ms (network to Supabase); deployed on Vercel ~200-300ms (edge proximity to Supabase).

### 7.2 MVP-Critical: Scheduled Cleanup Job
- [x] Implement cleanup cron endpoint (`GET /api/cron/cleanup`)
- [x] Configure Vercel Cron to run daily (`vercel.json`)

**Implementation**:
- Endpoint: `GET /api/cron/cleanup` (Vercel Cron sends GET requests)
- Secured via `CRON_SECRET`: Vercel sends it as `Authorization: Bearer <CRON_SECRET>` header; reject requests without valid match
- **Security**: Ensure request logging excludes `Authorization` header, compare the presented secret in constant time, return `Cache-Control: no-store`, and add `X-Robots-Tag: noindex`
- **Operational hygiene**: Do not link to the cron endpoint from any UI or end-user-facing documentation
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

### 7.3 MVP-Critical: Export
- [x] Export board as ZIP (images + metadata)
- [x] Export board as JSON
- [ ] Export board as PDF (deferred - requires additional library)

### 7.4 Nice-to-Have: Mobile Experience
- [ ] Touch-friendly browsing and board actions
- [ ] Responsive layouts
- [ ] Mobile-optimized upload flow

### 7.5 Nice-to-Have: Help Page
- [x] Static help/FAQ page covering:
  - How to create and organize boards
  - How to share boards (public vs link-shared vs private)
  - Where to find deleted items (Recently Deleted)
  - Storage limits and what counts against quota
  - How to use the API/MCP server
- [x] Link to help page in footer/nav

### 7.6 MVP-Critical: Error Handling & Loading States
- [x] Global error boundary (`error.tsx`)
- [x] Toast notifications for actions (success/error) — `ToastProvider` in layout
- [x] Skeleton loaders for boards and tiles (`skeletons.tsx`)
- [ ] Optimistic UI updates for add/remove/move/copy board actions
- [ ] Retry logic for failed uploads

### 7.7 Nice-to-Have: Accessibility
- [x] Keyboard navigation for all interactions
- [x] Screen reader support (ARIA labels, roles)
- [ ] Alt text field for tiles (optional but encouraged)
- [ ] Focus management for modals and dialogs
- [ ] Sufficient color contrast

### 7.8 Nice-to-Have: Batch Operations
- [ ] Bulk select tiles
- [ ] Bulk move/copy to another board
- [ ] Bulk delete (with explicit confirmation)
- [ ] All batch operations require user confirmation

### 7.9 Validation Checkpoint

**Terminal-verifiable:**
```bash
npm run build
npm run lint
npx tsc --noEmit

# Run canonical regression suites
npm run check
npm run test:unit
npm run test:integration
npm run test:contract
npm run test:smoke

# --- curl integration tests ---
API_KEY="bwk_test_key_for_development_only_do_not_use_in_prod"
BASE="http://localhost:3000"

# --- Export ---
BOARD_ID="33333333-3333-4333-8333-333333333331"

# JSON export
curl -s -H "Authorization: Bearer $API_KEY" \
  "$BASE/api/boards/$BOARD_ID/export?format=json" > /tmp/bw-export.json
cat /tmp/bw-export.json | jq '.data.tiles | length'
# Should match tile count on board

# ZIP export
curl -s -H "Authorization: Bearer $API_KEY" \
  "$BASE/api/boards/$BOARD_ID/export?format=zip" > /tmp/bw-export.zip
unzip -l /tmp/bw-export.zip
# Should list images + metadata.json

# --- Storage quota ---
# Check current usage (session-only, use test auth bypass or browser session)
# curl with session cookie or test bypass to access /api/me
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/tiles" | jq '.data | length'
# Verify tiles endpoint works with API key

# Storage quota enforcement (unit test)
npm run test:unit -- -t "storage quota"

# --- Rate limiting ---
npm run test:integration -- -t "rate limit"

# --- Cleanup job ---
npm run test:integration -- -t "cleanup"
npm run test:integration -- -t "purge"

# Test cleanup endpoint directly (with CRON_SECRET from seed data)
CRON_SECRET="test-cron-secret-for-dev"
curl -s -H "Authorization: Bearer $CRON_SECRET" "$BASE/api/cron/cleanup" | jq
# Should return success

# Verify cleanup rejects invalid secret
curl -s -H "Authorization: Bearer wrong-secret" "$BASE/api/cron/cleanup" | jq
# Should return 401

# --- Error handling ---
npm run test:integration -- -t "error"
npm run test:unit -- -t "validation"

# Verify structured error responses
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{}' \
  "$BASE/api/boards" | jq
# Should return structured error: { error: { code, message, details? } }
```

**Browser-verifiable (deferred to Phase 8):**
- See Phase 8 `Polish & UX` for the centralized browser verification suite.

---

## Phase 8: Testing & Browser Verification

**Dependencies**: Phase 6 (all features exist to test); can start unit tests earlier

**Purpose**: Two goals:
1. **Audit and fill gaps** in test coverage not addressed by per-phase validation checkpoints (unit + integration, all terminal-based)
2. Run all **browser-required and auth-required** tests that were deferred from earlier phases

> **Important for agents**: Tests should be written *during* each phase alongside the implementation (per the §1.10 execution loop). Phases 8.1–8.2 are an **audit pass** to catch anything missed — not the place where tests are first written. If you followed the per-phase validation checkpoints, most items in 8.1–8.2 should already be covered.

### 8.1 Unit Tests (Terminal)
- [ ] Adapter implementations (InMemoryStorageAdapter, MockAuthAdapter, SupabaseStorageAdapter, SupabaseAuthAdapter)
- [ ] Data model utilities (soft-delete filtering, board sort parsing/validation)
- [ ] Image processing functions (Sharp resize, format detection, validation, dimension extraction)
- [ ] Masonry layout algorithm (pure function: column assignment, height calculation, text measurement)
- [ ] URL image candidate ranking/extraction helpers (`og:image`, `twitter:image`, largest-image fallback, qualifying image filters)
- [ ] URL validation and SSRF protection (scheme allowlist, IP blocking, redirect limits)
- [ ] API key hashing and verification (HMAC-SHA256, constant-time compare)
- [ ] Cursor pagination (signing, validation, cross-board replay rejection)
- [ ] Search vector generation and querying
- [ ] Invite-only gate logic (allowlist check, email canonicalization)
- [ ] Validation schemas and canonicalizers (title/caption/name limits, whitespace trimming, username/email normalization)

### 8.2 Integration Tests (Terminal)
- [ ] Tile and board API routes (CRUD, duplicate, restore, board placement, move/copy/remove semantics)
- [ ] Search, browsing, bookmarks, trash, and public-user-board routes
- [ ] Permission enforcement (cross-user access denied, board visibility modes, bookmark privacy, shared-with-me access)
- [ ] Sharing routes and contracts (public, link-shared, share-link create/list/delete, viewer invite/revoke)
- [ ] API key auth flow (create, use, revoke, verify rejection)
- [ ] Export, oEmbed, and metadata responses (JSON/ZIP export contents, Open Graph/oEmbed contracts)
- [ ] Storage quota accounting (increment on upload, no decrement on soft-delete, decrement on purge)
- [ ] Cleanup job (soft-delete expiry, storage file deletion, purge_pending retry, cron auth)
- [ ] Rate limiting logic (sliding window, per-user aggregate limits)
- [ ] MCP server tool handlers and API-facing contracts

### 8.3 Validation Checkpoint (Terminal)

```bash
# Core regression gate
npm run check

# Unit tests
npm run test:unit

# Integration tests
npm run test:integration

# Contract tests
npm run test:contract

# Smoke tests
npm run test:smoke

# Coverage report
npm run test:coverage
```

**Verify test coverage:**
- [ ] Adapters: >90% coverage
- [ ] API routes: >80% coverage
- [ ] Critical paths (auth helpers, sharing permissions): 100% coverage
- [ ] Image processing: >90% coverage

**CI verification:**
- [ ] All tests pass in CI pipeline
- [ ] No flaky tests (run 3x to verify)

### 8.4 Browser & Auth E2E Tests (Playwright)

**Purpose**: This is where all browser-required and auth-required tests run. Everything above this point is terminal-testable. An AI agent without browser access stops at 8.3. Playwright should cover browser-only UX and real auth/session/provider flows, but should not duplicate backend coverage that is already stable at the unit/integration/contract layers.

**Prerequisites**: Real Supabase project configured (Auth + Storage), dev server running with real auth (no test auth bypass enabled).

**Auth flows:**
- [ ] User registration via email/password
- [ ] User login via email/password
- [ ] User logout
- [ ] Session persists on page refresh when logged in
- [ ] OAuth sign-in (Google, GitHub) → user created, session established
- [ ] Password reset: request → email → link → update → sign in with new password
- [ ] Invite-only gate: `INVITE_ONLY=true` + allowlisted email → signup succeeds
- [ ] Invite-only gate: non-allowlisted email → signup rejected with clear error
- [ ] Invite-only gate: OAuth with non-allowlisted email → no app user created, clear error
- [ ] CSRF: Server Actions work normally; direct fetch without CSRF token is rejected

**Tile UI:**
- [ ] Upload image via drag-and-drop → tile created, visible in UI
- [ ] Upload image via file picker → tile created
- [ ] Paste URL in UI → tile created with extracted image
- [ ] Preview URL candidate images in UI and save selected image(s)
- [ ] View single tile page renders correctly (title, caption, source link)
- [ ] Edit tile metadata in UI → persists on refresh
- [ ] Delete tile from UI with confirmation → tile removed from active views
- [ ] Duplicate tile from UI → duplicate appears as a distinct tile
- [ ] Animated GIF displays and plays correctly

**Board UI:**
- [ ] Create board from UI
- [ ] Rename board from UI
- [ ] Delete board from UI with confirmation
- [ ] Change board list sort order from UI
- [ ] Masonry layout renders visually (no overlaps, fills columns evenly)
- [ ] Resize browser → masonry reflows instantly (no flicker or mispositioned tiles)
- [ ] Tiles with long titles/captions get taller cards; tiles with no text are shorter
- [ ] Add existing tile to board from UI
- [ ] Remove tile from board without deleting the tile itself
- [ ] Move tile between boards from UI
- [ ] Copy tile to another board from UI
- [ ] Paginated display with clear "end of board" indicator
- [ ] Export board button in board menu (JSON, ZIP, PDF via `GET /api/boards/:id/export`)
- [ ] Future enhancement only: drag-to-reorder tiles within a board

**Recovery UI:**
- [ ] "Recently deleted" view lists soft-deleted tiles and boards
- [ ] Restore tile from trash → tile returns, but prior board placement is not restored
- [ ] Restore board from trash → board returns and is accessible again

**Sharing UI:**
- [ ] Public board viewable in incognito browser window
- [ ] Private board shows 404 page (not raw JSON) when not logged in
- [ ] Invite viewer by email or username from board settings (`POST /api/boards/:id/viewers`)
- [ ] Revoke viewer access from board settings (`DELETE /api/boards/:id/viewers/:userId`)
- [ ] Viewer list displayed in board settings (`GET /api/boards/:id/viewers`)
- [ ] Create named share links from UI and show the raw share URL once at creation time
- [ ] Revoke one share link from UI without affecting other active links on the same board
- [ ] "Shared with me" board list in UI

**Discovery UI:**
- [ ] "All Tiles" view renders and paginates correctly
- [ ] Browse user's own boards in UI
- [ ] Browse tiles within a board in UI
- [ ] Search bar component in sidebar or header with keyboard shortcut
- [ ] Search results page for tiles (`GET /api/search/tiles`)
- [ ] Search results page for boards (`GET /api/search/boards`)
- [ ] Search within a board (`GET /api/search/boards/:id/tiles`)
- [ ] "No results" message displays correctly
- [ ] Bookmarks page (`/bookmarks`) showing grouped sections (tiles, boards, users) from `GET /api/bookmarks`
- [ ] Bookmark/unbookmark toggle on tile detail, board detail, and user profile pages
- [ ] Public user profile page (`/users/[id]`) showing public boards from `GET /api/users/:id/boards`
- [ ] Browse public boards by bookmarked user

**API key management UI:**
- [ ] Generate API key from settings → key displayed once
- [ ] Scope selection UI on key creation (checkboxes for each scope, with destructive scopes visually warned)
- [ ] Key list shows prefix, name, scopes, last_used — no secrets
- [ ] Revoke key via UI

**Polish & UX:**
- [ ] Error boundary catches crashes → friendly error page
- [ ] Toast notifications appear for actions (success/error)
- [ ] Skeleton loaders show during data fetch
- [ ] Keyboard navigation for all interactions
- [ ] Screen reader support (ARIA labels, roles)
- [ ] Bulk select, move/copy, delete UI with confirmation dialogs
- [ ] Mobile: touch reorder and upload flow
- [ ] Accessibility audit (axe / Lighthouse)

**Help UI:**
- [ ] Help/FAQ page renders expected sections
- [ ] Footer/nav links to help page correctly

**MCP client integration:**
- [ ] MCP server works with Claude Desktop
- [ ] MCP server works with Cursor

```bash
# Run E2E tests
npm run test:e2e
  
# Run accessibility-specific E2E tests
npm run test:accessibility
```

---
 
## Phase 9: Deployment

**Dependencies**: Phase 8 (tests pass); Phase 7.1-7.3 (MVP-critical items complete)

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
- [ ] ~~Trigger a test error → appears in Sentry/error tracker~~ (Sentry skipped for MVP)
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
- **Text Measurement / Tile Layout**: `@chenglou/pretext` (canvas-based text height prediction for masonry grid)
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
  upload(data: UploadInput, path: string, contentType: string): Promise<{ path: string }>
  delete(path: string): Promise<void>
  getSignedUrl(path: string, expiresIn?: number): Promise<string>
}

// lib/adapters/auth.ts
interface AuthAdapter {
  signIn(email: string, password: string): Promise<Session>
  signUp(email: string, password: string): Promise<Session>
  signOut(): Promise<void>
  getSession(): Promise<Session | null>
  getUser(): Promise<User | null>
  signInWithOAuth(provider: 'google' | 'github'): Promise<{ url: string }>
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

### Search & Performance at Scale

Items deliberately deferred from the search performance pass (Apr 2026). Each is fine to skip until the corresponding trigger fires; doing them earlier just adds complexity.

**Database denormalization** (trigger: search-page p95 latency exceeds ~500ms, or visibility filtering shows up in slow-query logs)
- [ ] Denormalize `Board.tile_count` (increment/decrement in BoardTile create/delete transactions). Eliminates the correlated `(SELECT COUNT(*) FROM "BoardTile" ...)` subquery in `searchBoards` (`@/Users/parkerduff/Repositories/apps/boardwalker/src/lib/services/search-service.ts:199`).
- [ ] Denormalize `Tile.is_publicly_visible` boolean (recomputed when `Tile.visibility` changes or when a tile joins/leaves a public board). Replaces the nested `EXISTS (SELECT ... FROM BoardTile JOIN Board ...)` visibility check in `searchTiles` (`@/Users/parkerduff/Repositories/apps/boardwalker/src/lib/services/search-service.ts:66-90`) with a single indexed boolean.
- [ ] Add btree indexes on `Tile(deleted_at, created_at DESC)` and `Board(deleted_at, updated_at DESC)` to let the planner stream LIMIT directly from the index when search match sets are large.

**Hot-path writes out-of-band** (trigger: signed-URL refreshes show up in DB row-lock contention or autovacuum churn)
- [ ] Move `refreshTileSignedUrls` UPDATE off the search read path. Either:
  - Cache signed URLs in Redis with TTL (read-through, no DB write), or
  - Queue refresh as a background job; serve current URLs synchronously and let the worker rotate them before expiry.
- Currently the search path can issue `db.tile.update` on cache miss (`@/Users/parkerduff/Repositories/apps/boardwalker/src/lib/services/tile-service.ts:87-93`). Rare with 7-day expiry, but a write inside read is a cliff at scale.

**Rate limiter coordination** (trigger: deploying with horizontal scaling, or anonymous-search abuse)
- [ ] Replace in-memory rate limiter (`@/Users/parkerduff/Repositories/apps/boardwalker/src/lib/api/rate-limit.ts`) with Upstash Ratelimit or a Redis-backed token bucket. Current limiter is process-local — N instances → effective limit ×N. Already documented as a known limitation in the file header.

**API surface** (trigger: rate limit exhaustion from typing in global search, or wanting client-side caching)
- [ ] Combine `/api/search/boards` + `/api/search/tiles` into a single `/api/search` endpoint returning both groups. Halves rate-limit budget consumption per keystroke and simplifies client cache keys.

**Search engine swap** (trigger: corpus exceeds ~1M searchable rows, OR product needs relevance ranking restored, OR search is multilingual and the `english` text-search config becomes a problem)
- [ ] Move from Postgres FTS (currently sorting by recency rather than `ts_rank` for scalability) to a dedicated search engine: Meilisearch, Typesense, or `paradedb`/`pg_search`. Restores relevance ranking without the per-match sort cost.
- [ ] Reconsider stripping non-English terms — current formatter preserves Unicode but Postgres `to_tsquery('english', ...)` still applies English stemming. A dedicated engine handles per-language analyzers properly.

**Anonymous search policy** (trigger: anonymous traffic dominates search load, or scraping becomes visible in logs)
- [ ] Decide whether to keep anonymous global search at all. Currently allowed but rate-limited tighter (3/sec/IP) than authed (10/sec/user). Cheaper option: require auth for `/api/search/*`, keep public board/tile pages crawlable individually.
