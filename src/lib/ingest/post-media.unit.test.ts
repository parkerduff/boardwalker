import { describe, expect, it } from 'vitest'
import { fetchPostMedia, parseInstagramEmbed, parsePostUrl } from './post-media'

describe('parsePostUrl', () => {
  it.each([
    ['https://x.com/nasa/status/1234567890123456789?s=46&t=abc', 'x', '1234567890123456789'],
    ['https://twitter.com/nasa/status/1234567890123456789/photo/2', 'x', '1234567890123456789'],
    ['https://mobile.twitter.com/i/web/status/123', 'x', '123'],
    ['https://www.instagram.com/p/Dhb1LBYjath/?igsh=abc&img_index=3', 'instagram', 'Dhb1LBYjath'],
    ['https://instagram.com/reel/Dgz4_pbAFsi', 'instagram', 'Dgz4_pbAFsi'],
    ['https://www.instagram.com/nat.geo/p/Dh-1LBYjath/', 'instagram', 'Dh-1LBYjath'],
  ])('reads the post in %s', (url, site, id) => {
    expect(parsePostUrl(url)).toEqual({ site, id })
  })

  it.each([
    'https://x.com/nasa',
    'https://x.com/nasa/status/12x',
    'https://www.instagram.com/nasa/',
    'https://www.instagram.com/share/p/BAC12345/',
    'https://notx.com/nasa/status/123',
    'https://x.com.example.com/nasa/status/123',
    'not a link',
  ])('leaves %s to the page importer', (url) => {
    expect(parsePostUrl(url)).toBeNull()
  })
})

it('says plainly that X posts cannot be read by link', async () => {
  await expect(fetchPostMedia({ site: 'x', id: '123' })).rejects.toMatchObject({ code: 'POST_UNSUPPORTED' })
})

describe('Instagram posts', () => {
  const cdn = 'https://scontent-iad3-1.cdninstagram.com/v/'
  const node = (name: string, is_video = false) => ({ node: { is_video, display_url: `${cdn}${name}.jpg?oh=1&oe=2` } })
  const markup = (type: string) =>
    `<div class="Embed" data-media-type="${type}"><img class="EmbeddedMediaImage" alt="" src="${cdn}cover.jpg?oh=1&amp;oe=2"/>` +
    '<img src="https://example.com/avatar.jpg"><a class="CaptionUsername" href="/nasa/">nasa</a></div>'
  function embed(media: unknown, type = 'GraphSidecar') {
    const context = JSON.stringify(JSON.stringify({ context: {}, gql_data: { shortcode_media: media } }))
    return `${markup(type)}<script>handle({"contextJSON":${context},"other":1})</script>`
  }

  it('returns every photo in order and leaves out videos', () => {
    const html = embed({
      ...node('cover').node,
      owner: { username: 'natgeo' },
      edge_media_to_caption: { edges: [{ node: { text: 'A "quoted" caption \\ 🐆' } }] },
      edge_sidecar_to_children: { edges: [node('one'), node('clip', true), node('two'), node('three')] },
    })
    expect(parseInstagramEmbed(html, 'abc12')).toEqual({
      sourceUrl: 'https://www.instagram.com/p/abc12/',
      title: 'natgeo on Instagram',
      text: 'A "quoted" caption \\ 🐆',
      images: ['one', 'two', 'three'].map((name) => `${cdn}${name}.jpg?oh=1&oe=2`),
    })
  })

  it('keeps the still frame of a video post', () => {
    expect(parseInstagramEmbed(embed(node('reel', true).node, 'GraphVideo'), 'abc12').images).toEqual([
      `${cdn}reel.jpg?oh=1&oe=2`,
    ])
  })

  it('reads a single photo from the markup', () => {
    expect(parseInstagramEmbed(markup('GraphImage'), 'abc12')).toMatchObject({
      title: 'nasa on Instagram',
      images: [`${cdn}cover.jpg?oh=1&oe=2`],
    })
  })

  it('refuses to pass off a cover as a whole carousel, and explains missing posts', () => {
    expect(() => parseInstagramEmbed(markup('GraphSidecar'), 'abc12')).toThrow(
      expect.objectContaining({ code: 'POST_INCOMPLETE' })
    )
    expect(() => parseInstagramEmbed('<div class="EmbedBrokenMedia"></div>', 'abc12')).toThrow(
      expect.objectContaining({ code: 'POST_UNAVAILABLE' })
    )
  })
})
