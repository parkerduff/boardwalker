import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { BoardListItemDto } from '@/lib/dto/types'

export function useWritableBoards() {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const [boards, setBoards] = useState<BoardListItemDto[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      setFailed(false)
      setLoading(true)
      const params = new URLSearchParams({
        filter: 'writable',
        pageSize: '30',
        q: query.trim(),
      })
      if (cursor) params.set('cursor', cursor)
      try {
        const response = await fetch('/api/boards?' + params, {
          signal: controller.signal,
        })
        if (response.status === 401) {
          router.push(
            '/login?redirect=' +
              encodeURIComponent(location.pathname + location.search)
          )
          return
        }
        if (!response.ok) throw new Error()
        const page = await response.json()
        if (controller.signal.aborted) return
        setBoards((previous) =>
          cursor ? [...previous, ...page.data] : page.data
        )
        setNext(page.next_cursor)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    const timer = setTimeout(load, query && !cursor ? 250 : 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, cursor, attempt, router])

  function search(value: string) {
    if (query === value) return
    setQuery(value)
    setCursor(undefined)
    setBoards([])
    setNext(null)
    setFailed(false)
    setLoading(true)
  }

  function more() {
    if (failed) setAttempt(attempt + 1)
    else if (next) setCursor(next)
  }

  return { boards, query, search, loading, failed, next, more }
}
