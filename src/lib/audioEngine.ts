import type { ParsedPart } from './musicxmlParser';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class ChoirAudioEngine {
  private ctx: AudioContext | null = null;
  private partGains = new Map<string, GainNode>();
  private parts: ParsedPart[] = [];
  private baseBpm = 100;
  private speedMultiplier = 1.0;

  private isPlaying = false;
  private currentBeat = 0;
  private lastTickTime = 0;
  private scheduledUntilBeat = 0;
  private schedulerId: number | null = null;
  private activeOscillators = new Set<OscillatorNode>();

  // Bucle A-B y conteo previo
  private loopStartBeat: number | null = null;
  private loopEndBeat: number | null = null;
  private stopAtBeat: number | null = null;
  private onStopAtBeatReached?: () => void;
  private countInTimeouts: number[] = [];

  public totalBeats = 0;
  public onBeatUpdate?: (beat: number) => void;
  public onEnded?: () => void;
  public onCountInTick?: (beatNum: number | null) => void;

  public load(parts: ParsedPart[], tempoBpm: number, totalBeats: number) {
    this.stop();
    this.parts = parts;
    this.baseBpm = tempoBpm;
    this.totalBeats = totalBeats;
    this.currentBeat = 0;
    this.loopStartBeat = null;
    this.loopEndBeat = null;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    for (const part of this.parts) {
      if (!this.partGains.has(part.id)) {
        const gain = this.ctx.createGain();
        gain.gain.value = 0.8;
        gain.connect(this.ctx.destination);
        this.partGains.set(part.id, gain);
      }
    }
    return this.ctx;
  }

  public setPartVolume(partId: string, volume: number) {
    const ctx = this.ensureContext();
    const gain = this.partGains.get(partId);
    if (gain) {
      gain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), ctx.currentTime, 0.03);
    }
  }

  public setSpeed(multiplier: number) {
    this.speedMultiplier = Math.max(0.5, Math.min(1.25, multiplier));
  }

  public setLoop(startBeat: number | null, endBeat: number | null) {
    if (startBeat !== null && endBeat !== null && endBeat > startBeat) {
      this.loopStartBeat = startBeat;
      this.loopEndBeat = endBeat;
    } else {
      this.loopStartBeat = null;
      this.loopEndBeat = null;
    }
  }

  public setStopAtBeat(beat: number | null, onReached?: () => void) {
    this.stopAtBeat = beat;
    this.onStopAtBeatReached = onReached;
  }

  public seek(beat: number) {
    const wasPlaying = this.isPlaying;
    if (wasPlaying) this.pause();
    this.currentBeat = Math.max(0, Math.min(this.totalBeats, beat));
    this.onBeatUpdate?.(this.currentBeat);
    if (wasPlaying) this.play(false);
  }

  public playReferencePitch(midi: number) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.value = midiToFreq(midi);

    filter.type = 'lowpass';
    filter.frequency.value = 1100;

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.35, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

    osc.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 1.25);
  }

  private playClick(accent: boolean) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 1050 : 780, now);

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(accent ? 0.35 : 0.22, now + 0.005);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(env);
    env.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.08);
  }

  private clearCountIn() {
    this.countInTimeouts.forEach((id) => clearTimeout(id));
    this.countInTimeouts = [];
    this.onCountInTick?.(null);
  }

  public play(useCountIn = false) {
    if (this.isPlaying || this.parts.length === 0) return;
    this.ensureContext();
    this.clearCountIn();

    // Si hay bucle activo y el cursor está fuera, ir al inicio del bucle
    if (
      this.loopStartBeat !== null &&
      this.loopEndBeat !== null &&
      (this.currentBeat < this.loopStartBeat || this.currentBeat >= this.loopEndBeat)
    ) {
      this.currentBeat = this.loopStartBeat;
      this.onBeatUpdate?.(this.currentBeat);
    } else if (this.currentBeat >= this.totalBeats - 0.1) {
      this.currentBeat = 0;
    }

    if (!useCountIn) {
      this.startPlaybackImmediate();
      return;
    }

    // Conteo previo de 4 tiempos al tempo actual
    const beatMs = (60 / (this.baseBpm * this.speedMultiplier)) * 1000;
    this.isPlaying = true;

    for (let i = 0; i < 4; i++) {
      const id = window.setTimeout(() => {
        if (!this.isPlaying) return;
        this.playClick(i === 0);
        this.onCountInTick?.(i + 1);
      }, i * beatMs);
      this.countInTimeouts.push(id);
    }

    const startId = window.setTimeout(() => {
      if (!this.isPlaying) return;
      this.onCountInTick?.(null);
      this.startPlaybackImmediate();
    }, 4 * beatMs);
    this.countInTimeouts.push(startId);
  }

  private startPlaybackImmediate() {
    if (!this.ctx) return;
    this.isPlaying = true;
    this.lastTickTime = this.ctx.currentTime;
    this.scheduledUntilBeat = this.currentBeat;

    this.scheduleWindow();
    if (this.schedulerId !== null) clearInterval(this.schedulerId);
    this.schedulerId = window.setInterval(() => this.tick(), 40);
  }

  private stopActiveOscillators() {
    this.activeOscillators.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // ya detenido
      }
    });
    this.activeOscillators.clear();
  }

  private tick() {
    if (!this.isPlaying || !this.ctx) return;

    const now = this.ctx.currentTime;
    const elapsedSec = now - this.lastTickTime;
    const beatsPerSec = (this.baseBpm * this.speedMultiplier) / 60;

    this.currentBeat += elapsedSec * beatsPerSec;
    this.lastTickTime = now;

    // Verificar fin de fragmento único (modo Escucha y Repite)
    if (this.stopAtBeat !== null && this.currentBeat >= this.stopAtBeat) {
      const cb = this.onStopAtBeatReached;
      this.stopAtBeat = null;
      this.onStopAtBeatReached = undefined;
      this.pause();
      cb?.();
      return;
    }

    // Verificar reinicio de bucle A-B
    if (
      this.loopStartBeat !== null &&
      this.loopEndBeat !== null &&
      this.currentBeat >= this.loopEndBeat
    ) {
      this.stopActiveOscillators();
      this.currentBeat = this.loopStartBeat;
      this.scheduledUntilBeat = this.loopStartBeat;
      this.onBeatUpdate?.(this.currentBeat);
      this.scheduleWindow();
      return;
    }

    this.onBeatUpdate?.(this.currentBeat);

    if (this.currentBeat >= this.totalBeats) {
      this.pause();
      this.currentBeat = 0;
      this.onBeatUpdate?.(0);
      this.onEnded?.();
      return;
    }

    this.scheduleWindow();
  }

  private scheduleWindow() {
    if (!this.ctx) return;
    const beatsPerSec = (this.baseBpm * this.speedMultiplier) / 60;
    const lookaheadBeats = 0.25 * beatsPerSec;
    let windowEnd = this.currentBeat + lookaheadBeats;

    if (this.loopEndBeat !== null) {
      windowEnd = Math.min(windowEnd, this.loopEndBeat);
    }

    for (const part of this.parts) {
      const partGain = this.partGains.get(part.id);
      if (!partGain) continue;

      for (const note of part.notes) {
        if (note.startBeat >= this.scheduledUntilBeat && note.startBeat < windowEnd) {
          const offsetBeats = note.startBeat - this.currentBeat;
          const startTime = this.ctx.currentTime + Math.max(0, offsetBeats / beatsPerSec);
          const durationSec = Math.max(0.08, (note.durationBeats / beatsPerSec) * 0.95);
          this.triggerVocalTone(note.midi, startTime, durationSec, partGain);
        }
      }
    }

    this.scheduledUntilBeat = Math.max(this.scheduledUntilBeat, windowEnd);
  }

  private triggerVocalTone(midi: number, startTime: number, durationSec: number, dest: GainNode) {
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midi), startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, startTime);
    filter.Q.value = 1.5;

    const attack = Math.min(0.05, durationSec * 0.25);
    const release = Math.min(0.08, durationSec * 0.3);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.22, startTime + attack);
    env.gain.setValueAtTime(0.22, Math.max(startTime + attack, startTime + durationSec - release));
    env.gain.linearRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);

    this.activeOscillators.add(osc);
    osc.onended = () => {
      this.activeOscillators.delete(osc);
      osc.disconnect();
      filter.disconnect();
      env.disconnect();
    };

    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }

  public pause() {
    this.isPlaying = false;
    this.clearCountIn();
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    this.stopActiveOscillators();
  }

  public stop() {
    this.pause();
    this.currentBeat = 0;
  }

  public dispose() {
    this.stop();
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
    this.partGains.clear();
  }
}