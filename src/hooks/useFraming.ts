import { useEffect, useRef, type RefObject } from 'react';
import type { Dispatch } from 'react';
import type { Action } from '../app/store';
import { clamp } from '../lib/util';
import { MAX_ZOOM, padFrame, type Pad, type VideoFrame } from '../types/pad';

/**
 * Direct framing on the screen for the pad that is showing:
 * drag = pan, wheel / pinch = zoom, double-click / double-tap = whole picture.
 * Writes go into the pad's settings (batched to one per animation frame).
 */
export function useFraming(el: RefObject<HTMLElement | null>, pad: Pad | null, dispatch: Dispatch<Action>): void {
  const live = useRef({ pad, dispatch });
  live.current = { pad, dispatch };

  useEffect(() => {
    const node = el.current;
    if (!node) return;

    const pointers = new Map<number, { x: number; y: number }>();
    let pending: VideoFrame | null = null;
    let raf = 0;
    let lastTap = 0;

    const current = (): VideoFrame | null => {
      const p = live.current.pad;
      return p ? pending ?? padFrame(p.settings) : null;
    };

    const commit = (f: VideoFrame) => {
      pending = {
        zoom: clamp(f.zoom, 1, MAX_ZOOM),
        x: clamp(f.x, -1, 1),
        y: clamp(f.y, -1, 1),
      };
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const p = live.current.pad;
        if (p && pending) {
          live.current.dispatch({
            type: 'pad-settings',
            padId: p.id,
            patch: { videoZoom: pending.zoom, videoPanX: pending.x, videoPanY: pending.y },
          });
        }
        pending = null;
      });
    };

    /** Move the picture by (dx, dy) screen pixels. */
    const pan = (f: VideoFrame, dx: number, dy: number): VideoFrame => {
      if (f.zoom <= 1.001) return f;
      const r = node.getBoundingClientRect();
      return {
        ...f,
        x: f.x - (2 * dx) / (r.width * (f.zoom - 1)),
        y: f.y - (2 * dy) / (r.height * (f.zoom - 1)),
      };
    };

    const reset = () => {
      if (live.current.pad) commit({ zoom: 1, x: 0, y: 0 });
    };

    const onWheel = (e: WheelEvent) => {
      const f = current();
      if (!f) return;
      e.preventDefault();
      commit({ ...f, zoom: f.zoom * Math.exp(-e.deltaY * 0.0015) });
    };

    const onDown = (e: PointerEvent) => {
      if (!live.current.pad) return;
      // double tap on touch (dblclick doesn't fire reliably on phones)
      if (e.pointerType !== 'mouse') {
        const now = performance.now();
        if (now - lastTap < 300 && pointers.size === 0) reset();
        lastTap = now;
      }
      node.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };

    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      const f = current();
      if (!prev || !f) return;
      if (pointers.size === 1) {
        commit(pan(f, e.clientX - prev.x, e.clientY - prev.y));
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.entries()];
        const other = a[0] === e.pointerId ? b[1] : a[1];
        const before = Math.hypot(prev.x - other.x, prev.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (before > 10) {
          const zoomed = { ...f, zoom: clamp(f.zoom * (after / before), 1, MAX_ZOOM) };
          // the midpoint moves half as far as this finger
          commit(pan(zoomed, (e.clientX - prev.x) / 2, (e.clientY - prev.y) / 2));
        }
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };

    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
    };

    node.addEventListener('wheel', onWheel, { passive: false });
    node.addEventListener('pointerdown', onDown);
    node.addEventListener('pointermove', onMove);
    node.addEventListener('pointerup', onUp);
    node.addEventListener('pointercancel', onUp);
    node.addEventListener('dblclick', reset);
    return () => {
      cancelAnimationFrame(raf);
      node.removeEventListener('wheel', onWheel);
      node.removeEventListener('pointerdown', onDown);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerup', onUp);
      node.removeEventListener('pointercancel', onUp);
      node.removeEventListener('dblclick', reset);
    };
  }, [el]);
}
