import type { ResultSummary } from '@lrp/shared';
import { FlagBadge } from '@/components/flag-badge';
import { formatDate, formatDateTime, formatNhsNumber } from '@/lib/format';

/** One result in the list. The whole row can be pressed. */
export function ResultRow({ result, onOpen }: { result: ResultSummary; onOpen: () => void }) {
  const { patient, review } = result;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="grid w-full grid-cols-2 items-center gap-x-4 gap-y-1 border-l-4 border-transparent px-4 py-3 text-left hover:bg-page focus-visible:-outline-offset-4 data-[flag=CRITICAL]:border-critical md:grid-cols-[9rem_1.500fr_1.300fr_7rem_1.200fr]"
        data-flag={review ? 'REVIEWED' : result.flag}
      >
        <span>
          <FlagBadge level={result.flag} direction={result.direction} />
        </span>
        <span className="order-first col-span-2 md:order-none md:col-span-1">
          <span className="block font-semibold">{patient.name}</span>
          <span className="block text-sm text-muted tabular-nums">
            {formatNhsNumber(patient.nhsNumber)} · born {formatDate(patient.birthDate)}
          </span>
        </span>
        <span className="text-right md:text-left">
          <span className="block text-sm text-muted">{result.testName}</span>
          <span className="block font-semibold tabular-nums">
            {result.value} <span className="font-normal">{result.unit}</span>
          </span>
        </span>
        <span className="text-sm text-muted">
          <span className="block">Collected</span>
          {formatDate(result.collectedOn)}
        </span>
        <span className="text-right text-sm md:text-left">
          {result.hasWarning && (
            <span className="block font-semibold text-abnormal">⚠ Check before use</span>
          )}
          {review ? (
            <span className="text-muted">
              Reviewed by {review.by}, {formatDateTime(review.at)}
            </span>
          ) : (
            <span className="font-medium">To review</span>
          )}
        </span>
      </button>
    </li>
  );
}
