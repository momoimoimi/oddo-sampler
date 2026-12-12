import { forwardRef, memo, type CSSProperties, type DragEvent, type PointerEvent } from 'react';
import type { AudioSample } from '../../types/audio';
import { padFrame, padKind, type Pad as PadData } from '../../types/pad';
import type { VideoSample } from '../../types/video';
import { VideoThumb } from '../common/Controls';
import { SampleWaveform } from '../SampleWaveform/SampleWaveform';
import './Pad.css';

export const DRAG_VIDEO = 'application/x-gs-video';
export const DRAG_AUDIO = 'application/x-gs-audio';

interface Props {
  pad: PadData;
  index: number;
  video: VideoSample | null;
  audio: AudioSample | null;
  keyLabel: string;
  selected: boolean;
  playing: boolean;
  /** Bumps on every trigger of this pad, restarting the flash. */
  flash: number;
  onPress: (index: number) => void;
  onDropSample: (index: number, kind: 'video' | 'audio', id: string) => void;
}

/**
 * A stone key: an inset window (thumbnail and/or waveform) over an engraved
 * name plate, so you can always read what's on it.
 */
export const Pad = memo(
  forwardRef<HTMLButtonElement, Props>(function Pad(
    { pad, index, video, audio, keyLabel, selected, playing, flash, onPress, onDropSample },
    ref,
  ) {
    const kind = padKind(pad);
    const vOn = !!video && pad.settings.videoEnabled;
    const aOn = !!audio && pad.settings.audioEnabled;
    const num = String(index + 1).padStart(2, '0');

    const down = (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      onPress(index);
    };

    const over = (e: DragEvent) => {
      if (e.dataTransfer.types.includes(DRAG_VIDEO) || e.dataTransfer.types.includes(DRAG_AUDIO)) {
        e.preventDefault();
        e.currentTarget.classList.add('is-drop');
      }
    };
    const leave = (e: DragEvent) => e.currentTarget.classList.remove('is-drop');
    const drop = (e: DragEvent) => {
      e.currentTarget.classList.remove('is-drop');
      const v = e.dataTransfer.getData(DRAG_VIDEO);
      const a = e.dataTransfer.getData(DRAG_AUDIO);
      if (v) onDropSample(index, 'video', v);
      if (a) onDropSample(index, 'audio', a);
    };

    return (
      <button
        ref={ref}
        type="button"
        className={`pad pad--${kind} ${selected ? 'is-selected' : ''} ${playing ? 'is-playing' : ''}`}
        style={{ '--pad-hue': (index * 360) / 16 } as CSSProperties}
        aria-label={`${pad.name}: ${video ? `video ${video.name}` : 'no video'}, ${audio ? `audio ${audio.name}` : 'no audio'}`}
        aria-pressed={playing}
        onPointerDown={down}
        onClick={(e) => {
          // pointer already triggered on pointerdown; this is for keyboard (Enter)
          if (e.detail === 0) onPress(index);
        }}
        onDragOver={over}
        onDragLeave={leave}
        onDrop={drop}
      >
        <span className="pad__window">
          {video && (
            <VideoThumb sample={video} frame={padFrame(pad.settings)} className={`pad__thumb ${vOn ? '' : 'is-muted'}`} />
          )}
          {video && pad.settings.videoZoom > 1.001 && (
            <span className="pad__zoom">×{pad.settings.videoZoom.toFixed(1)}</span>
          )}
          {!video && audio && <span className="pad__fill" />}
          {audio && (
            <span className={`pad__wave ${aOn ? '' : 'is-muted'}`}>
              <SampleWaveform peaks={audio.waveformData} bars={24} color={video ? '#fff' : 'var(--pad-c)'} />
            </span>
          )}
          {kind === 'empty' && <span className="pad__empty">EMPTY</span>}
          <span className="pad__key">{keyLabel.toUpperCase()}</span>
          <span className="pad__progress" />
          {flash > 0 && <span key={flash} className="pad__flash" />}
        </span>

        <span className="pad__plate">
          <span className="pad__num">{num}</span>
          <span className="pad__names">
            <span className={`pad__name ${video ? '' : 'is-none'}`}>{video?.name ?? '—'}</span>
            <span className={`pad__name pad__name--audio ${audio ? '' : 'is-none'}`}>{audio?.name ?? '—'}</span>
          </span>
          <span className="pad__leds" aria-hidden="true">
            <i className={`led led--video ${vOn ? 'is-on' : ''}`} />
            <i className={`led led--audio ${aOn ? 'is-on' : ''}`} />
          </span>
        </span>
      </button>
    );
  }),
);
