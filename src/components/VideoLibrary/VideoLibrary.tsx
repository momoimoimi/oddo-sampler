import { useState } from 'react';
import { deleteVideo, useLookup, useStore } from '../../app/store';
import { playbackEngine, videoEngine } from '../../engine';
import { usePlayback } from '../../hooks/usePlayback';
import { formatSec } from '../../lib/util';
import { importVideoFile } from '../../services/MediaImport';
import type { VideoSample } from '../../types/video';
import { Slider, Toggle, TrimControl, VideoThumb } from '../common/Controls';
import { LibraryShell } from '../common/LibraryShell';
import { DRAG_VIDEO } from '../Pad/Pad';

interface Props {
  open?: boolean;
  onClose?: () => void;
}

export function VideoLibrary({ open, onClose }: Props) {
  const { state, dispatch } = useStore();
  const [editing, setEditing] = useState<string | null>(null);

  const onImport = async (files: File[]) => {
    for (const file of files) {
      const sample = await importVideoFile(file);
      videoEngine.prepare(sample);
      dispatch({ type: 'add-video', sample });
    }
  };

  return (
    <LibraryShell
      tone="video"
      title="VIDEO LIBRARY"
      count={state.project.videos.length}
      accept="video/*"
      importLabel="+ IMPORT"
      onImport={onImport}
      onClose={onClose}
      open={open}
      className="panel-video"
    >
      {state.project.videos.length === 0 && <p className="lib__empty">No video yet. Import a clip.</p>}
      {state.project.videos.map((v) => (
        <VideoItem
          key={v.id}
          sample={v}
          editing={editing === v.id}
          onToggleEdit={() => setEditing((e) => (e === v.id ? null : v.id))}
        />
      ))}
    </LibraryShell>
  );
}

function VideoItem({ sample, editing, onToggleEdit }: { sample: VideoSample; editing: boolean; onToggleEdit: () => void }) {
  const { state, dispatch } = useStore();
  const { usage } = useLookup();
  const snap = usePlayback();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selected = state.project.pads.find((p) => p.id === state.selectedPadId)!;
  const selectedNum = selected.name.replace('PAD ', '');
  const isOnSelected = selected.videoSampleId === sample.id;
  const used = usage('video', sample.id);
  const isActive = snap.video === 'playing' && videoEngine.activeSampleId() === sample.id;
  const update = (patch: Partial<VideoSample>) => dispatch({ type: 'update-video', id: sample.id, patch });

  return (
    <div className={`item ${isActive ? 'is-active' : ''}`}>
      <div
        className="item__row"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_VIDEO, sample.id);
          e.dataTransfer.effectAllowed = 'copy';
        }}
      >
        <div className="item__media">
          <VideoThumb sample={sample} />
          <span className="item__id">{sample.id.startsWith('video-0') ? sample.id.slice(6) : 'IMP'}</span>
        </div>
        <div className="item__meta">
          <span className="item__name">{sample.name}</span>
          <span className="item__sub">
            {formatSec(sample.trimEnd - sample.trimStart)} · {sample.width}×{sample.height}
            {sample.playbackSpeed !== 1 && ` · ×${sample.playbackSpeed.toFixed(2)}`}
            {' · '}
            <b>{used.length ? `${used.length} PAD${used.length > 1 ? 'S' : ''}` : 'UNUSED'}</b>
          </span>
        </div>
        <div className="item__actions">
          <button type="button" className="btn btn--icon" onClick={() => playbackEngine.previewVideo(sample)} title="Preview">
            ▶
          </button>
          <button
            type="button"
            className={`btn btn--assign ${isOnSelected ? 'is-current' : ''}`}
            onClick={() => dispatch({ type: 'assign-video', padId: selected.id, videoId: isOnSelected ? null : sample.id })}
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
            tone="video"
            duration={sample.duration}
            start={sample.trimStart}
            end={sample.trimEnd}
            onChange={(trimStart, trimEnd) => update({ trimStart, trimEnd })}
          >
            <VideoThumb sample={sample} />
          </TrimControl>
          <Slider
            label="SPEED"
            min={0.25}
            max={4}
            step={0.05}
            value={sample.playbackSpeed}
            resetTo={1}
            accent="var(--video)"
            format={(v) => `×${v.toFixed(2)}`}
            onChange={(v) => update({ playbackSpeed: v })}
          />
          <div className="item__edit-row">
            <Toggle label="LOOP" tone="video" on={sample.loop} onChange={(loop) => update({ loop })} />
            <span className="label">default for new pads</span>
            <button
              type="button"
              className="btn btn--danger"
              style={{ marginLeft: 'auto' }}
              onClick={() => (confirmDelete ? deleteVideo(dispatch, sample.id) : setConfirmDelete(true))}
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
