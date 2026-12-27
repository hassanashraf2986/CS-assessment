'use client';

import { useState } from 'react';
import type { ImportSummary, Page } from '@lrp/shared';
import { useSession } from '@/components/session';
import { EmptyState, ErrorNotice, Loading, Pager } from '@/components/ui';
import { formatDateTime, LAB_NAMES } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { addedNothing } from './added-nothing';
import { ImportPanel } from './import-panel';
import { UploadBox } from './upload-box';

/** What came of one file, in a few words. */
function Outcome({ item }: { item: ImportSummary }) {
  if (item.status === 'REJECTED') {
    return <span className="font-medium text-critical">Not accepted</span>;
  }
  if (addedNothing(item)) {
    return <span className="text-muted">Already uploaded, nothing added</span>;
  }
  return (
    <span className="tabular-nums">
      {item.totalRows} received: {item.importedRows} imported,{' '}
      <span className={item.heldRows > 0 ? 'font-semibold text-abnormal' : ''}>
        {item.heldRows} held
      </span>
      , {item.duplicateRows} duplicate
    </span>
  );
}

/** One uploaded file in the history. */
function ImportRow({ item, onOpen }: { item: ImportSummary; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="grid w-full items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-page focus-visible:-outline-offset-4 md:grid-cols-[1.500fr_1.300fr_2fr]"
      >
        <span className="font-semibold break-all">
          {item.fileName}
          <span className="block text-sm font-normal text-muted">
            {item.lab ? LAB_NAMES[item.lab] : 'Lab not recognised'}
          </span>
        </span>
        <span className="text-sm text-muted">
          {formatDateTime(item.uploadedAt)}
          <span className="block">{item.uploadedBy}</span>
        </span>
        <Outcome item={item} />
      </button>
    </li>
  );
}

/** Uploads files and lists earlier ones. */
export function ImportsView() {
  const { reloadAlerts } = useSession();
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, error, reload } = useApi<Page<ImportSummary>>(`/imports?page=${page}`);

  return (
    <>
      <h1 className="mb-5 text-2xl font-bold">Upload files</h1>
      <UploadBox
        onUploaded={() => {
          setPage(1);
          reload();
          reloadAlerts();
        }}
      />
      <h2 className="mt-10 mb-3 text-xl font-semibold">Earlier uploads</h2>
      {error && <ErrorNotice error={error} onRetry={reload} />}
      {!data && !error && <Loading label="Loading earlier uploads" />}
      {data?.items.length === 0 && (
        <EmptyState title="Nothing uploaded yet">Your first file will appear here.</EmptyState>
      )}
      {data && data.items.length > 0 && (
        <>
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {data.items.map((item) => (
              <ImportRow key={item.id} item={item} onOpen={() => setOpenId(item.id)} />
            ))}
          </ul>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      )}
      {openId && <ImportPanel key={openId} id={openId} onClose={() => setOpenId(null)} />}
    </>
  );
}
