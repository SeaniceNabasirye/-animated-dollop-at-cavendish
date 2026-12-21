import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eraser,
  Flag,
  HelpCircle,
  Languages,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BadReplyReport,
  ChatMessage,
  LanguageName,
  ProfileAgeGroup,
  ProfileInterest,
  UserProfile,
} from '../types';
import { sendChatMessage } from '../utils/api';
import { LanguageTag, languageRuleClass } from './LanguageBlock';

interface ChatViewProps {
  profile: UserProfile;
  messages: ChatMessage[];
  onSaveProfile: (profile: UserProfile) => void;
  onAddMessages: (newMessages: ChatMessage[]) => void;
  onNewConversation: () => void;
  onClearPersonalData: () => void;
  onSubmitBadReplyReport: (report: BadReplyReport) => void;
  onTranslateReply: (text: string) => void;
  onNavigateToResults: () => void;
}

const LANGUAGE_OPTIONS: Array<{ value: '' | LanguageName; label: string }> = [
  { value: '', label: 'Match what I type' },
  { value: 'Luganda', label: 'Luganda' },
  { value: 'Swahili', label: 'Swahili' },
  { value: 'English', label: 'English' },
];

const AGE_GROUPS: Array<{ value: ProfileAgeGroup; label: string }> = [
  { value: 'Youth (Under 18)', label: 'Under 18' },
  { value: 'Young adult (18–30)', label: '18–30' },
  { value: 'Adult (31–55)', label: '31–55' },
  { value: 'Elder (55+)', label: '55+' },
];

const INTEREST_OPTIONS: Array<{ value: ProfileInterest; label: string }> = [
  { value: 'Health', label: 'Health' },
  { value: 'School', label: 'School' },
  { value: 'Farming', label: 'Farming' },
  { value: 'Business/Money', label: 'Business / Money' },
];

const STARTERS_BY_INTEREST: Record<string, Array<{ label: string; text: string }>> = {
  Health: [
    {
      label: 'Mixed health worry',
      text: 'Nina headache since jana na nina work leo ku market.',
    },
    {
      label: 'Child fever (Luganda)',
      text: 'Omwana wange alina omusujja okuva akawungeezi, nkole ki?',
    },
    {
      label: 'Feeling stressed',
      text: 'Nimechoka sana na akili yangu ina wasiwasi mwingi siku hizi.',
    },
  ],
  School: [
    {
      label: 'Math exam stress',
      text: 'Ssebo nina exam enkya naye simanyi how to revisa maths bulungi.',
    },
    {
      label: 'Remembering notes (Swahili)',
      text: 'Nasoma lakini nasahau haraka nikifika kwenye mtihani.',
    },
    {
      label: 'Study schedule',
      text: 'How can I make a simple evening study timetable at home?',
    },
  ],
  Farming: [
    {
      label: 'Yellowing maize (Luganda)',
      text: 'Ebikoola bya kasooli wange bitandise okukyuka kyenvu, kyandiba ki?',
    },
    {
      label: 'Dry season watering',
      text: 'Msimu wa jua kali umefika, nitunzeje mboga zangu za wiki?',
    },
    {
      label: 'Storing harvest',
      text: 'What are safe ways to store dried beans without weevils?',
    },
  ],
  'Business/Money': [
    {
      label: 'Slow market week (Swahili)',
      text: 'Bana biashara iko down sana hii wiki, customers hawana pesa.',
    },
    {
      label: 'Tracking daily profit',
      text: 'Ntunda matooke naye buli wiiki ssente zibulawo. Nkole ntya?',
    },
    {
      label: 'Saving safely',
      text: 'How can I separate household spending from my stall capital?',
    },
  ],
  Default: [
    {
      label: 'Mixed Luganda/Swahili',
      text: 'Nina headache since jana na nina work leo ku market.',
    },
    {
      label: 'Market business (Swahili)',
      text: 'Bana biashara iko down sana hii wiki, customers hawana pesa.',
    },
    {
      label: 'Study tip (Luganda)',
      text: 'Ssebo nina exam enkya naye simanyi how to revisa maths bulungi.',
    },
  ],
};


export function ChatView({
  profile,
  messages,
  onSaveProfile,
  onAddMessages,
  onNewConversation,
  onClearPersonalData,
  onSubmitBadReplyReport,
  onTranslateReply,
  onNavigateToResults,
}: ChatViewProps) {
  // Personalising is optional, so the chat opens first and the profile form stays collapsed.
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftLang, setDraftLang] = useState<'' | LanguageName>(profile.preferredLanguage);
  const [draftAge, setDraftAge] = useState<'' | ProfileAgeGroup>(profile.ageGroup);
  const [draftInterest, setDraftInterest] = useState<'' | ProfileInterest>(profile.interest);

  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [statusLabel, setStatusLabel] = useState('Thinking…');
  const [error, setError] = useState<string | null>(null);
  const [lastFailedText, setLastFailedText] = useState<string | null>(null);
  const [confirmClearData, setConfirmClearData] = useState(false);

  // Per-message expanded UI state
  const [openWhyIds, setOpenWhyIds] = useState<Record<string, boolean>>({});
  const [reportingMsgId, setReportingMsgId] = useState<string | null>(null);
  const [betterReplyDraft, setBetterReplyDraft] = useState('');
  const [reportedSavedId, setReportedSavedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Sync draft form whenever stored profile changes (e.g. after Clear my data)
  useEffect(() => {
    setDraftName(profile.name);
    setDraftLang(profile.preferredLanguage);
    setDraftAge(profile.ageGroup);
    setDraftInterest(profile.interest);
  }, [profile]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  const starterPrompts = useMemo(() => {
    return STARTERS_BY_INTEREST[profile.interest || 'Default'] ?? STARTERS_BY_INTEREST.Default;
  }, [profile.interest]);

  const latestAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') return messages[i].id;
    }
    return null;
  }, [messages]);

  function handleSaveOnboarding(e: React.FormEvent) {
    e.preventDefault();
    onSaveProfile({
      name: draftName.trim(),
      preferredLanguage: draftLang,
      ageGroup: draftAge,
      interest: draftInterest,
      onboarded: true,
    });
    setEditingProfile(false);
  }

  function handleSkipOnboarding() {
    onSaveProfile({
      ...profile,
      onboarded: true,
    });
    setEditingProfile(false);
  }

  async function handleSendText(overrideText?: string) {
    const clean = (overrideText ?? inputText).trim();
    if (!clean || sending) return;

    setError(null);
    setLastFailedText(null);
    setSending(true);
    setStatusLabel('Thinking…');

    const userMsg: ChatMessage = {
      id: `chat-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: clean,
      timestamp: new Date().toISOString(),
    };

    const recentHistory = messages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    if (!overrideText) {
      setInputText('');
    }

    try {
      const res = await sendChatMessage({
        message: clean,
        history: recentHistory,
        profile,
        onStatus: (msg) => setStatusLabel(msg),
      });

      const botMsg: ChatMessage = {
        id: `chat-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        text: res.reply,
        timestamp: new Date().toISOString(),
        detected_language: res.detected_language,
        detected_emotion: res.detected_emotion,
        why_this_advice: res.why_this_advice,
        suggestions: res.suggestions,
        confidence: res.confidence,
        model_used: res.model_used,
      };

      onAddMessages([userMsg, botMsg]);
    } catch (err) {
      if (!overrideText) {
        setInputText(clean);
      }
      setLastFailedText(clean);
      setError(
        err instanceof Error ? err.message : 'The translator is busy, please try again.',
      );
    } finally {
      setSending(false);
    }
  }

  function handleSubmitReport(e: React.FormEvent, botMsg: ChatMessage, msgIndex: number) {
    e.preventDefault();
    if (!betterReplyDraft.trim()) return;

    let pairedUserMsg = '';
    for (let i = msgIndex - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        pairedUserMsg = messages[i].text;
        break;
      }
    }

    onSubmitBadReplyReport({
      id: `creply-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      userMessage: pairedUserMsg,
      botReply: botMsg.text,
      suggestedBetterReply: betterReplyDraft.trim(),
      detectedLanguage: botMsg.detected_language ?? 'Unknown',
      detectedEmotion: botMsg.detected_emotion ?? 'neutral',
      model_used: botMsg.model_used,
    });

    setBetterReplyDraft('');
    setReportingMsgId(null);
    setReportedSavedId(botMsg.id);
  }

  const greetingName = profile.name ? ` ${profile.name}` : '';

  const composerRows = Math.min(6, Math.max(1, inputText.split('\n').length));

  return (
    <div className="mx-auto w-full max-w-3xl">
      {/* Top row: who is chatting, plus the two actions people need */}
      <div className="mb-6 flex items-center justify-between gap-3">
        <p className="hidden min-w-0 truncate text-sm text-ink-2 sm:block">
          {profile.name ? (
            <>
              Chatting as <span className="font-semibold text-ink">{profile.name}</span>
              {profile.preferredLanguage ? ` · replies in ${profile.preferredLanguage}` : ''}
            </>
          ) : messages.length > 0 ? (
            'Replies match the language you write in.'
          ) : (
            ''
          )}
        </p>
        <div className="flex shrink-0 items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                onNewConversation();
              }}
              className="btn btn-ghost !min-h-[40px] !px-3"
            >
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              <span>New chat</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditingProfile((prev) => !prev)}
            aria-expanded={editingProfile}
            className="btn btn-ghost !min-h-[40px] !px-3"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>{editingProfile ? 'Close' : 'About you'}</span>
          </button>
        </div>
      </div>

      {/* About you: optional personalisation and the privacy controls */}
      {editingProfile && (
        <form onSubmit={handleSaveOnboarding} className="card mr-rise mb-8 space-y-6 p-5 sm:p-6">
          <div>
            <h2 className="text-xl">About you</h2>
            <p className="mt-1 max-w-xl text-sm text-ink-2">
              Optional. A few details help me give examples that fit your life. They stay in this
              browser and are never stored on a server.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-name" className="mb-1.5 block text-sm font-semibold">
                First name or nickname
              </label>
              <input
                id="profile-name"
                type="text"
                maxLength={50}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="For example Amina or Kato"
                className="field"
              />
            </div>
            <div>
              <label htmlFor="profile-lang" className="mb-1.5 block text-sm font-semibold">
                Reply in
              </label>
              <select
                id="profile-lang"
                value={draftLang}
                onChange={(e) => setDraftLang(e.target.value as '' | LanguageName)}
                className="field"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Age group</legend>
            <div className="flex flex-wrap gap-2">
              {AGE_GROUPS.map((age) => (
                <button
                  key={age.value}
                  type="button"
                  aria-pressed={draftAge === age.value}
                  onClick={() => setDraftAge((prev) => (prev === age.value ? '' : age.value))}
                  className={`btn !min-h-[40px] border ${
                    draftAge === age.value
                      ? 'border-brand bg-brand text-on-brand'
                      : 'border-line-strong text-ink hover:bg-sunken'
                  }`}
                >
                  {age.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">What do you mostly want help with?</legend>
            <div className="flex flex-wrap gap-2">
              {INTEREST_OPTIONS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={draftInterest === item.value}
                  onClick={() =>
                    setDraftInterest((prev) => (prev === item.value ? '' : item.value))
                  }
                  className={`btn !min-h-[40px] border ${
                    draftInterest === item.value
                      ? 'border-brand bg-brand text-on-brand'
                      : 'border-line-strong text-ink hover:bg-sunken'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-primary">
              Save
            </button>
            <button type="button" onClick={handleSkipOnboarding} className="btn btn-ghost">
              Skip for now
            </button>
          </div>

          <div className="border-t border-line pt-5">
            <h3 className="text-base">Your data on this device</h3>
            <p className="mt-1 max-w-xl text-sm text-ink-2">
              Your profile and chat history live only in this browser. Your messages are sent to
              the AI only to write each reply.
            </p>
            {!confirmClearData ? (
              <button
                type="button"
                onClick={() => setConfirmClearData(true)}
                className="btn btn-quiet mt-3 !min-h-[40px] text-rose-700 dark:text-rose-300"
              >
                <Eraser className="h-4 w-4" aria-hidden="true" />
                <span>Clear my data</span>
              </button>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-rose-50 p-3 dark:bg-rose-950/40">
                <p className="text-sm font-medium text-rose-900 dark:text-rose-100">
                  Remove your profile and chat history from this browser?
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClearPersonalData();
                    setConfirmClearData(false);
                    setError(null);
                  }}
                  className="btn !min-h-[40px] bg-rose-700 text-white hover:bg-rose-800"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Yes, clear it</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearData(false)}
                  className="btn btn-ghost !min-h-[40px]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </form>
      )}

      {messages.length === 0 ? (
        /* First visit: a greeting in all three languages, then ways to begin */
        <section aria-label="Start a conversation" className="pb-6 pt-2">
          <p className="eyebrow">Mukwano · Rafiki · Friend</p>
          <h1 className="mt-3 text-[2.6rem] leading-[1.05] sm:text-[3.4rem]">
            Oli otya{greetingName}?
            <span className="block text-ink-3">Habari? Hello.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-2">
            Write in Luganda, Swahili or English, or mix them the way you really talk. I can help
            with health basics, school, farming and small business.
          </p>

          <p className="eyebrow mt-10">Not sure where to start? Try one</p>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {starterPrompts.map((starter) => (
              <li key={starter.label}>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleSendText(starter.text)}
                  className="group flex min-h-[56px] w-full items-center justify-between gap-4 px-1 py-3 text-left transition-colors hover:bg-sunken disabled:opacity-60 sm:px-3"
                >
                  <span className="text-[1.0625rem] leading-snug text-ink">{starter.text}</span>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <div className="space-y-8" aria-live="polite">
          {messages.map((msg, idx) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="mr-rise flex justify-end">
                  <div className="max-w-[88%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-[1.0625rem] leading-relaxed text-on-brand sm:max-w-[75%]">
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  </div>
                </div>
              );
            }

            const isLatest = msg.id === latestAssistantId;
            const whyOpen = Boolean(openWhyIds[msg.id]);
            const reportOpen = reportingMsgId === msg.id;
            const reportSaved = reportedSavedId === msg.id;

            return (
              <article
                key={msg.id}
                className={`mr-rise border-l-[3px] pl-4 sm:pl-5 ${languageRuleClass(
                  msg.detected_language,
                )}`}
              >
                {(msg.detected_language || msg.detected_emotion || msg.confidence === 'low') && (
                  <div className="mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-2">
                    {msg.detected_language && <LanguageTag language={msg.detected_language} />}
                    {msg.detected_emotion && (
                      <span className="capitalize">Sounds {msg.detected_emotion}</span>
                    )}
                    {msg.confidence === 'low' && (
                      <span className="font-semibold text-rose-700 dark:text-rose-300">
                        I am not very sure about this one
                      </span>
                    )}
                  </div>
                )}

                <p className="whitespace-pre-wrap text-[1.0625rem] leading-[1.7] text-ink">
                  {msg.text}
                </p>

                {whyOpen && msg.why_this_advice && (
                  <p className="mt-3 rounded-lg bg-sunken px-3.5 py-2.5 text-sm leading-relaxed text-ink-2">
                    <span className="font-semibold text-ink">Why I said this: </span>
                    {msg.why_this_advice}
                  </p>
                )}

                <div className="-ml-2 mt-2 flex flex-wrap items-center gap-x-1 gap-y-0.5">
                  {msg.why_this_advice && (
                    <button
                      type="button"
                      aria-expanded={whyOpen}
                      onClick={() =>
                        setOpenWhyIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                      }
                      className="btn btn-ghost !min-h-[40px] !px-2.5 !text-[0.8125rem]"
                    >
                      <HelpCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Why this?</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onTranslateReply(msg.text)}
                    className="btn btn-ghost !min-h-[40px] !px-2.5 !text-[0.8125rem]"
                  >
                    <Languages className="h-4 w-4" aria-hidden="true" />
                    <span>Translate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportingMsgId((prev) => (prev === msg.id ? null : msg.id));
                      setBetterReplyDraft('');
                    }}
                    className="btn btn-ghost !min-h-[40px] !px-2.5 !text-[0.8125rem]"
                  >
                    <Flag className="h-4 w-4" aria-hidden="true" />
                    <span>Report</span>
                  </button>
                </div>

                {reportSaved && (
                  <p className="mt-1 text-sm text-ink-2">
                    Thank you, your correction is saved in this browser.{' '}
                    <button
                      type="button"
                      onClick={onNavigateToResults}
                      className="font-semibold text-ink underline underline-offset-4"
                    >
                      See saved reports
                    </button>
                  </p>
                )}

                {reportOpen && (
                  <form onSubmit={(e) => handleSubmitReport(e, msg, idx)} className="mt-3 space-y-3">
                    <label htmlFor={`bad-reply-${msg.id}`} className="block text-sm font-semibold">
                      What should I have said instead?
                    </label>
                    <textarea
                      id={`bad-reply-${msg.id}`}
                      rows={3}
                      required
                      value={betterReplyDraft}
                      onChange={(e) => setBetterReplyDraft(e.target.value)}
                      placeholder="Write a reply that is more natural, more helpful or safer"
                      className="field resize-y"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" className="btn btn-primary !min-h-[40px]">
                        Save correction
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportingMsgId(null)}
                        className="btn btn-ghost !min-h-[40px]"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {isLatest && !sending && msg.suggestions && msg.suggestions.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {msg.suggestions.slice(0, 3).map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => void handleSendText(suggestion)}
                        className="btn btn-quiet !min-h-[40px] !whitespace-normal !text-left !font-medium"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )}

                {msg.model_used && (
                  <p className="mt-3 font-mono text-[11px] text-ink-3">{msg.model_used}</p>
                )}
              </article>
            );
          })}

          {sending && (
            <div className="flex items-center gap-3 pl-5 text-sm text-ink-2" role="status">
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-2 [animation-delay:-0.2s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-2 [animation-delay:-0.1s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-2" />
              </span>
              <span>{statusLabel}</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-6 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="leading-relaxed">{error}</span>
          </div>
          {lastFailedText && (
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleSendText(lastFailedText)}
              className="btn btn-quiet !min-h-[40px] shrink-0 border-rose-300"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Try again</span>
            </button>
          )}
        </div>
      )}

      {/* Composer stays in reach while the conversation scrolls */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendText();
        }}
        className="sticky bottom-[4.75rem] z-20 mt-8 md:bottom-4"
      >
        <div className="card flex items-end gap-2 p-2 shadow-[0_10px_30px_-14px_rgba(33,28,22,0.35)] focus-within:border-ink">
          <label htmlFor="chat-input" className="sr-only">
            Message Mukwano-Rafiki
          </label>
          <textarea
            id="chat-input"
            rows={composerRows}
            maxLength={2000}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSendText();
              }
            }}
            placeholder="Write in any language, or mix them"
            className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-base leading-snug text-ink focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || inputText.trim().length === 0}
            aria-label="Send message"
            className="btn btn-primary !min-h-[44px] !w-11 shrink-0 !rounded-xl !px-0"
          >
            {sending ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </button>
        </div>
        <p className="mt-2 hidden px-1 text-xs text-ink-3 sm:block">
          Enter to send. Shift and Enter for a new line.
        </p>
      </form>
    </div>
  );
}
