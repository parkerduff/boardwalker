export interface AuthUser {
  id: string
  email: string
}

export interface AuthSession {
  user: AuthUser
  accessToken: string
  refreshToken?: string
}

export interface SignInResult {
  session: AuthSession | null
  error?: string
}

export interface SignUpResult {
  user: AuthUser | null
  error?: string
}

export interface AuthAdapter {
  signIn(email: string, password: string): Promise<SignInResult>

  signUp(email: string, password: string): Promise<SignUpResult>

  signInWithOAuth(provider: 'google' | 'github'): Promise<{ url: string } | { error: string }>

  signOut(): Promise<void>

  getSession(): Promise<AuthSession | null>

  getUser(): Promise<AuthUser | null>

  resetPasswordForEmail(email: string): Promise<{ error?: string }>

  updatePassword(newPassword: string): Promise<{ error?: string }>
}
