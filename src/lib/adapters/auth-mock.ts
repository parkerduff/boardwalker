import type {
  AuthAdapter,
  AuthSession,
  AuthUser,
  SignInResult,
  SignUpResult,
} from './auth'

export class MockAuthAdapter implements AuthAdapter {
  private currentUser: AuthUser | null = null
  private currentSession: AuthSession | null = null

  constructor(defaultUser?: AuthUser) {
    if (defaultUser) {
      this.currentUser = defaultUser
      this.currentSession = {
        user: defaultUser,
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      }
    }
  }

  async signIn(email: string): Promise<SignInResult> {
    const user: AuthUser = {
      id: 'mock-user-id',
      email,
    }
    this.currentUser = user
    this.currentSession = {
      user,
      accessToken: 'mock-access-token',
      refreshToken: 'mock-refresh-token',
    }
    return { session: this.currentSession }
  }

  async signUp(email: string): Promise<SignUpResult> {
    const user: AuthUser = {
      id: 'mock-user-id',
      email,
    }
    this.currentUser = user
    return { user }
  }

  async signInWithOAuth(): Promise<{ url: string }> {
    return { url: 'https://mock-oauth-url.example.com' }
  }

  async signOut(): Promise<void> {
    this.currentUser = null
    this.currentSession = null
  }

  async getSession(): Promise<AuthSession | null> {
    return this.currentSession
  }

  async getUser(): Promise<AuthUser | null> {
    return this.currentUser
  }

  async resetPasswordForEmail(): Promise<{ error?: string }> {
    return {}
  }

  async updatePassword(): Promise<{ error?: string }> {
    return {}
  }

  setUser(user: AuthUser | null): void {
    this.currentUser = user
    if (user) {
      this.currentSession = {
        user,
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      }
    } else {
      this.currentSession = null
    }
  }
}
