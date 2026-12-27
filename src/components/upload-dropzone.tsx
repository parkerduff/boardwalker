'use client'

/**
 * Upload Dropzone Component
 *
 * Drag-and-drop file upload with progress indicator.
 * Uses the existing POST /api/tiles endpoint.
 */

import { MAX_FILE_SIZE } from '@/lib/ingest/image-limits'
import { useState, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'

interface UploadState {
  status: 'idle' | 'dragover' | 'uploading' | 'success' | 'error'
  progress: number
  message?: string
  tileId?: string
}

interface UploadDropzoneProps {
  boardId?: string
  onBoardChange?: (boardId: string) => void
  boards?: Array<{ id: string; name: string }>
  showBoardSelector?: boolean
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

export function UploadDropzone({ 
  boardId, 
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onBoardChange, 
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  boards = [], 
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  showBoardSelector = false 
}: UploadDropzoneProps) {
  const router = useRouter()
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<UploadState>({
    status: 'idle',
    progress: 0,
  })

  const validateFile = (file: File): string | null => {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      return 'File type not supported. Use JPEG, PNG, GIF, or WebP.'
    }
    if (file.size > MAX_FILE_SIZE) {
      return 'File too large. Maximum size is 50 MiB.'
    }
    return null
  }

  const uploadFile = async (file: File) => {
    const error = validateFile(file)
    if (error) {
      setState({ status: 'error', progress: 0, message: error })
      return
    }

    setState({ status: 'uploading', progress: 10, message: 'Uploading...' })

    try {
      const formData = new FormData()
      formData.append('file', file)
      if (boardId) {
        formData.append('board_id', boardId)
      }

      // Use XMLHttpRequest for progress tracking
      const xhr = new XMLHttpRequest()
      
      const uploadPromise = new Promise<{ id: string }>((resolve, reject) => {
        xhr.upload.addEventListener('progress', (e) => {
          if (e.lengthComputable) {
            const percent = Math.round((e.loaded / e.total) * 90) + 10
            setState((s) => ({ ...s, progress: percent }))
          }
        })

        xhr.addEventListener('load', () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const response = JSON.parse(xhr.responseText)
              resolve(response.data)
            } catch {
              reject(new Error('Invalid response'))
            }
          } else {
            try {
              const errorResponse = JSON.parse(xhr.responseText)
              reject(new Error(errorResponse.error?.message || 'Upload failed'))
            } catch {
              reject(new Error('Upload failed'))
            }
          }
        })

        xhr.addEventListener('error', () => reject(new Error('Network error')))
        xhr.addEventListener('abort', () => reject(new Error('Upload cancelled')))
      })

      xhr.open('POST', '/api/tiles')
      xhr.send(formData)

      const result = await uploadPromise
      setState({
        status: 'success',
        progress: 100,
        message: 'Upload complete!',
        tileId: result.id,
      })
      toast({ message: 'Image uploaded successfully!', type: 'success' })

      // Refresh to show new tile
      setTimeout(() => {
        router.refresh()
        setState({ status: 'idle', progress: 0 })
      }, 1500)
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Upload failed'
      setState({
        status: 'error',
        progress: 0,
        message: errorMsg,
      })
      toast({ message: errorMsg, type: 'error' })
    }
  }

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setState((s) => (s.status === 'uploading' ? s : { ...s, status: 'dragover' }))
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setState((s) => (s.status === 'uploading' ? s : { ...s, status: 'idle' }))
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    
    const files = e.dataTransfer.files
    if (files.length > 0) {
      uploadFile(files[0])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) {
      uploadFile(files[0])
    }
    // Reset input so same file can be selected again
    e.target.value = ''
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleClick = () => {
    if (state.status !== 'uploading') {
      fileInputRef.current?.click()
    }
  }

  const handleReset = () => {
    setState({ status: 'idle', progress: 0 })
  }

  return (
    <div
      onClick={handleClick}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`
        relative rounded-lg border-2 border-dashed p-8 text-center cursor-pointer transition-colors
        ${state.status === 'dragover' ? 'border-blue-500 bg-blue-50' : ''}
        ${state.status === 'idle' ? 'border-gray-300 hover:border-gray-400 hover:bg-gray-50' : ''}
        ${state.status === 'uploading' ? 'border-blue-400 bg-blue-50 cursor-wait' : ''}
        ${state.status === 'success' ? 'border-green-500 bg-green-50' : ''}
        ${state.status === 'error' ? 'border-red-500 bg-red-50' : ''}
      `}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(',')}
        onChange={handleFileSelect}
        className="hidden"
      />

      {state.status === 'idle' && (
        <>
          <svg
            className="mx-auto h-12 w-12 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
          <p className="mt-2 text-sm text-gray-600">
            <span className="font-medium text-blue-600">Click to upload</span> or drag and drop
          </p>
          <p className="mt-1 text-xs text-gray-500">
            JPEG, PNG, GIF, WebP up to 50 MiB
          </p>
        </>
      )}

      {state.status === 'dragover' && (
        <>
          <svg
            className="mx-auto h-12 w-12 text-blue-500"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
            />
          </svg>
          <p className="mt-2 text-sm font-medium text-blue-600">
            Drop your image here
          </p>
        </>
      )}

      {state.status === 'uploading' && (
        <>
          <div className="mx-auto h-12 w-12 flex items-center justify-center">
            <svg
              className="animate-spin h-8 w-8 text-blue-600"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          </div>
          <p className="mt-2 text-sm font-medium text-blue-600">{state.message}</p>
          <div className="mt-2 w-full bg-blue-200 rounded-full h-2">
            <div
              className="bg-blue-600 h-2 rounded-full transition-all duration-300"
              style={{ width: `${state.progress}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-blue-500">{state.progress}%</p>
        </>
      )}

      {state.status === 'success' && (
        <>
          <svg
            className="mx-auto h-12 w-12 text-green-500"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M5 13l4 4L19 7"
            />
          </svg>
          <p className="mt-2 text-sm font-medium text-green-600">{state.message}</p>
        </>
      )}

      {state.status === 'error' && (
        <>
          <svg
            className="mx-auto h-12 w-12 text-red-500"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
          <p className="mt-2 text-sm font-medium text-red-600">{state.message}</p>
          <button
            onClick={(e) => {
              e.stopPropagation()
              handleReset()
            }}
            className="mt-2 text-xs text-red-500 underline hover:text-red-700"
          >
            Try again
          </button>
        </>
      )}
    </div>
  )
}
