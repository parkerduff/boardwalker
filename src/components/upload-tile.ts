export type UploadStatus = 'Uploading…' | number | 'Processing…'

export function uploadTile(body: FormData, key: string, report: (status: UploadStatus) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      if (lengthComputable && total > 0 && loaded < total) {
        report(Math.floor((loaded / total) * 100))
      }
    }
    request.upload.onload = () => report('Processing…')
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve()
      } else {
        reject(new Error(request.response?.error?.message || 'Failed to create tile'))
      }
    }
    request.onerror = request.onabort = request.ontimeout = () =>
      reject(new Error('Could not confirm the save. Please try again.'))

    request.open('POST', '/api/tiles')
    request.responseType = 'json'
    request.setRequestHeader('Idempotency-Key', key)
    request.send(body)
  })
}
