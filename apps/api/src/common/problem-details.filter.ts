import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { ProblemDetails } from '@lrp/shared';
import type { Response } from 'express';
import type { PortalRequest } from './portal-request.js';

/** Finds the message written for the user. */
function readDetail(error: HttpException): string {
  const body = error.getResponse();
  const message = typeof body === 'string' ? body : (body as { message?: unknown }).message;
  if (Array.isArray(message)) return message.join('. ');
  return typeof message === 'string' ? message : error.message;
}

/**
 * Describes an unexpected error without its message. Database messages can contain the values
 * that caused them, such as an NHS number, and those must never reach a log.
 */
function describeSafely(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { type: typeof error };
  const { code, constraint, table } = error as Error & Record<string, unknown>;
  const places = error.stack?.split('\n').filter((line) => /^\s+at /u.test(line));
  return { type: error.name, code, constraint, table, places: places?.slice(0, 8) };
}

/** Turns every error into the RFC 9457 format, with a reference number the user can quote. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  /** Sends the error to the user and logs it if it was unexpected. */
  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const { requestId } = http.getRequest<PortalRequest>();
    const expected = error instanceof HttpException;
    const status = expected ? error.getStatus() : 500;
    if (!expected) this.logger.error({ requestId, ...describeSafely(error) });

    const problem: ProblemDetails = {
      type: 'about:blank',
      title: STATUS_CODES[status] ?? 'Error',
      status,
      detail: expected
        ? readDetail(error)
        : 'Something went wrong and nothing was saved. Please try again.',
      requestId,
    };
    if (response.headersSent) return;
    response.status(status).type('application/problem+json').send(JSON.stringify(problem));
  }
}
