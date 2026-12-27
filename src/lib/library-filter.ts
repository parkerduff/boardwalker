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

export function libraryUrl(filter: ImageFilter, page = 1) {
  const params = new URLSearchParams()
  if (filter !== 'all') params.set('filter', filter)
  if (page > 1) params.set('page', String(page))
  return params.size ? `/dashboard?${params}` : '/dashboard'
}
