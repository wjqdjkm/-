import { useEffect } from 'react';
import { PLUM_CREST_SRC } from './PlumCrestOverlay.tsx';

interface ConfirmModalProps {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  title,
  description,
  confirmLabel,
  cancelLabel = '취소',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-[340px] rounded-2xl bg-[var(--card)] border-2 border-[var(--line)] p-6 text-center space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={PLUM_CREST_SRC}
          alt=""
          aria-hidden="true"
          className="w-9 h-9 object-contain mx-auto"
        />

        <div className="space-y-1.5">
          <h2 id="confirm-modal-title" className="text-base font-bold text-[var(--text)]">
            {title}
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">{description}</p>
        </div>

        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 h-10 rounded-xl bg-[var(--surface-alt)] border border-[var(--line)] text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 h-10 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-dark)] text-white text-xs font-bold cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
