'use client';

import { type FormEvent, useState } from 'react';
import type { FlagLevel, Page, ResultSummary } from '@lrp/shared';
import { useSession } from '@/components/session';
import {
  Button,
  ChoiceGroup,
  EmptyState,
  ErrorNotice,
  FIELD_STYLE,
  Loading,
  Pager,
} from '@/components/ui';
import { countOf } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { ResultPanel } from './result-panel';
import { ResultRow } from './result-row';

const FLAG_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'ABNORMAL', label: 'Abnormal' },
  { value: 'NORMAL', label: 'Normal' },
] as const;
const REVIEW_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'NO', label: 'To review' },
  { value: 'YES', label: 'Reviewed' },
] as const;

interface Filters {
  flag: FlagLevel | 'ALL';
  reviewed: 'ALL' | 'NO' | 'YES';
  patient: string;
  page: number;
}

const NO_FILTERS: Filters = { flag: 'ALL', reviewed: 'ALL', patient: '', page: 1 };

/** Turns the choices on the page into the filters the API expects. */
const toRequest = ({ flag, reviewed, patient, page }: Filters): object => ({
  flag: flag === 'ALL' ? undefined : flag,
  reviewed: reviewed === 'ALL' ? undefined : reviewed === 'YES',
  patient: patient || undefined,
  page,
});

/** Lists results with filters and patient search, and opens one beside the list. */
export function ResultsView() {
  const { alerts, reloadAlerts } = useSession();
  const [filters, setFilters] = useState(NO_FILTERS);
  // Starts the search box again, empty, when the filters are cleared.
  const [searchBox, setSearchBox] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, error, isLoading, reload } = useApi<Page<ResultSummary>>(
    '/results/search',
    toRequest(filters),
  );

  const change = (changes: Partial<Filters>): void =>
    setFilters({ ...filters, page: 1, ...changes });
  const search = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    change({ patient: String(new FormData(event.currentTarget).get('patient')).trim() });
  };
  const clear = (): void => {
    setFilters(NO_FILTERS);
    setSearchBox(searchBox + 1);
  };
  const isFiltered = filters.flag !== 'ALL' || filters.reviewed !== 'ALL' || filters.patient !== '';
  const unreviewed = alerts?.unreviewedCritical;

  return (
    <>
      <div className="mb-5">
        <h1 className="text-2xl font-bold">Results</h1>
        {typeof unreviewed === 'number' && (
          <p className={unreviewed > 0 ? 'font-semibold text-critical' : 'text-muted'}>
            {unreviewed > 0
              ? `${countOf(unreviewed, 'critical result')} to review`
              : 'Every critical result has been reviewed'}
          </p>
        )}
      </div>

      <div className="mb-5 flex flex-wrap items-end gap-x-6 gap-y-4">
        <ChoiceGroup
          label="Flag"
          options={FLAG_OPTIONS}
          value={filters.flag}
          onChange={(flag) => change({ flag })}
        />
        <ChoiceGroup
          label="Review"
          options={REVIEW_OPTIONS}
          value={filters.reviewed}
          onChange={(reviewed) => change({ reviewed })}
        />
        <form
          key={searchBox}
          role="search"
          onSubmit={search}
          className="flex min-w-64 flex-1 gap-2"
        >
          <div className="flex-1">
            <label htmlFor="patient" className="mb-1 block text-sm font-semibold">
              Patient name or NHS number
            </label>
            <input
              id="patient"
              name="patient"
              type="search"
              maxLength={100}
              autoComplete="off"
              spellCheck={false}
              className={FIELD_STYLE}
            />
          </div>
          <Button type="submit" look="secondary" className="self-end">
            Search
          </Button>
        </form>
      </div>

      {error && <ErrorNotice error={error} onRetry={reload} />}
      {!data && !error && <Loading label="Loading results" rows={6} />}
      {data && (
        <>
          <div className="mb-2 flex min-h-11 items-center justify-between">
            <p role="status" className="text-muted">
              {countOf(data.total, 'result')}
              {filters.patient && ' for this search'}
            </p>
            {isFiltered && (
              <Button look="quiet" className="px-0" onClick={clear}>
                Clear filters
              </Button>
            )}
          </div>
          {data.items.length === 0 ? (
            <EmptyState title={isFiltered ? 'No results match' : 'No results yet'}>
              {isFiltered
                ? 'Held records are not shown here, so check with Lab Staff if you expected a result.'
                : 'Results appear here after Lab Staff upload a file.'}
            </EmptyState>
          ) : (
            <ul
              aria-busy={isLoading}
              className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface transition-opacity aria-busy:opacity-60"
            >
              {data.items.map((result) => (
                <ResultRow key={result.id} result={result} onOpen={() => setOpenId(result.id)} />
              ))}
            </ul>
          )}
          <Pager
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onChange={(page) => change({ page })}
          />
        </>
      )}

      {openId && (
        <ResultPanel
          key={openId}
          id={openId}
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
