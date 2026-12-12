/**
 * An audio sample lives on its own in the AUDIO LIBRARY.
 * The decoded AudioBuffer is kept by the AudioEngine, not here:
 * this object is plain, storable data.
 */

/** Built-in synthesized sounds, used as mock material. */
export type ProceduralAudioId =
  | 'low-drone'
  | 'moog-bass'
  | 'drum-loop'
  | 'soft-lead'
  | 'filter-blips'
  | 'tape-chord'
  | 'noise-sweep';

export type AudioSource =
  | { kind: 'file' }
  | { kind: 'procedural'; generator: ProceduralAudioId };

export interface AudioSample {
  id: string;
  name: string;
  source: AudioSource;
  mediaBlob: Blob | null;
  /** Seconds. */
  duration: number;
  sampleRate: number;
  channels: number;
  /** Peak values 0..1, evenly spread over the whole file. */
  waveformData: number[];
  trimStart: number;
  trimEnd: number;
  /** 0..1.5. Multiplied with the pad's volume and the master volume. */
  volume: number;
  /**
   * Playback rate (1 = original). For now this changes pitch and speed together,
   * like a tape or a classic sampler. Multiplied with the pad's pitch.
   */
  pitch: number;
  /** Default loop setting. Copied to a pad when the sample is assigned. */
  loop: boolean;
  createdAt: number;
}
