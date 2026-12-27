import { SubmitButton } from '@/components/submit-button'
import { AuthPage, Credentials } from '@/components/auth-page'
import { signup } from '@/lib/auth/actions'
import Link from '@/components/pending-link'

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>
}) {
  const params = await searchParams
  const error = params.error
  const success = params.success === 'true'

  if (success) {
    return (
      <AuthPage title="Check your email" description="Follow the confirmation link in your email to activate your account.">
        <Link href="/login" className="action action-secondary mt-6 w-full">Back to login</Link>
      </AuthPage>
    )
  }

  return (
    <AuthPage title="Create your account" description="Join Boardwalker to organize your visual bookmarks" error={error}>
      <form className="mt-2 space-y-4" action={signup}>
        <Credentials signup />
        <SubmitButton className="action action-primary w-full">Create account</SubmitButton>
      </form>
      <p className="mt-8 text-center text-sm text-(--color-text-muted)">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-(--color-accent) hover:underline">Sign in</Link>
      </p>
    </AuthPage>
  )
}
