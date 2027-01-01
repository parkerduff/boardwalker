import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchPostMedia, parseInstagramEmbed, parsePostUrl, parseXPost } from './post-media'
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
  const photo = (name: string) => ({ type: 'photo', url: `https://pbs.twimg.com/media/${name}.jpg?name=orig`, width: 1200, height: 900 })
  const video = (name: string) => ({
    type: 'video', url: `https://video.twimg.com/${name}.mp4`, thumbnail_url: `https://pbs.twimg.com/ext_tw_video_thumb/${name}.jpg`,
  })
  const answer = (media?: unknown, rest = {}) => JSON.stringify({
    code: 200,
    status: { type: 'status', id, text: 'Curved oak shelf', author: { screen_name: 'nasa' }, media, ...rest },
  })
  let warn: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.mocked(fetchJson).mockReset()
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => warn.mockRestore())

  it('returns every photo at full size, in order, and leaves out videos', async () => {
    vi.mocked(fetchJson).mockResolvedValue(answer({
      photos: [photo('one'), { ...photo('two'), url: 'https://pbs.twimg.com/media/two.jpg' }, photo('three')],
      videos: [video('clip')],
    }))
    expect(await fetchPostMedia({ site: 'x', id })).toEqual({
      sourceUrl: `https://x.com/nasa/status/${id}`,
      title: 'nasa on X',
      text: 'Curved oak shelf',
      images: ['one', 'two', 'three'].map((name) => `https://pbs.twimg.com/media/${name}.jpg?name=orig`),
    })
    expect(fetchJson).toHaveBeenCalledExactlyOnceWith(`https://api.fxtwitter.com/2/status/${id}`)
    expect(warn).not.toHaveBeenCalled()
  })

  it('keeps the still frame of a video post', () => {
    expect(parseXPost(answer({ videos: [video('clip')] }), id).images).toEqual([
      'https://pbs.twimg.com/ext_tw_video_thumb/clip.jpg?name=orig',
    ])
  })

  it('does not save the photos of a quoted post', () => {
    for (const media of [undefined, {}]) {
      expect(() => parseXPost(answer(media, { quote: { type: 'status', media: { photos: [photo('other')] } } }), id)).toThrow(
        expect.objectContaining({ code: 'NO_IMAGES_FOUND' })
      )
    }
  })

  it.each([
    ['a private post', JSON.stringify({ code: 401, status: { type: 'tombstone', reason: 'private' } })],
    ['an empty answer', '{}'],
    ['null', 'null'],
    ['another post', answer({ photos: [photo('one')] }, { id: '1' })],
    ['something else', '<html>'],
  ])('explains and logs %s', (_, json) => {
    expect(() => parseXPost(json, id)).toThrow(expect.objectContaining({ code: 'POST_UNAVAILABLE' }))
    expect(warn).toHaveBeenCalledOnce()
  })

  it('refuses to save only some of the photos', () => {
    for (const url of ['https://example.com/a.jpg', 'http://pbs.twimg.com/media/a.jpg', undefined]) {
      expect(() => parseXPost(answer({ photos: [photo('one'), { type: 'photo', url }] }), id)).toThrow(
        expect.objectContaining({ code: 'POST_INCOMPLETE' })
      )
    }
  })

  it('logs the real reason when the service fails, and keeps other errors', async () => {
    vi.mocked(fetchJson).mockRejectedValueOnce(new FetchError('HTTP error: 404', 'HTTP_ERROR'))
    await expect(fetchPostMedia({ site: 'x', id })).rejects.toMatchObject({ code: 'POST_UNAVAILABLE' })
    expect(warn).toHaveBeenCalledWith('X post not read:', { id, code: 'HTTP_ERROR', reason: 'HTTP error: 404' })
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
