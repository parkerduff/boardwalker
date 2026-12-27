import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { libraryOwnerId } from '@/lib/personal'
import type { StorageAdapter } from './storage'

export function isLibraryImage(path: string) {
  return path.startsWith(libraryOwnerId + '/') &&
    /^[a-f0-9-]{36}\/[a-f0-9-]{36}\/(thumbnail|display|original)\.(webp|jpg|png|gif)$/.test(path)
}

export class LocalStorageAdapter implements StorageAdapter {
  constructor(private readonly root: string) {}

  private filename(bucket: string, path: string) {
    if (bucket !== 'tiles' || !isLibraryImage(path)) throw new Error('Invalid library path')
    return join(this.root, 'images', path)
  }

  async upload(bucket: string, path: string, data: Buffer) {
    const target = this.filename(bucket, path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, data, { flag: 'wx' })
    return { path, bytes: data.length }
  }

  async delete(bucket: string, paths: string[]) {
    for (const path of paths) await rm(this.filename(bucket, path), { force: true })
  }

  download(bucket: string, path: string) {
    return readFile(this.filename(bucket, path))
  }

  getAuthenticatedUrl(bucket: string, path: string) {
    this.filename(bucket, path)
    return '/api/library?image=' + encodeURIComponent(path)
  }

  async verifyFiles(bucket: string, paths: string[]) {
    await Promise.all(paths.map(path => access(this.filename(bucket, path))))
  }

  async getSignedUrl(bucket: string, path: string) {
    return this.getAuthenticatedUrl(bucket, path)
  }
}
