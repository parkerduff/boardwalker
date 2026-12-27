import { useLayoutEffect, useRef, useState } from 'react'
import { useToast } from './toast'
import { noteShareImageLoaded } from './photo-request'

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

interface ImageActionProps {
  src: string
  close: () => void
}

export function PhotoActionsDialog({ src, close }: ImageActionProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pressedAction = useRef<Element | null>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    const viewport = window.visualViewport
    function positionMenu() {
      if (!viewport || viewport.scale <= 1.01) {
        element.removeAttribute('style')
        return
      }
      element.style.inset = `${viewport.offsetTop + viewport.height / 2}px auto auto ${viewport.offsetLeft + viewport.width / 2}px`
      element.style.transform = 'translate(-50%, -50%)'
      element.style.setProperty('--visible-width', `${viewport.width}px`)
      element.style.setProperty('--visible-height', `${viewport.height}px`)
    }
    positionMenu()
    element.showModal()
    viewport?.addEventListener('resize', positionMenu)
    viewport?.addEventListener('scroll', positionMenu)
    return () => {
      viewport?.removeEventListener('resize', positionMenu)
      viewport?.removeEventListener('scroll', positionMenu)
      element.close()
    }
  }, [])

  return (
    <dialog ref={dialog} aria-label="Photo actions" className="photo-actions"
      onCancel={event => {
        event.preventDefault()
        event.stopPropagation()
        close()
      }}
      onPointerDown={event => {
        pressedAction.current = (event.target as Element).closest('button, a')
        if (event.target === event.currentTarget) close()
      }}
      onPointerCancel={() => { pressedAction.current = null }}
      onClickCapture={event => {
        // The opening touch began on the photo. Ignore its release over a
        // newly mounted action, but allow keyboard and assistive clicks.
        const pressed = pressedAction.current
        pressedAction.current = null
        if (event.detail && !pressed?.contains(event.target as Node)) {
          event.preventDefault()
          event.stopPropagation()
        }
      }}>
      <div className="tile-actions">
        <ImageActions src={src} close={close} compact />
      </div>
    </dialog>
  )
}

export function ImageActions({ src, close, compact }: ImageActionProps & { compact?: boolean }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [fallback, setFallback] = useState(false)

  const [file, setFile] = useState<File | null>(null)
  // iOS downloads go to Files. Photos is available through the share sheet.
  // iPadOS can report a desktop user agent.
  const saveViaShare = typeof navigator !== 'undefined' && (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
  // Prepare the file before the tap so Safari retains transient user activation.
  useLayoutEffect(() => {
    if (!compact && !saveViaShare) return
    if (!navigator.canShare || !navigator.share) {
      setFallback(true)
      return
    }
    let active = true
    loadImage(src).then(blob => {
      if (!active) return
      noteShareImageLoaded(src)
      const photo = new File([blob], `photo.${blob.type.split('/')[1]}`, { type: blob.type })
      if (navigator.canShare({ files: [photo] })) setFile(photo)
      else setFallback(true)
    }).catch(() => {
      if (active) setFallback(true)
    })
    return () => { active = false }
  }, [compact, saveViaShare, src])

  async function share() {
    if (!file) return
    setBusy(true)
    try {
      await navigator.share({ files: [file] })
      close()
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setFallback(true)
    } finally {
      setBusy(false)
    }
  }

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
      toast({ type: 'error', message: 'Could not copy. Open the image to copy it directly.' })
    } finally {
      setBusy(false)
    }
  }

  const row = 'flex items-center w-full text-sm hover:bg-gray-100 disabled:opacity-50'
  const shareButton = (!fallback || file) && (
    <button className={row} onClick={share} disabled={busy || !file}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M12 15V2m-5 5 5-5 5 5M7 10H4v11h16V10h-3" />
      </svg>
      {compact ? 'Share or save…' : 'Share or save image…'}
    </button>
  )
  return (
    <>
      {compact && shareButton}
      <button className={row} onClick={copy} disabled={busy}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="8" y="8" width="13" height="13" rx="2" /><path d="M5 16H3V3h13v2" />
        </svg>
        {compact ? 'Copy' : 'Copy image'}
      </button>
      {!compact && saveViaShare && shareButton}
      {!compact && !saveViaShare && <button className={row} onClick={save} disabled={busy}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5" />
        </svg>
        Save image
      </button>}
      {fallback && <a href={src} target="_blank" rel="noreferrer" className="block">Open image</a>}
      {!compact && <hr />}
    </>
  )
}
