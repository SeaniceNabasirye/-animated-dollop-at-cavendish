import type { DomainOption } from '../types';

const OPTIONS: Array<{ value: DomainOption; hint: string }> = [
  { value: 'General', hint: 'Everyday words' },
  { value: 'Health', hint: 'Clinic and body words' },
  { value: 'Market', hint: 'Prices, money, buying' },
  { value: 'School', hint: 'Lessons and exams' },
];

// One choice from four, shown as a segmented control so every option is visible at once.
export function ContextPicker({
  value,
  onChange,
  disabled = false,
  id = 'context',
}: {
  value: DomainOption;
  onChange: (next: DomainOption) => void;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <div role="radiogroup" aria-labelledby={`${id}-label`} className="flex flex-wrap items-center gap-2">
      <span id={`${id}-label`} className="mr-1 text-sm font-semibold text-ink">
        Context
      </span>
      <div className="inline-flex flex-wrap rounded-xl border border-line bg-sunken p-1">
        {OPTIONS.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              title={opt.hint}
              disabled={disabled}
              onClick={() => onChange(opt.value)}
              className={`min-h-[36px] rounded-lg px-3.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
                active ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(33,28,22,0.12)]' : 'text-ink-2 hover:text-ink'
              }`}
            >
              {opt.value}
            </button>
          );
        })}
      </div>
    </div>
  );
}
