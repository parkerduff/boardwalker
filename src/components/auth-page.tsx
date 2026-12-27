import Link from 'next/link'

interface AuthPageProps {
  title: string
  description: string
  error?: string
  children: React.ReactNode
}

export function AuthPage({ title, description, error, children }: AuthPageProps) {
  return (
    <div className="auth-page min-h-dvh bg-(--color-bg) flex flex-col">
      {/* Header */}
      <header className="border-b border-(--color-border) bg-(--color-bg-card)">
        <div className="mx-auto max-w-6xl px-6 py-4">
          <Link href="/" className="text-lg font-semibold text-(--color-text-primary)">
            Boardwalker
          </Link>
        </div>
      </header>

      {/* Form */}
      <main id="main-content" className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold text-(--color-text-primary) text-center">
            {title}
          </h1>
          <p className="mt-2 text-sm text-(--color-text-muted) text-center">
            {description}
          </p>

          {error && (
            <div role="alert" className="mt-6 [overflow-wrap:anywhere] rounded-xl bg-(--color-error-light) border border-(--color-error)/20 p-3">
              <p className="text-sm text-(--color-error)">{error}</p>
            </div>
          )}

          {children}
        </div>
      </main>
    </div>
  )
}

export function Credentials({ signup = false }: { signup?: boolean }) {
  return (
    <>
      <div>
        <label htmlFor="email" className="block text-sm font-medium text-(--color-text-secondary) mb-1.5">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="block w-full rounded-md border border-(--color-border) bg-(--color-bg-card) px-3 py-2 text-sm text-(--color-text-primary) placeholder:text-(--color-text-faint) focus:border-(--color-accent) focus:ring-1 focus:ring-(--color-accent) transition-colors"
          placeholder="you@example.com"
          data-testid="auth-email-input"
        />
      </div>
      <div>
        <label htmlFor="password" className="block text-sm font-medium text-(--color-text-secondary) mb-1.5">
          {signup ? 'Password (at least 8 characters)' : 'Password'}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={signup ? 'new-password' : 'current-password'}
          minLength={signup ? 8 : undefined}
          required
          className="block w-full rounded-md border border-(--color-border) bg-(--color-bg-card) px-3 py-2 text-sm text-(--color-text-primary) placeholder:text-(--color-text-faint) focus:border-(--color-accent) focus:ring-1 focus:ring-(--color-accent) transition-colors"
          placeholder="••••••••"
          data-testid="auth-password-input"
        />
      </div>
    </>
  )
}
