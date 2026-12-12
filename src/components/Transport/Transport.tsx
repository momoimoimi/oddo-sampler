import { useRef } from 'react';
import { useStore } from '../../app/store';
import { playbackEngine } from '../../engine';
import { useFrame, usePlayback } from '../../hooks/usePlayback';
import { formatTime } from '../../lib/util';
import { RecKey } from '../Recorder/Recorder';
import './Transport.css';

export type PadMode = 'play' | 'edit';

interface Props {
  mode: PadMode;
  onMode: (m: PadMode) => void;
  /** Re-triggers the selected pad. */
  onPlay: () => void;
}

const TICKS = Array.from({ length: 12 }, (_, i) => i);

export function Transport({ mode, onMode, onPlay }: Props) {
  const { state, dispatch } = useStore();
  const snap = usePlayback();
  const handRef = useRef<SVGGElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const isPlaying = snap.video === 'playing' || snap.audio === 'playing';
  const activeIndex = snap.padId ? state.project.pads.findIndex((p) => p.id === snap.padId) : -1;
  const selectedIndex = state.project.pads.findIndex((p) => p.id === state.selectedPadId);
  const shownIndex = isPlaying && activeIndex >= 0 ? activeIndex : selectedIndex;
  const vol = state.project.masterVolume;

  // dial hand = position in the clip; counter = elapsed time
  useFrame(() => {
    const p = playbackEngine.progress();
    if (handRef.current) {
      const deg = p === null ? 0 : Math.min(1, Math.max(0, p)) * 360;
      handRef.current.setAttribute('transform', `rotate(${deg} 40 40)`);
    }
    if (timeRef.current) {
      const c = playbackEngine.clock();
      const t = c.audio ?? c.video;
      const range = c.audio !== null ? snap.audioRange : snap.videoRange;
      timeRef.current.textContent = t !== null && range ? formatTime(t - range[0]) : '00:00.00';
    }
  });

  return (
    <section className="tp stone" aria-label="Transport">
      <div className="tp__keys">
        <button type="button" className={`tp__key ${isPlaying ? 'is-on' : ''}`} onClick={onPlay} title="Play selected pad">
          <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1 L9 5 L2 9 Z" fill="currentColor" /></svg>
          <span>PLAY</span>
        </button>
        <button type="button" className="tp__key" onClick={() => playbackEngine.stop()} title="Stop (Space / Esc)">
          <svg viewBox="0 0 10 10" aria-hidden="true"><rect x="2" y="2" width="6" height="6" fill="currentColor" /></svg>
          <span>STOP</span>
        </button>
        <RecKey />
      </div>

      {/* position dial: one turn = one pass through the clip */}
      <figure className="tp__dial" aria-hidden="true">
        <svg viewBox="0 0 80 80">
          <circle cx="40" cy="40" r="37" className="tp__dial-rim" />
          <circle cx="40" cy="40" r="31" className="tp__dial-face" />
          {TICKS.map((i) => (
            <rect
              key={i}
              x="39.2"
              y="11"
              width="1.6"
              height={i % 3 === 0 ? 6 : 3}
              className="tp__dial-tick"
              transform={`rotate(${i * 30} 40 40)`}
            />
          ))}
          <g ref={handRef}>
            <path d="M40 40 L40 14" className={`tp__dial-hand ${isPlaying ? 'is-on' : ''}`} />
          </g>
          <circle cx="40" cy="40" r="4" className="tp__dial-cap" />
        </svg>
        <figcaption className="label">POSITION</figcaption>
      </figure>

      {/* tear-off counter card */}
      <div className="tp__card" aria-live="polite">
        <span className="tp__card-top">{isPlaying ? 'NOW' : 'PAD'}</span>
        <span className="tp__card-num">{String(shownIndex + 1).padStart(2, '0')}</span>
        <span className="tp__card-time mono" ref={timeRef}>
          00:00.00
        </span>
      </div>

      <label className="tp__vol">
        <span className="label">MASTER</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={vol}
          onChange={(e) => dispatch({ type: 'master-volume', value: Number(e.target.value) })}
        />
        <span className="mono tp__vol-num">{String(Math.round(vol * 100)).padStart(3, '0')}</span>
      </label>

      <div className="tp__mode" role="radiogroup" aria-label="Pad mode">
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'play'}
          className={mode === 'play' ? 'is-on' : ''}
          onClick={() => onMode('play')}
          title="Pads play when pressed"
        >
          PLAY
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'edit'}
          className={mode === 'edit' ? 'is-on' : ''}
          onClick={() => onMode('edit')}
          title="Pads only get selected for editing (silent)"
        >
          EDIT
        </button>
      </div>
    </section>
  );
}
