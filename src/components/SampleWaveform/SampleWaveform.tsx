import { memo } from 'react';
import './SampleWaveform.css';

interface Props {
  peaks: number[];
  /** Optional 0..1 region to highlight (trim). */
  region?: [number, number];
  color?: string;
  className?: string;
  /** How many bars to draw. Peaks are merged (max) down to this. Keep bars ≥ ~2px wide. */
  bars?: number;
}

function merge(peaks: number[], bars: number): number[] {
  if (peaks.length <= bars) return peaks;
  const out: number[] = [];
  const per = peaks.length / bars;
  for (let b = 0; b < bars; b++) {
    let m = 0;
    for (let i = Math.floor(b * per); i < Math.floor((b + 1) * per); i++) m = Math.max(m, peaks[i]);
    out.push(m);
  }
  return out;
}

/** Mirrored bar waveform. Bars outside the trim region are dimmed. */
export const SampleWaveform = memo(function SampleWaveform({
  peaks: rawPeaks,
  region,
  color = 'var(--audio)',
  className,
  bars = 48,
}: Props) {
  const peaks = merge(rawPeaks, bars);
  const n = peaks.length || 1;
  const w = 100 / n;
  return (
    <svg className={`wave ${className ?? ''}`} viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
      {peaks.map((p, i) => {
        const x = i * w;
        const pos = (i + 0.5) / n;
        const inside = !region || (pos >= region[0] && pos <= region[1]);
        const h = Math.max(0.8, p * 38);
        return (
          <rect
            key={i}
            x={x + w * 0.15}
            y={20 - h / 2}
            width={w * 0.7}
            height={h}
            fill={inside ? color : 'var(--line-2)'}
          />
        );
      })}
    </svg>
  );
});
