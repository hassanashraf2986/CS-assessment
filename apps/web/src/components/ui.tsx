import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { ApiError } from '@/lib/api';

const BUTTON_STYLES = {
  primary: 'bg-brand text-white hover:bg-brand-dark',
  secondary: 'border border-control bg-surface text-ink hover:bg-page',
  quiet: 'text-brand underline-offset-4 hover:underline',
};

/** Standard form field appearance. */
export const FIELD_STYLE =
  'min-h-11 w-full rounded-md border border-control bg-surface px-3 py-2 text-base placeholder:text-muted';

/** Standard white box. */
export const CARD_STYLE = 'rounded-lg border border-line bg-surface';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: keyof typeof BUTTON_STYLES;
  /** Shows that work is in progress and blocks a second click. */
  isBusy?: boolean;
}

/** A button that is at least 44 pixels tall, so that it is easy to press. */
export function Button({
  look = 'primary',
  isBusy = false,
  type = 'button',
  className = '',
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || isBusy}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 font-semibold transition-colors disabled:opacity-60 ${BUTTON_STYLES[look]} ${className}`}
    >
      {isBusy && (
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
        />
      )}
      {children}
    </button>
  );
}

const NOTICE_STYLES = {
  critical: 'border-critical bg-critical-soft text-critical',
  warning: 'border-abnormal bg-abnormal-soft text-abnormal',
  success: 'border-normal bg-normal-soft text-normal',
  info: 'border-brand bg-brand-soft text-brand-dark',
};

/** A message that stands out. Warnings and errors are read aloud by screen readers. */
export function Notice({
  look,
  title,
  children,
}: {
  look: keyof typeof NOTICE_STYLES;
  title?: string;
  children?: ReactNode;
}) {
  const isUrgent = look === 'critical' || look === 'warning';
  return (
    <div
      role={isUrgent ? 'alert' : 'status'}
      className={`rounded-md border-l-4 px-4 py-3 ${NOTICE_STYLES[look]}`}
    >
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className="text-ink">{children}</div>}
    </div>
  );
}

/** Explains an error and, where trying again could help, offers that. */
export function ErrorNotice({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  return (
    <Notice look="critical" title={error.message}>
      {error.status >= 500 && error.requestId && (
        <p className="text-sm">
          If this keeps happening, give support this reference: {error.requestId}
        </p>
      )}
      {onRetry && (
        <Button look="quiet" className="px-0" onClick={onRetry}>
          Try again
        </Button>
      )}
    </Notice>
  );
}

/** Grey bars shown while a list loads. */
export function Loading({ label, rows = 4 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden="true" className="h-16 animate-pulse rounded-lg bg-line/70" />
      ))}
    </div>
  );
}

/** Shown when a list has nothing in it. */
export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={`${CARD_STYLE} px-6 py-12 text-center`}>
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="mt-1 text-muted">{children}</div>}
    </div>
  );
}

/** Previous and next buttons. Hidden when everything fits on one page. */
export function Pager({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-4">
      <Button look="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </Button>
      <p className="text-muted">
        Page {page} of {pages}
      </p>
      <Button look="secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        Next
      </Button>
    </nav>
  );
}

/** A group of choices where one is always selected. */
export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="inline-flex flex-wrap rounded-md border border-control bg-surface p-0.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className="min-h-9.5 rounded px-3 font-medium text-ink transition-colors hover:bg-page aria-pressed:bg-brand aria-pressed:text-white"
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** One label and value in a list of details. */
export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-4 py-2 sm:grid-cols-[11rem_1fr]">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}
