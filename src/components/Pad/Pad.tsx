import { forwardRef, memo, type CSSProperties, type DragEvent, type PointerEvent } from 'react';
import type { AudioSample } from '../../types/audio';
import { padKind, type Pad as PadData } from '../../types/pad';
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

const KIND_LABEL = { av: 'V+A', video: 'V', audio: 'A', empty: 'EMPTY' } as const;

export const Pad = memo(
  forwardRef<HTMLButtonElement, Props>(function Pad(
    { pad, index, video, audio, keyLabel, selected, playing, flash, onPress, onDropSample },
    ref,
  ) {
    const kind = padKind(pad);
    const vOn = !!video && pad.settings.videoEnabled;
    const aOn = !!audio && pad.settings.audioEnabled;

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
        <span className="pad__media">
          {video && <VideoThumb sample={video} className={`pad__thumb ${vOn ? '' : 'is-muted'}`} />}
          {!video && audio && <span className="pad__fill" />}
        </span>

        {audio && (
          <span className={`pad__wave ${aOn ? '' : 'is-muted'}`}>
            <SampleWaveform peaks={audio.waveformData} bars={28} color={video ? 'var(--ink)' : 'var(--pad-c)'} />
          </span>
        )}

        <span className="pad__top">
          <span className="pad__num mono">{String(index + 1).padStart(2, '0')}</span>
          <span className="pad__tags">
            <span className={`tag tag--video ${vOn ? 'is-on' : ''}`}>V</span>
            <span className={`tag tag--audio ${aOn ? 'is-on' : ''}`}>A</span>
          </span>
        </span>

        <span className="pad__bottom mono">
          <span className="pad__kind">{KIND_LABEL[kind]}</span>
          <span className="pad__key">{keyLabel.toUpperCase()}</span>
        </span>

        <span className="pad__progress" />
        {flash > 0 && <span key={flash} className="pad__flash" />}
      </button>
    );
  }),
);
