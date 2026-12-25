'use client';

import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { Button } from './ui';

/**
 * A panel that opens over a list, so that filters and position are kept. The browser's own dialog
 * keeps keyboard focus inside, closes with Escape, and returns focus to the list afterwards.
 */
export function SidePanel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // A layout effect closes the dialog while it is still on the page. Only then does the browser
  // return focus to the row that opened it.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      className="side-panel m-0 ml-auto h-dvh max-h-none w-full max-w-2xl bg-page text-ink shadow-2xl"
    >
      <div className="flex min-h-full flex-col">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-surface px-5 py-3">
          <h2 id={titleId} className="text-xl font-semibold">
            {title}
          </h2>
          <Button look="secondary" onClick={onClose}>
            Close
          </Button>
        </header>
        <div className="flex-1 space-y-5 p-5">{children}</div>
      </div>
    </dialog>
  );
}
