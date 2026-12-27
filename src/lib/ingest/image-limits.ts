export const MAX_FILE_SIZE = 50 * 1024 * 1024
// Multipart boundaries and tile metadata need room beyond the file itself.
export const MAX_REQUEST_SIZE = MAX_FILE_SIZE + 1024 * 1024
export const MAX_STILL_SIZE = 10 * 1024 * 1024
