'use client';

import Image from 'next/image';
import { useState } from 'react';
import type { MfaSetup } from '@lrp/shared';
import { Button, CARD_STYLE, ErrorNotice } from '@/components/ui';
import { ApiError, callApi } from '@/lib/api';
import { CodeForm } from './code-form';

/** Helps a new user connect an authenticator app. */
export function CodeSetup({ onDone }: { onDone: () => Promise<void> }) {
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [isBusy, setBusy] = useState(false);

  const start = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setSetup(await callApi<MfaSetup>('/auth/mfa/setup', { method: 'POST' }));
    } catch (caught) {
      setError(caught as ApiError);
      setBusy(false);
    }
  };

  if (!setup) {
    return (
      <section className={`${CARD_STYLE} space-y-4 p-6`}>
        <h1 className="text-xl font-semibold">Protect your account</h1>
        {error && <ErrorNotice error={error} />}
        <p>
          You need an authenticator app on your phone, such as Microsoft Authenticator or Google
          Authenticator. It shows a new code every 30 seconds, which you enter after your password.
        </p>
        <Button isBusy={isBusy} onClick={() => void start()} className="w-full">
          I have an app, continue
        </Button>
      </section>
    );
  }
  return (
    <div className="space-y-4">
      <section className={`${CARD_STYLE} space-y-3 p-6`}>
        <h2 className="text-xl font-semibold">Scan this with your app</h2>
        <Image
          src={setup.qrCode}
          alt="QR code for your authenticator app"
          width={196}
          height={196}
          unoptimized
          className="mx-auto"
        />
        <p className="text-sm text-muted">
          If you cannot scan it, type this key into the app:{' '}
          <span className="font-mono font-semibold break-all text-ink">{setup.secret}</span>
        </p>
      </section>
      <CodeForm title="Then enter the code it shows" onDone={onDone} />
    </div>
  );
}
