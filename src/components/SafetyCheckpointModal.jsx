import React, { useEffect, useRef } from 'react';
import { ShieldAlert, ShieldPlus, X, SkipForward } from 'lucide-react';

export default function SafetyCheckpointModal({
  isOpen,
  actionName = 'System Operation',
  actionDescription = 'This operation alters Windows system-level components.',
  onConfirmWithCheckpoint,
  onProceedWithout,
  onCancel,
  isCreating = false
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
      }
    } else if (dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const handleClose = () => {
      dialog.returnValue = '';
      if (isOpen) onCancel?.();
    };
    const handleCancel = (e) => {
      if (isCreating) e.preventDefault();
    };
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [isOpen, isCreating, onCancel]);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      closedby={isCreating ? 'none' : 'any'}
      aria-label="Safety Checkpoint Recommended"
      className="sn-modal-dialog chrono-popover rounded-2xl max-w-md w-[min(28rem,calc(100vw-2rem))] max-h-[88vh] p-0 text-slate-100 overflow-hidden font-sans border-t-2 border-t-[#ff5500]/70 shadow-[0_24px_70px_rgba(0,0,0,0.92)] m-auto"
    >
      <div className="flex flex-col max-h-[88vh]">
        {/* Header (Pinned) */}
        <div className="px-5 py-4 flex items-start justify-between border-b border-white/[0.08] shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#ff5500]/15 border border-[#ff5500]/40 flex items-center justify-center text-[#ff5500] shadow-[0_0_12px_rgba(255,85,0,0.25)] shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
                Safety Checkpoint Recommended
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Windows System Protection Safeguard
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isCreating}
            aria-label="Close safety checkpoint dialog"
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          <div className="chrono-well p-3.5 rounded-xl space-y-2 text-xs font-sans">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-[10px] font-mono font-bold text-[#ff5500] uppercase tracking-wider">
                TARGET ACTION:
              </span>
              <span className="font-bold text-white text-xs">
                {actionName}
              </span>
            </div>
            <p className="text-slate-300 leading-relaxed text-[11px]">
              {actionDescription}
            </p>
            <div className="text-[11px] text-slate-400 bg-black/50 p-2.5 rounded-lg border border-white/5">
              Would you like to capture a Windows System Restore point right before this action? You will be able to roll back Windows anytime if needed.
            </div>
          </div>
        </div>

        {/* Pinned Confirmation Footer — Always Visible Without Scrolling */}
        <div className="px-5 py-4 border-t border-white/[0.08] bg-black/30 space-y-2 font-mono shrink-0">
          <button
            type="button"
            onClick={onConfirmWithCheckpoint}
            disabled={isCreating}
            className="w-full py-2.5 px-4 rounded-xl chrono-btn text-xs font-bold uppercase tracking-wider transition flex items-center justify-center space-x-2 cursor-pointer shadow-lg"
          >
            <ShieldPlus className="w-4 h-4 shrink-0" />
            <span>
              {isCreating ? 'CREATING RESTORE POINT...' : 'CREATE CHECKPOINT & PROCEED'}
            </span>
          </button>

          <button
            type="button"
            onClick={onProceedWithout}
            disabled={isCreating}
            className="w-full py-2 px-3 rounded-xl chrono-btn-subtle text-slate-300 hover:text-white text-xs font-bold transition flex items-center justify-center space-x-1.5 cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>PROCEED WITHOUT CHECKPOINT</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            disabled={isCreating}
            className="w-full py-1.5 text-slate-400 hover:text-white text-[11px] font-bold tracking-wider uppercase transition text-center cursor-pointer"
          >
            Cancel Operation
          </button>
        </div>
      </div>
    </dialog>
  );
}
