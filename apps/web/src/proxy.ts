import { type NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';
const IS_DEVELOPMENT = process.env.NODE_ENV === 'development';
const USES_HTTPS = process.env.WEB_ORIGIN?.startsWith('https://') ?? false;

/** Lists what a page may load. Scripts run only if they carry this request's random number. */
function buildContentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${IS_DEVELOPMENT ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' ${IS_DEVELOPMENT ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(USES_HTTPS ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

/**
 * Runs before every request. It passes /api to the API, so that the browser only ever talks to
 * one site and the API needs no public address. Every page gets strict security headers.
 *
 * @param request - The incoming request.
 * @returns The API's answer, or the page with security headers.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith('/api/')) {
    return NextResponse.rewrite(new URL(`${pathname}${search}`, API_URL));
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const policy = buildContentSecurityPolicy(nonce);
  const headers = new Headers(request.headers);
  // Next.js reads the number from this header and adds it to its own scripts.
  headers.set('Content-Security-Policy', policy);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (USES_HTTPS) response.headers.set('Strict-Transport-Security', 'max-age=31536000');
  return response;
}

export const config = {
  matcher: '/((?!_next/static|icon.svg).*)',
};
