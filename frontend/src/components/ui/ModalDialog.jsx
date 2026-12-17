import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';

export function ModalDialog({ open, onClose, title, children, maxWidthClass = 'max-w-2xl' }) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`w-full ${maxWidthClass} rounded-3xl border border-google-border bg-google-surface p-0 text-google-text shadow-elevated backdrop:bg-black/50`}
    >
      <div className="flex items-center justify-between border-b border-google-border px-6 py-4">
        <h2 id={titleId} className="text-lg font-medium text-google-text">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-google-textMuted hover:bg-google-surfaceAlt"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="max-h-[80dvh] overflow-y-auto px-6 py-5">{children}</div>
    </dialog>
  );
}
