import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { PortalRequest } from './portal-request.js';

const logger = new Logger('Requests');

/**
 * Logs each request by its route pattern, such as "/api/results/:id", never its full address or
 * content. That keeps personal data out of the log.
 *
 * @param request - The incoming request.
 * @param response - The response being built.
 * @param next - Continues to the next step.
 */
export function logRequest(request: Request, response: Response, next: NextFunction): void {
  const startedAt = performance.now();
  response.on('finish', () => {
    const route = (request.route as { path?: string } | undefined)?.path ?? 'none';
    // Docker asks every few seconds. Only a failure is worth a line.
    if (route === '/api/health' && response.statusCode === 200) return;
    logger.log({
      requestId: (request as PortalRequest).requestId,
      method: request.method,
      route,
      status: response.statusCode,
      milliseconds: Math.round(performance.now() - startedAt),
    });
  });
  next();
}
