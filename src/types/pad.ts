export interface PadSettings {
  videoEnabled: boolean;
  audioEnabled: boolean;
  videoLoop: boolean;
  audioLoop: boolean;
  /** 0..1.5, multiplied with the sample volume. */
  audioVolume: number;
  /** Rate multiplier, multiplied with the sample pitch. */
  audioPitch: number;
  /** Rate multiplier, multiplied with the sample speed. */
  videoPlaybackSpeed: number;
  /** Framing: 1 = whole picture, 2 = twice as close, up to MAX_ZOOM. */
  videoZoom: number;
  /** Framing centre, -1 (left/top edge) .. 0 (middle) .. 1 (right/bottom edge). Only matters when zoomed. */
  videoPanX: number;
  videoPanY: number;
}

export const MAX_ZOOM = 8;

export interface VideoFrame {
  zoom: number;
  x: number;
  y: number;
}

export const FULL_FRAME: VideoFrame = { zoom: 1, x: 0, y: 0 };

export function padFrame(s: PadSettings): VideoFrame {
  return { zoom: s.videoZoom, x: s.videoPanX, y: s.videoPanY };
}

/**
 * The visible part of a picture for a framing, as fractions of the full picture.
 * Shared by the engine (drawing), the editor (crop box) and the pad thumbnail.
 */
export function frameRect(f: VideoFrame): { left: number; top: number; size: number } {
  const size = 1 / f.zoom;
  return { left: ((1 - size) / 2) * (1 + f.x), top: ((1 - size) / 2) * (1 + f.y), size };
}

/**
 * A pad only points at samples. Video and audio are assigned independently:
 * changing one never touches the other. Both may be null.
 */
export interface Pad {
  id: string;
  name: string;
  videoSampleId: string | null;
  audioSampleId: string | null;
  settings: PadSettings;
}

export type PadKind = 'av' | 'video' | 'audio' | 'empty';

export function padKind(pad: Pad): PadKind {
  if (pad.videoSampleId && pad.audioSampleId) return 'av';
  if (pad.videoSampleId) return 'video';
  if (pad.audioSampleId) return 'audio';
  return 'empty';
}

export const PAD_COUNT = 16;

export function defaultPadSettings(): PadSettings {
  return {
    videoEnabled: true,
    audioEnabled: true,
    videoLoop: true,
    audioLoop: false,
    audioVolume: 1,
    audioPitch: 1,
    videoPlaybackSpeed: 1,
    videoZoom: 1,
    videoPanX: 0,
    videoPanY: 0,
  };
}

export function createEmptyPads(): Pad[] {
  return Array.from({ length: PAD_COUNT }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return {
      id: `pad-${n}`,
      name: `PAD ${n}`,
      videoSampleId: null,
      audioSampleId: null,
      settings: defaultPadSettings(),
    };
  });
}
