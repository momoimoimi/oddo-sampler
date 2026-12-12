import { useSyncExternalStore } from 'react';
import { audioEngine, playbackEngine, videoEngine } from '../engine';

/**
 * Records the screen and the sound straight from the app (canvas + master out)
 * into one video file. Much cleaner than a phone's screen recording, which
 * fights the app for the audio.
 */

export interface Take {
  blob: Blob;
  url: string;
  fileName: string;
  mime: string;
  seconds: number;
  width: number;
  height: number;
  /** Downloaded or shared at least once, so closing the panel loses nothing. */
  saved: boolean;
}

/* ---------------- shape of the recording ---------------- */

export type RecFormat = '4:3' | '9:16';

/** Output size per shape. 9:16 is the usual size for Reels / TikTok / Shorts. */
export const REC_SIZE: Record<RecFormat, [number, number]> = {
  '4:3': [1280, 960],
  '9:16': [1080, 1920],
};

const FORMAT_KEY = 'oddo.recFormat';
let format: RecFormat = (() => {
  try {
    return localStorage.getItem(FORMAT_KEY) === '9:16' ? '9:16' : '4:3';
  } catch {
    return '4:3';
  }
})();
const formatListeners = new Set<() => void>();

export function setRecFormat(f: RecFormat): void {
  if (status.state === 'recording') return;
  format = f;
  try {
    localStorage.setItem(FORMAT_KEY, f);
  } catch {
    /* private mode: just not remembered */
  }
  formatListeners.forEach((l) => l());
}

export function useRecFormat(): RecFormat {
  return useSyncExternalStore(
    (l) => {
      formatListeners.add(l);
      return () => formatListeners.delete(l);
    },
    () => format,
  );
}

export type RecState =
  | { state: 'idle' }
  | { state: 'recording'; startedAt: number }
  | { state: 'take'; take: Take }
  | { state: 'error'; message: string };

let status: RecState = { state: 'idle' };
const listeners = new Set<() => void>();

function set(s: RecState) {
  status = s;
  listeners.forEach((l) => l());
}

export function useRecorder(): RecState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

export function recorderState(): RecState {
  return status;
}

/** MP4 first (what SNS apps want), WebM if the browser can't make MP4. */
const FORMATS = [
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

function pickFormat(): string | undefined {
  return FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
}

let recorder: MediaRecorder | null = null;
let tracks: MediaStreamTrack[] = [];

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Call from a click: it also wakes up the audio. */
export function startRecording(): void {
  if (status.state === 'recording') return;
  if (status.state === 'take') discardTake();
  if (!canRecord()) {
    set({ state: 'error', message: 'This browser cannot record. Try Chrome, Edge or a recent Safari.' });
    return;
  }
  try {
    audioEngine.unlock();
    const [width, height] = REC_SIZE[format];
    const video = videoEngine.startCapture(width, height, 30);
    const audio = audioEngine.startRecordStream();
    tracks = [...video.getVideoTracks(), ...audio.getAudioTracks()];
    const mime = pickFormat();
    const rec = new MediaRecorder(new MediaStream(tracks), {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: width * height > 1.5e6 ? 10_000_000 : 8_000_000,
      audioBitsPerSecond: 192_000,
    });
    const chunks: Blob[] = [];
    const startedAt = performance.now();
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    rec.onstop = () => {
      cleanup();
      const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
      const blob = new Blob(chunks, { type });
      if (!blob.size) {
        set({ state: 'error', message: 'Nothing was recorded.' });
        return;
      }
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      set({
        state: 'take',
        take: {
          blob,
          url: URL.createObjectURL(blob),
          fileName: `oddo_${stamp()}.${ext}`,
          mime: type,
          seconds: (performance.now() - startedAt) / 1000,
          width,
          height,
          saved: false,
        },
      });
    };
    rec.onerror = () => {
      cleanup();
      set({ state: 'error', message: 'Recording stopped because of an error.' });
    };
    rec.start(1000);
    recorder = rec;
    set({ state: 'recording', startedAt });
  } catch (e) {
    cleanup();
    set({ state: 'error', message: e instanceof Error ? e.message : String(e) });
  }
}

/** Stops recording, and the performance with it (the panel would hide the STOP key). */
export function stopRecording(): void {
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  playbackEngine.stop();
}

function markSaved(take: Take) {
  if (status.state === 'take' && status.take === take) set({ state: 'take', take: { ...take, saved: true } });
}

function cleanup() {
  tracks.forEach((t) => t.stop());
  tracks = [];
  videoEngine.stopCapture();
  audioEngine.stopRecordStream();
  recorder = null;
}

export function discardTake(): void {
  if (status.state === 'take') URL.revokeObjectURL(status.take.url);
  set({ state: 'idle' });
}

export function downloadTake(take: Take): void {
  const a = document.createElement('a');
  a.href = take.url;
  a.download = take.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  markSaved(take);
}

function takeFile(take: Take): File {
  return new File([take.blob], take.fileName, { type: take.mime });
}

/** True where the system share sheet can take the video (phones: save to Photos, post to apps). */
export function canShareTake(take: Take): boolean {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [takeFile(take)] });
  } catch {
    return false;
  }
}

export async function shareTake(take: Take): Promise<void> {
  try {
    await navigator.share({ files: [takeFile(take)], title: 'ODDO SAMPLER' });
    markSaved(take);
  } catch (e) {
    // closing the share sheet isn't an error
    if (e instanceof DOMException && e.name === 'AbortError') return;
    throw e;
  }
}
