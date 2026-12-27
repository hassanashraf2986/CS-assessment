'use client';

import Link from 'next/link';
import { type DragEvent, useRef, useState } from 'react';
import type { ImportSummary } from '@lrp/shared';
import { Button, Notice } from '@/components/ui';
import { ApiError, callApi } from '@/lib/api';
import { countOf, LAB_NAMES } from '@/lib/format';
import { addedNothing } from './added-nothing';

/** What happened to one chosen file. */
type Outcome = { fileName: string } & (
  | { kind: 'DONE'; summary: ImportSummary }
  | { kind: 'REPEATED'; message: string }
  | { kind: 'FAILED'; message: string }
);

/** Shows the totals for one file. */
function OutcomeNotice({ outcome }: { outcome: Outcome }) {
  if (outcome.kind === 'FAILED') {
    return (
      <Notice look="critical" title={`${outcome.fileName} was not uploaded`}>
        <p>{outcome.message} Uploading the same file again is safe.</p>
      </Notice>
    );
  }
  if (outcome.kind === 'REPEATED') {
    return (
      <Notice look="warning" title="These lab tests were already uploaded">
        <p>{outcome.message}</p>
      </Notice>
    );
  }
  const { summary } = outcome;
  if (summary.status === 'REJECTED') {
    return (
      <Notice look="critical" title={`${summary.fileName} was not accepted`}>
        <p>{summary.rejectMessage} Nothing was imported from it.</p>
      </Notice>
    );
  }
  if (addedNothing(summary)) {
    return (
      <Notice look="info" title="These lab tests were already uploaded">
        <p>Every record in {summary.fileName} arrived earlier in other files. Nothing was added.</p>
      </Notice>
    );
  }
  const hasHeld = summary.heldRows > 0;
  return (
    <Notice
      look={hasHeld ? 'warning' : 'success'}
      title={`${summary.fileName}: ${countOf(summary.totalRows, 'record')} from ${summary.lab ? LAB_NAMES[summary.lab] : 'the lab'}`}
    >
      <p>
        {summary.importedRows} imported, {summary.heldRows} held, {summary.duplicateRows} already
        received.{' '}
        {hasHeld && (
          <Link href="/held-records" className="font-semibold text-brand underline">
            See why records were held
          </Link>
        )}
      </p>
    </Notice>
  );
}

/** Accepts files by choosing or dropping them, and uploads them one after another. */
export function UploadBox({ onUploaded }: { onUploaded: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [isOver, setOver] = useState(false);

  const upload = async (files: File[]): Promise<void> => {
    if (files.length === 0 || current) return;
    setOutcomes([]);
    for (const file of files) {
      setCurrent(file.name);
      const body = new FormData();
      body.append('file', file);
      let outcome: Outcome;
      try {
        const summary = await callApi<ImportSummary>('/imports', { body });
        outcome = { kind: 'DONE', fileName: file.name, summary };
      } catch (caught) {
        const { status, message } = caught as ApiError;
        const text = status === 413 ? 'The file is larger than 5 MB.' : message;
        const kind = status === 409 ? 'REPEATED' : 'FAILED';
        outcome = { kind, fileName: file.name, message: text };
      }
      setOutcomes((earlier) => [...earlier, outcome]);
    }
    setCurrent(null);
    onUploaded();
  };
  const drop = (event: DragEvent): void => {
    event.preventDefault();
    setOver(false);
    void upload([...event.dataTransfer.files]);
  };

  return (
    <section aria-label="Upload" className="space-y-3">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        data-over={isOver}
        className="rounded-lg border-2 border-dashed border-control bg-surface px-6 py-10 text-center transition-colors data-[over=true]:border-brand data-[over=true]:bg-brand-soft"
      >
        <p className="text-lg font-semibold">Drop files from Lab A, Lab B or Lab C here</p>
        <p id="upload-help" className="mt-1 mb-4 text-muted">
          CSV or JSON, up to 5 MB each. The lab is recognised from the file itself.
        </p>
        <input
          ref={input}
          type="file"
          multiple
          accept=".csv,.json,text/csv,application/json"
          aria-label="Choose lab files"
          aria-describedby="upload-help"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            // Clearing it lets the same file be chosen again.
            event.target.value = '';
            void upload(files);
          }}
        />
        <Button isBusy={current !== null} onClick={() => input.current?.click()}>
          {current ? 'Uploading' : 'Choose files'}
        </Button>
        <p role="status" className="mt-2 min-h-6 text-sm text-muted">
          {current && `Checking ${current}`}
        </p>
      </div>
      {outcomes.map((outcome, index) => (
        <OutcomeNotice key={index} outcome={outcome} />
      ))}
    </section>
  );
}
