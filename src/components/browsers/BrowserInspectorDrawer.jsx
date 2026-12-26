import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ShieldCheck,
  AlertTriangle,
  Wrench,
  RotateCcw,
  Cpu,
  HardDrive,
  Puzzle,
  Undo2,
  CheckCircle2,
  Info,
  Zap
} from 'lucide-react';
import AppBrandLogo from '../appstore/AppBrandLogo';
import {
  formatBytes,
  formatRamMb,
  formatPolicySupportLabel,
  formatPresetLabel
} from '../../utils/browserViewModel.mjs';

const INSPECTOR_TABS = [
  { id: 'memory', label: 'Memory' },
  { id: 'cpu_bloat', label: 'CPU & Bloat' },
  { id: 'gpu_hygiene', label: 'GPU & Hygiene' },
  { id: 'doctor', label: 'Fault Doctor' },
  { id: 'extensions', label: 'Extensions' },
  { id: 'applied', label: 'Applied / Undo' }
];

function SettingToggle({ checked, disabled, label, onChange, isLight }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
        disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
      } ${
        checked
          ? 'bg-emerald-500 border-emerald-400'
          : isLight
            ? 'bg-slate-200 border-slate-300'
            : 'bg-white/10 border-white/15'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export default function BrowserInspectorDrawer({
  browser,
  isLight,
  busyKey,
  onClose,
  onApplyPreset,
  onToggleItem,
  onFixFaults,
  onRevertBrowser
}) {
  const [subTab, setSubTab] = useState('memory');
  const [selectedFaultIds, setSelectedFaultIds] = useState(() =>
    (browser?.findings || []).filter((f) => f.safeAutoFix).map((f) => f.id)
  );

  // Sync fault selection whenever switching browsers or after a scan refreshes findings
  const findingsSignature = (browser?.findings || [])
    .filter((f) => f.safeAutoFix)
    .map((f) => f.id)
    .join('|');
  useEffect(() => {
    setSelectedFaultIds(findingsSignature ? findingsSignature.split('|') : []);
  }, [browser?.id, findingsSignature]);

  useEffect(() => {
    setSubTab('memory');
  }, [browser?.id]);

  useEffect(() => {
    if (!browser) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [browser, onClose]);

  if (!browser) return null;

  const borderCls = 'border-white/[0.08]';
  const surfaceCls = isLight ? 'bg-white/95 text-slate-900' : 'bg-[#0c1118]/95 text-white';
  const mutedCls = 'text-slate-400';
  const rowHoverCls = 'hover:bg-white/[0.04]';

  const allFindings = browser.findings || [];
  const fixableFindings = allFindings.filter((f) => f.safeAutoFix);
  const categoryItems = (browser.optimizations || []).filter((item) => item.category === subTab);

  const toggleFaultSelection = (fid) => {
    setSelectedFaultIds((prev) =>
      prev.includes(fid) ? prev.filter((id) => id !== fid) : [...prev, fid]
    );
  };

  const drawer = (
    <div
      className="fixed inset-0 z-[100] flex justify-end bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`${browser.name} optimizer and diagnostics`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className={`flex h-full max-h-screen w-full max-w-2xl flex-col border-l shadow-2xl overflow-hidden ${surfaceCls} ${borderCls}`}
      >
        {/* Header */}
        <div className={`shrink-0 flex items-start justify-between gap-4 border-b px-6 py-5 ${borderCls}`}>
          <div className="flex items-center gap-3.5 min-w-0">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${borderCls} ${isLight ? 'bg-slate-50' : 'bg-white/[0.04]'}`}>
              <AppBrandLogo name={browser.name} size={28} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight truncate">{browser.name}</h2>
              <p className={`text-xs mt-0.5 flex flex-wrap items-center gap-1.5 ${mutedCls}`}>
                <span className="capitalize">{browser.family}</span>
                <span aria-hidden="true">·</span>
                <span>{formatPolicySupportLabel(browser.policySupport)}</span>
                <span aria-hidden="true">·</span>
                <span className={browser.isRunning ? (isLight ? 'text-emerald-700 font-medium' : 'text-emerald-400 font-medium') : ''}>
                  {browser.isRunning ? `Running (${browser.metrics.processCount} procs · ${formatRamMb(browser.metrics.ramMb)})` : 'Closed'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatPresetLabel(browser.activePreset)}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${browser.name} inspector`}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${borderCls} ${rowHoverCls}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Honest Capability & Preset Strip */}
        <div className={`shrink-0 border-b px-6 py-3.5 ${borderCls} ${isLight ? 'bg-slate-50/70' : 'bg-white/[0.02]'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={`text-xs max-w-md leading-relaxed ${mutedCls}`}>
              {browser.policyNotice}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              {browser.policySupport !== 'maintenance_only' && (
                <>
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() => onApplyPreset(browser, 'safe_balanced')}
                    className={`px-2.5 py-1 text-[10.5px] font-mono font-bold uppercase tracking-wider rounded-lg border transition cursor-pointer whitespace-nowrap ${
                      browser.activePreset === 'safe_balanced'
                        ? 'sn-tone-success'
                        : 'chrono-btn-subtle text-slate-300 hover:text-white'
                    }`}
                  >
                    Safe Balanced
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() => onApplyPreset(browser, 'pro')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] font-mono font-bold uppercase tracking-wider rounded-lg border transition cursor-pointer whitespace-nowrap ${
                      browser.activePreset === 'pro'
                        ? 'sn-tone-warn'
                        : 'sn-tone-info hover:brightness-110'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>Pro Mode</span>
                  </button>
                </>
              )}
              {browser.managedEntries?.length > 0 && (
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => onRevertBrowser(browser)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${borderCls} ${rowHoverCls}`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Revert
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Sub-Tabs */}
        <nav
          className={`flex items-center gap-1 overflow-x-auto border-b px-6 py-2 ${borderCls}`}
          aria-label="Browser inspector sections"
        >
          {INSPECTOR_TABS.map((t) => {
            const active = subTab === t.id;
            const badgeCount = t.id === 'doctor'
              ? browser.health?.totalFaults || 0
              : t.id === 'extensions'
                ? browser.extensions?.length || 0
                : t.id === 'applied'
                  ? browser.managedEntries?.length || 0
                  : 0;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl border whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'chrono-btn font-bold border-transparent shadow-[0_6px_16px_rgba(var(--th-accent-rgb),0.28)]'
                    : 'border-transparent text-slate-300 hover:text-white hover:bg-white/[0.07] hover:border-white/[0.14]'
                }`}
              >
                {t.label}
                {badgeCount > 0 ? <span className="ml-1.5 tabular-nums opacity-75">{badgeCount}</span> : null}
              </button>
            );
          })}
        </nav>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-1">
          {(subTab === 'memory' || subTab === 'cpu_bloat' || subTab === 'gpu_hygiene') && (
            <>
              {subTab === 'gpu_hygiene' && (
                <div className={`mb-4 rounded-xl border p-4 ${borderCls} ${isLight ? 'bg-slate-50' : 'bg-white/[0.025]'}`}>
                  <div className="flex items-start gap-3">
                    <Info className={`h-4 w-4 shrink-0 mt-0.5 ${isLight ? 'text-sky-700' : 'text-sky-400'}`} />
                    <div className="text-xs leading-relaxed">
                      <p className="font-medium">Hardware Acceleration stays ON (read-only audit)</p>
                      <p className={`mt-0.5 ${mutedCls}`}>
                        Turning off GPU acceleration shifts video decoding and WebGL onto the CPU, raising heat and lag. We only flag it if repeated GPU crash reports are detected.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {categoryItems.length === 0 ? (
                <div className={`rounded-xl border p-8 text-center text-sm ${borderCls} ${mutedCls}`}>
                  No {subTab === 'memory' ? 'memory policy' : 'CPU policy'} controls are supported by {browser.name} on Windows.
                  Use <strong className={isLight ? 'text-slate-900' : 'text-white'}>GPU &amp; Hygiene</strong> or{' '}
                  <strong className={isLight ? 'text-slate-900' : 'text-white'}>Fault Doctor</strong> for safe maintenance.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {categoryItems.map((item) => {
                    const currentVal = browser.currentValues?.[item.id] ?? null;
                    const isToggleOn = item.kind === 'maintenance'
                      ? false
                      : currentVal === item.enabledValue;
                    const isItemBusy = busyKey === `${browser.id}:${item.id}`;
                    return (
                      <div
                        key={item.id}
                        className="chrono-well rounded-xl border border-white/[0.07] flex items-start justify-between gap-4 p-4 transition-colors hover:border-white/[0.14]"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-medium">{item.label}</h3>
                            <span className={`text-[11px] tabular-nums ${mutedCls}`}>
                              {(item.impactTags || []).join(' · ')}
                              {item.requiresClosed ? ' · Closed Only' : ''}
                              {item.needsAdmin ? ' · May Need Admin' : ''}
                            </span>
                          </div>
                          <p className={`text-xs leading-relaxed ${mutedCls}`}>{item.summary}</p>
                          <p className={`text-[11px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>
                            {item.mechanism}
                          </p>
                          {item.tradeoff && (
                            <p className={`text-[11px] ${isLight ? 'text-amber-700' : 'text-amber-400/90'}`}>
                              Trade-off: {item.tradeoff}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 pt-0.5">
                          {item.kind === 'maintenance' ? (
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => onToggleItem(browser, item, true)}
                              className="chrono-btn-subtle px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider rounded-xl transition cursor-pointer whitespace-nowrap disabled:opacity-45"
                            >
                              {isItemBusy ? 'Running...' : 'Run Now'}
                            </button>
                          ) : item.controlType === 'select' ? (
                            <select
                              aria-label={item.label}
                              disabled={Boolean(busyKey)}
                              value={currentVal === null || currentVal === undefined ? '__null__' : String(currentVal)}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const parsed = raw === '__null__' ? null : Number(raw);
                                onToggleItem(browser, item, parsed);
                              }}
                              className={`h-8 rounded-lg border px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                                isLight
                                  ? 'bg-white border-slate-300 text-slate-900'
                                  : 'bg-[#111927] border-white/15 text-slate-100'
                              }`}
                            >
                              {(item.options || []).map((opt) => (
                                <option key={String(opt.value)} value={opt.value === null ? '__null__' : String(opt.value)}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <SettingToggle
                              label={item.label}
                              checked={isToggleOn}
                              disabled={Boolean(busyKey)}
                              isLight={isLight}
                              onChange={(next) =>
                                onToggleItem(browser, item, next ? item.enabledValue : item.disabledValue)
                              }
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {subTab === 'doctor' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">Scan &amp; Fix Fault Doctor</h3>
                  <p className={`text-xs mt-0.5 tabular-nums ${mutedCls}`}>
                    {browser.health?.totalFaults || 0} issue(s) · {formatBytes(browser.health?.reclaimableBytes || 0)} reclaimable
                  </p>
                </div>
                {fixableFindings.length > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(busyKey) || selectedFaultIds.length === 0}
                    onClick={() => onFixFaults(browser, selectedFaultIds)}
                    className="inline-flex items-center gap-1.5 rounded-xl border sn-tone-success px-3.5 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider transition hover:brightness-110 cursor-pointer disabled:opacity-45 whitespace-nowrap"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    Fix Selected ({selectedFaultIds.length})
                  </button>
                )}
              </div>

              {allFindings.length === 0 ? (
                <div className={`rounded-xl border p-8 text-center ${borderCls}`}>
                  <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-500" />
                  <p className="mt-2 text-sm font-medium">No faults detected in {browser.name}</p>
                  <p className={`mt-1 text-xs ${mutedCls}`}>
                    Config JSON, profile locks, cache thresholds, and databases look clean.
                  </p>
                </div>
              ) : (
                <div className={`divide-y rounded-xl border ${borderCls}`}>
                  {allFindings.map((f) => {
                    const checked = selectedFaultIds.includes(f.id);
                    const sevColor = f.severity === 'critical'
                      ? (isLight ? 'text-red-700' : 'text-red-400')
                      : f.severity === 'warning'
                        ? (isLight ? 'text-amber-700' : 'text-amber-400')
                        : (isLight ? 'text-sky-700' : 'text-sky-400');
                    return (
                      <label
                        key={f.id}
                        className={`flex items-start gap-3 p-4 ${f.safeAutoFix ? 'cursor-pointer' : 'opacity-90'} ${rowHoverCls}`}
                      >
                        <input
                          type="checkbox"
                          disabled={!f.safeAutoFix}
                          checked={f.safeAutoFix && checked}
                          onChange={() => toggleFaultSelection(f.id)}
                          className="mt-1 h-4 w-4 accent-emerald-500"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-medium">{f.title}</span>
                            <span className={`text-xs font-medium tabular-nums ${sevColor}`}>
                              {f.safeAutoFix ? f.severity : `${f.severity} · manual review`}
                              {f.reclaimableBytes > 0 ? ` · ${formatBytes(f.reclaimableBytes)}` : ''}
                            </span>
                          </div>
                          <p className={`mt-0.5 text-xs ${mutedCls}`}>{f.summary}</p>
                          <p className={`mt-1 text-[11px] ${mutedCls}`}>
                            {f.recommendedAction}
                            {f.requiresClosed ? ' · Requires browser closed' : ''}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {subTab === 'extensions' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold inline-flex items-center gap-1.5">
                  <Puzzle className="h-4 w-4" />
                  Installed Extensions (Read-Only Audit)
                </h3>
                <span className={`text-xs tabular-nums ${mutedCls}`}>
                  {browser.extensions?.length || 0} found
                </span>
              </div>
              {!browser.extensions || browser.extensions.length === 0 ? (
                <div className={`rounded-xl border p-8 text-center text-xs ${borderCls} ${mutedCls}`}>
                  No third-party extensions detected for {browser.name}.
                </div>
              ) : (
                <div className={`divide-y rounded-xl border ${borderCls}`}>
                  {browser.extensions.map((ext) => {
                    const high = ext.riskLevel === 'high' || ext.risk === 'high';
                    return (
                      <div key={ext.id || ext.name} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium truncate">{ext.name}</p>
                          <p className={`${mutedCls} tabular-nums`}>
                            {ext.version ? `v${ext.version}` : 'Unknown version'}
                            {ext.permissionsCount ? ` · ${ext.permissionsCount} permissions` : ''}
                          </p>
                        </div>
                        <span className={`font-medium shrink-0 ${high ? (isLight ? 'text-amber-700' : 'text-amber-400') : (isLight ? 'text-emerald-700' : 'text-emerald-400')}`}>
                          {high ? 'Review Overhead' : 'Low Risk'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {subTab === 'applied' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold inline-flex items-center gap-1.5">
                    <Undo2 className="h-4 w-4" />
                    Config Ledger Rollback Entries
                  </h3>
                  <p className={`text-xs mt-0.5 ${mutedCls}`}>
                    Every policy and preference edit saves its exact prior value for clean 1-click Undo.
                  </p>
                </div>
                {browser.managedEntries?.length > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() => onRevertBrowser(browser)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${borderCls} ${rowHoverCls}`}
                  >
                    Revert All for {browser.name}
                  </button>
                )}
              </div>

              {!browser.managedEntries || browser.managedEntries.length === 0 ? (
                <div className={`rounded-xl border p-8 text-center text-xs ${borderCls} ${mutedCls}`}>
                  No active managed changes recorded for {browser.name}.
                </div>
              ) : (
                <div className={`divide-y rounded-xl border ${borderCls}`}>
                  {browser.managedEntries.map((entry) => (
                    <div key={entry.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{entry.label}</p>
                        <p className={`font-mono text-[11px] truncate ${mutedCls}`}>{entry.id}</p>
                      </div>
                      <span className={isLight ? 'text-emerald-700 font-medium' : 'text-emerald-400 font-medium'}>
                        Reversible
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Cache Breakdown */}
        <footer className={`shrink-0 flex flex-wrap items-center justify-between gap-3 border-t px-6 py-3 text-[11px] tabular-nums ${borderCls} ${mutedCls}`}>
          <span className="inline-flex items-center gap-1.5">
            <HardDrive className="h-3.5 w-3.5" />
            HTTP {formatBytes(browser.cacheSizes?.http || 0)} · Code {formatBytes(browser.cacheSizes?.codeCache || 0)} · GPU {formatBytes(browser.cacheSizes?.gpuShader || 0)} · SW {formatBytes(browser.cacheSizes?.serviceWorker || 0)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            100% User-Mode
          </span>
        </footer>
      </aside>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(drawer, document.body) : drawer;
}
