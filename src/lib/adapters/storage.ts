export interface UploadResult {
  path: string
  bytes: number
}

export interface StorageAdapter {
  upload(
    bucket: string,
    path: string,
    data: Buffer,
    contentType: string
  ): Promise<UploadResult>

  download(bucket: string, path: string): Promise<Buffer>

  delete(bucket: string, paths: string[]): Promise<void>

  /** Validate files for reuse when generating a URL does not check storage. */
  verifyFiles?(bucket: string, paths: string[]): Promise<void>

  getSignedUrls?(bucket: string, paths: string[], expiresIn: number): Promise<Map<string, string>>

  /** Generate a signed URL (server-side, slower but works without cookies) */
  getSignedUrl(bucket: string, path: string, expiresIn?: number): Promise<string>

  /** 
   * Get URL that requires browser cookie auth (fast, no server-side signing)
   * - Supabase: /storage/v1/object/authenticated/...
   * - AWS: CloudFront with signed cookies
   * - Falls back to signed URL if not supported
   */
  getAuthenticatedUrl(bucket: string, path: string): string
}
