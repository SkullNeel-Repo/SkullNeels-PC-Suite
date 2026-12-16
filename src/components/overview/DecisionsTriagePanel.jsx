import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ShieldAlert,
  SlidersHorizontal,
  ArrowRight
} from 'lucide-react';
import Icon3D from '../Icon3D';
import { ALLOWED_TRIAGE_TARGETS, TRIAGE_PRESETS, evaluateLocalTriage } from '../../utils/decisionsTriage.mjs';

const TARGET_LABELS = {
  crash: 'Crash / BSOD',
  startup: 'Startup Entry',
  extension: 'Browser Extension',
  custom: 'Custom Log'
};

const ROUTE_LABELS = {
  driver_reinstall: 'Clean Driver Reinstall / Rollback',
  hardware_thermal_check: 'Hardware & Thermal Inspection',
  os_repair_dism: 'Windows DISM / SFC System Repair',
  safe_monitor: 'Safe to Monitor Passively',
  disable_startup: 'Disable from Windows Startup',
  delay_or_keep: 'Keep Enabled or Delay Launch',
  investigate_security: 'Inspect Security & Persistence',
  remove_extension: 'Remove High-Risk Extension',
  audit_permissions: 'Restrict Extension Site Permissions',
  keep_trusted: 'Keep Trusted Utility',
  driver_or_os_repair: 'Driver or Windows OS Repair',
  hardware_check: 'Hardware / Storage Diagnostics',
  optimize_or_disable: 'Optimize or Disable Item',
  security_review: 'Security & Permission Audit',
  manual_review: 'Manual Review (Below Confidence Threshold)',
  other: 'Manual Review / Other Track'
};

const NOUL_META = [
  { key: 'requires_immediate_action', label: 'Immediate Action Needed' },
  { key: 'hardware_or_driver_fault', label: 'Hardware / Driver Fault' },
  { key: 'safe_to_disable_or_defer', label: 'Safe to Disable / Defer' }
];

function formatPct(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '0%';
  return `${Math.round(value * 100)}%`;
}

export default function DecisionsTriagePanel({ onSelectTab, onLog }) {
  const [targetType, setTargetType] = useState(TRIAGE_PRESETS[0].targetType);
  const [itemTitle, setItemTitle] = useState(TRIAGE_PRESETS[0].itemTitle);
  const [diagnosticText, setDiagnosticText] = useState(TRIAGE_PRESETS[0].diagnosticText);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [apiError, setApiError] = useState(null);
  const [result, setResult] = useState(null);

  const applyPreset = (preset) => {
    setTargetType(preset.targetType);
    setItemTitle(preset.itemTitle);
    setDiagnosticText(preset.diagnosticText);
    setValidationError('');
    setApiError(null);
  };

  const handleEvaluate = async (e) => {
    e.preventDefault();
    setValidationError('');
    setApiError(null);

    if (!diagnosticText.trim()) {
      setValidationError('Enter a crash event, startup command, extension report, or diagnostic log before scoring.');
      return;
    }

    setIsEvaluating(true);
    try {
      const data = evaluateLocalTriage({
        targetType,
        itemTitle: itemTitle.trim() || 'Diagnostic Report',
        diagnosticText: diagnosticText.trim()
      });

      if (!data.ok) {
        setApiError({
          message: data.error || 'Could not evaluate diagnostic input.',
          hint: ''
        });
        setResult(null);
        return;
      }

      setResult(data);
      onLog?.({
        title: 'Offline Triage Complete',
        type: 'success',
        message: `${data.itemTitle}: routed to ${ROUTE_LABELS[data.answers?.recommended_route?.routedChoice] || data.answers?.recommended_route?.choice || 'review'} (local engine).`
      });
    } catch (err) {
      setApiError({
        message: err?.message || 'Unexpected error during local triage evaluation.',
        hint: ''
      });
      setResult(null);
    } finally {
      setIsEvaluating(false);
    }
  };

  const scoreAns = result?.answers?.severity_rubric;
  const routeAns = result?.answers?.recommended_route;

  const routeTargetTab = (routedChoice) => {
    if (!onSelectTab) return;
    if (routedChoice === 'disable_startup' || routedChoice === 'delay_or_keep' || routedChoice === 'optimize_or_disable') {
      onSelectTab('optimizer', 'startup');
    } else if (routedChoice === 'remove_extension' || routedChoice === 'audit_permissions') {
      onSelectTab('apps', 'extensions');
    } else if (routedChoice === 'os_repair_dism' || routedChoice === 'driver_or_os_repair') {
      onSelectTab('cleaner', 'system');
    } else if (routedChoice === 'security_review' || routedChoice === 'investigate_security') {
      onSelectTab('network', 'sockets');
    } else if (routedChoice === 'hardware_thermal_check' || routedChoice === 'hardware_check') {
      onSelectTab('overview', 'hardware');
    } else {
      onSelectTab('security', 'checkpoints');
    }
  };

  return (
    <section
      aria-label="Calibrated PC Triage and Rubric Scorer"
      className="chrono-plate rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Icon3D name="triage_scorer" size={22} active className="shrink-0" />
            <h3 className="text-base font-extrabold tracking-wide text-white uppercase">
              Calibrated Triage &amp; Rubric Scorer
            </h3>
            <span className="text-[10.5px] font-mono font-bold text-emerald-300">
              100% Free Offline Engine · Zero API Key
            </span>
          </div>
          <p className="text-xs sm:text-[13px] text-slate-400 leading-relaxed">
            Instantly score Windows BSOD stop codes, startup entries, browser extensions, or hardware events locally with calibrated confidence rubrics.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Diagnostic presets">
          {TRIAGE_PRESETS.map((preset) => {
            const isSelected = diagnosticText === preset.diagnosticText;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono font-bold transition cursor-pointer border ${
                  isSelected
                    ? 'bg-[#ff5500]/20 border-[#ff5500]/60 text-white'
                    : 'chrono-btn-subtle border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                {TARGET_LABELS[preset.targetType]}
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleEvaluate} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5 space-y-1">
            <label htmlFor="triage-target-type" className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Diagnostic Category
            </label>
            <select
              id="triage-target-type"
              value={targetType}
              onChange={(e) => setTargetType(e.target.value)}
              className="w-full rounded-xl px-3 py-2 text-xs font-mono bg-[#0b1019] border border-white/15 text-white"
            >
              {ALLOWED_TRIAGE_TARGETS.map((t) => (
                <option key={t} value={t}>
                  {TARGET_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-7 space-y-1">
            <label htmlFor="triage-item-title" className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Item / Event Label
            </label>
            <input
              id="triage-item-title"
              type="text"
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder="e.g., Event ID 4101 — nvlddmkm.sys reset"
              maxLength={200}
              className="w-full rounded-xl px-3 py-2 text-xs font-mono bg-[#0b1019] border border-white/15 text-white"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="triage-diagnostic-text" className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
            Diagnostic Log, Crash Detail, or Extension Manifest Summary
          </label>
          <textarea
            id="triage-diagnostic-text"
            rows={3}
            value={diagnosticText}
            onChange={(e) => {
              setDiagnosticText(e.target.value);
              if (validationError) setValidationError('');
            }}
            placeholder="Paste a Windows Event Viewer error, BugCheck code, startup command line, or browser extension permissions..."
            className="w-full rounded-xl px-3 py-2 text-xs font-mono bg-[#0b1019] border border-white/15 text-white resize-y"
          />
        </div>

        {validationError && (
          <div role="alert" className="rounded-xl px-3 py-2 border border-amber-400/50 bg-amber-950/60 text-amber-100 text-xs font-mono flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
            <span>{validationError}</span>
          </div>
        )}

        {apiError && (
          <div role="alert" className="rounded-xl px-3 py-2.5 border border-rose-400/55 bg-rose-950/70 text-rose-100 text-xs space-y-1">
            <div className="font-mono font-bold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-300" />
              <span>{apiError.message}</span>
            </div>
            {apiError.hint && <p className="text-[11px] text-rose-200 pl-6">{apiError.hint}</p>}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setItemTitle('');
              setDiagnosticText('');
              setResult(null);
              setValidationError('');
              setApiError(null);
            }}
            className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-slate-300 hover:text-white cursor-pointer"
          >
            Clear Input
          </button>

          <button
            type="submit"
            disabled={isEvaluating}
            className="flex items-center gap-2 px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-60"
          >
            {isEvaluating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <SlidersHorizontal className="w-3.5 h-3.5" />}
            <span>{isEvaluating ? 'Scoring Triage...' : 'Run Calibrated Triage'}</span>
          </button>
        </div>
      </form>

      {result && (
        <div className="space-y-4 pt-3 border-t border-white/10" data-testid="triage-results">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {/* Score Rubric Card */}
            {scoreAns && (
              <div className="chrono-well rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                    Severity Rubric Score
                  </span>
                  <span className="safety-chip rounded-full border font-mono font-bold" data-chip-tone={scoreAns.normalized >= 0.66 ? 'danger' : scoreAns.normalized >= 0.34 ? 'warning' : 'keep'}>
                    {scoreAns.score.toFixed(2)} / {scoreAns.maxScore}.00 ({formatPct(scoreAns.normalized)})
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      scoreAns.normalized >= 0.66 ? 'bg-rose-400' : scoreAns.normalized >= 0.34 ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.max(4, Math.round(scoreAns.normalized * 100))}%` }}
                  />
                </div>

                <p className="text-xs text-white leading-snug">{scoreAns.topLevelLabel}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-slate-400">
                  <span>Top Band Confidence: {formatPct(scoreAns.confidence)}</span>
                  <span>Level {scoreAns.topLevelIndex} of {scoreAns.maxScore}</span>
                </div>
              </div>
            )}

            {/* Choice Routing Card */}
            {routeAns && (
              <div className="chrono-well rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                    Recommended Action Track
                  </span>
                  <span className="safety-chip rounded-full border font-mono font-bold" data-chip-tone="info">
                    Confidence {formatPct(routeAns.confidence)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-white">
                    {ROUTE_LABELS[routeAns.routedChoice] || routeAns.routedChoice}
                  </div>
                  <button
                    type="button"
                    onClick={() => routeTargetTab(routeAns.routedChoice)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg chrono-btn-subtle text-[10.5px] font-mono font-bold text-cyan-200 hover:text-white cursor-pointer shrink-0"
                  >
                    <span>Open Tool</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {(routeAns.sortedOptions || []).slice(0, 4).map((opt) => (
                    <div key={opt.option} className="space-y-0.5">
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className="text-slate-300 truncate pr-2">{ROUTE_LABELS[opt.option] || opt.option}</span>
                        <span className="text-white font-bold">{formatPct(opt.probability)}</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div className="h-full bg-cyan-400 rounded-full" style={{ width: `${Math.round(opt.probability * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Yes/No (noul) Gates */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {NOUL_META.map(({ key, label }) => {
              const gate = result.answers?.[key];
              if (!gate) return null;
              const isYes = gate.verdict === 'yes';
              return (
                <div key={key} className="chrono-well rounded-xl p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-mono font-bold text-slate-300">{label}</span>
                    <span
                      className="safety-chip rounded-full border font-mono font-bold uppercase"
                      data-chip-tone={isYes ? 'warning' : 'keep'}
                    >
                      {isYes ? 'YES' : 'NO'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                    <span>P(Yes): <strong className="text-white">{formatPct(gate.noul)}</strong></span>
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      {formatPct(gate.confidence)} conf
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {Array.isArray(result.findings) && result.findings.length > 0 && (
            <div className="chrono-well rounded-xl p-3 space-y-1.5">
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                Local Engine Root-Cause Findings
              </div>
              <ul className="space-y-1 text-xs text-slate-200 list-disc pl-4">
                {result.findings.map((finding, idx) => (
                  <li key={idx}>{finding}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
