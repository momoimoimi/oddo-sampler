import type { AudioSample } from './audio';
import type { Pad } from './pad';
import type { VideoSample } from './video';

/**
 * Samples are stored once in their library and referenced by id from pads,
 * so one clip used on five pads is still one blob.
 */
export interface Project {
  id: string;
  name: string;
  videos: VideoSample[];
  audios: AudioSample[];
  pads: Pad[];
  masterVolume: number;
  createdAt: number;
  updatedAt: number;
}
