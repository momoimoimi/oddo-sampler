import { createContext, useContext, useMemo, useReducer, type Dispatch, type ReactNode } from 'react';
import type { AudioSample } from '../types/audio';
import type { Pad, PadSettings } from '../types/pad';
import { createEmptyPads } from '../types/pad';
import type { Project } from '../types/project';
import type { VideoSample } from '../types/video';
import { audioEngine, videoEngine } from '../engine';

/**
 * Project state. Plain data only; engines hold buffers and playback.
 * Video and audio assignment are separate actions on purpose:
 * one never touches the other.
 */

export interface AppState {
  project: Project;
  selectedPadId: string;
}

export type Action =
  | { type: 'load'; project: Project }
  | { type: 'rename-project'; name: string }
  | { type: 'select-pad'; padId: string }
  | { type: 'assign-video'; padId: string; videoId: string | null }
  | { type: 'assign-audio'; padId: string; audioId: string | null }
  | { type: 'pad-settings'; padId: string; patch: Partial<PadSettings> }
  | { type: 'clear-pads' }
  | { type: 'add-video'; sample: VideoSample }
  | { type: 'add-audio'; sample: AudioSample }
  | { type: 'update-video'; id: string; patch: Partial<VideoSample> }
  | { type: 'update-audio'; id: string; patch: Partial<AudioSample> }
  | { type: 'delete-video'; id: string }
  | { type: 'delete-audio'; id: string }
  | { type: 'master-volume'; value: number };

function touch(state: AppState, project: Partial<Project>): AppState {
  return { ...state, project: { ...state.project, ...project, updatedAt: Date.now() } };
}

function mapPad(pads: Pad[], padId: string, fn: (p: Pad) => Pad): Pad[] {
  return pads.map((p) => (p.id === padId ? fn(p) : p));
}

export function reducer(state: AppState, action: Action): AppState {
  const { project } = state;
  switch (action.type) {
    case 'load':
      return { project: action.project, selectedPadId: action.project.pads[0].id };
    case 'rename-project':
      return touch(state, { name: action.name });
    case 'select-pad':
      return { ...state, selectedPadId: action.padId };
    case 'assign-video': {
      const sample = project.videos.find((v) => v.id === action.videoId);
      return touch(state, {
        pads: mapPad(project.pads, action.padId, (p) => ({
          ...p,
          videoSampleId: action.videoId,
          settings: sample ? { ...p.settings, videoLoop: sample.loop } : p.settings,
        })),
      });
    }
    case 'assign-audio': {
      const sample = project.audios.find((a) => a.id === action.audioId);
      return touch(state, {
        pads: mapPad(project.pads, action.padId, (p) => ({
          ...p,
          audioSampleId: action.audioId,
          settings: sample ? { ...p.settings, audioLoop: sample.loop } : p.settings,
        })),
      });
    }
    case 'pad-settings':
      return touch(state, {
        pads: mapPad(project.pads, action.padId, (p) => ({ ...p, settings: { ...p.settings, ...action.patch } })),
      });
    case 'clear-pads':
      return touch(state, { pads: createEmptyPads() });
    case 'add-video':
      return touch(state, { videos: [...project.videos, action.sample] });
    case 'add-audio':
      return touch(state, { audios: [...project.audios, action.sample] });
    case 'update-video':
      return touch(state, {
        videos: project.videos.map((v) => (v.id === action.id ? { ...v, ...action.patch } : v)),
      });
    case 'update-audio':
      return touch(state, {
        audios: project.audios.map((a) => (a.id === action.id ? { ...a, ...action.patch } : a)),
      });
    case 'delete-video':
      return touch(state, {
        videos: project.videos.filter((v) => v.id !== action.id),
        pads: project.pads.map((p) => (p.videoSampleId === action.id ? { ...p, videoSampleId: null } : p)),
      });
    case 'delete-audio':
      return touch(state, {
        audios: project.audios.filter((a) => a.id !== action.id),
        pads: project.pads.map((p) => (p.audioSampleId === action.id ? { ...p, audioSampleId: null } : p)),
      });
    case 'master-volume':
      return touch(state, { masterVolume: action.value });
  }
}

interface StoreValue {
  state: AppState;
  dispatch: Dispatch<Action>;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ initial, children }: { initial: Project; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { project: initial, selectedPadId: initial.pads[0].id });
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(StoreContext);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}

/** Lookups used all over the UI. */
export function useLookup() {
  const { state } = useStore();
  return useMemo(() => {
    const videos = new Map(state.project.videos.map((v) => [v.id, v]));
    const audios = new Map(state.project.audios.map((a) => [a.id, a]));
    const usage = (kind: 'video' | 'audio', id: string) =>
      state.project.pads.filter((p) => (kind === 'video' ? p.videoSampleId : p.audioSampleId) === id).map((p) => p.id);
    const padVideo = (pad: Pad) => (pad.videoSampleId ? videos.get(pad.videoSampleId) ?? null : null);
    const padAudio = (pad: Pad) => (pad.audioSampleId ? audios.get(pad.audioSampleId) ?? null : null);
    return { videos, audios, usage, padVideo, padAudio };
  }, [state.project]);
}

/** Removing a sample also frees its engine resources. */
export function deleteVideo(dispatch: Dispatch<Action>, id: string) {
  videoEngine.release(id);
  dispatch({ type: 'delete-video', id });
}

export function deleteAudio(dispatch: Dispatch<Action>, id: string) {
  audioEngine.release(id);
  dispatch({ type: 'delete-audio', id });
}
