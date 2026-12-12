import { useSyncExternalStore } from 'react';
import { audioEngine } from '../engine';
import { proceduralAudioBuffer } from '../mock/demoProject';
import { proceduralAudios } from '../mock/proceduralAudio';
import { proceduralVideos } from '../mock/proceduralVideo';
import type { AudioSample } from '../types/audio';
import { createEmptyPads, defaultPadSettings, type Pad } from '../types/pad';
import type { Project } from '../types/project';
import type { VideoSample } from '../types/video';

/**
 * Keeps the project in the browser (IndexedDB), so it survives reloads.
 *
 * Two stores:
 * - `projects`: the project as plain data, media blobs taken out (small, rewritten on every change)
 * - `blobs`: media and thumbnails, keyed by sample id; each blob is written once
 *
 * Saved blobs are remembered by identity, so an autosave only writes what's new.
 */

const DB_NAME = 'oddo-sampler';
const DB_VERSION = 1;
const CURRENT = 'current';

type BlobKind = 'media' | 'thumb';
const blobKey = (sampleId: string, kind: BlobKind) => `${sampleId}:${kind}`;

/* ---------------- status (shown in the header) ---------------- */

export type SaveStatus =
  | { state: 'idle' }
  | { state: 'saving' }
  | { state: 'saved'; at: number }
  | { state: 'error'; message: string }
  | { state: 'unavailable' };

let status: SaveStatus = { state: 'idle' };
const listeners = new Set<() => void>();

function setStatus(s: SaveStatus) {
  status = s;
  listeners.forEach((l) => l());
}

export function useSaveStatus(): SaveStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

/* ---------------- IndexedDB plumbing ---------------- */

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('this browser has no IndexedDB'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects');
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('could not open storage'));
      req.onblocked = () => reject(new Error('storage is blocked by another tab'));
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('storage write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('storage write was aborted'));
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('storage read failed'));
  });
}

/* ---------------- save ---------------- */

/** Blobs already in the `blobs` store, by identity. */
const savedBlobs = new WeakSet<Blob>();

function sampleBlobs(p: Project): { key: string; blob: Blob }[] {
  const out: { key: string; blob: Blob }[] = [];
  for (const v of p.videos) {
    if (v.mediaBlob) out.push({ key: blobKey(v.id, 'media'), blob: v.mediaBlob });
    if (v.thumbnailBlob) out.push({ key: blobKey(v.id, 'thumb'), blob: v.thumbnailBlob });
  }
  for (const a of p.audios) if (a.mediaBlob) out.push({ key: blobKey(a.id, 'media'), blob: a.mediaBlob });
  return out;
}

/** The project as plain data, blobs taken out. */
function stripBlobs(p: Project): Project {
  return {
    ...p,
    videos: p.videos.map((v) => ({ ...v, mediaBlob: null, thumbnailBlob: null })),
    audios: p.audios.map((a) => ({ ...a, mediaBlob: null })),
  };
}

let saving: Promise<void> = Promise.resolve();
let pending: Project | null = null;

/** Saves the project. Calls made while a save is running collapse into one follow-up save. */
export function saveProject(p: Project): Promise<void> {
  const first = pending === null;
  pending = p;
  if (!first) return saving;
  saving = saving.then(async () => {
    const project = pending!;
    pending = null;
    setStatus({ state: 'saving' });
    try {
      await writeProject(project);
      setStatus({ state: 'saved', at: Date.now() });
    } catch (e) {
      setStatus(errorStatus(e));
    }
  });
  return saving;
}

async function writeProject(p: Project): Promise<void> {
  const db = await openDb();
  const blobs = sampleBlobs(p);
  const fresh = blobs.filter((b) => !savedBlobs.has(b.blob));

  // big media first, in its own transaction, so a full disk doesn't leave a half project
  if (fresh.length) {
    const tx = db.transaction('blobs', 'readwrite');
    const store = tx.objectStore('blobs');
    for (const b of fresh) store.put(b.blob, b.key);
    await done(tx);
    fresh.forEach((b) => savedBlobs.add(b.blob));
  }

  const tx = db.transaction(['projects', 'blobs'], 'readwrite');
  tx.objectStore('projects').put(stripBlobs(p), CURRENT);
  // drop media of samples that were deleted
  const live = new Set(blobs.map((b) => b.key));
  const blobStore = tx.objectStore('blobs');
  const keys = await request(blobStore.getAllKeys());
  for (const k of keys) if (!live.has(String(k))) blobStore.delete(k);
  await done(tx);
}

function errorStatus(e: unknown): SaveStatus {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'QuotaExceededError') return { state: 'error', message: 'storage is full: export the project to keep it' };
  if (e instanceof Error && /no IndexedDB|blocked/.test(e.message)) return { state: 'unavailable' };
  return { state: 'error', message: e instanceof Error ? e.message : String(e) };
}

/** Asks the browser not to clear our storage when space runs low (it may say no). */
export function askPersistentStorage(): void {
  navigator.storage?.persist?.().catch(() => undefined);
}

/* ---------------- load ---------------- */

/** The saved project, or null if there is none. Media is attached and engines are ready. */
export async function loadSavedProject(): Promise<Project | null> {
  let db: IDBDatabase;
  try {
    db = await openDb();
  } catch (e) {
    setStatus(errorStatus(e));
    return null;
  }
  const tx = db.transaction(['projects', 'blobs'], 'readonly');
  const saved = (await request(tx.objectStore('projects').get(CURRENT))) as Project | undefined;
  if (!saved) return null;
  const blobStore = tx.objectStore('blobs');
  const get = async (key: string) => {
    const b = (await request(blobStore.get(key))) as Blob | undefined;
    if (b) savedBlobs.add(b);
    return b ?? null;
  };
  const videos = await Promise.all(
    saved.videos.map(async (v) => ({ ...v, mediaBlob: await get(blobKey(v.id, 'media')), thumbnailBlob: await get(blobKey(v.id, 'thumb')) })),
  );
  const audios = await Promise.all(saved.audios.map(async (a) => ({ ...a, mediaBlob: await get(blobKey(a.id, 'media')) })));
  const project = await hydrateProject({ ...saved, videos, audios });
  setStatus({ state: 'saved', at: project.updatedAt });
  return project;
}

/**
 * Makes a project coming from storage or a file safe to use: drops samples whose
 * media is missing, fills in pad settings added since it was saved, and gives
 * the audio engine its buffers.
 */
export async function hydrateProject(p: Project): Promise<Project> {
  const videos: VideoSample[] = (p.videos ?? []).filter((v) =>
    v.source.kind === 'file' ? !!v.mediaBlob : v.source.generator in proceduralVideos,
  );
  const audios: AudioSample[] = [];
  for (const a of p.audios ?? []) {
    try {
      if (a.source.kind === 'procedural') {
        if (!(a.source.generator in proceduralAudios)) continue;
        audioEngine.setBuffer(a.id, proceduralAudioBuffer(a.source.generator));
      } else {
        if (!a.mediaBlob) continue;
        audioEngine.setBuffer(a.id, await audioEngine.decode(await a.mediaBlob.arrayBuffer()));
      }
      audios.push(a);
    } catch {
      /* a sound that no longer decodes is left out rather than breaking the project */
    }
  }
  const videoIds = new Set(videos.map((v) => v.id));
  const audioIds = new Set(audios.map((a) => a.id));
  const empty = createEmptyPads();
  const pads: Pad[] = empty.map((fresh, i) => {
    const old = p.pads?.[i];
    if (!old) return fresh;
    return {
      ...fresh,
      ...old,
      videoSampleId: old.videoSampleId && videoIds.has(old.videoSampleId) ? old.videoSampleId : null,
      audioSampleId: old.audioSampleId && audioIds.has(old.audioSampleId) ? old.audioSampleId : null,
      settings: { ...defaultPadSettings(), ...old.settings },
    };
  });
  return { ...p, videos, audios, pads, masterVolume: p.masterVolume ?? 0.8 };
}

/* ---------------- project file (.oddo) ---------------- */

/*
 * One file: "ODDO" + version byte, then a 4-byte JSON length, the JSON, and every
 * blob's bytes back to back. The JSON says where each blob starts and ends.
 */
const MAGIC = 'ODDO';
const FILE_VERSION = 1;

interface BlobRef {
  $blob: number;
  start: number;
  end: number;
  type: string;
}

export function projectFileName(p: Project): string {
  const safe = p.name.trim().replace(/[^\p{L}\p{N}_ -]+/gu, '_').slice(0, 40) || 'project';
  return `${safe}.oddo`;
}

export function exportProjectFile(p: Project): Blob {
  const parts: Blob[] = [];
  let offset = 0;
  const ref = (b: Blob | null): BlobRef | null => {
    if (!b) return null;
    const r: BlobRef = { $blob: parts.length, start: offset, end: offset + b.size, type: b.type };
    parts.push(b);
    offset += b.size;
    return r;
  };
  const data = {
    ...p,
    videos: p.videos.map((v) => ({ ...v, mediaBlob: ref(v.mediaBlob), thumbnailBlob: ref(v.thumbnailBlob) })),
    audios: p.audios.map((a) => ({ ...a, mediaBlob: ref(a.mediaBlob) })),
  };
  const json = new TextEncoder().encode(JSON.stringify(data));
  const head = new Uint8Array(9);
  head.set(new TextEncoder().encode(MAGIC), 0);
  head[4] = FILE_VERSION;
  new DataView(head.buffer).setUint32(5, json.length, true);
  return new Blob([head, json, ...parts], { type: 'application/octet-stream' });
}

export async function importProjectFile(file: Blob): Promise<Project> {
  const head = new Uint8Array(await file.slice(0, 9).arrayBuffer());
  if (head.length < 9 || new TextDecoder().decode(head.slice(0, 4)) !== MAGIC) {
    throw new Error('this is not an ODDO SAMPLER project file');
  }
  if (head[4] > FILE_VERSION) throw new Error('this project was made by a newer version');
  const jsonLen = new DataView(head.buffer).getUint32(5, true);
  const body = 9 + jsonLen;
  const data = JSON.parse(new TextDecoder().decode(await file.slice(9, body).arrayBuffer())) as Project;
  const blob = (r: unknown): Blob | null => {
    if (!r || typeof r !== 'object' || !('$blob' in r)) return null;
    const { start, end, type } = r as BlobRef;
    return new Blob([file.slice(body + start, body + end)], { type });
  };
  const project: Project = {
    ...data,
    videos: data.videos.map((v) => ({ ...v, mediaBlob: blob(v.mediaBlob), thumbnailBlob: blob(v.thumbnailBlob) })),
    audios: data.audios.map((a) => ({ ...a, mediaBlob: blob(a.mediaBlob) })),
  };
  return hydrateProject(project);
}

/** Starts a download of the project file. */
export function downloadProject(p: Project): void {
  const url = URL.createObjectURL(exportProjectFile(p));
  const a = document.createElement('a');
  a.href = url;
  a.download = projectFileName(p);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
