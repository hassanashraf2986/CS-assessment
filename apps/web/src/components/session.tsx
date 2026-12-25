'use client';

import { createContext, useContext } from 'react';
import type { Alerts, CurrentUser, Role } from '@lrp/shared';

/** First page for each role after signing in. */
export const HOME_PAGES: Record<Role, string> = { DOCTOR: '/results', LAB_STAFF: '/imports' };

interface Session {
  user: CurrentUser;
  alerts: Alerts | null;
  /** Counts again, after something has changed. */
  reloadAlerts: () => void;
}

/** Holds the signed-in user for every page inside the portal. */
export const SessionContext = createContext<Session | null>(null);

/**
 * Gives a page the signed-in user and the alert counts.
 *
 * @returns The session.
 * @throws Error if used outside the portal pages.
 */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession can only be used inside the portal pages.');
  return session;
}
