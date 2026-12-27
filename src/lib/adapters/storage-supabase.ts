import { createClient, SupabaseClient } from '@supabase/supabase-js'
import type { StorageAdapter, UploadResult } from './storage'

export class SupabaseStorageAdapter implements StorageAdapter {
  private client: SupabaseClient
  private supabaseUrl: string

  constructor(supabaseUrl: string, supabaseServiceRoleKey: string) {
    this.client = createClient(supabaseUrl, supabaseServiceRoleKey)
    this.supabaseUrl = supabaseUrl
  }

  async upload(
    bucket: string,
    path: string,
    data: Buffer,
    contentType: string
  ): Promise<UploadResult> {
    const { error } = await this.client.storage
      .from(bucket)
      .upload(path, data, {
        contentType,
        upsert: false,
      })

    if (error) {
      throw new Error(`Storage upload failed: ${error.message}`)
    }

    return { path, bytes: data.length }
  }

  async delete(bucket: string, paths: string[]): Promise<void> {
    const { error } = await this.client.storage.from(bucket).remove(paths)

    if (error) {
      throw new Error(`Storage delete failed: ${error.message}`)
    }
  }

  async download(bucket: string, path: string): Promise<Buffer> {
    const { data, error } = await this.client.storage
      .from(bucket)
      .download(path)

    if (error || !data) {
      throw new Error(`Storage download failed: ${error?.message}`)
    }

    const arrayBuffer = await data.arrayBuffer()
    return Buffer.from(arrayBuffer)
  }

  async getSignedUrls(bucket: string, paths: string[], expiresIn: number) {
    const { data, error } = await this.client.storage.from(bucket).createSignedUrls(paths, expiresIn)
    if (error) throw error

    const urls = new Map<string, string>()
    for (const { path, signedUrl, error } of data) {
      if (path && signedUrl && !error) urls.set(path, signedUrl)
    }
    return urls
  }

  async getSignedUrl(
    bucket: string,
    path: string,
    expiresIn = 3600
  ): Promise<string> {
    const { data, error } = await this.client.storage
      .from(bucket)
      .createSignedUrl(path, expiresIn)

    if (error || !data?.signedUrl) {
      throw new Error(`Failed to create signed URL: ${error?.message}`)
    }

    return data.signedUrl
  }

  getAuthenticatedUrl(bucket: string, path: string): string {
    // Supabase authenticated URL - requires session cookie in browser
    return `${this.supabaseUrl}/storage/v1/object/authenticated/${bucket}/${path}`
  }
}
