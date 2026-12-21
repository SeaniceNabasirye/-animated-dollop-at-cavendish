import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai';

// Browser connection to Gemini Live. The server issues a short-lived, single-use token that
// is locked to the interpreter settings, so the real API key never reaches the browser.

const INPUT_MIME_TYPE = 'audio/pcm;rate=16000';

export interface LiveSessionParams {
  sourceLanguage: string;
  targetLanguage: string;
  domain: string;
}

export interface LiveSessionHandlers {
  onHeard: (text: string) => void;
  onTranslated: (text: string) => void;
  onAudio: (base64Pcm: string) => void;
  onInterrupted: () => void;
  onTurnComplete: () => void;
  onError: (message: string) => void;
  onClosed: () => void;
}

export interface LiveSession {
  sendAudio: (pcm: ArrayBuffer) => void;
  close: () => void;
}

interface TokenResponse {
  token: string;
  model: string;
  systemInstruction: string;
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

async function fetchLiveToken(params: LiveSessionParams): Promise<TokenResponse> {
  let response: Response;
  try {
    response = await fetch('/api/live-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    throw new Error('Could not reach the server. Check your internet connection and try again.');
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Handled below with a generic message.
  }
  const obj = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};

  if (!response.ok) {
    throw new Error(
      typeof obj.error === 'string'
        ? obj.error
        : `Could not start the live translator (HTTP ${response.status}).`,
    );
  }
  if (typeof obj.token !== 'string' || typeof obj.model !== 'string') {
    throw new Error('The server returned an incomplete live session. Please try again.');
  }
  return {
    token: obj.token,
    model: obj.model,
    systemInstruction: typeof obj.systemInstruction === 'string' ? obj.systemInstruction : '',
  };
}

export async function detectSpokenLanguage(text: string): Promise<string | null> {
  try {
    const response = await fetch('/api/detect-language', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text.slice(0, 1000) }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { language?: unknown };
    return typeof data.language === 'string' ? data.language : null;
  } catch {
    return null;
  }
}

export async function openLiveSession(
  params: LiveSessionParams,
  handlers: LiveSessionHandlers,
): Promise<LiveSession> {
  const { token, model, systemInstruction } = await fetchLiveToken(params);

  const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: 'v1alpha' } });
  let intentionalClose = false;
  let session: Session | null = null;

  session = await ai.live.connect({
    model,
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction,
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
    callbacks: {
      onmessage: (event: LiveServerMessage) => {
        const content = event.serverContent;
        if (!content) return;

        if (content.inputTranscription?.text) handlers.onHeard(content.inputTranscription.text);
        if (content.outputTranscription?.text) {
          handlers.onTranslated(content.outputTranscription.text);
        }
        for (const part of content.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) handlers.onAudio(part.inlineData.data);
        }
        if (content.interrupted) handlers.onInterrupted();
        if (content.turnComplete) handlers.onTurnComplete();
      },
      onerror: () => {
        if (!intentionalClose) {
          handlers.onError('The live translator lost its connection. Press Start to try again.');
        }
      },
      onclose: () => {
        if (!intentionalClose) handlers.onClosed();
      },
    },
  });

  return {
    sendAudio: (pcm: ArrayBuffer) => {
      if (!intentionalClose && session) {
        session.sendRealtimeInput({ audio: { data: toBase64(pcm), mimeType: INPUT_MIME_TYPE } });
      }
    },
    close: () => {
      intentionalClose = true;
      try {
        session?.close();
      } catch {
        // Already closed.
      }
      session = null;
    },
  };
}
