import type { ResultSummary } from '@lrp/shared';
import { formatDateTime } from '@/lib/format';

/** The end of a row: any warning, and who reviewed the result. */
export function ReviewStatus({ result }: { result: ResultSummary }) {
  const { hasWarning, review } = result;
  return (
    <span className="text-right text-sm md:text-left">
      {hasWarning && <span className="block font-semibold text-abnormal">⚠ Check before use</span>}
      {review ? (
        <span className="text-muted">
          Reviewed by {review.by}, {formatDateTime(review.at)}
        </span>
      ) : (
        <span className="font-medium">To review</span>
      )}
    </span>
  );
}
