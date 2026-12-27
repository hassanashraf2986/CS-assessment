import type { ImportSummary } from '@lrp/shared';

/**
 * Reports whether a file held only records that had already arrived in other files.
 *
 * @param summary - The totals for the file.
 * @returns True if the file added nothing.
 */
export function addedNothing(summary: ImportSummary): boolean {
  return summary.totalRows > 0 && summary.duplicateRows === summary.totalRows;
}
