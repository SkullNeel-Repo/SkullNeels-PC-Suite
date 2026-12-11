import React from 'react';
import Icon3D from '../components/Icon3D';
import CheckpointsTab from './CheckpointsTab';

export default function SecurityHub({
  onLog,
  isAdmin,
  onRestartAdmin,
  autoPromptRevertAllSeq = 0,
  focusTargetId = null,
  focusSeq = 0
}) {
  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 font-sans">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center space-x-3">
          <Icon3D name="checkpoints" size={34} active />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                System Recovery, Rollback &amp; Backups
              </h2>
              <span className="chrono-badge bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                SAFETY &amp; ROLLBACK
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Windows restore points, one-click suite rollback ledger, Crash Doctor reports, and JSON suite profile backups.
            </p>
          </div>
        </div>
      </div>

      <CheckpointsTab
        embedded
        onLog={onLog}
        isAdmin={isAdmin}
        onRestartAdmin={onRestartAdmin}
        autoPromptRevertAllSeq={autoPromptRevertAllSeq}
        focusTargetId={focusTargetId}
        focusSeq={focusSeq}
      />
    </div>
  );
}
