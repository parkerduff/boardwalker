import { expect, it } from 'vitest'
import { productUrl } from '../product-url'
import { detectProductLink } from './product-link'

const page = 'https://www.pinterest.com/pin/42/'
const store = 'https://shop.example/loafers'
const pin = `<meta property="og:type" content="pinterestapp:pin">
  <meta content="${store}" property="pinterestapp:source">`

function json(data: unknown) {
  return `<script type="application/ld+json">${JSON.stringify(data)}</script>`
}

it('deduplicates matching retailer URLs and ignores unrelated sources', () => {
  const product = { '@type': 'Product', offers: { url: store } }
  expect(detectProductLink(pin + json(product), page)).toBe(store)
  expect(detectProductLink(pin, page)).toBeUndefined()
  expect(
    detectProductLink(json({ '@type': 'Article', url: store }), page)
  ).toBeUndefined()
})

it('avoids guessing when product destinations disagree', () => {
  const offers = [{ url: store }, { url: 'https://shop.example/shirt' }]
  expect(
    detectProductLink(json({ '@type': 'Product', offers }), page)
  ).toBeUndefined()
  expect(
    detectProductLink(pin + json({ '@type': 'Product', url: '/other' }), page)
  ).toBeUndefined()
})

it('resolves relative URLs and skips malformed metadata', () => {
  const html = '<script type="application/ld+json">invalid</script>'
  const graph = { '@graph': [{ '@type': ['Product'], url: '/loafers' }] }
  expect(detectProductLink(html + json(graph), 'https://shop.example/a')).toBe(
    store
  )
  expect(
    detectProductLink('<meta property="og:type" content="product">', store)
  ).toBe(store)
})

it('distinguishes clearing the link from invalid destinations', () => {
  expect(productUrl(null)).toBeNull()
  expect(productUrl(' ')).toBeNull()
  expect(productUrl(' ' + store)).toBe(store)
  for (const value of [
    'javascript:alert(1)',
    'https://user@shop.example',
    '/relative',
    42,
    store.repeat(100),
  ]) {
    expect(productUrl(value)).toBeUndefined()
  }
})

it('ignores related Pinterest links when there is one retailer offer', () => {
  const related =
    '<meta property="og:see_also" content="https://www.pinterest.com/pin/99/">'
  const product = json({ '@type': 'Product', offers: { url: store } })
  expect(detectProductLink(pin + related + product, page)).toBe(store)
})
