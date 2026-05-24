import { createClient, SupabaseClient } from '@supabase/supabase-js'
import type {
  AuthAdapter,
  AuthSession,
  AuthUser,
  SignInResult,
  SignUpResult,
} from './auth'

export class SupabaseAuthAdapter implements AuthAdapter {
  private client: SupabaseClient

  constructor(supabaseUrl: string, supabaseAnonKey: string) {
    this.client = createClient(supabaseUrl, supabaseAnonKey)
  }

  private mapUser(
    supabaseUser: { id: string; email?: string | null } | null
  ): AuthUser | null {
    if (!supabaseUser || !supabaseUser.email) return null
    return {
      id: supabaseUser.id,
      email: supabaseUser.email,
    }
  }

  private mapSession(
    session: {
      user: { id: string; email?: string | null }
      access_token: string
      refresh_token?: string
    } | null
  ): AuthSession | null {
    if (!session || !session.user.email) return null
    return {
      user: {
        id: session.user.id,
        email: session.user.email,
      },
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
    }
  }

  async signIn(email: string, password: string): Promise<SignInResult> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      return { session: null, error: error.message }
    }

    return { session: this.mapSession(data.session) }
  }

  async signUp(email: string, password: string): Promise<SignUpResult> {
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
    })

    if (error) {
      return { user: null, error: error.message }
    }

    return { user: this.mapUser(data.user) }
  }

  async signInWithOAuth(
    provider: 'google' | 'github'
  ): Promise<{ url: string } | { error: string }> {
    const { data, error } = await this.client.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback`,
      },
    })

    if (error || !data.url) {
      return { error: error?.message ?? 'Failed to initiate OAuth' }
    }

    return { url: data.url }
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut()
  }

  async getSession(): Promise<AuthSession | null> {
    const { data } = await this.client.auth.getSession()
    return this.mapSession(data.session)
  }

  async getUser(): Promise<AuthUser | null> {
    const { data } = await this.client.auth.getUser()
    return this.mapUser(data.user)
  }

  async resetPasswordForEmail(email: string): Promise<{ error?: string }> {
    const { error } = await this.client.auth.resetPasswordForEmail(email, {
      redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/reset-password`,
    })
    return error ? { error: error.message } : {}
  }

  async updatePassword(newPassword: string): Promise<{ error?: string }> {
    const { error } = await this.client.auth.updateUser({
      password: newPassword,
    })
    return error ? { error: error.message } : {}
  }
}
