'use client'

/**
 * Sidebar Component
 * 
 * Collapsible left navigation. Collapsed by default, showing only icons.
 * On small screens, expands as an overlay with backdrop.
 */

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export function Sidebar() {
  const [isExpanded, setIsExpanded] = useState(false)
  const pathname = usePathname()

  const navItems = [
    { href: '/dashboard', label: 'Boards', icon: BoardsIcon },
    { 
      href: '/settings', 
      label: 'Settings', 
      icon: SettingsIcon,
      subItems: [
        { href: '/trash', label: 'Trash', icon: TrashIcon },
      ]
    },
  ]

  return (
    <>
      {/* Backdrop for mobile when expanded */}
      <div 
        className={`fixed inset-0 bg-black/20 z-30 md:hidden transition-opacity duration-300 ease-out ${
          isExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => setIsExpanded(false)}
      />
      
      <aside
        className={`fixed left-0 top-0 h-full bg-white border-r border-gray-200 z-40 transition-[width] duration-300 ease-out overflow-hidden ${
          isExpanded ? 'w-48' : 'w-14'
        }`}
        onMouseEnter={() => setIsExpanded(true)}
        onMouseLeave={() => setIsExpanded(false)}
      >
        {/* Logo */}
        <div className="h-14 flex items-center mx-1 px-[13px] border-b border-gray-100">
          <Link href="/dashboard" className="flex items-center gap-3 overflow-hidden">
            <div className="w-5 h-5 rounded bg-teal-600 flex items-center justify-center shrink-0">
              <span className="text-white text-[10px] font-bold">B</span>
            </div>
            <span 
              className={`text-sm font-semibold text-gray-900 whitespace-nowrap transition-opacity duration-300 ease-out ${
                isExpanded ? 'opacity-100 delay-100' : 'opacity-0 w-0'
              }`}
            >
              Boardwalker
            </span>
          </Link>
        </div>

        {/* Nav Items */}
        <nav className="py-2">
          {navItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + '/')
            const hasSubItems = 'subItems' in item && item.subItems
            
            return (
              <div key={item.href}>
                <Link
                  href={item.href}
                  className={`flex items-center h-10 mx-1 px-[13px] gap-3 rounded-md transition-colors overflow-hidden ${
                    isActive
                      ? 'bg-gray-100 text-gray-900'
                      : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <item.icon className="w-5 h-5 shrink-0" />
                  <span 
                    className={`text-sm whitespace-nowrap transition-opacity duration-300 ease-out ${
                      isExpanded ? 'opacity-100 delay-100' : 'opacity-0 w-0'
                    }`}
                  >
                    {item.label}
                  </span>
                </Link>
                
                {/* Sub-items - only visible when expanded */}
                {hasSubItems && isExpanded && item.subItems?.map((sub) => {
                  const isSubActive = pathname === sub.href
                  return (
                    <Link
                      key={sub.href}
                      href={sub.href}
                      className={`flex items-center py-2 pl-9 pr-2 gap-3 rounded-md transition-colors ${
                        isSubActive
                          ? 'bg-gray-100 text-gray-900'
                          : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
                      }`}
                    >
                      <sub.icon className="w-4 h-4 shrink-0" />
                      <span className="text-sm whitespace-nowrap">
                        {sub.label}
                      </span>
                    </Link>
                  )
                })}
              </div>
            )
          })}
        </nav>
      </aside>
    </>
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
