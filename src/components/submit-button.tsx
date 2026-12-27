'use client'

import type { ComponentProps } from 'react'
import { useFormStatus } from 'react-dom'

export function SubmitButton({ children, ...props }: ComponentProps<'button'>) {
  const { pending } = useFormStatus()
  return (
    <button {...props} type="submit" disabled={pending || props.disabled} aria-busy={pending}>
      {children}
      {pending && <span role="status" className="sr-only">Submitting</span>}
    </button>
  )
}
