import type { AudioSample, ProceduralAudioId } from '../types/audio';
import type { Pad } from '../types/pad';
import { createEmptyPads } from '../types/pad';
import type { Project } from '../types/project';
import type { ProceduralVideoId, VideoSample } from '../types/video';
import { audioEngine } from '../engine';
import { computePeaks } from '../services/waveform';
import { makeThumbnail } from '../services/MediaImport';
import { LOW_H, LOW_W, proceduralVideos, renderProceduralFrame } from './proceduralVideo';
import { MOCK_SAMPLE_RATE, proceduralAudios } from './proceduralAudio';

/**
 * The demo kit: generated clips and sounds, wired to pads so every pad state
 * (video+audio, video only, audio only, empty) and sample reuse are visible.
 */

async function mockVideo(gen: ProceduralVideoId, n: number): Promise<VideoSample> {
  const def = proceduralVideos[gen];
  const thumbnailBlob = await makeThumbnail((c) => renderProceduralFrame(gen, def.duration * 0.35, c));
  return {
    id: `video-${String(n).padStart(3, '0')}`,
    name: def.name,
    source: { kind: 'procedural', generator: gen },
    mediaBlob: null,
    thumbnailBlob,
    duration: def.duration,
    width: LOW_W,
    height: LOW_H,
    frameRate: def.frameRate,
    trimStart: 0,
    trimEnd: def.duration,
    playbackSpeed: 1,
    loop: true,
    createdAt: Date.now(),
  };
}

/** Renders a built-in sound into an AudioBuffer (also used when a saved project is restored). */
export function proceduralAudioBuffer(gen: ProceduralAudioId): AudioBuffer {
  const data = proceduralAudios[gen].render();
  const buffer = new AudioBuffer({ length: data.length, sampleRate: MOCK_SAMPLE_RATE, numberOfChannels: 1 });
  buffer.getChannelData(0).set(data);
  return buffer;
}

function mockAudio(gen: ProceduralAudioId, n: number): AudioSample {
  const def = proceduralAudios[gen];
  const buffer = proceduralAudioBuffer(gen);
  const id = `audio-${String(n).padStart(3, '0')}`;
  audioEngine.setBuffer(id, buffer);
  return {
    id,
    name: def.name,
    source: { kind: 'procedural', generator: gen },
    mediaBlob: null,
    duration: buffer.duration,
    sampleRate: MOCK_SAMPLE_RATE,
    channels: 1,
    waveformData: computePeaks(buffer),
    trimStart: 0,
    trimEnd: buffer.duration,
    volume: 1,
    pitch: 1,
    loop: def.loop,
    createdAt: Date.now(),
  };
}

export async function createDemoProject(): Promise<Project> {
  const videoGens: ProceduralVideoId[] = ['night-city', 'sunset-bands', 'poly-spin', 'glitch-grid', 'tunnel', 'rain-window'];
  const audioGens: ProceduralAudioId[] = [
    'low-drone', 'analog-bass', 'drum-loop', 'soft-keys', 'filter-blips', 'tape-chord', 'rise-fx',
  ];
  const videos = await Promise.all(videoGens.map((g, i) => mockVideo(g, i + 1)));
  const audios = audioGens.map((g, i) => mockAudio(g, i + 1));

  const V = (gen: ProceduralVideoId) => videos[videoGens.indexOf(gen)];
  const A = (gen: ProceduralAudioId) => audios[audioGens.indexOf(gen)];

  const wiring: [VideoSample | null, AudioSample | null][] = [
    [V('night-city'), A('low-drone')],
    [V('sunset-bands'), A('analog-bass')],
    [null, A('drum-loop')],
    [V('poly-spin'), null],
    [V('tunnel'), A('tape-chord')],
    [V('glitch-grid'), A('filter-blips')],
    [V('rain-window'), A('rise-fx')],
    [V('night-city'), A('soft-keys')],
    [null, A('soft-keys')],
    [V('glitch-grid'), null],
    [V('poly-spin'), A('drum-loop')],
  ];

  const pads: Pad[] = createEmptyPads().map((pad, i) => {
    const w = wiring[i];
    if (!w) return pad;
    const [v, a] = w;
    return {
      ...pad,
      videoSampleId: v?.id ?? null,
      audioSampleId: a?.id ?? null,
      settings: { ...pad.settings, videoLoop: v?.loop ?? true, audioLoop: a?.loop ?? false },
    };
  });

  const now = Date.now();
  return {
    id: 'project-demo',
    name: 'untitled_session',
    videos,
    audios,
    pads,
    masterVolume: 0.8,
    createdAt: now,
    updatedAt: now,
  };
}
