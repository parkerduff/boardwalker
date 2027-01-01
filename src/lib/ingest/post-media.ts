/**
 * Photos in an Instagram or X post.
 *
 * A server gets one cropped image from an Instagram post page and none from an
 * X one. Instagram's public embed lists every photo. X's own embed service
 * refuses other apps since December 2026, so X posts are read through
 * FxTwitter's public API: https://docs.fxembed.com/api/introduction/
 */

import { Parser } from 'htmlparser2'
import { FetchError, fetchHtml, fetchJson } from './streaming-fetch'

export type PostLink =
  | { site: 'x'; id: string }
  | { site: 'instagram'; id: string }

export interface PostMedia {
  sourceUrl: string
  title?: string
  text?: string
  images: string[]
}

export function parsePostUrl(input: string): PostLink | null {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase().replace(/^(www|mobile|m)\./, '')

  if (host === 'x.com' || host === 'twitter.com') {
    const id = url.pathname.match(
      /^\/(?:i\/web|i|\w+)\/status(?:es)?\/(\d{1,20})(?:\/|$)/
    )?.[1]
    return id ? { site: 'x', id } : null
  }
  if (host === 'instagram.com') {
    const id = url.pathname.match(
      /^\/(?!share\/)(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]{5,64})(?:\/|$)/
    )?.[1]
    return id ? { site: 'instagram', id } : null
  }
  return null
}

// Drop share tracking and photo positions so a post has one source link.
export function postSourceUrl(input: string): string {
  const post = parsePostUrl(input)
  if (!post) return input
  if (post.site === 'instagram') return `https://www.instagram.com/p/${post.id}/`
  const { pathname } = new URL(input)
  return 'https://x.com' + pathname.slice(0, pathname.indexOf(post.id) + post.id.length)
}

export async function fetchPostMedia(post: PostLink): Promise<PostMedia> {
  if (post.site === 'x') {
    let json: string
    try {
      json = await fetchJson(`https://api.fxtwitter.com/2/status/${post.id}`)
    } catch (error) {
      if (!(error instanceof FetchError)) throw error
      // People see one message for all of these. The log keeps the real reason.
      console.warn('X post not read:', { id: post.id, code: error.code, reason: error.message })
      if (['HTTP_ERROR', 'INVALID_CONTENT_TYPE'].includes(error.code)) throw xUnavailable()
      throw error
    }
    return parseXPost(json, post.id)
  }
  const { html } = await fetchHtml(
    `https://www.instagram.com/p/${post.id}/embed/captioned/`
  )
  return parseInstagramEmbed(html, post.id)
}

interface PostItem {
  src: string
  video: boolean
}

// Boardwalker stores images. A post with photos keeps those, and a post with
// only video keeps its still frames.
function chooseImages(items: PostItem[]): string[] {
  const photos = items.filter((item) => !item.video)
  return (photos.length ? photos : items).map((item) => item.src)
}

function isImageUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https:\/\//i.test(value)
}

function xUnavailable() {
  return new FetchError(
    'Could not read this X post. It may be private or deleted, or the service that reads X posts may be busy. Try again in a few minutes, or save the photos and add them here.',
    'POST_UNAVAILABLE'
  )
}

interface XStatus {
  type?: string
  id?: string
  text?: string
  reason?: string
  author?: { screen_name?: string }
  media?: {
    photos?: { type?: string; url?: string }[]
    videos?: { thumbnail_url?: string | null }[]
  }
}

export function parseXPost(json: string, id: string): PostMedia {
  let status: XStatus | undefined
  try {
    status = JSON.parse(json)?.status
  } catch {
    // Handled with the other unusable answers below.
  }
  if (status?.type !== 'status' || status.id !== id) {
    console.warn('X post not read:', { id, code: 'UNEXPECTED_ANSWER', reason: status?.reason ?? status?.type ?? 'no post' })
    throw xUnavailable()
  }

  // A quoted post's photos are under status.quote and are not part of this one.
  const photos = (status.media?.photos ?? []).map(({ url }) => ({ url, video: false }))
  const videos = (status.media?.videos ?? []).map(({ thumbnail_url }) => ({ url: thumbnail_url, video: true }))
  const items = (photos.length ? photos : videos).map(({ url, video }) => {
    const src = URL.parse(String(url))
    if (src?.protocol !== 'https:' || src.hostname !== 'pbs.twimg.com') {
      // Never pass off some of the photos as the whole post.
      console.warn('X post not read:', { id, code: 'POST_INCOMPLETE', reason: `image host ${src?.hostname}` })
      throw new FetchError('Not every photo in this X post could be read. Try again later.', 'POST_INCOMPLETE')
    }
    src.searchParams.set('name', 'orig')
    return { src: src.href, video }
  })
  if (!items.length) throw new FetchError('This X post has no photos.', 'NO_IMAGES_FOUND')

  const name = status.author?.screen_name
  const username = name && /^\w{1,20}$/.test(name) ? name : undefined
  return {
    sourceUrl: `https://x.com/${username ?? 'i'}/status/${id}`,
    title: username && `${username} on X`,
    text: status.text,
    images: chooseImages(items),
  }
}

interface InstagramNode {
  is_video?: boolean
  display_url?: string
}

interface InstagramPost extends InstagramNode {
  owner?: { username?: string }
  edge_media_to_caption?: { edges?: { node?: { text?: string } }[] }
  edge_sidecar_to_children?: { edges?: { node?: InstagramNode }[] }
}

export function parseInstagramEmbed(html: string, id: string): PostMedia {
  const sourceUrl = `https://www.instagram.com/p/${id}/`
  const post = readInstagramContext(html)
  if (post) {
    const children = post.edge_sidecar_to_children?.edges
    const nodes = children?.length ? children.map(({ node }) => node) : [post]
    const items = nodes.flatMap((node) =>
      isImageUrl(node?.display_url)
        ? [{ src: node.display_url, video: !!node.is_video }]
        : []
    )
    if (items.length) {
      const username = post.owner?.username
      return {
        sourceUrl,
        title: username && `${username} on Instagram`,
        text: post.edge_media_to_caption?.edges?.[0]?.node?.text,
        images: chooseImages(items),
      }
    }
  }

  // Posts with one photo carry it in the markup instead of the script data.
  let image: string | undefined
  let mediaType: string | undefined
  let username = ''
  let inUsername = false
  new Parser({
    onopentag(name, attrs) {
      mediaType ??= attrs['data-media-type']
      const classes = attrs.class?.split(/\s+/) ?? []
      if (name === 'img' && classes.includes('EmbeddedMediaImage')) {
        image ??= attrs.src
      }
      if (name === 'a' && classes.includes('CaptionUsername')) inUsername = true
    },
    ontext(text) {
      if (inUsername) username += text
    },
    onclosetag(name) {
      if (name === 'a') inUsername = false
    },
  }).end(html)

  if (!isImageUrl(image)) {
    throw new FetchError(
      'Instagram did not return this post. It may be private or deleted, or Instagram may be limiting requests.',
      'POST_UNAVAILABLE'
    )
  }
  // Never pass off the cover of a multi-photo post as the whole post.
  if (mediaType === 'GraphSidecar') {
    throw new FetchError(
      'Instagram did not list every photo in this post. Try again later.',
      'POST_INCOMPLETE'
    )
  }
  return {
    sourceUrl,
    title: username.trim() ? `${username.trim()} on Instagram` : undefined,
    images: [image],
  }
}

function readInstagramContext(html: string): InstagramPost | null {
  const encoded = html.match(/"contextJSON":("(?:[^"\\]|\\.)*")/)?.[1]
  if (!encoded) return null
  try {
    return JSON.parse(JSON.parse(encoded))?.gql_data?.shortcode_media ?? null
  } catch {
    return null
  }
}
