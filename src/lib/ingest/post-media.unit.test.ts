import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchPostMedia, parseInstagramEmbed, parsePostUrl, parseXEmbed } from './post-media'
import { FetchError, fetchJson } from './streaming-fetch'

vi.mock('./streaming-fetch', async (load) => ({
  ...(await load<typeof import('./streaming-fetch')>()),
  fetchJson: vi.fn(),
}))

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

describe('X posts', () => {
  const id = '1234567890123456789'
  const media = (name: string, type = 'photo') => ({ type, media_url_https: `https://pbs.twimg.com/media/${name}.jpg` })
  const embed = (mediaDetails?: unknown, rest = {}) => JSON.stringify({
    __typename: 'Tweet', id_str: id, text: 'Curved oak shelf', user: { screen_name: 'nasa' }, mediaDetails, ...rest,
  })

  beforeEach(() => void vi.mocked(fetchJson).mockReset())

  it('returns every photo at full size, in order, and leaves out videos', async () => {
    vi.mocked(fetchJson).mockResolvedValue(embed([media('one'), media('clip', 'video'), media('two'), media('three')]))
    expect(await fetchPostMedia({ site: 'x', id })).toEqual({
      sourceUrl: `https://x.com/nasa/status/${id}`,
      title: 'nasa on X',
      text: 'Curved oak shelf',
      images: ['one', 'two', 'three'].map((name) => `https://pbs.twimg.com/media/${name}.jpg?name=orig`),
    })
    const url = new URL(vi.mocked(fetchJson).mock.calls[0][0])
    expect(url.hostname).toBe('cdn.syndication.twimg.com')
    expect(url.searchParams.get('id')).toBe(id)
    expect(url.searchParams.get('token')).toMatch(/^[a-z1-9]+$/)
  })

  it('keeps the still frame of a video post', () => {
    expect(parseXEmbed(embed([media('clip', 'video')]), id).images).toEqual(['https://pbs.twimg.com/media/clip.jpg?name=orig'])
  })

  it('does not save the photos of a quoted post', () => {
    expect(() => parseXEmbed(embed(undefined, { quoted_tweet: { mediaDetails: [media('other')] } }), id)).toThrow(
      expect.objectContaining({ code: 'NO_IMAGES_FOUND' })
    )
  })

  it.each([
    ['a removed post', JSON.stringify({ __typename: 'TweetTombstone' })],
    ['an empty answer', '{}'],
    ['null', 'null'],
    ['another post', embed([media('one')], { id_str: '1' })],
    ['something else', '<html>'],
  ])('explains %s', (_, json) => {
    expect(() => parseXEmbed(json, id)).toThrow(expect.objectContaining({ code: 'POST_UNAVAILABLE' }))
  })

  it('refuses to save only some of the photos', () => {
    for (const url of ['https://example.com/a.jpg', 'http://pbs.twimg.com/media/a.jpg', undefined]) {
      expect(() => parseXEmbed(embed([media('one'), { type: 'photo', media_url_https: url }]), id)).toThrow(
        expect.objectContaining({ code: 'POST_INCOMPLETE' })
      )
    }
  })

  it('explains when X refuses, and keeps other errors', async () => {
    vi.mocked(fetchJson).mockRejectedValueOnce(new FetchError('HTTP error: 403', 'HTTP_ERROR'))
    await expect(fetchPostMedia({ site: 'x', id })).rejects.toMatchObject({ code: 'POST_UNAVAILABLE' })
    vi.mocked(fetchJson).mockRejectedValueOnce(new FetchError('Request timeout', 'TIMEOUT'))
    await expect(fetchPostMedia({ site: 'x', id })).rejects.toMatchObject({ code: 'TIMEOUT' })
  })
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
