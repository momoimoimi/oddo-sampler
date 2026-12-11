import { useStore } from '../../app/store';
import { playbackEngine } from '../../engine';
import { usePlayback } from '../../hooks/usePlayback';
import './Transport.css';

export type PadMode = 'play' | 'edit';

interface Props {
  mode: PadMode;
  onMode: (m: PadMode) => void;
  /** Re-triggers the selected pad. */
  onPlay: () => void;
}

export function Transport({ mode, onMode, onPlay }: Props) {
  const { state, dispatch } = useStore();
  const snap = usePlayback();
  const isPlaying = snap.video === 'playing' || snap.audio === 'playing';
  const activeIndex = snap.padId ? state.project.pads.findIndex((p) => p.id === snap.padId) : -1;
  const vol = state.project.masterVolume;

  return (
    <section className="tp" aria-label="Transport">
      <div className="tp__group">
        <button type="button" className={`tp__btn ${isPlaying ? 'is-on' : ''}`} onClick={onPlay} title="Play selected pad">
          <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1 L9 5 L2 9 Z" fill="currentColor" /></svg>
          <span>PLAY</span>
        </button>
        <button type="button" className="tp__btn" onClick={() => playbackEngine.stop()} title="Stop (Space / Esc)">
          <svg viewBox="0 0 10 10" aria-hidden="true"><rect x="2" y="2" width="6" height="6" fill="currentColor" /></svg>
          <span>STOP</span>
        </button>
      </div>

      <div className="tp__active mono" aria-live="polite">
        <span className="label">ACTIVE</span>
        <span className="tp__active-cells" aria-hidden="true">
          {state.project.pads.map((p, i) => (
            <i key={p.id} className={i === activeIndex && isPlaying ? 'is-on' : i === activeIndex ? 'is-last' : ''} />
          ))}
        </span>
        <span className="tp__active-num">{activeIndex >= 0 ? String(activeIndex + 1).padStart(2, '0') : '--'}</span>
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
