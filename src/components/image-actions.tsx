import { useState } from 'react'
import { useToast } from './toast'

async function loadImage(src: string) {
  const response = await fetch(src)
  const blob = await response.blob()
  if (!response.ok || !/^image\/(png|jpeg|webp|gif|avif)$/i.test(blob.type)) {
    throw new Error('Image unavailable')
  }
  return blob
}

async function clipboardPng(src: string) {
  const blob = await loadImage(src)
  if (blob.type === 'image/png') return blob
  const image = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(image, 0, 0)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(new Error('Conversion failed')), 'image/png')
    })
  } finally {
    image.close()
  }
}

export function ImageActions({ src, close }: { src: string; close: () => void }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [fallback, setFallback] = useState(false)

  async function save() {
    setBusy(true)
    try {
      const blob = await loadImage(src)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = `boardwalker-${Date.now()}.${blob.type.split('/')[1]}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      close()
    } catch {
      setFallback(true)
      toast({ type: 'error', message: 'Open the image to save it directly.' })
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    setBusy(true)
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
        throw new Error('Image clipboard unavailable')
      }
      // WebKit requires write() during the tap, before the image finishes loading.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': clipboardPng(src) })])
      toast({ type: 'success', message: 'Still image copied as PNG' })
      close()
    } catch {
      setFallback(true)
      toast({ type: 'error', message: 'Could not copy. Open the image or use Save image.' })
    } finally {
      setBusy(false)
    }
  }

  const row = 'flex items-center w-full text-sm hover:bg-gray-100 disabled:opacity-50'
  return (
    <>
      <button className={row} onClick={save} disabled={busy}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5" />
        </svg>
        Save image
      </button>
      <button className={row} onClick={copy} disabled={busy}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="8" y="8" width="13" height="13" rx="2" /><path d="M5 16H3V3h13v2" />
        </svg>
        Copy image
      </button>
      {fallback && <a href={src} target="_blank" rel="noreferrer" className="block">Open image</a>}
      <hr />
    </>
  )
}
