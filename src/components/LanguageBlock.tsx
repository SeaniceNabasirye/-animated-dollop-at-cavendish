// Shared by the Live and Translator views so each language is shown in its own labelled box.

// Each language gets its own colour so the two blocks are easy to tell apart.
const LANGUAGE_STYLE: Record<string, string> = {
  Luganda: 'bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200',
  Swahili: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
  English: 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200',
  Auto: 'bg-stone-200 text-stone-800 dark:bg-stone-800 dark:text-stone-200',
};

export function LanguageTag({ language }: { language: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        LANGUAGE_STYLE[language] ?? LANGUAGE_STYLE.Auto
      }`}
    >
      {language}
    </span>
  );
}

export function TranscriptBlock({
  label,
  language,
  text,
  tone,
  placeholder,
}: {
  label: string;
  language: string;
  text: string;
  tone: 'heard' | 'translated';
  placeholder: string;
}) {
  const toneClass =
    tone === 'heard'
      ? 'border-stone-200 bg-[#FAF9F5] dark:border-emerald-950/80 dark:bg-[#0D1310]'
      : 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/60 dark:bg-emerald-950/30';

  return (
    <div className={`flex min-h-[112px] flex-col gap-2 rounded-xl border p-3.5 ${toneClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
          {label}
        </span>
        <LanguageTag language={language} />
      </div>
      <p
        className={`text-base leading-relaxed ${
          text
            ? 'text-stone-900 dark:text-stone-100'
            : 'italic text-stone-400 dark:text-stone-500'
        }`}
      >
        {text || placeholder}
      </p>
    </div>
  );
}
