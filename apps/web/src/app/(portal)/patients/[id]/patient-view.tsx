'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { PatientResult, PatientResults } from '@lrp/shared';
import { useSession } from '@/components/session';
import { EmptyState, ErrorNotice, Loading, Notice } from '@/components/ui';
import { countOf, formatDate, formatNhsNumber } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { ResultPanel } from '../../results/result-panel';
import { PatientResultRow } from './patient-result-row';

/** Who the patient is, and how much needs attention. */
function PatientHeader({ patient, results }: PatientResults) {
  const toReview = results.filter((result) => !result.review);
  const critical = toReview.filter((result) => result.flag === 'CRITICAL').length;
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-bold">{patient.name}</h1>
      <p className="text-muted tabular-nums">
        NHS number {formatNhsNumber(patient.nhsNumber)} · born {formatDate(patient.birthDate)}
      </p>
      <p role="status" className="mt-2">
        {countOf(results.length, 'result')}, {toReview.length} to review
        {critical > 0 && (
          <strong className="font-semibold text-critical">
            {' '}
            · {countOf(critical, 'critical result')} to review
          </strong>
        )}
      </p>
    </div>
  );
}

/** One test, with the newest result first, so that a change over time is easy to see. */
function TestSection({
  name,
  results,
  onOpen,
}: {
  name: string;
  results: PatientResult[];
  onOpen: (id: string) => void;
}) {
  return (
    <section aria-label={name}>
      <h2 className="mb-2 text-lg font-semibold">{name}</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {results.map((result) => (
          <PatientResultRow key={result.id} result={result} onOpen={() => onOpen(result.id)} />
        ))}
      </ul>
    </section>
  );
}

/** Shows every imported result for one patient, grouped by test. */
export function PatientView({ id }: { id: string }) {
  const { reloadAlerts } = useSession();
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, error, reload } = useApi<PatientResults>(
    `/patients/${encodeURIComponent(id)}/results`,
  );
  // An address that was changed or cut short is refused with 400.
  const isUnknown = error?.status === 404 || error?.status === 400;

  return (
    <>
      <Link
        href="/results"
        className="mb-2 inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline"
      >
        <span aria-hidden="true">←&nbsp;</span>Back to results
      </Link>
      {isUnknown && (
        <EmptyState title="Patient not found">
          Search for the patient on the Results page.
        </EmptyState>
      )}
      {error && !isUnknown && <ErrorNotice error={error} onRetry={reload} />}
      {!data && !error && <Loading label="Loading the patient's results" rows={6} />}
      {data && (
        <>
          <PatientHeader {...data} />
          <div className="space-y-6">
            {data.warnings.map((warning) => (
              <Notice key={warning} look="warning" title="Check before you use these results">
                <p>{warning}</p>
              </Notice>
            ))}
            {[...Map.groupBy(data.results, (result) => result.testName)].map(([name, results]) => (
              <TestSection key={name} name={name} results={results} onOpen={setOpenId} />
            ))}
            <p className="text-sm text-muted">
              Held records are not shown here, so check with Lab Staff if you expected a result.
            </p>
          </div>
        </>
      )}

      {openId && (
        <ResultPanel
          key={openId}
          id={openId}
          isOnPatientPage
          onClose={() => setOpenId(null)}
          onReviewed={() => {
            reload();
            reloadAlerts();
          }}
        />
      )}
    </>
  );
}
