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

- **Status**: Planning/docs finalized; implementation has not started
- **Recommended execution model**: small vertical slices with validation before moving on
- **Recommended conversation breakdown**: 12 conversations
- **Current recommended next slice**: Conversation 1 — app bootstrap, schema, adapters, and test harness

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
| 1 | App bootstrap, Prisma schema, adapters, seed data, test harness | None | Not started | Foundation slice |
| 2 | Auth, invite-only gate, session flows, user materialization | 1 | Not started | Lock auth behavior early |
| 3 | Access helpers, auth boundaries, permission helpers, dev bypass safety | 1-2 | Not started | Core authorization model |
| 4 | URL ingest security, SSRF protection, upload validation, storage pipeline | 1, 3 | Not started | Security-heavy slice |
| 5 | Tile creation and preview flows | 1, 3-4 | Not started | First full tile vertical slice |
| 6 | Tile reads, edit, duplicate, soft-delete, restore | 5 | Not started | Tile lifecycle |
| 7 | Board CRUD, board listing, pagination, board detail | 1, 3, 6 | Not started | Stabilize board model |
| 8 | Board organization, move/copy/remove, trash and recovery | 6-7 | Not started | Mutation semantics |
| 9 | Sharing, share links, viewer grants, oEmbed/Open Graph | 3, 7-8 | Not started | Permission-heavy slice |
| 10 | Search, browsing, bookmarks | 6-9 | Not started | Discovery must honor visibility rules |
| 11 | API surface, DTO enforcement, API keys, contract coverage | 5-10 | Not started | External contract layer |
| 12 | Rate limits, cleanup cron, export, MCP, browser verification, deployment | 5-11 | Not started | Endgame and ops |

## Current Handoff

- **Start here**: Conversation 1
- **Primary goal**: get the app bootstrapped with schema, adapters, deterministic seed data, and canonical validation scripts
- **Validation gate**:
  - `npm run build`
  - `npx tsc --noEmit`
  - `npx prisma validate`
  - `npx prisma migrate status`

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
