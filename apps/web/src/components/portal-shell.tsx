'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import type { Alerts, CurrentUser, Role } from '@lrp/shared';
import { signOut } from '@/lib/api';
import { countOf } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { IdleWarning } from './idle-warning';
import { HOME_PAGES, SessionContext } from './session';
import { Button, EmptyState, ErrorNotice, Loading, Notice } from './ui';

interface PageLink {
  href: string;
  label: string;
  role: Role;
  /** Start of other addresses that belong to the same part of the portal. */
  alsoCovers?: string;
}

const PAGES: PageLink[] = [
  { href: '/results', label: 'Results', role: 'DOCTOR', alsoCovers: '/patients' },
  { href: '/imports', label: 'Upload files', role: 'LAB_STAFF' },
  { href: '/held-records', label: 'Review list', role: 'LAB_STAFF' },
];

const covers = ({ href, alsoCovers }: PageLink, pathname: string): boolean =>
  pathname.startsWith(href) || (!!alsoCovers && pathname.startsWith(alsoCovers));

const ROLE_NAMES: Record<Role, string> = { DOCTOR: 'Doctor', LAB_STAFF: 'Lab Staff' };

/** Tells both roles about held records that could hide a critical result. */
function HeldRecordAlert({
  role,
  alerts,
  hasFailed,
  onRetry,
}: {
  role: Role;
  alerts: Alerts | null;
  hasFailed: boolean;
  onRetry: () => void;
}) {
  const isOnReviewList = usePathname().startsWith('/held-records');
  if (hasFailed) {
    // Showing nothing would look the same as "nothing is urgent".
    return (
      <div className="mb-6">
        <Notice look="warning" title="We could not check for urgent results">
          <Button look="quiet" className="px-0" onClick={onRetry}>
            Check again
          </Button>
        </Notice>
      </div>
    );
  }
  const count = alerts?.heldMayBeCritical ?? 0;
  if (count === 0) return null;
  const title = `${countOf(count, 'held record')} may be critical`;
  return (
    <div className="mb-6">
      <Notice look="warning" title={title}>
        {role === 'DOCTOR' ? (
          <p>
            Lab Staff are checking {count === 1 ? 'it' : 'them'}. Held records are not in your list
            until the lab corrects them.
          </p>
        ) : (
          <p>
            Contact the lab about {count === 1 ? 'it' : 'these'} first.{' '}
            {!isOnReviewList && (
              <Link href="/held-records" className="font-semibold text-brand underline">
                Open the review list
              </Link>
            )}
          </p>
        )}
      </Notice>
    </div>
  );
}

/** The header, navigation and alerts around every page. */
function Frame({ user, children }: { user: CurrentUser; children: ReactNode }) {
  const pathname = usePathname();
  const { data: alerts, error: alertsError, reload: reloadAlerts } = useApi<Alerts>('/alerts');
  const [isSigningOut, setSigningOut] = useState(false);
  const pages = PAGES.filter((page) => page.role === user.role);
  const belongsToOtherRole = PAGES.some(
    (page) => page.role !== user.role && covers(page, pathname),
  );

  return (
    <SessionContext value={{ user, alerts, reloadAlerts }}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:m-2 focus:rounded focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to main content
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-1 px-4 py-2 sm:px-6">
          <p className="font-bold text-brand">Lab Results Portal</p>
          <nav aria-label="Main" className="order-last -mx-2 flex sm:order-none">
            {pages.map((page) => (
              <Link
                key={page.href}
                href={page.href}
                aria-current={covers(page, pathname) ? 'page' : undefined}
                className="flex min-h-11 items-center border-b-3 border-transparent px-2 font-medium text-muted hover:text-ink aria-[current=page]:border-brand aria-[current=page]:text-ink"
              >
                {page.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <p className="text-right text-sm leading-tight">
              <span className="block font-semibold">{user.displayName}</span>
              <span className="text-muted">{ROLE_NAMES[user.role]}</span>
            </p>
            <Button
              look="secondary"
              isBusy={isSigningOut}
              onClick={() => {
                setSigningOut(true);
                void signOut('signed-out');
              }}
            >
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none sm:px-6">
        {belongsToOtherRole ? (
          <EmptyState title="This page is not part of your role">
            <Link href={HOME_PAGES[user.role]} className="font-semibold text-brand underline">
              Go to your own page
            </Link>
          </EmptyState>
        ) : (
          <>
            <HeldRecordAlert
              role={user.role}
              alerts={alerts}
              hasFailed={alertsError !== null}
              onRetry={reloadAlerts}
            />
            {children}
          </>
        )}
      </main>
      <IdleWarning idleMinutes={user.idleMinutes} />
    </SessionContext>
  );
}

/** Loads the signed-in user before showing any page. */
export function PortalShell({ children }: { children: ReactNode }) {
  const { data: user, error, reload } = useApi<CurrentUser>('/auth/me');
  const needsCode = user !== null && user.nextStep !== 'DONE';

  useEffect(() => {
    if (needsCode) window.location.replace('/sign-in');
  }, [needsCode]);
  useEffect(() => {
    // The Back button can bring back a stored copy of a page. Load it again, so that a page
    // from before signing out is never shown.
    const reloadStoredPage = (event: PageTransitionEvent): void => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', reloadStoredPage);
    return () => window.removeEventListener('pageshow', reloadStoredPage);
  }, []);

  if (user && !needsCode) return <Frame user={user}>{children}</Frame>;
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      {error && error.status !== 401 ? (
        <ErrorNotice error={error} onRetry={reload} />
      ) : (
        <Loading label="Loading the portal" />
      )}
    </main>
  );
}
