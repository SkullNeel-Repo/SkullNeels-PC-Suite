import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Mic,
  VolumeX,
  ShieldCheck,
  Leaf,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  RefreshCw,
  Play,
  Copy,
  Check,
  AlertTriangle,
  Sparkles
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import StudioDialog from './StudioDialog';
import { LEAK_SHIELD_PRESETS, normalizeHumDetectedHz } from '../../utils/voiceDspMath.mjs';
import {
  MIC_SETUP_PRESETS,
  getMicPresetById,
  detectRecommendedPresetId
} from '../../utils/micSetupPresets.mjs';
import {
  VOICE_SETUP_STEPS,
  buildWizardSummaryPatch
} from '../../utils/voiceSetupWizard.mjs';

function meterPct(db) {
  const clamped = Math.max(-90, Math.min(0, Number(db) || -90));
  return Math.round(((clamped + 90) / 90) * 100);
}

export default function VoiceSetupWizardModal({ isOpen, onClose, activeMicLabel = '' }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const {
    prefs,
    applyPrefsWithUndo,
    isActive,
    muted,
    inputDb,
    errorNote,
    startSession,
    refreshDevices,
    isScanningDevices,
    humDetectedHz,
    digitalLeakRisks,
    discordReadiness,
    calibStep,
    calibSecondsLeft,
    calibration,
    runTwoStepCalibration,
    cancelCalibration,
    setStatusNote
  } = useVoiceStudio();

  const hasDigitalLeakRisk = Array.isArray(digitalLeakRisks) && digitalLeakRisks.length > 0;
  const recommendation = useMemo(
    () => detectRecommendedPresetId(activeMicLabel, {
      humDetectedHz: normalizeHumDetectedHz(humDetectedHz),
      digitalLeakRisk: hasDigitalLeakRisk
    }),
    [activeMicLabel, humDetectedHz, hasDigitalLeakRisk]
  );

  const [stepIdx, setStepIdx] = useState(0);
  const [selectedPresetId, setSelectedPresetId] = useState(recommendation.presetId);
  const [applyPresetStep, setApplyPresetStep] = useState(true);
  const [applyTuneStep, setApplyTuneStep] = useState(true);
  const [leakShieldId, setLeakShieldId] = useState('zero_leak');
  const [applyShieldStep, setApplyShieldStep] = useState(true);
  const [ecoOptimize, setEcoOptimize] = useState(true);
  const [startingMic, setStartingMic] = useState(false);
  const [tuneError, setTuneError] = useState('');
  const [appliedInfo, setAppliedInfo] = useState(null);
  const [undoSnapshot, setUndoSnapshot] = useState(null);
  const [copiedMic, setCopiedMic] = useState(false);
  const pendingAutoTuneRef = useRef(false);
  const startTimerRef = useRef(0);
  const wasOpenRef = useRef(false);
  const calibStepRef = useRef(calibStep);
  calibStepRef.current = calibStep;

  const clearStartTimer = () => {
    if (startTimerRef.current) {
      window.clearTimeout(startTimerRef.current);
      startTimerRef.current = 0;
    }
  };

  // Reset wizard cleanly whenever opened
  useEffect(() => {
    if (!isOpen) return;
    setStepIdx(0);
    setSelectedPresetId(recommendation.presetId);
    setApplyPresetStep(true);
    setApplyTuneStep(true);
    setLeakShieldId(prefs.zeroLeakMode ? 'zero_leak' : (prefs.loopbackAecOn ? 'balanced' : 'zero_leak'));
    setApplyShieldStep(true);
    setEcoOptimize(true);
    setStartingMic(false);
    setTuneError('');
    setAppliedInfo(null);
    setUndoSnapshot(null);
    pendingAutoTuneRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Trigger Auto-Tune once mic capture activates after clicking Start Studio & Measure
  useEffect(() => {
    if (isOpen && pendingAutoTuneRef.current && isActive && calibStep !== 'quiet' && calibStep !== 'speech') {
      pendingAutoTuneRef.current = false;
      clearStartTimer();
      setStartingMic(false);
      runTwoStepCalibration();
    }
  }, [isOpen, isActive, calibStep, runTwoStepCalibration]);

  // Surface real audio-host / mic start errors immediately instead of waiting on timeout
  useEffect(() => {
    if (isOpen && pendingAutoTuneRef.current && errorNote) {
      pendingAutoTuneRef.current = false;
      clearStartTimer();
      setStartingMic(false);
      setTuneError(errorNote);
    }
  }, [isOpen, errorNote]);

  // Cancel measurement only when THIS modal transitions from open -> closed
  // (never while already closed, otherwise this sibling modal kills AutoTuneWizardModal's measurement).
  useEffect(() => {
    if (wasOpenRef.current && !isOpen) {
      pendingAutoTuneRef.current = false;
      clearStartTimer();
      if (calibStepRef.current === 'quiet' || calibStepRef.current === 'speech') {
        cancelCalibration();
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, cancelCalibration]);

  useEffect(() => () => clearStartTimer(), []);

  const summary = useMemo(
    () => buildWizardSummaryPatch({
      currentPrefs: prefs,
      selectedPresetId,
      applyPresetStep,
      calibration,
      applyTuneStep,
      leakShieldId,
      applyShieldStep,
      ecoOptimize
    }),
    [prefs, selectedPresetId, applyPresetStep, calibration, applyTuneStep, leakShieldId, applyShieldStep, ecoOptimize]
  );

  if (!isOpen) return null;

  const isMeasuring = calibStep === 'quiet' || calibStep === 'speech';
  const curStep = VOICE_SETUP_STEPS[stepIdx];
  const progressScale = (stepIdx + 1) / VOICE_SETUP_STEPS.length;

  const wellCls = isLight
    ? 'bg-slate-50 border-slate-200'
    : 'bg-white/[0.03] border-white/[0.08]';
  const rowBorderCls = isLight ? 'border-slate-200' : 'border-white/[0.06]';
  const mutedStyle = { color: isLight ? '#475569' : 'var(--text-muted)' };

  const handleClose = () => {
    pendingAutoTuneRef.current = false;
    clearStartTimer();
    setStartingMic(false);
    if (isMeasuring) cancelCalibration();
    onClose?.();
  };

  const handleStartMeasure = async () => {
    setTuneError('');
    setApplyTuneStep(true);
    clearStartTimer();
    if (isActive) {
      runTwoStepCalibration();
      return;
    }
    try {
      setStartingMic(true);
      pendingAutoTuneRef.current = true;
      const res = await startSession?.();
      if (res && res.ok === false) {
        pendingAutoTuneRef.current = false;
        setStartingMic(false);
        setTuneError(res.error || 'Could not start microphone capture.');
        return;
      }
      startTimerRef.current = window.setTimeout(() => {
        startTimerRef.current = 0;
        if (pendingAutoTuneRef.current) {
          pendingAutoTuneRef.current = false;
          setStartingMic(false);
          setTuneError('Microphone did not start in time — check Windows mic permissions or your selected Input Mic.');
        }
      }, 4500);
    } catch (err) {
      pendingAutoTuneRef.current = false;
      clearStartTimer();
      setStartingMic(false);
      setTuneError(err?.message || 'Could not start microphone capture.');
    }
  };

  const handleSkipCurrent = () => {
    if (isMeasuring) cancelCalibration();
    if (stepIdx === 0) setApplyPresetStep(false);
    if (stepIdx === 1) setApplyTuneStep(false);
    if (stepIdx === 2) setApplyShieldStep(false);
    setStepIdx((prev) => Math.min(VOICE_SETUP_STEPS.length - 1, prev + 1));
  };

  const handleNext = () => {
    if (isMeasuring) return;
    if (stepIdx === 0) setApplyPresetStep(true);
    if (stepIdx === 2) setApplyShieldStep(true);
    setStepIdx((prev) => Math.min(VOICE_SETUP_STEPS.length - 1, prev + 1));
  };

  const handleApply = () => {
    if (summary.changedCount === 0) return;
    setUndoSnapshot({ previous: summary.previous, count: summary.changedCount });
    applyPrefsWithUndo?.('60s Setup Wizard', summary.patch, summary.previous);
    setAppliedInfo({ count: summary.changedCount });
    setStatusNote?.(`Applied ${summary.changedCount} setting${summary.changedCount === 1 ? '' : 's'} from 60-Second Voice Setup Wizard — Undo available in Voice Studio.`);
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    applyPrefsWithUndo?.('Setup Wizard Revert', undoSnapshot.previous, summary.patch);
    const n = undoSnapshot.count;
    setUndoSnapshot(null);
    setAppliedInfo(null);
    setStatusNote?.(`Reverted ${n} setting${n === 1 ? '' : 's'} from Voice Setup Wizard.`);
  };

  const handleCopyDiscordMic = () => {
    const label = discordReadiness?.expectedDevice || 'CABLE Output (VB-Audio Virtual Cable)';
    navigator.clipboard?.writeText?.(label).then(() => {
      setCopiedMic(true);
      window.setTimeout(() => setCopiedMic(false), 1800);
    }).catch(() => {});
  };

  const measurePct = calibStep === 'quiet'
    ? Math.max(0.08, (3 - calibSecondsLeft) / 6)
    : calibStep === 'speech'
      ? Math.max(0.55, (6 - calibSecondsLeft) / 6)
      : 1;

  return (
    <StudioDialog
      isOpen={isOpen}
      onClose={handleClose}
      labelledBy="voice-setup-wizard-title"
      maxWidthClass="max-w-2xl"
    >
      <div className="max-h-[90vh] flex flex-col overflow-hidden">
        {/* Top GPU-composited progress hairline */}
        <div className={`h-[3px] w-full shrink-0 ${isLight ? 'bg-slate-200' : 'bg-white/[0.08]'}`}>
          <div
            className={`h-full w-full origin-left transition-transform duration-300 ${appliedInfo ? 'bg-emerald-400' : 'bg-[var(--th-accent)]'}`}
            style={{ transform: `scaleX(${progressScale.toFixed(4)})` }}
          />
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-0.5 min-w-0">
              <h2 id="voice-setup-wizard-title" className="text-[16px] font-semibold tracking-tight flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
                60-Second Voice Setup Wizard
              </h2>
              <p className="text-[12.5px]" style={mutedStyle}>
                Dial in your microphone, room noise gate, playback leak shield, and Eco savings in four quick steps.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close Voice Setup Wizard"
              className="p-1.5 rounded-lg border border-transparent hover:border-white/15 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Interactive Progress Stepper */}
          <nav aria-label="Setup wizard steps" className="grid grid-cols-4 gap-1.5">
            {VOICE_SETUP_STEPS.map((s, idx) => {
              const isCurrent = idx === stepIdx;
              const isPast = idx < stepIdx || Boolean(appliedInfo);
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={isMeasuring}
                  onClick={() => setStepIdx(idx)}
                  className={`rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                    isCurrent
                      ? 'border-[var(--th-accent)] bg-[var(--th-accent)]/12'
                      : isPast
                        ? 'border-emerald-400/35 bg-emerald-500/10'
                        : wellCls
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                    <span className={`font-mono tabular-nums ${isCurrent ? 'text-[var(--th-accent)]' : isPast ? 'text-emerald-400' : ''}`} style={!isCurrent && !isPast ? mutedStyle : undefined}>
                      {isPast && !isCurrent ? <CheckCircle2 className="w-3.5 h-3.5 inline" aria-hidden="true" /> : `${s.num}.`}
                    </span>
                    <span className="truncate">{s.label}</span>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* STEP 1: Mic & Room Preset */}
          {curStep.id === 'mic' && (
            <div className="space-y-3">
              <div className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] ${wellCls}`}>
                <div className="min-w-0">
                  <span className="block text-[10.5px] uppercase tracking-wider font-semibold" style={mutedStyle}>Active Microphone</span>
                  <span className="font-semibold truncate block">{activeMicLabel || 'No named microphone detected yet'}</span>
                </div>
                <button
                  type="button"
                  disabled={isScanningDevices}
                  onClick={() => refreshDevices?.({ unlockLabels: true })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer shrink-0 ${wellCls}`}
                >
                  <RefreshCw className={`w-3 h-3 ${isScanningDevices ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {isScanningDevices ? 'Scanning...' : 'Re-Scan Mics'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2" role="radiogroup" aria-label="Select microphone and room profile">
                {MIC_SETUP_PRESETS.map((preset) => {
                  const selected = preset.id === selectedPresetId;
                  const isRec = preset.id === recommendation.presetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setSelectedPresetId(preset.id);
                        setApplyPresetStep(true);
                      }}
                      className={`text-left rounded-lg border p-2.5 space-y-1 cursor-pointer transition-colors ${
                        selected
                          ? 'border-[var(--th-accent)] bg-[var(--th-accent)]/12'
                          : `${wellCls} hover:border-[var(--th-accent)]/40`
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[12px] font-semibold truncate">{preset.name}</span>
                        <span className={`text-[10px] font-semibold shrink-0 ${isRec ? 'text-[var(--th-accent)]' : ''}`} style={!isRec ? mutedStyle : undefined}>
                          {isRec ? 'Match' : preset.shortTag}
                        </span>
                      </div>
                      <p className="text-[11px] leading-snug line-clamp-2" style={mutedStyle}>{preset.bestFor}</p>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11.5px]" style={mutedStyle}>
                Suggested: <strong>{getMicPresetById(recommendation.presetId).name}</strong> — {recommendation.reason}
              </p>
            </div>
          )}

          {/* STEP 2: Optional 6s Auto-Tune */}
          {curStep.id === 'tune' && (
            <div className="space-y-3">
              {isActive && muted && (
                <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 flex items-center gap-2 text-[12px] text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Unmute your mic in Voice Studio before measuring so Auto-Tune can hear your voice.</span>
                </div>
              )}
              {tuneError && (
                <div className="rounded-lg border border-red-400/40 bg-red-500/10 p-3 text-[12px] text-red-300">{tuneError}</div>
              )}

              {isMeasuring ? (
                <div className={`rounded-lg border p-4 space-y-3 ${wellCls}`}>
                  <div className="flex items-center justify-between text-[13px] font-semibold">
                    <span className="flex items-center gap-2">
                      {calibStep === 'quiet'
                        ? <><VolumeX className="w-4 h-4 text-[var(--th-accent)]" aria-hidden="true" /> Step 1 of 2 — Stay quiet…</>
                        : <><Mic className="w-4 h-4 text-emerald-400" aria-hidden="true" /> Step 2 of 2 — Speak normally…</>}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[var(--th-accent)]">{calibSecondsLeft}s</span>
                  </div>
                  <div className={`h-2 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
                    <div
                      className={`h-full origin-left transition-transform duration-300 ${calibStep === 'speech' ? 'bg-emerald-400' : 'bg-[var(--th-accent)]'}`}
                      style={{ transform: `scaleX(${measurePct.toFixed(4)})` }}
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums" style={mutedStyle}>
                      <span>Live Raw Mic Level</span>
                      <span>{Math.round(inputDb)} dB</span>
                    </div>
                    <div className={`h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
                      <div className="h-full bg-slate-400 origin-left transition-transform duration-75" style={{ transform: `scaleX(${meterPct(inputDb) / 100})` }} />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button type="button" onClick={cancelCalibration} className={`px-3 py-1 rounded-md border text-[11.5px] font-semibold cursor-pointer ${wellCls}`}>
                      Cancel Measurement
                    </button>
                  </div>
                </div>
              ) : (
                <div className={`rounded-lg border p-4 space-y-3 ${wellCls}`}>
                  <div className="space-y-1">
                    <div className="text-[13px] font-semibold">Optional 6-Second Room &amp; Voice Measurement</div>
                    <p className="text-[12px]" style={mutedStyle}>
                      Measure 3 seconds of quiet room tone and 3 seconds of normal speech to lock in your exact Noise Gate and Input Gain. You can also skip this step and use your preset defaults.
                    </p>
                  </div>
                  {calibration && calibStep === 'done' && (
                    <div className={`rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-mono tabular-nums ${
                      calibration.quality === 'ok'
                        ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300'
                        : 'border-amber-400/35 bg-amber-500/10 text-amber-300'
                    }`}>
                      <span>
                        {calibration.quality === 'ok'
                          ? `Measured: Gate ${calibration.recommendedGateDb} dB · Depth ${calibration.recommendedGateFloorDb} dB · Gain ${calibration.recommendedGainDb >= 0 ? '+' : ''}${calibration.recommendedGainDb} dB`
                          : calibration.warning}
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={startingMic || (isActive && muted)}
                    onClick={handleStartMeasure}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] font-semibold cursor-pointer disabled:opacity-50 bg-[var(--th-accent)] text-slate-950 hover:opacity-90"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    {startingMic ? 'Starting Mic…' : (isActive ? 'Run 6-Second Auto-Tune' : 'Start Studio & Measure')}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: Echo Shield & Eco UI Savings */}
          {curStep.id === 'shield' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="text-[12px] font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  Playback Leak Shield (Headsets, IEMs &amp; Speakers)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Echo Shield strength">
                  {LEAK_SHIELD_PRESETS.map((opt) => {
                    const selected = leakShieldId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          setLeakShieldId(opt.id);
                          setApplyShieldStep(true);
                        }}
                        className={`text-left rounded-lg border p-3 space-y-1 cursor-pointer transition-colors ${
                          selected
                            ? 'border-emerald-400 bg-emerald-500/12'
                            : `${wellCls} hover:border-emerald-400/40`
                        }`}
                      >
                        <div className="text-[12.5px] font-semibold">{opt.label}</div>
                        <p className="text-[11px] leading-snug" style={mutedStyle}>{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className={`rounded-lg border p-3 flex items-start gap-2.5 cursor-pointer ${wellCls}`}>
                <input
                  type="checkbox"
                  checked={ecoOptimize}
                  onChange={(e) => setEcoOptimize(e.target.checked)}
                  className="accent-emerald-400 mt-0.5 cursor-pointer"
                />
                <div className="space-y-0.5 text-[12px]">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Leaf className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    Enable Eco UI Savings (Recommended for Gaming)
                  </span>
                  <p className="text-[11.5px]" style={mutedStyle}>
                    Hides the 15 Hz live waterfall and uses Gaming Smooth 20 ms buffering to keep CPU, RAM &amp; VRAM ultra-low. Zero-Leak Shield and RNNoise remain at full strength.
                  </p>
                </div>
              </label>
            </div>
          )}

          {/* STEP 4: Review & Apply Summary */}
          {curStep.id === 'summary' && (
            <div className="space-y-3">
              {appliedInfo ? (
                <div className={`rounded-lg border p-4 space-y-3 ${isLight ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-[14px] font-semibold flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        Voice Studio setup applied ({appliedInfo.count} setting{appliedInfo.count === 1 ? '' : 's'})
                      </div>
                      <p className="text-[12px] opacity-90">
                        In Discord → Voice &amp; Video, select your cleaned virtual mic and turn Discord Krisp Off to prevent double suppression.
                      </p>
                    </div>
                    {undoSnapshot && (
                      <button
                        type="button"
                        id="voice-setup-wizard-undo-btn"
                        onClick={handleUndo}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-400/50 text-[11px] font-semibold cursor-pointer shrink-0 hover:opacity-85"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Undo
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-400/30 bg-black/15 px-3 py-2 text-[11.5px]">
                    <span className="font-mono truncate">{discordReadiness?.expectedDevice || 'CABLE Output (VB-Audio Virtual Cable)'}</span>
                    <button
                      type="button"
                      onClick={handleCopyDiscordMic}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-400/40 text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      {copiedMic ? <Check className="w-3 h-3" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                      {copiedMic ? 'Copied' : 'Copy Mic Name'}
                    </button>
                  </div>
                </div>
              ) : summary.changedCount === 0 ? (
                <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-4 text-[12.5px] text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Your current Voice Studio settings already match every choice in this wizard.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-[12px] font-semibold">
                    Previewing {summary.changedCount} change{summary.changedCount === 1 ? '' : 's'} before applying
                  </div>
                  <div className={`rounded-lg border overflow-hidden ${wellCls}`}>
                    <div className="max-h-60 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-[11.5px]">
                        <thead className={`sticky top-0 text-[10px] uppercase tracking-wider border-b ${isLight ? 'bg-slate-100 border-slate-200 text-slate-600' : 'bg-[#161a22] border-white/[0.08] text-slate-400'}`}>
                          <tr>
                            <th className="py-2 pl-3 pr-2 font-semibold">Setting</th>
                            <th className="py-2 px-2 font-semibold">Source</th>
                            <th className="py-2 px-2 font-semibold text-right">Current</th>
                            <th className="py-2 px-1 w-5"><span className="sr-only">to</span></th>
                            <th className="py-2 pl-2 pr-3 font-semibold text-right">New</th>
                          </tr>
                        </thead>
                        <tbody>
                          {summary.diffRows.map((row) => (
                            <tr key={row.key} className={`border-b last:border-b-0 ${rowBorderCls}`}>
                              <td className="py-2 pl-3 pr-2 font-medium">{row.label}</td>
                              <td className="py-2 px-2 text-[10.5px]" style={mutedStyle}>{row.source}</td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap" style={mutedStyle}>{row.currentFormatted}</td>
                              <td className="py-2 px-1 text-center"><ArrowRight className="w-3 h-3 inline opacity-45" aria-hidden="true" /></td>
                              <td className="py-2 pl-2 pr-3 text-right font-mono tabular-nums whitespace-nowrap font-semibold text-[var(--th-accent)]">{row.nextFormatted}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Footer Navigation */}
          <div className={`flex flex-wrap items-center justify-between gap-2 pt-3 border-t ${rowBorderCls}`}>
            <button
              type="button"
              disabled={stepIdx === 0 || isMeasuring}
              onClick={() => setStepIdx((prev) => Math.max(0, prev - 1))}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-[12px] font-semibold cursor-pointer disabled:opacity-40 ${wellCls}`}
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back
            </button>

            <div className="flex items-center gap-2">
              {curStep.id !== 'summary' && (
                <button
                  type="button"
                  onClick={handleSkipCurrent}
                  className={`px-3 py-2 rounded-lg border text-[12px] font-semibold cursor-pointer ${wellCls}`}
                >
                  Skip
                </button>
              )}

              {curStep.id === 'summary' ? (
                appliedInfo ? (
                  <button
                    type="button"
                    onClick={handleClose}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] font-semibold cursor-pointer bg-[var(--th-accent)] text-slate-950 hover:opacity-90"
                  >
                    Done
                  </button>
                ) : (
                  <button
                    type="button"
                    id="voice-setup-wizard-apply-btn"
                    disabled={summary.changedCount === 0}
                    onClick={handleApply}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] font-semibold cursor-pointer disabled:opacity-45 bg-[var(--th-accent)] text-slate-950 hover:opacity-90"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Apply Setup{summary.changedCount > 0 ? ` (${summary.changedCount})` : ''}
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={isMeasuring}
                  onClick={handleNext}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] font-semibold cursor-pointer disabled:opacity-45 bg-[var(--th-accent)] text-slate-950 hover:opacity-90"
                >
                  Next
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </StudioDialog>
  );
}
