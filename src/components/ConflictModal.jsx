import React, { useState, useEffect } from 'react';
import { AlertTriangle, X, PowerOff, Check, EyeOff, ShieldAlert, Cpu } from 'lucide-react';

export default function ConflictModal({ isOpen, conflictingApps = [], onProceed, onCancel }) {
  // Map of processName -> 'close' | 'ignore'
  const [appActions, setAppActions] = useState({});

  useEffect(() => {
    if (conflictingApps && conflictingApps.length > 0) {
      const initial = {};
      conflictingApps.forEach(app => {
        // Default each app to 'close' so user can individually choose 'ignore' if desired
        initial[app.processName] = 'close';
      });
      setAppActions(initial);
    }
  }, [conflictingApps]);

  if (!isOpen || !conflictingApps || conflictingApps.length === 0) return null;

  const handleToggle = (processName, action) => {
    setAppActions(prev => ({
      ...prev,
      [processName]: action
    }));
  };

  const handleSetAll = (action) => {
    const updated = {};
    conflictingApps.forEach(app => {
      updated[app.processName] = action;
    });
    setAppActions(updated);
  };

  const closeAppsList = conflictingApps.filter(app => appActions[app.processName] === 'close');
  const ignoreAppsList = conflictingApps.filter(app => appActions[app.processName] === 'ignore');

  const handleApply = () => {
    const toClose = closeAppsList.map(a => a.processName);
    onProceed(toClose);
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="chrono-popover rounded-2xl max-w-lg w-full p-6 space-y-5 animate-in fade-in zoom-in duration-150 font-sans border-t-2 border-t-[#ff5500]/70">
        
        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/[0.08] pb-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#ff5500]/15 border border-[#ff5500]/40 flex items-center justify-center text-[#ff5500] shadow-[0_0_12px_rgba(255,85,0,0.25)]">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
                  Conflicting Applications Detected
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Individual per-app lock resolution: Choose Close or Ignore individually.
              </p>
            </div>
          </div>
          <button 
            onClick={onCancel}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Guidance Well */}
        <div className="chrono-well p-3 rounded-xl text-xs text-slate-300 leading-relaxed font-sans">
          The software processes below currently hold exclusive file locks in <code className="text-[#ff5500] bg-black/60 px-1 py-0.5 rounded font-mono font-bold">%TEMP%</code>, web caches, or system logs. To achieve a <strong>100% deep clean</strong>, set them to <strong>Close</strong>, or choose <strong>Ignore</strong> to leave that specific application running safely.
        </div>

        {/* Batch Shortcuts Bar */}
        <div className="flex items-center justify-between text-xs px-1">
          <span className="text-slate-400 font-mono font-bold uppercase tracking-wider text-[10px]">
            PROCESS CHANNELS ({conflictingApps.length})
          </span>
          <div className="flex items-center space-x-1.5 text-[11px] font-mono">
            <button 
              type="button"
              onClick={() => handleSetAll('close')}
              className="px-2 py-0.5 rounded-lg chrono-btn-subtle text-[#ff5500] hover:text-white font-bold cursor-pointer"
            >
              Close All
            </button>
            <button 
              type="button"
              onClick={() => handleSetAll('ignore')}
              className="px-2 py-0.5 rounded-lg chrono-btn-subtle text-cyan-400 hover:text-white font-bold cursor-pointer"
            >
              Ignore All
            </button>
          </div>
        </div>

        {/* Per-Application List with Individual Close / Ignore Controls */}
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {conflictingApps.map(app => {
            const currentAction = appActions[app.processName] || 'close';
            const isClose = currentAction === 'close';

            return (
              <div 
                key={app.processName}
                className={`p-3 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                  isClose 
                    ? 'bg-[#181113] border-rose-500/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]' 
                    : 'chrono-well border-white/[0.08]'
                }`}
              >
                {/* App Name and Process Count */}
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <span className={`w-2 h-2 rounded-full ${isClose ? 'bg-[#ff5500] shadow-[0_0_6px_#ff5500]' : 'bg-slate-500'}`}></span>
                    <span className="font-bold text-xs text-white">{app.name}</span>
                    <span className="text-[10px] font-mono text-slate-400 bg-black/60 px-1.5 py-0.5 rounded border border-white/5">
                      {app.processName}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 pl-4 font-mono">
                    {app.count} active {app.count === 1 ? 'process' : 'processes'} locking files
                  </div>
                </div>

                {/* Individual Action Segmented Mechanical Rocker Switch */}
                <div className="flex items-center bg-[#06080c] p-1 rounded-xl border border-black/80 shadow-[inset_0_2px_4px_rgba(0,0,0,0.9)] shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleToggle(app.processName, 'close')}
                    className={`px-3 py-1 rounded-lg text-xs font-mono font-bold flex items-center space-x-1.5 transition cursor-pointer ${
                      isClose
                        ? 'chrono-btn text-black'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <PowerOff className="w-3 h-3" />
                    <span>CLOSE</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggle(app.processName, 'ignore')}
                    className={`px-3 py-1 rounded-lg text-xs font-mono font-bold flex items-center space-x-1.5 transition cursor-pointer ${
                      !isClose
                        ? 'bg-[#15202d] border border-cyan-500/50 text-cyan-300 shadow-[0_0_8px_rgba(6,182,212,0.3)]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <EyeOff className="w-3 h-3" />
                    <span>IGNORE</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Summary & Execution */}
        <div className="pt-3 border-t border-white/[0.08] space-y-3">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400 px-1">
            <span>
              CLOSING: <strong className="text-[#ff5500] font-bold">{closeAppsList.length}</strong>
            </span>
            <span className="text-slate-600">•</span>
            <span>
              IGNORING: <strong className="text-cyan-400 font-bold">{ignoreAppsList.length}</strong>
            </span>
          </div>

          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={onCancel}
              className="w-1/3 py-2.5 rounded-xl chrono-btn-subtle text-slate-300 text-xs font-bold font-mono transition cursor-pointer"
            >
              CANCEL
            </button>

            <button
              type="button"
              onClick={handleApply}
              className="w-2/3 py-2.5 rounded-xl chrono-btn text-xs font-mono font-extrabold transition flex items-center justify-center space-x-2 cursor-pointer"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>
                {closeAppsList.length > 0 
                  ? `APPLY & CLEAN (CLOSE ${closeAppsList.length})` 
                  : 'PROCEED (KEEP ALL RUNNING)'}
              </span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
