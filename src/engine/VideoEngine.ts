import type { VideoSample, VideoSource } from '../types/video';
import { frameForAspect, frameGeometry, SCREEN_ASPECT, type VideoFrame } from '../types/pad';
import { LOW_H, LOW_W, proceduralVideos } from '../mock/proceduralVideo';
import { blobUrl } from '../lib/util';

/**
 * Draws the active video onto one canvas.
 *
 * Everything goes through the canvas (even file videos), so pixel / glitch / RGB
 * effects can later be added as a pass over this canvas, or swapped for WebGL.
 * File videos play in hidden, always-muted <video> elements: sound only ever
 * comes from the AudioEngine.
 */

export interface VideoPlayRequest {
  sampleId: string;
  source: VideoSource;
  mediaBlob: Blob | null;
  trimStart: number;
  trimEnd: number;
  rate: number;
  loop: boolean;
  /** Which part of the picture to show (zoom + pan). */
  frame: VideoFrame;
}

export type VideoPlayState = 'idle' | 'playing' | 'ended';

/** Draws the standby screen. Gets the full-size context. */
export type IdleRenderer = (g: CanvasRenderingContext2D, w: number, h: number, now: number) => void;

interface Current extends VideoPlayRequest {
  startedAt: number;
  el: HTMLVideoElement | null;
}

export const PREVIEW_W = 640;
export const PREVIEW_H = 480;

export class VideoEngine {
  private canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private low: HTMLCanvasElement;
  private lowG: CanvasRenderingContext2D;
  private elements = new Map<string, HTMLVideoElement>();
  private current: Current | null = null;
  private state: VideoPlayState = 'idle';
  private raf = 0;

  idleRenderer: IdleRenderer | null = null;
  /** What recordings (and the 9:16 monitor) show when no picture plays. Black if null. */
  recordIdleRenderer: IdleRenderer | null = null;
  onEnded: (() => void) | null = null;
  /** Called once with a decoded frame, for file samples that have no thumbnail yet. */
  onFrameForThumbnail: ((sampleId: string, el: HTMLVideoElement) => void) | null = null;
  private thumbWanted = new Set<string>();
  private parking: HTMLDivElement | null = null;
  /** Extra canvas for recording: the same picture at a higher resolution, no standby screen. */
  private rec: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } | null = null;
  private monitor: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } | null = null;

  constructor() {
    this.low = document.createElement('canvas');
    this.low.width = LOW_W;
    this.low.height = LOW_H;
    this.lowG = this.low.getContext('2d')!;
  }

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    canvas.width = PREVIEW_W;
    canvas.height = PREVIEW_H;
    this.g = canvas.getContext('2d');
    cancelAnimationFrame(this.raf);
    const loop = (now: number) => {
      this.tick(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  detach(canvas: HTMLCanvasElement): void {
    if (this.canvas !== canvas) return;
    cancelAnimationFrame(this.raf);
    this.canvas = null;
    this.g = null;
  }

  /** Make the hidden <video> early, so the first trigger starts fast. */
  prepare(sample: VideoSample): void {
    if (sample.source.kind !== 'file' || !sample.mediaBlob) return;
    this.element(sample.id, sample.mediaBlob);
    if (!sample.thumbnailBlob) this.thumbWanted.add(sample.id);
  }

  release(sampleId: string): void {
    if (this.current?.sampleId === sampleId) this.stop();
    const el = this.elements.get(sampleId);
    if (el) {
      el.removeAttribute('src');
      el.load();
      el.remove();
      this.elements.delete(sampleId);
    }
    this.thumbWanted.delete(sampleId);
  }

  private element(sampleId: string, blob: Blob): HTMLVideoElement {
    let el = this.elements.get(sampleId);
    if (!el) {
      el = document.createElement('video');
      el.muted = true;
      el.defaultMuted = true;
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.preload = 'auto';
      el.src = blobUrl(blob);
      // iOS Safari won't play/decode media that isn't in the document
      this.park(el);
      this.elements.set(sampleId, el);
    }
    return el;
  }

  private park(node: HTMLElement): void {
    if (!this.parking) {
      this.parking = document.createElement('div');
      this.parking.className = 'media-scratch';
      this.parking.setAttribute('aria-hidden', 'true');
      document.body.appendChild(this.parking);
    }
    this.parking.appendChild(node);
  }

  /**
   * Starts drawing every frame onto a recording canvas too, and returns its stream.
   * Any size: 1280×960 (4:3) or 1080×1920 (9:16). Other shapes than the screen
   * are filled with `frameForAspect`.
   */
  startCapture(width: number, height: number, fps = 30): MediaStream {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, canvas.width, canvas.height);
    // some browsers only stream canvases that are in the document
    this.park(canvas);
    this.rec = { canvas, g };
    return canvas.captureStream(fps);
  }

  stopCapture(): void {
    this.rec?.canvas.remove();
    this.rec = null;
  }

  /** A small live view of another shape (the 9:16 recording monitor). Null to stop. */
  setMonitor(canvas: HTMLCanvasElement | null): void {
    this.monitor = canvas ? { canvas, g: canvas.getContext('2d')! } : null;
  }

  play(req: VideoPlayRequest): void {
    this.current?.el?.pause();
    let el: HTMLVideoElement | null = null;
    if (req.source.kind === 'file' && req.mediaBlob) {
      el = this.element(req.sampleId, req.mediaBlob);
      el.playbackRate = req.rate;
      try {
        el.currentTime = req.trimStart;
      } catch {
        /* not seekable yet; plays from 0 */
      }
      void el.play().catch(() => undefined);
    }
    this.current = { ...req, startedAt: performance.now(), el };
    this.state = 'playing';
  }

  /** Change the framing of what's playing now, without restarting it. */
  setFrame(frame: VideoFrame): void {
    if (this.current) this.current.frame = frame;
  }

  stop(): void {
    this.current?.el?.pause();
    this.current = null;
    this.state = 'idle';
  }

  getState(): VideoPlayState {
    return this.state;
  }

  activeSampleId(): string | null {
    return this.current?.sampleId ?? null;
  }

  /** Position inside the media in seconds. */
  time(): number | null {
    const c = this.current;
    if (!c || this.state !== 'playing') return null;
    if (c.el) return c.el.currentTime;
    const len = c.trimEnd - c.trimStart;
    const played = ((performance.now() - c.startedAt) / 1000) * c.rate;
    return c.loop ? c.trimStart + (played % len) : Math.min(c.trimEnd, c.trimStart + played);
  }

  private finish(): void {
    this.current?.el?.pause();
    this.current = null;
    this.state = 'ended';
    this.onEnded?.();
  }

  private tick(now: number): void {
    const g = this.g;
    const canvas = this.canvas;
    if (!g || !canvas) return;
    const c = this.current;

    if (c && this.state === 'playing') {
      if (c.el) {
        const t = c.el.currentTime;
        if (t >= c.trimEnd - 0.02 || c.el.ended) {
          if (c.loop) {
            c.el.currentTime = c.trimStart;
            if (c.el.paused) void c.el.play().catch(() => undefined);
          } else {
            this.finish();
          }
        }
      } else {
        const played = ((now - c.startedAt) / 1000) * c.rate;
        if (!c.loop && played >= c.trimEnd - c.trimStart) this.finish();
      }
    }

    const live = this.current;
    if (live && this.state === 'playing') {
      if (live.el) {
        const el = live.el;
        if (this.thumbWanted.has(live.sampleId) && el.readyState >= 2 && el.currentTime > live.trimStart + 0.15) {
          this.thumbWanted.delete(live.sampleId);
          this.onFrameForThumbnail?.(live.sampleId, el);
        }
      } else if (live.source.kind === 'procedural') {
        const t = this.time() ?? live.trimStart;
        proceduralVideos[live.source.generator].draw(this.lowG, t, LOW_W, LOW_H);
      }
    }

    this.paint(g, canvas.width, canvas.height, now, false);
    if (this.rec) this.paint(this.rec.g, this.rec.canvas.width, this.rec.canvas.height, now, true);
    if (this.monitor) this.paint(this.monitor.g, this.monitor.canvas.width, this.monitor.canvas.height, now, true);
  }

  /**
   * Draws the current picture on a canvas. Targets shaped like the screen use the
   * pad's framing as is; other shapes are filled (see frameForAspect).
   * Recordings get black instead of the standby screen.
   */
  private paint(g: CanvasRenderingContext2D, w: number, h: number, now: number, recording: boolean): void {
    const live = this.current;
    if (live && this.state === 'playing') {
      const screenShaped = Math.abs(w / h - SCREEN_ASPECT) < 0.01;
      const frameFor = (sw: number, sh: number) =>
        screenShaped ? live.frame : frameForAspect(sw, sh, live.frame, w / h);
      if (live.el) {
        if (live.el.videoWidth) this.drawElement(g, live.el, w, h, frameFor(live.el.videoWidth, live.el.videoHeight));
      } else if (live.source.kind === 'procedural') {
        g.imageSmoothingEnabled = false;
        drawFramed(g, this.low, LOW_W, LOW_H, frameFor(LOW_W, LOW_H), w, h);
      }
    } else if (recording) {
      if (this.recordIdleRenderer) {
        this.recordIdleRenderer(g, w, h, now);
      } else {
        g.fillStyle = '#000';
        g.fillRect(0, 0, w, h);
      }
    } else if (this.idleRenderer) {
      this.idleRenderer(g, w, h, now);
    }
  }

  private drawElement(g: CanvasRenderingContext2D, el: HTMLVideoElement, w: number, h: number, frame: VideoFrame): void {
    if (el.readyState < 2 || !el.videoWidth) return; // keep last frame until decoded
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.imageSmoothingEnabled = true;
    drawFramed(g, el, el.videoWidth, el.videoHeight, frame, w, h);
  }
}

/** Crops the source to the framing and draws it on the canvas (never stretched). */
function drawFramed(
  g: CanvasRenderingContext2D,
  src: CanvasImageSource,
  srcW: number,
  srcH: number,
  frame: VideoFrame,
  w: number,
  h: number,
): void {
  const f = frameGeometry(srcW, srcH, frame, w, h);
  if (f.dw < w || f.dh < h) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
  }
  g.drawImage(src, f.sx, f.sy, f.sw, f.sh, f.dx, f.dy, f.dw, f.dh);
}
