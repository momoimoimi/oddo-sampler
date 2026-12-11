import { useCallback, useRef } from 'react';
import { useLookup, useStore } from '../../app/store';
import { playbackEngine } from '../../engine';
import { PAD_KEYS } from '../../hooks/usePadKeys';
import { useFrame, usePlayback } from '../../hooks/usePlayback';
import { Pad } from '../Pad/Pad';
import './PadGrid.css';

interface Props {
  onPress: (index: number) => void;
}

export function PadGrid({ onPress }: Props) {
  const { state, dispatch } = useStore();
  const { padVideo, padAudio } = useLookup();
  const snap = usePlayback();
  const padEls = useRef<(HTMLButtonElement | null)[]>([]);

  // progress bar on the active pad, written straight to a CSS variable every frame
  useFrame(() => {
    const p = playbackEngine.progress();
    padEls.current.forEach((el, i) => {
      if (!el) return;
      const active = state.project.pads[i]?.id === snap.padId && p !== null;
      el.style.setProperty('--progress', active ? String(Math.min(1, Math.max(0, p))) : '0');
    });
  });

  const onDropSample = useCallback(
    (index: number, kind: 'video' | 'audio', id: string) => {
      const padId = state.project.pads[index].id;
      if (kind === 'video') dispatch({ type: 'assign-video', padId, videoId: id });
      else dispatch({ type: 'assign-audio', padId, audioId: id });
      dispatch({ type: 'select-pad', padId });
    },
    [dispatch, state.project.pads],
  );

  const isPlaying = snap.video === 'playing' || snap.audio === 'playing';

  return (
    <section className="pads" aria-label="Pads">
      <div className="pads__grid">
        {state.project.pads.map((pad, i) => (
          <Pad
            key={pad.id}
            ref={(el) => {
              padEls.current[i] = el;
            }}
            pad={pad}
            index={i}
            video={padVideo(pad)}
            audio={padAudio(pad)}
            keyLabel={PAD_KEYS[i]}
            selected={pad.id === state.selectedPadId}
            playing={isPlaying && pad.id === snap.padId}
            flash={pad.id === snap.padId ? snap.seq : 0}
            onPress={onPress}
            onDropSample={onDropSample}
          />
        ))}
      </div>
    </section>
  );
}
