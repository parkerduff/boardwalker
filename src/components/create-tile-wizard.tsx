'use client'

/**
 * Create Tile Wizard
 * 
 * Client-side hash computation for instant duplicate detection
 */

import { MAX_FILE_SIZE } from '@/lib/ingest/image-limits'
import { useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react'
import { useRouter } from 'next/navigation'
import { acceptedImageTypes } from './use-tile-picker'
import { Sheet } from './ui/sheet'
import { useWritableBoards } from './use-writable-boards'
import { useToast } from './toast'
import { uploadTile, type UploadStatus } from './upload-tile'
import { readLink, saveLink } from './save-link'

interface Board {
  id: string
  name: string
}

interface CreateTileWizardProps {
  initialFile?: File
  boards: Board[]
  preselectedBoardId?: string
  onClose: () => void
}

interface DuplicateInfo {
  existingTileId: string
  existingTileTitle: string | null
}

async function computeHash(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

export function CreateTileWizard({ boards, preselectedBoardId, initialFile, onClose }: CreateTileWizardProps) {
  const router = useRouter()
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const uploadKey = useRef<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [linkText, setLinkText] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [productUrl, setProductUrl] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const choices = useWritableBoards()
  const [selected, setSelected] = useState<Board | undefined>(() =>
    preselectedBoardId ? boards.find(board => board.id === preselectedBoardId)
      ?? { id: preselectedBoardId, name: 'Current board' } : undefined)
  const selectedBoardId = selected?.id ?? ''
  const options = choices.loading && !choices.query && !choices.boards.length ? boards : choices.boards
  const [isDragOver, setIsDragOver] = useState(false)
  const [saveStatus, setSaveStatus] = useState<UploadStatus | 'Adding…' | 'Saving…' | null>(null)
  const isSaving = saveStatus !== null
  const [isCheckingDuplicate, setIsCheckingDuplicate] = useState(false)
  const [duplicateInfo, setDuplicateInfo] = useState<DuplicateInfo | null>(null)
  const [imageHash, setImageHash] = useState<string | null>(null)

  const handleFile = useCallback((f: File) => {
    if (!acceptedImageTypes.includes(f.type)) {
      toast({ message: 'File type not supported. Use JPEG, PNG, GIF, or WebP.', type: 'error' })
      return
    }
    if (f.size > MAX_FILE_SIZE) {
      toast({ message: 'File too large. Maximum size is 50 MiB.', type: 'error' })
      return
    }

    // Show form immediately
    uploadKey.current = null
    setFile(f)
    setImageHash(null)
    setDuplicateInfo(null)
    setIsCheckingDuplicate(true)
    setTitle(current => current || f.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '))
  }, [toast])

  // The mobile picker already ran. Apply its selection before the empty sheet paints.
  useLayoutEffect(() => {
    if (initialFile) handleFile(initialFile)
  }, [initialFile, handleFile])

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    const controller = new AbortController()
    const { signal } = controller

    async function checkDuplicate(selected: File) {
      try {
        const hash = await computeHash(selected)
        if (signal.aborted) return
        setImageHash(hash)
        const res = await fetch('/api/tiles/check-hash', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hash }),
          signal,
        })
        if (!res.ok) return
        const data = await res.json()
        if (!signal.aborted && data.isDuplicate) {
          setDuplicateInfo({
            existingTileId: data.existingTile.id,
            existingTileTitle: data.existingTile.title,
          })
        }
      } catch (error) {
        if (!signal.aborted) console.error('Duplicate check failed:', error)
      } finally {
        if (!signal.aborted) setIsCheckingDuplicate(false)
      }
    }

    void checkDuplicate(file)
    return () => {
      controller.abort()
      URL.revokeObjectURL(url)
    }
  }, [file])

  const handleLink = (text: string) => {
    const url = readLink(text)
    if (!url) {
      toast({ message: 'Paste one web link, such as https://example.com', type: 'error' })
      return
    }
    uploadKey.current = null
    setLinkText(url)
    setLink(url)
  }

  // Paste works anywhere on the first screen, without choosing the field first.
  const handlePaste = (event: React.ClipboardEvent) => {
    if (file || link || event.target instanceof HTMLInputElement) return
    const image = event.clipboardData.files[0]
    const text = event.clipboardData.getData('text')
    if (image) handleFile(image)
    else if (text) handleLink(text)
  }

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
    const f = e.dataTransfer.files[0]
    if (f) handleFile(f)
  }, [handleFile])

  const handleUseExisting = async () => {
    if (!duplicateInfo || !selectedBoardId) return

    setSaveStatus('Adding…')
    try {
      const res = await fetch('/api/tiles/reuse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tile_id: duplicateInfo.existingTileId,
          board_id: selectedBoardId,
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to add tile')
      }

      toast({ message: 'Tile added to board!', type: 'success' })
      onClose()
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to add tile',
        type: 'error',
      })
    } finally {
      setSaveStatus(null)
    }
  }

  const handleCreateNew = async () => {
    if (!(file || link) || !selectedBoardId) return

    setSaveStatus(file ? 'Uploading…' : 'Saving…')
    try {
      // Keep the same intent if the server committed but the response was lost.
      uploadKey.current ??= crypto.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

      if (!file) {
        const message = await saveLink({
          url: link!,
          board_id: selectedBoardId,
          caption: description.trim() || undefined,
          product_url: productUrl.trim() || undefined,
        }, uploadKey.current)
        toast({ message, type: 'success' })
        onClose()
        router.refresh()
        return
      }

      const formData = new FormData()
      formData.append('file', file)
      formData.append('board_id', selectedBoardId)
      if (title.trim()) formData.append('title', title.trim())
      if (description.trim()) formData.append('caption', description.trim())
      if (productUrl.trim()) formData.append('product_url', productUrl.trim())
      if (sourceUrl.trim()) formData.append('source_url', sourceUrl.trim())
      if (imageHash) formData.append('image_hash', imageHash)

      await uploadTile(formData, uploadKey.current, setSaveStatus)

      toast({ message: 'Tile created!', type: 'success' })
      onClose()
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to create tile',
        type: 'error',
      })
    } finally {
      setSaveStatus(null)
    }
  }

  const canSave = (file !== null || link !== null) && selectedBoardId !== '' && !isCheckingDuplicate
  const addingExisting = saveStatus === 'Adding…'
  const uploadLabel = typeof saveStatus === 'number' ? `Uploading ${saveStatus}%` : saveStatus

  return (
    <Sheet label="Create Tile" dismissOnBackdrop={false} onDismiss={isSaving ? undefined : onClose}>
      <div onPaste={handlePaste} className="mobile-sheet bg-white rounded-t-3xl md:rounded-xl shadow-2xl w-full max-w-2xl max-h-[92dvh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-gray-100 border-b">
          <h2 id="create-tile-title" className="text-xl font-semibold text-gray-900">Create Tile</h2>
          <button
            autoFocus
            aria-label="Close"
            onClick={onClose}
            disabled={isSaving}
            className="size-11 grid place-items-center text-gray-500 rounded-full disabled:opacity-50"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {!file && !link ? (
            /* Upload View */
            <div className="space-y-6">
            <form onSubmit={(e) => { e.preventDefault(); handleLink(linkText) }}>
              <label htmlFor="tile-link" className="block text-sm font-medium text-gray-700 mb-1">
                Paste a link
              </label>
              <div className="flex gap-2">
                <input
                  id="tile-link"
                  type="text"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={linkText}
                  onChange={(e) => setLinkText(e.target.value)}
                  placeholder="X, Instagram or any web page"
                  className="min-w-0 flex-1 h-11 rounded-lg border border-gray-300 px-4 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
                <button type="submit" disabled={!linkText.trim()} className="action action-primary">
                  Next
                </button>
              </div>
              <p className="mt-2 text-sm text-gray-500">X and Instagram posts save all of their photos.</p>
            </form>
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragOver(true) }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`
                border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-colors
                ${isDragOver ? 'border-blue-500 bg-blue-50' : 'border-gray-300 hover:border-gray-400'}
              `}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={acceptedImageTypes.join(',')}
                onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
                className="hidden"
              />
              <svg className="mx-auto h-16 w-16 text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <p className="text-lg text-gray-600 mb-2">
                <span className="hidden md:inline">Drag and drop an image, or browse</span>
                <span className="md:hidden font-semibold text-accent">Choose a photo</span>
              </p>
              <p className="text-sm text-gray-400">JPEG, PNG, GIF, WebP up to 50 MiB</p>
            </div>
            </div>
          ) : (
            /* Form View */
            <fieldset disabled={isSaving} className="min-w-0 space-y-5">
              {/* Duplicate Warning */}
              {duplicateInfo && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <svg className="w-5 h-5 text-amber-500 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                    </svg>
                    <div className="flex-1">
                      <p className="font-medium text-amber-800">You&apos;ve uploaded this image before</p>
                      <p className="text-sm text-amber-700 mt-1">
                        {duplicateInfo.existingTileTitle
                          ? `Existing tile: "${duplicateInfo.existingTileTitle}"`
                          : 'An untitled tile with this image already exists.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {link && (
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-1">Link</p>
                  <p className="text-sm text-gray-500 break-all">{link}</p>
                  <button type="button" onClick={() => setLink(null)}
                    className="min-h-11 text-sm text-blue-600 hover:text-blue-800">
                    Change link
                  </button>
                </div>
              )}

              {file && (<>
              {/* Image Preview + Change */}
              <div className="flex gap-4">
                <div className="size-20 sm:size-32 shrink-0 rounded-lg shadow">
                  {preview && (
                    <img src={preview} alt="Preview" className="size-full object-cover rounded-lg" />
                  )}
                </div>
                <div className="min-w-0 break-words flex flex-col justify-center">
                  <p className="text-sm text-gray-500 mb-2">{file.name}</p>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="text-sm text-blue-600 hover:text-blue-800"
                  >
                    Change image
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={acceptedImageTypes.join(',')}
                    onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
                    className="hidden"
                  />
                </div>
              </div>

              {/* Title */}
              <div>
                <label htmlFor="upload-title" className="block text-sm font-medium text-gray-700 mb-1">
                  Title <span className="text-gray-400 font-normal">(recommended)</span>
                </label>
                <input
                  type="text"
                  id="upload-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Give your tile a title"
                  className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  maxLength={200}
                />
              </div>
              </>)}

              {/* Description */}
              <div>
                <label htmlFor="upload-caption" className="block text-sm font-medium text-gray-700 mb-1">
                  Description <span className="text-gray-400 font-normal">(recommended)</span>
                </label>
                <textarea
                  id="upload-caption"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Add context or details"
                  rows={3}
                  className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  maxLength={2000}
                />
              </div>

              {file && (<>
              {/* Link */}
              <div>
                <label htmlFor="upload-link" className="block text-sm font-medium text-gray-700 mb-1">
                  Source URL <span className="text-gray-400 font-normal">(optional)</span>
                </label>
                <input
                  id="upload-link"
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
              </div>
              </>)}

              <div>
                <label htmlFor="upload-product" className="block text-sm font-medium text-gray-700 mb-1">
                  Product URL <span className="text-gray-400 font-normal">(optional)</span>
                </label>
                <input id="upload-product" type="url" maxLength={2000}
                  value={productUrl} onChange={event => setProductUrl(event.target.value)}
                  placeholder="https://store.example.com/product"
                  className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:border-blue-500 focus:ring-1 focus:ring-blue-500" />
              </div>

              {/* Board */}
              <div>
                <label htmlFor="upload-board" className="block text-sm font-medium text-gray-700 mb-2">
                  Board <span className="text-red-500">*</span>
                </label>
                <input type="search" aria-label="Find a board" placeholder="Find a board"
                  className="mb-2 h-11 w-full rounded-lg border border-gray-300 px-4"
                  value={choices.query} onChange={event => choices.search(event.target.value)} />
                <select
                  id="upload-board"
                  value={selectedBoardId}
                  onChange={(e) => setSelected(options.find(board => board.id === e.target.value))}
                  className="w-full rounded-lg border border-gray-300 px-4 py-2"
                >
                  <option value="">{choices.loading && !options.length ? 'Loading boards…' : 'Select a board...'}</option>
                  {selected && !options.some(board => board.id === selected.id) && (
                    <option value={selected.id}>{selected.name}</option>
                  )}
                  {options.map((board) => (
                    <option key={board.id} value={board.id}>
                      {board.name}
                    </option>
                  ))}
                </select>
                {choices.query && !choices.loading && !choices.failed && !options.length && (
                  <p role="status">No matching boards</p>
                )}
                {(choices.next || choices.failed) && (
                  <button type="button" className="min-h-11" disabled={choices.loading} onClick={choices.more}>
                    {choices.failed ? 'Couldn’t load boards. Retry' : choices.loading ? 'Loading…' : 'More boards'}
                  </button>
                )}
              </div>
            </fieldset>
          )}
        </div>

        {/* Footer */}
        {(file || link) && (
          <div className="flex items-center justify-between flex-wrap gap-2 px-3 sm:px-6 py-4 border-t border-gray-100 bg-white">
            <button
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-gray-600 hover:text-gray-900 disabled:opacity-50"
            >
              Cancel
            </button>
            <div className="flex flex-wrap gap-2">
              {duplicateInfo && (
                <button
                  onClick={handleUseExisting}
                  disabled={!selectedBoardId || isSaving}
                  className="px-3 sm:px-5 py-2 rounded-lg border border-gray-300 text-gray-700 font-medium hover:bg-gray-100 disabled:opacity-50"
                >
                  <span className="grid">
                    <span className={addingExisting ? 'invisible col-start-1 row-start-1' : ''}>Use existing tile</span>
                    {addingExisting && <span className="col-start-1 row-start-1">Adding…</span>}
                  </span>
                </button>
              )}
              <button
                onClick={handleCreateNew}
                disabled={!canSave || isSaving}
                className="action action-primary"
              >
                <span className="grid whitespace-nowrap tabular-nums">
                  <span aria-hidden className="invisible col-start-1 row-start-1">Uploading 99%</span>
                  <span className={`col-start-1 row-start-1 ${isSaving && !addingExisting ? 'invisible' : ''}`}>
                    {duplicateInfo ? 'Create new tile' : 'Save'}
                  </span>
                  {isSaving && !addingExisting && <span className="col-start-1 row-start-1">{uploadLabel}</span>}
                </span>
              </button>
              <span role="status" className="sr-only">
                {typeof saveStatus === 'number' ? 'Uploading…' : saveStatus}
              </span>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  )
}
