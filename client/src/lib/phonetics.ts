/**
 * Client-side capture for the WonderWord shadowing laboratory.
 *
 * The browser records with MediaRecorder, monitors live RMS microphone level,
 * decodes the compressed blob with Web Audio API, resamples it to 16 kHz mono,
 * normalizes quiet microphone gain, and encodes a clean PCM WAV.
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
  normF1?: number;
  normF2?: number;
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
  /** Tempo auquel l'apprenant a écouté le modèle (0.75 / 1 / 1.25). */
  rate?: number;
}

export interface PhoneticsAudioQuality {
  snrDb: number;
  clippingRatio: number;
  denoised: boolean;
  filtered: boolean;
  status: 'good' | 'fair' | 'noisy' | 'clipped' | 'silent';
  label: string;
}

export interface PhoneticsWordMatch {
  word: string;
  status: 'matched' | 'missed' | 'substituted';
  heard: string | null;
}

export interface PhoneticsCoach {
  available: boolean;
  provider: 'gemini' | 'praat';
  summary: string;
  tips: string[];
  exercise: string;
}

export interface PhoneticsAnalysis {
  ok: boolean;
  service: string;
  version: string;
  language: string;
  target: { text: string; word: string; ipa: string; vowels: string[] };
  duration: number;
  audioQuality?: PhoneticsAudioQuality;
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
      words?: PhoneticsWordMatch[];
    };
    articulation: { score: number; detail: string };
    rhythm: { score: number; reliable?: boolean; detail: string };
  };
  overall: number;
  advice: string[];
  coach?: PhoneticsCoach;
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
  peak: number;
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
 * Start capturing the microphone with live RMS level feedback (0–100).
 * The caller must await `stop()` (or call `cancel()`) so the microphone track is always released.
 */
export async function startRecording(options?: {
  onLevel?: (level: number) => void;
}): Promise<RecordingHandle> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "Ce navigateur ne permet pas l'accès au microphone. Utilisez Chrome, Edge ou Firefox à jour."
    );
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        // Désactiver l'AGC évite que le navigateur n'amplifie le bruit de fond pendant les pauses
        // (la normalisation douce est appliquée proprement après la capture).
        autoGainControl: false,
      },
    });
  } catch (error) {
    const name = (error as { name?: string })?.name;
    // Seules des contraintes non supportées justifient un second essai « audio: true » :
    // un refus d'autorisation ou l'absence de micro échoueraient de la même façon.
    if (name !== 'OverconstrainedError' && name !== 'TypeError') {
      throw new Error(microphoneErrorMessage(name));
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (fallbackError) {
      throw new Error(microphoneErrorMessage((fallbackError as { name?: string })?.name));
    }
  }

  const mimeType = pickMimeType();
  let recorder: MediaRecorder;
  try {
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw error;
  }

  // Live VU-meter via Web Audio AnalyserNode
  let meterCtx: AudioContext | null = null;
  let meterTimer: number | null = null;
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (options?.onLevel && AudioContextClass) {
    try {
      meterCtx = new AudioContextClass();
      if (meterCtx.state === 'suspended') {
        void meterCtx.resume().catch(() => {});
      }
      const source = meterCtx.createMediaStreamSource(stream);
      const analyser = meterCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      meterTimer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sumSq = 0;
        for (let i = 0; i < buf.length; i++) {
          sumSq += buf[i] * buf[i];
        }
        const rms = Math.sqrt(sumSq / buf.length);
        // Échelle logarithmique intuitive 0..100
        const pct = Math.min(100, Math.max(0, Math.round(Math.pow(rms * 5.5, 0.65) * 100)));
        options.onLevel?.(pct);
      }, 80);
    } catch {
      // Le VU-mètre est purement indicatif
    }
  }

  const chunks: BlobPart[] = [];
  const startedAt = performance.now();
  let stopped = false;

  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });
  // iOS Safari (audio/mp4) produit des fragments illisibles par decodeAudioData avec un timeslice court
  const actualMime = (recorder.mimeType || mimeType || '').toLowerCase();
  if (actualMime.includes('mp4') || actualMime.includes('aac')) {
    recorder.start();
  } else {
    recorder.start(200);
  }

  const release = () => {
    if (meterTimer !== null) {
      window.clearInterval(meterTimer);
      meterTimer = null;
    }
    if (meterCtx) {
      void meterCtx.close().catch(() => {});
      meterCtx = null;
    }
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
      const { wav, peak } = await toWav16k(blob);
      return {
        wav,
        playbackUrl: URL.createObjectURL(wav),
        duration,
        peak,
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

function microphoneErrorMessage(name?: string): string {
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return "Accès au microphone refusé. Autorisez le micro pour ce site (icône à gauche de l'adresse), puis réessayez.";
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Aucun microphone détecté. Branchez ou activez un micro, puis réessayez.';
    case 'NotReadableError':
    case 'AbortError':
      return 'Le microphone est déjà utilisé par une autre application (visio, enregistreur…). Fermez-la puis réessayez.';
    default:
      return "Impossible d'accéder au microphone. Vérifiez les permissions du navigateur.";
  }
}

export function maxRecordingMs(): number {
  return MAX_RECORDING_MS;
}

async function toWav16k(blob: Blob): Promise<{ wav: Blob; peak: number }> {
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
  let rawChannel: Float32Array;

  const OfflineContext =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  if (OfflineContext) {
    try {
      const offline = new OfflineContext(1, frames, TARGET_SAMPLE_RATE);
      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start(0);
      const rendered = await offline.startRendering();
      rawChannel = rendered.getChannelData(0);
    } catch {
      rawChannel = resampleBufferLinear(decoded, TARGET_SAMPLE_RATE, frames);
    }
  } else {
    rawChannel = resampleBufferLinear(decoded, TARGET_SAMPLE_RATE, frames);
  }
  let peak = 0;
  for (let i = 0; i < rawChannel.length; i++) {
    const abs = Math.abs(rawChannel[i]);
    if (abs > peak) peak = abs;
  }

  // Normalisation douce si un micro portable capte faiblement (sans amplifier le silence pur < 0.01)
  let samples = rawChannel;
  if (peak >= 0.01 && peak < 0.85) {
    const gain = 0.85 / peak;
    samples = new Float32Array(rawChannel.length);
    for (let i = 0; i < rawChannel.length; i++) {
      samples[i] = rawChannel[i] * gain;
    }
  }

  return {
    wav: encodeWav(samples, TARGET_SAMPLE_RATE),
    peak,
  };
}

function resampleBufferLinear(
  decoded: AudioBuffer,
  targetRate: number,
  targetFrames: number
): Float32Array {
  const numChannels = decoded.numberOfChannels;
  const srcLength = decoded.length;
  const mono = new Float32Array(srcLength);
  for (let ch = 0; ch < numChannels; ch++) {
    const chData = decoded.getChannelData(ch);
    for (let i = 0; i < srcLength; i++) {
      mono[i] += chData[i] / numChannels;
    }
  }
  const ratio = decoded.sampleRate / targetRate;
  const out = new Float32Array(targetFrames);
  for (let i = 0; i < targetFrames; i++) {
    const srcPos = i * ratio;
    const idx = Math.min(srcLength - 1, Math.floor(srcPos));
    const nextIdx = Math.min(srcLength - 1, idx + 1);
    const frac = srcPos - idx;
    out[i] = mono[idx] * (1 - frac) + mono[nextIdx] * frac;
  }
  return out;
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

/**
 * Build an SVG path from a series, scaled against an optional shared domain.
 * When `skipZeros` is true (e.g. F0 pitch tracks where 0 = unvoiced consonant),
 * short 1–2 frame unvoiced gaps are bridged smoothly and longer gaps break the path
 * instead of plunging vertically to the chart floor.
 */
export function seriesPath(
  series: number[],
  width: number,
  height: number,
  options: { domain?: [number, number]; bottom?: number; top?: number; skipZeros?: boolean } = {}
): string {
  if (series.length < 2) return '';
  const { domain, bottom = 8, top = 8, skipZeros = false } = options;
  const usable = height - bottom - top;

  const prepared = [...series];
  if (skipZeros) {
    // Interpoler les micro-coupures sourdes de 1 à 2 trames (~25–50 ms) pour une courbe F0 lisse
    for (let i = 1; i < prepared.length - 1; i++) {
      if (prepared[i] <= 0 && prepared[i - 1] > 0) {
        if (prepared[i + 1] > 0) {
          prepared[i] = (prepared[i - 1] + prepared[i + 1]) / 2;
        } else if (i + 2 < prepared.length && prepared[i + 1] <= 0 && prepared[i + 2] > 0) {
          prepared[i] = (2 * prepared[i - 1] + prepared[i + 2]) / 3;
          prepared[i + 1] = (prepared[i - 1] + 2 * prepared[i + 2]) / 3;
        }
      }
    }
  }

  let min: number;
  let max: number;
  if (domain) {
    [min, max] = domain;
  } else {
    const values = prepared.filter((v) => Number.isFinite(v) && (!skipZeros || v > 0));
    min = values.length > 0 ? Math.min(...values) : 0;
    max = values.length > 0 ? Math.max(...values) : 1;
  }
  const span = max - min || 1;

  const commands: string[] = [];
  let penDown = false;

  for (let index = 0; index < prepared.length; index++) {
    const value = prepared[index];
    if (!Number.isFinite(value) || (skipZeros && value <= 0)) {
      penDown = false;
      continue;
    }
    const x = (index / (prepared.length - 1)) * width;
    const normalised = (value - min) / span;
    const y = bottom + usable * (1 - Math.max(0, Math.min(1, normalised)));
    commands.push(`${penDown ? 'L' : 'M'} ${x.toFixed(1)},${y.toFixed(1)}`);
    penDown = true;
  }

  return commands.join(' ');
}
