/**
 * A video sample lives on its own in the VIDEO LIBRARY.
 * It never carries sound: any audio track inside an imported file is ignored
 * (the element is muted). Sound always comes from an AudioSample.
 */

/** Built-in generated clips, used as mock material. Drawn live on a canvas. */
export type ProceduralVideoId =
  | 'night-city'
  | 'sunset-bands'
  | 'poly-spin'
  | 'glitch-grid'
  | 'tunnel'
  | 'rain-window';

export type VideoSource =
  /** Imported or recorded file. The bytes are in `mediaBlob`. */
  | { kind: 'file' }
  /** Generated on the fly; no bytes to store. */
  | { kind: 'procedural'; generator: ProceduralVideoId };

export interface VideoSample {
  id: string;
  name: string;
  source: VideoSource;
  mediaBlob: Blob | null;
  thumbnailBlob: Blob | null;
  /** Seconds. */
  duration: number;
  width: number;
  height: number;
  frameRate: number | null;
  /** Seconds from the start of the media. */
  trimStart: number;
  /** Seconds from the start of the media. Always > trimStart. */
  trimEnd: number;
  /** 1 = normal speed. Multiplied with the pad's own speed. */
  playbackSpeed: number;
  /** Default loop setting. Copied to a pad when the sample is assigned. */
  loop: boolean;
  createdAt: number;
}

/** A sample's picture size, with a 4:3 fallback when unknown. */
export function sampleSize(sample: VideoSample): [number, number] {
  return sample.width > 0 && sample.height > 0 ? [sample.width, sample.height] : [4, 3];
}
