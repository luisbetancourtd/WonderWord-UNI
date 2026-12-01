/**
 * Client-side capture for the WonderWord shadowing laboratory.
 *
 * The browser records with MediaRecorder, decodes the compressed blob with the
 * Web Audio API, resamples it to 16 kHz mono and encodes a PCM WAV before
 * sending it to the backend.  Doing the conversion here means the Python
 * service receives a predictable format and does not need ffmpeg for the
 * normal path.
 */

export interface PhoneticsTrack {
  times: number[];
  f0: number[];
  intensity: number[];
  f1: number[];
  f2: number[];
}

export interface PhoneticsVowel {
  start: number;
  end: number;
  duration: number;
  f1: number;
  f2: number;
  f3: number;
  f0: number;
  detected: string;
  categoryDistance: number;
  target: string | null;
  distance: number | null;
  match: boolean | null;
  confidence: number;
}

export interface PhoneticsNasality {
  index: number;
  bandwidthHz: number | null;
  verdict: 'nasal_like' | 'oral_like' | 'not_applicable' | 'inconclusive';
  targetNasal: boolean;
  match: boolean | null;
  confidence: 'low' | 'medium' | 'high';
}

export interface PhoneticsR {
  inTarget: boolean;
  verdict: 'uvular_like' | 'alveolar_like' | 'unclear' | 'insufficient';
  confidence: 'low' | 'medium' | 'high';
  voicingRatio: number | null;
  meanZcr: number | null;
  spectralCentroid: number | null;
}

export interface PhoneticsReference {
  available: boolean;
  source: 'espeak-ng' | 'upload' | null;
  duration: number | null;
  speechDuration: number | null;
  durationRatio: number | null;
  dtwSimilarity: number | null;
  tempoProfile: number[];
  track: PhoneticsTrack | null;
}

export interface PhoneticsAnalysis {
  ok: boolean;
  service: string;
  version: string;
  language: string;
  target: { text: string; word: string; ipa: string; vowels: string[] };
  duration: number;
  speech: {
    start: number;
    end: number;
    speechDuration: number;
    pauseCount: number;
    longestPauseMs: number;
  };
  prosody: {
    f0Mean: number;
    f0Min: number;
    f0Max: number;
    f0RangeSt: number;
    intensityMean: number;
    syllables: number;
    articulationRate: number;
  };
  reference: PhoneticsReference;
  vowels: PhoneticsVowel[];
  vowel: PhoneticsVowel | null;
  consonant: { r: PhoneticsR | null };
  nasality: PhoneticsNasality | null;
  axes: {
    lexical: {
      available: boolean;
      status: string;
      score: number | null;
      text: string | null;
      detail: string;
    };
    articulation: { score: number; detail: string };
    rhythm: { score: number; reliable?: boolean; detail: string };
  };
  overall: number;
  advice: string[];
  tracks: PhoneticsTrack;
}

export type ShadowingLanguage = 'fr' | 'de' | 'en' | 'es' | 'ru';

export interface RecordingHandle {
  stop: () => Promise<RecordedAudio>;
  cancel: () => void;
}

export interface RecordedAudio {
  wav: Blob;
  playbackUrl: string;
  duration: number;
}

const TARGET_SAMPLE_RATE = 16000;
const MAX_RECORDING_MS = 30_000;

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

/**
 * Start capturing the microphone.  The caller must await `stop()` (or call
 * `cancel()`) so the microphone track is always released.
 */
export async function startRecording(): Promise<RecordingHandle> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "Ce navigateur ne permet pas l'accès au microphone. Utilisez Chrome, Edge ou Firefox à jour."
    );
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: true,
    },
  });

  const mimeType = pickMimeType();
  let recorder: MediaRecorder;
  try {
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw error;
  }

  const chunks: BlobPart[] = [];
  const startedAt = performance.now();
  let stopped = false;

  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });
  recorder.start(250);

  const release = () => {
    stream.getTracks().forEach((track) => track.stop());
  };

  const waitForStop = () =>
    new Promise<Blob>((resolve) => {
      const finish = () => resolve(new Blob(chunks, { type: recorder.mimeType || mimeType }));
      if (recorder.state === 'inactive') finish();
      else recorder.addEventListener('stop', finish, { once: true });
    });

  return {
    async stop() {
      if (stopped) {
        throw new Error('Enregistrement déjà terminé.');
      }
      stopped = true;
      if (recorder.state !== 'inactive') recorder.stop();
      const blob = await waitForStop();
      release();
      const duration = (performance.now() - startedAt) / 1000;
      if (blob.size === 0) {
        throw new Error('Aucun son capté. Vérifiez votre microphone.');
      }
      const wav = await toWav16k(blob);
      return {
        wav,
        playbackUrl: URL.createObjectURL(wav),
        duration,
      };
    },
    cancel() {
      if (stopped) return;
      stopped = true;
      if (recorder.state !== 'inactive') {
        recorder.addEventListener('stop', release, { once: true });
        recorder.stop();
      } else {
        release();
      }
    },
  };
}

export function maxRecordingMs(): number {
  return MAX_RECORDING_MS;
}

async function toWav16k(blob: Blob): Promise<Blob> {
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) {
    throw new Error("Le décodage audio n'est pas disponible dans ce navigateur.");
  }

  const arrayBuffer = await blob.arrayBuffer();
  const context = new AudioContextClass();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    throw new Error(
      "Impossible de décoder l'enregistrement. Réessayez avec un autre navigateur."
    );
  } finally {
    void context.close();
  }

  const frames = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
  const OfflineContext =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineContext) {
    throw new Error("Le rééchantillonnage audio n'est pas disponible dans ce navigateur.");
  }

  const offline = new OfflineContext(1, frames, TARGET_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start(0);
  const rendered = await offline.startRendering();
  return encodeWav(rendered.getChannelData(0), TARGET_SAMPLE_RATE);
}

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let index = 0; index < samples.length; index += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += bytesPerSample;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
}

/** Build an SVG path from a series, scaled against an optional shared domain. */
export function seriesPath(
  series: number[],
  width: number,
  height: number,
  options: { domain?: [number, number]; bottom?: number; top?: number } = {}
): string {
  if (series.length < 2) return '';
  const { domain, bottom = 8, top = 8 } = options;
  const usable = height - bottom - top;

  let min: number;
  let max: number;
  if (domain) {
    [min, max] = domain;
  } else {
    const values = series.filter((value) => Number.isFinite(value));
    min = Math.min(...values, 0);
    max = Math.max(...values, 1);
  }
  const span = max - min || 1;

  const points = series.map((value, index) => {
    const x = (index / (series.length - 1)) * width;
    const normalised = Number.isFinite(value) ? (value - min) / span : 0;
    const y = bottom + usable * (1 - Math.max(0, Math.min(1, normalised)));
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return `M ${points.join(' L ')}`;
}
