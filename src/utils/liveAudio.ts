// Browser audio helpers for the live voice translator.
// Capture: microphone -> 16 kHz mono Int16 PCM chunks of about 100 ms.
// Playback: 24 kHz mono Int16 PCM chunks from the model, played back to back.

export const CAPTURE_SAMPLE_RATE = 16000;
export const PLAYBACK_SAMPLE_RATE = 24000;

const CHUNK_SAMPLES = 1600; // 100 ms at 16 kHz

const CAPTURE_WORKLET_SOURCE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pending = new Float32Array(${CHUNK_SAMPLES});
    this.filled = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      this.pending[this.filled++] = channel[i];
      if (this.filled === ${CHUNK_SAMPLES}) {
        const out = new Int16Array(${CHUNK_SAMPLES});
        for (let j = 0; j < ${CHUNK_SAMPLES}; j++) {
          const s = Math.max(-1, Math.min(1, this.pending[j]));
          out[j] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
        this.port.postMessage(out.buffer, [out.buffer]);
        this.filled = 0;
      }
    }
    return true;
  }
}
registerProcessor('pcm-capture', PcmCaptureProcessor);
`;

export interface MicrophoneCapture {
  stop: () => void;
}

export async function startMicrophone(
  onChunk: (pcm: ArrayBuffer) => void,
): Promise<MicrophoneCapture> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });

  const ctx = new AudioContext({ sampleRate: CAPTURE_SAMPLE_RATE });
  const moduleUrl = URL.createObjectURL(
    new Blob([CAPTURE_WORKLET_SOURCE], { type: 'application/javascript' }),
  );
  try {
    await ctx.audioWorklet.addModule(moduleUrl);
  } finally {
    URL.revokeObjectURL(moduleUrl);
  }

  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'pcm-capture');
  node.port.onmessage = (event: MessageEvent<ArrayBuffer>) => onChunk(event.data);
  source.connect(node);
  await ctx.resume();

  return {
    stop: () => {
      node.port.onmessage = null;
      source.disconnect();
      node.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      void ctx.close();
    },
  };
}

function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer, 0, Math.floor(bytes.byteLength / 2));
}

export class PcmPlayer {
  private ctx: AudioContext | null = null;
  private nextStartTime = 0;
  private active = new Set<AudioBufferSourceNode>();

  // Call from a click handler so the browser allows audio playback.
  prepare(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext({ sampleRate: PLAYBACK_SAMPLE_RATE });
    }
    void this.ctx.resume();
  }

  enqueue(base64Pcm: string): void {
    this.prepare();
    const ctx = this.ctx;
    if (!ctx) return;

    const int16 = base64ToInt16(base64Pcm);
    if (int16.length === 0) return;

    const float = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float[i] = int16[i] / 0x8000;
    }

    const buffer = ctx.createBuffer(1, float.length, PLAYBACK_SAMPLE_RATE);
    buffer.copyToChannel(float, 0);

    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime, this.nextStartTime);
    node.start(startAt);
    this.nextStartTime = startAt + buffer.duration;

    this.active.add(node);
    node.onended = () => this.active.delete(node);
  }

  // Stop everything that is queued, for example when the speaker interrupts.
  stop(): void {
    for (const node of this.active) {
      try {
        node.stop();
      } catch {
        // Already stopped.
      }
    }
    this.active.clear();
    this.nextStartTime = 0;
  }

  close(): void {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}
