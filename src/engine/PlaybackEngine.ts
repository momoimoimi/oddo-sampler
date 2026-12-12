import type { AudioSample } from '../types/audio';
import { FULL_FRAME, padFrame, type Pad } from '../types/pad';
import type { VideoSample } from '../types/video';
import { AudioEngine, type AudioPlayRequest } from './AudioEngine';
import { VideoEngine, type VideoPlayRequest } from './VideoEngine';

/**
 * Ties the two engines to pads.
 *
 * A trigger is one event that starts video and audio in the same tick; after that
 * each side runs, loops and ends on its own (they may have different lengths).
 *
 * Polyphony: for now one pad at a time (`CHOKE_ALL`). Audio voices are already keyed
 * by pad id, so letting several pads ring together later means dropping the choke
 * and keeping a voice state per pad.
 */
const CHOKE_ALL = true;
const PREVIEW_VOICE = 'preview';

export type SideState = 'off' | 'playing' | 'ended';

export interface PlaybackSnapshot {
  /** Pad that was triggered last, or null for library preview / nothing. */
  padId: string | null;
  /** Pad whose picture is on screen. Differs from padId after an audio-only pad, which leaves the picture running. */
  videoPadId: string | null;
  /** What is showing, e.g. "PAD 03" or "PREVIEW · drum_loop". */
  label: string | null;
  video: SideState;
  audio: SideState;
  /** Goes up on every trigger, so the UI can flash. */
  seq: number;
  videoRange: [number, number] | null;
  audioRange: [number, number] | null;
}

const IDLE: PlaybackSnapshot = {
  padId: null,
  videoPadId: null,
  label: null,
  video: 'off',
  audio: 'off',
  seq: 0,
  videoRange: null,
  audioRange: null,
};

export function videoRequestFor(pad: Pad | null, v: VideoSample): VideoPlayRequest {
  return {
    sampleId: v.id,
    source: v.source,
    mediaBlob: v.mediaBlob,
    trimStart: v.trimStart,
    trimEnd: v.trimEnd,
    rate: v.playbackSpeed * (pad ? pad.settings.videoPlaybackSpeed : 1),
    loop: pad ? pad.settings.videoLoop : v.loop,
    frame: pad ? padFrame(pad.settings) : FULL_FRAME,
  };
}

export function audioRequestFor(pad: Pad | null, a: AudioSample): AudioPlayRequest {
  return {
    sampleId: a.id,
    trimStart: a.trimStart,
    trimEnd: a.trimEnd,
    volume: a.volume * (pad ? pad.settings.audioVolume : 1),
    rate: a.pitch * (pad ? pad.settings.audioPitch : 1),
    loop: pad ? pad.settings.audioLoop : a.loop,
  };
}

export class PlaybackEngine {
  private snap: PlaybackSnapshot = IDLE;
  private listeners = new Set<() => void>();
  private audioVoice: string | null = null;

  constructor(
    readonly audio: AudioEngine,
    readonly video: VideoEngine,
  ) {
    video.onEnded = () => this.patch({ video: 'ended' });
    audio.onVoiceEnded = (voiceId) => {
      if (voiceId === this.audioVoice) this.patch({ audio: 'ended' });
    };
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): PlaybackSnapshot => this.snap;

  private set(next: PlaybackSnapshot) {
    this.snap = next;
    this.listeners.forEach((fn) => fn());
  }

  private patch(p: Partial<PlaybackSnapshot>) {
    this.set({ ...this.snap, ...p });
  }

  /**
   * Trigger a pad. Samples are passed in already resolved (null = not assigned).
   * A pad with sound but no picture leaves the picture that is running on screen,
   * so a drum pad can play over the last clip.
   */
  triggerPad(pad: Pad, video: VideoSample | null, audio: AudioSample | null): void {
    this.audio.unlock();

    const v = video && pad.settings.videoEnabled ? videoRequestFor(pad, video) : null;
    const a = audio && pad.settings.audioEnabled ? audioRequestFor(pad, audio) : null;
    const keepPicture = !v && !!a && this.snap.video === 'playing' && this.snap.videoPadId !== null;

    if (CHOKE_ALL) {
      if (keepPicture) {
        this.audio.stopAll();
        this.audioVoice = null;
      } else {
        this.stopEngines();
      }
    }

    // one start event for both sides
    let audioOk = false;
    if (a) audioOk = this.audio.play(pad.id, a);
    if (v) this.video.play(v);
    this.audioVoice = audioOk ? pad.id : null;

    this.set({
      padId: pad.id,
      videoPadId: v ? pad.id : keepPicture ? this.snap.videoPadId : null,
      label: pad.name,
      video: v || keepPicture ? 'playing' : 'off',
      audio: audioOk ? 'playing' : 'off',
      seq: this.snap.seq + 1,
      videoRange: v ? [v.trimStart, v.trimEnd] : keepPicture ? this.snap.videoRange : null,
      audioRange: a && audioOk ? [a.trimStart, a.trimEnd] : null,
    });
  }

  /** Library preview: play one sample on its own, with its own settings. */
  previewVideo(v: VideoSample): void {
    this.stopEngines();
    const req = videoRequestFor(null, v);
    this.video.play(req);
    this.set({
      ...IDLE,
      label: `PREVIEW · ${v.name}`,
      video: 'playing',
      seq: this.snap.seq + 1,
      videoRange: [req.trimStart, req.trimEnd],
    });
  }

  previewAudio(a: AudioSample): void {
    this.audio.unlock();
    this.stopEngines();
    const req = audioRequestFor(null, a);
    const ok = this.audio.play(PREVIEW_VOICE, req);
    this.audioVoice = ok ? PREVIEW_VOICE : null;
    this.set({
      ...IDLE,
      label: `PREVIEW · ${a.name}`,
      audio: ok ? 'playing' : 'off',
      seq: this.snap.seq + 1,
      audioRange: ok ? [req.trimStart, req.trimEnd] : null,
    });
  }

  private stopEngines() {
    this.audio.stopAll();
    this.video.stop();
    this.audioVoice = null;
  }

  stop(): void {
    this.stopEngines();
    this.set({ ...this.snap, video: 'off', audio: 'off' });
  }

  isActive(): boolean {
    return this.snap.video === 'playing' || this.snap.audio === 'playing';
  }

  /** Current positions in seconds (null when that side isn't playing). Read every frame by the UI. */
  clock(): { video: number | null; audio: number | null } {
    return {
      video: this.snap.video === 'playing' ? this.video.time() : null,
      audio: this.audioVoice ? this.audio.position(this.audioVoice) : null,
    };
  }

  /** 0..1 progress of whichever side is playing (audio first). */
  progress(): number | null {
    const c = this.clock();
    if (c.audio !== null && this.snap.audioRange) {
      const [s, e] = this.snap.audioRange;
      return (c.audio - s) / (e - s);
    }
    if (c.video !== null && this.snap.videoRange) {
      const [s, e] = this.snap.videoRange;
      return (c.video - s) / (e - s);
    }
    return null;
  }
}
