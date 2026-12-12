import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../app/store';
import { audioEngine, playbackEngine, videoEngine } from '../../engine';
import { createDemoProject } from '../../mock/demoProject';
import './Header.css';

export function Header() {
  const { state, dispatch } = useStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  const reloadDemo = async () => {
    setBusy(true);
    playbackEngine.stop();
    state.project.videos.forEach((v) => videoEngine.release(v.id));
    state.project.audios.forEach((a) => audioEngine.release(a.id));
    dispatch({ type: 'load', project: await createDemoProject() });
    setBusy(false);
    setMenuOpen(false);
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

      <div className="hdr__save" title="Local saving (IndexedDB) comes in the next phase. Right now everything lives in memory and is lost on reload.">
        <i className="led" />
        <span className="label">MEMORY ONLY</span>
      </div>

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
