import { useEffect, useRef } from 'react';
import { useLookup, useStore } from '../../app/store';
import { audioEngine, playbackEngine, videoEngine } from '../../engine';
import type { IdleRenderer } from '../../engine/VideoEngine';
import { useFrame, usePlayback } from '../../hooks/usePlayback';
import { useFraming } from '../../hooks/useFraming';
import { fillZoom } from '../../types/pad';
import { sampleSize } from '../../types/video';
import { formatTime } from '../../lib/util';
import { RecShape } from '../Recorder/Recorder';
import './VideoPreview.css';

const scope = new Float32Array(1024);

/**
 * Standby screen. When sound plays without a picture, it becomes an oscilloscope,
 * so an audio-only pad still "shows" something.
 */
function makeIdleRenderer(getCaption: () => string): IdleRenderer {
  return (g, w, h, now) => {
    g.fillStyle = '#060607';
    g.fillRect(0, 0, w, h);

    // coarse grid
    g.fillStyle = '#16161a';
    for (let x = 0; x < w; x += 40) g.fillRect(x, 0, 1, h);
    for (let y = 0; y < h; y += 40) g.fillRect(0, y, w, 1);

    // sparse static, in 4px blocks
    const t = Math.floor(now / 90);
    for (let i = 0; i < 70; i++) {
      const r = Math.sin(i * 12.9898 + t * 78.233) * 43758.5453;
      const f = r - Math.floor(r);
      const x = Math.floor(f * (w / 4)) * 4;
      const y = Math.floor(((f * 7.13) % 1) * (h / 4)) * 4;
      g.fillStyle = f > 0.5 ? '#26262c' : '#1c1c21';
      g.fillRect(x, y, 4, 4);
    }

    const playingAudio = playbackEngine.getSnapshot().audio === 'playing';
    if (playingAudio && audioEngine.readScope(scope)) {
      g.strokeStyle = '#ff8a4c';
      g.lineWidth = 3;
      g.beginPath();
      const step = scope.length / w;
      for (let x = 0; x < w; x += 4) {
        const v = scope[Math.floor(x * step)] ?? 0;
        const y = Math.round((h / 2 + v * h * 0.42) / 4) * 4;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    } else {
      g.fillStyle = '#2b2b31';
      g.fillRect(0, Math.round(h / 2), w, 2);
    }

    g.font = '600 15px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.fillStyle = playingAudio ? '#8d8c86' : '#55554f';
    g.fillText(getCaption(), w / 2, Math.round(h * 0.7));
  };
}

/**
 * What recordings show when no picture plays: the same orange oscilloscope as the
 * screen while sound plays (no grid or caption, so it reads as part of the video),
 * black when nothing plays. Scales to any size and shape (4:3, 9:16).
 */
const recordIdle: IdleRenderer = (g, w, h) => {
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  if (playbackEngine.getSnapshot().audio !== 'playing' || !audioEngine.readScope(scope)) return;
  const s = Math.min(w, h) / 480; // 1 at the screen size
  const px = Math.max(1, Math.round(4 * s));
  const amp = Math.min(h * 0.42, w * 0.6);
  g.strokeStyle = '#ff8a4c';
  g.lineWidth = Math.max(2, Math.round(3 * s));
  g.lineJoin = 'miter';
  g.beginPath();
  const step = scope.length / w;
  for (let x = 0; x <= w; x += px) {
    const v = scope[Math.min(scope.length - 1, Math.floor(x * step))] ?? 0;
    const y = Math.round((h / 2 + v * amp) / px) * px;
    if (x === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
};

export function VideoPreview() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const snap = usePlayback();
  const { state, dispatch } = useStore();
  const { padVideo, padAudio, videos } = useLookup();

  const pad = snap.padId ? state.project.pads.find((p) => p.id === snap.padId) ?? null : null;
  const selected = state.project.pads.find((p) => p.id === state.selectedPadId)!;

  // framing works on the pad whose picture is on screen right now
  const framingPad = pad && snap.video === 'playing' ? pad : null;
  const framingVideo = framingPad ? padVideo(framingPad) : null;
  const framingSize: [number, number] = framingVideo ? sampleSize(framingVideo) : [4, 3];
  useFraming(screenRef, framingPad, framingSize, dispatch);
  const zoom = framingPad?.settings.videoZoom ?? 1;
  const fill = fillZoom(framingSize[0], framingSize[1]);

  // caption for the standby screen; a ref so the canvas loop always reads the latest
  const captionRef = useRef('');
  captionRef.current =
    snap.audio === 'playing'
      ? 'AUDIO ONLY — NO VIDEO ON THIS PAD'
      : snap.video === 'ended'
        ? 'END OF CLIP'
        : 'STANDBY — PRESS A PAD';

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    videoEngine.idleRenderer = makeIdleRenderer(() => captionRef.current);
    videoEngine.recordIdleRenderer = recordIdle;
    videoEngine.attach(c);
    return () => videoEngine.detach(c);
  }, []);

  useFrame(() => {
    const clock = playbackEngine.clock();
    const t = clock.video ?? clock.audio;
    const range = clock.video !== null ? snap.videoRange : snap.audioRange;
    if (timeRef.current) {
      timeRef.current.textContent =
        t !== null && range ? `${formatTime(t - range[0])} / ${formatTime(range[1] - range[0])}` : '--:--.-- / --:--.--';
    }
    if (barRef.current) {
      const p = playbackEngine.progress();
      barRef.current.style.transform = `scaleX(${p === null ? 0 : Math.min(1, Math.max(0, p))})`;
    }
  });

  const isPlaying = snap.video === 'playing' || snap.audio === 'playing';
  const videoName =
    snap.video !== 'off'
      ? (pad ? padVideo(pad)?.name : videos.get(videoEngine.activeSampleId() ?? '')?.name) ?? null
      : null;
  const audioName = snap.audio !== 'off' && pad ? padAudio(pad)?.name ?? null : null;

  return (
    <section className="pv" aria-label="Visual preview">
      <div className="pv__frame stone">
        <div
          ref={screenRef}
          className={`pv__screen ${isPlaying ? 'is-playing' : ''} ${framingPad ? 'can-frame' : ''}`}
          title={framingPad ? 'Drag to move · wheel / pinch to zoom · double-click to reset' : undefined}
        >
          <canvas ref={canvasRef} className="pv__canvas" />
          <RecShape />
          {framingPad && (
            <div className="pv__hud pv__hud--tl mono">
              <span className={`pv__zoom ${zoom > 1.001 ? 'is-on' : ''}`}>
                {zoom > 1.001 ? `ZOOM ×${zoom.toFixed(1)}` : 'DRAG · PINCH · WHEEL'}
              </span>
              {fill > 1.01 && Math.abs(zoom - fill) > 0.01 && (
                <button
                  type="button"
                  className="pv__fill"
                  title="Zoom just enough to fill the screen (no black bars)"
                  onPointerDown={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onClick={() =>
                    dispatch({ type: 'pad-settings', padId: framingPad.id, patch: { videoZoom: fill } })
                  }
                >
                  FILL
                </button>
              )}
            </div>
          )}
          <div className="pv__hud pv__hud--tr mono">
            <span className={`pv__state ${isPlaying ? 'is-on' : ''}`}>{isPlaying ? '▶ PLAY' : '■ STOP'}</span>
          </div>
          <div className="pv__hud pv__hud--br mono">
            <span ref={timeRef} />
          </div>
          <div className="pv__progress">
            <div ref={barRef} className="pv__bar" />
          </div>
        </div>

        {/* the museum plate under the picture */}
        <div className="pv__plate">
          <span className="pv__pad">{isPlaying ? snap.label : selected.name}</span>
          <span className="pv__credits">
            <span className="pv__credit">
              <i className={`led led--video ${snap.video === 'playing' ? 'is-on' : ''}`} />
              <span className="pv__src pv__src--video">{videoName ?? '—'}</span>
            </span>
            <span className="pv__x">×</span>
            <span className="pv__credit">
              <i className={`led led--audio ${snap.audio === 'playing' ? 'is-on' : ''}`} />
              <span className="pv__src pv__src--audio">
                {audioName ?? (snap.audio === 'playing' ? snap.label?.replace('PREVIEW · ', '') : '—')}
              </span>
            </span>
          </span>
        </div>
      </div>
    </section>
  );
}
