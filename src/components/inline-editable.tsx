'use client'

/**
 * Inline Editable Component
 * 
 * Click-to-edit text fields that save on blur or Enter.
 */

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'

interface InlineEditableProps {
  tileId: string
  field: 'title' | 'caption' | 'notes' | 'source_url' | 'product_url'
  value: string | null
  placeholder?: string
  multiline?: boolean
  className?: string
  onSave?: (value: string | null) => void
}

export function InlineEditable({
  tileId,
  field,
  value,
  placeholder = 'Click to add...',
  multiline = false,
  className = '',
  onSave,
}: InlineEditableProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [isEditing, setIsEditing] = useState(false)
  const [editValue, setEditValue] = useState(value ?? '')
  const [optimisticValue, setOptimisticValue] = useState<string | null>()
  const [isSaving, setIsSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null)

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      // Place cursor at end
      const len = inputRef.current.value.length
      inputRef.current.setSelectionRange(len, len)
      // Auto-resize on mount
      inputRef.current.style.height = 'auto'
      inputRef.current.style.height = `${inputRef.current.scrollHeight}px`
    }
  }, [isEditing])

  const currentValue = optimisticValue === undefined ? value : optimisticValue

  const handleSave = async () => {
    const trimmed = editValue.trim()
    const newValue = trimmed || null
    
    // No change
    if (newValue === currentValue) {
      setIsEditing(false)
      return
    }

    // Optimistically update display immediately
    setOptimisticValue(newValue)
    setIsEditing(false)
    setIsSaving(true)
    
    try {
      const res = await fetch(`/api/tiles/${tileId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: newValue }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to update')
      }

      onSave?.(newValue)
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to update',
        type: 'error',
      })
      // Revert optimistic update
      setOptimisticValue(currentValue)
      setEditValue(currentValue ?? '')
    } finally {
      setIsSaving(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      setEditValue(currentValue ?? '')
      setIsEditing(false)
    } else if (e.key === 'Enter' && !multiline) {
      e.preventDefault()
      handleSave()
    } else if (e.key === 'Enter' && e.metaKey && multiline) {
      e.preventDefault()
      handleSave()
    }
  }

  const baseStyles = `w-full px-2 py-1 -mx-2 -my-1 rounded break-words [overflow-wrap:anywhere] ${className}`

  if (isEditing) {
    const inputProps = {
      'aria-label': field.replace('_', ' '),
      ref: inputRef as React.RefObject<HTMLInputElement & HTMLTextAreaElement>,
      value: editValue,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setEditValue(e.target.value),
      onBlur: handleSave,
      onKeyDown: handleKeyDown,
      disabled: isSaving,
      className: `${baseStyles} border border-gray-300 bg-white focus:outline-none focus:border-teal-500 resize-none`,
      placeholder,
    }

    // Always use textarea to allow wrapping
    return (
      <textarea
        {...inputProps}
        rows={1}
        onInput={(e) => {
          // Auto-resize as content changes
          const target = e.target as HTMLTextAreaElement
          target.style.height = 'auto'
          target.style.height = `${target.scrollHeight}px`
        }}
      />
    )
  }

  const displayValue = currentValue || placeholder
  const isEmpty = !currentValue

  return (
    <button
      data-edit-field={field}
      disabled={isSaving}
      onClick={() => {
        setEditValue(currentValue ?? '')
        setIsEditing(true)
      }}
      className={`${baseStyles} text-left whitespace-pre-wrap hover:bg-gray-50 transition-colors border border-transparent ${
        isEmpty ? 'text-gray-400 italic' : ''
      }`}
    >
      {displayValue}
    </button>
  )
}
