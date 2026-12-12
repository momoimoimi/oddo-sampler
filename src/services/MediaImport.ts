import type { AudioSample } from '../types/audio';
import type { VideoSample } from '../types/video';
import { blobUrl, makeId } from '../lib/util';
import { audioEngine } from '../engine';
import { computePeaks } from './waveform';

/**
 * Turns a user's file into a library sample. Everything stays in this browser:
 * files are read locally and never uploaded.
 */

function stripExt(name: string) {
  return name.replace(/\.[^.]+$/, '') || name;
}

function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/jpeg'): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, 0.8));
}

function waitFor(el: HTMLMediaElement, event: string, ms = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), ms);
    el.addEventListener(event, () => { clearTimeout(timer); resolve(); }, { once: true });
    el.addEventListener('error', () => { clearTimeout(timer); reject(new Error('cannot read this video')); }, { once: true });
  });
}

/**
 * WebM files written by MediaRecorder (Chrome, Firefox) often have no duration in
 * their header: the element reports Infinity. Seeking far past the end makes the
 * browser scan the file and fill in the real length.
 */
async function resolveDuration(el: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(el.duration) && el.duration > 0) return el.duration;
  await new Promise<void>((resolve) => {
    const done = () => {
      if (Number.isFinite(el.duration)) {
        el.removeEventListener('durationchange', done);
        el.removeEventListener('timeupdate', done);
        resolve();
      }
    };
    el.addEventListener('durationchange', done);
    el.addEventListener('timeupdate', done);
    setTimeout(resolve, 5000);
    el.currentTime = 1e7;
  });
  const d = Number.isFinite(el.duration) ? el.duration : 0;
  el.currentTime = 0;
  return d;
}

export async function makeThumbnail(draw: (c: HTMLCanvasElement) => void): Promise<Blob | null> {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 120;
  draw(c);
  return canvasToBlob(c);
}

/**
 * A canvas with the video's own shape (long side 200px). Thumbnails keep the
 * whole picture, so framing can be shown on them; pads crop it with CSS.
 */
function thumbCanvas(el: HTMLVideoElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const long = 200;
  const w = el.videoWidth || 4;
  const h = el.videoHeight || 3;
  c.width = Math.max(1, Math.round(w >= h ? long : (long * w) / h));
  c.height = Math.max(1, Math.round(w >= h ? (long * h) / w : long));
  return c;
}

/** Draws the element's current frame, whole. Returns false if it came out (almost) black. */
function drawWhole(el: HTMLVideoElement, c: HTMLCanvasElement): boolean {
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g || !el.videoWidth) return false;
  g.drawImage(el, 0, 0, c.width, c.height);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 4 * 37) sum += px[i] + px[i + 1] + px[i + 2];
  return sum / (px.length / (4 * 37)) > 24;
}

/** Thumbnail from a videoElement that is already showing a frame (used by the engine as a fallback). */
export function thumbnailFromElement(el: HTMLVideoElement): Promise<Blob | null> {
  const c = thumbCanvas(el);
  drawWhole(el, c);
  return canvasToBlob(c);
}

async function frameReady(el: HTMLVideoElement): Promise<void> {
  if (el.readyState >= 2) return;
  await Promise.race([
    new Promise<void>((r) => el.addEventListener('loadeddata', () => r(), { once: true })),
    new Promise<void>((r) => el.addEventListener('canplay', () => r(), { once: true })),
    new Promise<void>((r) => setTimeout(r, 2500)),
  ]);
}

/**
 * Seeking alone doesn't guarantee a decoded frame: drawing too early gives a black
 * (or empty) picture. Wait for real frame data, and try a few spots in case the
 * clip opens on black.
 */
async function grabThumbnail(el: HTMLVideoElement, duration: number): Promise<Blob | null> {
  // iOS only decodes after play(); muted playback is always allowed
  try {
    await el.play();
    el.pause();
  } catch {
    /* fine: desktop browsers decode without it */
  }
  const c = thumbCanvas(el);
  for (const at of [0.2, 0.5, 0.05, 0.8]) {
    const t = Math.min(duration * at, Math.max(0, duration - 0.05));
    if (Math.abs(el.currentTime - t) > 0.01) {
      el.currentTime = t;
      await waitFor(el, 'seeked', 4000);
    }
    await frameReady(el);
    if (drawWhole(el, c)) return canvasToBlob(c);
  }
  // everything was dark: keep the last attempt anyway, a dark clip is still a clip
  return el.readyState >= 2 ? canvasToBlob(c) : null;
}

export async function importVideoFile(file: File): Promise<VideoSample> {
  const el = document.createElement('video');
  el.muted = true;
  el.playsInline = true;
  el.preload = 'auto';
  el.src = blobUrl(file);
  await waitFor(el, 'loadedmetadata');
  const duration = await resolveDuration(el);
  if (!duration) throw new Error('could not find the length of this video');
  const width = el.videoWidth;
  const height = el.videoHeight;

  // Safari decodes frames only for elements in the page, so park it off-screen meanwhile
  el.className = 'media-scratch';
  document.body.appendChild(el);
  let thumbnailBlob: Blob | null = null;
  try {
    thumbnailBlob = await grabThumbnail(el, duration);
  } catch {
    // some formats (e.g. HEVC on desktop Chrome) give metadata but no frames;
    // the VideoEngine fills the thumbnail in later from the first frame it draws
  }
  el.removeAttribute('src');
  el.load();
  el.remove();

  return {
    id: makeId('video'),
    name: stripExt(file.name),
    source: { kind: 'file' },
    mediaBlob: file,
    thumbnailBlob,
    duration,
    width,
    height,
    frameRate: null, // browsers don't expose it reliably
    trimStart: 0,
    trimEnd: duration,
    playbackSpeed: 1,
    loop: true,
    createdAt: Date.now(),
  };
}

export async function importAudioFile(file: File): Promise<{ sample: AudioSample; buffer: AudioBuffer }> {
  const data = await file.arrayBuffer();
  const buffer = await audioEngine.decode(data);
  const sample: AudioSample = {
    id: makeId('audio'),
    name: stripExt(file.name),
    source: { kind: 'file' },
    mediaBlob: file,
    duration: buffer.duration,
    sampleRate: buffer.sampleRate,
    channels: buffer.numberOfChannels,
    waveformData: computePeaks(buffer),
    trimStart: 0,
    trimEnd: buffer.duration,
    volume: 1,
    pitch: 1,
    loop: false,
    createdAt: Date.now(),
  };
  return { sample, buffer };
}
