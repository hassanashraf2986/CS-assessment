import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditService } from '../audit/audit.service.js';
import { type PortalRequest, toRequestContext } from '../common/portal-request.js';
import { API_SETTINGS, type ApiSettings } from '../common/settings.js';
import { ACCESS_RULE, type AccessRule } from './access.js';
import { readSessionCookie } from './session-cookie.js';
import { SessionService } from './session.service.js';

/** Checks every request. A route without an access rule is refused, so forgetting one is safe. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(API_SETTINGS) private readonly settings: ApiSettings,
  ) {}

  /** Allows the request only if the user's session and role match the route's rule. */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_RULE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!rule) throw new ForbiddenException('This page is not available.');
    if (rule.kind === 'PUBLIC') return true;

    const request = context.switchToHttp().getRequest<PortalRequest>();
    const token = readSessionCookie(request, this.settings);
    const session = token && (await this.sessions.findActive(token));
    if (!session) throw new UnauthorizedException('Please sign in.');

    request.sessionId = session.id;
    request.nextStep = session.nextStep;
    request.signedInUser = {
      id: session.userId,
      displayName: session.displayName,
      role: session.role,
    };
    if (rule.kind === 'BEFORE_CODE') return true;

    const codeMissing = session.nextStep !== 'DONE';
    if (codeMissing || !rule.roles.includes(session.role)) {
      await this.audit.record(toRequestContext(request), {
        action: 'ACCESS',
        outcome: 'DENIED',
        details: {
          method: request.method,
          route: (request.route as { path: string }).path,
          reason: codeMissing ? 'CODE_MISSING' : 'WRONG_ROLE',
        },
      });
      throw new ForbiddenException(
        codeMissing ? 'Please enter your one-time code first.' : 'Your role cannot do this.',
      );
    }
    return true;
  }
}
