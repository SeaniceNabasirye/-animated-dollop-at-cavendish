import type { Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import {
  GoogleGenAI,
  Modality,
  type LiveServerMessage,
  type Session,
} from '@google/genai';

// Live speech-to-speech translation relay.
// The browser streams 16 kHz mono PCM16 audio over this WebSocket. The server keeps the
// Gemini API key, opens a Gemini Live session, and sends back transcripts and 24 kHz PCM16 audio.

const LIVE_PATH = '/api/live';
const DEFAULT_LIVE_MODEL = 'gemini-3.1-flash-live-preview';
const INPUT_MIME_TYPE = 'audio/pcm;rate=16000';

const SOURCE_LANGUAGES = new Set(['Auto', 'Luganda', 'Swahili', 'English']);
const TARGET_LANGUAGES = new Set(['Luganda', 'Swahili', 'English']);
const DOMAINS = new Set(['General', 'Health', 'Market', 'School']);

interface LiveStartMessage {
  type: 'start';
  sourceLanguage: string;
  targetLanguage: string;
  domain: string;
}

function parseStart(msg: Record<string, unknown>): LiveStartMessage | null {
  const sourceLanguage = typeof msg.sourceLanguage === 'string' ? msg.sourceLanguage : '';
  const targetLanguage = typeof msg.targetLanguage === 'string' ? msg.targetLanguage : '';
  const domain = typeof msg.domain === 'string' ? msg.domain : 'General';
  if (!SOURCE_LANGUAGES.has(sourceLanguage) || !TARGET_LANGUAGES.has(targetLanguage)) {
    return null;
  }
  if (sourceLanguage !== 'Auto' && sourceLanguage === targetLanguage) {
    return null;
  }
  return {
    type: 'start',
    sourceLanguage,
    targetLanguage,
    domain: DOMAINS.has(domain) ? domain : 'General',
  };
}

function buildInterpreterInstruction(source: string, target: string, domain: string): string {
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

async function detectLanguage(ai: GoogleGenAI, text: string): Promise<string | null> {
  const model = (process.env.PRIMARY_MODEL ?? '').trim() || 'gemini-3.1-flash-lite';
  try {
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

function sendJson(client: WebSocket, payload: Record<string, unknown>): void {
  if (client.readyState === WebSocket.OPEN) {
    client.send(JSON.stringify(payload));
  }
}

function handleClient(client: WebSocket, ai: GoogleGenAI | null, model: string): void {
  let session: Session | null = null;
  let closed = false;
  let sourceLanguage = 'Auto';
  let heardText = '';

  const closeSession = () => {
    if (session) {
      try {
        session.close();
      } catch {
        // The session may already be closed.
      }
      session = null;
    }
  };

  const fail = (message: string) => {
    sendJson(client, { type: 'error', error: message });
  };

  client.on('close', () => {
    closed = true;
    closeSession();
  });

  client.on('message', async (raw: RawData, isBinary: boolean) => {
    if (closed) return;

    if (isBinary) {
      if (session) {
        const buf = Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw as Buffer);
        session.sendRealtimeInput({
          audio: { data: buf.toString('base64'), mimeType: INPUT_MIME_TYPE },
        });
      }
      return;
    }

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString()) as Record<string, unknown>;
    } catch {
      fail('Invalid control message.');
      return;
    }

    if (msg.type === 'stop') {
      closeSession();
      sendJson(client, { type: 'stopped' });
      return;
    }

    if (msg.type !== 'start') {
      fail('Unknown control message.');
      return;
    }

    if (session) return;

    const config = parseStart(msg);
    if (config) {
      sourceLanguage = config.sourceLanguage;
      heardText = '';
    }
    if (!config) {
      fail('Choose a valid source and target language. The two languages must be different.');
      return;
    }

    if (!ai) {
      fail('GEMINI_API_KEY is not configured on the server.');
      return;
    }

    try {
      session = await ai.live.connect({
        model,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: buildInterpreterInstruction(
            config.sourceLanguage,
            config.targetLanguage,
            config.domain,
          ),
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
        callbacks: {
          onmessage: (event: LiveServerMessage) => {
            const content = event.serverContent;
            if (!content) return;

            if (content.inputTranscription?.text) {
              heardText += content.inputTranscription.text;
              sendJson(client, { type: 'heard', text: content.inputTranscription.text });
            }
            if (content.outputTranscription?.text) {
              sendJson(client, { type: 'translated', text: content.outputTranscription.text });
            }
            for (const part of content.modelTurn?.parts ?? []) {
              const inline = part.inlineData;
              if (inline?.data) {
                sendJson(client, { type: 'audio', data: inline.data });
              }
            }
            if (content.interrupted) {
              sendJson(client, { type: 'interrupted' });
            }
            if (content.turnComplete) {
              const heard = heardText.trim();
              heardText = '';
              if (ai && sourceLanguage === 'Auto' && heard) {
                void detectLanguage(ai, heard).then((language) => {
                  if (language) sendJson(client, { type: 'detected', language });
                  sendJson(client, { type: 'turn_complete' });
                });
              } else {
                sendJson(client, { type: 'turn_complete' });
              }
            }
          },
          onerror: (event: ErrorEvent) => {
            console.error('[live] session error:', event.message);
            fail('The live translator lost its connection. Press Stop and start again.');
          },
          onclose: () => {
            session = null;
            sendJson(client, { type: 'closed' });
          },
        },
      });
      sendJson(client, { type: 'ready' });
    } catch (err) {
      session = null;
      console.error('[live] connect failed:', err instanceof Error ? err.message : err);
      fail('Could not start the live translator. Check the server key and model, then try again.');
    }
  });
}

export function attachLiveTranslator(server: HttpServer): void {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  const usable = Boolean(apiKey) && apiKey !== 'MY_GEMINI_API_KEY';
  const model = (process.env.LIVE_MODEL ?? '').trim() || DEFAULT_LIVE_MODEL;
  const ai = usable ? new GoogleGenAI({ apiKey, apiVersion: 'v1beta' }) : null;

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    if (pathname !== LIVE_PATH) return;
    wss.handleUpgrade(req, socket as Duplex, head, (client) => {
      wss.emit('connection', client, req);
    });
  });

  wss.on('connection', (client) => handleClient(client, ai, model));
}
