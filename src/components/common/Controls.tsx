import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { blobUrl, clamp, formatSec } from '../../lib/util';
import { fillZoom, frameForAspect, frameGeometry, MAX_ZOOM, SCREEN_ASPECT, VERTICAL_ASPECT, type VideoFrame } from '../../types/pad';
import { useRecFormat } from '../../services/Recorder';
import { sampleSize, type VideoSample } from '../../types/video';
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

const VIEW_MAX = 120;

/**
 * Framing (zoom + position). The small window shows the whole picture in its own
 * shape, with the part that will be on screen boxed; drag the box to move it.
 * FILL zooms a tall (or very wide) clip just enough to fill the 4:3 screen.
 */
export function FrameControl({ sample, frame, onChange }: FrameProps) {
  const [srcW, srcH] = sampleSize(sample);
  const geo = frameGeometry(srcW, srcH, frame, SCREEN_ASPECT, 1);
  const fill = fillZoom(srcW, srcH);
  const canPanX = geo.sw < srcW - 0.5;
  const canPanY = geo.sh < srcH - 0.5;
  // in 9:16 recording, sides that the vertical crop cuts can be moved too
  const shape = useRecFormat();
  const vGeo = frameGeometry(srcW, srcH, frameForAspect(srcW, srcH, frame, VERTICAL_ASPECT), VERTICAL_ASPECT, 1);
  const sliderX = canPanX || (shape === '9:16' && vGeo.sw < srcW - 0.5);
  const sliderY = canPanY || (shape === '9:16' && vGeo.sh < srcH - 0.5);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const set = (p: Partial<VideoFrame>) => {
    const f = { ...frame, ...p };
    onChange({ zoom: clamp(f.zoom, 1, MAX_ZOOM), x: clamp(f.x, -1, 1), y: clamp(f.y, -1, 1) });
  };

  const viewW = srcW >= srcH ? VIEW_MAX : (VIEW_MAX * srcW) / srcH;
  const viewH = srcW >= srcH ? (VIEW_MAX * srcH) / srcW : VIEW_MAX;

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!canPanX && !canPanY) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const box = e.currentTarget.getBoundingClientRect();
    const dxSrc = ((e.clientX - drag.current.x) / box.width) * srcW;
    const dySrc = ((e.clientY - drag.current.y) / box.height) * srcH;
    set({
      x: canPanX ? frame.x + (2 * dxSrc) / (srcW - geo.sw) : frame.x,
      y: canPanY ? frame.y + (2 * dySrc) / (srcH - geo.sh) : frame.y,
    });
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onUp = () => {
    drag.current = null;
  };

  const isFill = Math.abs(frame.zoom - fill) < 0.01;
  const isWhole = frame.zoom <= 1.001 && frame.x === 0 && frame.y === 0;

  return (
    <div className="ctl-frame">
      <div className="ctl-frame__well">
        <div
          className={`ctl-frame__view ${canPanX || canPanY ? 'is-zoomed' : ''}`}
          style={{ width: viewW, height: viewH }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onDoubleClick={() => set({ zoom: 1, x: 0, y: 0 })}
        >
          <VideoThumb sample={sample} className="thumb--whole" />
          <div
            className="ctl-frame__box"
            style={{
              left: `${(geo.sx / srcW) * 100}%`,
              top: `${(geo.sy / srcH) * 100}%`,
              width: `${(geo.sw / srcW) * 100}%`,
              height: `${(geo.sh / srcH) * 100}%`,
            }}
          />
        </div>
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
          disabled={!sliderX}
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
          disabled={!sliderY}
          accent="var(--video)"
          format={(v) => (v === 0 ? 'CENTER' : v < 0 ? `UP ${Math.round(-v * 100)}` : `DN ${Math.round(v * 100)}`)}
          onChange={(y) => set({ y })}
        />
        <div className="ctl-frame__btns">
          {fill > 1.01 && (
            <button
              type="button"
              className={`btn btn--video ${isFill ? 'btn--solid' : ''}`}
              onClick={() => set({ zoom: fill })}
              title="Zoom just enough to fill the screen (no black bars)"
            >
              FILL
            </button>
          )}
          <button type="button" className="btn" disabled={isWhole} onClick={() => set({ zoom: 1, x: 0, y: 0 })}>
            WHOLE
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * A thumbnail. With `frame`, it shows exactly what the screen shows for that
 * framing (same crop, same bars), sized to whatever box it sits in (4:3).
 */
export function VideoThumb({ sample, className, frame }: { sample: VideoSample; className?: string; frame?: VideoFrame }) {
  if (!sample.thumbnailBlob) {
    return (
      <div className={`thumb thumb--none ${className ?? ''}`} aria-hidden="true">
        NO FRAME
      </div>
    );
  }
  let style: CSSProperties | undefined;
  if (frame) {
    const [srcW, srcH] = sampleSize(sample);
    const W = 400;
    const H = 300;
    const g = frameGeometry(srcW, srcH, frame, W, H);
    style = {
      position: 'absolute',
      objectFit: 'fill',
      left: `${((g.dx - g.sx * g.scale) / W) * 100}%`,
      top: `${((g.dy - g.sy * g.scale) / H) * 100}%`,
      width: `${((srcW * g.scale) / W) * 100}%`,
      height: `${((srcH * g.scale) / H) * 100}%`,
      maxWidth: 'none',
    };
  }
  return (
    <img
      className={`thumb ${className ?? ''}`}
      src={blobUrl(sample.thumbnailBlob)}
      alt=""
      draggable={false}
      style={style}
    />
  );
}
