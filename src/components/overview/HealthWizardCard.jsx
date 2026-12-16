import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  Loader2,
  RefreshCw,
  Play,
  AlertTriangle,
  ArrowUpRight,
  Sparkles,
  TrendingUp
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';
import { useActionModal } from '../../context/ActionModalContext';

const EXECUTABLE_KINDS = new Set([
  'quick_clean',
  'flush_dns',
  'trim_ram',
  'flush_ram',
  'create_restore_point',
  'delay_startups',
  'enable_doh'
]);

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
  const [lastGainBanner, setLastGainBanner] = useState(null);

  const loadPlan = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.getHealthWizardPlan?.();
      if (res && typeof res.score === 'number') {
        setPlan(res);
        const defaults = (res.actions || [])
          .filter((a) => a.defaultSelected && a.tier === 'safe_recommended' && EXECUTABLE_KINDS.has(a.actionKind))
          .map((a) => a.id);
        setSelectedIds(defaults);
        return res;
      }
    } catch (e) {
      console.warn('Health wizard load error:', e);
    } finally {
      setLoading(false);
    }
    return null;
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
        requiresAdmin: Boolean(res?.requiresAdmin),
        note: res?.success ? `Freed ${res.freedFormatted || 'temp caches'}` : (res?.error || 'Skipped')
      };
    }
    if (kind === 'flush_dns') {
      const res = await window.electronAPI?.flushDns?.();
      return {
        ok: Boolean(res?.success),
        requiresAdmin: Boolean(res?.requiresAdmin),
        note: res?.success ? 'DNS cache flushed' : (res?.error || 'Failed')
      };
    }
    if (kind === 'trim_ram' || kind === 'flush_ram') {
      const res = await window.electronAPI?.flushRamWorkingSet?.();
      return {
        ok: Boolean(res?.success),
        requiresAdmin: Boolean(res?.requiresAdmin),
        note: res?.success ? `Reclaimed ${res.freedFormatted || 'idle RAM'}` : (res?.error || 'No extra RAM freed')
      };
    }
    if (kind === 'create_restore_point') {
      const res = await window.electronAPI?.createRestorePoint?.('PC Suite: Guided Health Maintenance');
      if (res?.throttledByFrequencyCap) {
        return { ok: true, note: 'Recent Windows checkpoint verified (24h cap active)' };
      }
      return {
        ok: Boolean(res?.success),
        requiresAdmin: !res?.success,
        note: res?.success ? 'Restore checkpoint ready' : (res?.error || 'Admin required')
      };
    }
    if (kind === 'delay_startups' || kind === 'enable_doh') {
      const res = await window.electronAPI?.applyHealthFix?.(kind);
      return {
        ok: Boolean(res?.success),
        requiresAdmin: Boolean(res?.requiresAdmin),
        note: res?.success
          ? (res.note || (kind === 'enable_doh' ? 'Encrypted DoH active' : 'Startup queue delayed +45s'))
          : (res?.error || 'Failed to apply fix')
      };
    }
    return { ok: true, note: 'Reviewed' };
  };

  const runActionsBatch = async (chosen) => {
    if (running || !chosen?.length) return;
    const scoreBefore = Number(plan?.score) || 0;
    const issuesBefore = Array.isArray(plan?.deductions) ? plan.deductions.length : 0;

    setRunning(true);
    let completed = 0;
    let needsAdmin = false;
    const completedNotes = [];
    onLog?.({
      title: '1-Click Health Fix Started',
      type: 'info',
      message: `Executing ${chosen.length} guided maintenance fix(es)...`
    });

    for (const action of chosen) {
      setActionStatus((prev) => ({ ...prev, [action.id]: { state: 'running', note: 'Applying...' } }));
      try {
        const outcome = await executeSingleAction(action);
        if (outcome.ok) {
          completed += 1;
          completedNotes.push(`${action.title}: ${outcome.note}`);
        } else if (outcome.requiresAdmin) {
          needsAdmin = true;
        }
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
    onRefreshOverview?.();
    const updatedPlan = await loadPlan();
    const scoreAfter = updatedPlan ? Number(updatedPlan.score) : scoreBefore;
    const scoreDelta = Math.max(0, scoreAfter - scoreBefore);
    const issuesAfter = updatedPlan && Array.isArray(updatedPlan.deductions) ? updatedPlan.deductions.length : issuesBefore;
    const clearedCount = Math.max(0, issuesBefore - issuesAfter);

    const remainingIds = new Set((updatedPlan?.actions || []).map((a) => a.id));
    setActionStatus((prev) => {
      const next = {};
      for (const [k, v] of Object.entries(prev)) {
        if (remainingIds.has(k)) next[k] = v;
      }
      return next;
    });

    if (completed > 0) {
      setLastGainBanner({
        scoreBefore,
        scoreAfter,
        scoreDelta,
        completed,
        clearedCount,
        summary: completedNotes.slice(0, 3).join(' · ')
      });
    }

    const toastMessage = scoreDelta > 0
      ? `Health Score increased ${scoreBefore} → ${scoreAfter} (+${scoreDelta} pts). Resolved ${completed}/${chosen.length} fix(es)${clearedCount > 0 ? ` and cleared ${clearedCount} issue(s)` : ''}.`
      : completed > 0
        ? `Completed ${completed} of ${chosen.length} fix(es). Score: ${scoreAfter}/100.`
        : (needsAdmin ? 'Administrator rights required to apply remaining system fixes.' : 'No fixes could be applied automatically.');

    showToast?.({
      title: scoreDelta > 0 ? `Health Score Boosted (+${scoreDelta} pts)` : (completed === chosen.length ? 'Guided Maintenance Finished' : 'Fix Notice'),
      message: toastMessage,
      type: completed === chosen.length ? 'success' : 'warning',
      requiresAdmin: needsAdmin && completed < chosen.length,
      statusLabel: scoreDelta > 0 ? `${scoreBefore} → ${scoreAfter}` : (completed === chosen.length ? 'HEALTH UPDATED' : 'PARTIAL')
    });
    onLog?.({
      title: '1-Click Health Fix Complete',
      type: completed === chosen.length ? 'success' : 'warning',
      message: toastMessage
    });
  };

  const handleRunWizard = async () => {
    if (running || !plan?.actions?.length) return;
    const allExecutable = plan.actions.filter((a) => EXECUTABLE_KINDS.has(a.actionKind));
    const chosen = selectedIds.length > 0
      ? allExecutable.filter((a) => selectedIds.includes(a.id))
      : allExecutable;
    if (chosen.length === 0) {
      showToast?.({
        title: 'No 1-Click Fixes Pending',
        message: 'All automated fixes are already complete.',
        type: 'info'
      });
      return;
    }
    await runActionsBatch(chosen);
  };

  const score = plan?.score ?? 0;
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;
  const pendingActions = Array.isArray(plan?.actions) ? plan.actions : [];
  const resolvedActions = Array.isArray(plan?.resolvedActions) ? plan.resolvedActions : [];
  const pendingExecutableCount = pendingActions.filter((a) => EXECUTABLE_KINDS.has(a.actionKind)).length;

  return (
    <div data-health-wizard-card="true" className="chrono-plate rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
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
                stroke={score >= 85 ? '#22f3c4' : score >= 65 ? '#f59e0b' : '#f43f5e'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-700"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span data-health-score-value={score} className="text-lg font-mono font-black text-white leading-none">
                {loading ? '--' : score}
              </span>
              <span className="text-[10px] font-mono font-bold text-slate-300 mt-0.5">
                {plan?.grade || '--'}
              </span>
            </div>
          </div>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Icon3D name="health_score" size={24} active className="shrink-0" />
              <h3 className="text-base font-black uppercase tracking-wider text-white leading-snug">
                PC Health Score &amp; Guided Maintenance
              </h3>
              {plan?.statusLabel && (
                <span
                  className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2.5 py-0.5"
                  data-chip-tone={getGradeTone(plan.grade)}
                >
                  {plan.statusLabel}
                </span>
              )}
              {lastGainBanner && lastGainBanner.scoreDelta > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/55 bg-emerald-950/70 text-emerald-300 font-mono font-bold text-[10px] px-2.5 py-0.5">
                  <TrendingUp className="w-3 h-3" />
                  <span>+{lastGainBanner.scoreDelta} PTS ({lastGainBanner.scoreBefore} → {lastGainBanner.scoreAfter})</span>
                </span>
              )}
            </div>
            <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed">
              1-click safe maintenance &amp; fix engine — click <strong className="text-emerald-400">1-Click Fix All</strong> or fix any card individually. Protected OS/launcher startups are automatically excluded.
            </p>
            {Number(plan?.protectedStartupsCount) > 0 && (
              <div className="text-[11px] font-mono text-cyan-300/95">
                ✓ {plan.protectedStartupsCount} protected OS / security / launcher startup app(s) safely excluded from penalties
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadPlan}
            disabled={loading || running}
            className="chrono-well hover:border-slate-500/60 px-3.5 py-2 rounded-xl text-[11px] font-mono font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>RE-SCORE</span>
          </button>
          <button
            type="button"
            onClick={handleRunWizard}
            disabled={running || loading || pendingExecutableCount === 0}
            className="chrono-btn px-4 py-2 rounded-xl text-[11px] font-mono font-extrabold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : pendingExecutableCount === 0 ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>
              {running
                ? 'FIXING...'
                : pendingExecutableCount === 0
                  ? 'ALL ISSUES RESOLVED'
                  : selectedIds.length > 0
                    ? `1-CLICK FIX (${selectedIds.length})`
                    : `1-CLICK FIX ALL (${pendingExecutableCount})`}
            </span>
          </button>
        </div>
      </div>

      {/* Active Deductions Row (fixed issues vanish immediately) */}
      {Array.isArray(plan?.deductions) && plan.deductions.length > 0 && (
        <div data-health-deductions="true" className="flex flex-wrap gap-2.5">
          {plan.deductions.map((ded, idx) => (
            <div
              key={ded.id || `${ded.area}-${idx}`}
              className="chrono-well rounded-xl px-3 py-2 flex items-center gap-2 text-[11px] font-mono leading-snug"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="font-bold text-amber-300">{ded.points}</span>
              <span className="text-slate-200 font-semibold">{ded.area}:</span>
              <span className="text-slate-300/90">{ded.detail}</span>
            </div>
          ))}
        </div>
      )}

      {/* Pending Action Plan Checklist */}
      {pendingActions.length > 0 ? (
        <div data-health-pending-actions="true" className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {pendingActions.map((action) => {
            const isExecutable = EXECUTABLE_KINDS.has(action.actionKind);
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
                className={`chrono-well rounded-xl p-4 border transition flex flex-col justify-between gap-3 ${
                  isExecutable ? 'cursor-pointer' : ''
                } ${
                  isChecked
                    ? ''
                    : 'border-transparent hover:border-slate-600/50'
                }`}
              >
                <div className="space-y-2">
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
                      <span className="text-[13px] font-extrabold text-white leading-snug truncate" title={action.title}>
                        {action.title}
                      </span>
                    </div>
                    {status?.state === 'running' && <Loader2 className="w-3.5 h-3.5 text-[#ff661a] animate-spin shrink-0" />}
                    {status?.state === 'done' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    {status?.state === 'warn' && <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    {!status && Number(action.pointsValue) > 0 && (
                      <span className="text-[10px] font-mono font-bold text-emerald-300 bg-emerald-950/60 border border-emerald-500/35 px-2 py-0.5 rounded shrink-0">
                        +{action.pointsValue} pts
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300/90 leading-relaxed">{action.description}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <SafetyTierBadge tier={action.tier || 'safe_recommended'} compact />
                  {status?.note ? (
                    <span className={`text-[10.5px] font-mono truncate ${status.state === 'warn' ? 'text-amber-300' : 'text-emerald-300'}`}>{status.note}</span>
                  ) : isExecutable ? (
                    <button
                      type="button"
                      disabled={running}
                      onClick={(e) => {
                        e.stopPropagation();
                        runActionsBatch([action]);
                      }}
                      className="text-[10.5px] font-mono font-bold px-2.5 py-1 rounded-lg bg-emerald-950/70 hover:bg-emerald-900/80 border border-emerald-500/45 text-emerald-300 flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <Play className="w-2.5 h-2.5 fill-current" />
                      <span>FIX NOW</span>
                    </button>
                  ) : action.targetTab && onSelectTab ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTab(action.targetTab, action.targetSubTab || null);
                      }}
                      className="text-[10.5px] font-mono font-bold text-[#ff7029] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>INSPECT</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  ) : (
                    <span className="text-[10px] font-mono text-slate-400 uppercase whitespace-nowrap shrink-0">
                      Impact: {action.impact || 'Low'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : !loading && (
        <div className="chrono-well rounded-xl p-4 sm:p-5 border border-emerald-500/35 bg-emerald-950/20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-emerald-200 uppercase tracking-wider">
                All Safe Maintenance Steps Completed
              </div>
              <p className="text-xs text-slate-200 mt-0.5 leading-relaxed">
                Zero pending safe issues detected. Your PC is running at peak hygiene ({score}/100 · {plan?.grade || 'A+'}).
              </p>
            </div>
          </div>
          <span className="text-[10.5px] font-mono font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-emerald-300 shrink-0">
            100% CLEAN
          </span>
        </div>
      )}

      {/* Recently Resolved Today Confirmation Strip */}
      {resolvedActions.length > 0 && (
        <div data-health-resolved="true" className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-white/[0.06]">
          <span className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-emerald-400 inline-flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            Resolved Today ({resolvedActions.length}):
          </span>
          {resolvedActions.map((res) => (
            <span
              key={res.id}
              className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-lg bg-emerald-950/45 border border-emerald-500/30 text-emerald-200"
            >
              <span>{res.title}</span>
              {res.note && <span className="text-emerald-400/85">· {res.note}</span>}
              {Number(res.pointsRecovered) > 0 && (
                <span className="font-bold text-emerald-300">+{res.pointsRecovered}</span>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
