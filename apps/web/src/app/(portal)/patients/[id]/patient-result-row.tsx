import type { PatientResult } from '@lrp/shared';
import { FlagBadge } from '@/components/flag-badge';
import { describeRange, formatDate, LAB_NAMES } from '@/lib/format';
import { ReviewStatus } from '../../results/review-status';

/** One result on the patient's page. The whole row can be pressed. */
export function PatientResultRow({
  result,
  onOpen,
}: {
  result: PatientResult;
  onOpen: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="grid w-full grid-cols-2 items-center gap-x-4 gap-y-1 border-l-4 border-transparent px-4 py-3 text-left hover:bg-page focus-visible:-outline-offset-4 data-[flag=CRITICAL]:border-critical md:grid-cols-[8rem_1.500fr_9rem_1.300fr]"
        data-flag={result.review ? 'REVIEWED' : result.flag}
      >
        <span>
          <span className="block font-semibold">{formatDate(result.collectedOn)}</span>
          <span className="block text-sm text-muted">{LAB_NAMES[result.lab]}</span>
        </span>
        <span className="text-right md:text-left">
          <span className="block font-semibold tabular-nums">
            {result.value} <span className="font-normal">{result.unit}</span>
          </span>
          <span className="block text-sm text-muted tabular-nums">
            Normal: {describeRange(result.range, result.unit).normal}
          </span>
        </span>
        <span>
          <FlagBadge level={result.flag} direction={result.direction} />
        </span>
        <ReviewStatus result={result} />
      </button>
    </li>
  );
}
