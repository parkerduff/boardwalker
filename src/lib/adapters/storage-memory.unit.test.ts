import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryStorageAdapter } from './storage-memory'

describe('InMemoryStorageAdapter', () => {
  let adapter: InMemoryStorageAdapter

  beforeEach(() => {
    adapter = new InMemoryStorageAdapter()
  })

  it('uploads and retrieves a file', async () => {
    const data = Buffer.from('test content')
    const result = await adapter.upload('bucket', 'path/file.txt', data, 'text/plain')

    expect(result.path).toBe('path/file.txt')
    expect(result.bytes).toBe(12)
    expect(adapter.has('bucket', 'path/file.txt')).toBe(true)
  })

  it('generates data URL for signed URL', async () => {
    const data = Buffer.from('test content')
    await adapter.upload('bucket', 'path/file.txt', data, 'text/plain')

    const url = await adapter.getSignedUrl('bucket', 'path/file.txt')
    expect(url).toMatch(/^data:text\/plain;base64,/)
  })

  it('throws when getting signed URL for non-existent file', async () => {
    await expect(adapter.getSignedUrl('bucket', 'missing.txt')).rejects.toThrow(
      'File not found'
    )
  })

  it('deletes files', async () => {
    const data = Buffer.from('test content')
    await adapter.upload('bucket', 'path/file.txt', data, 'text/plain')
    expect(adapter.has('bucket', 'path/file.txt')).toBe(true)

    await adapter.delete('bucket', ['path/file.txt'])
    expect(adapter.has('bucket', 'path/file.txt')).toBe(false)
  })

  it('clears all files', async () => {
    const data = Buffer.from('test content')
    await adapter.upload('bucket', 'file1.txt', data, 'text/plain')
    await adapter.upload('bucket', 'file2.txt', data, 'text/plain')

    adapter.clear()

    expect(adapter.has('bucket', 'file1.txt')).toBe(false)
    expect(adapter.has('bucket', 'file2.txt')).toBe(false)
  })

  it('gets raw file data', async () => {
    const data = Buffer.from('test content')
    await adapter.upload('bucket', 'path/file.txt', data, 'text/plain')

    const retrieved = adapter.get('bucket', 'path/file.txt')
    expect(retrieved?.toString()).toBe('test content')
  })
})
