import type { CookieOptions, Request, Response } from 'express';
import type { ApiSettings } from '../common/settings.js';

/** In production the "__Host-" prefix makes browsers insist on HTTPS and this exact site. */
const cookieName = (settings: ApiSettings): string =>
  settings.APP_ENV === 'production' ? '__Host-lrp_session' : 'lrp_session';

const cookieOptions = (settings: ApiSettings): CookieOptions => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: settings.APP_ENV === 'production',
  path: '/',
});

/**
 * Reads the session token from the cookie. Tokens are never accepted anywhere else.
 *
 * @param request - The incoming request.
 * @param settings - Checked settings.
 * @returns The token, or null if there is none.
 */
export function readSessionCookie(request: Request, settings: ApiSettings): string | null {
  const value = (request.cookies as Record<string, unknown> | undefined)?.[cookieName(settings)];
  return typeof value === 'string' && value !== '' ? value : null;
}

/**
 * Sends a new session token to the browser. It has no expiry date, so closing the browser
 * removes it. The server also ends the session after its own time limits.
 *
 * @param response - The response being built.
 * @param settings - Checked settings.
 * @param token - The session token.
 */
export function writeSessionCookie(response: Response, settings: ApiSettings, token: string): void {
  response.cookie(cookieName(settings), token, cookieOptions(settings));
}

/**
 * Removes the session cookie and anything else the browser stored for this site.
 *
 * @param response - The response being built.
 * @param settings - Checked settings.
 */
export function clearSessionCookie(response: Response, settings: ApiSettings): void {
  response.clearCookie(cookieName(settings), cookieOptions(settings));
  response.setHeader('Clear-Site-Data', '"cache", "storage"');
}
