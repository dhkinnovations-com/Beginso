import { NextResponse, type NextRequest } from 'next/server';

/**
 * The visitor's country (a two-letter code), as the host reads it from the connection, so an address question can pre-select it.
 * Vercel sends the header; elsewhere the answer is empty and the person picks. Nothing is stored or logged.
 */
export function GET(request: NextRequest) {
  const country = request.headers.get('x-vercel-ip-country') ?? '';
  return NextResponse.json({ country: /^[A-Z]{2}$/.test(country) ? country : '' }, { headers: { 'Cache-Control': 'private, no-store' } });
}
