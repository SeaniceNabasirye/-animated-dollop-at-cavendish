import { GoogleGenAI, Modality } from '@google/genai';

// Server side of the live voice translator.
// The browser talks to Gemini Live directly, so the server never streams audio. It only
// issues a short-lived, single-use token locked to the interpreter settings, and it can
// name the language of a transcript. The real API key never leaves the server.

const DEFAULT_LIVE_MODEL = 'gemini-3.1-flash-live-preview';

const SOURCE_LANGUAGES = new Set(['Auto', 'Luganda', 'Swahili', 'English']);
const TARGET_LANGUAGES = new Set(['Luganda', 'Swahili', 'English']);
const DOMAINS = new Set(['General', 'Health', 'Market', 'School']);

const TOKEN_LIFETIME_MS = 30 * 60 * 1000; // a live session may last up to 30 minutes
const TOKEN_START_WINDOW_MS = 2 * 60 * 1000; // the browser must open the session within 2 minutes

export interface LiveRequest {
  sourceLanguage: string;
  targetLanguage: string;
  domain: string;
}

export interface LiveTokenResult {
  token: string;
  model: string;
  systemInstruction: string;
}

export function parseLiveRequest(body: unknown): LiveRequest | null {
  const obj = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const sourceLanguage = typeof obj.sourceLanguage === 'string' ? obj.sourceLanguage : '';
  const targetLanguage = typeof obj.targetLanguage === 'string' ? obj.targetLanguage : '';
  const domain = typeof obj.domain === 'string' ? obj.domain : 'General';

  if (!SOURCE_LANGUAGES.has(sourceLanguage) || !TARGET_LANGUAGES.has(targetLanguage)) {
    return null;
  }
  if (sourceLanguage !== 'Auto' && sourceLanguage === targetLanguage) {
    return null;
  }
  return {
    sourceLanguage,
    targetLanguage,
    domain: DOMAINS.has(domain) ? domain : 'General',
  };
}

export function buildInterpreterInstruction(source: string, target: string, domain: string): string {
  const sourceLine =
    source === 'Auto'
      ? 'The speaker may use Luganda, Swahili, or English, and may mix them.'
      : `The speaker uses ${source}.`;

  return `You are a live interpreter for Luganda, Swahili, and English. ${sourceLine}
Speak only the translation of what the speaker said, in ${target}. Every word you speak must be in ${target}. Keep names, numbers, and money amounts unchanged.
Translate only the words the speaker said. Never add greetings, filler, or extra sentences. Never answer the speaker, never add commentary, and never say phrases such as "here is the translation".
If what the speaker says is already in ${target}, repeat it in ${target} without changes.
Translate naturally, like a native speaker, and keep respectful forms such as "Shikamoo". Use vocabulary for the ${domain} context where it fits. Wait for the speaker to finish before you speak.`;
}

function getApiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY ?? '').trim();
  return key && key !== 'MY_GEMINI_API_KEY' ? key : null;
}

export async function createLiveToken(request: LiveRequest): Promise<LiveTokenResult> {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const model = (process.env.LIVE_MODEL ?? '').trim() || DEFAULT_LIVE_MODEL;
  const systemInstruction = buildInterpreterInstruction(
    request.sourceLanguage,
    request.targetLanguage,
    request.domain,
  );

  // Ephemeral tokens are only available on the v1alpha API version.
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1alpha' } });
  const now = Date.now();
  const token = await ai.authTokens.create({
    config: {
      uses: 1,
      expireTime: new Date(now + TOKEN_LIFETIME_MS).toISOString(),
      newSessionExpireTime: new Date(now + TOKEN_START_WINDOW_MS).toISOString(),
      liveConnectConstraints: {
        model,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      },
      httpOptions: { apiVersion: 'v1alpha' },
    },
  });

  if (!token.name) {
    throw new Error('Gemini did not return a live token.');
  }
  return { token: token.name, model, systemInstruction };
}

export async function detectLanguage(text: string): Promise<string | null> {
  const apiKey = getApiKey();
  if (!apiKey) return null;

  const model = (process.env.PRIMARY_MODEL ?? '').trim() || 'gemini-3.1-flash-lite';
  try {
    const ai = new GoogleGenAI({ apiKey });
    const res = await ai.models.generateContent({
      model,
      contents: `Which language is this text mainly written in: Luganda, Swahili, or English? Answer with exactly one word from that list, or "Other" if none fit.\n\nText: ${text}`,
      config: { temperature: 0, maxOutputTokens: 8 },
    });
    const answer = (res.text ?? '').trim().toLowerCase();
    if (answer.startsWith('luganda')) return 'Luganda';
    if (answer.startsWith('swahili')) return 'Swahili';
    if (answer.startsWith('english')) return 'English';
  } catch (err) {
    console.error('[live] language detection failed:', err instanceof Error ? err.message : err);
  }
  return null;
}
