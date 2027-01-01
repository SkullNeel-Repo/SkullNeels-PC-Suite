import { useEffect, useState, useRef } from 'react';
import {
  X,
  Sliders,
  Mic,
  VolumeX,
  CheckCircle2,
  AlertTriangle,
  Play,
  RotateCcw,
  Copy,
  Check
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import StudioDialog from './StudioDialog';
import { DEFAULT_VOICE_PREFS } from '../../utils/voiceDspMath.mjs';

function formatGain(val) {
  const n = Number(val) || 0;
  return `${n >= 0 ? '+' : ''}${n.toFixed(1)} dB`;
}

function gateFloorLabel(db) {
  const v = Number(db);
  if (v <= -40) return `Deep (${v} dB)`;
  if (v <= -26) return `Tight (${v} dB)`;
  return `Soft (${v} dB)`;
}

function meterPct(db) {
  const clamped = Math.max(-90, Math.min(0, Number(db) || -90));
  return Math.round(((clamped + 90) / 90) * 100);
}

export default function AutoTuneWizardModal({ isOpen, onClose }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const {
    prefs,
    isActive,
    muted,
    inputDb,
    errorNote,
    startSession,
    calibStep,
    calibSecondsLeft,
    calibration,
    runTwoStepCalibration,
    cancelCalibration,
    applyCalibration,
    applyPrefsWithUndo
  } = useVoiceStudio();

  const [applyGate, setApplyGate] = useState(true);
  const [applyDepth, setApplyDepth] = useState(true);
  const [applyGain, setApplyGain] = useState(true);
  const [startingAndRunning, setStartingAndRunning] = useState(false);
  const [startError, setStartError] = useState('');
  const [copiedDiscord, setCopiedDiscord] = useState(false);
  const [appliedBanner, setAppliedBanner] = useState(false);
  const pendingAutoStartRef = useRef(false);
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

  const wellCls = isLight
    ? 'bg-slate-50 border-slate-200'
    : 'bg-white/[0.03] border-white/[0.08]';
  const mutedStyle = { color: isLight ? '#475569' : 'var(--text-muted)' };

  // Reset transient flags on open
  useEffect(() => {
    if (!isOpen) return;
    setStartError('');
    setAppliedBanner(false);
    setApplyGate(true);
    setApplyDepth(true);
    setApplyGain(true);
  }, [isOpen]);

  // If user clicked Start Studio & Auto-Tune, wait until session is active then launch calibration
  useEffect(() => {
    if (isOpen && pendingAutoStartRef.current && isActive && calibStep !== 'quiet' && calibStep !== 'speech') {
      pendingAutoStartRef.current = false;
      clearStartTimer();
      setStartingAndRunning(false);
      runTwoStepCalibration();
    }
  }, [isOpen, isActive, calibStep, runTwoStepCalibration]);

  // Surface host / mic start errors immediately instead of hanging on the start timer
  useEffect(() => {
    if (isOpen && pendingAutoStartRef.current && errorNote) {
      pendingAutoStartRef.current = false;
      clearStartTimer();
      setStartingAndRunning(false);
      setStartError(errorNote);
    }
  }, [isOpen, errorNote]);

  // Cancel any in-progress measurement only when THIS modal transitions from open -> closed
  // (never while already closed, otherwise this sibling modal kills VoiceSetupWizardModal's Auto-Tune).
  useEffect(() => {
    if (wasOpenRef.current && !isOpen) {
      pendingAutoStartRef.current = false;
      clearStartTimer();
      if (calibStepRef.current === 'quiet' || calibStepRef.current === 'speech') {
        cancelCalibration();
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, cancelCalibration]);

  useEffect(() => () => clearStartTimer(), []);

  const handleClose = () => {
    pendingAutoStartRef.current = false;
    clearStartTimer();
    setStartingAndRunning(false);
    if (calibStep === 'quiet' || calibStep === 'speech') cancelCalibration();
    onClose?.();
  };

  const handleStart = async () => {
    setStartError('');
    setAppliedBanner(false);
    clearStartTimer();
    if (isActive) {
      runTwoStepCalibration();
      return;
    }
    try {
      setStartingAndRunning(true);
      pendingAutoStartRef.current = true;
      const res = await startSession?.();
      if (res && res.ok === false) {
        pendingAutoStartRef.current = false;
        setStartingAndRunning(false);
        setStartError(res.error || 'Could not start microphone capture.');
        return;
      }
      // Safety fallback in case preview/headless host resolves without flipping isActive immediately
      startTimerRef.current = window.setTimeout(() => {
        startTimerRef.current = 0;
        if (pendingAutoStartRef.current) {
          pendingAutoStartRef.current = false;
          setStartingAndRunning(false);
          setStartError('Microphone did not start in time — check Windows mic permissions or your selected Input Mic.');
        }
      }, 4500);
    } catch (err) {
      pendingAutoStartRef.current = false;
      clearStartTimer();
      setStartingAndRunning(false);
      setStartError(err?.message || 'Could not start microphone capture.');
    }
  };

  const handleApply = () => {
    if (!calibration) return;
    const patch = {};
    if (applyGate) {
      patch.noiseGateOn = true;
      patch.gateThresholdDb = calibration.recommendedGateDb;
    }
    if (applyDepth && Number.isFinite(calibration.recommendedGateFloorDb)) {
      patch.noiseGateOn = true;
      patch.gateFloorDb = calibration.recommendedGateFloorDb;
    }
    if (applyGain) {
      patch.inputGainDb = calibration.recommendedGainDb;
    }
    if (Object.keys(patch).length > 0) {
      if (typeof applyPrefsWithUndo === 'function') {
        const prev = {};
        for (const k of Object.keys(patch)) prev[k] = prefs[k];
        applyPrefsWithUndo('Auto-Tune', patch, prev);
      } else {
        applyCalibration({ applyGate, applyDepth, applyGain });
      }
    }
    setAppliedBanner(true);
  };

  const handleCopyDiscordDb = () => {
    if (!calibration) return;
    const text = `${calibration.discordSensitivityDb} dB`;
    navigator.clipboard?.writeText?.(text).then(() => {
      setCopiedDiscord(true);
      window.setTimeout(() => setCopiedDiscord(false), 1800);
    }).catch(() => {});
  };

  if (!isOpen) return null;

  const isMeasuring = calibStep === 'quiet' || calibStep === 'speech';
  const showPreview = calibStep === 'done' && Boolean(calibration);
  const progressPct = calibStep === 'quiet'
    ? Math.max(8, Math.round(((3 - calibSecondsLeft) / 6) * 100))
    : calibStep === 'speech'
      ? Math.max(55, Math.round(((6 - calibSecondsLeft) / 6) * 100))
      : calibStep === 'done'
        ? 100
        : 0;

  const canApply = showPreview
    && calibration.quality !== 'empty'
    && calibration.quality !== 'low_signal'
    && (applyGate || applyDepth || applyGain);

  const curGateDb = prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb;
  const curDepthDb = prefs.gateFloorDb ?? DEFAULT_VOICE_PREFS.gateFloorDb;
  const curGainDb = prefs.inputGainDb ?? DEFAULT_VOICE_PREFS.inputGainDb;

  return (
    <StudioDialog
      isOpen={isOpen}
      onClose={handleClose}
      labelledBy="auto-tune-wizard-title"
      maxWidthClass="max-w-xl"
    >
      <div className="p-5 space-y-4 max-h-[88vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <h2 id="auto-tune-wizard-title" className="text-[16px] font-semibold tracking-tight flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
              Guided Gate &amp; Gain Auto-Tune
            </h2>
            <p className="text-[12.5px]" style={mutedStyle}>
              Measures 3 seconds of room noise and 3 seconds of normal speech, then previews optimal settings before applying.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close Auto-Tune Wizard"
            className="p-1.5 rounded-lg border border-transparent hover:border-white/15 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Muted mic alert */}
        {isActive && muted && (
          <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 flex items-center gap-2.5 text-[12px] text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Your microphone is currently muted in Voice Studio. Unmute before measuring so Auto-Tune can hear your voice.</span>
          </div>
        )}

        {startError && (
          <div className="rounded-lg border border-red-400/40 bg-red-500/10 p-3 text-[12px] text-red-300">
            {startError}
          </div>
        )}

        {/* Phase 1: Idle / Ready */}
        {!isMeasuring && !showPreview && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className={`rounded-lg border p-3 space-y-1 ${wellCls}`}>
                <div className="flex items-center gap-1.5 text-[12px] font-semibold">
                  <VolumeX className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                  Step 1 · 3s Quiet Room
                </div>
                <p className="text-[11.5px]" style={mutedStyle}>
                  Stay silent and let your PC fan, AC, or keyboard noise play normally so we map your true noise floor.
                </p>
              </div>
              <div className={`rounded-lg border p-3 space-y-1 ${wellCls}`}>
                <div className="flex items-center gap-1.5 text-[12px] font-semibold">
                  <Mic className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  Step 2 · 3s Normal Voice
                </div>
                <p className="text-[11.5px]" style={mutedStyle}>
                  Say a normal sentence at your typical Discord volume so gain targets −12 dBFS with zero clipping.
                </p>
              </div>
            </div>

            <div className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-mono tabular-nums ${wellCls}`}>
              <span style={mutedStyle}>Current baseline:</span>
              <span>
                Gate <strong>{curGateDb} dB</strong> · Depth <strong>{gateFloorLabel(curDepthDb)}</strong> · Gain <strong>{formatGain(curGainDb)}</strong>
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className={`px-3.5 py-2 rounded-lg border text-[12px] font-semibold cursor-pointer ${wellCls}`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={startingAndRunning || (isActive && muted)}
                onClick={handleStart}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] font-semibold cursor-pointer disabled:opacity-50 bg-[var(--th-accent)] text-slate-950 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)]"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {startingAndRunning
                  ? 'Starting Mic…'
                  : (isActive ? 'Start 6-Second Auto-Tune' : 'Start Studio & Auto-Tune')}
              </button>
            </div>
          </div>
        )}

        {/* Phase 2: Measuring (quiet -> speech) */}
        {isMeasuring && (
          <div className={`rounded-lg border p-4 space-y-3.5 ${wellCls}`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold">
                {calibStep === 'quiet' ? (
                  <>
                    <VolumeX className="w-4 h-4 text-[var(--th-accent)]" aria-hidden="true" />
                    Step 1 of 2 — Stay quiet…
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    Step 2 of 2 — Speak normally now…
                  </>
                )}
              </div>
              <span className="font-mono tabular-nums text-[15px] font-bold text-[var(--th-accent)]">
                {calibSecondsLeft}s
              </span>
            </div>

            <div className={`h-2 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
              <div
                className={`h-full transition-transform duration-300 origin-left ${calibStep === 'speech' ? 'bg-emerald-400' : 'bg-[var(--th-accent)]'}`}
                style={{ transform: `scaleX(${Math.max(0.05, Math.min(1, progressPct / 100))})` }}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums" style={mutedStyle}>
                <span>Live Raw Mic Level</span>
                <span>{Math.round(inputDb)} dB</span>
              </div>
              <div className={`h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
                <div
                  className="h-full bg-slate-400 transition-transform duration-75 origin-left"
                  style={{ transform: `scaleX(${meterPct(inputDb) / 100})` }}
                />
              </div>
            </div>

            <p className="text-[11.5px]" style={mutedStyle}>
              {calibStep === 'quiet'
                ? 'Measuring ambient background noise (fans, AC, room tone). Keep hands off your keyboard.'
                : 'Read aloud: “Testing my microphone level for clear Discord voice chat.”'}
            </p>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={cancelCalibration}
                className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer ${wellCls}`}
              >
                Cancel Measurement
              </button>
            </div>
          </div>
        )}

        {/* Phase 3: Preview & Apply */}
        {showPreview && (
          <div className="space-y-3">
            {/* Quality / status banner */}
            {calibration.quality === 'ok' ? (
              <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 p-3 flex items-start gap-2.5 text-[12px] text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="font-semibold">
                    {appliedBanner ? 'Recommended settings applied!' : 'Auto-Tune preview ready'}
                  </div>
                  <p className="opacity-90">
                    {calibration.rating} · {calibration.voiceLevelRating}. Review changes below before applying.
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 flex items-start gap-2.5 text-[12px] text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="font-semibold">
                    {calibration.quality === 'low_snr' ? 'Low voice-to-noise separation' : 'Could not detect clear speech'}
                  </div>
                  <p className="opacity-90">{calibration.warning}</p>
                </div>
              </div>
            )}

            {/* Measured room summary */}
            <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
              <div className={`rounded-lg border p-2.5 ${wellCls}`}>
                <div className="text-[10px] font-sans uppercase tracking-wider" style={mutedStyle}>Noise Floor</div>
                <div className="text-[14px] font-bold">{calibration.noiseFloorDb} dB</div>
              </div>
              <div className={`rounded-lg border p-2.5 ${wellCls}`}>
                <div className="text-[10px] font-sans uppercase tracking-wider" style={mutedStyle}>Speech Peak</div>
                <div className="text-[14px] font-bold">{calibration.speechPeakDb} dB</div>
              </div>
              <div className={`rounded-lg border p-2.5 ${wellCls}`}>
                <div className="text-[10px] font-sans uppercase tracking-wider" style={mutedStyle}>Signal / Noise</div>
                <div className={`text-[14px] font-bold ${calibration.snrDb >= 20 ? 'text-emerald-400' : (calibration.snrDb >= 10 ? 'text-amber-300' : 'text-red-300')}`}>
                  {calibration.snrDb} dB
                </div>
              </div>
            </div>

            {/* Preview diff with selective checkboxes */}
            <div className={`rounded-lg border divide-y ${wellCls} ${isLight ? 'divide-slate-200' : 'divide-white/[0.06]'}`}>
              <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer text-[12px]">
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={applyGate}
                    onChange={(e) => setApplyGate(e.target.checked)}
                    className="accent-[var(--th-accent)] cursor-pointer"
                  />
                  <span className="font-semibold">Noise Gate Threshold</span>
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  <span style={mutedStyle}>{curGateDb} dB</span>
                  <span className="mx-1.5 opacity-50">→</span>
                  <strong className="text-[var(--th-accent)]">{calibration.recommendedGateDb} dB</strong>
                </span>
              </label>

              <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer text-[12px]">
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={applyDepth}
                    onChange={(e) => setApplyDepth(e.target.checked)}
                    className="accent-[var(--th-accent)] cursor-pointer"
                  />
                  <span className="font-semibold">Noise Gate Depth</span>
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  <span style={mutedStyle}>{gateFloorLabel(curDepthDb)}</span>
                  <span className="mx-1.5 opacity-50">→</span>
                  <strong className="text-[var(--th-accent)]">
                    {calibration.recommendedGateFloorLabel} ({calibration.recommendedGateFloorDb} dB)
                  </strong>
                </span>
              </label>

              <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer text-[12px]">
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={applyGain}
                    onChange={(e) => setApplyGain(e.target.checked)}
                    className="accent-[var(--th-accent)] cursor-pointer"
                  />
                  <span className="font-semibold">Input Gain (Target −12 dBFS)</span>
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  <span style={mutedStyle}>{formatGain(curGainDb)}</span>
                  <span className="mx-1.5 opacity-50">→</span>
                  <strong className="text-[var(--th-accent)]">{formatGain(calibration.recommendedGainDb)}</strong>
                </span>
              </label>
            </div>

            {/* Discord Sensitivity helper */}
            <div className={`rounded-lg border px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] ${wellCls}`}>
              <span style={mutedStyle}>
                Optional Discord Input Sensitivity: <strong className={`font-mono ${isLight ? 'text-slate-900' : 'text-slate-200'}`}>{calibration.discordSensitivityDb} dB</strong>
              </span>
              <button
                type="button"
                onClick={handleCopyDiscordDb}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer hover:border-[var(--th-accent)]/50 ${isLight ? 'border-slate-300 text-slate-700' : 'border-white/15 text-slate-200'}`}
              >
                {copiedDiscord ? <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                {copiedDiscord ? 'Copied' : 'Copy'}
              </button>
            </div>

            {/* Footer actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleStart}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-[12px] font-semibold cursor-pointer ${wellCls}`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Re-Run
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className={`px-3.5 py-2 rounded-lg border text-[12px] font-semibold cursor-pointer ${wellCls}`}
                >
                  {appliedBanner ? 'Done' : 'Cancel'}
                </button>
                {!appliedBanner && (
                  <button
                    type="button"
                    disabled={!canApply}
                    onClick={handleApply}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] font-semibold cursor-pointer disabled:opacity-45 bg-[var(--th-accent)] text-slate-950 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Apply Selected
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </StudioDialog>
  );
}
