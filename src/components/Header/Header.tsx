import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../app/store';
import { audioEngine, playbackEngine, videoEngine } from '../../engine';
import { createDemoProject } from '../../mock/demoProject';
import { downloadProject, importProjectFile, useSaveStatus, type SaveStatus } from '../../services/ProjectStore';
import type { Project } from '../../types/project';
import './Header.css';

export function Header() {
  const { state, dispatch } = useStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const save = useSaveStatus();

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  /** Swaps in another project, freeing everything the old one held in the engines. */
  const replaceProject = async (make: () => Promise<Project>) => {
    setBusy(true);
    setNote(null);
    try {
      const next = await make();
      playbackEngine.stop();
      // video elements are rebuilt on play, so drop them all (a reused id may hold another file).
      // audio buffers for the new project are already set, so only free ids it doesn't use.
      state.project.videos.forEach((v) => videoEngine.release(v.id));
      const keepA = new Set(next.audios.map((a) => a.id));
      state.project.audios.forEach((a) => !keepA.has(a.id) && audioEngine.release(a.id));
      dispatch({ type: 'load', project: next });
      setMenuOpen(false);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const reloadDemo = () => {
    if (!window.confirm('Replace this project with the demo kit? Export it first if you want to keep it.')) return;
    void replaceProject(createDemoProject);
  };

  const exportFile = () => {
    downloadProject(state.project);
    setMenuOpen(false);
  };

  const openFile = (file: File | undefined) => {
    if (!file) return;
    if (!window.confirm(`Open "${file.name}"? It replaces the current project.`)) return;
    void replaceProject(() => importProjectFile(file));
  };

  const clearPads = () => {
    playbackEngine.stop();
    dispatch({ type: 'clear-pads' });
    setMenuOpen(false);
  };

  const { videos, audios, pads } = state.project;
  const used = pads.filter((p) => p.videoSampleId || p.audioSampleId).length;

  return (
    <header className="hdr">
      <div className="hdr__logo" aria-label="ODDO SAMPLER">
        <span className="hdr__logo-a">ODDO</span>
        <span className="hdr__logo-b">SAMPLER</span>
      </div>

      <label className="hdr__project">
        <span className="label">PROJECT</span>
        <input
          className="hdr__name"
          value={state.project.name}
          spellCheck={false}
          maxLength={40}
          onChange={(e) => dispatch({ type: 'rename-project', name: e.target.value })}
        />
      </label>

      <div className="hdr__stats" aria-label="library counts">
        <span className="hdr__stat">
          <span className="label">VIDEO</span>
          <b className="hdr__lcd">{String(videos.length).padStart(2, '0')}</b>
        </span>
        <span className="hdr__stat">
          <span className="label">AUDIO</span>
          <b className="hdr__lcd">{String(audios.length).padStart(2, '0')}</b>
        </span>
        <span className="hdr__stat">
          <span className="label">PADS</span>
          <b className="hdr__lcd">{String(used).padStart(2, '0')}</b>
        </span>
      </div>

      <SaveBadge status={save} />

      <input
        ref={fileRef}
        type="file"
        accept=".oddo"
        hidden
        onChange={(e) => {
          openFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <div className="hdr__menu" ref={menuRef}>
        <button
          type="button"
          className="btn"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          PROJECT ▾
        </button>
        {menuOpen && (
          <div className="hdr__dropdown" role="menu">
            <button type="button" role="menuitem" className="hdr__item" onClick={exportFile} disabled={busy}>
              <span>SAVE TO FILE</span>
              <span className="label">.oddo · backup / move to another device</span>
            </button>
            <button type="button" role="menuitem" className="hdr__item" onClick={() => fileRef.current?.click()} disabled={busy}>
              <span>{busy ? 'OPENING…' : 'OPEN FILE'}</span>
              <span className="label">replaces this project</span>
            </button>
            {note && <p className="hdr__note">{note}</p>}
            <hr className="hdr__sep" />
            <button type="button" role="menuitem" className="hdr__item" onClick={reloadDemo} disabled={busy}>
              <span>RELOAD DEMO KIT</span>
              <span className="label">resets everything</span>
            </button>
            <button type="button" role="menuitem" className="hdr__item" onClick={clearPads}>
              <span>CLEAR ALL PADS</span>
              <span className="label">libraries stay</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

function SaveBadge({ status }: { status: SaveStatus }) {
  const view: Record<SaveStatus['state'], { led: string; text: string; title: string }> = {
    idle: { led: '', text: 'NOT SAVED YET', title: 'Saves to this browser automatically.' },
    saving: { led: 'led--busy', text: 'SAVING…', title: 'Saving to this browser.' },
    saved: {
      led: 'led--ok',
      text: 'SAVED',
      title: 'Saved in this browser. It stays after reload. Use PROJECT → SAVE TO FILE for a backup or another device.',
    },
    error: {
      led: 'led--bad',
      text: 'NOT SAVED',
      title: status.state === 'error' ? `Could not save: ${status.message}` : '',
    },
    unavailable: {
      led: 'led--bad',
      text: 'MEMORY ONLY',
      title: 'This browser does not allow saving here (private mode?). Use PROJECT → SAVE TO FILE.',
    },
  };
  const v = view[status.state];
  return (
    <div className="hdr__save" title={v.title} role="status">
      <i className={`led ${v.led}`} />
      <span className="label">{v.text}</span>
    </div>
  );
}
