import { useEffect, useRef, useState } from 'react';
import { useFrame } from '../../hooks/usePlayback';
import { formatTime } from '../../lib/util';
import {
  canShareTake,
  discardTake,
  downloadTake,
  recorderState,
  shareTake,
  startRecording,
  setRecFormat,
  stopRecording,
  useRecFormat,
  useRecorder,
  type Take,
} from '../../services/Recorder';
import { videoEngine } from '../../engine';
import './Recorder.css';

/** REC key for the transport: starts / stops recording the screen and the sound. */
export function RecKey() {
  const rec = useRecorder();
  const timeRef = useRef<HTMLSpanElement>(null);
  const recording = rec.state === 'recording';

  useFrame(() => {
    const s = recorderState();
    if (timeRef.current && s.state === 'recording') {
      timeRef.current.textContent = formatTime((performance.now() - s.startedAt) / 1000).slice(0, 5);
    }
  });

  return (
    <button
      type="button"
      className={`tp__key tp__key--rec ${recording ? 'is-rec' : ''}`}
      onClick={() => (recording ? stopRecording() : startRecording())}
      title={recording ? 'Stop recording' : 'Record the screen and sound into a video (for SNS)'}
      aria-pressed={recording}
    >
      <svg viewBox="0 0 10 10" aria-hidden="true">
        {recording ? <rect x="2" y="2" width="6" height="6" fill="currentColor" /> : <circle cx="5" cy="5" r="3.4" fill="currentColor" />}
      </svg>
      <span ref={timeRef}>{recording ? '00:00' : 'REC'}</span>
    </button>
  );
}

/** After recording: watch the take, then share / save / delete it. */
export function TakePanel() {
  const rec = useRecorder();
  const [note, setNote] = useState<string | null>(null);

  if (rec.state === 'error') {
    return (
      <div className="take" role="dialog" aria-modal="true" aria-label="Recording">
        <div className="take__box stone">
          <h2 className="take__title">REC</h2>
          <p className="take__msg">{rec.message}</p>
          <div className="take__btns">
            <button type="button" className="btn" onClick={discardTake}>
              OK
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (rec.state !== 'take') return null;
  return <TakeView take={rec.take} note={note} setNote={setNote} />;
}

function TakeView({ take, note, setNote }: { take: Take; note: string | null; setNote: (n: string | null) => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const share = canShareTake(take);
  const mb = (take.blob.size / 1024 / 1024).toFixed(1);
  const kind = take.mime.includes('mp4') ? 'MP4' : 'WEBM';

  const close = () => {
    if (!take.saved && !window.confirm('This take is not saved yet. Close and throw it away?')) return;
    setNote(null);
    discardTake();
  };

  // Esc closes; other keys don't reach the pads behind the panel
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.target instanceof Node && boxRef.current?.contains(e.target)) return; // e.g. space on the video
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <div
      className="take"
      role="dialog"
      aria-modal="true"
      aria-label="Your recording"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="take__box stone" ref={boxRef}>
        <div className="take__head">
          <h2 className="take__title">TAKE</h2>
          <span className="take__meta mono">
            {formatTime(take.seconds).slice(0, 5)} · {kind} · {mb} MB · {take.width}×{take.height}
          </span>
          <button type="button" className="btn btn--icon take__x" onClick={close} aria-label="Close" title="Close (Esc)">
            ✕
          </button>
        </div>
        <div className={`take__screen ${take.height > take.width ? "is-tall" : ""}`}>
          <video src={take.url} controls playsInline loop />
        </div>
        {kind === 'WEBM' && (
          <p className="take__msg">
            This browser makes WEBM. Most SNS apps take it, but if one doesn't, convert it to MP4 or record in Safari / a newer Chrome.
          </p>
        )}
        {note && <p className="take__msg take__msg--bad">{note}</p>}
        <div className="take__btns">
          {share && (
            <button
              type="button"
              className="btn btn--video btn--solid"
              onClick={() => shareTake(take).catch((e: unknown) => setNote(e instanceof Error ? e.message : String(e)))}
            >
              SHARE / SAVE TO PHOTOS
            </button>
          )}
          <button type="button" className={`btn ${share ? '' : 'btn--video btn--solid'}`} onClick={() => downloadTake(take)}>
            SAVE
          </button>
          <span className="take__spacer" />
          {take.saved && <span className="take__saved label">● SAVED</span>}
          <button type="button" className="btn" onClick={close}>
            {take.saved ? 'DONE' : 'CLOSE'}
          </button>
        </div>
        <p className="take__hint label">Takes are not kept in the project: save one before closing.</p>
      </div>
    </div>
  );
}

/**
 * On the screen: the REC shape switch (4:3 / 9:16), and in 9:16 a small live
 * view of exactly what will be recorded.
 */
export function RecShape() {
  const shape = useRecFormat();
  const rec = useRecorder();
  const recording = rec.state === 'recording';
  const monRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = monRef.current;
    if (shape !== '9:16' || !c) return;
    c.width = 180;
    c.height = 320;
    videoEngine.setMonitor(c);
    return () => videoEngine.setMonitor(null);
  }, [shape]);

  return (
    <>
      <div className="pv__hud pv__hud--bl mono">
        <button
          type="button"
          className={`rec-shape ${shape === '9:16' ? 'is-tall' : ''}`}
          disabled={recording}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={() => setRecFormat(shape === '4:3' ? '9:16' : '4:3')}
          title={recording ? 'Shape is fixed while recording' : 'Shape of the REC video: 4:3 or 9:16 (vertical, for Reels / TikTok)'}
        >
          <i className="rec-shape__icon" aria-hidden="true" />
          REC {shape}
        </button>
      </div>
      {shape === '9:16' && (
        <div className={`rec-mon ${recording ? 'is-rec' : ''}`} aria-hidden="true">
          <canvas ref={monRef} />
          <span className="rec-mon__label mono">{recording ? '● REC' : '9:16'}</span>
        </div>
      )}
    </>
  );
}
