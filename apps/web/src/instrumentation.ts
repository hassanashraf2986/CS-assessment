import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';

/**
 * Runs once when the web server starts.
 *
 * Browsers can send an "X-Forwarded-For" header with any address they like. Next.js passes it on,
 * which would let an attacker avoid the sign-in limits and put a false address in the audit log.
 * This replaces it with the real address of the connection before anything else sees the request.
 *
 * In production, a load balancer sits in front and adds the real address itself. Then set
 * TRUST_PROXY=true, because every connection comes from the load balancer.
 */
export async function register(): Promise<void> {
  // Written this way round so that Next.js leaves the Node.js code out of its other build.
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.TRUST_PROXY !== 'true') {
    const { subscribe } = await import('node:diagnostics_channel');
    subscribe('http.server.request.start', (message) => {
      const { request, socket } = message as { request: IncomingMessage; socket: Socket };
      request.headers['x-forwarded-for'] = socket.remoteAddress ?? '';
    });
  }
}
