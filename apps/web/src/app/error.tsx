'use client';

import { Button, Notice } from '@/components/ui';

/** Shown if a page breaks. The error itself is not shown or sent anywhere. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-16">
      <Notice look="critical" title="This page stopped working">
        <p>Your data is safe. Please try again.</p>
      </Notice>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
