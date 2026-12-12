import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { blobUrl, clamp, formatSec } from '../../lib/util';
import { frameRect, MAX_ZOOM, type VideoFrame } from '../../types/pad';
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

interface FrameProps {
  sample: VideoSample;
  frame: VideoFrame;
  onChange: (f: VideoFrame) => void;
}

/**
 * Framing (zoom + position). The small window shows the whole picture with the
 * part that will be on screen boxed; drag the box to move it.
 */
export function FrameControl({ sample, frame, onChange }: FrameProps) {
  const r = frameRect(frame);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const zoomed = frame.zoom > 1.001;
  const set = (p: Partial<VideoFrame>) => {
    const f = { ...frame, ...p };
    onChange({ zoom: clamp(f.zoom, 1, MAX_ZOOM), x: clamp(f.x, -1, 1), y: clamp(f.y, -1, 1) });
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!zoomed) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const box = e.currentTarget.getBoundingClientRect();
    const free = 1 - r.size;
    set({
      x: frame.x + (2 * (e.clientX - drag.current.x)) / (box.width * free),
      y: frame.y + (2 * (e.clientY - drag.current.y)) / (box.height * free),
    });
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onUp = () => {
    drag.current = null;
  };

  return (
    <div className="ctl-frame">
      <div
        className={`ctl-frame__view ${zoomed ? 'is-zoomed' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={() => set({ zoom: 1, x: 0, y: 0 })}
      >
        <VideoThumb sample={sample} />
        <div
          className="ctl-frame__box"
          style={{ left: `${r.left * 100}%`, top: `${r.top * 100}%`, width: `${r.size * 100}%`, height: `${r.size * 100}%` }}
        />
      </div>
      <div className="ctl-frame__knobs">
        <Slider
          label="ZOOM"
          min={1}
          max={MAX_ZOOM}
          step={0.05}
          value={frame.zoom}
          resetTo={1}
          accent="var(--video)"
          format={(v) => `×${v.toFixed(2)}`}
          onChange={(zoom) => set({ zoom })}
        />
        <Slider
          label="X"
          min={-1}
          max={1}
          step={0.01}
          value={frame.x}
          resetTo={0}
          disabled={!zoomed}
          accent="var(--video)"
          format={(v) => (v === 0 ? 'CENTER' : v < 0 ? `L ${Math.round(-v * 100)}` : `R ${Math.round(v * 100)}`)}
          onChange={(x) => set({ x })}
        />
        <Slider
          label="Y"
          min={-1}
          max={1}
          step={0.01}
          value={frame.y}
          resetTo={0}
          disabled={!zoomed}
          accent="var(--video)"
          format={(v) => (v === 0 ? 'CENTER' : v < 0 ? `UP ${Math.round(-v * 100)}` : `DN ${Math.round(v * 100)}`)}
          onChange={(y) => set({ y })}
        />
        <button type="button" className="btn" disabled={!zoomed && frame.x === 0 && frame.y === 0} onClick={() => set({ zoom: 1, x: 0, y: 0 })}>
          WHOLE PICTURE
        </button>
      </div>
    </div>
  );
}

/** CSS transform that shows the same part of a thumbnail as the framing shows on screen. */
export function frameTransform(f: VideoFrame): string | undefined {
  if (f.zoom <= 1.001) return undefined;
  const k = (1 - 1 / f.zoom) * 50;
  return `scale(${f.zoom}) translate(${-f.x * k}%, ${-f.y * k}%)`;
}

export function VideoThumb({ sample, className, frame }: { sample: VideoSample; className?: string; frame?: VideoFrame }) {
  return sample.thumbnailBlob ? (
    <img
      className={`thumb ${className ?? ''}`}
      src={blobUrl(sample.thumbnailBlob)}
      alt=""
      draggable={false}
      style={frame ? { transform: frameTransform(frame) } : undefined}
    />
  ) : (
    <div className={`thumb thumb--none ${className ?? ''}`} aria-hidden="true">
      NO FRAME
    </div>
  );
}
