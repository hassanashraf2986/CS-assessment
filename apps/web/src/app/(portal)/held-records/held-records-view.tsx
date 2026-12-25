'use client';

import { useState } from 'react';
import type { HeldRecordSummary, Page } from '@lrp/shared';
import { useSession } from '@/components/session';
import { ChoiceGroup, EmptyState, ErrorNotice, Loading, Pager } from '@/components/ui';
import { formatDateTime, LAB_NAMES } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { HeldRecordPanel } from './held-record-panel';

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
] as const;

/** One held record in the list. */
function HeldRecordRow({ record, onOpen }: { record: HeldRecordSummary; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="grid w-full items-start gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-page focus-visible:-outline-offset-4 md:grid-cols-[10rem_1fr_11rem]"
      >
        <span>
          <span className="block font-semibold">{record.sourceResultId ?? 'No result ID'}</span>
          <span className="block text-sm text-muted">{LAB_NAMES[record.lab]}</span>
        </span>
        <span className="space-y-1">
          {record.mayBeCritical && !record.closedAt && (
            <span className="inline-block rounded bg-critical px-2 py-0.5 text-sm font-semibold text-white">
              May be critical
            </span>
          )}
          {record.reasons.map((reason) => (
            <span key={`${reason.code}-${reason.field}`} className="block">
              {reason.message}
            </span>
          ))}
        </span>
        <span className="text-sm text-muted md:text-right">
          <span className="block">{record.closedAt ? 'Closed' : 'Received'}</span>
          {formatDateTime(record.closedAt ?? record.receivedAt)}
        </span>
      </button>
    </li>
  );
}

/** Lists held records and opens one beside the list. */
export function HeldRecordsView() {
  const { reloadAlerts } = useSession();
  const [status, setStatus] = useState<'open' | 'closed'>('open');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, error, isLoading, reload } = useApi<Page<HeldRecordSummary>>(
    `/held-records?status=${status}&page=${page}`,
  );

  return (
    <>
      <h1 className="text-2xl font-bold">Review list</h1>
      <p className="mb-5 max-w-2xl text-muted">
        These records were not imported because they could be unsafe. Ask the lab to correct them
        and send a new file, then close the record here.
      </p>
      <div className="mb-4">
        <ChoiceGroup
          label="Status"
          options={STATUS_OPTIONS}
          value={status}
          onChange={(next) => {
            setStatus(next);
            setPage(1);
          }}
        />
      </div>
      {error && <ErrorNotice error={error} onRetry={reload} />}
      {!data && !error && <Loading label="Loading the review list" rows={6} />}
      {data?.items.length === 0 && (
        <EmptyState title={status === 'open' ? 'Nothing to review' : 'Nothing closed yet'} />
      )}
      {data && data.items.length > 0 && (
        <>
          <ul
            aria-busy={isLoading}
            className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface transition-opacity aria-busy:opacity-60"
          >
            {data.items.map((record) => (
              <HeldRecordRow key={record.id} record={record} onOpen={() => setOpenId(record.id)} />
            ))}
          </ul>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      )}
      {openId && (
        <HeldRecordPanel
          key={openId}
          id={openId}
          onClose={() => setOpenId(null)}
          onClosed={() => {
            reload();
            reloadAlerts();
          }}
        />
      )}
    </>
  );
}
