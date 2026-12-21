import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
  Flag,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BadTranslationReport,
  DomainOption,
  HistoryItem,
  LanguageName,
  TargetLanguageOption,
  TranslationResponse,
} from '../types';
import { translateText } from '../utils/api';
import { ConfidenceBadge } from './ConfidenceBadge';
import { ContextPicker } from './ContextPicker';
import { LanguageTag, languageRuleClass } from './LanguageBlock';

interface TranslatorViewProps {
  history: HistoryItem[];
  initialText?: string | null;
  onConsumeInitialText?: () => void;
  onTranslationSuccess: (item: HistoryItem) => void;
  onClearHistory: () => void;
  onSubmitReport: (report: BadTranslationReport) => void;
  onNavigateToReports: () => void;
}

const TARGET_OPTIONS: TargetLanguageOption[] = ['Auto', 'Luganda', 'Swahili', 'English'];

const QUICK_STARTERS: Array<{ label: string; text: string; domain: DomainOption }> = [
  {
    label: 'Market price (Luganda)',
    text: 'Kino kigula ssente mmeka? Nnyinza okukuwa UGX 5,000?',
    domain: 'Market',
  },
  {
    label: 'Clinic greeting (Swahili)',
    text: 'Shikamoo daktari, kichwa kinaniuma tangu asubuhi.',
    domain: 'Health',
  },
  {
    label: 'School timetable (English)',
    text: 'When does the mathematics exam start tomorrow morning?',
    domain: 'School',
  },
];

function isSupportedLanguage(val: string): val is LanguageName {
  return val === 'Luganda' || val === 'Swahili' || val === 'English';
}

export function TranslatorView({
  history,
  initialText,
  onConsumeInitialText,
  onTranslationSuccess,
  onClearHistory,
  onSubmitReport,
  onNavigateToReports,
}: TranslatorViewProps) {
  const [inputText, setInputText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState<TargetLanguageOption>('Auto');
  const [domain, setDomain] = useState<DomainOption>('General');
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('Translating…');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TranslationResponse | null>(null);
  const [lastInput, setLastInput] = useState('');
  const [lastDomain, setLastDomain] = useState<DomainOption>('General');

  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Report bad translation drawer state
  const [reportOpen, setReportOpen] = useState(false);
  const [suggestedFix, setSuggestedFix] = useState('');
  const [reportSavedMessage, setReportSavedMessage] = useState(false);

  useEffect(() => {
    if (!initialText) return;
    const text = initialText.trim();
    if (!text) return;
    setInputText(text);
    setTargetLanguage('Auto');
    setDomain('General');
    onConsumeInitialText?.();
    void handleTranslate(text, 'Auto');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialText]);

  async function handleTranslate(overrideText?: string, overrideTarget?: TargetLanguageOption) {
    const textToTranslate = (overrideText ?? inputText).trim();
    const effectiveTarget = overrideTarget ?? targetLanguage;

    if (!textToTranslate) {
      setError('Please enter a word, sentence, or phrase to translate.');
      return;
    }

    setLoading(true);
    setLoadingLabel('Translating…');
    setError(null);
    setReportOpen(false);
    setReportSavedMessage(false);
    setSuggestedFix('');

    try {
      const res = await translateText({
        text: textToTranslate,
        targetLanguage: effectiveTarget,
        domain,
        onStatus: (statusMsg) => setLoadingLabel(statusMsg),
      });

      setError(null);
      setResult(res);
      setLastInput(textToTranslate);
      setLastDomain(domain);

      const historyItem: HistoryItem = {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        input: textToTranslate,
        domain,
        requestedTarget: effectiveTarget,
        ...res,
      };
      onTranslationSuccess(historyItem);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong while translating.',
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSwapLanguages() {
    if (result && result.translation.trim().length > 0) {
      const previousDetected = result.detected_language;
      const swappedInput = result.translation;
      const nextTarget: TargetLanguageOption = isSupportedLanguage(previousDetected)
        ? previousDetected
        : 'Auto';

      setInputText(swappedInput);
      setTargetLanguage(nextTarget);
      setResult(null);
      setError(null);
      setReportOpen(false);
      setReportSavedMessage(false);
      return;
    }

    if (targetLanguage === 'Auto' || targetLanguage === 'Luganda') {
      setTargetLanguage('English');
    } else {
      setTargetLanguage('Luganda');
    }
  }

  async function handleCopy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard fallback ignored quietly
    }
  }

  function handleSaveReport(e: React.FormEvent) {
    e.preventDefault();
    if (!result || !suggestedFix.trim()) return;

    const report: BadTranslationReport = {
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      input: lastInput || inputText.trim(),
      output: result.translation,
      suggestedFix: suggestedFix.trim(),
      languagePair: `${result.detected_language} → ${result.target_language}`,
      domain: lastDomain,
      model_used: result.model_used,
    };

    onSubmitReport(report);
    setSuggestedFix('');
    setReportOpen(false);
    setReportSavedMessage(true);
  }

  function handleRestoreHistory(item: HistoryItem) {
    setInputText(item.input);
    setDomain(item.domain);
    setTargetLanguage(item.requestedTarget);
    setLastInput(item.input);
    setLastDomain(item.domain);
    setResult({
      detected_language: item.detected_language,
      target_language: item.target_language,
      translation: item.translation,
      confidence: item.confidence,
      notes: item.notes,
      model_used: item.model_used,
    });
    setError(null);
    setReportOpen(false);
    setReportSavedMessage(false);
  }

  const detected = result?.detected_language;
  const canSwap = Boolean(result && result.translation.trim());

  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[2rem] sm:text-[2.4rem]">Translate</h1>
          <p className="mt-1 text-ink-2">
            Between Luganda, Swahili and English. I detect the language you type.
          </p>
        </div>
        <ContextPicker value={domain} onChange={setDomain} id="translate-context" />
      </div>

      <section className="card overflow-hidden" aria-label="Translator">
        {/* Language bar */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center border-b border-line">
          <div className="flex min-h-[56px] items-center gap-2 px-4 sm:px-5">
            <span className="text-sm text-ink-2">From</span>
            {detected ? (
              <LanguageTag language={detected} />
            ) : (
              <span className="whitespace-nowrap text-sm font-semibold text-ink">
                Detect<span className="hidden sm:inline"> language</span>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleSwapLanguages}
            disabled={!canSwap && targetLanguage === 'Auto'}
            title="Swap: translate the result back"
            aria-label="Swap languages"
            className="btn btn-ghost !min-h-[40px] !w-10 !rounded-full !px-0"
          >
            <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="flex min-h-[56px] items-center justify-end gap-2 px-4 sm:justify-start sm:px-5">
            <label htmlFor="target-language" className="text-sm text-ink-2">
              Into
            </label>
            <select
              id="target-language"
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value as TargetLanguageOption)}
              className="min-h-[40px] rounded-lg bg-transparent py-1 pl-2 text-sm font-semibold text-ink hover:bg-sunken focus:outline-none"
            >
              {TARGET_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === 'Auto' ? 'Best match' : opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Two panes: what you wrote, and the translation. Each keeps its own language. */}
        <div className="grid grid-cols-1 md:grid-cols-2">
          <div className="relative flex min-h-[240px] flex-col border-b border-line md:border-b-0 md:border-r">
            <label htmlFor="source-text" className="sr-only">
              Text to translate
            </label>
            <textarea
              id="source-text"
              maxLength={2000}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleTranslate();
                }
              }}
              placeholder="Type or paste a word, a sentence or a message"
              className="min-h-[180px] flex-1 resize-none bg-transparent px-4 pb-2 pt-4 text-xl leading-relaxed text-ink focus:outline-none sm:px-5"
            />
            <div className="flex items-center justify-between gap-3 px-4 pb-3 sm:px-5">
              <span className="font-mono text-xs text-ink-3">{inputText.length} / 2000</span>
              {inputText.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setInputText('');
                    setError(null);
                  }}
                  className="btn btn-ghost !min-h-[36px] !px-2.5 !text-xs"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear
                </button>
              )}
            </div>
          </div>

          <div
            className={`flex min-h-[240px] flex-col bg-sunken/50 ${
              result ? `border-l-[3px] md:border-l-[3px] ${languageRuleClass(result.target_language)}` : ''
            }`}
            aria-live="polite"
          >
            {loading ? (
              <div className="flex flex-1 items-center gap-3 px-5 py-4 text-ink-2">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>{loadingLabel}</span>
              </div>
            ) : result ? (
              <div className="mr-rise flex flex-1 flex-col px-4 pb-3 pt-4 sm:px-5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <LanguageTag language={result.target_language} />
                  <ConfidenceBadge level={result.confidence} />
                </div>
                <p
                  className={
                    result.translation.length > 140
                      ? 'text-lg leading-relaxed text-ink'
                      : 'font-display text-[1.6rem] leading-snug text-ink'
                  }
                >
                  {result.translation}
                </p>
                <div className="mt-auto flex flex-wrap items-center gap-1 pt-4">
                  <button
                    type="button"
                    onClick={() => void handleCopy(result.translation, 'current')}
                    className="btn btn-ghost !min-h-[38px] !px-2.5 !text-[0.8125rem]"
                  >
                    {copiedId === 'current' ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                    {copiedId === 'current' ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportOpen((prev) => !prev);
                      setReportSavedMessage(false);
                    }}
                    aria-expanded={reportOpen}
                    className="btn btn-ghost !min-h-[38px] !px-2.5 !text-[0.8125rem]"
                  >
                    <Flag className="h-4 w-4" aria-hidden="true" />
                    Suggest a better translation
                  </button>
                </div>
              </div>
            ) : (
              <p className="flex-1 px-4 pt-4 text-xl text-ink-3 sm:px-5">Translation</p>
            )}
          </div>
        </div>
      </section>

      {/* Action row */}
      <div className="mt-4 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="text-ink-3">Try</span>
          {QUICK_STARTERS.map((starter) => (
            <button
              key={starter.label}
              type="button"
              onClick={() => {
                setInputText(starter.text);
                setDomain(starter.domain);
                setTargetLanguage('Auto');
                setError(null);
              }}
              className="min-h-[36px] text-ink-2 underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-ink"
            >
              {starter.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-ink-3 lg:inline">Ctrl + Enter</span>
          <button
            type="button"
            disabled={loading || !inputText.trim()}
            onClick={() => void handleTranslate()}
            className="btn btn-primary w-full !min-h-[48px] !px-7 !text-base sm:w-auto"
          >
            {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : null}
            {loading ? loadingLabel : 'Translate'}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="leading-relaxed">{error}</p>
          {inputText.trim().length > 0 && (
            <button type="button" onClick={() => void handleTranslate()} className="btn btn-quiet !min-h-[40px] shrink-0">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Try again
            </button>
          )}
        </div>
      )}

      {result && (
        <div className="mt-6 grid gap-6 md:grid-cols-[1fr_auto]">
          <div>
            <p className="eyebrow">Notes</p>
            <p className="mt-1.5 max-w-2xl leading-relaxed text-ink-2">
              {result.notes && result.notes.trim().length > 0
                ? result.notes
                : 'Nothing ambiguous here, and no special respect forms to watch for.'}
            </p>
          </div>
          {result.model_used && (
            <p className="font-mono text-[11px] text-ink-3 md:pt-6">{result.model_used}</p>
          )}
        </div>
      )}

      {reportSavedMessage && (
        <p className="mt-4 text-sm text-ink-2">
          Thank you, your correction is saved.{' '}
          <button type="button" onClick={onNavigateToReports} className="font-semibold text-ink underline underline-offset-4">
            See saved reports
          </button>
        </p>
      )}

      {result && reportOpen && (
        <form onSubmit={handleSaveReport} className="card mr-rise mt-4 space-y-3 p-4 sm:p-5">
          <label htmlFor="better-translation-input" className="block font-semibold">
            How would a native speaker say it in {result.target_language}?
          </label>
          <textarea
            id="better-translation-input"
            rows={2}
            required
            value={suggestedFix}
            onChange={(e) => setSuggestedFix(e.target.value)}
            placeholder="Write the natural way to say it"
            className="field resize-y"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className="btn btn-primary !min-h-[40px]">
              Save correction
            </button>
            <button type="button" onClick={() => setReportOpen(false)} className="btn btn-ghost !min-h-[40px]">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Recent translations */}
      <section className="mt-12" aria-label="Recent translations">
        <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
          <h2 className="text-xl">Recent</h2>
          {history.length > 0 && (
            <button type="button" onClick={onClearHistory} className="btn btn-ghost !min-h-[36px] !px-2.5 !text-xs">
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear all
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <p className="py-6 text-ink-3">
            Your last 10 translations stay here in this browser, so you can find them again at the
            market or the clinic.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {history.map((item) => (
              <li key={item.id} className="flex items-start gap-2 py-1">
                <button
                  type="button"
                  onClick={() => handleRestoreHistory(item)}
                  className="group grid min-h-[56px] flex-1 grid-cols-1 gap-x-6 gap-y-1 rounded-lg px-1 py-3 text-left hover:bg-sunken sm:grid-cols-2 sm:px-3"
                >
                  <span className="text-ink-2">
                    <span className="mr-2 align-middle">
                      <LanguageTag language={item.detected_language} />
                    </span>
                    <span className="line-clamp-2">{item.input}</span>
                  </span>
                  <span className="font-medium text-ink">
                    <span className="mr-2 align-middle">
                      <LanguageTag language={item.target_language} />
                    </span>
                    <span className="line-clamp-2">{item.translation}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy(item.translation, item.id)}
                  aria-label={`Copy translation: ${item.translation}`}
                  className="btn btn-ghost mt-2 !min-h-[40px] !w-10 shrink-0 !px-0"
                >
                  {copiedId === item.id ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
