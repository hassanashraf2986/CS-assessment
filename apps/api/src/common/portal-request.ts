import { randomUUID } from 'node:crypto';
import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { SignInStep } from '@lrp/shared';
import type { NextFunction, Request, Response } from 'express';
import type { RequestContext, SignedInUser, UserContext } from './request-context.js';

/** An Express request with the extra details that this portal adds. */
export interface PortalRequest extends Request {
  requestId: string;
  sessionId?: string;
  signedInUser?: SignedInUser;
  nextStep?: SignInStep;
}

/**
 * Gives every request a reference number, and tells browsers never to store the response.
 *
 * @param request - The incoming request.
 * @param response - The response being built.
 * @param next - Continues to the next step.
 */
export function prepareRequest(request: Request, response: Response, next: NextFunction): void {
  const requestId = randomUUID();
  (request as PortalRequest).requestId = requestId;
  response.setHeader('X-Request-Id', requestId);
  response.setHeader('Cache-Control', 'no-store');
  next();
}

/**
 * Collects who is making a request, for the services and the audit log.
 *
 * @param request - The incoming request.
 * @returns The request number, address and signed-in user, if any.
 */
export function toRequestContext(request: PortalRequest): RequestContext {
  return {
    requestId: request.requestId,
    ipAddress: request.ip ?? null,
    user: request.signedInUser ?? null,
  };
}

/** Passes the request context to a controller method. The user may be null. */
export const AnyContext = createParamDecorator(
  (_data: unknown, host: ExecutionContext): RequestContext =>
    toRequestContext(host.switchToHttp().getRequest<PortalRequest>()),
);

/** Passes the request context to a controller method that needs a signed-in user. */
export const CurrentContext = createParamDecorator(
  (_data: unknown, host: ExecutionContext): UserContext => {
    const context = toRequestContext(host.switchToHttp().getRequest<PortalRequest>());
    if (!context.user) throw new UnauthorizedException('Please sign in.');
    return { ...context, user: context.user };
  },
);
