import type { CSSProperties, ReactNode } from 'react';
import { blobUrl, formatSec } from '../../lib/util';
import type { VideoSample } from '../../types/video';
import './Controls.css';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
  accent?: string;
  disabled?: boolean;
  /** Double-click jumps here (e.g. 1 for speed). */
  resetTo?: number;
}

export function Slider({ label, value, min, max, step, onChange, format, accent, disabled, resetTo }: SliderProps) {
  return (
    <label className={`ctl-slider ${disabled ? 'is-disabled' : ''}`}>
      <span className="label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={accent ? ({ '--accent': accent } as CSSProperties) : undefined}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={resetTo === undefined ? undefined : () => onChange(resetTo)}
        title={resetTo === undefined ? undefined : 'double-click to reset'}
      />
      <span className="mono ctl-slider__value">{format(value)}</span>
    </label>
  );
}

interface ToggleProps {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  tone?: 'video' | 'audio';
}

/** A latching switch. Looks like a hardware button with an LED. */
export function Toggle({ label, on, onChange, tone }: ToggleProps) {
  return (
    <button
      type="button"
      className={`ctl-toggle ${on ? 'is-on' : ''} ${tone ? `ctl-toggle--${tone}` : ''}`}
      aria-pressed={on}
      onClick={() => onChange(!on)}
    >
      <span className="ctl-toggle__led" />
      {label}
    </button>
  );
}

interface TrimProps {
  duration: number;
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
  tone: 'video' | 'audio';
  /** Drawn behind the bar (waveform or film strip). */
  children?: ReactNode;
}

/** IN / OUT points over a strip. Two sliders, kept at least 50 ms apart. */
export function TrimControl({ duration, start, end, onChange, tone, children }: TrimProps) {
  const minLen = Math.min(0.05, duration / 2);
  const step = duration > 30 ? 0.05 : 0.01;
  const a = (start / duration) * 100;
  const b = (end / duration) * 100;
  const accent = tone === 'video' ? 'var(--video)' : 'var(--audio)';
  return (
    <div className={`ctl-trim ctl-trim--${tone}`}>
      <div className="ctl-trim__strip">
        {children}
        <div className="ctl-trim__mask" style={{ left: 0, width: `${a}%` }} />
        <div className="ctl-trim__mask" style={{ left: `${b}%`, right: 0 }} />
        <div className="ctl-trim__edge" style={{ left: `${a}%` }} />
        <div className="ctl-trim__edge" style={{ left: `calc(${b}% - 2px)` }} />
      </div>
      <Slider
        label="IN"
        min={0}
        max={duration}
        step={step}
        value={start}
        accent={accent}
        format={formatSec}
        onChange={(v) => onChange(Math.min(v, end - minLen), end)}
      />
      <Slider
        label="OUT"
        min={0}
        max={duration}
        step={step}
        value={end}
        accent={accent}
        format={formatSec}
        onChange={(v) => onChange(start, Math.max(v, start + minLen))}
      />
    </div>
  );
}

export function VideoThumb({ sample, className }: { sample: VideoSample; className?: string }) {
  return sample.thumbnailBlob ? (
    <img className={`thumb ${className ?? ''}`} src={blobUrl(sample.thumbnailBlob)} alt="" draggable={false} />
  ) : (
    <div className={`thumb thumb--none ${className ?? ''}`} aria-hidden="true">
      NO FRAME
    </div>
  );
}
