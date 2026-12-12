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

/** The screen's shape. Framing always crops to this. */
export const SCREEN_ASPECT = 4 / 3;

export interface FrameGeometry {
  /** Visible part of the source, in source pixels. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Where it lands on the target, in target pixels (centred; bars around it if it doesn't fill). */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  /** Target pixels per source pixel. */
  scale: number;
}

/**
 * How a framing maps a source picture onto a target (screen, pad window).
 *
 * zoom 1 = the whole picture fits (bars where shapes differ). Zooming in grows the
 * picture on the *target's* shape, so a tall phone video fills the 4:3 screen once
 * zoom reaches `fillZoom`, and the side bars are gone. Pan x / y (-1..1) slides the
 * visible window inside the picture, only along a side that is cropped.
 * Shared by the engine (drawing), the editor (crop box) and pad thumbnails.
 */
export function frameGeometry(srcW: number, srcH: number, f: VideoFrame, W: number, H: number): FrameGeometry {
  const scale = Math.min(W / srcW, H / srcH) * f.zoom;
  const sw = Math.min(srcW, W / scale);
  const sh = Math.min(srcH, H / scale);
  const sx = ((srcW - sw) / 2) * (1 + f.x);
  const sy = ((srcH - sh) / 2) * (1 + f.y);
  const dw = sw * scale;
  const dh = sh * scale;
  return { sx, sy, sw, sh, dx: (W - dw) / 2, dy: (H - dh) / 2, dw, dh, scale };
}

/** Zoom at which a picture exactly fills the target (no bars). 1 when the shapes match. */
export function fillZoom(srcW: number, srcH: number, W = SCREEN_ASPECT, H = 1): number {
  if (!srcW || !srcH) return 1;
  const fit = Math.min(W / srcW, H / srcH);
  const cover = Math.max(W / srcW, H / srcH);
  return cover / fit;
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

/** Vertical (phone / SNS) shape, used by recording and its monitor. */
export const VERTICAL_ASPECT = 9 / 16;

/**
 * The framing to use on a target of another shape (e.g. a 9:16 recording).
 * It always fills the target (no bars), and any zoom the pad has beyond "fill"
 * on the 4:3 screen is kept, so a close-up stays a close-up. Pan carries over.
 */
export function frameForAspect(srcW: number, srcH: number, f: VideoFrame, aspect: number): VideoFrame {
  const fillScreen = fillZoom(srcW, srcH, SCREEN_ASPECT, 1);
  const fillTarget = fillZoom(srcW, srcH, aspect, 1);
  const extra = Math.max(1, f.zoom / fillScreen);
  return { zoom: fillTarget * extra, x: f.x, y: f.y };
}
