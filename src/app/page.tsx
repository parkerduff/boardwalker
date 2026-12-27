import { isPersonal } from '@/lib/personal'
import Link from 'next/link'
import { getOptionalSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function Home() {
  if (isPersonal) redirect('/dashboard')
  const user = await getOptionalSessionUser()
  
  if (user) {
    redirect('/dashboard')
  }

  return (
    <div className="min-h-screen bg-[--color-bg]">
      {/* Header */}
      <header className="border-b border-[--color-border] bg-[--color-bg-card]">
        <nav className="mx-auto max-w-6xl flex items-center justify-between px-6 py-4">
          <span className="text-lg font-semibold text-[--color-text-primary]">Boardwalker</span>
          <div className="flex items-center gap-6">
            <Link
              href="/login"
              className="text-sm font-medium text-[--color-text-secondary] hover:text-[--color-text-primary] transition-colors"
              data-testid="nav-login-link"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors"
              data-testid="nav-signup-btn"
            >
              Sign up
            </Link>
          </div>
        </nav>
      </header>

      {/* Hero */}
      <main className="mx-auto max-w-6xl px-6">
        <div className="py-24 text-center">
          <h1 className="text-4xl font-semibold tracking-tight text-[--color-text-primary] sm:text-5xl">
            Collect and organize
            <br />
            <span className="text-[--color-accent]">visual inspiration</span>
          </h1>
          <p className="mt-6 text-lg text-[--color-text-secondary] max-w-xl mx-auto leading-relaxed">
            A clean tool for saving images, organizing them into boards, and sharing collections. No feeds, no clutter.
          </p>
          <div className="mt-10 flex items-center justify-center gap-4">
            <Link
              href="/signup"
              className="rounded-md bg-teal-700 px-6 py-3 text-sm font-medium text-white hover:bg-teal-800 transition-colors"
              data-testid="hero-signup-btn"
            >
              Get started free
            </Link>
            <Link
              href="/help"
              className="text-sm font-medium text-[--color-text-secondary] hover:text-[--color-text-primary] transition-colors"
            >
              Learn more →
            </Link>
          </div>
        </div>

        {/* Features */}
        <div className="pb-24 grid grid-cols-1 gap-6 sm:grid-cols-3">
          <div className="rounded-lg border border-[--color-border] bg-[--color-bg-card] p-6">
            <div className="w-10 h-10 rounded-md bg-[--color-accent-light] flex items-center justify-center mb-4">
              <svg className="w-5 h-5 text-[--color-accent]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
            <h3 className="text-base font-medium text-[--color-text-primary]">Collect</h3>
            <p className="mt-2 text-sm text-[--color-text-secondary] leading-relaxed">
              Upload images or paste any URL. We extract images from pages automatically.
            </p>
          </div>
          <div className="rounded-lg border border-[--color-border] bg-[--color-bg-card] p-6">
            <div className="w-10 h-10 rounded-md bg-[--color-accent-light] flex items-center justify-center mb-4">
              <svg className="w-5 h-5 text-[--color-accent]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <h3 className="text-base font-medium text-[--color-text-primary]">Organize</h3>
            <p className="mt-2 text-sm text-[--color-text-secondary] leading-relaxed">
              Create boards for projects. Add titles, captions, and private notes.
            </p>
          </div>
          <div className="rounded-lg border border-[--color-border] bg-[--color-bg-card] p-6">
            <div className="w-10 h-10 rounded-md bg-[--color-accent-light] flex items-center justify-center mb-4">
              <svg className="w-5 h-5 text-[--color-accent]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
              </svg>
            </div>
            <h3 className="text-base font-medium text-[--color-text-primary]">Share</h3>
            <p className="mt-2 text-sm text-[--color-text-secondary] leading-relaxed">
              Make boards public or share with a private link. You control access.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[--color-border] bg-[--color-bg-card]">
        <div className="mx-auto max-w-6xl px-6 py-6 flex items-center justify-between text-sm text-[--color-text-muted]">
          <span>© 2026 Boardwalker</span>
          <Link href="/help" className="hover:text-[--color-text-secondary] transition-colors">Help</Link>
        </div>
      </footer>
    </div>
  )
}
