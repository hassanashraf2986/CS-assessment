'use client';

import Link from 'next/link';
import type { ResultDetail } from '@lrp/shared';
import { FlagBadge } from '@/components/flag-badge';
import { SidePanel } from '@/components/side-panel';
import { CARD_STYLE, Detail, ErrorNotice, Loading, Notice } from '@/components/ui';
import {
  describeRange,
  formatDate,
  formatDateTime,
  formatNhsNumber,
  LAB_NAMES,
} from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { ReviewBox } from './review-box';

/** Who the patient is, the value, and how it compares with the range. */
function MainFacts({
  result,
  isOnPatientPage,
}: {
  result: ResultDetail;
  isOnPatientPage: boolean;
}) {
  const { patient } = result;
  const range = describeRange(result.range, result.unit);
  return (
    <>
      <section className={`${CARD_STYLE} p-5`}>
        <p className="text-lg font-semibold">{patient.name}</p>
        <p className="text-muted tabular-nums">
          NHS number {formatNhsNumber(patient.nhsNumber)} · born {formatDate(patient.birthDate)}
        </p>
        {!isOnPatientPage && (
          <Link
            href={`/patients/${patient.id}`}
            className="inline-flex min-h-11 items-center font-semibold text-brand underline"
          >
            See all results for this patient
          </Link>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
          <p className="text-3xl font-bold tabular-nums">
            {result.value} <span className="text-lg font-normal">{result.unit}</span>
          </p>
          <FlagBadge level={result.flag} direction={result.direction} />
        </div>
        <dl className="mt-3">
          <Detail label="Normal">{range.normal}</Detail>
          <Detail label="Critical">{range.critical}</Detail>
          <Detail label="Sample collected">
            {result.collectedAt
              ? formatDateTime(result.collectedAt)
              : formatDate(result.collectedOn)}
          </Detail>
        </dl>
      </section>

      {result.notes.length > 0 && (
        <Notice look="info" title="Please note">
          <ul className="list-disc pl-5">
            {result.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Notice>
      )}
    </>
  );
}

/** The original from the lab, and who has opened the result. */
function Background({ result }: { result: ResultDetail }) {
  const { original, conversion } = result;
  return (
    <>
      <section className={`${CARD_STYLE} p-5`}>
        <h3 className="font-semibold">As sent by {LAB_NAMES[result.lab]}</h3>
        <dl className="mt-1">
          <Detail label="Test">{original.test}</Detail>
          <Detail label="Value">
            {original.value} {original.unit}
          </Detail>
          <Detail label="Collected">{original.collected}</Detail>
          {original.labFlag && <Detail label="Lab's own flag">{original.labFlag}</Detail>}
          <Detail label="Result ID">{result.sourceResultId}</Detail>
          {result.sourceReportId && <Detail label="Report ID">{result.sourceReportId}</Detail>}
          {conversion && (
            <>
              <Detail label="Conversion">
                1 {original.unit} = {conversion.factor} {result.unit}
              </Detail>
              <Detail label="Exact value">
                {result.exactValue} {result.unit}
              </Detail>
            </>
          )}
          <Detail label="Imported">{formatDateTime(result.importedAt)}</Detail>
          <Detail label="Reference ranges">Version {result.range.version}</Detail>
        </dl>
      </section>

      <section className={`${CARD_STYLE} p-5`}>
        <h3 className="font-semibold">Who has opened this result</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {result.history.map((entry) => (
            <li key={`${entry.at}-${entry.action}`}>
              <span className="text-muted">{formatDateTime(entry.at)}</span> · {entry.action} by{' '}
              {entry.by}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** Shows one result beside the list. */
export function ResultPanel({
  id,
  isOnPatientPage = false,
  onClose,
  onReviewed,
}: {
  id: string;
  /** Hides the link to the page that is already open. */
  isOnPatientPage?: boolean;
  onClose: () => void;
  onReviewed: () => void;
}) {
  const { data: result, error, reload } = useApi<ResultDetail>(`/results/${id}`);
  return (
    <SidePanel title={result?.testName ?? 'Result'} onClose={onClose}>
      {error && <ErrorNotice error={error} onRetry={reload} />}
      {!result && !error && <Loading label="Loading the result" />}
      {result && (
        <>
          {result.warnings.map((warning) => (
            <Notice key={warning} look="warning" title="Check before you use this result">
              <p>{warning}</p>
            </Notice>
          ))}
          <MainFacts result={result} isOnPatientPage={isOnPatientPage} />
          <ReviewBox
            result={result}
            onChanged={() => {
              reload();
              onReviewed();
            }}
          />
          <Background result={result} />
        </>
      )}
    </SidePanel>
  );
}
