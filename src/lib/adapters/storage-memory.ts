import type { StorageAdapter, UploadResult } from './storage'

export class InMemoryStorageAdapter implements StorageAdapter {
  private files = new Map<string, { data: Buffer; contentType: string }>()

  async upload(
    bucket: string,
    path: string,
    data: Buffer,
    contentType: string
  ): Promise<UploadResult> {
    const key = `${bucket}/${path}`
    this.files.set(key, { data, contentType })
    return { path, bytes: data.length }
  }

  async delete(bucket: string, paths: string[]): Promise<void> {
    for (const path of paths) {
      this.files.delete(`${bucket}/${path}`)
    }
  }

  async download(bucket: string, path: string): Promise<Buffer> {
    const key = `${bucket}/${path}`
    const file = this.files.get(key)
    if (!file) {
      throw new Error(`File not found: ${key}`)
    }
    return file.data
  }

  async getSignedUrl(bucket: string, path: string): Promise<string> {
    const key = `${bucket}/${path}`
    const file = this.files.get(key)
    if (!file) {
      throw new Error(`File not found: ${key}`)
    }
    const base64 = file.data.toString('base64')
    return `data:${file.contentType};base64,${base64}`
  }

  getAuthenticatedUrl(bucket: string, path: string): string {
    // In-memory adapter uses data URLs (same as signed for testing)
    const key = `${bucket}/${path}`
    const file = this.files.get(key)
    if (!file) {
      return `memory://${bucket}/${path}`
    }
    const base64 = file.data.toString('base64')
    return `data:${file.contentType};base64,${base64}`
  }

  clear(): void {
    this.files.clear()
  }

  has(bucket: string, path: string): boolean {
    return this.files.has(`${bucket}/${path}`)
  }

  get(bucket: string, path: string): Buffer | undefined {
    return this.files.get(`${bucket}/${path}`)?.data
  }
}
