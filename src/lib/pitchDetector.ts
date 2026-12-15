export interface PitchSample {
  frequency: number;
  midi: number; // Nota MIDI decimal (ej. 60.0 = Do4 exacto, 60.5 = 50 cents arriba)
  rms: number;
}

const MIN_FREQ = 65;   // ~Do2 (Bajo profundo)
const MAX_FREQ = 1050; // ~Do6 (Soprano agudo)
const RMS_THRESHOLD = 0.015; // Puerta de ruido para ignorar respiraciones o ruido de fondo

function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

/**
 * Autocorrelación normalizada con interpolación parabólica para voz humana
 */
function detectPitchAutocorrelation(buffer: Float32Array, sampleRate: number): PitchSample | null {
  const size = buffer.length;

  // 1. Calcular volumen (RMS)
  let sumSq = 0;
  for (let i = 0; i < size; i++) {
    sumSq += buffer[i] * buffer[i];
  }
  const rms = Math.sqrt(sumSq / size);
  if (rms < RMS_THRESHOLD) return null;

  // 2. Rango de desfases (lags) válidos para voz humana
  const minLag = Math.floor(sampleRate / MAX_FREQ);
  const maxLag = Math.min(Math.floor(sampleRate / MIN_FREQ), Math.floor(size / 2));

  // 3. Calcular autocorrelación normalizada
  const correlations = new Float32Array(maxLag + 1);
  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let diff = 0;
    let normA = 0;
    let normB = 0;
    const limit = size - lag;

    for (let i = 0; i < limit; i++) {
      const a = buffer[i];
      const b = buffer[i + lag];
      diff += a * b;
      normA += a * a;
      normB += b * b;
    }

    const denom = Math.sqrt(normA * normB);
    const corr = denom > 0 ? diff / denom : 0;
    correlations[lag] = corr;

    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  // Exigir buena periodicidad para evitar falsos positivos con consonantes/ruido
  if (bestLag === -1 || bestCorr < 0.78) return null;

  // 4. Refinar con interpolación parabólica alrededor del pico
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const prev = correlations[bestLag - 1];
    const curr = correlations[bestLag];
    const next = correlations[bestLag + 1];
    const denom = 2 * (prev - 2 * curr + next);
    if (Math.abs(denom) > 1e-6) {
      refinedLag = bestLag + (prev - next) / denom;
    }
  }

  const frequency = sampleRate / refinedLag;
  if (frequency < MIN_FREQ || frequency > MAX_FREQ) return null;

  return {
    frequency,
    midi: freqToMidi(frequency),
    rms,
  };
}

export class VocalPitchDetector {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private buffer: Float32Array<ArrayBuffer> | null = null;
  private smoothedMidi: number | null = null;

  public async start(): Promise<void> {
    if (this.ctx && this.stream) return;

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
    });

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();

    const source = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    source.connect(this.analyser);

    this.buffer = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    this.smoothedMidi = null;
  }

  public getCurrentPitch(): PitchSample | null {
    if (!this.analyser || !this.buffer || !this.ctx) return null;

    this.analyser.getFloatTimeDomainData(this.buffer);
    const sample = detectPitchAutocorrelation(this.buffer, this.ctx.sampleRate);

    if (!sample) {
      this.smoothedMidi = null;
      return null;
    }

    // Suavizado ligero para evitar vibración visual si no hay un salto grande (>1.5 semitonos)
    if (this.smoothedMidi !== null && Math.abs(sample.midi - this.smoothedMidi) < 1.5) {
      this.smoothedMidi = this.smoothedMidi * 0.55 + sample.midi * 0.45;
    } else {
      this.smoothedMidi = sample.midi;
    }

    return {
      ...sample,
      midi: this.smoothedMidi,
    };
  }

  public stop(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.analyser = null;
    this.buffer = null;
    this.smoothedMidi = null;
  }
}