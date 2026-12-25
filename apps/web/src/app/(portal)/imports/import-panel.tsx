'use client';

import type { ImportDetail, ImportRowSummary } from '@lrp/shared';
import { SidePanel } from '@/components/side-panel';
import { CARD_STYLE, Detail, ErrorNotice, Loading, Notice } from '@/components/ui';
import { formatDateTime, LAB_NAMES } from '@/lib/format';
import { useApi } from '@/lib/use-api';

const OUTCOMES: Record<ImportRowSummary['outcome'], { label: string; style: string }> = {
  IMPORTED: { label: 'Imported', style: 'text-normal' },
  HELD: { label: 'Held', style: 'text-abnormal' },
  DUPLICATE: { label: 'Duplicate', style: 'text-muted' },
};

/** Shows what happened to every record in one file. */
export function ImportPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error, reload } = useApi<ImportDetail>(`/imports/${id}`);
  return (
    <SidePanel title={data?.fileName ?? 'Upload'} onClose={onClose}>
      {error && <ErrorNotice error={error} onRetry={reload} />}
      {!data && !error && <Loading label="Loading the upload" />}
      {data && (
        <>
          <dl className={`${CARD_STYLE} px-5 py-3`}>
            <Detail label="Lab">{data.lab ? LAB_NAMES[data.lab] : 'Not recognised'}</Detail>
            <Detail label="Uploaded">
              {formatDateTime(data.uploadedAt)} by {data.uploadedBy}
            </Detail>
            <Detail label="Records">
              {data.totalRows} received: {data.importedRows} imported, {data.heldRows} held,{' '}
              {data.duplicateRows} duplicate
            </Detail>
          </dl>
          {data.rejectMessage && (
            <Notice look="critical" title="This file was not accepted">
              <p>{data.rejectMessage}</p>
            </Notice>
          )}
          {data.rows.length > 0 && (
            <div className={`${CARD_STYLE} overflow-x-auto`}>
              <table className="w-full text-left">
                <caption className="sr-only">Every record in this file</caption>
                <thead className="border-b border-line text-sm text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Record
                    </th>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Result ID
                    </th>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      What happened
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line align-top">
                  {data.rows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="px-4 py-2 tabular-nums">{row.rowNumber}</td>
                      <td className="px-4 py-2">{row.sourceResultId ?? 'Missing'}</td>
                      <td className="px-4 py-2">
                        <span className={`font-semibold ${OUTCOMES[row.outcome].style}`}>
                          {OUTCOMES[row.outcome].label}
                        </span>
                        {row.reasons.map((reason) => (
                          <span key={reason} className="block text-sm">
                            {reason}
                          </span>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </SidePanel>
  );
}
