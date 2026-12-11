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
