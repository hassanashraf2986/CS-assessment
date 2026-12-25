'use client';

import { type FormEvent, useState } from 'react';
import { Button, CARD_STYLE, ErrorNotice, FIELD_STYLE } from '@/components/ui';
import { ApiError, callApi } from '@/lib/api';

/** Asks for the six digits from the user's authenticator app. */
export function CodeForm({
  title = 'Enter your one-time code',
  onDone,
}: {
  title?: string;
  onDone: () => Promise<void>;
}) {
  const [error, setError] = useState<ApiError | null>(null);
  const [isBusy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = event.currentTarget;
    const code = String(new FormData(form).get('code')).replace(/\s/gu, '');
    setBusy(true);
    setError(null);
    try {
      await callApi('/auth/mfa', { body: { code } });
      await onDone();
    } catch (caught) {
      setError(caught as ApiError);
      setBusy(false);
      form.reset();
    }
  };

  return (
    <form
      method="post"
      onSubmit={(event) => void submit(event)}
      className={`${CARD_STYLE} space-y-5 p-6`}
    >
      <h1 className="text-xl font-semibold">{title}</h1>
      {error && <ErrorNotice error={error} />}
      <div>
        <label htmlFor="code" className="mb-1 block font-semibold">
          6-digit code from your authenticator app
        </label>
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{3}\s?\d{3}"
          title="6 digits"
          required
          maxLength={7}
          className={`${FIELD_STYLE} text-xl tracking-widest tabular-nums`}
        />
      </div>
      <Button type="submit" isBusy={isBusy} className="w-full">
        Continue
      </Button>
    </form>
  );
}
