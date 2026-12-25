'use client';

import { useState } from 'react';
import type { ResultDetail } from '@lrp/shared';
import { Button, CARD_STYLE, ErrorNotice, Notice } from '@/components/ui';
import { ApiError, callApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

/** Marks a result as reviewed, or shows who already did. Asks first, because it is permanent. */
export function ReviewBox({ result, onChanged }: { result: ResultDetail; onChanged: () => void }) {
  const [isAsking, setAsking] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const review = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await callApi(`/results/${result.id}/review`, { method: 'POST' });
      onChanged();
    } catch (caught) {
      const problem = caught as ApiError;
      setError(problem);
      // Another doctor was faster. Load the result again to show their name.
      if (problem.status === 409) onChanged();
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  if (result.review) {
    return (
      <Notice look="success" title="Reviewed">
        <p>
          By {result.review.by}, {formatDateTime(result.review.at)}
        </p>
      </Notice>
    );
  }
  return (
    <section className={`${CARD_STYLE} space-y-3 p-5`}>
      {error && <ErrorNotice error={error} />}
      {isAsking ? (
        <>
          <p>
            Your name and the time will be recorded.{' '}
            <strong className="font-semibold">This cannot be undone.</strong>
          </p>
          <div className="flex flex-wrap gap-3">
            <Button autoFocus isBusy={isBusy} onClick={() => void review()}>
              Yes, I have reviewed it
            </Button>
            <Button look="secondary" disabled={isBusy} onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-medium">No doctor has reviewed this result yet.</p>
          <Button onClick={() => setAsking(true)}>Mark as reviewed</Button>
        </div>
      )}
    </section>
  );
}
