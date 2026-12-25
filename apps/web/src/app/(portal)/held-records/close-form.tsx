'use client';

import { type FormEvent, useState } from 'react';
import { Button, CARD_STYLE, ErrorNotice, FIELD_STYLE } from '@/components/ui';
import { ApiError, callApi } from '@/lib/api';

/** Closes a held record with a note about what was done. */
export function CloseForm({ id, onClosed }: { id: string; onClosed: () => void }) {
  const [error, setError] = useState<ApiError | null>(null);
  const [isBusy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const note = new FormData(event.currentTarget).get('note');
    setBusy(true);
    setError(null);
    try {
      await callApi(`/held-records/${id}/close`, { body: { note } });
      onClosed();
    } catch (caught) {
      const problem = caught as ApiError;
      setError(problem);
      if (problem.status === 409) onClosed();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className={`${CARD_STYLE} space-y-3 p-5`}>
      <h3 className="font-semibold">Close this record</h3>
      {error && <ErrorNotice error={error} />}
      <div>
        <label htmlFor="note" className="mb-1 block">
          What was done?
        </label>
        <textarea
          id="note"
          name="note"
          rows={3}
          required
          minLength={5}
          maxLength={1000}
          aria-describedby="note-help"
          className={FIELD_STYLE}
        />
        <p id="note-help" className="mt-1 text-sm text-muted">
          For example: Lab A will resend it with the right date. Closing does not import the record.
        </p>
      </div>
      <Button type="submit" look="secondary" isBusy={isBusy}>
        Close record
      </Button>
    </form>
  );
}
