import { useEffect, useRef, useSyncExternalStore } from 'react';
import { playbackEngine } from '../engine';
import type { PlaybackSnapshot } from '../engine/PlaybackEngine';

export function usePlayback(): PlaybackSnapshot {
  return useSyncExternalStore(playbackEngine.subscribe, playbackEngine.getSnapshot);
}

/** Runs `fn` every animation frame while mounted. For fast-changing readouts (time, progress). */
export function useFrame(fn: (now: number) => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      ref.current(now);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}
