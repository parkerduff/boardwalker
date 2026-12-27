'use client'

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { ToastContainer, useToast } from '../toast'

interface SheetProps {
  label: string
  children: ReactNode
  onDismiss?: () => void
  returnFocus?: RefObject<HTMLElement | null>
  dismissOnBackdrop?: boolean
}

export function Sheet({ label, children, onDismiss, returnFocus, dismissOnBackdrop = true }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const { toasts, dismiss } = useToast()

  useLayoutEffect(() => {
    const dialog = ref.current!
    const overflow = document.body.style.overflow
    const trigger = returnFocus?.current
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    return () => {
      dialog.close()
      document.body.style.overflow = overflow
      trigger?.focus({ preventScroll: true })
    }
  }, [returnFocus])

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className="sheet-overlay fixed inset-0 m-0 size-full max-h-none max-w-none bg-black/40 p-4 backdrop:bg-transparent open:flex items-center justify-center"
      onCancel={event => {
        event.preventDefault()
        onDismiss?.()
      }}
      onClick={event => {
        if (dismissOnBackdrop && event.target === event.currentTarget) onDismiss?.()
      }}
    >
      {children}
      <ToastContainer toasts={toasts} dismiss={dismiss} />
    </dialog>
  )
}
