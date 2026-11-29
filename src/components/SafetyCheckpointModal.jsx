import React from 'react';
import { ShieldAlert, ShieldCheck, ShieldPlus, X, ArrowRight, SkipForward } from 'lucide-react';

export default function SafetyCheckpointModal({ 
  isOpen, 
  actionName = 'System Operation', 
  actionDescription = 'This operation alters Windows system-level components.', 
  onConfirmWithCheckpoint, 
  onProceedWithout, 
  onCancel,
  isCreating = false 
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="chrono-popover rounded-2xl max-w-md w-full p-6 space-y-5 animate-in fade-in zoom-in duration-150 font-sans border-t-2 border-t-[#ff5500]/70">
        
        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/[0.08] pb-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#ff5500]/15 border border-[#ff5500]/40 flex items-center justify-center text-[#ff5500] shadow-[0_0_12px_rgba(255,85,0,0.25)]">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
                  Safety Checkpoint Recommended
                </h3>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Windows System Protection Safeguard
              </p>
            </div>
          </div>
          <button 
            onClick={onCancel}
            disabled={isCreating}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Box */}
        <div className="chrono-well p-3.5 rounded-xl space-y-2 text-xs font-sans">
          <div className="flex items-center space-x-2">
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
          <div className="text-[11px] text-slate-400 bg-black/50 p-2 rounded-lg border border-white/5">
            Would you like to capture a Windows System Restore point right before this action? You will be able to roll back Windows anytime if needed.
          </div>
        </div>

        {/* Action Choices */}
        <div className="space-y-2.5 pt-2 font-mono">
          {/* Choice 1: Recommended */}
          <button
            type="button"
            onClick={onConfirmWithCheckpoint}
            disabled={isCreating}
            className="w-full py-2.5 px-4 rounded-xl chrono-btn text-xs font-bold uppercase tracking-wider transition flex items-center justify-center space-x-2 cursor-pointer shadow-lg"
          >
            <ShieldPlus className="w-4 h-4" />
            <span>
              {isCreating ? 'CREATING RESTORE POINT...' : 'CREATE CHECKPOINT & PROCEED'}
            </span>
          </button>

          {/* Choice 2: Skip restore point */}
          <button
            type="button"
            onClick={onProceedWithout}
            disabled={isCreating}
            className="w-full py-2 px-3 rounded-xl chrono-btn-subtle text-slate-300 hover:text-white text-xs font-bold transition flex items-center justify-center space-x-1.5 cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5 text-slate-400" />
            <span>PROCEED WITHOUT CHECKPOINT</span>
          </button>

          {/* Choice 3: Cancel */}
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
    </div>
  );
}
