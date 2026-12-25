'use client';

import { useEffect, useRef, useState } from 'react';
import { callApi, goToSignIn, readLastContact, signOut } from '@/lib/api';
import { Button } from './ui';

const CHECK_EVERY_MS = 5_000;
const WARN_BEFORE_MS = 2 * 60_000;
/** While someone is typing or reading, the server is told at most this often. */
const PING_AFTER_MS = 60_000;

/** Warns before an unused session ends, then clears the screen so that no patient data is left. */
export function IdleWarning({ idleMinutes }: { idleMinutes: number }) {
  const [minutesLeft, setMinutesLeft] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const isWarning = minutesLeft !== null;

  useEffect(() => {
    const limit = idleMinutes * 60_000;
    let lastActivity = 0;
    const noteActivity = (): void => {
      lastActivity = Date.now();
    };
    const check = (): void => {
      if (readLastContact() === 0) {
        // The user signed out in another tab.
        clearInterval(timer);
        goToSignIn('signed-out');
        return;
      }
      const quietFor = Date.now() - readLastContact();
      if (quietFor >= limit) {
        clearInterval(timer);
        void signOut('idle');
        return;
      }
      const left = limit - quietFor;
      const isActive = lastActivity > readLastContact();
      if (left > WARN_BEFORE_MS && isActive && quietFor > PING_AFTER_MS) {
        // A failed call either ends the session or shows itself on the next real action.
        callApi('/auth/me').catch(() => undefined);
      }
      setMinutesLeft(left <= WARN_BEFORE_MS ? Math.ceil(left / 60_000) : null);
    };
    const timer = setInterval(check, CHECK_EVERY_MS);
    const events = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;
    for (const event of events) window.addEventListener(event, noteActivity, { passive: true });
    return () => {
      clearInterval(timer);
      for (const event of events) window.removeEventListener(event, noteActivity);
    };
  }, [idleMinutes]);

  useEffect(() => {
    if (isWarning) dialog.current?.showModal();
    else dialog.current?.close();
  }, [isWarning]);

  const stay = (): void => {
    callApi('/auth/me').then(
      () => setMinutesLeft(null),
      () => undefined,
    );
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="idle-title"
      onCancel={(event) => {
        event.preventDefault();
        stay();
      }}
      className="m-auto max-w-md rounded-lg bg-surface p-6 text-ink shadow-2xl"
    >
      <h2 id="idle-title" className="text-xl font-semibold">
        Are you still there?
      </h2>
      <p className="mt-2 mb-5">
        To protect patient data, you will be signed out in about{' '}
        {minutesLeft === 1 ? 'a minute' : `${minutesLeft} minutes`}.
      </p>
      <Button onClick={stay}>Stay signed in</Button>
    </dialog>
  );
}
