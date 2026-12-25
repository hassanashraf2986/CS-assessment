import type { FlagDirection, FlagLevel } from '@lrp/shared';

const STYLES: Record<FlagLevel, { label: string; style: string }> = {
  CRITICAL: { label: 'Critical', style: 'bg-critical text-white' },
  ABNORMAL: {
    label: 'Abnormal',
    style: 'bg-abnormal-soft text-abnormal ring-1 ring-abnormal ring-inset',
  },
  NORMAL: { label: 'Normal', style: 'bg-normal-soft text-normal' },
};

const ARROWS: Record<FlagDirection, string> = { HIGH: '↑', LOW: '↓' };

/** Shows a flag as words, an arrow and a colour, so that it never depends on colour alone. */
export function FlagBadge({
  level,
  direction,
}: {
  level: FlagLevel;
  direction: FlagDirection | null;
}) {
  const { label, style } = STYLES[level];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${style}`}
    >
      {direction && <span aria-hidden="true">{ARROWS[direction]}</span>}
      {label}
      {direction && (direction === 'HIGH' ? ' high' : ' low')}
    </span>
  );
}
