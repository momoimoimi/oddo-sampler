import { AudioEngine } from './AudioEngine';
import { PlaybackEngine } from './PlaybackEngine';
import { VideoEngine } from './VideoEngine';

/** One set of engines for the whole app. UI code talks to these, never to Web Audio directly. */
export const audioEngine = new AudioEngine();
export const videoEngine = new VideoEngine();
export const playbackEngine = new PlaybackEngine(audioEngine, videoEngine);
