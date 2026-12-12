import { useState, type CSSProperties } from 'react';
import { useLookup, useStore } from '../../app/store';
import { playbackEngine } from '../../engine';
import { formatSec, rateToSemitones, semitonesToRate } from '../../lib/util';
import type { AudioSample } from '../../types/audio';
import { padFrame, padKind, type Pad, type PadSettings } from '../../types/pad';
import type { VideoSample } from '../../types/video';
import { FrameControl, Slider, Toggle, TrimControl, VideoThumb } from '../common/Controls';
import { SampleWaveform } from '../SampleWaveform/SampleWaveform';
import './PadEditor.css';

interface Props {
  open?: boolean;
  onClose?: () => void;
}

const KIND_TEXT = {
  av: 'VIDEO + AUDIO',
  video: 'VIDEO ONLY',
  audio: 'AUDIO ONLY',
  empty: 'EMPTY',
} as const;

/**
 * Editor for the selected pad. Two separate sections: changing the video side
 * never changes the audio side, and the other way around.
 */
export function PadEditor({ open, onClose }: Props) {
  const { state, dispatch } = useStore();
  const { padVideo, padAudio } = useLookup();
  const pad = state.project.pads.find((p) => p.id === state.selectedPadId)!;
  const index = state.project.pads.indexOf(pad);
  const video = padVideo(pad);
  const audio = padAudio(pad);
  const kind = padKind(pad);
  const set = (patch: Partial<PadSettings>) => dispatch({ type: 'pad-settings', padId: pad.id, patch });

  return (
    <section
      className="ed panel-pad"
      data-open={open ? 'true' : 'false'}
      aria-label={`Edit ${pad.name}`}
      style={{ '--pad-hue': (index * 360) / 16 } as CSSProperties}
    >
      <header className="ed__head">
        <span className="ed__num">{String(index + 1).padStart(2, '0')}</span>
        <div className="ed__title">
          <span className="label">EDIT PAD</span>
          <span className="mono ed__kind">{KIND_TEXT[kind]}</span>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => playbackEngine.triggerPad(pad, video, audio)}
          disabled={kind === 'empty'}
        >
          ▶ TRIGGER
        </button>
        {onClose && (
          <button type="button" className="btn btn--icon ed__close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        )}
      </header>

      <div className="ed__body">
        <VideoSection pad={pad} video={video} set={set} />
        <AudioSection pad={pad} audio={audio} set={set} />
      </div>
    </section>
  );
}

interface SectionProps {
  pad: Pad;
  set: (patch: Partial<PadSettings>) => void;
}

function VideoSection({ pad, video, set }: SectionProps & { video: VideoSample | null }) {
  const { state, dispatch } = useStore();
  const [picking, setPicking] = useState(false);
  const s = pad.settings;
  const updateSample = (patch: Partial<VideoSample>) => video && dispatch({ type: 'update-video', id: video.id, patch });

  return (
    <div className="ed__sec ed__sec--video">
      <div className="ed__sec-head">
        <span className="tag tag--video is-on">V</span>
        <span className="mono ed__sec-title">VIDEO</span>
        <Toggle label={s.videoEnabled ? 'ON' : 'MUTED'} tone="video" on={s.videoEnabled} onChange={(v) => set({ videoEnabled: v })} />
      </div>

      <div className="ed__slot">
        <div className="ed__slot-media">{video ? <VideoThumb sample={video} /> : <span className="ed__none">NO VIDEO</span>}</div>
        <div className="ed__slot-meta">
          <span className="mono ed__slot-name">{video?.name ?? '—'}</span>
          <span className="label">{video ? `${formatSec(video.duration)} · ${video.width}×${video.height}` : 'pick from the video library'}</span>
        </div>
      </div>

      <div className="ed__actions">
        <button type="button" className={`btn btn--video ${picking ? 'btn--solid' : ''}`} onClick={() => setPicking((p) => !p)} aria-expanded={picking}>
          SELECT VIDEO
        </button>
        <button type="button" className="btn" disabled={!video} onClick={() => video && playbackEngine.previewVideo(video)}>
          PREVIEW
        </button>
        <button
          type="button"
          className="btn btn--danger"
          disabled={!video}
          onClick={() => dispatch({ type: 'assign-video', padId: pad.id, videoId: null })}
        >
          CLEAR
        </button>
      </div>

      {picking && (
        <ul className="ed__picker" role="listbox" aria-label="Choose video">
          {state.project.videos.length === 0 && <li className="label">The video library is empty.</li>}
          {state.project.videos.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                role="option"
                aria-selected={v.id === video?.id}
                className={`ed__pick ${v.id === video?.id ? 'is-current' : ''}`}
                onClick={() => {
                  dispatch({ type: 'assign-video', padId: pad.id, videoId: v.id });
                  setPicking(false);
                }}
              >
                <span className="ed__pick-media"><VideoThumb sample={v} /></span>
                <span className="mono">{v.name}</span>
                <span className="label">{formatSec(v.duration)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {video && (
        <div className="ed__controls">
          <div className="ed__row">
            <Toggle label="LOOP" tone="video" on={s.videoLoop} onChange={(v) => set({ videoLoop: v })} />
          </div>
          <Slider
            label="SPEED"
            min={0.25}
            max={4}
            step={0.05}
            value={s.videoPlaybackSpeed}
            resetTo={1}
            accent="var(--video)"
            format={(v) => `×${v.toFixed(2)}`}
            onChange={(v) => set({ videoPlaybackSpeed: v })}
          />
          <span className="label">FRAME · this pad only</span>
          <FrameControl
            sample={video}
            frame={padFrame(s)}
            onChange={(f) => set({ videoZoom: f.zoom, videoPanX: f.x, videoPanY: f.y })}
          />
          <TrimControl
            tone="video"
            duration={video.duration}
            start={video.trimStart}
            end={video.trimEnd}
            onChange={(trimStart, trimEnd) => updateSample({ trimStart, trimEnd })}
          >
            <VideoThumb sample={video} />
          </TrimControl>
          <p className="ed__note">TRIM belongs to the sample: every pad using “{video.name}” follows it.</p>
        </div>
      )}
    </div>
  );
}

function AudioSection({ pad, audio, set }: SectionProps & { audio: AudioSample | null }) {
  const { state, dispatch } = useStore();
  const [picking, setPicking] = useState(false);
  const s = pad.settings;
  const updateSample = (patch: Partial<AudioSample>) => audio && dispatch({ type: 'update-audio', id: audio.id, patch });

  return (
    <div className="ed__sec ed__sec--audio">
      <div className="ed__sec-head">
        <span className="tag tag--audio is-on">A</span>
        <span className="mono ed__sec-title">AUDIO</span>
        <Toggle label={s.audioEnabled ? 'ON' : 'MUTED'} tone="audio" on={s.audioEnabled} onChange={(v) => set({ audioEnabled: v })} />
      </div>

      <div className="ed__slot">
        <div className="ed__slot-media">
          {audio ? <SampleWaveform peaks={audio.waveformData} bars={26} /> : <span className="ed__none">NO AUDIO</span>}
        </div>
        <div className="ed__slot-meta">
          <span className="mono ed__slot-name">{audio?.name ?? '—'}</span>
          <span className="label">
            {audio ? `${formatSec(audio.duration)} · ${(audio.sampleRate / 1000).toFixed(1)}k` : 'pick from the audio library'}
          </span>
        </div>
      </div>

      <div className="ed__actions">
        <button type="button" className={`btn btn--audio ${picking ? 'btn--solid' : ''}`} onClick={() => setPicking((p) => !p)} aria-expanded={picking}>
          SELECT AUDIO
        </button>
        <button type="button" className="btn" disabled={!audio} onClick={() => audio && playbackEngine.previewAudio(audio)}>
          PREVIEW
        </button>
        <button
          type="button"
          className="btn btn--danger"
          disabled={!audio}
          onClick={() => dispatch({ type: 'assign-audio', padId: pad.id, audioId: null })}
        >
          CLEAR
        </button>
      </div>

      {picking && (
        <ul className="ed__picker" role="listbox" aria-label="Choose audio">
          {state.project.audios.length === 0 && <li className="label">The audio library is empty.</li>}
          {state.project.audios.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                role="option"
                aria-selected={a.id === audio?.id}
                className={`ed__pick ${a.id === audio?.id ? 'is-current' : ''}`}
                onClick={() => {
                  dispatch({ type: 'assign-audio', padId: pad.id, audioId: a.id });
                  setPicking(false);
                }}
              >
                <span className="ed__pick-media"><SampleWaveform peaks={a.waveformData} bars={14} /></span>
                <span className="mono">{a.name}</span>
                <span className="label">{formatSec(a.duration)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {audio && (
        <div className="ed__controls">
          <div className="ed__row">
            <Toggle label="LOOP" tone="audio" on={s.audioLoop} onChange={(v) => set({ audioLoop: v })} />
          </div>
          <Slider
            label="VOLUME"
            min={0}
            max={1.5}
            step={0.01}
            value={s.audioVolume}
            resetTo={1}
            accent="var(--audio)"
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => set({ audioVolume: v })}
          />
          <Slider
            label="PITCH"
            min={-24}
            max={24}
            step={0.5}
            value={rateToSemitones(s.audioPitch)}
            resetTo={0}
            accent="var(--audio)"
            format={(st) => `${st > 0 ? '+' : ''}${st.toFixed(1)}st`}
            onChange={(st) => set({ audioPitch: semitonesToRate(st) })}
          />
          <TrimControl
            tone="audio"
            duration={audio.duration}
            start={audio.trimStart}
            end={audio.trimEnd}
            onChange={(trimStart, trimEnd) => updateSample({ trimStart, trimEnd })}
          >
            <SampleWaveform peaks={audio.waveformData} />
          </TrimControl>
          <p className="ed__note">TRIM belongs to the sample: every pad using “{audio.name}” follows it.</p>
        </div>
      )}
    </div>
  );
}
