import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { API_SETTINGS, type ApiSettings } from '../common/settings.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Refuses changes requested by another website (CSRF). Browsers set these headers themselves,
 * so another site cannot fake them. This backs up the SameSite cookie.
 */
@Injectable()
export class SameOriginGuard implements CanActivate {
  constructor(@Inject(API_SETTINGS) private readonly settings: ApiSettings) {}

  /** Allows reads, and changes that come from the portal's own pages. */
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;

    const site = request.get('Sec-Fetch-Site');
    const allowed =
      site === undefined
        ? request.get('Origin') === new URL(this.settings.WEB_ORIGIN).origin
        : site === 'same-origin';
    if (!allowed) throw new ForbiddenException('This request did not come from the portal.');
    return true;
  }
}
