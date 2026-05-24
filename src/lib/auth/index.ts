export {
  requireSessionUser,
  getOptionalSessionUser,
  getCurrentSession,
  requireAuth,
  getOptionalAuth,
  requireBoardAccess,
  requireTileAccess,
  AuthenticationError,
  NotFoundError,
  InsufficientScopeError,
  type ApiKeyAuthContext,
  type RequireAuthOptions,
  type AuthResult,
} from './helpers'
export { materializeUser, getUserById, getUserByEmail, InviteOnlyError, type User } from './materialize-user'
export { isEmailAllowed, addAllowedEmail, removeAllowedEmail, listAllowedEmails, canonicalizeEmail } from './invite-gate'
