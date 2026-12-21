import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, Mic, Square } from 'lucide-react';
import type { DomainOption, LanguageName, TargetLanguageOption } from '../types';
import { ContextPicker } from './ContextPicker';
import { TranscriptBlock } from './LanguageBlock';
import { PcmPlayer, startMicrophone, type MicrophoneCapture } from '../utils/liveAudio';
import {
  detectSpokenLanguage,
  openLiveSession,
  type LiveSession,
} from '../utils/liveSession';

type SourceOption = 'Auto' | LanguageName;
type TargetOption = Exclude<TargetLanguageOption, 'Auto'>;
type LiveStatus = 'idle' | 'connecting' | 'live' | 'stopping';

interface LiveTurn {
  id: string;
  sourceLanguage: SourceOption;
  detectedLanguage?: string;
  targetLanguage: TargetOption;
  heard: string;
  translated: string;
}

interface PendingText {
  heard: string;
  translated: string;
}

const KNOWN_LANGUAGES = ['Luganda', 'Swahili', 'English'];

const SOURCE_OPTIONS: SourceOption[] = ['Auto', 'Luganda', 'Swahili', 'English'];
const TARGET_OPTIONS: TargetOption[] = ['Luganda', 'Swahili', 'English'];

const EMPTY_PENDING: PendingText = { heard: '', translated: '' };

export function LiveTranslatorView() {
  const [sourceLanguage, setSourceLanguage] = useState<SourceOption>('Auto');
  const [targetLanguage, setTargetLanguage] = useState<TargetOption>('English');
  const [domain, setDomain] = useState<DomainOption>('General');
  const [status, setStatus] = useState<LiveStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<LiveTurn[]>([]);
  const [pending, setPending] = useState<PendingText>(EMPTY_PENDING);

  const sessionRef = useRef<LiveSession | null>(null);
  const micRef = useRef<MicrophoneCapture | null>(null);
  const playerRef = useRef<PcmPlayer | null>(null);
  const pendingRef = useRef<PendingText>(EMPTY_PENDING);
  const turnSettingsRef = useRef({ sourceLanguage, targetLanguage });
  // Incremented on every start and stop, so callbacks from an old session are ignored.
  const runRef = useRef(0);

  const sameLanguage = sourceLanguage !== 'Auto' && sourceLanguage === targetLanguage;
  const busy = status !== 'idle';

  function updatePending(next: PendingText) {
    pendingRef.current = next;
    setPending(next);
  }

  function completeTurn() {
    const current = pendingRef.current;
    updatePending(EMPTY_PENDING);

    const heard = current.heard.trim();
    const translated = current.translated.trim();
    if (!heard && !translated) return;

    const { sourceLanguage: src, targetLanguage: tgt } = turnSettingsRef.current;
    const id = `live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setTurns((prev) =>
      [{ id, sourceLanguage: src, targetLanguage: tgt, heard, translated }, ...prev].slice(0, 20),
    );

    // With Auto-detect, name the spoken language after the turn so the tag is accurate.
    if (src === 'Auto' && heard) {
      void detectSpokenLanguage(heard).then((language) => {
        if (language && KNOWN_LANGUAGES.includes(language)) {
          setTurns((prev) =>
            prev.map((turn) => (turn.id === id ? { ...turn, detectedLanguage: language } : turn)),
          );
        }
      });
    }
  }

  function teardown() {
    sessionRef.current?.close();
    sessionRef.current = null;
    micRef.current?.stop();
    micRef.current = null;
    playerRef.current?.close();
    playerRef.current = null;
  }

  function failWith(message: string) {
    setError(message);
    teardown();
    setStatus('idle');
  }

  async function handleStart() {
    if (busy || sameLanguage) return;
    const runId = ++runRef.current;
    const isCurrent = () => runRef.current === runId;

    setError(null);
    setStatus('connecting');
    turnSettingsRef.current = { sourceLanguage, targetLanguage };
    updatePending(EMPTY_PENDING);

    // Create the audio player inside the click handler so the browser allows playback.
    const player = new PcmPlayer();
    player.prepare();
    playerRef.current = player;

    let session: LiveSession;
    try {
      session = await openLiveSession(
        { sourceLanguage, targetLanguage, domain },
        {
          onHeard: (text) => {
            if (isCurrent()) {
              updatePending({ ...pendingRef.current, heard: pendingRef.current.heard + text });
            }
          },
          onTranslated: (text) => {
            if (isCurrent()) {
              updatePending({
                ...pendingRef.current,
                translated: pendingRef.current.translated + text,
              });
            }
          },
          onAudio: (data) => {
            if (isCurrent()) playerRef.current?.enqueue(data);
          },
          onInterrupted: () => {
            if (isCurrent()) playerRef.current?.stop();
          },
          onTurnComplete: () => {
            if (isCurrent()) completeTurn();
          },
          onError: (message) => {
            if (isCurrent()) failWith(message);
          },
          onClosed: () => {
            if (isCurrent()) {
              failWith('The live translator session ended. Press Start to begin again.');
            }
          },
        },
      );
    } catch (err) {
      if (isCurrent()) {
        failWith(
          err instanceof Error && err.message
            ? err.message
            : 'Could not start the live translator. Please try again.',
        );
      }
      return;
    }

    if (!isCurrent()) {
      session.close();
      return;
    }
    sessionRef.current = session;

    try {
      const mic = await startMicrophone((chunk) => sessionRef.current?.sendAudio(chunk));
      if (!isCurrent()) {
        mic.stop();
        return;
      }
      micRef.current = mic;
      setStatus('live');
    } catch (err) {
      if (!isCurrent()) return;
      const denied = err instanceof DOMException && err.name === 'NotAllowedError';
      failWith(
        denied
          ? 'Microphone access is blocked. Allow the microphone for this site and try again.'
          : 'Could not open the microphone. Check that a microphone is connected.',
      );
    }
  }

  function handleStop() {
    if (status === 'idle') return;
    runRef.current++;
    completeTurn();
    teardown();
    setStatus('idle');
  }

  useEffect(() => {
    return () => {
      runRef.current++;
      sessionRef.current?.close();
      micRef.current?.stop();
      playerRef.current?.close();
    };
  }, []);

  const statusText =
    status === 'connecting'
      ? 'Connecting'
      : status === 'live'
        ? 'Listening. Speak, then pause.'
        : sameLanguage
          ? 'Choose two different languages'
          : 'Tap to start';

  const showPending = busy && Boolean(pending.heard || pending.translated);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="text-center">
        <h1 className="text-[2rem] sm:text-[2.4rem]">Live voice</h1>
        <p className="mx-auto mt-1 max-w-md text-ink-2">
          Speak naturally. You hear the translation, and you see both languages written out.
        </p>
      </div>

      {/* Language pair */}
      <div className="mx-auto mt-8 flex max-w-xl flex-col items-stretch gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="live-source" className="mb-1.5 block text-sm font-semibold">
            I speak
          </label>
          <select
            id="live-source"
            value={sourceLanguage}
            disabled={busy}
            onChange={(e) => setSourceLanguage(e.target.value as SourceOption)}
            className="field"
          >
            {SOURCE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt === 'Auto' ? 'Detect it for me' : opt}
              </option>
            ))}
          </select>
        </div>
        <ArrowRight className="mx-auto hidden h-5 w-5 shrink-0 text-ink-3 sm:mb-3 sm:block" aria-hidden="true" />
        <div className="flex-1">
          <label htmlFor="live-target" className="mb-1.5 block text-sm font-semibold">
            Translate into
          </label>
          <select
            id="live-target"
            value={targetLanguage}
            disabled={busy}
            onChange={(e) => setTargetLanguage(e.target.value as TargetOption)}
            className="field"
          >
            {TARGET_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-5 flex justify-center">
        <ContextPicker value={domain} onChange={setDomain} disabled={busy} id="live-context" />
      </div>

      {/* Microphone control */}
      <div className="mt-10 flex flex-col items-center">
        <div className="relative">
          {status === 'live' && (
            <>
              <span className="mr-ring absolute inset-0 rounded-full bg-sun" aria-hidden="true" />
              <span
                className="mr-ring absolute inset-0 rounded-full bg-sun [animation-delay:0.9s]"
                aria-hidden="true"
              />
            </>
          )}
          {status === 'idle' || status === 'stopping' ? (
            <button
              type="button"
              onClick={() => void handleStart()}
              disabled={sameLanguage}
              aria-label="Start listening"
              className="relative flex h-24 w-24 items-center justify-center rounded-full bg-brand text-on-brand shadow-[0_12px_30px_-12px_rgba(31,58,42,0.7)] transition-transform hover:scale-[1.03] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Mic className="h-9 w-9" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStop}
              aria-label={status === 'connecting' ? 'Cancel' : 'Stop listening'}
              className="relative flex h-24 w-24 items-center justify-center rounded-full bg-sun text-[#211c16] transition-transform active:scale-[0.98]"
            >
              {status === 'connecting' ? (
                <Loader2 className="h-9 w-9 animate-spin" aria-hidden="true" />
              ) : (
                <Square className="h-8 w-8 fill-current" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
        <p role="status" aria-live="polite" className="mt-5 font-semibold text-ink">
          {statusText}
        </p>
        <p className="mt-1 text-sm text-ink-3">
          {status === 'live' ? 'Tap the button again to stop.' : 'Wear headphones so it does not hear itself.'}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-8 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-relaxed text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-100"
        >
          {error}
        </div>
      )}

      {/* Conversation: newest first, each phrase as two language-labelled blocks */}
      <section className="mt-12" aria-label="Translated phrases">
        {(turns.length > 0 || showPending) && (
          <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
            <h2 className="text-xl">This session</h2>
            {turns.length > 0 && !busy && (
              <button type="button" onClick={() => setTurns([])} className="btn btn-ghost !min-h-[36px] !px-2.5 !text-xs">
                Clear
              </button>
            )}
          </div>
        )}

        <div className="space-y-4">
          {showPending && (
            <div className="mr-rise grid grid-cols-1 gap-3 md:grid-cols-2">
              <TranscriptBlock
                label="Hearing"
                language={sourceLanguage === 'Auto' ? 'Detecting' : sourceLanguage}
                text={pending.heard}
                tone="heard"
                placeholder="Listening"
              />
              <TranscriptBlock
                label="Translation"
                language={targetLanguage}
                text={pending.translated}
                tone="translated"
                placeholder="Waiting for you to pause"
              />
            </div>
          )}

          {turns.map((turn) => (
            <div key={turn.id} className="mr-rise grid grid-cols-1 gap-3 md:grid-cols-2">
              <TranscriptBlock
                label="Said"
                language={
                  turn.sourceLanguage === 'Auto'
                    ? (turn.detectedLanguage ?? 'Detected')
                    : turn.sourceLanguage
                }
                text={turn.heard}
                tone="heard"
                placeholder="No speech was picked up."
              />
              <TranscriptBlock
                label="Translation"
                language={turn.targetLanguage}
                text={turn.translated}
                tone="translated"
                placeholder="No translation came back."
              />
            </div>
          ))}
        </div>

        {turns.length === 0 && !showPending && (
          <p className="text-center text-sm text-ink-3">
            Phrases you speak appear here, with what you said and the translation side by side.
          </p>
        )}
      </section>
    </div>
  );
}
