import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  Loader2,
  RefreshCw,
  Play,
  AlertTriangle,
  ArrowUpRight
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';
import { useActionModal } from '../../context/ActionModalContext';

function getGradeTone(grade) {
  if (grade === 'A+' || grade === 'A') return 'keep';
  if (grade === 'B') return 'info';
  if (grade === 'C') return 'warning';
  return 'danger';
}

export default function HealthWizardCard({ onLog, onSelectTab, onRefreshOverview }) {
  const { showToast } = useActionModal();
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState([]);
  const [running, setRunning] = useState(false);
  const [actionStatus, setActionStatus] = useState({});

  const loadPlan = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.getHealthWizardPlan?.();
      if (res && typeof res.score === 'number') {
        setPlan(res);
        const defaults = (res.actions || [])
          .filter((a) => a.defaultSelected && a.tier === 'safe_recommended')
          .map((a) => a.id);
        setSelectedIds(defaults);
      }
    } catch (e) {
      console.warn('Health wizard load error:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlan();
  }, [loadPlan]);

  const toggleAction = (id) => {
    if (running) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const executeSingleAction = async (action) => {
    const kind = action.actionKind;
    if (kind === 'quick_clean') {
      const res = await window.electronAPI?.quickCleanCache?.();
      return {
        ok: Boolean(res?.success),
        note: res?.success ? `Freed ${res.freedFormatted || '0 B'}` : (res?.error || 'Skipped')
      };
    }
    if (kind === 'flush_dns') {
      const res = await window.electronAPI?.flushDns?.();
      return {
        ok: Boolean(res?.success),
        note: res?.success ? 'DNS cache flushed' : (res?.error || 'Failed')
      };
    }
    if (kind === 'trim_ram') {
      const res = await window.electronAPI?.flushRamWorkingSet?.();
      return {
        ok: Boolean(res?.success),
        note: res?.success ? `Reclaimed ${res.freedFormatted || 'idle RAM'}` : (res?.error || 'No extra RAM freed')
      };
    }
    if (kind === 'create_restore_point') {
      const res = await window.electronAPI?.createRestorePoint?.('PC Suite: Guided Health Maintenance');
      if (res?.throttledByFrequencyCap) {
        return { ok: true, note: '24h Windows cap active (recent checkpoint exists)' };
      }
      return {
        ok: Boolean(res?.success),
        note: res?.success ? 'Checkpoint ready' : (res?.error || 'Admin required')
      };
    }
    return { ok: true, note: 'Reviewed' };
  };

  const handleRunWizard = async () => {
    if (running || !plan?.actions?.length) return;
    const chosen = plan.actions.filter((a) => selectedIds.includes(a.id));
    if (chosen.length === 0) {
      showToast?.({
        title: 'No Actions Selected',
        message: 'Select at least one safe maintenance step before running the wizard.',
        type: 'warning'
      });
      return;
    }

    setRunning(true);
    let completed = 0;
    onLog?.({
      title: 'Guided Health Maintenance Started',
      type: 'info',
      message: `Executing ${chosen.length} selected safe maintenance step(s)...`
    });

    for (const action of chosen) {
      setActionStatus((prev) => ({ ...prev, [action.id]: { state: 'running', note: 'Running...' } }));
      try {
        const outcome = await executeSingleAction(action);
        if (outcome.ok) completed += 1;
        setActionStatus((prev) => ({
          ...prev,
          [action.id]: { state: outcome.ok ? 'done' : 'warn', note: outcome.note }
        }));
      } catch (err) {
        setActionStatus((prev) => ({
          ...prev,
          [action.id]: { state: 'warn', note: err?.message || 'Error' }
        }));
      }
    }

    setRunning(false);
    showToast?.({
      title: 'Guided Maintenance Finished',
      message: `Completed ${completed} of ${chosen.length} maintenance step(s).`,
      type: completed === chosen.length ? 'success' : 'warning',
      statusLabel: completed === chosen.length ? 'HEALTH UPDATED' : 'PARTIAL'
    });
    onLog?.({
      title: 'Guided Maintenance Complete',
      type: completed === chosen.length ? 'success' : 'warning',
      message: `${completed}/${chosen.length} selected safe maintenance steps completed.`
    });
    onRefreshOverview?.();
    await loadPlan();
  };

  const score = plan?.score ?? 0;
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;

  return (
    <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
            <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
              <circle
                cx="40"
                cy="40"
                r={radius}
                fill="none"
                stroke="var(--border-subtle, rgba(148,163,184,0.2))"
                strokeWidth="7"
              />
              <circle
                cx="40"
                cy="40"
                r={radius}
                fill="none"
                stroke={score >= 80 ? '#22f3c4' : score >= 60 ? '#f59e0b' : '#f43f5e'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-700"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-mono font-black text-white leading-none">
                {loading ? '--' : score}
              </span>
              <span className="text-[9px] font-mono font-bold text-slate-400 mt-0.5">
                {plan?.grade || '--'}
              </span>
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Icon3D name="health_score" size={24} active className="shrink-0" />
              <h3 className="text-sm font-black uppercase tracking-wider text-white">
                PC Health Score &amp; Guided Maintenance
              </h3>
              {plan?.statusLabel && (
                <span
                  className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2 py-0.5"
                  data-chip-tone={getGradeTone(plan.grade)}
                >
                  {plan.statusLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              1-click safe maintenance checklist — only <strong className="text-emerald-400">Safe &amp; Recommended</strong> steps are pre-selected by default.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadPlan}
            disabled={loading || running}
            className="chrono-well hover:border-slate-500/60 px-3 py-2 rounded-xl text-[11px] font-mono font-bold text-slate-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>RE-SCORE</span>
          </button>
          <button
            type="button"
            onClick={handleRunWizard}
            disabled={running || loading || selectedIds.length === 0}
            className="chrono-btn px-4 py-2 rounded-xl text-[11px] font-mono font-extrabold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>
              {running ? 'RUNNING...' : `RUN ${selectedIds.length} SAFE STEP${selectedIds.length === 1 ? '' : 'S'}`}
            </span>
          </button>
        </div>
      </div>

      {/* Deductions Row */}
      {Array.isArray(plan?.deductions) && plan.deductions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {plan.deductions.map((ded, idx) => (
            <div
              key={`${ded.area}-${idx}`}
              className="chrono-well rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-[11px] font-mono"
            >
              <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
              <span className="font-bold text-amber-300">{ded.points}</span>
              <span className="text-slate-300">{ded.area}:</span>
              <span className="text-slate-400">{ded.detail}</span>
            </div>
          ))}
        </div>
      )}

      {/* Action Plan Checklist */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {(plan?.actions || []).map((action) => {
          const isExecutable = ['quick_clean', 'flush_dns', 'trim_ram', 'create_restore_point'].includes(action.actionKind);
          const isChecked = selectedIds.includes(action.id);
          const status = actionStatus[action.id];

          return (
            <div
              key={action.id}
              onClick={() => isExecutable && toggleAction(action.id)}
              style={
                isChecked
                  ? {
                      borderColor: 'rgba(var(--th-accent-rgb), 0.56)',
                      boxShadow: '0 0 0 1px rgba(var(--th-accent-rgb), 0.18)'
                    }
                  : undefined
              }
              className={`chrono-well rounded-xl p-3 border transition flex flex-col justify-between gap-2 ${
                isExecutable ? 'cursor-pointer' : ''
              } ${
                isChecked
                  ? ''
                  : 'border-transparent hover:border-slate-600/50'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {isExecutable ? (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleAction(action.id)}
                        onClick={(e) => e.stopPropagation()}
                        disabled={running}
                        aria-label={action.title}
                        style={{ accentColor: 'var(--th-accent)' }}
                        className="w-3.5 h-3.5 rounded cursor-pointer shrink-0"
                      />
                    ) : (
                      <Icon3D name="security" size={14} active className="shrink-0" />
                    )}
                    <span className="text-xs font-bold text-white leading-tight truncate" title={action.title}>
                      {action.title}
                    </span>
                  </div>
                  {status?.state === 'running' && <Loader2 className="w-3.5 h-3.5 text-[#ff661a] animate-spin shrink-0" />}
                  {status?.state === 'done' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  {status?.state === 'warn' && <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">{action.description}</p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <SafetyTierBadge tier={action.tier || 'safe_recommended'} compact />
                {status?.note ? (
                  <span className="text-[10px] font-mono text-emerald-300 truncate">{status.note}</span>
                ) : !isExecutable && action.targetTab && onSelectTab ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTab(action.targetTab, action.targetSubTab || null);
                    }}
                    className="text-[10px] font-mono font-bold text-[#ff7029] hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <span>OPEN</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                ) : (
                  <span className="text-[9px] font-mono text-slate-400 uppercase whitespace-nowrap shrink-0">
                    Impact: {action.impact || 'Low'}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
