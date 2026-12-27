'use client'

/**
 * Sidebar Component
 * 
 * Bottom navigation on phones and an icon rail on desktop.
 */

import { Suspense, useState, useRef, useEffect, useCallback } from 'react'
import { flushSync } from 'react-dom'
import { GlobalSearch } from './global-search'
import Link from '@/components/pending-link'
import { usePathname } from 'next/navigation'

const navItems = [
  { href: '/dashboard', label: 'Library', icon: BoardsIcon },
  { href: '/search', label: 'Search', icon: SearchIcon },
  { href: '/trash', label: 'Trash', icon: TrashIcon },
  { href: '/settings', label: 'Settings', icon: SettingsIcon },
]

export function Sidebar({ prefetchAccount = true }: { prefetchAccount?: boolean }) {
  const searchPage = usePathname() === '/search'
  const [searching, setSearching] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLAnchorElement>(null)
  const dismiss = useCallback(() => {
    setSearching(false)
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }, [])
  const close = useCallback(() => setSearching(false), [])
  const open = useCallback(() => {
    flushSync(() => setSearching(true))
    input.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!searching) return
    const viewport = window.visualViewport
    const bar = input.current?.closest('header')
    if (!viewport || !bar) return
    function update() {
      if (!bar || !viewport) return
      bar.style.setProperty('--search-top', viewport.offsetTop + 'px')
      bar.style.setProperty('--available', viewport.height + 'px')
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [searching])

  return (
    <>
      <Navigation trigger={trigger} searching={searching} prefetchAccount={prefetchAccount} />
      <header data-search-page={searchPage || undefined} className={`mobile-search-bar md:ml-14 md:sticky md:top-0 md:z-20 md:bg-bg/85 md:backdrop-blur-xl md:border-b border-gray-200 ${searching || searchPage ? '' : 'max-md:hidden'}`}>
        <div className="max-w-6xl mx-auto px-2 md:px-6 h-14 flex items-center justify-center">
          <Suspense fallback={<div className="w-full max-w-xl h-10 bg-gray-100 rounded-full loading-frame" />}>
            <GlobalSearch onActivate={() => setSearching(true)} onDismiss={dismiss} inputRef={input} onOpen={open} onClose={close} />
          </Suspense>
        </div>
      </header>
    </>
  )
}

interface NavigationProps {
  prefetchAccount: boolean
  trigger: React.RefObject<HTMLAnchorElement | null>
  searching: boolean
}

function Navigation({ trigger, searching, prefetchAccount }: NavigationProps) {
  const pathname = usePathname()
  const prefetch = prefetchAccount ? null : false

  return (
    <aside data-dock data-searching={searching || undefined} className={`${searching ? 'max-md:hidden' : ''} fixed bottom-[calc(.75rem+env(safe-area-inset-bottom))] inset-x-4 max-md:rounded-full mobile-toolbar z-40 flex md:left-0 md:inset-y-0 md:right-auto md:w-14 md:flex-col md:items-center md:border-t-0 md:border-r border-stone-200 bg-bg`}>
      <Link href="/dashboard" prefetch={prefetch} aria-label="Boardwalker" className="my-4 hidden md:grid size-6 place-items-center rounded-md bg-teal-700 text-sm font-bold text-white">
        B
      </Link>
      <nav aria-label="Main" className="flex flex-1 justify-around md:flex-col max-md:px-1 gap-1 md:gap-2 py-1 md:py-4">
        {navItems.map(({ href, label, icon: Icon }) => {
          if (href === '/search') {
            return (
              <Link key={href} ref={trigger} href={href} aria-current={pathname === '/search' ? 'page' : undefined}
                className="rounded-full aria-current:bg-black/10 md:hidden flex-1 grid place-items-center content-center gap-0.5 h-12">
                <Icon className="size-6" />
                <span className="text-[11px] font-medium">Search</span>
              </Link>
            )
          }
          const active = pathname === href || (href === '/dashboard' && pathname.startsWith('/boards/'))
          return (
            <Link
              key={href}
              href={href}
              prefetch={prefetch}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              className={`group relative grid w-20 max-md:flex-1 h-12 max-md:rounded-full max-md:content-center max-md:gap-0.5 md:size-10 place-items-center rounded-lg hover:bg-stone-200/70
                ${href === '/trash' ? 'md:mt-auto' : ''}
                ${href !== '/dashboard' ? 'max-md:hidden' : ''}
                ${active ? 'max-md:bg-black/10 max-md:text-black md:bg-teal-50 md:text-teal-800' : 'text-stone-600'}`}
            >
              <Icon className="size-6 md:size-5" />
              <span className="text-[11px] font-medium md:hidden">{label}</span>
              <span aria-hidden="true" className="hidden md:block pointer-events-none absolute left-full ml-3 rounded bg-stone-900 px-2 py-1 text-xs text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                {label}
              </span>
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <circle cx="10.5" cy="10.5" r="7" />
      <path d="M16 16l5 5" strokeLinecap="round" />
    </svg>
  )
}

function BoardsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
    </svg>
  )
}

function TrashIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
    </svg>
  )
}

function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  )
}
