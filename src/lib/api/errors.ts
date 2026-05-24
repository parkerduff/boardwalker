/**
 * API Error Helpers
 *
 * Standardized error envelope for all Route Handlers.
 * Shape: { error: { code, message, details? } }
 */

import { NextResponse } from 'next/server'

export interface ApiErrorDetail {
  field?: string
  code?: string
  message: string
}

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    details?: ApiErrorDetail[]
  }
}

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: ApiErrorDetail[]
): NextResponse<ApiErrorBody> {
  const body: ApiErrorBody = {
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
    },
  }
  return NextResponse.json(body, { status })
}

export function badRequest(message: string, details?: ApiErrorDetail[]): NextResponse<ApiErrorBody> {
  return apiError(400, 'BAD_REQUEST', message, details)
}

export function unauthorized(message: string = 'Not authenticated'): NextResponse<ApiErrorBody> {
  return apiError(401, 'UNAUTHORIZED', message)
}

export function forbidden(message: string = 'Forbidden'): NextResponse<ApiErrorBody> {
  return apiError(403, 'FORBIDDEN', message)
}

export function notFound(message: string = 'Not found'): NextResponse<ApiErrorBody> {
  return apiError(404, 'NOT_FOUND', message)
}

export function conflict(message: string, details?: ApiErrorDetail[]): NextResponse<ApiErrorBody> {
  return apiError(409, 'CONFLICT', message, details)
}

export function payloadTooLarge(message: string): NextResponse<ApiErrorBody> {
  return apiError(413, 'PAYLOAD_TOO_LARGE', message)
}

export function unprocessableEntity(message: string, details?: ApiErrorDetail[]): NextResponse<ApiErrorBody> {
  return apiError(422, 'UNPROCESSABLE_ENTITY', message, details)
}

export function tooManyRequests(message: string = 'Too many requests'): NextResponse<ApiErrorBody> {
  return apiError(429, 'TOO_MANY_REQUESTS', message)
}

export function serviceUnavailable(message: string): NextResponse<ApiErrorBody> {
  return apiError(503, 'SERVICE_UNAVAILABLE', message)
}

export function internalError(message: string = 'Internal server error'): NextResponse<ApiErrorBody> {
  return apiError(500, 'INTERNAL_ERROR', message)
}

/**
 * Handle auth errors from requireAuth/getOptionalAuth.
 * Returns appropriate HTTP response for AuthenticationError (401/403) and InsufficientScopeError (403).
 * Re-throws unknown errors.
 */
export function handleAuthError(error: unknown): NextResponse<ApiErrorBody> {
  // Check error type by name to avoid circular imports
  const errorName = (error as Error)?.name
  const errorMessage = (error as Error)?.message ?? 'Authentication error'
  const statusCode = (error as { statusCode?: number })?.statusCode

  if (errorName === 'AuthenticationError') {
    if (statusCode === 403) {
      return forbidden(errorMessage)
    }
    return unauthorized(errorMessage)
  }

  if (errorName === 'InsufficientScopeError') {
    return forbidden(errorMessage)
  }

  throw error
}
