import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import type { DomainOption, LanguageName, TargetLanguageOption } from '../types';
import { PcmPlayer, startMicrophone, type MicrophoneCapture } from '../utils/liveAudio';

type SourceOption = 'Auto' | LanguageName;
type TargetOption = Exclude<TargetLanguageOption, 'Auto'>;
type LiveStatus = 'idle' | 'connecting' | 'live' | 'stopping';

interface LiveTurn {
  id: string;
  sourceLanguage: SourceOption;
  targetLanguage: TargetOption;
  heard: string;
  translated: string;
}

interface PendingText {
  heard: string;
  translated: string;
}

const SOURCE_OPTIONS: SourceOption[] = ['Auto', 'Luganda', 'Swahili', 'English'];
const TARGET_OPTIONS: TargetOption[] = ['Luganda', 'Swahili', 'English'];
const DOMAIN_OPTIONS: DomainOption[] = ['General', 'Health', 'Market', 'School'];

const EMPTY_PENDING: PendingText = { heard: '', translated: '' };

// Each language gets its own colour so the two blocks are easy to tell apart.
const LANGUAGE_STYLE: Record<string, string> = {
  Luganda: 'bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200',
  Swahili: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
  English: 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200',
  Auto: 'bg-stone-200 text-stone-800 dark:bg-stone-800 dark:text-stone-200',
};

function LanguageTag({ language }: { language: string }) {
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

function TranscriptBlock({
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

export function LiveTranslatorView() {
  const [sourceLanguage, setSourceLanguage] = useState<SourceOption>('Auto');
  const [targetLanguage, setTargetLanguage] = useState<TargetOption>('English');
  const [domain, setDomain] = useState<DomainOption>('General');
  const [status, setStatus] = useState<LiveStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<LiveTurn[]>([]);
  const [pending, setPending] = useState<PendingText>(EMPTY_PENDING);

  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicrophoneCapture | null>(null);
  const playerRef = useRef<PcmPlayer | null>(null);
  const pendingRef = useRef<PendingText>(EMPTY_PENDING);
  const turnSettingsRef = useRef({ sourceLanguage, targetLanguage });
  const intentionalCloseRef = useRef(false);

  const sameLanguage = sourceLanguage !== 'Auto' && sourceLanguage === targetLanguage;
  const busy = status !== 'idle';

  function updatePending(next: PendingText) {
    pendingRef.current = next;
    setPending(next);
  }

  function finishTurn() {
    const current = pendingRef.current;
    if (current.heard.trim() || current.translated.trim()) {
      const { sourceLanguage: src, targetLanguage: tgt } = turnSettingsRef.current;
      const turn: LiveTurn = {
        id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sourceLanguage: src,
        targetLanguage: tgt,
        heard: current.heard.trim(),
        translated: current.translated.trim(),
      };
      setTurns((prev) => [turn, ...prev].slice(0, 20));
    }
    updatePending(EMPTY_PENDING);
  }

  function teardown() {
    intentionalCloseRef.current = true;
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'stop' }));
      }
      ws.close();
    }
    micRef.current?.stop();
    micRef.current = null;
    playerRef.current?.close();
    playerRef.current = null;
  }

  function handleServerMessage(raw: string) {
    let msg: { type: string; text?: string; data?: string; error?: string };
    try {
      msg = JSON.parse(raw) as typeof msg;
    } catch {
      return;
    }

    switch (msg.type) {
      case 'ready': {
        void beginMicrophone();
        break;
      }
      case 'heard': {
        if (msg.text) {
          updatePending({ ...pendingRef.current, heard: pendingRef.current.heard + msg.text });
        }
        break;
      }
      case 'translated': {
        if (msg.text) {
          updatePending({
            ...pendingRef.current,
            translated: pendingRef.current.translated + msg.text,
          });
        }
        break;
      }
      case 'audio': {
        if (msg.data) playerRef.current?.enqueue(msg.data);
        break;
      }
      case 'interrupted': {
        playerRef.current?.stop();
        break;
      }
      case 'turn_complete': {
        finishTurn();
        break;
      }
      case 'error': {
        setError(msg.error ?? 'The live translator ran into a problem. Please try again.');
        teardown();
        setStatus('idle');
        break;
      }
      case 'closed': {
        if (!intentionalCloseRef.current) {
          setError('The live translator session ended. Press Start to begin again.');
          teardown();
          setStatus('idle');
        }
        break;
      }
      default:
        break;
    }
  }

  async function beginMicrophone() {
    const ws = wsRef.current;
    if (!ws) return;
    try {
      micRef.current = await startMicrophone((chunk) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(chunk);
      });
      if (wsRef.current !== ws) {
        micRef.current.stop();
        micRef.current = null;
        return;
      }
      setStatus('live');
    } catch (err) {
      const denied = err instanceof DOMException && err.name === 'NotAllowedError';
      setError(
        denied
          ? 'Microphone access is blocked. Allow the microphone for this site and try again.'
          : 'Could not open the microphone. Check that a microphone is connected.',
      );
      teardown();
      setStatus('idle');
    }
  }

  function handleStart() {
    if (busy || sameLanguage) return;
    setError(null);
    setStatus('connecting');
    intentionalCloseRef.current = false;
    turnSettingsRef.current = { sourceLanguage, targetLanguage };
    updatePending(EMPTY_PENDING);

    // Create the audio player inside the click handler so the browser allows playback.
    const player = new PcmPlayer();
    player.prepare();
    playerRef.current = player;

    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${scheme}://${window.location.host}/api/live`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'start', sourceLanguage, targetLanguage, domain }));
    };
    ws.onmessage = (event) => {
      if (typeof event.data === 'string') handleServerMessage(event.data);
    };
    ws.onerror = () => {
      if (!intentionalCloseRef.current) {
        setError('Could not reach the live translator server. Check that it is running.');
        teardown();
        setStatus('idle');
      }
    };
    ws.onclose = () => {
      if (!intentionalCloseRef.current && wsRef.current === ws) {
        setError('The live translator connection closed. Press Start to try again.');
        teardown();
        setStatus('idle');
      }
    };
  }

  function handleStop() {
    if (status === 'idle') return;
    setStatus('stopping');
    finishTurn();
    teardown();
    setStatus('idle');
  }

  useEffect(() => {
    return () => {
      intentionalCloseRef.current = true;
      wsRef.current?.close();
      micRef.current?.stop();
      playerRef.current?.close();
    };
    // Cleanup only runs on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const statusText =
    status === 'connecting'
      ? 'Connecting…'
      : status === 'live'
        ? 'Listening. Speak, then pause so the translator can reply.'
        : 'Press Start and allow microphone access.';

  return (
    <div className="mx-auto max-w-3xl">
      <section className="space-y-5" aria-label="Live voice translator">
        <div className="rounded-2xl border border-stone-200/90 bg-white p-4 shadow-sm dark:border-emerald-950/90 dark:bg-[#141D18] sm:p-6">
          <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
            Live voice translator
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Speak in Luganda, Swahili, or English. The spoken translation plays back, and the text
            of each language is shown in its own box.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
            <div>
              <label
                htmlFor="live-source"
                className="mb-1.5 block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                I speak
              </label>
              <select
                id="live-source"
                value={sourceLanguage}
                disabled={busy}
                onChange={(e) => setSourceLanguage(e.target.value as SourceOption)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-[#FAF9F5] px-3.5 py-2.5 text-sm font-medium text-stone-900 focus:border-emerald-700 focus:outline-none disabled:opacity-60 dark:border-emerald-900/80 dark:bg-[#0D1310] dark:text-stone-100 dark:focus:border-amber-400"
              >
                {SOURCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === 'Auto' ? 'Auto-detect' : opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="live-target"
                className="mb-1.5 block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Translate into
              </label>
              <select
                id="live-target"
                value={targetLanguage}
                disabled={busy}
                onChange={(e) => setTargetLanguage(e.target.value as TargetOption)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-[#FAF9F5] px-3.5 py-2.5 text-sm font-medium text-stone-900 focus:border-emerald-700 focus:outline-none disabled:opacity-60 dark:border-emerald-900/80 dark:bg-[#0D1310] dark:text-stone-100 dark:focus:border-amber-400"
              >
                {TARGET_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="live-domain"
                className="mb-1.5 block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Context
              </label>
              <select
                id="live-domain"
                value={domain}
                disabled={busy}
                onChange={(e) => setDomain(e.target.value as DomainOption)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-[#FAF9F5] px-3.5 py-2.5 text-sm font-medium text-stone-900 focus:border-emerald-700 focus:outline-none disabled:opacity-60 dark:border-emerald-900/80 dark:bg-[#0D1310] dark:text-stone-100 dark:focus:border-amber-400"
              >
                {DOMAIN_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {sameLanguage && (
            <p className="mt-3 text-sm text-amber-800 dark:text-amber-300">
              Choose two different languages. The translator cannot translate {sourceLanguage} into
              itself.
            </p>
          )}

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            {status === 'idle' || status === 'stopping' ? (
              <button
                type="button"
                onClick={handleStart}
                disabled={sameLanguage}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2.5 rounded-xl bg-emerald-800 px-6 py-3 text-base font-semibold text-white shadow-sm hover:bg-emerald-900 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65 dark:bg-emerald-600 dark:text-stone-950 dark:hover:bg-emerald-500"
              >
                <Mic className="h-5 w-5" aria-hidden="true" />
                <span>Start listening</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2.5 rounded-xl bg-rose-700 px-6 py-3 text-base font-semibold text-white shadow-sm hover:bg-rose-800 active:scale-[0.99] dark:bg-rose-600 dark:hover:bg-rose-500"
              >
                {status === 'connecting' ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                  <Square className="h-5 w-5" aria-hidden="true" />
                )}
                <span>{status === 'connecting' ? 'Cancel' : 'Stop'}</span>
              </button>
            )}
            <p
              role="status"
              aria-live="polite"
              className="text-sm text-stone-600 dark:text-stone-400"
            >
              {statusText}
            </p>
          </div>

          <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">
            Use headphones so the translator does not hear its own voice.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm leading-relaxed text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-100"
          >
            {error}
          </div>
        )}

        <div className="space-y-4">
          {busy && (pending.heard || pending.translated) && (
            <article className="rounded-2xl border border-amber-300/70 bg-white p-4 shadow-sm dark:border-amber-700/50 dark:bg-[#141D18] sm:p-5">
              <p className="mb-3 text-xs font-semibold text-amber-800 dark:text-amber-300">
                Translating now
              </p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <TranscriptBlock
                  label="What you said"
                  language={sourceLanguage === 'Auto' ? 'Auto-detected' : sourceLanguage}
                  text={pending.heard}
                  tone="heard"
                  placeholder="Listening…"
                />
                <TranscriptBlock
                  label="Translation"
                  language={targetLanguage}
                  text={pending.translated}
                  tone="translated"
                  placeholder="Waiting for the translation…"
                />
              </div>
            </article>
          )}

          {turns.length === 0 && !(busy && (pending.heard || pending.translated)) && (
            <p className="rounded-2xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-500 dark:border-emerald-900 dark:text-stone-400">
              Each phrase you speak will appear here, with the original and the translation in
              separate boxes.
            </p>
          )}

          {turns.map((turn) => (
            <article
              key={turn.id}
              className="rounded-2xl border border-stone-200/90 bg-white p-4 shadow-sm dark:border-emerald-950/90 dark:bg-[#141D18] sm:p-5"
            >
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <TranscriptBlock
                  label="What was said"
                  language={turn.sourceLanguage === 'Auto' ? 'Auto-detected' : turn.sourceLanguage}
                  text={turn.heard}
                  tone="heard"
                  placeholder="No speech was transcribed."
                />
                <TranscriptBlock
                  label="Translation"
                  language={turn.targetLanguage}
                  text={turn.translated}
                  tone="translated"
                  placeholder="No translation was returned."
                />
              </div>
            </article>
          ))}
        </div>
      </section>

    </div>
  );
}
