/**
 * Photos in an Instagram or X post.
 *
 * A server gets one cropped image from an Instagram post page and none from an
 * X one. Each site's public embed of the same post lists every photo.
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
      json = await fetchJson(xEmbedUrl(post.id))
    } catch (error) {
      // X answers this way for missing posts and when it refuses the server.
      if (error instanceof FetchError && ['HTTP_ERROR', 'INVALID_CONTENT_TYPE'].includes(error.code)) {
        throw xUnavailable()
      }
      throw error
    }
    return parseXEmbed(json, post.id)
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

// The embed on other sites reads posts from here. X does not document it. The
// token is the one that embeds derive from the post ID, not a secret.
function xEmbedUrl(id: string): string {
  const token = ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '')
  return 'https://cdn.syndication.twimg.com/tweet-result?' + new URLSearchParams({ id, lang: 'en', token: token || 'a' })
}

function xUnavailable() {
  return new FetchError(
    'X did not return this post. It may be private or deleted, or X may be limiting requests. You can still open the post and save its photos from there.',
    'POST_UNAVAILABLE'
  )
}

interface XPost {
  __typename?: string
  id_str?: string
  text?: string
  user?: { screen_name?: string }
  mediaDetails?: { type?: string; media_url_https?: string }[]
}

export function parseXEmbed(json: string, id: string): PostMedia {
  let post: XPost | null
  try {
    post = JSON.parse(json)
  } catch {
    throw xUnavailable()
  }
  // Private, deleted and restricted posts come back without their content.
  if (post?.__typename !== 'Tweet' || post.id_str !== id) throw xUnavailable()

  const items = (Array.isArray(post.mediaDetails) ? post.mediaDetails : []).map((media) => {
    const src = URL.parse(String(media?.media_url_https))
    if (src?.protocol !== 'https:' || src.hostname !== 'pbs.twimg.com') {
      // Never pass off some of the photos as the whole post.
      throw new FetchError('X did not list every photo in this post. Try again later.', 'POST_INCOMPLETE')
    }
    src.searchParams.set('name', 'orig')
    return { src: src.href, video: media.type !== 'photo' }
  })
  if (!items.length) throw new FetchError('This X post has no photos.', 'NO_IMAGES_FOUND')

  const name = post.user?.screen_name
  const username = name && /^\w{1,20}$/.test(name) ? name : undefined
  return {
    sourceUrl: `https://x.com/${username ?? 'i'}/status/${id}`,
    title: username && `${username} on X`,
    text: post.text,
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
