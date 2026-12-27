'use client'

import Link, { useLinkStatus } from 'next/link'
import type { ComponentProps } from 'react'

function LinkStatus() {
  const { pending } = useLinkStatus()
  return pending ? <span role="status" className="sr-only navigation-pending">Loading page</span> : null
}

export default function PendingLink({ children, ...props }: ComponentProps<typeof Link>) {
  return <Link {...props}>{children}<LinkStatus /></Link>
}
