# Authentication Architecture

This document explains the authentication system used in this Next.js application. It combines Supabase session auth (for browser users) with custom API key auth (for programmatic access).

## Overview

| Auth Type | Use Case | Permissions |
|-----------|----------|-------------|
| **Session** | Browser/UI users | Full user permissions |
| **API Key** | Programmatic access | Explicit scopes only |
| **Anonymous** | Public resources | Read-only on public content |

## Session Authentication (Browser)

### How It Works

1. User logs in via Supabase Auth (OAuth, magic link, etc.)
2. Supabase issues JWT (access token) + refresh token
3. Tokens stored in **HttpOnly cookies** (not accessible to JavaScript)
4. Middleware validates and refreshes tokens on most routes (see Middleware Routing below)

### Token Lifetimes

| Token | Lifetime | Refresh |
|-------|----------|---------|
| JWT (access token) | 1 hour | Auto-refreshed by middleware (on non-self-auth routes) |
| Refresh token | 1 week | Used to get new JWTs |

### Security Properties

- **HttpOnly cookies**: XSS attacks cannot steal sessions
- **SameSite cookies**: CSRF protection
- **Server-side validation**: `getUser()` validates JWT with Supabase (not just reading cookies)

### Code Flow

```
Request → Middleware (updateSession)
              ↓
         Self-auth route? → Skip Supabase, pass through (page handles auth)
              ↓
         Otherwise: getUser() validates JWT
              ↓
         Expired? → Use refresh token → Update cookies
              ↓
         Server Action / SSR page → requireSessionUser() / getOptionalSessionUser()
```

### Middleware Routing

To avoid duplicate Supabase auth calls, the middleware skips Supabase validation
on routes that handle their own access control at the page layer:

| Route Pattern | Middleware | Page Auth |
|---------------|------------|-----------|
| `/boards/:id` | Skip | `requireBoardAccess` (owner / public / viewer / share token) |
| `/tiles/:id` | Skip | `requireTileAccess` (owner / visibility / board access) |
| `/b/:token` | Skip | Validates share token directly |
| `/api/*` | Skip redirect | Routes auth themselves |
| `/login`, `/signup`, `/auth/*` | Redirect if authenticated | N/A |
| `/dashboard`, `/settings`, etc. | Redirect if not authenticated | `requireSessionUser` |
| Everything else | Refresh tokens | As needed |

**Why this is safe**: Self-auth routes still validate auth at the page layer.
Middleware skipping eliminates a duplicate `getUser()` network call (~300ms),
but every protected resource is still gated by `requireBoardAccess` or
`requireTileAccess` before any data is returned.

**Token refresh**: For self-auth routes, tokens don't refresh on those
specific page loads. Tokens still refresh on any other route the user visits
(dashboard, settings, etc.), and the 1-hour JWT lifetime gives ample buffer.

Route Handlers support both auth methods:
- API key header present → API key auth with scope enforcement
- No API key header → falls back to session auth (for browser clients)
- `sessionOnly` routes → session auth only, rejects API keys (for security-sensitive operations)

## API Key Authentication (Programmatic)

### How It Works

1. User generates API key via UI (session-only operation)
2. Key format: `bwk_<prefix><random>` (e.g., `bwk_abc123def456...`)
3. Only the first 12 chars (prefix) + peppered hash are stored
4. Client sends key in `Authorization: Bearer bwk_...` header

### Scopes

API keys have explicit scopes that limit their permissions:

| Scope | Allows |
|-------|--------|
| `boards:read` | List/view boards |
| `boards:write` | Create/update boards |
| `boards:delete` | Soft-delete boards |
| `tiles:read` | List/view tiles |
| `tiles:write` | Create/update tiles |
| `tiles:delete` | Soft-delete tiles |

### Security Properties

- **Peppered hashes**: Keys are hashed with a server-side pepper before storage
- **Timing-safe comparison**: Prevents timing attacks
- **Prefix-based lookup**: Limits DB candidates before hash comparison
- **Scoped access**: Keys can only perform explicitly granted operations

### Session-Only Operations

Some operations are too sensitive for API keys:

- API key management (create/revoke keys)
- Permanent deletion (emptying trash)

These use `{ sessionOnly: true }` to block API key access.

## Unified Auth Helpers

### `requireAuth(request, options?)`

Use for protected Route Handlers. Tries API key auth first, falls back to session auth.

```typescript
// Require specific scope (API key auth enforces scope, session auth has full access)
const { user } = await requireAuth(request, { scope: 'boards:write' })

// Session only (block API keys, require session/cookies)
const { user } = await requireAuth(request, { sessionOnly: true })
```

**Throws:**
- `AuthenticationError` (401) if not authenticated
- `InsufficientScopeError` (403) if API key lacks required scope
- `AuthenticationError` (403) if sessionOnly and API key is used

### `getOptionalAuth(request, options?)`

Use for public Route Handlers. Tries session first if no API key, allows anonymous access.

```typescript
const auth = await getOptionalAuth(request, { scope: 'boards:read' })
const userId = auth?.user?.id  // undefined if anonymous
```

**Behavior:**
- No `Authorization` header → falls back to session auth (browser); `null` if not logged in
- Valid bearer key → returns authenticated result with API key context
- Invalid/malformed bearer key → throws 401 (never downgraded to anonymous)
- Valid key but insufficient scope → throws 403

### `handleAuthError(error)`

Utility for route handlers to convert auth errors to responses:

```typescript
try {
  const { user } = await requireAuth(request, { scope: 'tiles:write' })
} catch (error) {
  return handleAuthError(error)  // Returns 401 or 403 response
}
```

## Resource Access Helpers

### `requireBoardAccess(boardId, options?)`

Checks if a board is accessible. Used after auth to verify resource-level permissions.

```typescript
const board = await requireBoardAccess(boardId, {
  userId: user?.id,      // Optional: for owner/viewer check
  shareToken: token,     // Optional: for link_shared boards
})
```

**Access granted if:**
- User is the owner
- Board is public
- User is an invited viewer (private boards)
- Valid share token provided (link_shared boards)

### `requireTileAccess(tileId, userId?)`

Similar to board access, checks tile accessibility via ownership, tile visibility, or board membership.

## Performance Considerations

1. **No session check on API routes**: Non-`sessionOnly` routes never call Supabase session APIs
2. **`last_used_at` is fire-and-forget**: Doesn't block auth response
3. **Batched viewer lookups**: `requireTileAccess` uses single `findMany` instead of N queries

## File Structure

```
src/lib/auth/
├── helpers.ts          # Core auth functions
├── index.ts            # Public exports
├── materialize-user.ts # User creation/lookup
└── invite-gate.ts      # Invite-only access control

src/lib/supabase/
├── client.ts           # Browser client (auto-refresh)
├── server.ts           # Server client (route handlers)
└── middleware.ts       # Session refresh middleware
```

## Environment Variables

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# API Key Security
API_KEY_PEPPER=          # Secret pepper for hashing API keys
SHARE_TOKEN_PEPPER=      # Secret pepper for hashing share tokens

# Test Auth (local/test only)
APP_ENV=local            # Must be 'local' or 'test'
ENABLE_TEST_AUTH_BYPASS=true
TEST_USER_ID=            # UUID of test user
```

## Quick Reference

```typescript
// Protected route with scope (API key enforces scope, session has full access)
const { user } = await requireAuth(request, { scope: 'boards:write' })

// Session-only route (cookies, rejects API keys)
const { user } = await requireAuth(request, { sessionOnly: true })

// Public route (optional API key, never cookies)
const auth = await getOptionalAuth(request, { scope: 'boards:read' })
const userId = auth?.user?.id

// Resource access check
await requireBoardAccess(boardId, { userId: user?.id })
```
