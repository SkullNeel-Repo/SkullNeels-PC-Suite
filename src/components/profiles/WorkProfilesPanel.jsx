import React, { useState, useEffect, useCallback } from 'react';
import { Briefcase, Play, RotateCcw, CheckCircle2 } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';

export default function WorkProfilesPanel({ onLog }) {
  const [profiles, setProfiles] = useState([]);
  const [activeProfile, setActiveProfile] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    const res = await window.electronAPI?.loadWorkProfiles?.();
    if (res?.ok) {
      setProfiles(Array.isArray(res.profiles) ? res.profiles : []);
      setActiveProfile(res.activeProfile || null);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleApply = async (profileId) => {
    setBusyId(profileId);
    setFeedback('');
    try {
      const res = await window.electronAPI?.applyWorkProfile?.(profileId);
      if (res?.ok) {
        setActiveProfile(res.activeProfile);
        setFeedback((res.advisories || []).join(' ') || 'Work profile activated and logged in Config Ledger.');
        onLog?.({ title: 'Work Profile Activated', type: 'success', message: res.activeProfile?.profile?.name || profileId });
      } else {
        setFeedback(res?.error || 'Could not apply work profile.');
      }
    } finally {
      setBusyId('');
    }
  };

  const handleRevert = async () => {
    setBusyId('__revert__');
    setFeedback('');
    try {
      const res = await window.electronAPI?.revertWorkProfile?.();
      if (res?.ok) {
        setActiveProfile(null);
        setFeedback('Previous power plan restored cleanly.');
        onLog?.({ title: 'Work Profile Reverted', type: 'info', message: 'Baseline power plan restored.' });
      } else {
        setFeedback(res?.revertError || 'Failed to revert active work profile.');
      }
    } finally {
      setBusyId('');
    }
  };

  return (
    <section
      data-search-target="gaming-work-profiles"
      aria-label="Daily Work and Battery Profiles"
      className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Briefcase className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Daily Work &amp; Battery Profiles
            </h3>
            <SafetyTierBadge entryId="work_profiles" compact />
          </div>
          <p className="text-xs text-slate-400">
            Reversible focus, call, and battery profiles backed by the Suite Config Ledger. Protected OS and anti-cheat processes are strictly ignored.
          </p>
        </div>

        {activeProfile && (
          <button
            type="button"
            onClick={handleRevert}
            disabled={busyId === '__revert__'}
            className="chrono-btn-subtle flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-bold cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Revert Active</span>
          </button>
        )}
      </div>

      {feedback && (
        <div className="chrono-well rounded-xl px-3 py-2 text-xs text-cyan-300 border border-cyan-500/30">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {profiles.map((p) => {
          const isActive = activeProfile?.profile?.id === p.id;
          return (
            <div key={p.id} className={`chrono-well rounded-xl p-3.5 flex flex-col justify-between gap-3 border ${isActive ? 'border-emerald-500/45' : 'border-white/[0.08]'}`}>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">{p.name}</span>
                  {isActive && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 font-bold">
                      <CheckCircle2 className="w-3 h-3" /> Active
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  Trigger: {p.triggerType.toUpperCase()} · Power: {p.powerPlan}
                </div>
                {Array.isArray(p.triggerApps) && p.triggerApps.length > 0 && (
                  <div className="text-[10.5px] text-slate-400 truncate">
                    Apps: {p.triggerApps.join(', ')}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleApply(p.id)}
                disabled={Boolean(busyId) || isActive}
                className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold cursor-pointer disabled:opacity-50 ${
                  isActive ? 'chrono-btn-subtle' : 'chrono-btn'
                }`}
              >
                <Play className="w-3 h-3" />
                <span>{isActive ? 'Currently Active' : 'Activate'}</span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
