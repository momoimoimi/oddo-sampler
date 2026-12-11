import { useState } from 'react';
import { deleteAudio, useLookup, useStore } from '../../app/store';
import { audioEngine, playbackEngine } from '../../engine';
import { usePlayback } from '../../hooks/usePlayback';
import { formatSec, rateToSemitones, semitonesToRate } from '../../lib/util';
import { importAudioFile } from '../../services/MediaImport';
import type { AudioSample } from '../../types/audio';
import { Slider, Toggle, TrimControl } from '../common/Controls';
import { LibraryShell } from '../common/LibraryShell';
import { DRAG_AUDIO } from '../Pad/Pad';
import { SampleWaveform } from '../SampleWaveform/SampleWaveform';

interface Props {
  open?: boolean;
  onClose?: () => void;
}

export function AudioLibrary({ open, onClose }: Props) {
  const { state, dispatch } = useStore();
  const [editing, setEditing] = useState<string | null>(null);

  const onImport = async (files: File[]) => {
    for (const file of files) {
      const { sample, buffer } = await importAudioFile(file).catch(() => {
        throw new Error(`${file.name}: this browser cannot decode that format`);
      });
      audioEngine.setBuffer(sample.id, buffer);
      dispatch({ type: 'add-audio', sample });
    }
  };

  return (
    <LibraryShell
      tone="audio"
      title="AUDIO LIBRARY"
      count={state.project.audios.length}
      accept="audio/*"
      importLabel="+ IMPORT"
      onImport={onImport}
      onClose={onClose}
      open={open}
      className="panel-audio"
    >
      {state.project.audios.length === 0 && <p className="lib__empty">No audio yet. Import a sound.</p>}
      {state.project.audios.map((a) => (
        <AudioItem
          key={a.id}
          sample={a}
          editing={editing === a.id}
          onToggleEdit={() => setEditing((e) => (e === a.id ? null : a.id))}
        />
      ))}
    </LibraryShell>
  );
}

function AudioItem({ sample, editing, onToggleEdit }: { sample: AudioSample; editing: boolean; onToggleEdit: () => void }) {
  const { state, dispatch } = useStore();
  const { usage, padAudio } = useLookup();
  const snap = usePlayback();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selected = state.project.pads.find((p) => p.id === state.selectedPadId)!;
  const selectedNum = selected.name.replace('PAD ', '');
  const isOnSelected = selected.audioSampleId === sample.id;
  const used = usage('audio', sample.id);
  const activePad = snap.padId ? state.project.pads.find((p) => p.id === snap.padId) : null;
  const isActive =
    snap.audio === 'playing' &&
    ((activePad && padAudio(activePad)?.id === sample.id) || snap.label === `PREVIEW · ${sample.name}`);
  const update = (patch: Partial<AudioSample>) => dispatch({ type: 'update-audio', id: sample.id, patch });
  const region: [number, number] = [sample.trimStart / sample.duration, sample.trimEnd / sample.duration];

  return (
    <div className={`item ${isActive ? 'is-active' : ''}`}>
      <div
        className="item__row"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_AUDIO, sample.id);
          e.dataTransfer.effectAllowed = 'copy';
        }}
      >
        <div className="item__media">
          <SampleWaveform peaks={sample.waveformData} region={region} bars={18} />
        </div>
        <div className="item__meta">
          <span className="item__name">{sample.name}</span>
          <span className="item__sub">
            {formatSec(sample.trimEnd - sample.trimStart)} · {(sample.sampleRate / 1000).toFixed(1)}k ·{' '}
            {sample.channels === 1 ? 'MONO' : `${sample.channels}CH`}
            {' · '}
            <b>{used.length ? `${used.length} PAD${used.length > 1 ? 'S' : ''}` : 'UNUSED'}</b>
          </span>
        </div>
        <div className="item__actions">
          <button type="button" className="btn btn--icon" onClick={() => playbackEngine.previewAudio(sample)} title="Preview">
            ▶
          </button>
          <button
            type="button"
            className={`btn btn--assign ${isOnSelected ? 'is-current' : ''}`}
            onClick={() => dispatch({ type: 'assign-audio', padId: selected.id, audioId: isOnSelected ? null : sample.id })}
            title={isOnSelected ? `Remove from ${selected.name}` : `Assign to ${selected.name}`}
          >
            {isOnSelected ? '✓' : '→'}
            {selectedNum}
          </button>
          <button
            type="button"
            className={`btn btn--icon ${editing ? 'btn--solid' : ''}`}
            onClick={onToggleEdit}
            aria-expanded={editing}
            title="Edit sample"
          >
            ✎
          </button>
        </div>
      </div>

      {editing && (
        <div className="item__edit">
          <input
            className="text-input"
            value={sample.name}
            aria-label="Sample name"
            spellCheck={false}
            onChange={(e) => update({ name: e.target.value })}
          />
          <TrimControl
            tone="audio"
            duration={sample.duration}
            start={sample.trimStart}
            end={sample.trimEnd}
            onChange={(trimStart, trimEnd) => update({ trimStart, trimEnd })}
          >
            <SampleWaveform peaks={sample.waveformData} />
          </TrimControl>
          <Slider
            label="VOLUME"
            min={0}
            max={1.5}
            step={0.01}
            value={sample.volume}
            resetTo={1}
            accent="var(--audio)"
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => update({ volume: v })}
          />
          <Slider
            label="PITCH"
            min={-24}
            max={24}
            step={0.5}
            value={rateToSemitones(sample.pitch)}
            resetTo={0}
            accent="var(--audio)"
            format={(st) => `${st > 0 ? '+' : ''}${st.toFixed(1)}st`}
            onChange={(st) => update({ pitch: semitonesToRate(st) })}
          />
          <div className="item__edit-row">
            <Toggle label="LOOP" tone="audio" on={sample.loop} onChange={(loop) => update({ loop })} />
            <span className="label">default for new pads</span>
            <button
              type="button"
              className="btn btn--danger"
              style={{ marginLeft: 'auto' }}
              onClick={() => (confirmDelete ? deleteAudio(dispatch, sample.id) : setConfirmDelete(true))}
              onBlur={() => setConfirmDelete(false)}
            >
              {confirmDelete ? `DELETE? (${used.length} PADS)` : 'DELETE'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
