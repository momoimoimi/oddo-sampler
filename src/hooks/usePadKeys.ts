import { useEffect, useRef } from 'react';

/** Keyboard layout: four rows of four, same shape as the pad grid. */
export const PAD_KEYS = ['1', '2', '3', '4', 'q', 'w', 'e', 'r', 'a', 's', 'd', 'f', 'z', 'x', 'c', 'v'];

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) return !['range', 'checkbox', 'button'].includes(target.type);
  return false;
}

export function usePadKeys(onPad: (index: number) => void, onStop: () => void): void {
  const pad = useRef(onPad);
  const stop = useRef(onStop);
  pad.current = onPad;
  stop.current = onStop;
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const i = PAD_KEYS.indexOf(e.key.toLowerCase());
      if (i >= 0) {
        e.preventDefault();
        pad.current(i);
      } else if (e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        stop.current();
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);
}
