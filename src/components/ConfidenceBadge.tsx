import type { ConfidenceLevel } from '../types';

interface ConfidenceBadgeProps {
  level: ConfidenceLevel;
}

const COPY: Record<ConfidenceLevel, { label: string; dot: string; text: string }> = {
  high: { label: 'Confident', dot: 'bg-emerald-600', text: 'text-ink-2' },
  medium: { label: 'Fairly sure', dot: 'bg-amber-500', text: 'text-ink-2' },
  low: { label: 'Not sure, check with a native speaker', dot: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-300 font-semibold' },
};

export function ConfidenceBadge({ level }: ConfidenceBadgeProps) {
  const c = COPY[level];
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 text-xs ${c.text}`}>
      <span className={`h-2 w-2 rounded-full ${c.dot}`} aria-hidden="true" />
      {c.label}
    </span>
  );
}
