'use client';

import { type FormEvent, useState } from 'react';
import { Button, CARD_STYLE, ErrorNotice, FIELD_STYLE } from '@/components/ui';
import { ApiError, callApi } from '@/lib/api';

/** Asks for an email address and password. */
export function PasswordForm({ onDone }: { onDone: () => Promise<void> }) {
  const [error, setError] = useState<ApiError | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [isVisible, setVisible] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { email: form.get('email'), password: form.get('password') };
    setBusy(true);
    setError(null);
    try {
      await callApi('/auth/login', { body, redirectWhenSignedOut: false });
      await onDone();
    } catch (caught) {
      setError(caught as ApiError);
      setBusy(false);
    }
  };

  return (
    <form
      method="post"
      onSubmit={(event) => void submit(event)}
      className={`${CARD_STYLE} space-y-5 p-6`}
    >
      <h1 className="text-xl font-semibold">Sign in</h1>
      {error && <ErrorNotice error={error} />}
      <div>
        <label htmlFor="email" className="mb-1 block font-semibold">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          maxLength={254}
          className={FIELD_STYLE}
        />
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <label htmlFor="password" className="font-semibold">
            Password
          </label>
          <button
            type="button"
            aria-pressed={isVisible}
            onClick={() => setVisible(!isVisible)}
            className="min-h-6 text-sm font-semibold text-brand underline-offset-4 hover:underline"
          >
            {isVisible ? 'Hide password' : 'Show password'}
          </button>
        </div>
        <input
          id="password"
          name="password"
          type={isVisible ? 'text' : 'password'}
          autoComplete="current-password"
          required
          maxLength={128}
          className={FIELD_STYLE}
        />
      </div>
      <Button type="submit" isBusy={isBusy} className="w-full">
        Sign in
      </Button>
    </form>
  );
}
