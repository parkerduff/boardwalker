// Learn only the configured endpoint's CORS capability for this page.
// The browser still controls caching and revalidation of every signed URL.
let storageSupportsCors = false

function signedStoragePhoto(src: string) {
  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!storage || typeof window === 'undefined') return false
  try {
    const url = new URL(src)
    return url.origin !== window.location.origin &&
      url.origin === new URL(storage).origin &&
      url.pathname.startsWith('/storage/v1/object/sign/') &&
      url.searchParams.has('token')
  } catch {
    return false
  }
}

export function noteShareImageLoaded(src: string) {
  if (signedStoragePhoto(src)) storageSupportsCors = true
}

export function noteAnonymousImageFailed() {
  storageSupportsCors = false
}

export function canLoadAnonymously(src: string) {
  return storageSupportsCors && signedStoragePhoto(src)
}
