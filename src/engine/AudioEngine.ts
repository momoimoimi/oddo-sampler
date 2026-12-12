/**
 * Plays decoded audio through the Web Audio API.
 *
 * - Sample data (AudioBuffer) and playback state (voices) are kept apart.
 * - An AudioBufferSourceNode can only start once, so a new one is made on every trigger.
 * - Signal path per voice:  source -> voice gain -> master gain -> analyser -> speakers
 *   Effects will slot in between voice gain and master later.
 */

export interface AudioPlayRequest {
  sampleId: string;
  trimStart: number;
  trimEnd: number;
  /** Linear gain for this voice. */
  volume: number;
  /** Playback rate. Changes pitch and speed together. */
  rate: number;
  loop: boolean;
}

interface Voice {
  req: AudioPlayRequest;
  source: AudioBufferSourceNode;
  gain: GainNode;
  startTime: number;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private voices = new Map<string, Voice>();
  private masterVolume = 0.8;

  /** Called when a voice finishes on its own (not when stopped). */
  onVoiceEnded: ((voiceId: string) => void) | null = null;

  static isSupported(): boolean {
    return typeof window !== 'undefined' && ('AudioContext' in window || 'webkitAudioContext' in window);
  }

  /** The context is made lazily. Browsers keep it silent until a user gesture calls `unlock`. */
  context(): AudioContext {
    if (!this.ctx) {
      const Ctor: typeof AudioContext =
        window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor({ latencyHint: 'interactive' });
      const master = ctx.createGain();
      master.gain.value = this.masterVolume;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      master.connect(analyser);
      analyser.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      this.analyser = analyser;
    }
    return this.ctx;
  }

  /** Call from a pointer/key handler. Needed on iOS Safari and Chrome autoplay rules. */
  unlock(): void {
    const ctx = this.context();
    if (ctx.state !== 'running') void ctx.resume();
  }

  setBuffer(sampleId: string, buffer: AudioBuffer): void {
    this.buffers.set(sampleId, buffer);
  }

  hasBuffer(sampleId: string): boolean {
    return this.buffers.has(sampleId);
  }

  release(sampleId: string): void {
    for (const [voiceId, v] of this.voices) if (v.req.sampleId === sampleId) this.stop(voiceId);
    this.buffers.delete(sampleId);
  }

  async decode(data: ArrayBuffer): Promise<AudioBuffer> {
    const ctx = this.context();
    // Safari still has the callback form only on older versions.
    return new Promise((resolve, reject) => {
      const p = ctx.decodeAudioData(data, resolve, reject);
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  }

  setMasterVolume(v: number): void {
    this.masterVolume = v;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.01);
  }

  /** Returns false when there is no buffer for the sample. */
  play(voiceId: string, req: AudioPlayRequest): boolean {
    const buffer = this.buffers.get(req.sampleId);
    if (!buffer) return false;
    const ctx = this.context();
    this.stop(voiceId);

    const start = Math.max(0, Math.min(req.trimStart, buffer.duration));
    const end = Math.max(start + 0.01, Math.min(req.trimEnd, buffer.duration));
    const rate = Math.max(0.05, req.rate);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = req.volume;
    source.connect(gain);
    gain.connect(this.master!);

    const now = ctx.currentTime;
    if (req.loop) {
      source.loop = true;
      source.loopStart = start;
      source.loopEnd = end;
      source.start(now, start);
    } else {
      source.start(now, start);
      source.stop(now + (end - start) / rate);
    }

    const voice: Voice = { req: { ...req, trimStart: start, trimEnd: end, rate }, source, gain, startTime: now };
    source.onended = () => {
      if (this.voices.get(voiceId) === voice) {
        this.voices.delete(voiceId);
        this.onVoiceEnded?.(voiceId);
      }
    };
    this.voices.set(voiceId, voice);
    return true;
  }

  /** Stops with a very short fade so it doesn't click. */
  stop(voiceId: string): void {
    const v = this.voices.get(voiceId);
    if (!v || !this.ctx) return;
    this.voices.delete(voiceId);
    const now = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, 0.006);
    try {
      v.source.stop(now + 0.04);
    } catch {
      /* already stopped */
    }
  }

  stopAll(): void {
    for (const id of [...this.voices.keys()]) this.stop(id);
  }

  isPlaying(voiceId: string): boolean {
    return this.voices.has(voiceId);
  }

  /** Position inside the sample, in seconds of the original media. */
  position(voiceId: string): number | null {
    const v = this.voices.get(voiceId);
    if (!v || !this.ctx) return null;
    const played = (this.ctx.currentTime - v.startTime) * v.req.rate;
    const len = v.req.trimEnd - v.req.trimStart;
    if (v.req.loop) return v.req.trimStart + (played % len);
    return Math.min(v.req.trimEnd, v.req.trimStart + played);
  }

  private recDest: MediaStreamAudioDestinationNode | null = null;

  /** A stream of everything that comes out of the master (for recording). */
  startRecordStream(): MediaStream {
    const ctx = this.context();
    this.stopRecordStream();
    // a fresh one each time: the recorder stops its tracks when it's done
    this.recDest = ctx.createMediaStreamDestination();
    this.analyser!.connect(this.recDest);
    return this.recDest.stream;
  }

  stopRecordStream(): void {
    if (!this.recDest || !this.analyser) return;
    try {
      this.analyser.disconnect(this.recDest);
    } catch {
      /* wasn't connected */
    }
    this.recDest = null;
  }

  /** Fills `out` with the current output waveform (-1..1). Returns false before audio has started. */
  readScope(out: Float32Array<ArrayBuffer>): boolean {
    if (!this.analyser) return false;
    this.analyser.getFloatTimeDomainData(out);
    return true;
  }
}
