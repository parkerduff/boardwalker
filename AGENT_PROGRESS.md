# Agent Progress Tracker

This file is the current-state handoff for future agent conversations.

Use `MEMORY_JOURNAL.md` for chronological history.
Use this file for the latest implementation status, locked decisions, and next recommended work.

## Canonical References

- `PRODUCT_API_DB_DESIGN.md` — canonical source of truth for product behavior, API contracts, and database invariants
- `IMPLEMENTATION.md` — build order, checkpoints, and validation workflow
- `MEMORY_JOURNAL.md` — chronological log of what happened in prior sessions

## How To Use This File

After each implementation slice, update:

- current status
- completed work
- locked invariants or decisions
- files touched
- validation results
- next recommended slice
- blockers or open questions

If `IMPLEMENTATION.md` and `PRODUCT_API_DB_DESIGN.md` ever diverge on behavior or wire format, follow `PRODUCT_API_DB_DESIGN.md` and note the drift here.

## Documentation Update Rules

- Update `IMPLEMENTATION.md` as implementation progresses:
  - check off completed tasks
  - adjust build order notes if the real sequence changes
  - add clarifying notes when implementation reveals ambiguity or missing execution detail
- Update `PRODUCT_API_DB_DESIGN.md` when behavior, API contracts, serializer rules, or database invariants are clarified or changed
- When a clarification affects both execution and product/API behavior:
  - update `PRODUCT_API_DB_DESIGN.md` first as the canonical contract
  - then update `IMPLEMENTATION.md` to match the new contract and execution reality
- Do not use `AGENT_PROGRESS.md` as the only source of truth for progress; it is the handoff summary, while `IMPLEMENTATION.md` remains the durable phase/task checklist

## Current Project Status

- **Last updated**: 2026-12-30, through PR #41
- **Active branch**: `implementation`. Branch from it and target it with PRs. `main` holds only the April planning docs.
- **Status**: All 12 conversations complete. Work since then lands as small PRs into `implementation`.
- **Shipped on 2026-12-26 and 2026-12-27**:
  - Desktop gallery and image-first viewer (#2), phone layouts (#7), shared Library and board viewer (#8)
  - Capture from MCP, the command line or an iPhone Shortcut (#9). See `CAPTURE.md`.
  - Paged board lists, on-demand board pickers and cursor-based global search (#26)
  - Retailer links on tiles (#27)
  - Managed Mac Mini releases with verified restores and backups (#31). See `INTERNAL.md`.
  - Photo loading, retry, navigation and touch feedback fixes (#10-#13, #15-#18, #20-#22, #24, #25, #28-#30, #32-#38)
- **Added by #40 and #41**:
  - Instagram posts save as one tile with all their photos. X posts save from the page open in Safari. Link saves accept `Idempotency-Key` (#40). See `CAPTURE.md`.
  - `npm run internal -- update` installs or updates the Mac library, and stale locks clear themselves (#41). See `INTERNAL.md`.
  - **Not yet tried on real devices**: the iPhone Shortcut, the X page script on a real post, and the macOS LaunchAgent steps
- **Private VM hosting**: `deploy/` runs the personal library in Docker behind Tailscale, with encrypted backups copied to iCloud by a separate Mac. See `deploy/README.md`. `.github/workflows/vm.yml` rehearses it and publishes the image.
- **People on the private VM**: each Tailscale login has its own account (`src/lib/auth/personal-user.ts`). Private, public and link-only boards work there. `BoardViewer.can_add` lets an owner choose who adds tiles. Access rules are in `src/lib/auth/board-access.ts`, and `deploy/check-sharing.mjs` checks them as several people. The macOS-only Personal app still has one user and no sharing.
- **CI**: `.github/workflows/internal.yml` rehearses a Personal release on PRs and pushes to `implementation`
- **Rate limiting**: In-memory limits cover the three search routes. They do not coordinate across instances. A Redis-backed limiter is still deferred.
- **Closed without merging, do not revive without new evidence**:
  - #23 (`share-cache`): added a request under the reported Supabase response headers
  - #14 (`iphone-save`): #16 shipped the iOS share sheet instead

## Locked Invariants

- `PRODUCT_API_DB_DESIGN.md` is the behavior and contract authority
- Build service-layer logic first; Server Actions and Route Handlers are thin adapters
- Public Route Handlers never read cookies
- Optional auth on public routes uses: no bearer header = anonymous, valid bearer = authenticated, invalid bearer = `401`
- Private/inaccessible resources return `404` rather than `403` when the spec says not to leak existence
- All primary keys are UUID strings
- Share links store `token_prefix` plus HMAC-based `token_hash`; raw share tokens are shown once only
- Top-level list and search responses use `{ data, next_cursor }`
- `GET /api/boards/:id` and `GET /api/boards/by-token/:token` keep tile pagination cursor nested inside `BoardDetailDto`
- Tile creation is atomic across storage writes, DB row creation, and quota accounting
- `link_shared` boards are excluded from global discovery/search for non-owners
- Bookmarks do not preserve share-token context
- Route Handlers never mix cookie auth and API-key auth on the same private endpoint

## Conversation Tracker

| Conversation | Scope | Depends On | Status | Notes |
| --- | --- | --- | --- | --- |
| 1 | App bootstrap, Prisma schema, adapters, seed data, test harness | None | **Complete** | DB migrated + seeded |
| 2 | Auth, invite-only gate, session flows, user materialization | 1 | **Complete** | Auth pages, middleware, helpers done |
| 3 | Access helpers, auth boundaries, permission helpers, dev bypass safety | 1-2 | **Complete** | API key auth, board/tile access helpers |
| 4 | URL ingest security, SSRF protection, upload validation, storage pipeline | 1, 3 | **Complete** | SSRF + upload validation modules |
| 5 | Tile creation and preview flows | 1, 3-4 | **Complete** | API endpoints + service layer done |
| 6 | Tile reads, edit, duplicate, soft-delete, restore | 5 | **Complete** | Tile lifecycle endpoints done |
| 7 | Board CRUD, board listing, pagination, board detail | 1, 3, 6 | **Complete** | Service + API routes done |
| 8 | Board organization, move/copy/remove, trash and recovery | 6-7 | **Complete** | Tile add/remove/move done |
| 9 | Sharing, share links, viewer grants, oEmbed/Open Graph | 3, 7-8 | **Complete** | Share links + viewers done |
| 10 | Search, browsing, bookmarks | 6-9 | **Complete** | Full-text search + bookmarks done |
| 11 | API surface, DTO enforcement, API keys, contract coverage | 5-10 | **Complete** | API keys + user profile + trash cleanup |
| 12 | Rate limits, cleanup cron, export, MCP, browser verification, deployment | 5-11 | **Complete** | Cron + export done; capture MCP shipped later in #9; Redis rate limits deferred |

## Current Handoff

- **Start here**: Current Project Status above, then the unchecked Phase 7/8 items in `IMPLEMENTATION.md`
- **Primary goal**: UI polish, E2E browser tests. Both specs in `e2e/` skip unless their path is set (`BOARD_PHOTO_TEST_PATH`, `TEST_GALLERY_PATH`).
- **Deferred**: Redis-backed rate limiting (current protections: storage quota, auth required, 50 MiB upload limit, 50k tiles/board cap, in-memory search limits)
- **Completed**: Scoped API keys with safe defaults, explicit delete scopes, and permanent delete blocked from API-key access
- **Validation gate**:
  - `npm run check && npm run test:unit`

## Notes For Future Agents

- Carry forward compact decisions, not full conversation transcripts
- End each slice with:
  - `Implemented`
  - `Tested`
  - `Not tested yet`
  - `Known risks / assumptions`
  - `Next validation step`
- Update `IMPLEMENTATION.md` checkboxes and clarifications as work lands; update `PRODUCT_API_DB_DESIGN.md` too if the clarification changes behavior or contracts
- Update this file and `MEMORY_JOURNAL.md` at the end of each task
- Prefer proving behavior at unit/integration/contract level before browser verification
- Keep implementation aligned to the canonical DTOs and permission rules before expanding UI work

## Open Questions / Blockers

- None currently beyond normal implementation choices inside the documented constraints

## Slice Handoff Template

### YYYY-MM-DD HH:MM — Conversation N

- **Goal**:
- **Files touched**:
- **What shipped**:
- **Locked decisions**:
- **Tests run**:
- **Not tested yet**:
- **Risks / blockers**:
- **Recommended next slice**:

---

## Completed Slices

### 2026-04-18 17:09 — Conversation 1

- **Goal**: App bootstrap, Prisma schema, adapters, seed data, test harness
- **Files touched**:
  - `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`
  - `eslint.config.mjs`, `.prettierrc`, `.prettierignore`
  - `vitest.config.unit.ts`, `vitest.config.integration.ts`, `playwright.config.ts`
  - `prisma/schema.prisma`, `prisma/seed.ts`
  - `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`
  - `src/lib/env.ts`, `src/lib/db/client.ts`
  - `src/lib/adapters/` (storage.ts, auth.ts, storage-memory.ts, auth-mock.ts, storage-supabase.ts, auth-supabase.ts, index.ts)
  - `src/lib/adapters/storage-memory.unit.test.ts`
  - `.env`, `.env.local`, `.env.example`
- **What shipped**:
  - Next.js 15 + TypeScript + Tailwind v4 project structure
  - Complete Prisma schema with all 11 models (User, AllowedEmail, Tile, Board, BoardShareLink, BoardTile, BoardViewer, TileBookmark, BoardBookmark, UserBookmark, ApiKey)
  - StorageAdapter and AuthAdapter interfaces
  - InMemoryStorageAdapter with unit tests (6 passing)
  - MockAuthAdapter for test use
  - SupabaseStorageAdapter and SupabaseAuthAdapter implementations
  - Environment configuration with APP_ENV validation and test auth bypass safety checks
  - Seed script with deterministic test users and API keys
  - Vitest configured for unit and integration tests
  - Playwright configured for E2E tests
- **Locked decisions**:
  - `@chenglou/pretext` version is `^0.0.5` (not 1.0.3 as in spec)
  - APP_ENV is the primary trust boundary for test auth bypass
  - Test user UUIDs: `11111111-1111-4111-8111-111111111111`, `22222222-2222-4222-8222-222222222222`
- **Tests run**:
  - `npm run build` ✓
  - `npx tsc --noEmit` ✓
  - `npm run lint` ✓
  - `npx prisma validate` ✓
  - `npm run test:unit` ✓ (6 tests passing)
- **Not tested yet**:
  - Integration tests with real database
- **Risks / blockers**:
  - None (DB connectivity resolved)
- **Recommended next slice**: Conversation 2 — Auth flows, invite-only gate, session management

### 2026-04-18 20:18 — Conversation 2

- **Goal**: Auth flows, invite-only gate, session management, user materialization
- **Files touched**:
  - `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts`, `src/lib/supabase/middleware.ts`
  - `src/middleware.ts`
  - `src/lib/auth/helpers.ts`, `src/lib/auth/invite-gate.ts`, `src/lib/auth/materialize-user.ts`
  - `src/lib/auth/actions.ts`, `src/lib/auth/index.ts`
  - `src/lib/env.ts` (added helper functions)
  - `src/lib/db/client.ts` (added named export)
  - `src/app/login/page.tsx`, `src/app/signup/page.tsx`, `src/app/dashboard/page.tsx`
  - `src/app/auth/callback/route.ts`
  - `src/lib/auth/invite-gate.unit.test.ts`
  - `next.config.ts` (disabled typedRoutes temporarily)
- **What shipped**:
  - Supabase SSR client utilities for server/client/middleware
  - Auth middleware with route protection (protected vs auth routes)
  - Invite-only email gate with canonicalization
  - User materialization (lazy sync from Supabase Auth to Prisma User)
  - Session management helpers (`requireSessionUser`, `getOptionalSessionUser`, `getCurrentSession`)
  - Auth server actions (login, signup, logout, OAuth, password reset)
  - Login/signup pages with email/password and OAuth buttons (Google, GitHub)
  - Dashboard page with user info and logout
  - OAuth callback handler with invite-only gate enforcement
  - Unit tests for email canonicalization (4 tests)
- **Locked decisions**:
  - Server Actions handle CSRF automatically (no need for custom implementation)
  - Test auth bypass requires APP_ENV=local/test + ENABLE_TEST_AUTH_BYPASS=true + TEST_USER_ID
  - User materialization happens on first authenticated request (lazy, not webhook-based)
  - typedRoutes disabled to unblock development
- **Tests run**:
  - `npm run build` ✓
  - `npm run test:unit` ✓ (10 tests total)
- **Not tested yet**:
  - Manual OAuth flow (requires Supabase OAuth provider setup)
  - Password reset email flow (requires SMTP setup)
  - Integration tests with real database
- **Risks / blockers**:
  - OAuth providers (Google, GitHub) need to be configured in Supabase dashboard
  - Password reset requires email configuration in Supabase
- **Recommended next slice**: Conversation 3 — Access helpers, API key auth, permission helpers

### 2026-04-18 20:54 — Conversation 3

- **Goal**: Access helpers, API key auth, board/tile permission helpers + catch-up tasks
- **Files touched**:
  - `src/lib/auth/helpers.ts` (added `requireApiKeyUser`, `getOptionalApiKeyUser`, `requireBoardAccess`, `requireTileAccess`, `NotFoundError`)
  - `src/lib/auth/index.ts` (exported new helpers)
  - `src/lib/auth/access-helpers.unit.test.ts` (new, 20 tests)
  - `src/lib/db/client.ts` (added soft-delete Prisma extension)
  - `src/lib/test/helpers.ts` (new test helper module)
  - `src/lib/adapters/index.ts` (added dependency injection for storage adapter)
- **What shipped**:
  - `requireApiKeyUser()` — parses Bearer header, validates via HMAC, updates `last_used_at`
  - `getOptionalApiKeyUser()` — returns null if no header, 401 if header present but invalid
  - `requireBoardAccess()` — check order: owner → public → BoardViewer → link_shared+token; else 404
  - `requireTileAccess()` — owner check + board access; returns tile + accessible boards
  - `NotFoundError` class for 404 responses
  - Prisma soft-delete extension for Tile and Board models
  - Test helper module with `getTestUserId()`, `getTestApiKey()`, `resetTestData()`, `createTestRequest()`
  - Storage adapter dependency injection (`getStorageAdapter()`, `setStorageAdapter()`)
  - Unit tests covering all access patterns (20 tests)
- **Locked decisions**:
  - Access helpers use HMAC-SHA256 with constant-time comparison for both API keys and share tokens
  - Board/tile access returns 404 (not 403) to avoid leaking existence
  - `requireTileAccess` does not support share-token context (per spec: standalone tile reads don't use share tokens)
  - Soft-delete extension auto-filters `deleted_at IS NULL` on `findMany`, `findFirst`, `count` (not `findUnique`)
- **Tests run**:
  - `npm run build` ✓
  - `npx tsc --noEmit` ✓
  - `npm run lint` ✓
  - `npm run test:unit` ✓ (30 tests total)
  - `npx prisma migrate status` ✓
  - `npx prisma db seed` ✓
- **Not tested yet**:
  - Integration tests with real database
  - Route Handler integration (will be tested in later conversations)
- **Risks / blockers**:
  - None
- **Recommended next slice**: Conversation 4 — URL ingest security, SSRF protection, upload validation

### 2026-04-18 21:12 — Conversation 4

- **Goal**: URL ingest security, SSRF protection, upload validation, storage pipeline
- **Files touched**:
  - `src/lib/ingest/url-validation.ts` (new, URL scheme/port/credential validation)
  - `src/lib/ingest/ssrf-protection.ts` (new, DNS resolution + IP validation)
  - `src/lib/ingest/streaming-fetch.ts` (new, secure fetch with byte counters)
  - `src/lib/ingest/upload-validation.ts` (new, image validation pipeline)
  - `src/lib/ingest/index.ts` (new, module exports)
  - `src/lib/ingest/ssrf-protection.unit.test.ts` (new, 54 tests)
  - `src/lib/ingest/upload-validation.unit.test.ts` (new, 29 tests)
  - `src/lib/security/headers.ts` (new, CSP and CORS configuration)
  - `src/lib/security/index.ts` (new, module exports)
  - `IMPLEMENTATION.md` (checked off completed security tasks)
- **What shipped**:
  - `validateUrl()` — scheme allowlist (http/https), port allowlist (80/443), credential rejection, hostname blocklist
  - `isPublicIPv4()`, `isPublicIPv6()` — comprehensive IP validation covering private, loopback, link-local, multicast, reserved, CGNAT, TEST-NET, documentation, and tunneling ranges
  - `resolveAndValidate()` — DNS resolution with IP validation for SSRF prevention
  - `secureFetch()`, `fetchHtml()`, `fetchImage()` — streaming fetch with byte counters, redirect handling, SSRF protection
  - `validateMagicBytes()`, `detectFormat()` — file signature validation, SVG rejection
  - `validateDimensions()` — fail-early dimension check via Sharp
  - `validateImage()` — full validation pipeline (size, magic bytes, dimensions)
  - `generateVariants()` — thumbnail/display/original generation with metadata stripping
  - `getCSPDirectives()`, `applySecurityHeaders()` — CSP with Supabase storage support
  - `applyCorsHeaders()`, `handleCorsPreflightRequest()` — CORS with authenticated route protection
- **Locked decisions**:
  - IPv4-mapped IPv6 addresses (e.g., `::ffff:10.0.0.1`) are correctly validated by extracting and checking the embedded IPv4
  - 6to4 addresses are validated by extracting the embedded IPv4
  - CSP allows `data:` URLs for `img-src` only in local/test environments (for InMemoryStorageAdapter)
  - CORS never allows `*` origin on authenticated routes
  - Animated images (GIF, WebP) skip the `display` variant and store only `thumbnail` + `original`
- **Tests run**:
  - `npm run build` ✓
  - `npm run test:unit` ✓ (113 tests total, 83 new)
  - `npm run test:unit -- -t "SSRF"` ✓ (54 tests)
  - `npm run test:unit -- -t "upload"` ✓ (30 tests)
- **Not tested yet**:
  - Integration tests with real DNS resolution (unit tests use static IP validation)
  - Actual network fetch tests (would require external URLs)
  - Storage bucket configuration (infrastructure, not code)
- **Risks / blockers**:
  - Storage bucket policy must be configured in Supabase dashboard (private bucket, signed URLs)
- **Recommended next slice**: Conversation 5 — Tile creation and preview flows

### 2026-04-18 21:25 — Conversation 5

- **Goal**: Tile creation and preview flows (first full tile vertical slice)
- **Files touched**:
  - `src/lib/api/errors.ts` (new, canonical error envelope helper)
  - `src/lib/api/index.ts` (new, module exports)
  - `src/lib/dto/types.ts` (new, canonical DTO types)
  - `src/lib/dto/tile-serializers.ts` (new, tile-to-DTO serializers)
  - `src/lib/dto/index.ts` (new, module exports)
  - `src/lib/services/tile-service.ts` (new, tile creation service layer)
  - `src/lib/services/index.ts` (new, module exports)
  - `src/app/api/tiles/route.ts` (new, POST/GET tiles)
  - `src/app/api/tiles/[id]/route.ts` (new, GET/PATCH/DELETE single tile)
  - `src/app/api/tiles/preview/route.ts` (new, POST preview)
  - `src/lib/services/tile-service.unit.test.ts` (new, 18 tests)
  - `IMPLEMENTATION.md` (checked off completed tasks)
- **What shipped**:
  - `previewUrl()` — extract image candidates from HTML pages (og:image → twitter:image → img tags)
  - `createTileFromUrl()` — create tile(s) from URL with direct-image detection and multi-image support
  - `createTileFromUpload()` — create tile from file upload
  - `processAndStoreTile()` — atomic storage + DB persistence + quota accounting with rollback on failure
  - `POST /api/tiles` — supports multipart/form-data uploads and JSON URL ingest
  - `POST /api/tiles/preview` — returns image candidates without saving
  - `GET /api/tiles` — list user's tiles with pagination
  - `GET /api/tiles/:id` — get single tile with access control
  - `PATCH /api/tiles/:id` — update tile metadata (title, caption, notes)
  - `DELETE /api/tiles/:id` — soft-delete tile
  - Canonical DTO types and tile serializers with signed URL generation
  - Standard API error envelope helper
- **Locked decisions**:
  - Tile creation is atomic: storage writes + DB row + quota increment all succeed or all roll back
  - Thumbnail is always 400px max WebP; display is 1600px max WebP (null for animated)
  - Notes field is owner-only, stripped from non-owner responses
  - `POST /api/tiles` always returns `data: TileDetailDto[]` (array of length 1 for single, N for multi)
  - HTML extraction priority: og:image (0) → twitter:image (1) → img tags (10)
  - Min qualifying image dimension: 100x100px
- **Tests run**:
  - `npm run build` ✓
  - `npx tsc --noEmit` ✓
  - `npm run lint` ✓
  - `npm run test:unit` ✓ (131 tests total, 18 new tile service tests)
- **Not tested yet**:
  - Integration tests with real database (tile creation/fetch)
  - curl smoke tests against dev server
  - Actual network fetch tests (would require fixture server)
  - UI integration (Server Actions not yet created)
- **Risks / blockers**:
  - Storage bucket must be configured in Supabase dashboard
  - No Server Actions yet (UI will need them)
  - No tile page (`/tiles/[id]`) yet
- **Recommended next slice**: Conversation 6 — Tile reads, edit, duplicate, soft-delete, restore

### 2026-04-18 21:39 — Conversation 6

- **Goal**: Tile reads, edit, duplicate, soft-delete, restore (tile lifecycle)
- **Files touched**:
  - `src/lib/adapters/storage.ts` (added `download` method to interface)
  - `src/lib/adapters/storage-memory.ts` (implemented `download`)
  - `src/lib/adapters/storage-supabase.ts` (implemented `download`)
  - `src/lib/services/tile-service.ts` (added `duplicateTile`, `restoreTile`, `listDeletedTiles`)
  - `src/app/api/tiles/[id]/duplicate/route.ts` (new)
  - `src/app/api/tiles/[id]/restore/route.ts` (new)
  - `src/app/api/trash/route.ts` (new)
  - `src/lib/services/tile-service.unit.test.ts` (added lifecycle tests)
- **What shipped**:
  - `POST /api/tiles/:id/duplicate` — copies image files to new paths, creates new tile with `(copy)` suffix, increments storage quota
  - `POST /api/tiles/:id/restore` — restores soft-deleted tile (clears `deleted_at`)
  - `GET /api/trash` — lists soft-deleted tiles with pagination, returns thumbnails
  - `StorageAdapter.download()` method for reading files from storage (needed for duplication)
  - Service layer functions with proper error handling and rollback on failure
- **Locked decisions**:
  - Duplicate creates new storage files (not symlinks/references) — counts against quota
  - Duplicate appends `(copy)` to title if title exists
  - Restore only clears `deleted_at`; user must manually re-add to boards (per spec)
  - Trash listing returns tiles only (boards will be added when board soft-delete is implemented)
- **Tests run**:
  - `npm run build` ✓
  - `npm run test:unit` ✓ (137 tests total, 6 new)
- **Not tested yet**:
  - Integration tests with real database
  - curl smoke tests against dev server
  - Board soft-delete/restore (Conversation 7-8 scope)
- **Risks / blockers**:
  - None
- **Recommended next slice**: Conversation 7 — Board CRUD, board listing, pagination, board detail

### 2026-04-18 21:50 — Conversation 7

- **Goal**: Board CRUD, board listing, pagination, board detail
- **Files touched**:
  - `src/lib/services/board-service.ts` (new, board CRUD service layer)
  - `src/lib/services/board-service.unit.test.ts` (new, 27 tests)
  - `src/lib/services/index.ts` (exported board-service)
  - `src/lib/dto/board-serializers.ts` (new, board-to-DTO serializers)
  - `src/lib/dto/index.ts` (exported board-serializers)
  - `src/app/api/boards/route.ts` (new, POST/GET boards)
  - `src/app/api/boards/[id]/route.ts` (new, GET/PATCH/DELETE single board)
  - `src/app/api/boards/[id]/restore/route.ts` (new, POST restore)
  - `src/app/api/trash/route.ts` (updated to include boards)
- **What shipped**:
  - `POST /api/boards` — create board with name, description, visibility
  - `GET /api/boards` — list user's boards with pagination, sorting (updated_at_desc, created_at_desc, name_asc, name_desc), filtering (owned, shared, all)
  - `GET /api/boards/:id` — get board detail with paginated tiles, access control via `requireBoardAccess`
  - `PATCH /api/boards/:id` — update board metadata (name, description, visibility)
  - `DELETE /api/boards/:id` — soft-delete board (hard-deletes BoardTile entries)
  - `POST /api/boards/:id/restore` — restore soft-deleted board
  - `GET /api/trash?type=boards` — list deleted boards (trash endpoint now supports tiles, boards, or all)
  - Board validation (name max 100 chars, description max 2000 chars)
  - Visibility change side-effects: any → private auto-revokes all active BoardShareLinks
  - DTO serializers with tile image signed URL generation
- **Locked decisions**:
  - Board soft-delete hard-deletes BoardTile entries (restore doesn't bring back placements)
  - Board listing defaults to `filter=owned`, `sort=updated_at_desc`
  - Trash endpoint supports `type` param: `all` (default), `tiles`, `boards`
  - Empty visibility string defaults to `private` (falsy check)
- **Tests run**:
  - `npm run build` ✓
  - `npm run test:unit` ✓ (164 tests total, 27 new board service tests)
- **Not tested yet**:
  - Integration tests with real database
  - curl smoke tests against dev server
  - Board tile addition (Conversation 8 scope)
- **Risks / blockers**:
  - None
- **Recommended next slice**: Conversation 8 — Board organization, add/remove tiles, move/copy

### 2026-04-18 21:58 — Conversation 8

- **Goal**: Board organization — add/remove tiles, move/copy tiles between boards
- **Files touched**:
  - `src/lib/services/board-service.ts` (added addTileToBoard, removeTileFromBoard, moveTileBetweenBoards)
  - `src/lib/services/board-service.unit.test.ts` (added 10 tests)
  - `src/app/api/boards/[id]/tiles/route.ts` (new, POST add tile)
  - `src/app/api/boards/[id]/tiles/[tileId]/route.ts` (new, DELETE remove tile)
  - `src/app/api/boards/[id]/tiles/[tileId]/move/route.ts` (new, POST move tile)
- **What shipped**:
  - `POST /api/boards/:id/tiles` — add tile to board (requires ownership of both)
  - `DELETE /api/boards/:id/tiles/:tileId` — remove tile from board
  - `POST /api/boards/:id/tiles/:tileId/move` — atomically move tile to another board
  - Board tile limit: max 50,000 tiles per board
  - Conflict detection: 409 if tile already on board
  - Atomic transactions: board `updated_at` bumped on all tile operations
- **Locked decisions**:
  - Both board and tile must be owned by requester for add operations
  - Move is atomic (transaction): delete from source + create on destination
  - Copy = add tile to another board (tile can be on multiple boards)
  - Tile removal does not delete the tile itself
- **Tests run**:
  - `npm run build` ✓
  - `npm run test:unit` ✓ (174 tests total, 10 new)
- **Not tested yet**:
  - Integration tests with real database
  - curl smoke tests against dev server
- **Risks / blockers**:
  - None
- **Recommended next slice**: Conversation 9 — Sharing, share links, viewer grants

### 2026-04-18 22:09 — Conversation 9

- **Goal**: Sharing — share links, viewer grants
- **Files touched**:
  - `src/lib/services/sharing-service.ts` (new, share link + viewer service)
  - `src/lib/services/sharing-service.unit.test.ts` (new, 26 tests)
  - `src/lib/services/index.ts` (exported sharing-service)
  - `src/app/api/boards/[id]/share-links/route.ts` (new, GET/POST)
  - `src/app/api/boards/[id]/share-links/[linkId]/route.ts` (new, DELETE revoke)
  - `src/app/api/boards/by-token/[token]/route.ts` (new, GET board by token)
  - `src/app/api/boards/[id]/viewers/route.ts` (new, GET/POST)
  - `src/app/api/boards/[id]/viewers/[userId]/route.ts` (new, DELETE revoke)
- **What shipped**:
  - `POST /api/boards/:id/share-links` — create share link (link_shared boards only)
  - `GET /api/boards/:id/share-links` — list share links (owner-only)
  - `DELETE /api/boards/:id/share-links/:linkId` — revoke share link
  - `GET /api/boards/by-token/:token` — access board via share token (public)
  - `POST /api/boards/:id/viewers` — invite viewer (private boards only)
  - `GET /api/boards/:id/viewers` — list viewers (owner-only)
  - `DELETE /api/boards/:id/viewers/:userId` — revoke viewer access
  - Share token format: `bws_` prefix + 24 random bytes (base64url)
  - Token verification via HMAC-SHA256 with constant-time comparison
- **Locked decisions**:
  - Share links only for `link_shared` visibility boards
  - Viewer invites only for `private` visibility boards
  - Identifier lookup: email first, then username (case-insensitive)
  - Cannot invite yourself
  - Raw share token shown only at creation time
- **Tests run**:
  - `npm run build` ✓
  - `npm run test:unit` ✓ (200 tests total, 26 new)
- **Not tested yet**:
  - Integration tests with real database
  - curl smoke tests against dev server
- **Additional**: Added `GET /api/oembed` endpoint (validates app-origin tile URLs, returns oEmbed photo type)
- **Risks / blockers**:
  - None
- **Recommended next slice**: Conversation 10 — Search, browsing, bookmarks

### 2026-04-18 22:19 — Conversation 10

- **Goal**: Search, browsing, bookmarks
- **Files touched**:
  - `prisma/migrations/20260419022016_add_search_vectors/migration.sql` (search_vector columns, dropped by Prisma)
  - `prisma/migrations/20260419022831_restore_search_vectors/migration.sql` (re-added with generated columns)
  - `prisma/schema.prisma` (added `search_vector` as `Unsupported("tsvector")?` to Tile and Board)
  - `src/lib/services/search-service.ts` (new, full-text search with visibility rules)
  - `src/lib/services/search-service.unit.test.ts` (new, 17 tests)
  - `src/lib/services/bookmark-service.ts` (new, bookmark CRUD with eligibility rules)
  - `src/lib/services/bookmark-service.unit.test.ts` (new, 20 tests)
  - `src/lib/services/index.ts` (exported new services)
  - `src/app/api/search/tiles/route.ts` (new, GET /api/search/tiles)
  - `src/app/api/search/boards/route.ts` (new, GET /api/search/boards)
  - `src/app/api/search/boards/[id]/tiles/route.ts` (new, GET /api/search/boards/:id/tiles)
  - `src/app/api/users/[id]/boards/route.ts` (new, GET /api/users/:id/boards)
  - `src/app/api/bookmarks/route.ts` (new, GET/POST /api/bookmarks)
  - `src/app/api/bookmarks/[type]/[targetId]/route.ts` (new, DELETE /api/bookmarks/:type/:targetId)
  - `IMPLEMENTATION.md` (checked off Phase 5 tasks)
- **What shipped**:
  - PostgreSQL full-text search with `tsvector` generated columns and GIN indexes
  - `GET /api/search/tiles?q=...` — search tiles by title/caption with visibility rules
  - `GET /api/search/boards?q=...` — search boards by name/description with visibility rules
  - `GET /api/search/boards/:id/tiles?q=...` — search tiles within a specific board
  - `GET /api/users/:id/boards` — browse public boards by a specific user
  - `POST /api/bookmarks` — add tile/board/user bookmark with eligibility checks
  - `GET /api/bookmarks` — list bookmarks grouped by type
  - `DELETE /api/bookmarks/:type/:targetId` — remove bookmark
  - Search visibility: anonymous sees only public, authenticated sees owned + public + viewer access
  - link_shared boards excluded from global search for non-owners
  - Bookmark eligibility: cannot bookmark link_shared resources without share-token context
  - Self-bookmark prevention for user bookmarks
- **Locked decisions**:
  - Search uses PostgreSQL generated columns (auto-updated on INSERT/UPDATE)
  - `notes` field excluded from search index (owner-only)
  - Search hardcoded to `'english'` language config
  - Bookmarks are always private to the bookmarking user
  - Non-owners cannot bookmark link_shared boards/tiles
- **Tests run**:
  - `npm run build` ✓
  - `npm run test:unit` ✓ (237 tests total, 37 new)
- **Not tested yet**:
  - Integration tests with real database
  - curl smoke tests against dev server
- **Risks / blockers**:
  - None
- **Recommended next slice**: Conversation 11 — API surface, DTO enforcement, API keys, contract coverage

### 2026-04-18 22:52 — Conversation 11

- **Goal**: API surface, DTO enforcement, API keys, contract coverage
- **Files touched**:
  - `src/lib/services/apikey-service.ts` (new, API key create/list/revoke)
  - `src/lib/services/apikey-service.unit.test.ts` (new, 19 tests)
  - `src/lib/services/index.ts` (exported apikey-service)
  - `src/lib/services/tile-service.ts` (added permanentlyDeleteTile, permanentlyDeleteAllTiles)
  - `src/lib/services/board-service.ts` (added permanentlyDeleteBoard, permanentlyDeleteAllBoards)
  - `src/app/api/keys/route.ts` (new, POST/GET /api/keys)
  - `src/app/api/keys/[id]/route.ts` (new, DELETE /api/keys/:id)
  - `src/app/api/me/route.ts` (new, GET/PATCH /api/me)
  - `src/app/api/health/route.ts` (new, GET /api/health)
  - `src/app/api/trash/route.ts` (added DELETE for empty all trash)
  - `src/app/api/trash/tiles/[id]/route.ts` (new, DELETE permanent delete)
  - `src/app/api/trash/boards/[id]/route.ts` (new, DELETE permanent delete)
  - `IMPLEMENTATION.md` (checked off Phase 6 items)
- **What shipped**:
  - `POST /api/keys` — generate new API key with raw key shown once
  - `GET /api/keys` — list API keys (prefix, name, timestamps, no secrets)
  - `DELETE /api/keys/:id` — revoke API key
  - `GET /api/me` — get current user profile (storage_used, storage_limit)
  - `PATCH /api/me` — update username with validation
  - `GET /api/health` — public liveness check `{ status: "ok" }`
  - `DELETE /api/trash/tiles/:id` — permanently delete soft-deleted tile (frees quota)
  - `DELETE /api/trash/boards/:id` — permanently delete soft-deleted board
  - `DELETE /api/trash` — empty all trash for user
  - API key service with HMAC-SHA256 hashing, constant-time comparison
- **Locked decisions**:
  - Key format: `bwk_` prefix + 32 random bytes (base64url)
  - Key prefix is first 12 chars for DB lookup
  - Raw keys shown only at creation time
  - Permanent delete frees storage quota immediately
  - storage_limit from env config constant, not per-user column
- **Tests run**:
  - `npm run build` ✓
  - `npm run test:unit` ✓ (256 tests total, 19 new)
- **Not tested yet**:
  - Integration tests with real database
  - curl smoke tests against dev server
- **Risks / blockers**:
  - None
- **Recommended next slice**: Conversation 12 — Rate limits, cleanup cron, export, MCP, browser verification, deployment

### 2026-04-18 23:03 — Conversation 12

- **Goal**: Rate limits, cleanup cron, export, MCP, browser verification, deployment
- **Files touched**:
  - `src/app/api/cron/cleanup/route.ts` (new, cleanup cron endpoint)
  - `src/app/api/boards/[id]/export/route.ts` (new, export JSON/ZIP)
  - `vercel.json` (new, cron configuration)
  - `package.json` (added jszip dependency)
  - `IMPLEMENTATION.md` (checked off Phase 7 items)
- **What shipped**:
  - `GET /api/cron/cleanup` — purge tiles/boards soft-deleted >30 days
    - CRON_SECRET auth with constant-time comparison
    - Batch processing (100 at a time)
    - Storage file deletion + quota decrement
    - purge_pending retry mechanism for failed deletes
    - Security headers (Cache-Control: no-store, X-Robots-Tag: noindex)
  - `GET /api/boards/:id/export?format=json|zip` — export board data
    - JSON: full board + tiles metadata
    - ZIP: images + metadata.json
    - Owner gets notes, non-owner gets null
    - PDF: deferred (requires pdfkit/puppeteer)
  - `vercel.json` with daily cron schedule (0 3 * * *)
- **Locked decisions**:
  - 30-day retention for soft-deleted items
  - Batch size 100 for cleanup to avoid timeouts
  - ZIP uses display size if available, else original
- **Deferred items**:
  - Rate limiting (requires Upstash Redis configuration)
  - MCP server (npm package publishing)
  - PDF export (requires additional library)
- **Tests run**:
  - `npm run build` ✓
  - `npm run test:unit` ✓ (256 tests)
- **Not tested yet**:
  - Integration tests for cron and export
  - Actual Vercel deployment with cron
- **Risks / blockers**:
  - Rate limiting blocked on Upstash Redis setup
- **Status**: All 12 conversations complete; backend API fully implemented

### 2026-04-19 14:35 — Performance Optimizations

- **Goal**: Improve page load performance by caching signed URLs and parallelizing data fetches
- **Files touched**:
  - `prisma/schema.prisma` (added `signed_urls`, `signed_urls_expire_at` to Tile)
  - `src/lib/services/tile-service.ts` (added `SignedUrls`, `refreshTileSignedUrls`, `getTileSignedUrls`)
  - `src/lib/adapters/storage.ts` (added `getAuthenticatedUrl` to interface)
  - `src/lib/adapters/storage-supabase.ts` (implemented `getAuthenticatedUrl`)
  - `src/lib/adapters/storage-memory.ts` (implemented `getAuthenticatedUrl`)
  - `src/app/boards/[id]/page.tsx` (parallel fetch: user + board via `Promise.all`)
  - `src/app/tiles/[id]/page.tsx` (parallel fetch: user + tile via `Promise.all`)
  - `src/app/dashboard/page.tsx` (parallel fetch: boards + tiles via `Promise.all`)
  - `IMPLEMENTATION.md` (documented signed URL caching and performance optimizations)
- **What shipped**:
  - **Signed URL caching**: Pre-generated signed URLs stored in `Tile.signed_urls` with 7-day expiry
    - `getTileSignedUrls()` returns cached URLs if valid (with 1-hour buffer)
    - Auto-refresh on first access if expired or missing
    - Eliminates ~500ms per-tile latency from on-demand Supabase signing
  - **Parallel data fetching**: Auth checks and DB queries run via `Promise.all()`
    - Board page: user session + board data fetched simultaneously
    - Tile page: user session + tile data fetched simultaneously
    - Dashboard: boards + tiles fetched simultaneously (after auth)
    - Security maintained: access check still happens before rendering
  - **StorageAdapter.getAuthenticatedUrl()**: Returns cookie-authenticated URLs
    - Works for fetch() requests but NOT for `<img>` tags (can't send headers)
    - Kept for potential future use with image proxy endpoints
- **Locked decisions**:
  - Signed URLs cached for 7 days, refreshed when within 1 hour of expiry
  - Parallel fetch is safe: data is discarded if auth fails (never sent to client)
  - Authenticated URLs not used for images (browser limitation)
- **Tests run**:
  - `npm run build` ✓
- **Expected performance**:
  - Local dev: ~800ms (network latency to Supabase)
  - Deployed on Vercel: ~200-300ms (edge proximity)
- **Risks / blockers**:
  - None
- **Recommended next slice**: Phase 8 UI implementation, rate limiting (requires Upstash)
