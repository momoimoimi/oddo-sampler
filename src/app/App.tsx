import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioLibrary } from '../components/AudioLibrary/AudioLibrary';
import { Header } from '../components/Header/Header';
import { PadEditor } from '../components/PadEditor/PadEditor';
import { PadGrid } from '../components/PadGrid/PadGrid';
import { Transport, type PadMode } from '../components/Transport/Transport';
import { TakePanel } from '../components/Recorder/Recorder';
import { VideoLibrary } from '../components/VideoLibrary/VideoLibrary';
import { VideoPreview } from '../components/VideoPreview/VideoPreview';
import { audioEngine, playbackEngine, videoEngine } from '../engine';
import { thumbnailFromElement } from '../services/MediaImport';
import { usePadKeys } from '../hooks/usePadKeys';
import { usePlayback } from '../hooks/usePlayback';
import { padFrame } from '../types/pad';
import { createDemoProject } from '../mock/demoProject';
import { askPersistentStorage, loadSavedProject, saveProject } from '../services/ProjectStore';
import type { Project } from '../types/project';
import { StoreProvider, useLookup, useStore } from './store';
import './App.css';

type Sheet = 'video' | 'audio' | 'pad' | null;

const MOBILE = '(max-width: 819px)';

export function App() {
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // the saved project if there is one, otherwise the demo kit
    loadSavedProject()
      .catch(() => null)
      .then((saved) => saved ?? createDemoProject())
      .then(setProject, (e: unknown) => setError(String(e)));
  }, []);

  if (error) return <div className="boot mono">BOOT ERROR — {error}</div>;
  if (!project) return <div className="boot mono">LOADING SAMPLES…</div>;
  return (
    <StoreProvider initial={project}>
      <AutoSave />
      <Instrument />
    </StoreProvider>
  );
}

function Instrument() {
  const { state, dispatch } = useStore();
  const { padVideo, padAudio } = useLookup();
  const [mode, setMode] = useState<PadMode>('play');
  const [sheet, setSheet] = useState<Sheet>(null);

  // the latest values for event handlers that live outside React's render cycle
  const live = useRef({ state, padVideo, padAudio, mode });
  live.current = { state, padVideo, padAudio, mode };

  useEffect(() => {
    audioEngine.setMasterVolume(state.project.masterVolume);
  }, [state.project.masterVolume]);

  // framing edits apply to the clip on screen right away, without restarting it
  const snap = usePlayback();
  const showingPad = snap.videoPadId && snap.video === 'playing' ? state.project.pads.find((p) => p.id === snap.videoPadId) : null;
  const showingFrame = showingPad ? padFrame(showingPad.settings) : null;
  useEffect(() => {
    if (showingFrame) videoEngine.setFrame(showingFrame);
  }, [showingFrame?.zoom, showingFrame?.x, showingFrame?.y]); // eslint-disable-line react-hooks/exhaustive-deps

  // a clip that couldn't be thumbnailed at import gets one from its first played frame
  useEffect(() => {
    videoEngine.onFrameForThumbnail = (id, el) => {
      void thumbnailFromElement(el).then((blob) => {
        if (blob) dispatch({ type: 'update-video', id, patch: { thumbnailBlob: blob } });
      });
    };
    return () => {
      videoEngine.onFrameForThumbnail = null;
    };
  }, [dispatch]);

  const press = useCallback(
    (index: number) => {
      const { state: s, padVideo: pv, padAudio: pa, mode: m } = live.current;
      const pad = s.project.pads[index];
      if (!pad) return;
      dispatch({ type: 'select-pad', padId: pad.id });
      if (m === 'play') {
        playbackEngine.triggerPad(pad, pv(pad), pa(pad));
      } else {
        audioEngine.unlock();
        if (window.matchMedia(MOBILE).matches) setSheet('pad');
      }
    },
    [dispatch],
  );

  const playSelected = () => {
    const pad = state.project.pads.find((p) => p.id === state.selectedPadId);
    if (pad) playbackEngine.triggerPad(pad, padVideo(pad), padAudio(pad));
  };

  usePadKeys(press, () => playbackEngine.stop());

  const selectedNum = state.selectedPadId.replace('pad-', '');
  const toggle = (s: Sheet) => setSheet((cur) => (cur === s ? null : s));

  return (
    <div className={`app ${sheet ? 'has-sheet' : ''}`}>
      <Header />
      <VideoPreview />
      <Transport mode={mode} onMode={setMode} onPlay={playSelected} />
      <PadGrid onPress={press} />

      <div className="libs">
        <VideoLibrary open={sheet === 'video'} onClose={() => setSheet(null)} />
        <AudioLibrary open={sheet === 'audio'} onClose={() => setSheet(null)} />
      </div>
      <PadEditor open={sheet === 'pad'} onClose={() => setSheet(null)} />

      <button type="button" className="scrim" aria-label="Close panel" tabIndex={-1} onClick={() => setSheet(null)} />

      <nav className="tabbar" aria-label="Panels">
        <button type="button" className={`tabbar__btn tabbar__btn--video ${sheet === 'video' ? 'is-on' : ''}`} onClick={() => toggle('video')}>
          <span className="tabbar__mark" />
          VIDEO
        </button>
        <button type="button" className={`tabbar__btn tabbar__btn--audio ${sheet === 'audio' ? 'is-on' : ''}`} onClick={() => toggle('audio')}>
          <span className="tabbar__mark" />
          AUDIO
        </button>
        <button type="button" className={`tabbar__btn ${sheet === 'pad' ? 'is-on' : ''}`} onClick={() => toggle('pad')}>
          <span className="tabbar__num">{selectedNum}</span>
          EDIT PAD
        </button>
      </nav>
      <TakePanel />
    </div>
  );
}

/** Saves the project a moment after every change (and right away when the page is hidden). */
function AutoSave() {
  const { state } = useStore();
  const project = state.project;
  const latest = useRef(project);
  latest.current = project;

  useEffect(() => {
    askPersistentStorage();
    const flush = () => {
      if (document.visibilityState === 'hidden') void saveProject(latest.current);
    };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void saveProject(project), 500);
    return () => clearTimeout(t);
  }, [project]);

  return null;
}
