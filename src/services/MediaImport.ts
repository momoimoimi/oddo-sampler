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

  // grab a frame ~10% in for the thumbnail
  let thumbnailBlob: Blob | null = null;
  try {
    el.currentTime = Math.min(duration * 0.1, 1);
    await waitFor(el, 'seeked', 4000);
    thumbnailBlob = await makeThumbnail((c) => {
      const g = c.getContext('2d');
      if (!g) return;
      const s = Math.max(c.width / el.videoWidth, c.height / el.videoHeight);
      const w = el.videoWidth * s;
      const h = el.videoHeight * s;
      g.drawImage(el, (c.width - w) / 2, (c.height - h) / 2, w, h);
    });
  } catch {
    // some formats (e.g. HEVC on desktop Chrome) give metadata but no frames
  }
  el.removeAttribute('src');
  el.load();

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
