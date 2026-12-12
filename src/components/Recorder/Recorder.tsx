import { useRef, useState } from 'react';
import { useFrame } from '../../hooks/usePlayback';
import { formatTime } from '../../lib/util';
import {
  canShareTake,
  discardTake,
  downloadTake,
  recorderState,
  shareTake,
  startRecording,
  stopRecording,
  useRecorder,
} from '../../services/Recorder';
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
  const { take } = rec;
  const share = canShareTake(take);
  const mb = (take.blob.size / 1024 / 1024).toFixed(1);
  const kind = take.mime.includes('mp4') ? 'MP4' : 'WEBM';

  const onDelete = () => {
    if (window.confirm('Delete this take?')) {
      setNote(null);
      discardTake();
    }
  };

  return (
    <div className="take" role="dialog" aria-modal="true" aria-label="Your recording">
      <div className="take__box stone">
        <div className="take__head">
          <h2 className="take__title">TAKE</h2>
          <span className="take__meta mono">
            {formatTime(take.seconds).slice(0, 5)} · {kind} · {mb} MB · 1280×960
          </span>
        </div>
        <div className="take__screen">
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
            DOWNLOAD
          </button>
          <button type="button" className="btn" onClick={onDelete}>
            DELETE
          </button>
        </div>
        <p className="take__hint label">The take is kept until you delete it or record again. It is not saved in the project.</p>
      </div>
    </div>
  );
}
