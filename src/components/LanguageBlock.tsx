// Each language has one colour that means that language everywhere in the app.
// Shared by Chat, Translate and Live so a Luganda phrase always looks like Luganda.

export type LanguageKey = 'luganda' | 'swahili' | 'english';

// Finds the first known language named in text such as "Luganda and English".
export function languageKey(name: string | undefined | null): LanguageKey | null {
  if (!name) return null;
  const lower = name.toLowerCase();
  const found = (['luganda', 'swahili', 'english'] as const)
    .map((key) => ({ key, at: lower.indexOf(key) }))
    .filter((hit) => hit.at !== -1)
    .sort((a, b) => a.at - b.at)[0];
  return found ? found.key : null;
}

const TAG_CLASS: Record<LanguageKey, string> = {
  luganda: 'bg-luganda-soft text-luganda',
  swahili: 'bg-swahili-soft text-swahili',
  english: 'bg-english-soft text-english',
};

const RULE_CLASS: Record<LanguageKey, string> = {
  luganda: 'border-l-luganda',
  swahili: 'border-l-swahili',
  english: 'border-l-english',
};

export function languageRuleClass(name: string | undefined | null): string {
  const key = languageKey(name);
  return key ? RULE_CLASS[key] : 'border-l-line-strong';
}

export function LanguageTag({ language }: { language: string }) {
  const key = languageKey(language);
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold ${
        key ? TAG_CLASS[key] : 'bg-sunken text-ink-2'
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
  const isOutput = tone === 'translated';

  return (
    <div
      className={`flex min-h-[112px] flex-col gap-2.5 rounded-xl border-l-[3px] px-4 py-3.5 ${languageRuleClass(
        language,
      )} ${isOutput ? 'border border-line bg-surface' : 'bg-sunken'}`}
      style={isOutput ? { borderLeftWidth: 3 } : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="eyebrow">{label}</span>
        <LanguageTag language={language} />
      </div>
      <p
        className={
          text
            ? isOutput
              ? text.length > 140
                ? 'text-lg leading-relaxed text-ink'
                : 'font-display text-[1.3rem] leading-snug text-ink'
              : 'text-base leading-relaxed text-ink'
            : 'text-sm italic text-ink-3'
        }
      >
        {text || placeholder}
      </p>
    </div>
  );
}
