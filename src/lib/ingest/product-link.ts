import { Parser } from 'htmlparser2'
import { productUrl } from '../product-url'

function entries(value: unknown): Record<string, unknown>[] {
  return [value]
    .flat()
    .filter(
      (item): item is Record<string, unknown> =>
        !!item && typeof item === 'object' && !Array.isArray(item)
    )
}

// Only explicit product metadata qualifies. A generic canonical or related
// link may point to the source page, an article, or another product.
export function detectProductLink(html: string, pageUrl: string) {
  const links = new Set<string>()
  let json: string | undefined
  let pinterest = false
  let product = false
  const sources: string[] = []

  function add(value: unknown) {
    if (typeof value !== 'string' || !value.trim()) return
    try {
      const link = productUrl(new URL(value, pageUrl).href)
      if (link) links.add(link)
    } catch {
      // Skip malformed metadata without interrupting the image import.
    }
  }

  function readProducts(data: unknown) {
    for (const root of entries(data)) {
      for (const item of [
        root,
        ...entries(root['@graph']),
        ...entries(root.mainEntity),
      ]) {
        if (
          ![item['@type']]
            .flat()
            .some(
              (type) =>
                type === 'Product' || type === 'https://schema.org/Product'
            )
        )
          continue
        add(item.url)
        for (const offer of entries(item.offers)) {
          add(offer.url)
          for (const nested of entries(offer.offers)) add(nested.url)
        }
      }
    }
  }

  new Parser({
    onopentag(name, attrs) {
      if (
        name === 'script' &&
        attrs.type?.toLowerCase() === 'application/ld+json'
      )
        json = ''
      if (name !== 'meta' || !attrs.content) return
      const key = (attrs.property || attrs.name)?.toLowerCase()
      if (key === 'og:type') {
        pinterest ||= attrs.content === 'pinterestapp:pin'
        product ||= attrs.content === 'product'
      }
      if (key === 'pinterestapp:source' || key === 'og:see_also')
        sources.push(attrs.content)
    },
    ontext(text) {
      if (json !== undefined) json += text
    },
    onclosetag(name) {
      if (name !== 'script' || json === undefined) return
      try {
        readProducts(JSON.parse(json))
      } catch {
        // Invalid JSON-LD is common on otherwise importable pages.
      }
      json = undefined
    },
  }).end(html)
  if (pinterest && links.size) sources.forEach(add)
  if (product && !links.size) add(pageUrl)
  return links.size === 1 ? [...links][0] : undefined
}
