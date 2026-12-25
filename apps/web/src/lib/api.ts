import type { ProblemDetails } from '@lrp/shared';

/** Shared by all open tabs, so that working in one keeps the others signed in. Holds only a time. */
const LAST_CONTACT_KEY = 'lrp-last-contact';

/** An error with a message that is ready to show to the user. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly requestId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** What to send, and how to handle a missing session. */
export interface CallOptions {
  method?: 'GET' | 'POST';
  /** Sent as JSON, or as a form if it is FormData. */
  body?: object;
  signal?: AbortSignal;
  /** Set to false on the sign-in page, where having no session is normal. */
  redirectWhenSignedOut?: boolean;
}

/**
 * Leaves with a full page load, so no patient data stays in memory.
 *
 * @param reason - Shown on the sign-in page. Null shows no message.
 */
export function goToSignIn(reason: 'ended' | 'idle' | 'signed-out' | null): void {
  window.location.replace(reason ? `/sign-in?reason=${reason}` : '/sign-in');
}

/** Longest wait for the server while signing out. */
const SIGN_OUT_TIMEOUT_MS = 3_000;

/**
 * Ends the session on the server, then leaves. It leaves even if the server does not answer, so
 * that no patient data stays on the screen.
 *
 * @param reason - Shown on the sign-in page.
 */
export async function signOut(reason: 'idle' | 'signed-out'): Promise<void> {
  await callApi('/auth/logout', {
    method: 'POST',
    redirectWhenSignedOut: false,
    signal: AbortSignal.timeout(SIGN_OUT_TIMEOUT_MS),
  }).catch(() => undefined);
  // Forgets this session, so that the next visit is not told that it ended.
  if (reason === 'signed-out') localStorage.removeItem(LAST_CONTACT_KEY);
  goToSignIn(reason);
}

/** Reads when the server last heard from this browser. It is 0 if nobody has signed in here. */
export function readLastContact(): number {
  return Number(localStorage.getItem(LAST_CONTACT_KEY)) || 0;
}

async function toError(response: Response): Promise<ApiError> {
  const problem = (await response.json().catch(() => null)) as Partial<ProblemDetails> | null;
  if (response.status === 429) {
    return new ApiError(429, 'Too many requests. Please wait a minute and try again.');
  }
  return new ApiError(
    response.status,
    problem?.detail ?? 'The portal is not responding. Please try again.',
    problem?.requestId ?? null,
  );
}

/**
 * Calls the API. Never put a name or NHS number in the path, because addresses are logged.
 *
 * @param path - Path after /api, such as "/imports".
 * @param options - Method, body and other choices. The method defaults to POST if there is a body.
 * @returns The answer, or undefined if there is no content.
 * @throws ApiError with a message for the user.
 */
export async function callApi<T>(path: string, options: CallOptions = {}): Promise<T> {
  const { body, signal, redirectWhenSignedOut = true } = options;
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? (body ? 'POST' : 'GET'),
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: isForm ? body : body && JSON.stringify(body),
      signal,
      cache: 'no-store',
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, 'Cannot reach the portal. Check your connection and try again.');
  }
  if (response.status === 401 && redirectWhenSignedOut) {
    // On a first visit there was no session that could have ended.
    goToSignIn(readLastContact() === 0 ? null : 'ended');
  }
  if (!response.ok) throw await toError(response);
  localStorage.setItem(LAST_CONTACT_KEY, String(Date.now()));
  return (response.status === 204 ? undefined : await response.json()) as T;
}
