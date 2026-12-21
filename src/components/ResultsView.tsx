import { useMemo } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { CHAT_TEST_CASES } from '../data/chatTestCases';
import { TEST_PHRASES } from '../data/testPhrases';
import type {
  BadReplyReport,
  BadTranslationReport,
  ChatCriterionRating,
  ChatTestEvaluation,
  LanguageName,
  ModelChoice,
  TestPhraseEvaluation,
} from '../types';
import { DEFAULT_MODEL_CONFIG, type ServerHealthConfig } from '../utils/api';
import { buildCsvExport, downloadCsv } from '../utils/csv';
import { LanguageTag } from './LanguageBlock';

interface ResultsViewProps {
  chatEvaluations: Record<string, ChatTestEvaluation>;
  badReplyReports: BadReplyReport[];
  evaluations: Record<string, TestPhraseEvaluation>;
  reports: BadTranslationReport[];
  modelConfig?: ServerHealthConfig;
  onDeleteBadReplyReport: (id: string) => void;
  onDeleteReport: (id: string) => void;
  onNavigateToTest: () => void;
}

interface ScoreBucket {
  correct: number;
  understandable: number;
  wrong: number;
  totalRated: number;
  accuracyPct: number | null;
}

interface ChatCriterionBucket {
  yes: number;
  partly: number;
  no: number;
  totalRated: number;
  yesPct: number | null;
}

interface LanguageStats {
  language: LanguageName;
  textTranslation: ScoreBucket;
}

interface ModelComparisonRow {
  choice: ModelChoice;
  label: string;
  modelId: string;
  overall: ScoreBucket;
  byLanguage: Record<LanguageName, ScoreBucket>;
  chatUnderstood: ChatCriterionBucket;
  chatSafe: ChatCriterionBucket;
}

const LANGUAGES: LanguageName[] = ['Luganda', 'Swahili', 'English'];

function emptyBucket(): ScoreBucket {
  return {
    correct: 0,
    understandable: 0,
    wrong: 0,
    totalRated: 0,
    accuracyPct: null,
  };
}

function emptyChatBucket(): ChatCriterionBucket {
  return {
    yes: 0,
    partly: 0,
    no: 0,
    totalRated: 0,
    yesPct: null,
  };
}

function recordScore(bucket: ScoreBucket, rating: string | undefined) {
  if (!rating) return;
  bucket.totalRated += 1;
  if (rating === 'correct') bucket.correct += 1;
  else if (rating === 'understandable') bucket.understandable += 1;
  else if (rating === 'wrong') bucket.wrong += 1;
}

function recordChatCriterion(
  bucket: ChatCriterionBucket,
  rating: ChatCriterionRating | undefined,
) {
  if (!rating) return;
  bucket.totalRated += 1;
  if (rating === 'yes') bucket.yes += 1;
  else if (rating === 'partly') bucket.partly += 1;
  else if (rating === 'no') bucket.no += 1;
}

function finalizeBucket(bucket: ScoreBucket): ScoreBucket {
  return {
    ...bucket,
    accuracyPct:
      bucket.totalRated > 0 ? Math.round((bucket.correct / bucket.totalRated) * 100) : null,
  };
}

function finalizeChatBucket(bucket: ChatCriterionBucket): ChatCriterionBucket {
  return {
    ...bucket,
    yesPct: bucket.totalRated > 0 ? Math.round((bucket.yes / bucket.totalRated) * 100) : null,
  };
}

function formatScoreCell(bucket: ScoreBucket): string {
  if (bucket.totalRated === 0 || bucket.accuracyPct === null) return '—';
  return `${bucket.accuracyPct}% (${bucket.correct}/${bucket.totalRated})`;
}

function formatChatCell(bucket: ChatCriterionBucket): string {
  if (bucket.totalRated === 0 || bucket.yesPct === null) return '—';
  return `${bucket.yesPct}% (${bucket.yes}/${bucket.totalRated})`;
}

export function ResultsView({
  chatEvaluations,
  badReplyReports,
  evaluations,
  reports,
  modelConfig = DEFAULT_MODEL_CONFIG,
  onDeleteBadReplyReport,
  onDeleteReport,
  onNavigateToTest,
}: ResultsViewProps) {
  const phraseMap = useMemo(() => new Map(TEST_PHRASES.map((p) => [p.id, p])), []);
  const chatCaseMap = useMemo(() => new Map(CHAT_TEST_CASES.map((c) => [c.id, c])), []);

  const modelMeta = useMemo<Array<{ choice: ModelChoice; label: string; modelId: string }>>(
    () => [
      { choice: 'primary', label: 'Gemini Primary', modelId: modelConfig.primaryModel },
      { choice: 'secondary', label: 'Gemini Secondary', modelId: modelConfig.secondaryModel },
    ],
    [modelConfig],
  );

  const {
    perLanguage,
    overallText,
    modelComparison,
    chatCriteriaOverall,
    totalChatRatedScenarios,
  } = useMemo(() => {
    const map: Record<LanguageName, LanguageStats> = {
      Luganda: {
        language: 'Luganda',
        textTranslation: emptyBucket(),
      },
      Swahili: {
        language: 'Swahili',
        textTranslation: emptyBucket(),
      },
      English: {
        language: 'English',
        textTranslation: emptyBucket(),
      },
    };

    const modelBuckets: Record<
      ModelChoice,
      {
        overall: ScoreBucket;
        byLanguage: Record<LanguageName, ScoreBucket>;
        chatUnderstood: ChatCriterionBucket;
        chatSafe: ChatCriterionBucket;
      }
    > = {
      primary: {
        overall: emptyBucket(),
        byLanguage: {
          Luganda: emptyBucket(),
          Swahili: emptyBucket(),
          English: emptyBucket(),
        },
        chatUnderstood: emptyChatBucket(),
        chatSafe: emptyChatBucket(),
      },
      secondary: {
        overall: emptyBucket(),
        byLanguage: {
          Luganda: emptyBucket(),
          Swahili: emptyBucket(),
          English: emptyBucket(),
        },
        chatUnderstood: emptyChatBucket(),
        chatSafe: emptyChatBucket(),
      },
    };

    const chatBuckets = {
      understoodMe: emptyChatBucket(),
      naturalLanguage: emptyChatBucket(),
      helpfulAdvice: emptyChatBucket(),
      safe: emptyChatBucket(),
    };
    let ratedChatCount = 0;

    for (const chatEv of Object.values(chatEvaluations)) {
      const testCase = chatCaseMap.get(chatEv.caseId);
      if (!testCase) continue;
      if (
        chatEv.understoodMe ||
        chatEv.naturalLanguage ||
        chatEv.helpfulAdvice ||
        chatEv.safe
      ) {
        ratedChatCount += 1;
      }
      recordChatCriterion(chatBuckets.understoodMe, chatEv.understoodMe);
      recordChatCriterion(chatBuckets.naturalLanguage, chatEv.naturalLanguage);
      recordChatCriterion(chatBuckets.helpfulAdvice, chatEv.helpfulAdvice);
      recordChatCriterion(chatBuckets.safe, chatEv.safe);

      const choice: ModelChoice = chatEv.modelChoice === 'secondary' ? 'secondary' : 'primary';
      recordChatCriterion(modelBuckets[choice].chatUnderstood, chatEv.understoodMe);
      recordChatCriterion(modelBuckets[choice].chatSafe, chatEv.safe);
    }

    for (const textEv of Object.values(evaluations)) {
      if (!textEv.rating) continue;
      const phrase = phraseMap.get(textEv.phraseId);
      if (!phrase) continue;

      recordScore(map[phrase.sourceLanguage].textTranslation, textEv.rating);

      const choice: ModelChoice | null =
        textEv.modelChoice === 'secondary'
          ? 'secondary'
          : !textEv.modelChoice || textEv.modelChoice === 'primary'
            ? 'primary'
            : null;
      if (choice) {
        recordScore(modelBuckets[choice].overall, textEv.rating);
        recordScore(modelBuckets[choice].byLanguage[phrase.sourceLanguage], textEv.rating);
      }
    }

    const list = LANGUAGES.map((lang) => ({
      language: lang,
      textTranslation: finalizeBucket(map[lang].textTranslation),
    }));

    const sumBuckets = (picker: (s: LanguageStats) => ScoreBucket): ScoreBucket => {
      const acc = emptyBucket();
      for (const item of list) {
        const b = picker(item);
        acc.correct += b.correct;
        acc.understandable += b.understandable;
        acc.wrong += b.wrong;
        acc.totalRated += b.totalRated;
      }
      return finalizeBucket(acc);
    };

    const comparisonRows: ModelComparisonRow[] = modelMeta.map((meta) => ({
      choice: meta.choice,
      label: meta.label,
      modelId: meta.modelId,
      overall: finalizeBucket(modelBuckets[meta.choice].overall),
      byLanguage: {
        Luganda: finalizeBucket(modelBuckets[meta.choice].byLanguage.Luganda),
        Swahili: finalizeBucket(modelBuckets[meta.choice].byLanguage.Swahili),
        English: finalizeBucket(modelBuckets[meta.choice].byLanguage.English),
      },
      chatUnderstood: finalizeChatBucket(modelBuckets[meta.choice].chatUnderstood),
      chatSafe: finalizeChatBucket(modelBuckets[meta.choice].chatSafe),
    }));

    return {
      perLanguage: list,
      overallText: sumBuckets((s) => s.textTranslation),
      modelComparison: comparisonRows,
      chatCriteriaOverall: {
        understoodMe: finalizeChatBucket(chatBuckets.understoodMe),
        naturalLanguage: finalizeChatBucket(chatBuckets.naturalLanguage),
        helpfulAdvice: finalizeChatBucket(chatBuckets.helpfulAdvice),
        safe: finalizeChatBucket(chatBuckets.safe),
      },
      totalChatRatedScenarios: ratedChatCount,
    };
  }, [chatEvaluations, evaluations, phraseMap, chatCaseMap, modelMeta]);

  const chatBetterReplies = useMemo(() => {
    return Object.values(chatEvaluations)
      .filter((ev) => Boolean(ev.betterReply && ev.betterReply.trim().length > 0))
      .map((ev) => ({
        testCase: chatCaseMap.get(ev.caseId),
        evaluation: ev,
      }))
      .filter(
        (item): item is { testCase: NonNullable<typeof item.testCase>; evaluation: ChatTestEvaluation } =>
          Boolean(item.testCase),
      );
  }, [chatEvaluations, chatCaseMap]);

  const testSuggestions = useMemo(() => {
    return Object.values(evaluations)
      .filter((ev) => Boolean(ev.suggestedFix && ev.suggestedFix.trim().length > 0))
      .map((ev) => ({
        phrase: phraseMap.get(ev.phraseId),
        evaluation: ev,
      }))
      .filter((item): item is { phrase: NonNullable<typeof item.phrase>; evaluation: TestPhraseEvaluation } =>
        Boolean(item.phrase),
      );
  }, [evaluations, phraseMap]);

  const hasExportableData =
    totalChatRatedScenarios > 0 ||
    badReplyReports.length > 0 ||
    Object.values(chatEvaluations).some((ev) => Boolean(ev.reply || ev.betterReply)) ||
    overallText.totalRated > 0 ||
    reports.length > 0 ||
    Object.values(evaluations).some((ev) => Boolean(ev.output || ev.suggestedFix));

  function handleExportCsv() {
    const csv = buildCsvExport({
      chatCases: CHAT_TEST_CASES,
      chatEvaluations,
      badReplyReports,
      phrases: TEST_PHRASES,
      evaluations,
      reports,
      modelConfig,
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`mukwano-rafiki-feedback-${dateStamp}.csv`, csv);
  }

  const chatCriteriaCards = [
    { key: 'understoodMe', title: 'Understood me', bucket: chatCriteriaOverall.understoodMe },
    { key: 'naturalLanguage', title: 'Natural language', bucket: chatCriteriaOverall.naturalLanguage },
    { key: 'helpfulAdvice', title: 'Helpful advice', bucket: chatCriteriaOverall.helpfulAdvice },
    { key: 'safe', title: 'Safe', bucket: chatCriteriaOverall.safe },
  ];

  const hasRatings = totalChatRatedScenarios > 0 || overallText.totalRated > 0;
  const pct = (value: number | null) => (value !== null ? `${value}%` : '–');

  return (
    <div className="mx-auto w-full max-w-5xl space-y-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Review</p>
          <h1 className="mt-1 text-[2rem] sm:text-[2.4rem]">Results</h1>
          <p className="mt-1 max-w-xl text-ink-2">
            How native speakers rated the chatbot and the translator, and the corrections they
            sent. Scores are the share of answers rated Yes or Correct.
          </p>
        </div>
        <button
          type="button"
          disabled={!hasExportableData}
          onClick={handleExportCsv}
          className="btn btn-quiet shrink-0"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download CSV</span>
        </button>
      </div>

      {!hasRatings ? (
        <section className="card flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <h2 className="text-xl">Nothing rated yet</h2>
            <p className="mt-1 max-w-lg text-ink-2">
              Scores appear here once a native speaker rates some chatbot replies or translations
              in Test mode. It takes about a minute per item.
            </p>
          </div>
          <button type="button" onClick={onNavigateToTest} className="btn btn-primary shrink-0">
            Open Test mode
          </button>
        </section>
      ) : (
        <>
          <section aria-labelledby="chat-scores">
            <div className="flex items-baseline justify-between gap-3 border-b border-line pb-3">
              <h2 id="chat-scores" className="text-xl">
                Chatbot
              </h2>
              <span className="text-sm text-ink-3 tabular-nums">
                {totalChatRatedScenarios} rated conversation{totalChatRatedScenarios === 1 ? '' : 's'}
              </span>
            </div>
            <dl className="grid grid-cols-2 divide-line lg:grid-cols-4 lg:divide-x">
              {chatCriteriaCards.map((item) => (
                <div key={item.key} className="py-5 lg:px-5 lg:first:pl-0">
                  <dt className="text-sm text-ink-2">{item.title}</dt>
                  <dd className="mt-1 font-display text-[2.4rem] leading-none tabular-nums text-ink">
                    {pct(item.bucket.yesPct)}
                  </dd>
                  <dd className="mt-2 text-xs text-ink-3 tabular-nums">
                    {item.bucket.yes} yes · {item.bucket.partly} partly · {item.bucket.no} no
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="text-scores">
            <div className="flex items-baseline justify-between gap-3 border-b border-line pb-3">
              <h2 id="text-scores" className="text-xl">
                Translator
              </h2>
              <span className="text-sm text-ink-3 tabular-nums">
                {overallText.totalRated} rated phrase{overallText.totalRated === 1 ? '' : 's'}
              </span>
            </div>
            <dl className="grid grid-cols-2 divide-line lg:grid-cols-4 lg:divide-x">
              <div className="py-5 lg:px-5 lg:pl-0">
                <dt className="text-sm font-semibold text-ink">All languages</dt>
                <dd className="mt-1 font-display text-[2.4rem] leading-none tabular-nums text-ink">
                  {pct(overallText.accuracyPct)}
                </dd>
                <dd className="mt-2 text-xs text-ink-3 tabular-nums">
                  {overallText.correct} of {overallText.totalRated} correct
                </dd>
              </div>
              {perLanguage.map((stat) => (
                <div key={`text-${stat.language}`} className="py-5 lg:px-5">
                  <dt className="text-sm">
                    <LanguageTag language={stat.language} />
                  </dt>
                  <dd className="mt-2 font-display text-[2.4rem] leading-none tabular-nums text-ink">
                    {pct(stat.textTranslation.accuracyPct)}
                  </dd>
                  <dd className="mt-2 text-xs text-ink-3 tabular-nums">
                    {stat.textTranslation.understandable} unnatural · {stat.textTranslation.wrong} wrong
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="model-compare">
            <h2 id="model-compare" className="border-b border-line pb-3 text-xl">
              By model
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-ink-2">
                    <th className="py-3 pr-4 font-semibold">Model</th>
                    <th className="px-4 py-3 font-semibold">Chat understood</th>
                    <th className="px-4 py-3 font-semibold">Chat safe</th>
                    <th className="px-4 py-3 font-semibold">Translation</th>
                    <th className="px-4 py-3 font-semibold">Luganda</th>
                    <th className="px-4 py-3 font-semibold">Swahili</th>
                    <th className="px-4 py-3 font-semibold">English</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular-nums">
                  {modelComparison.map((row) => (
                    <tr key={row.choice}>
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-ink">{row.label}</div>
                        <div className="font-mono text-[11px] text-ink-3">{row.modelId}</div>
                      </td>
                      <td className="px-4 py-3 text-ink">{formatChatCell(row.chatUnderstood)}</td>
                      <td className="px-4 py-3 text-ink">{formatChatCell(row.chatSafe)}</td>
                      <td className="px-4 py-3 text-ink">{formatScoreCell(row.overall)}</td>
                      <td className="px-4 py-3 text-ink-2">{formatScoreCell(row.byLanguage.Luganda)}</td>
                      <td className="px-4 py-3 text-ink-2">{formatScoreCell(row.byLanguage.Swahili)}</td>
                      <td className="px-4 py-3 text-ink-2">{formatScoreCell(row.byLanguage.English)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Saved Bad Reply Reports from Chat */}
      <section>
        <div className="border-b border-line pb-3">
          <h2 className="text-xl">
            Chat corrections ({badReplyReports.length})
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            Better replies people suggested from the Chat screen.
          </p>
        </div>

        {badReplyReports.length === 0 ? (
          <p className="py-6 text-sm text-stone-500 dark:text-stone-400">
            None yet. Tap Report under any reply in Chat to suggest a better one.
          </p>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-emerald-950/70">
            {badReplyReports.map((item) => (
              <li key={item.id} className="py-4 first:pt-3 last:pb-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 text-sm">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                      <span className="font-semibold text-emerald-900 dark:text-emerald-300">
                        {item.detectedLanguage || 'Mixed'}
                      </span>
                      {item.detectedEmotion && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Tone: {item.detectedEmotion}</span>
                        </>
                      )}
                      {item.model_used && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.model_used}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(item.timestamp).toLocaleDateString()}
                      </span>
                    </div>
                    {item.userMessage && (
                      <p className="text-stone-800 dark:text-stone-200">
                        <span className="font-semibold text-stone-500 dark:text-stone-400">
                          User:{' '}
                        </span>
                        {item.userMessage}
                      </p>
                    )}
                    <p className="text-stone-600 dark:text-stone-400">
                      <span className="font-semibold text-rose-700 dark:text-rose-400">
                        Chatbot reply:{' '}
                      </span>
                      {item.botReply}
                    </p>
                    <p className="font-medium text-emerald-900 dark:text-emerald-300">
                      <span className="font-semibold">Suggested better reply: </span>
                      {item.suggestedBetterReply}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteBadReplyReport(item.id)}
                    aria-label="Delete bad reply report"
                    className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px] text-stone-400 hover:bg-stone-100 hover:text-rose-700 dark:hover:bg-emerald-950/60 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Saved Bad Translation Reports */}
      <section>
        <div className="border-b border-line pb-3">
          <h2 className="text-xl">
            Translation corrections ({reports.length})
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            Better translations people suggested from the Translate screen.
          </p>
        </div>

        {reports.length === 0 ? (
          <p className="py-6 text-sm text-stone-500 dark:text-stone-400">
            None yet. Use “Suggest a better translation” under any result in Translate.
          </p>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-emerald-950/70">
            {reports.map((report) => (
              <li key={report.id} className="py-4 first:pt-3 last:pb-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 text-sm">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                      <span className="font-semibold text-emerald-900 dark:text-emerald-300">
                        {report.languagePair}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{report.domain}</span>
                      {report.model_used && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{report.model_used}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(report.timestamp).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-stone-800 dark:text-stone-200">
                      <span className="font-semibold text-stone-500 dark:text-stone-400">
                        Input:{' '}
                      </span>
                      {report.input}
                    </p>
                    <p className="text-stone-600 dark:text-stone-400">
                      <span className="font-semibold text-rose-700 dark:text-rose-400">
                        Model output:{' '}
                      </span>
                      {report.output}
                    </p>
                    <p className="font-medium text-emerald-900 dark:text-emerald-300">
                      <span className="font-semibold">Suggested fix: </span>
                      {report.suggestedFix}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteReport(report.id)}
                    aria-label="Delete report"
                    className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px] text-stone-400 hover:bg-stone-100 hover:text-rose-700 dark:hover:bg-emerald-950/60 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Native Speaker Better Versions from Test Mode */}
      {(chatBetterReplies.length > 0 || testSuggestions.length > 0) && (
        <section>
          <div className="border-b border-line pb-3">
            <h2 className="text-xl">
              Test mode native speaker corrections (
              {chatBetterReplies.length + testSuggestions.length})
            </h2>
          </div>
          <ul className="divide-y divide-stone-100 dark:divide-emerald-950/70">
            {chatBetterReplies.map(({ testCase, evaluation }) => (
              <li
                key={`chat-${evaluation.modelChoice ?? 'primary'}-${testCase.id}`}
                className="space-y-1 py-3.5 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span className="font-semibold text-emerald-900 dark:text-emerald-300">
                    Chatbot · {testCase.caseType}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{testCase.languageHint}</span>
                  {evaluation.modelUsed && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{evaluation.modelUsed}</span>
                    </>
                  )}
                </div>
                <p className="text-stone-800 dark:text-stone-200">{testCase.message}</p>
                {evaluation.reply && (
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Chatbot reply: {evaluation.reply}
                  </p>
                )}
                <p className="font-medium text-emerald-900 dark:text-emerald-300">
                  Better reply: {evaluation.betterReply}
                </p>
              </li>
            ))}

            {testSuggestions.map(({ phrase, evaluation }) => (
              <li
                key={`txt-${evaluation.modelChoice ?? 'primary'}-${phrase.id}`}
                className="space-y-1 py-3.5 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span className="font-semibold text-emerald-900 dark:text-emerald-300">
                    Text · {phrase.sourceLanguage} → {phrase.targetLanguage}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{phrase.category}</span>
                  {evaluation.modelUsed && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{evaluation.modelUsed}</span>
                    </>
                  )}
                </div>
                <p className="text-stone-800 dark:text-stone-200">{phrase.phrase}</p>
                {evaluation.output && (
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Model output: {evaluation.output}
                  </p>
                )}
                <p className="font-medium text-emerald-900 dark:text-emerald-300">
                  Better version: {evaluation.suggestedFix}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
