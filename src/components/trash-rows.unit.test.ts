import { describe, expect, it } from 'vitest'
import { groupTrashRows, mergeTrashRows, type TrashItem } from './trash-rows'

const tile: TrashItem = { type: 'tile', id: 'a', key: 'tile:a:1', name: 'A', date: '1/1' }
const next = { ...tile, id: 'b', key: 'tile:b:2', name: 'B' }
const board: TrashItem = { ...tile, type: 'board', key: 'board:a:1' }

describe('trash restore rows', () => {
  it('keeps concurrent receipts in place through stale and fresh responses', () => {
    const pending = { ...tile, status: 'Restoring…' as const }
    const restored = { ...board, status: 'Restored' as const }
    const rows = [pending, next, restored]
    expect(mergeTrashRows(rows, [tile, next, board])).toEqual(rows)
    const renamed = { ...next, name: 'New name' }
    const backfill = { ...tile, key: 'tile:c:3', id: 'c' }
    expect(mergeTrashRows(rows, [renamed, backfill])).toEqual([pending, renamed, restored, backfill])
  })

  it('replaces a receipt on re-deletion without affecting another type with the same ID', () => {
    const again = { ...tile, key: 'tile:a:4' }
    const restored = { ...board, status: 'Restored' as const }
    expect(mergeTrashRows([{ ...tile, status: 'Restored' }, restored], [again])).toEqual([restored, again])
  })

  it('appends alternating backfills without moving actions in any section', () => {
    const keys = new Set([tile.key, board.key])
    const more = { ...board, id: 'b', key: 'board:b:2' }
    const rows = mergeTrashRows([{ ...tile, status: 'Restored' }, board], [next, board])
    const refreshed = mergeTrashRows(
      rows.map(row => row.key === board.key ? { ...row, status: 'Restored' as const } : row),
      [next, more]
    )
    const groups = groupTrashRows(refreshed, keys)
    expect(groups.map(group => group.rows.map(row => row.key))).toEqual([
      [tile.key], [board.key], [next.key, more.key],
    ])
    expect(mergeTrashRows(refreshed, [more, next])).toEqual(refreshed)
  })

  it('uses server rows after rollback and drops unrelated stale entries', () => {
    expect(mergeTrashRows([tile, next], [tile])).toEqual([tile])
  })
})
