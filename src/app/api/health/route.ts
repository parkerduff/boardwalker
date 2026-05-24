/**
 * Health Check API Route
 *
 * GET /api/health - Public liveness check
 *
 * Returns minimal payload { status: "ok" }
 * Does not expose version or database connectivity details.
 */

import { NextResponse } from 'next/server'

export async function GET() {
  return NextResponse.json({ status: 'ok' })
}
