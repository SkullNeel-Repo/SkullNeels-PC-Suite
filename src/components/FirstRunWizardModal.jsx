import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Cpu,
  ShieldCheck,
  Palette,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Loader2,
  Sparkles
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { APP_THEMES } from '../themes/themes';

const QUICK_THEME_IDS = [
  'forged-carbon',
  'white-ruby',
  'gold-sovereign',
  'glass-clear-milk',
  'cyberpunk',
  'matrix'
];

const VISUAL_MODE_CHOICES = [
  { id: 'full_3d', label: 'Full 3D', desc: 'Rich WebGPU effects & motion' },
  { id: 'lite', label: 'Lite', desc: 'Balanced visuals, low GPU use' },
  { id: 'reduced_motion', label: 'Reduced', desc: 'Minimal animation, max snappiness' }
];

export default function FirstRunWizardModal({ isOpen, onClose, onCompleted }) {
  const { themeId, theme, selectTheme, visualMode, selectVisualMode } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const dialogRef = useRef(null);

  const [step, setStep] = useState(0); // 0: Rig Scan, 1: Safety & Theme, 2: Opt-in Choices
  const [rigProfile, setRigProfile] = useState(null);
  const [isScanningRig, setIsScanningRig] = useState(false);

  // Explicit opt-in checkboxes — ALWAYS default false (never auto-mutates)
  const [optRestorePoint, setOptRestorePoint] = useState(false);
  const [optHudGameOnly, setOptHudGameOnly] = useState(false);
  const [optStartMinimized, setOptStartMinimized] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const quickThemes = APP_THEMES.filter((t) => QUICK_THEME_IDS.includes(t.id));

  const persistWizardDone = useCallback(async (extra = {}) => {
    try {
      await window.electronAPI?.updateTraySettings?.({
        firstRunWizardDone: true,
        ...extra
      });
    } catch {
      // Graceful degradation when IPC is unavailable
    }
  }, []);

  const handleSkipOrClose = useCallback(async () => {
    await persistWizardDone();
    if (dialogRef.current?.open) {
      dialogRef.current.returnValue = '';
      dialogRef.current.close();
    } else {
      onClose?.();
    }
  }, [persistWizardDone, onClose]);

  const runReadOnlyRigScan = useCallback(async () => {
    if (typeof window.electronAPI?.getRigProfile !== 'function') return;
    setIsScanningRig(true);
    try {
      const profile = await window.electronAPI.getRigProfile();
      if (profile && typeof profile === 'object') {
        setRigProfile(profile);
      }
    } catch {
      // Keep UI calm & readable without throwing
    } finally {
      setIsScanningRig(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setStep(0);
    setStatusMessage('');
    setOptRestorePoint(false);
    setOptHudGameOnly(false);
    setOptStartMinimized(false);
    runReadOnlyRigScan();
  }, [isOpen, runReadOnlyRigScan]);

  // Native <dialog> open/close lifecycle + Escape closing
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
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
      if (isOpen) onClose?.();
    };
    const handleCancel = (e) => {
      e.preventDefault();
      handleSkipOrClose();
    };
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [isOpen, onClose, handleSkipOrClose]);

  const handleFinish = async () => {
    if (isApplying) return;
    setIsApplying(true);
    setStatusMessage('');
    try {
      if (optRestorePoint && typeof window.electronAPI?.createRestorePoint === 'function') {
        setStatusMessage('Creating baseline Windows Restore Point...');
        await window.electronAPI.createRestorePoint('PC Suite: First-Run Baseline').catch(() => null);
      }

      const settingsPatch = { firstRunWizardDone: true };
      if (optHudGameOnly) {
        settingsPatch.showStatsOverlay = true;
        settingsPatch.hudGameOnly = true;
      }
      if (optStartMinimized) {
        settingsPatch.startMinimized = true;
      }

      await persistWizardDone(settingsPatch);
      onCompleted?.(settingsPatch);
      if (dialogRef.current?.open) {
        dialogRef.current.returnValue = '';
        dialogRef.current.close();
      } else {
        onClose?.();
      }
    } finally {
      setIsApplying(false);
    }
  };

  const gpuList = Array.isArray(rigProfile?.gpus) ? rigProfile.gpus : [];
  const primaryGpu = gpuList.find((g) => g?.isDiscrete) || gpuList[0];
  const storageList = Array.isArray(rigProfile?.storage) ? rigProfile.storage : [];

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="first-run-wizard-title"
      className="sn-modal-dialog chrono-popover rounded-2xl w-[min(46rem,calc(100vw-2rem))] max-h-[min(44rem,calc(100vh-3rem))] border-t-2 border-t-[var(--th-accent)] p-0 overflow-hidden shadow-2xl m-auto"
      style={{
        backgroundColor: 'var(--surface-card)',
        color: 'var(--text-primary)'
      }}
    >
      <div className="flex flex-col max-h-[min(44rem,calc(100vh-3rem))] font-sans">
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isLight ? 'border-slate-200 bg-slate-50/80' : 'border-white/[0.08] bg-black/30'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--th-accent) 16%, transparent)',
                borderColor: 'color-mix(in srgb, var(--th-accent) 45%, transparent)',
                color: 'var(--th-accent)'
              }}
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="first-run-wizard-title" className="text-sm font-extrabold uppercase tracking-wider truncate">
                First-Run Rig Check Wizard
              </h2>
              <p className="text-[11.5px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                Step {step + 1} of 3 · Always skippable, zero automatic changes
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSkipOrClose}
              className="px-2.5 py-1.5 rounded-lg chrono-btn-subtle text-[11px] font-mono font-bold cursor-pointer"
            >
              Skip Wizard
            </button>
            <button
              type="button"
              onClick={handleSkipOrClose}
              aria-label="Close First-Run Wizard"
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                isLight ? 'hover:bg-slate-200 text-slate-600' : 'hover:bg-white/10 text-slate-300'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Step Indicator Bar */}
        <div
          className={`px-5 py-2.5 border-b grid grid-cols-3 gap-2 shrink-0 ${
            isLight ? 'border-slate-200 bg-white/70' : 'border-white/[0.06] bg-black/15'
          }`}
        >
          {[
            { idx: 0, label: '1. Rig Scan' },
            { idx: 1, label: '2. Safety & Theme' },
            { idx: 2, label: '3. Opt-In Setup' }
          ].map((s) => (
            <button
              key={s.idx}
              type="button"
              onClick={() => setStep(s.idx)}
              className={`text-center py-1.5 px-2 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer ${
                step === s.idx
                  ? 'sn-tone-info'
                  : s.idx < step
                    ? 'sn-tone-success'
                    : isLight
                      ? 'border-slate-200 text-slate-500'
                      : 'border-white/10 text-slate-400'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {step === 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                <Cpu className="w-4 h-4" style={{ color: 'var(--th-accent)' }} aria-hidden="true" />
                <span>Read-Only Hardware Scan</span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Detected via standard user-mode Windows WMI/CIM queries. No registry edits, no drivers, and no system changes occur during this scan.
              </p>

              {isScanningRig ? (
                <div className="chrono-well rounded-xl p-6 flex items-center justify-center gap-2 text-xs font-mono">
                  <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--th-accent)' }} />
                  <span>Scanning rig hardware profile...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="chrono-well rounded-xl p-3.5 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>CPU</div>
                    <div className="font-bold truncate">{rigProfile?.cpu?.name || 'Not detected (Web / Preview mode)'}</div>
                    <div className="text-[10.5px] font-mono" style={{ color: 'var(--text-muted)' }}>
                      {rigProfile?.cpu ? `${rigProfile.cpu.cores}C / ${rigProfile.cpu.logicalProcessors}T` : 'Read-only scan ready on desktop'}
                    </div>
                  </div>
                  <div className="chrono-well rounded-xl p-3.5 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>GPU</div>
                    <div className="font-bold truncate">{primaryGpu?.name || 'Not detected'}</div>
                    <div className="text-[10.5px] font-mono" style={{ color: 'var(--text-muted)' }}>
                      {primaryGpu?.vendor || (gpuList.length > 0 ? `${gpuList.length} adapter(s)` : '—')}
                    </div>
                  </div>
                  <div className="chrono-well rounded-xl p-3.5 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Memory &amp; OS</div>
                    <div className="font-bold truncate">
                      {(() => {
                        const gb = rigProfile?.ram?.totalGB ?? rigProfile?.memory?.totalGB;
                        if (!gb) return 'RAM unavailable';
                        const type = rigProfile?.ram?.memoryType ? ` ${rigProfile.ram.memoryType}` : '';
                        const spd = rigProfile?.ram?.speedMHz ? ` @ ${rigProfile.ram.speedMHz} MHz` : '';
                        return `${gb} GB${type}${spd}`;
                      })()}
                    </div>
                    <div className="text-[10.5px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                      {rigProfile?.os?.caption || rigProfile?.os?.version || 'Windows x64'}
                    </div>
                  </div>
                  <div className="chrono-well rounded-xl p-3.5 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Storage &amp; Chassis</div>
                    <div className="font-bold truncate">
                      {storageList.length > 0 ? `${storageList.length} drive(s) detected` : 'Storage unavailable'}
                    </div>
                    <div className="text-[10.5px] font-mono" style={{ color: 'var(--text-muted)' }}>
                      {rigProfile?.chassis?.formFactor || 'Desktop / Unknown'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="sn-tone-success border rounded-xl p-3.5 flex items-start gap-3">
                <ShieldCheck className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-xs leading-relaxed">
                  <strong>100% User-Mode Safety Guarantee:</strong> Zero kernel drivers, zero anti-cheat hooks, and automatic first-touch rollback snapshots in the Config Ledger before any supported tweak runs.
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                  <Palette className="w-4 h-4" style={{ color: 'var(--th-accent)' }} aria-hidden="true" />
                  <span>Choose Your Theme</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {quickThemes.map((t) => {
                    const active = themeId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectTheme?.(t.id)}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'border-[var(--th-accent)] shadow-md'
                            : isLight
                              ? 'border-slate-200 hover:bg-slate-50'
                              : 'border-white/10 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 mb-1.5">
                          {(t.swatches || []).map((hex, i) => (
                            <span
                              key={i}
                              className="w-3 h-3 rounded-full border border-black/20"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <div className="text-xs font-bold truncate">{t.name}</div>
                        <div className="text-[10px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                          {t.isLight ? 'Light' : 'Dark'} · {active ? 'Active' : 'Select'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider">Visual Quality</div>
                <div className="grid grid-cols-3 gap-2">
                  {VISUAL_MODE_CHOICES.map((opt) => {
                    const active = visualMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectVisualMode?.(opt.id)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'sn-tone-info'
                            : isLight
                              ? 'border-slate-200 hover:bg-slate-50'
                              : 'border-white/10 hover:bg-white/5'
                        }`}
                      >
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div className="text-[10px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--th-accent)' }} aria-hidden="true" />
                <span>Optional Setup (All Opt-In)</span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Leave these unchecked to start with zero changes. You can adjust every option later in Settings, Gaming Hub, or Safety Checkpoints.
              </p>

              <div className="space-y-2.5">
                <label className="chrono-well rounded-xl p-3.5 flex items-start gap-3 cursor-pointer border" style={{ borderColor: 'var(--border-subtle)' }}>
                  <input
                    type="checkbox"
                    checked={optRestorePoint}
                    onChange={(e) => setOptRestorePoint(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[var(--th-accent)] cursor-pointer shrink-0"
                  />
                  <span className="text-xs">
                    <span className="block font-bold">Create a baseline Windows Restore Point now</span>
                    <span className="block text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      Recommended before running debloaters or optimizer tweaks (requires Administrator).
                    </span>
                  </span>
                </label>

                <label className="chrono-well rounded-xl p-3.5 flex items-start gap-3 cursor-pointer border" style={{ borderColor: 'var(--border-subtle)' }}>
                  <input
                    type="checkbox"
                    checked={optHudGameOnly}
                    onChange={(e) => setOptHudGameOnly(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[var(--th-accent)] cursor-pointer shrink-0"
                  />
                  <span className="text-xs">
                    <span className="block font-bold">Enable Telemetry HUD (show only in games)</span>
                    <span className="block text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      100% click-through overlay hidden on your desktop and visible while gaming.
                    </span>
                  </span>
                </label>

                <label className="chrono-well rounded-xl p-3.5 flex items-start gap-3 cursor-pointer border" style={{ borderColor: 'var(--border-subtle)' }}>
                  <input
                    type="checkbox"
                    checked={optStartMinimized}
                    onChange={(e) => setOptStartMinimized(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[var(--th-accent)] cursor-pointer shrink-0"
                  />
                  <span className="text-xs">
                    <span className="block font-bold">Start minimized in the Windows system tray</span>
                    <span className="block text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      Keeps the main window tucked away until opened from the tray icon.
                    </span>
                  </span>
                </label>
              </div>

              {statusMessage && (
                <div className="sn-tone-info border rounded-xl px-3.5 py-2 text-xs font-mono flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>{statusMessage}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div
          className={`px-5 py-3.5 border-t flex items-center justify-between gap-3 shrink-0 ${
            isLight ? 'border-slate-200 bg-slate-50/80' : 'border-white/[0.08] bg-black/25'
          }`}
        >
          <button
            type="button"
            disabled={step === 0 || isApplying}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg chrono-btn-subtle text-xs font-mono font-bold cursor-pointer disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2">
            {step < 2 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(2, s + 1))}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={isApplying}
                onClick={handleFinish}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-60"
              >
                {isApplying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>Finish Setup</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
