'use client';

import type { HeldRecordDetail } from '@lrp/shared';
import { SidePanel } from '@/components/side-panel';
import { CARD_STYLE, Detail, ErrorNotice, Loading, Notice } from '@/components/ui';
import { formatDateTime, LAB_NAMES } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { CloseForm } from './close-form';

/** The record as sent, with the fields that caused a problem marked. */
function OriginalRecord({ record }: { record: HeldRecordDetail }) {
  const problemFields = new Set(record.problemFields);
  return (
    <section className={`${CARD_STYLE} p-5`}>
      <h3 className="font-semibold">As sent by {LAB_NAMES[record.lab]}</h3>
      {record.fields && (
        <dl className="mt-1">
          {Object.entries(record.fields).map(([name, value]) => (
            <Detail key={name} label={name}>
              <span
                className={
                  problemFields.has(name)
                    ? 'rounded bg-abnormal-soft px-1.5 py-0.5 font-semibold text-abnormal'
                    : ''
                }
              >
                {value === null || value.trim() === '' ? 'Empty' : value}
              </span>
            </Detail>
          ))}
        </dl>
      )}
      <details className="mt-3" open={!record.fields}>
        <summary className="min-h-6 cursor-pointer font-medium text-brand">Exact text</summary>
        <pre className="mt-2 rounded bg-page p-3 text-sm break-all whitespace-pre-wrap">
          {record.rawRecord}
        </pre>
      </details>
    </section>
  );
}

/** Shows why one record was held, beside the original. */
export function HeldRecordPanel({
  id,
  onClose,
  onClosed,
}: {
  id: string;
  onClose: () => void;
  onClosed: () => void;
}) {
  const { data: record, error, reload } = useApi<HeldRecordDetail>(`/held-records/${id}`);
  return (
    <SidePanel title={record?.sourceResultId ?? 'Held record'} onClose={onClose}>
      {error && <ErrorNotice error={error} onRetry={reload} />}
      {!record && !error && <Loading label="Loading the record" />}
      {record && (
        <>
          {record.mayBeCritical && !record.closedAt && (
            <Notice look="critical" title="This may be a critical result">
              <p>Contact the lab now, and tell the doctor responsible.</p>
            </Notice>
          )}
          <section className={`${CARD_STYLE} p-5`}>
            <h3 className="font-semibold">Why it was held</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {record.reasons.map((reason) => (
                <li key={`${reason.code}-${reason.field}`}>{reason.message}</li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-muted">
              Record {record.rowNumber} in {record.fileName}, received{' '}
              {formatDateTime(record.receivedAt)}
            </p>
          </section>
          <OriginalRecord record={record} />
          {record.closedAt ? (
            <Notice look="success" title={`Closed by ${record.closedBy}`}>
              <p>{formatDateTime(record.closedAt)}</p>
              <p className="mt-1">{record.closeNote}</p>
            </Notice>
          ) : (
            <CloseForm
              id={record.id}
              onClosed={() => {
                reload();
                onClosed();
              }}
            />
          )}
        </>
      )}
    </SidePanel>
  );
}
