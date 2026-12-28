export interface TrashItem {
  type: 'tile' | 'board'
  id: string
  key: string
  name: string
  date: string
}

export type RestoreStatus = 'Restoring…' | 'Restored'
export type TrashRow = TrashItem & { status?: RestoreStatus }

// Keep receipts in their original slots, but take live data and backfills from the server.
export function mergeTrashRows(previous: TrashRow[], items: TrashItem[]): TrashRow[] {
  const fresh = new Map(items.map(item => [item.key, item]))
  const rows: TrashRow[] = []
  for (const row of previous) {
    const current = fresh.get(row.key)
    fresh.delete(row.key)
    if (row.status && !current && items.some(item => item.type === row.type && item.id === row.id)) {
      continue // A new deletion of the same item replaces its receipt.
    }
    if (row.status) rows.push(row)
    else if (current) rows.push(current)
  }
  return [...rows, ...fresh.values()]
}

// Either type can backfill after a restore. Never insert one above an existing target.
export function groupTrashRows(rows: TrashRow[], initialKeys: Set<string>) {
  const initial = rows.filter(row => initialKeys.has(row.key))
  return [
    { title: 'Deleted Tiles', rows: initial.filter(row => row.type === 'tile') },
    { title: 'Deleted Boards', rows: initial.filter(row => row.type === 'board') },
    { title: 'More Deleted Items', rows: rows.filter(row => !initialKeys.has(row.key)), mixed: true },
  ]
}
