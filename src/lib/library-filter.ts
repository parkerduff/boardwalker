export const imageFilters = {
  all: 'All images',
  unfiled: 'No board',
  notes: 'With notes',
  source: 'With source',
  untitled: 'Untitled',
}

export type ImageFilter = keyof typeof imageFilters

export function imageFilter(value: unknown): ImageFilter {
  return typeof value === 'string' && Object.hasOwn(imageFilters, value) ? value as ImageFilter : 'all'
}

export const imageSorts = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  edited: 'Recently edited',
  title: 'Title A–Z',
}

export type ImageSort = keyof typeof imageSorts

export function imageSort(value: unknown): ImageSort {
  return typeof value === 'string' && Object.hasOwn(imageSorts, value) ? value as ImageSort : 'newest'
}

export function imagePage(value: unknown) {
  const page = Number(value)
  return Number.isInteger(page) && page > 0 && page <= 1_000_000 ? page : 1
}

export function libraryUrl(filter: ImageFilter, sort: ImageSort, page = 1) {
  const params = new URLSearchParams()
  if (filter !== 'all') params.set('filter', filter)
  if (sort !== 'newest') params.set('sort', sort)
  if (page > 1) params.set('page', String(page))
  return params.size ? `/dashboard?${params}` : '/dashboard'
}
