---
description: Use when creating or updating React components with buttons, forms, inputs, or modals.
---

# Add Test IDs to Interactive Elements

When building or modifying interactive frontend components, add `data-testid` attributes to enable stable E2E testing.

## When to Apply

- Creating new interactive components (buttons, forms, modals, dropdowns)
- Modifying existing UI that will be tested with Playwright
- Building any user-facing flow (login, upload, create board, etc.)

## Naming Convention

Use kebab-case with a clear hierarchy:

```
data-testid="[page/component]-[element]-[action/type]"
```

### Examples

```tsx
// Buttons
<button data-testid="board-create-btn">Create Board</button>
<button data-testid="tile-delete-btn">Delete</button>
<button data-testid="auth-login-btn">Log In</button>
<button data-testid="auth-logout-btn">Log Out</button>

// Forms and inputs
<form data-testid="board-create-form">
<input data-testid="board-name-input" />
<input data-testid="auth-email-input" />
<input data-testid="auth-password-input" />

// Links/navigation
<a data-testid="nav-dashboard-link">Dashboard</a>
<a data-testid="nav-settings-link">Settings</a>

// Containers/sections
<div data-testid="board-tile-grid">
<div data-testid="tile-card-{id}">  // Dynamic IDs OK
<div data-testid="modal-confirm-delete">

// States
<div data-testid="loading-spinner">
<div data-testid="empty-state-no-boards">
<div data-testid="error-message">
```

## Rules

1. **Interactive elements get test IDs**: buttons, links, inputs, forms, modals
2. **Container elements that are test targets**: grids, cards, lists
3. **State indicators**: loading, empty, error states
4. **Skip decorative elements**: icons, dividers, purely visual components
5. **Use dynamic IDs for lists**: `data-testid="tile-card-{tile.id}"`

## Playwright Usage

```typescript
// In E2E tests
await page.getByTestId('auth-login-btn').click()
await page.getByTestId('board-name-input').fill('My Board')
await expect(page.getByTestId('board-tile-grid')).toBeVisible()
```

## Checklist When Adding Components

- [ ] Form has `data-testid="[context]-form"`
- [ ] Submit button has `data-testid="[context]-submit-btn"`
- [ ] Inputs have `data-testid="[context]-[field]-input"`
- [ ] Cancel/close buttons have `data-testid="[context]-cancel-btn"`
- [ ] Error states have `data-testid="[context]-error"`
- [ ] Loading states have `data-testid="[context]-loading"`
