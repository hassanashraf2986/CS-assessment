'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, callApi } from './api';

/** The state of a request, for showing on a page. */
export interface ApiState<T> {
  data: T | null;
  error: ApiError | null;
  isLoading: boolean;
  /** Asks again, keeping the current data on screen meanwhile. */
  reload: () => void;
}

interface Answer<T> {
  request: string;
  path: string;
  data: T | null;
  error: ApiError | null;
}

const withoutQuery = (path: string): string => path.split('?')[0] ?? path;

/**
 * Loads data and loads it again when the path or body changes.
 *
 * Old data stays visible while the same list is refreshed. It is never shown for a different
 * path, so one patient's details can never appear while another patient's are loading.
 *
 * @param path - Path after /api.
 * @param body - Sent as JSON with POST. Leave out for GET.
 * @returns The data, any error, and whether an answer is still on its way.
 */
export function useApi<T>(path: string, body?: object): ApiState<T> {
  const [version, setVersion] = useState(0);
  const [answer, setAnswer] = useState<Answer<T> | null>(null);
  const request = JSON.stringify({ path, body, version });

  useEffect(() => {
    const controller = new AbortController();
    const asked = JSON.parse(request) as { path: string; body?: object };
    callApi<T>(asked.path, { body: asked.body, signal: controller.signal }).then(
      (data) => setAnswer({ request, path: asked.path, data, error: null }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const shown = error instanceof ApiError ? error : new ApiError(0, 'Something went wrong.');
        setAnswer({ request, path: asked.path, data: null, error: shown });
      },
    );
    return () => controller.abort();
  }, [request]);

  const isSameList = answer !== null && withoutQuery(answer.path) === withoutQuery(path);
  return {
    data: isSameList ? answer.data : null,
    error: isSameList ? answer.error : null,
    isLoading: answer?.request !== request,
    reload: useCallback(() => setVersion((current) => current + 1), []),
  };
}
