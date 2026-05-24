## 2026-04-14 — Consolidated planning and security doc updates

**What I did:**
- Updated `IMPLEMENTATION.md` and `PRODUCT_API_DB_DESIGN.md` to converge on the final architecture, testing approach, and security model: service-layer authority, capability-based validation, the consolidated product/API/database reference, corrected sharing and visibility contracts, hardened token handling and operational endpoint rules, and a minimal public health endpoint.

**What I learned:**
- The highest-risk source of drift was the repeated condensed summaries of endpoints, auth rules, and schema details across documents; the important invariants need to be stated explicitly and kept synchronized.
- `link_shared` works best as unlisted capability access: standalone tile reads and discovery stay `public`-only, while the server stores only `share_token_prefix` and `share_token_hash`, never the raw token.
- Operational and public exceptions under `/api/*` need explicit documentation boundaries, because otherwise they expand into overly broad auth or response contracts.

**What went wrong and how I fixed it:**
- Several larger markdown patches targeted stale context and partially misapplied, including literal patch artifacts and one corrupted API endpoint block in `IMPLEMENTATION.md`; I recovered by re-reading exact live ranges and switching to smaller, surgical replacements.
- A few follow-up edits fixed leftover stale lines after the main changes landed, so I verified the final state with targeted reads/greps instead of continuing broad cleanup.

## 2026-04-15 — Spec review fixes (round 2)

**What I did:**
- Re-evaluated three review findings; revised one recommendation and applied two fixes.
- **Cleanup endpoint**: Reverted `PRODUCT_API_DB_DESIGN.md` back to `GET`. On closer analysis, GET is acceptable: Vercel Cron only supports GET, the operation is idempotent, and all practical risks are mitigated by existing hardening (CRON_SECRET, Cache-Control: no-store, X-Robots-Tag: noindex).
- **Board-scoped search**: Updated `IMPLEMENTATION.md` search visibility rule (§5.1) and endpoint spec (§6.2) to include share-token holders for `link_shared` boards. Consistent with `requireBoardAccess` granting access to share-token holders — board-scoped search is not a discovery surface.
- **resetTestData**: Clarified in `IMPLEMENTATION.md` (§1.10) that `resetTestData()` must clear test data before re-seeding, since upsert-only seed won't remove records created by prior tests.

**What I learned:**
- Platform constraints (Vercel Cron = GET-only) can make a technically impure HTTP method the pragmatically correct choice when combined with sufficient hardening and idempotency.
- Always re-read the live file before patching; stale offsets from prior sessions cause cascading misapplied edits.

## 2026-04-27 00:18 — Fixed board and tile metadata auth mismatch

**What I did:**
- Updated `src/app/boards/[id]/page.tsx` so both `generateMetadata()` and the page body use `requireBoardAccess`, fixing the browser tab title for authorized private boards.
- Updated `src/app/tiles/[id]/page.tsx` so both `generateMetadata()` and the page body use `requireTileAccess`, fixing the browser tab title for authorized private tiles.
- Kept Open Graph/Twitter metadata restricted to public contexts while still returning the real page title for authorized private views.

**What I learned:**
- The bug came from metadata and page rendering having separate access logic; the title fallback was correct only for anonymous public access, not authenticated viewers.
- `requireTileAccess()` is sufficient for access gating, but its `accessibleBoards` return value is broader than the tile page UI should show for public tiles, so the page must keep its board-list filtering logic.

**What went wrong and how I fixed it:**
- My first tile-page refactor reused `accessibleBoards` directly for the visible board chips, which would have exposed private board names for public tiles; I reverted that part and kept the helper only for access gating.
- One patch landed with stale surrounding context, so I re-read the live files and corrected the flow with smaller follow-up edits.
