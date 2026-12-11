import { useRef, useState, type ReactNode } from 'react';
import './Library.css';

interface Props {
  tone: 'video' | 'audio';
  title: string;
  count: number;
  accept: string;
  importLabel: string;
  onImport: (files: File[]) => Promise<void>;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  open?: boolean;
}

/** Frame shared by the two libraries: title bar, import button, error line, scroll list. */
export function LibraryShell({ tone, title, count, accept, importLabel, onImport, onClose, children, className, open }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      await onImport([...files]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <section className={`lib lib--${tone} ${className ?? ''}`} data-open={open ? 'true' : 'false'} aria-label={title}>
      <header className="lib__head">
        <span className="lib__mark" />
        <h2 className="lib__title mono">{title}</h2>
        <span className="lib__count mono">{String(count).padStart(2, '0')}</span>
        <button type="button" className={`btn btn--${tone} lib__import`} onClick={() => input.current?.click()} disabled={busy}>
          {busy ? 'READING…' : importLabel}
        </button>
        {onClose && (
          <button type="button" className="btn btn--icon lib__close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept={accept}
          multiple
          className="visually-hidden"
          tabIndex={-1}
          onChange={(e) => void pick(e.target.files)}
        />
      </header>
      {error && (
        <p className="lib__error mono" role="alert">
          ✕ {error}
        </p>
      )}
      <div className="lib__list">{children}</div>
    </section>
  );
}
