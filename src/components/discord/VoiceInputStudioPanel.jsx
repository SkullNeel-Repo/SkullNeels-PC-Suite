import { useState, useRef } from 'react';
import {
  Mic,
  MicOff,
  Square,
  Activity,
  ExternalLink,
  Radio,
  AlertTriangle,
  Zap,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  X,
  AudioWaveform,
  Keyboard,
  Sparkles,
  SlidersHorizontal,
  Play,
  Copy,
  CheckCircle2,
  ShieldCheck,
  Leaf,
  Headphones,
  RotateCcw
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import {
  isVirtualCableLabel,
  VOICE_FOCUS_MODES,
  LEAK_SHIELD_PRESETS,
  DEFAULT_VOICE_PREFS,
  MIN_GATE_THRESHOLD_DB,
  MAX_GATE_THRESHOLD_DB,
  computeAutoTuneHint,
  normalizeHumDetectedHz
} from '../../utils/voiceDspMath.mjs';
import {
  MIN_GAIN_DB,
  MAX_GAIN_DB,
  ENGINE_MODE_OPTIONS,
  getCleanVirtualBridgeOutputs,
  isVirtualLoopbackMicLabel,
  stripChromiumDevicePrefix
} from '../../utils/webGpuVoiceEngine.mjs';
import SafetyTierBadge from '../SafetyTierBadge';
import DiscordBridgeWizardModal from './DiscordBridgeWizardModal';
import VirtualBridgeInstallerCard from './VirtualBridgeInstallerCard';
import RawVsCleanedPlayer from './RawVsCleanedPlayer';
import DiscordReadinessValidatorCard from './DiscordReadinessValidatorCard';
import SpectrogramTestBench from './SpectrogramTestBench';
import VoiceStudioWalkthrough from './VoiceStudioWalkthrough';
import ProModeToneDrawer from './ProModeToneDrawer';
import LeakFinderModal from './LeakFinderModal';
import AutoTuneWizardModal from './AutoTuneWizardModal';
import SmartPresetModal from './SmartPresetModal';
import EcoOptimizerCard from './EcoOptimizerCard';
import VoiceSetupWizardModal from './VoiceSetupWizardModal';
import {
  computeEcoOptimizationPlan,
  formatEcoBadgeLabel
} from '../../utils/ecoOptimizer.mjs';

function getRouteBadgeClass(tone, isLight) {
  if (tone === 'emerald') return 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300';
  if (tone === 'accent') return 'border-[var(--th-accent)]/45 text-[var(--th-accent)]';
  if (tone === 'amber') return 'bg-amber-500/15 border-amber-400/35 text-amber-300';
  return isLight
    ? 'bg-slate-100 border-slate-300 text-slate-700'
    : 'bg-white/[0.06] border-white/15 text-slate-300';
}

function getStagePillClass(state, isLight) {
  if (state === 'active') return 'bg-emerald-500/14 border-emerald-400/35 text-emerald-300';
  if (state === 'ready') return 'border-[var(--th-accent)]/35 text-[var(--th-accent)]';
  if (state === 'needs_bridge' || state === 'bypassed') return 'bg-amber-500/12 border-amber-400/35 text-amber-300';
  return isLight
    ? 'bg-slate-100 border-slate-200 text-slate-500'
    : 'bg-white/[0.04] border-white/[0.08] text-slate-400';
}

function getStageDotClass(state) {
  if (state === 'active') return 'bg-emerald-400';
  if (state === 'ready') return 'bg-[var(--th-accent)]';
  if (state === 'needs_bridge' || state === 'bypassed') return 'bg-amber-400';
  return 'bg-slate-500';
}

function vendorBadgeSuffix(vendorPriority) {
  if (vendorPriority === 'nvidia_broadcast') return ' (Priority 1 · NVIDIA GPU)';
  if (vendorPriority === 'amd_noise_suppression') return ' (Priority 2 · AMD GPU)';
  if (vendorPriority === 'intel_ai_audio') return ' (Intel GPU)';
  return '';
}

export default function VoiceInputStudioPanel() {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const borderCls = isLight ? 'border-slate-200' : 'border-white/[0.08]';
  const cardCls = isLight ? 'chrono-plate bg-white border-slate-200' : 'chrono-plate border-white/[0.08]';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.08]';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.12] text-slate-100 hover:border-white/25 hover:bg-white/[0.08]';

  const {
    prefs,
    updatePrefs,
    setVoiceFocusMode,
    setEngineMode,
    applyPreset,
    prioritizedInputDevices,
    outputDevices,
    windowsEndpoints,
    isScanningDevices,
    micProbeState,
    micProbeResult,
    autoFindLiveMic,
    refreshDevices,
    selectMicrophone,
    engine,
    autoVoiceRoute,
    selectBridgeMode,
    autoStages,
    bridgeDiagnostics,
    humDetectedHz,
    gpuComputeTelemetry,
    leakCancelMode,
    leakShieldId,
    setLeakShieldMode,
    renderDevices,
    refreshRenderDevices,
    digitalLeakRisks,
    aecStatus,
    workletStats,
    ringHealth,
    resourceUsage,
    discordReadiness,
    validatingDiscord,
    validateDiscordVoice,
    isActive,
    muted,
    bypassAll,
    reconnectState,
    retryReconnect,
    toggleMute,
    toggleBypassAll,
    bridgeStatus,
    bridgeNote,
    voicemeeterRunning,
    launchVoicemeeter,
    bridgeLoopbackState,
    bridgeLoopbackResult,
    verifyBridgeLoopback,
    copySupportBundle,
    staleDeviceNotice,
    setStaleDeviceNotice,
    inputDb,
    outputDb,
    gateOpen,
    liveRateHz,
    sampleRateWarning,
    dismissSampleRateWarning,
    statusNote,
    setStatusNote,
    errorNote,
    setErrorNote,
    micPermissionDenied,
    setMicPermissionDenied,
    recalibrateHint,
    wizardOpen,
    setWizardOpen,
    startSession,
    stopSession,
    listenMode,
    setListenMode,
    recording,
    recordSideBySideSample,
    lastPrefUndo,
    undoLastPrefChange,
    dismissLastPrefUndo,
    hasModifiedDspDefaults,
    resetPrefsToDefaults,
    openMicPrivacy,
    openSoundSettings
  } = useVoiceStudio();

  const [diagOpen, setDiagOpen] = useState(false);
  const [step2Open, setStep2Open] = useState(false);
  const [leakFinderOpen, setLeakFinderOpen] = useState(false);
  const [bundleCopyState, setBundleCopyState] = useState('idle'); // 'idle' | 'copied' | 'error'
  const [bundleCopyErr, setBundleCopyErr] = useState('');

  const handleDiagCopyBundle = async () => {
    setBundleCopyErr('');
    const res = await copySupportBundle?.();
    if (res?.ok) {
      setBundleCopyState('copied');
      window.setTimeout(() => setBundleCopyState('idle'), 2000);
    } else {
      setBundleCopyState('error');
      setBundleCopyErr(res?.error || 'Could not copy redacted support bundle.');
    }
  };
  const [autoTuneOpen, setAutoTuneOpen] = useState(false);
  const [smartPresetOpen, setSmartPresetOpen] = useState(false);
  const [ecoOpen, setEcoOpen] = useState(false);
  const [setupWizardOpen, setSetupWizardOpen] = useState(false);
  const [copiedDiscordName, setCopiedDiscordName] = useState(false);
  const [showBridgeHelperInDiag, setShowBridgeHelperInDiag] = useState(false);

  const selectedInputObj = prioritizedInputDevices.find((d) => d.deviceId === prefs.selectedDeviceId);
  const activeMicLabel = stripChromiumDevicePrefix(selectedInputObj?.label || prefs.selectedDeviceLabel || '');

  const ecoPlan = computeEcoOptimizationPlan(prefs, {
    humDetectedHz: normalizeHumDetectedHz(humDetectedHz),
    gpuOffloadActive: Boolean(engine?.gpuOffloadActive),
    isActive: Boolean(isActive),
    inTray: Boolean(resourceUsage?.inTray)
  });

  const autoTuneHint = computeAutoTuneHint({
    isActive,
    muted,
    bypassAll,
    inputDb,
    gateThresholdDb: prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb,
    noiseGateOn: Boolean(prefs.noiseGateOn),
    recalibrateHint
  });

  const meterPct = (db) => Math.max(0, Math.min(100, Math.round(((db + 90) / 90) * 100)));
  const selectedOutObj = outputDevices.find((o) => o.deviceId === prefs.selectedOutputId);
  const outputIsVirtualCable = selectedOutObj ? isVirtualCableLabel(selectedOutObj.label) : false;
  const outputIsVoicemeeter = selectedOutObj ? /voicemeeter/i.test(String(selectedOutObj.label || '')) : false;
  const hasVendorGpuMic = prioritizedInputDevices.some(
    (d) => d.vendorPriority === 'nvidia_broadcast' || d.vendorPriority === 'amd_noise_suppression'
  );
  const glitchCount = workletStats ? workletStats.underruns + workletStats.overruns : 0;

  const bridgeSectionRef = useRef(null);
  const readinessSectionRef = useRef(null);
  const scrollToSection = (ref) => {
    try {
      ref?.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    } catch {}
  };

  return (
    <div className="space-y-3">
      <DiscordBridgeWizardModal isOpen={wizardOpen} onClose={() => setWizardOpen(false)} />
      <LeakFinderModal
        isOpen={leakFinderOpen}
        onClose={() => setLeakFinderOpen(false)}
        onOpenDiscordCheck={() => {
          setStep2Open(true);
          window.setTimeout(() => scrollToSection(readinessSectionRef), 60);
        }}
      />
      <AutoTuneWizardModal
        isOpen={autoTuneOpen}
        onClose={() => setAutoTuneOpen(false)}
      />
      <SmartPresetModal
        isOpen={smartPresetOpen}
        onClose={() => setSmartPresetOpen(false)}
        activeMicLabel={activeMicLabel}
      />
      <VoiceSetupWizardModal
        isOpen={setupWizardOpen}
        onClose={() => setSetupWizardOpen(false)}
        activeMicLabel={activeMicLabel}
      />

      {/* NVIDIA Broadcast-style 4-Step Guided Walkthrough */}
      <VoiceStudioWalkthrough
        onOpenSetupWizard={() => setSetupWizardOpen(true)}
        onJumpToBridge={() => {
          if (autoVoiceRoute.needsVirtualBridge) {
            scrollToSection(bridgeSectionRef);
          } else {
            setWizardOpen(true);
          }
        }}
        onJumpToReadiness={() => {
          setStep2Open(true);
          window.setTimeout(() => scrollToSection(readinessSectionRef), 60);
        }}
      />

      {/* Primary Step 1 Bar: Quick Setup + Basic Choices */}
      <section className={`rounded-2xl border p-4 space-y-3.5 ${cardCls}`} aria-label="Step 1 Quick Setup and Basic Choices">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="min-w-0 flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded-full bg-[var(--th-accent)] text-slate-950 text-[10.5px] font-bold uppercase tracking-wide whitespace-nowrap">
              Step 1
            </span>
            <h2 className="text-[15.5px] font-bold tracking-tight">Quick Setup &amp; Voice Studio</h2>
            <SafetyTierBadge
              entryId="voice_audio_hygiene"
              tier="safe_recommended"
              plainSummary="Auto-selects NVIDIA Broadcast or AMD Noise Suppression first, or runs phase-aligned 48 kHz RNNoise WASM inside an isolated hidden audio window. 100% anti-cheat safe."
              compact
            />
            <span
              title={autoVoiceRoute.summary}
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${getRouteBadgeClass(autoVoiceRoute.badgeTone, isLight)}`}
            >
              <Zap className="w-3 h-3" aria-hidden="true" />
              {autoVoiceRoute.shortLabel}
            </span>
            {resourceUsage && (
              <span
                title={`Total CPU ${resourceUsage.totalCpuPct}% · Audio Host ${resourceUsage.audioHostCpuPct}% / ${resourceUsage.audioHostRamMb} MB · UI ${resourceUsage.uiCpuPct}% / ${resourceUsage.uiRamMb} MB · Hidden host uses software compositing (0 dedicated VRAM)`}
                className={`text-[11px] font-mono tabular-nums whitespace-nowrap ${
                  resourceUsage.totalCpuPct <= (resourceUsage.inTray ? 3 : 8)
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }`}
              >
                {resourceUsage.totalCpuPct}% CPU · {resourceUsage.audioHostRamMb} MB RAM · 0 VRAM
              </span>
            )}
            <button
              type="button"
              id="voice-eco-optimizer-btn"
              aria-expanded={ecoOpen}
              aria-controls="voice-eco-optimizer-card"
              onClick={() => setEcoOpen((v) => !v)}
              title="Preview optional UI and DSP tweaks to reduce CPU/RAM usage while keeping Zero-Leak Shield and noise suppression at full strength"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                ecoPlan.optimizationCount === 0
                  ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-400'
                  : (ecoOpen ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300' : btnCls)
              }`}
            >
              <Leaf className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
              {formatEcoBadgeLabel(ecoPlan.optimizationCount)}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className={`inline-flex items-center gap-1 p-0.5 rounded-lg border ${wellCls}`} role="group" aria-label="Voice Studio setup helpers">
              <button
                type="button"
                onClick={() => setLeakFinderOpen(true)}
                title="Run instant audit and 3-second dual-band probe to find earphone/headset playback leak"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors hover:bg-white/[0.08]"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                Find Leak
              </button>
              <button
                type="button"
                id="voice-setup-wizard-chip"
                onClick={() => setSetupWizardOpen(true)}
                title="Launch guided 60-second Voice Setup Wizard"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors hover:bg-white/[0.08]"
              >
                <Radio className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                60s Setup Wizard
              </button>
              <button
                type="button"
                id="voice-reset-defaults-btn"
                disabled={!hasModifiedDspDefaults}
                onClick={() => resetPrefsToDefaults?.()}
                title={hasModifiedDspDefaults ? 'Revert all Voice Studio DSP settings to safe defaults (preserves your selected mic & output; Undo available)' : 'All Voice Studio DSP settings are already at defaults'}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors hover:bg-white/[0.08] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                Reset Defaults
              </button>
            </div>

            <button
              type="button"
              onClick={toggleBypassAll}
              aria-pressed={bypassAll}
              title="One-tap Raw vs Auto Studio comparison (Ctrl+Shift+B)"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                bypassAll
                  ? 'bg-amber-500/20 border-amber-400/45 text-amber-300'
                  : 'border-[var(--th-accent)]/45 text-[var(--th-accent)]'
              }`}
              style={!bypassAll ? { backgroundColor: 'color-mix(in srgb, var(--th-accent) 12%, transparent)' } : undefined}
            >
              <AudioWaveform className="w-3.5 h-3.5" aria-hidden="true" />
              {bypassAll ? 'Raw Mic' : 'Auto Studio'}
            </button>

            {isActive && (
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                title="Mute / Unmute (Ctrl+Shift+M)"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                  muted ? 'bg-amber-500/20 border-amber-400/40 text-amber-300' : btnCls
                }`}
              >
                {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {muted ? 'Muted' : 'Mute'}
              </button>
            )}

            <button
              type="button"
              onClick={isActive || reconnectState !== 'idle' ? stopSession : () => startSession()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                isActive || reconnectState !== 'idle'
                  ? (isLight ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-red-500 text-white hover:bg-red-600')
                  : 'bg-[var(--th-accent)] text-slate-950 hover:opacity-95'
              }`}
            >
              {isActive || reconnectState !== 'idle' ? <Square className="w-3 h-3 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
              {isActive ? 'Stop Studio' : reconnectState !== 'idle' ? 'Cancel Wait' : 'Start Auto Studio'}
            </button>
          </div>
        </div>

        <EcoOptimizerCard isOpen={ecoOpen} onClose={() => setEcoOpen(false)} />

        {staleDeviceNotice && (
          <div
            role="status"
            className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-200 flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" aria-hidden="true" />
              <span>{staleDeviceNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setStaleDeviceNotice?.('')}
              aria-label="Dismiss saved device notice"
              className="p-1 rounded-md hover:bg-amber-400/20 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Unified persistent Undo banner (survives closing Auto-Tune, Smart Preset, Eco, or Setup Wizard) */}
        {lastPrefUndo && (
          <div
            role="status"
            id="voice-unified-undo-banner"
            className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] ${isLight ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'}`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Applied <strong>{lastPrefUndo.label}</strong> ({lastPrefUndo.count} setting{lastPrefUndo.count === 1 ? '' : 's'}).
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                id="voice-unified-undo-btn"
                onClick={() => undoLastPrefChange?.()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-400/50 text-[11px] font-semibold cursor-pointer hover:opacity-85"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Undo
              </button>
              <button
                type="button"
                onClick={() => dismissLastPrefUndo?.()}
                aria-label="Dismiss undo banner"
                className="p-1 rounded-md hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Priority Mic Selector (Real Physical & GPU Mics ONLY — never Voicemeeter/CABLE outputs) */}
        {(() => {
          const namedMics = prioritizedInputDevices.filter((d) => Boolean(String(d?.label || '').trim()));
          const winPhysicalMics = (windowsEndpoints?.inputs || []).filter((n) => !isVirtualLoopbackMicLabel(n));
          const winFallbackMics = namedMics.length === 0 ? winPhysicalMics : [];
          const activeCleanRaw = stripChromiumDevicePrefix(prefs?.selectedDeviceLabel || '');
          const activePhysicalClean = activeCleanRaw && !isVirtualLoopbackMicLabel(activeCleanRaw) ? activeCleanRaw : '';

          // Build deduplicated Chromium hardware/GPU mic list (never Voicemeeter Out A1..A5 / B1..B3 loopback clutter)
          const filtered = namedMics.filter((d) => {
            if (d.deviceId === prefs.selectedDeviceId && !isVirtualLoopbackMicLabel(d.label)) return true;
            return !isVirtualLoopbackMicLabel(d.label);
          });
          const deduped = [];
          const seenLabels = new Map();
          for (const d of filtered) {
            const clean = stripChromiumDevicePrefix(d.label);
            const key = clean.toLowerCase();
            const isAlias = d.deviceId === 'default' || d.deviceId === 'communications';
            if (!seenLabels.has(key)) {
              seenLabels.set(key, deduped.length);
              deduped.push({ ...d, displayLabel: clean });
            } else if (!isAlias) {
              const prevIdx = seenLabels.get(key);
              const prev = deduped[prevIdx];
              if (prev && (prev.deviceId === 'default' || prev.deviceId === 'communications')) {
                deduped[prevIdx] = { ...d, displayLabel: clean };
              }
            }
          }

          return (
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <label htmlFor="auto-voice-mic-select" className="text-[12px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                  Input Mic
                </label>
                <select
                  id="auto-voice-mic-select"
                  value={prefs.selectedDeviceId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.startsWith('win:')) {
                      selectMicrophone('', false);
                      setStatusNote(`Windows sees "${val.slice(4)}". To switch hardware mics while browser labels are hidden, set it as Default in Windows Sound Settings.`);
                      return;
                    }
                    selectMicrophone(val, Boolean(val));
                  }}
                  className={`flex-1 min-w-0 px-3 py-2 rounded-xl border text-[12.5px] cursor-pointer focus:outline-none focus:border-[var(--th-accent)] ${wellCls}`}
                  style={{ color: isLight ? '#0f172a' : '#f1f5f9' }}
                >
                  {namedMics.length > 0 ? (
                    <>
                      <option value="">
                        Auto-Select Best GPU / Default Mic
                      </option>
                      {deduped.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.displayLabel}{vendorBadgeSuffix(d.vendorPriority)}
                        </option>
                      ))}
                    </>
                  ) : winFallbackMics.length > 0 ? (
                    <>
                      <option value="">
                        {activePhysicalClean
                          ? `Windows Default (${activePhysicalClean})`
                          : winFallbackMics.length === 1
                            ? winFallbackMics[0]
                            : 'Windows Default Physical Mic'}
                      </option>
                      {winFallbackMics.map((name) => (
                        <option key={`win:${name}`} value={`win:${name}`}>
                          {name} (Windows Detected)
                        </option>
                      ))}
                    </>
                  ) : (
                    <option value="">
                      {isActive && activePhysicalClean
                        ? `System Default (${activePhysicalClean})`
                        : 'System Default Physical Mic (set in Windows Sound)'}
                    </option>
                  )}
                </select>
                <div className="flex items-center gap-1.5 shrink-0">
                  {prefs.manualMicOverride && hasVendorGpuMic && (
                    <button
                      type="button"
                      onClick={() => {
                        updatePrefs({ manualMicOverride: false });
                        refreshDevices({ unlockLabels: true });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[var(--th-accent)]/40 text-[11.5px] font-semibold text-[var(--th-accent)] cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                      Auto-Pick GPU
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isScanningDevices}
                    onClick={() => refreshDevices({ unlockLabels: true })}
                    title="Re-scan microphones & virtual audio bridges"
                    className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-[11.5px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-60 ${btnCls}`}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isScanningDevices ? 'animate-spin' : ''}`} aria-hidden="true" />
                    {isScanningDevices ? 'Scanning...' : 'Re-Scan'}
                  </button>
                </div>
              </div>

              {/* Separate Output Mic / Virtual Bridge (what Discord should select as its Input Device) */}
              {autoVoiceRoute?.discordInputDevice && (
                <div className={`rounded-xl border px-3 py-2 text-[11.5px] space-y-1.5 ${wellCls}`}>
                  {/* Step 1 Inline Bridge Mode · Output Device Name · Discord Check Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {Array.isArray(autoVoiceRoute?.availableBridgeModes) && autoVoiceRoute.availableBridgeModes.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Detected bridge modes">
                          <span className="font-semibold shrink-0 mr-0.5" style={{ color: 'var(--text-muted)' }}>Bridge:</span>
                          {autoVoiceRoute.availableBridgeModes.map((m) => {
                            const isCurrent = m.kind === 'gpu_vendor'
                              ? (autoVoiceRoute.routeId === m.id || prefs.selectedDeviceId === m.deviceId)
                              : (autoVoiceRoute.bridgeOutputId === m.deviceId || prefs.selectedOutputId === m.deviceId);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                title={m.desc}
                                aria-pressed={isCurrent}
                                onClick={() => selectBridgeMode?.(m)}
                                className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                                  isCurrent
                                    ? 'border-[var(--th-accent)] text-[var(--th-accent)]'
                                    : btnCls
                                }`}
                                style={isCurrent ? { backgroundColor: 'color-mix(in srgb, var(--th-accent) 14%, transparent)' } : undefined}
                              >
                                {m.shortLabel || m.label}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md border text-[10.5px] font-semibold shrink-0" style={{ borderColor: 'var(--th-accent)', color: 'var(--th-accent)' }}>
                          Bridge: Needed
                        </span>
                      )}
                      <span className="font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                        Output Mic (Discord Input):
                      </span>
                      <span className="px-2 py-0.5 rounded-md border border-emerald-400/25 bg-emerald-500/10 font-mono text-[10.5px] text-emerald-300 truncate">
                        {autoVoiceRoute.discordInputDevice}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            navigator.clipboard?.writeText?.(autoVoiceRoute.discordInputDevice)?.catch?.(() => {});
                            setCopiedDiscordName(true);
                            setTimeout(() => setCopiedDiscordName(false), 1800);
                          } catch {}
                        }}
                        title="Copy exact Discord Input Device name"
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer ${btnCls}`}
                      >
                        {copiedDiscordName ? <CheckCircle2 className="w-3 h-3 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                        {copiedDiscordName ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={validatingDiscord}
                        onClick={() => validateDiscordVoice?.()}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                          discordReadiness?.overall === 'ready'
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                            : discordReadiness?.overall === 'needs_fix'
                              ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                              : btnCls
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                        {validatingDiscord ? 'Checking...' : `Discord Check (${discordReadiness?.passedCount ?? 0}/${discordReadiness?.totalCount ?? 5})`}
                      </button>
                      <button
                        type="button"
                        disabled={bridgeLoopbackState === 'testing'}
                        onClick={() => verifyBridgeLoopback?.()}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                          bridgeLoopbackState === 'pass'
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                            : bridgeLoopbackState === 'fail' || bridgeLoopbackState === 'missing'
                              ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                              : btnCls
                        }`}
                      >
                        <Activity className="w-3 h-3" aria-hidden="true" />
                        {bridgeLoopbackState === 'testing' ? 'Testing...' : 'Verify Bridge Loopback'}
                      </button>
                      {winFallbackMics.length > 0 && (
                        <button
                          type="button"
                          onClick={openSoundSettings}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--th-accent)] hover:underline cursor-pointer shrink-0"
                        >
                          Windows Sound
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {bridgeLoopbackState && bridgeLoopbackState !== 'idle' && (
                    <div className={`text-[11px] font-medium ${
                      bridgeLoopbackState === 'pass'
                        ? 'text-emerald-400'
                        : bridgeLoopbackState === 'testing'
                          ? ''
                          : 'text-amber-400'
                    }`} style={bridgeLoopbackState === 'testing' ? { color: 'var(--text-muted)' } : undefined}>
                      {bridgeLoopbackState === 'testing' && 'Testing loopback signal...'}
                      {bridgeLoopbackState === 'pass' && `PASS · ${typeof bridgeLoopbackResult?.peakDb === 'number' ? `${bridgeLoopbackResult.peakDb.toFixed(1)} dB` : 'signal ok'}`}
                      {bridgeLoopbackState === 'fail' && 'FAIL — check Voicemeeter B1 or use VB-CABLE'}
                      {bridgeLoopbackState === 'missing' && (bridgeLoopbackResult?.message || 'Paired Discord mic not found')}
                    </div>
                  )}

                  {outputIsVoicemeeter && voicemeeterRunning === false && (
                    <div className="rounded-lg border border-amber-400/40 bg-amber-500/12 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-300">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Voicemeeter Not Running — B1 won&apos;t send audio. Turn ON B1 on Virtual Input.</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => launchVoicemeeter?.()}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-300/50 bg-amber-400/20 text-[10.5px] font-semibold cursor-pointer hover:bg-amber-400/30 whitespace-nowrap"
                      >
                        <Play className="w-3 h-3" aria-hidden="true" />
                        Open Voicemeeter
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Hero Single-Control Gain Mixer + Minimal Raw vs Enhanced Meters & Waveform */}
        <div className={`rounded-xl border p-4 space-y-3.5 ${wellCls}`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[var(--th-accent)]" aria-hidden="true" />
              <label htmlFor="single-gain-slider" className="text-[13.5px] font-bold">
                Gain
              </label>
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Soft-knee −1.0 dBTP ceiling · everything else auto-managed
              </span>
            </div>
            <div className="flex items-center gap-2.5 font-mono tabular-nums">
              <span className="text-[18px] font-bold text-[var(--th-accent)]">
                {prefs.inputGainDb >= 0 ? '+' : ''}{prefs.inputGainDb.toFixed(1)} dB
              </span>
              {prefs.inputGainDb !== 0 && (
                <button
                  type="button"
                  onClick={() => updatePrefs({ inputGainDb: 0 })}
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-sans font-medium cursor-pointer ${btnCls}`}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <input
            id="single-gain-slider"
            type="range"
            min={MIN_GAIN_DB}
            max={MAX_GAIN_DB}
            step={0.5}
            value={prefs.inputGainDb}
            onChange={(e) => updatePrefs({ inputGainDb: Number(e.target.value) })}
            aria-label="Microphone Gain in decibels"
            className="w-full h-2 accent-[var(--th-accent)] cursor-pointer"
          />
          <div className="flex justify-between text-[10.5px] font-mono tabular-nums -mt-2" style={{ color: 'var(--text-muted)' }}>
            <span>−12 dB</span>
            <span>0 dB</span>
            <span>+18 dB</span>
          </div>

          {/* Adjustable Noise Gate Threshold Slider */}
          <div className={`pt-2.5 border-t space-y-1.5 ${isLight ? 'border-slate-200/80' : 'border-white/[0.06]'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.noiseGateOn)}
                    onChange={(e) => updatePrefs({ noiseGateOn: e.target.checked })}
                    className="accent-[var(--th-accent)] cursor-pointer"
                  />
                  Noise Gate
                </label>
                <button
                  type="button"
                  id="voice-auto-tune-btn"
                  onClick={() => setAutoTuneOpen(true)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)] ${btnCls} hover:border-[var(--th-accent)]/60 hover:text-[var(--th-accent)]`}
                  title="Measure 3s of room noise and 3s of speech, then preview recommended gate & gain settings"
                >
                  <SlidersHorizontal className="w-3 h-3 text-[var(--th-accent)]" aria-hidden="true" />
                  Auto-Tune
                </button>
                <button
                  type="button"
                  id="voice-smart-preset-btn"
                  onClick={() => setSmartPresetOpen(true)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)] ${btnCls} hover:border-[var(--th-accent)]/60 hover:text-[var(--th-accent)]`}
                  title="Pick a mic-type preset (IEM/Headset, USB Desk Mic, Mechanical Keyboard, Loud Room, Quiet Studio) and preview every setting change before applying"
                >
                  <Sparkles className="w-3 h-3 text-[var(--th-accent)]" aria-hidden="true" />
                  Smart Preset
                </button>
                <span className="text-[11px] truncate hidden lg:inline" style={{ color: 'var(--text-muted)' }}>
                  Cuts ambient room sounds below threshold
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono tabular-nums text-[12px]">
                {isActive && prefs.noiseGateOn && !muted && !bypassAll && (
                  <span className={`text-[10.5px] font-sans font-semibold ${gateOpen ? 'text-emerald-400' : 'text-amber-300'}`}>
                    {gateOpen ? 'Open' : 'Gated'}
                  </span>
                )}
                <span className={`font-bold ${prefs.noiseGateOn ? 'text-[var(--th-accent)]' : 'opacity-50'}`}>
                  {prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb} dB
                </span>
                {(prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb) !== DEFAULT_VOICE_PREFS.gateThresholdDb && (
                  <button
                    type="button"
                    onClick={() => updatePrefs({ gateThresholdDb: DEFAULT_VOICE_PREFS.gateThresholdDb })}
                    className={`px-2 py-0.5 rounded-md border text-[10.5px] font-sans font-medium cursor-pointer ${btnCls}`}
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
            <input
              id="noise-gate-threshold-slider"
              type="range"
              min={MIN_GATE_THRESHOLD_DB}
              max={MAX_GATE_THRESHOLD_DB}
              step={1}
              value={prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb}
              disabled={!prefs.noiseGateOn}
              onChange={(e) => updatePrefs({ gateThresholdDb: Number(e.target.value) })}
              aria-label="Noise gate threshold in decibels"
              className="w-full h-1.5 accent-[var(--th-accent)] cursor-pointer disabled:opacity-40"
            />
            <div className="relative flex justify-between text-[10px] font-mono tabular-nums -mt-1" style={{ color: 'var(--text-muted)' }}>
              <span>{MIN_GATE_THRESHOLD_DB} dB (Quiet room)</span>
              <span
                className="absolute top-0 -translate-x-1/2"
                style={{
                  left: `${((DEFAULT_VOICE_PREFS.gateThresholdDb - MIN_GATE_THRESHOLD_DB) / (MAX_GATE_THRESHOLD_DB - MIN_GATE_THRESHOLD_DB)) * 100}%`
                }}
              >
                {DEFAULT_VOICE_PREFS.gateThresholdDb} dB
              </span>
              <span>{MAX_GATE_THRESHOLD_DB} dB (Strict)</span>
            </div>
            {autoTuneHint && (
              <div className={`pt-0.5 flex flex-wrap items-center justify-between gap-2 text-[11px] ${autoTuneHint.tone === 'amber' ? 'text-amber-300' : 'text-[var(--th-accent)]'}`}>
                <span className="min-w-0">
                  <strong className="font-semibold">{autoTuneHint.label}:</strong>{' '}
                  <span className={isLight ? 'text-slate-600' : 'text-slate-300'}>{autoTuneHint.reason}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setAutoTuneOpen(true)}
                  className="font-semibold underline underline-offset-2 cursor-pointer shrink-0 hover:opacity-80"
                >
                  Run Auto-Tune
                </button>
              </div>
            )}
          </div>

          {/* Engine Mode Selector + Transparent / Broadcast Polish preset + Voice Focus */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Live voice engine mode">
              <span className="text-[11px] font-semibold mr-1" style={{ color: 'var(--text-muted)' }}>
                Engine
              </span>
              {ENGINE_MODE_OPTIONS.map((opt) => {
                const isGpuOpt = opt.id === 'gpu_driver';
                const gpuUnavailable = isGpuOpt && !autoVoiceRoute?.hasVendorGpuDriver;
                const selected = (prefs.engineMode || 'auto') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={gpuUnavailable}
                    title={gpuUnavailable ? 'No NVIDIA Broadcast, AMD Noise Suppression, or Intel AI Audio mic detected on this PC' : opt.desc}
                    aria-pressed={selected}
                    onClick={() => setEngineMode?.(opt.id)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                      gpuUnavailable
                        ? 'opacity-40 cursor-not-allowed border-white/10'
                        : selected
                          ? 'border-[var(--th-accent)]/60 text-[var(--th-accent)] cursor-pointer'
                          : `${btnCls} cursor-pointer`
                    }`}
                    style={selected && !gpuUnavailable ? { backgroundColor: 'color-mix(in srgb, var(--th-accent) 14%, transparent)' } : undefined}
                  >
                    {gpuUnavailable ? `${opt.label} (N/A)` : opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Tone profile">
              <span className="text-[11px] font-semibold mr-1" style={{ color: 'var(--text-muted)' }}>
                Tone
              </span>
              {[
                { id: 'original', label: 'Original' },
                { id: 'broadcast', label: 'Broadcast Polish' }
              ].map((t) => {
                const active = (prefs.presetId || 'original') === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyPreset?.(t.id)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'border-[var(--th-accent)]/60 text-[var(--th-accent)]'
                        : btnCls
                    }`}
                    style={active ? { backgroundColor: 'color-mix(in srgb, var(--th-accent) 14%, transparent)' } : undefined}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice Focus (RNNoise strength + tone preservation) & one-click Test My Mic (3s) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Voice Focus noise suppression strength">
              <span className="text-[11px] font-semibold mr-1" style={{ color: 'var(--text-muted)' }}>
                Voice Focus
              </span>
              {engine?.gpuOffloadActive ? (
                <span className="px-2 py-0.5 rounded-md border border-emerald-400/30 bg-emerald-500/10 text-[10.5px] font-semibold text-emerald-300">
                  GPU Driver Handling Denoising
                </span>
              ) : (
                VOICE_FOCUS_MODES.map((m) => {
                  const selected = (prefs.voiceFocusMode || 'balanced') === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={m.desc}
                      aria-pressed={selected}
                      onClick={() => setVoiceFocusMode?.(m.id)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                        selected
                          ? 'border-[var(--th-accent)]/60 text-[var(--th-accent)]'
                          : btnCls
                      }`}
                      style={selected ? { backgroundColor: 'color-mix(in srgb, var(--th-accent) 14%, transparent)' } : undefined}
                    >
                      {m.label}
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[11px]" style={{ borderColor: 'rgba(255,255,255,0.12)' }} role="group" aria-label="Echo Leak Shield mode">
                <span className="font-semibold px-1" style={{ color: 'var(--text-muted)' }}>Echo Shield</span>
                {LEAK_SHIELD_PRESETS.map((opt) => {
                  const active = (leakShieldId || 'zero_leak') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.desc}
                      aria-pressed={active}
                      onClick={() => setLeakShieldMode?.(opt.id)}
                      className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                {isActive && (prefs.loopbackAecOn !== false && prefs.loopbackAecMode !== 'off') && (
                  workletStats?.aecActive ? (
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono tabular-nums text-[10px] ${
                        (workletStats.aecRefDb ?? -90) <= -72
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                      title={`AEC3 130 ms Dual-Path · Ref: ${workletStats.aecRefDb ?? -90} dB · Delay: ${workletStats.aecDelayMs ?? 0} ms · Cut: ${workletStats.aecEchoCutDb ?? 0} dB · HF Cut: ${workletStats.hfLeakCutDb ?? 0} dB · NS Stage 2: ${workletStats.nsStageCutDb ?? 0} dB · Gate: ${workletStats.leakGateState || 'open'}${aecStatus?.deviceName ? ` · ${aecStatus.deviceName}` : ''}${aecStatus?.commDeviceName ? ` + ${aecStatus.commDeviceName}` : ''}`}
                    >
                      {(workletStats.aecRefDb ?? -90) <= -72
                        ? 'Ref Silent — wrong output?'
                        : `AEC3 · Ref ${Math.round(workletStats.aecRefDb)} dB · ${workletStats.aecDelayMs ?? 0} ms · Cut ${workletStats.aecEchoCutDb < -0.5 ? workletStats.aecEchoCutDb.toFixed(0) : '0'} dB${workletStats.hfLeakCutDb < -1 ? ` · HF ${workletStats.hfLeakCutDb.toFixed(0)} dB` : ''}${workletStats.nsStageCutDb < -1 ? ` · NS2 ${workletStats.nsStageCutDb.toFixed(0)} dB` : ''}${workletStats.leakGateState === 'sealed' ? ' · Sealed' : (workletStats.aecDoubleTalk ? ' · DT' : '')}`}
                    </span>
                  ) : aecStatus?.error ? (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px]" title={aecStatus.error}>
                      Loopback Off — try Browser AEC
                    </span>
                  ) : aecStatus?.starting ? (
                    <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Opening AEC…
                    </span>
                  ) : null
                )}
              </div>
              <label
                title="Browser-only Echo Cancellation fallback. Leave OFF on Windows Desktop when Loopback Echo Shield is active to avoid double-AEC pumping."
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer whitespace-nowrap ${btnCls}`}
              >
                <input
                  type="checkbox"
                  checked={Boolean(prefs.echoCancel)}
                  onChange={(e) => updatePrefs({ echoCancel: e.target.checked })}
                  className="accent-[var(--th-accent)] cursor-pointer"
                />
                Browser AEC
              </label>
            </div>
          </div>

          {/* Live Status, Engine Load & Auto-Find Live Mic */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums ${isActive && !muted && inputDb <= -88 ? 'text-amber-400' : (isActive && !muted && gateOpen ? 'text-emerald-400' : '')}`} style={!(isActive && !muted && (inputDb <= -88 || gateOpen)) ? { color: 'var(--text-muted)' } : undefined}>
              <Activity className="w-3 h-3" aria-hidden="true" />
              {isActive
                ? (muted
                  ? 'Muted'
                  : inputDb <= -88
                    ? 'No Signal (−90 dB)'
                    : bypassAll
                      ? 'Raw Monitor'
                      : gateOpen
                        ? 'Voice Active'
                        : 'Noise Floor')
                : 'Ready'}
              {isActive && workletStats && !bypassAll && inputDb > -88 && (
                <span style={{ color: 'var(--text-muted)' }}>
                  {' · '}{workletStats.resamplingActive ? `${(workletStats.nativeSampleRate / 1000).toFixed(1)}→48 kHz · ` : ''}Tone {workletStats.toneMatchPct}%{' · '}{glitchCount === 0 ? '0 glitches' : `${glitchCount} glitches`}
                </span>
              )}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {isActive && !muted && inputDb <= -88 && (
                <button
                  type="button"
                  disabled={micProbeState === 'probing'}
                  onClick={() => autoFindLiveMic?.()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-400/45 bg-amber-500/15 text-[10.5px] font-semibold text-amber-300 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3 h-3 ${micProbeState === 'probing' ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {micProbeState === 'probing' ? 'Checking Mics...' : 'Auto-Find Live Mic'}
                </button>
              )}

              {micProbeResult?.bestDevice && micProbeResult.bestDevice.deviceId !== prefs.selectedDeviceId && (
                <button
                  type="button"
                  onClick={() => selectMicrophone(micProbeResult.bestDevice.deviceId, true)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-400/45 bg-emerald-500/15 text-[10.5px] font-semibold text-emerald-300 cursor-pointer"
                >
                  Use {micProbeResult.bestDevice.label} ({micProbeResult.bestDevice.peakDb} dB)
                </button>
              )}

              <div
                role="meter"
                aria-label={`${gpuComputeTelemetry.engineLabel} compute load`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={gpuComputeTelemetry.meterPct}
                title={gpuComputeTelemetry.detail}
                className={`inline-flex items-center gap-2 px-2 py-0.5 rounded-md border text-[10.5px] font-mono tabular-nums ${
                  isLight ? 'bg-slate-100 border-slate-200 text-slate-700' : 'bg-white/[0.04] border-white/[0.08] text-slate-200'
                }`}
              >
                <Zap
                  className={`w-3 h-3 shrink-0 ${
                    gpuComputeTelemetry.tone === 'emerald'
                      ? 'text-emerald-400'
                      : gpuComputeTelemetry.tone === 'amber'
                        ? 'text-amber-400'
                        : gpuComputeTelemetry.tone === 'red'
                          ? 'text-red-400'
                          : gpuComputeTelemetry.tone === 'accent'
                            ? 'text-[var(--th-accent)]'
                            : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap font-semibold">{gpuComputeTelemetry.engineLabel}</span>
                <div className={`w-14 h-1.5 rounded-full overflow-hidden shrink-0 ${isLight ? 'bg-slate-300' : 'bg-white/10'}`}>
                  <div
                    className={`h-full transition-transform duration-150 origin-left ${
                      gpuComputeTelemetry.tone === 'red'
                        ? 'bg-red-400'
                        : gpuComputeTelemetry.tone === 'amber'
                          ? 'bg-amber-400'
                          : gpuComputeTelemetry.tone === 'emerald'
                            ? 'bg-emerald-400'
                            : gpuComputeTelemetry.tone === 'accent'
                              ? 'bg-[var(--th-accent)]'
                              : 'bg-slate-400/60'
                    }`}
                    style={{ transform: `scaleX(${Math.max(0, Math.min(1, gpuComputeTelemetry.meterPct / 100))})` }}
                  />
                </div>
                <span className="whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                  {gpuComputeTelemetry.readout}
                </span>
              </div>
            </div>
          </div>

          {/* Slim Raw vs Enhanced Level Meters (single monitor control lives in Raw vs Cleaned bar below) */}
          <div className="grid grid-cols-2 gap-3 text-[11px] font-mono tabular-nums pt-0.5">
            <div>
              <div className="flex justify-between mb-1">
                <span style={{ color: 'var(--text-muted)' }}>Raw Input</span>
                <span>{Math.round(inputDb)} dB</span>
              </div>
              <div className={`relative h-1.5 rounded-full overflow-visible ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
                <div className="h-full w-full rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-400 transition-transform duration-75 origin-left"
                    style={{ transform: `scaleX(${meterPct(inputDb) / 100})` }}
                  />
                </div>
                {prefs.noiseGateOn && (
                  <div
                    aria-hidden="true"
                    title={`Noise Gate Threshold: ${prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb} dB`}
                    className="absolute -top-0.5 bottom-0 w-0.5 h-2.5 rounded-full bg-[var(--th-accent)] -translate-x-1/2 pointer-events-none"
                    style={{ left: `${meterPct(prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb)}%` }}
                  />
                )}
              </div>
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span style={{ color: 'var(--text-muted)' }}>{bypassAll ? 'Bypassed' : 'Cleaned Output'}</span>
                <span>{Math.round(outputDb)} dB</span>
              </div>
              <div className={`h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
                <div
                  className={`h-full transition-transform duration-75 origin-left ${bypassAll ? 'bg-amber-400' : 'bg-[var(--th-accent)]'}`}
                  style={{ transform: `scaleX(${meterPct(outputDb) / 100})` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Read-Only Auto-Managed Status Strip */}
        <div className="flex flex-wrap items-center gap-2" aria-label="Automatic voice processing stages">
          {autoStages.map((stage) => (
            <span
              key={stage.id}
              title={stage.detail}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] font-semibold whitespace-nowrap ${getStagePillClass(stage.state, isLight)}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${getStageDotClass(stage.state)}`} aria-hidden="true" />
              {stage.label}
            </span>
          ))}
        </div>
      </section>

      {/* Slim Step 1 Quick Monitor & A/B Strip (keeps Step 1 calm while full A/B deck sits in Step 2) */}
      <div
        role="region"
        aria-label="Quick monitor and 5-second test strip"
        className={`rounded-xl border px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] ${cardCls}`}
      >
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick headphone monitor">
          <Headphones className="w-3.5 h-3.5 text-[var(--th-accent)] shrink-0 mr-0.5" aria-hidden="true" />
          <span className="font-semibold mr-1" style={{ color: 'var(--text-muted)' }}>Monitor</span>
          {[
            { id: 'off', label: 'Off' },
            { id: 'raw', label: 'Hear Raw' },
            { id: 'clean', label: 'Hear Cleaned' }
          ].map((m) => {
            const active = (listenMode || 'off') === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => setListenMode?.(m.id)}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                  active ? 'border-[var(--th-accent)]/60 bg-[var(--th-accent)]/15 text-[var(--th-accent)]' : btnCls
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          id="step1-quick-record-btn"
          onClick={async () => {
            setStep2Open(true);
            if (!isActive) {
              try {
                await startSession?.();
              } catch {}
            } else if (!recording) {
              recordSideBySideSample?.();
            }
            window.setTimeout(() => scrollToSection(readinessSectionRef), 120);
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${btnCls} hover:border-[var(--th-accent)]/60`}
        >
          <Play className="w-3 h-3 text-[var(--th-accent)]" aria-hidden="true" />
          {recording ? 'Recording 5s…' : 'Test 5s A/B'}
        </button>
      </div>

      {/* Promoted Step 1 Live Split Raw/Clean Spectrogram (collapsible to drop UI cost to ~0%) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => updatePrefs({ uiSpectrogramOpen: prefs.uiSpectrogramOpen === false })}
            className="text-[11px] font-medium hover:underline cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            {prefs.uiSpectrogramOpen === false ? 'Show live waterfall' : 'Hide waterfall (ultra-low CPU)'}
          </button>
        </div>
        {prefs.uiSpectrogramOpen !== false && (
          <SpectrogramTestBench />
        )}
      </div>

      {/* 1-Click VB-CABLE / Voicemeeter Virtual Bridge Installer Helper Card (fallback section when bridge missing) */}
      {autoVoiceRoute.needsVirtualBridge && (
        <div ref={bridgeSectionRef}>
          <VirtualBridgeInstallerCard />
        </div>
      )}

      {/* Step 2 — Pro Drawer & Studio Tools (collapsed by default so main view stays calm & lean) */}
      <section
        role="region"
        aria-label="Step 2 Advanced Tweaks"
        className={`rounded-2xl border overflow-hidden ${cardCls}`}
      >
        <button
          type="button"
          aria-expanded={step2Open}
          onClick={() => setStep2Open((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.03] transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            {step2Open ? <ChevronDown className="w-4 h-4 shrink-0 text-[var(--th-accent)]" /> : <ChevronRight className="w-4 h-4 shrink-0 opacity-70" />}
            <span className="text-[11px] font-semibold text-[var(--th-accent)] whitespace-nowrap">
              Step 2
            </span>
            <span className="text-[13.5px] font-bold">Pro Drawer &amp; Tools</span>
            {!step2Open && (
              <span className="text-[11.5px] truncate hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
                A/B Player · Reference Output · Leak Audit · Discord Check · Diagnostics
              </span>
            )}
          </div>
          <span className="text-[11px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
            {step2Open ? 'Hide' : 'Open'}
          </span>
        </button>

        {step2Open && (
          <div className={`px-4 pb-4 pt-3 border-t space-y-3 ${borderCls}`}>
            {/* Single Canonical Raw vs Cleaned Monitor, 5s A/B Player & Export Bar */}
            <RawVsCleanedPlayer />

            {/* WASAPI Loopback Reference Output Device & Digital Leak Guard */}
            <div className={`rounded-xl border p-3.5 space-y-2.5 ${wellCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[12.5px] font-bold">Echo Leak Shield — Reference Output Device</div>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Cancels Discord voices, browser YouTube playback, and game audio from this Windows output device using 100% user-mode WASAPI loopback (&lt;= 1% CPU).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => refreshRenderDevices?.()}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${btnCls}`}
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  Refresh Outputs
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="aec-loopback-device" className="text-[11.5px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                  Reference Output:
                </label>
                <select
                  id="aec-loopback-device"
                  value={prefs.loopbackDeviceId || ''}
                  onChange={(e) => updatePrefs({ loopbackDeviceId: e.target.value })}
                  className={`flex-1 min-w-[220px] rounded-lg border px-2.5 py-1.5 text-[12px] ${btnCls}`}
                >
                  <option value="">Auto-Track Windows Default Output (Recommended)</option>
                  {(renderDevices || []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}{d.isDefault && d.isDefaultComm ? ' (Default & Comm)' : d.isDefault ? ' (Default)' : d.isDefaultComm ? ' (Comm / Discord)' : ''}
                    </option>
                  ))}
                </select>
                {aecStatus?.dualCapture && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-400/35 bg-emerald-500/12 text-[10.5px] font-semibold text-emerald-300"
                    title={`Dual Capture active: ${aecStatus.deviceName || 'Default'} + ${aecStatus.commDeviceName || 'Comm'}`}
                  >
                    <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                    Dual Capture: {aecStatus.deviceName || 'eConsole'} + {aecStatus.commDeviceName || 'eCommunications'}
                  </span>
                )}
                {aecStatus?.error && (
                  <span className="text-[11px] text-amber-300">{aecStatus.error}</span>
                )}
              </div>
              {digitalLeakRisks?.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {digitalLeakRisks.map((r) => (
                    <div
                      key={r.id}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                        r.severity === 'critical'
                          ? 'border-red-400/40 bg-red-500/10 text-red-200'
                          : r.severity === 'warning'
                            ? 'border-amber-400/40 bg-amber-500/10 text-amber-200'
                            : 'border-white/10 bg-white/[0.03]'
                      }`}
                    >
                      <strong>{r.title}:</strong> {r.detail}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Optional Pro Mode Tone Drawer (collapsed by default) */}
            <ProModeToneDrawer />

            {/* One-Click Discord Voice Readiness Validator Card */}
            <div ref={readinessSectionRef}>
              <DiscordReadinessValidatorCard />
            </div>
          </div>
        )}
      </section>

      {/* Dismissible Alerts */}
      {reconnectState !== 'idle' && (
        <div
          role="status"
          className={`px-3.5 py-2.5 rounded-xl border text-[12px] flex flex-wrap items-center justify-between gap-2 ${
            isLight ? 'bg-amber-50 border-amber-300 text-amber-900' : 'chrono-plate bg-amber-500/12 border-amber-400/40 text-amber-200'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0 flex-1">
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${reconnectState === 'reconnecting' ? 'animate-spin' : ''}`} />
            {reconnectState === 'reconnecting'
              ? 'Microphone detected — reconnecting live stream...'
              : 'USB microphone disconnected — auto-reconnect resumes when plugged back in.'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={retryReconnect}
              className={`px-2.5 py-1 rounded-md border text-[11.5px] font-semibold cursor-pointer ${
                isLight ? 'bg-white border-amber-300 text-amber-900' : 'bg-amber-400/15 border-amber-300/40 text-amber-100'
              }`}
            >
              Retry Now
            </button>
            <button
              type="button"
              onClick={stopSession}
              aria-label="Cancel auto-reconnect"
              className="p-1 rounded-md hover:bg-amber-400/20 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {errorNote && (
        <div
          role="alert"
          className={`px-3.5 py-2.5 rounded-xl border text-[12px] flex flex-wrap items-center justify-between gap-2 ${
            isLight ? 'bg-amber-50 border-amber-300 text-amber-900' : 'chrono-plate bg-amber-500/10 border-amber-400/35 text-amber-200'
          }`}
        >
          <span className="min-w-0 flex-1">{errorNote}</span>
          <div className="flex items-center gap-2 shrink-0">
            {micPermissionDenied && (
              <button
                type="button"
                onClick={openMicPrivacy}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11.5px] font-semibold cursor-pointer ${
                  isLight ? 'bg-white border-amber-300 text-amber-900' : 'bg-amber-400/15 border-amber-300/40 text-amber-100'
                }`}
              >
                Open Mic Privacy
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => { setErrorNote(''); setMicPermissionDenied(false); }}
              aria-label="Dismiss error"
              className="p-1 rounded-md hover:bg-amber-400/20 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {(statusNote || bridgeNote) && !errorNote && reconnectState === 'idle' && (
        <div
          role="status"
          className={`px-3.5 py-2 rounded-xl border text-[12px] flex items-center justify-between gap-2 ${cardCls}`}
          style={{ color: 'var(--text-muted)' }}
        >
          <span className="min-w-0 flex-1">{statusNote || bridgeNote}</span>
          <button
            type="button"
            onClick={() => setStatusNote('')}
            aria-label="Dismiss status"
            className={`p-1 rounded-md shrink-0 cursor-pointer ${isLight ? 'hover:bg-slate-200 text-slate-600' : 'hover:bg-white/10 text-slate-300'}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Single Collapsed Diagnostics & Discord Checklist Card */}
      <section className={`rounded-2xl border overflow-hidden ${cardCls}`}>
        <button
          type="button"
          aria-expanded={diagOpen}
          onClick={() => setDiagOpen((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.03] transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            {diagOpen ? <ChevronDown className="w-4 h-4 shrink-0 text-[var(--th-accent)]" /> : <ChevronRight className="w-4 h-4 shrink-0 opacity-70" />}
            <span className="text-[13px] font-bold">Diagnostics &amp; Discord Checklist</span>
            {!diagOpen && (
              <span className="text-[11.5px] truncate hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
                {liveRateHz ? `${Math.round(liveRateHz / 1000)} kHz` : '48 kHz'} · {autoVoiceRoute.shortLabel} · {bridgeDiagnostics?.driftPpm ? `${bridgeDiagnostics.driftPpm > 0 ? '+' : ''}${bridgeDiagnostics.driftPpm} ppm drift · ` : ''}Leak Fix: {leakCancelMode === 'loopback' ? 'WASAPI Loopback AEC' : leakCancelMode === 'aec' ? 'Browser AEC' : 'Off'}
              </span>
            )}
          </div>
          <span className="text-[11px] font-semibold shrink-0" style={{ color: sampleRateWarning ? '#f59e0b' : 'var(--text-muted)' }}>
            {sampleRateWarning ? `${(sampleRateWarning.actualHz / 1000).toFixed(1)} kHz check` : '48 kHz OK'}
          </span>
        </button>

        {diagOpen && (
          <div className={`px-4 pb-4 pt-3 border-t space-y-3 ${borderCls}`}>
            <div className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${wellCls}`}>
              <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                <strong style={{ color: isLight ? '#0f172a' : '#f1f5f9' }}>Cross-Rig Support Snapshot</strong> — copies OS/GPU/endpoint/AEC telemetry with usernames, paths, tokens &amp; IPs redacted.
              </div>
              <button
                type="button"
                id="diag-copy-support-bundle-btn"
                onClick={handleDiagCopyBundle}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] font-semibold whitespace-nowrap cursor-pointer ${btnCls}`}
              >
                <Copy className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                {bundleCopyState === 'copied' ? 'Bundle Copied' : 'Copy Support Bundle'}
              </button>
            </div>
            {bundleCopyState === 'error' && bundleCopyErr && (
              <div role="alert" className="text-[11.5px] text-amber-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{bundleCopyErr}</span>
              </div>
            )}
            {sampleRateWarning && (
              <div className="px-3 py-2 rounded-xl border border-amber-400/35 bg-amber-500/10 text-[12px] flex flex-wrap items-center justify-between gap-2 text-amber-200">
                <span className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span><strong>{sampleRateWarning.title}</strong> — {sampleRateWarning.fix}</span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={openSoundSettings}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${btnCls}`}
                  >
                    Sound Settings
                  </button>
                  <button
                    type="button"
                    onClick={dismissSampleRateWarning}
                    aria-label="Dismiss sample rate warning"
                    className="p-1 rounded-md hover:bg-amber-400/20 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
              <div className={`rounded-xl border p-3 space-y-2 ${wellCls}`}>
                <div className="font-semibold">Engine, Hum Guard &amp; Drift Health</div>
                <div className="text-[11.5px] space-y-1" style={{ color: 'var(--text-muted)' }}>
                  <div>Live Engine: <strong>{autoVoiceRoute.label}</strong></div>
                  <div>Auto Hum Guard: <strong>{prefs.humFilterOn ? 'Manual 50/60/120 Hz ON' : humDetectedHz.length > 0 ? `Engaged (${humDetectedHz.join('/')} Hz)` : 'Flat (no hum detected)'}</strong></div>
                  <div>Clock Drift / Buffer: <strong>{workletStats ? `${(workletStats.driftPpm || 0) > 0 ? '+' : ''}${workletStats.driftPpm || 0} ppm · ${(workletStats.bufferFillMs ?? workletStats.queueDelayMs ?? 0).toFixed(1)} ms fill · ${glitchCount} glitches` : 'Standing by'}</strong></div>
                  {workletStats && (
                    <div>Quality Telemetry: <strong>Floor {workletStats.noiseFloorDb ?? -90} dB · SNR {workletStats.snrDb ?? 0} dB · Clips {workletStats.clipCount ?? 0}</strong></div>
                  )}
                  {workletStats && (
                    <div>Dynamic Cuts: <strong>De-Ess {workletStats.deEssCutDb ?? 0} dB · Plosive {workletStats.plosiveCutDb ?? 0} dB · De-Reverb {workletStats.deReverbCutDb ?? 0} dB · AEC {workletStats.aecEchoCutDb ?? 0} dB ({workletStats.aecDelayMs ?? 0} ms)</strong></div>
                  )}
                  <div>Echo Cancel: <strong>{leakCancelMode === 'loopback' ? 'WASAPI Loopback Reference AEC (Discord + YouTube + Games)' : leakCancelMode === 'aec' ? 'Browser Adaptive Echo Cancellation' : 'Off'}</strong></div>
                  {ringHealth && <div>Buffer Health: <strong>{ringHealth.summary}</strong></div>}
                </div>
              </div>

              <div className={`rounded-xl border p-3 space-y-2 ${wellCls}`}>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="diag-bridge-output" className="font-semibold">Virtual Bridge Output</label>
                  <button
                    type="button"
                    onClick={() => updatePrefs({ bridgeAutoOn: !prefs.bridgeAutoOn })}
                    className={`text-[11px] font-semibold cursor-pointer ${prefs.bridgeAutoOn ? 'text-emerald-400' : 'text-[var(--th-accent)]'}`}
                  >
                    {prefs.bridgeAutoOn ? (bridgeStatus === 'active' ? '● Live' : 'Armed') : 'Enable'}
                  </button>
                </div>
                {(() => {
                  const cleanBridgeOutputs = getCleanVirtualBridgeOutputs(outputDevices);
                  const selectedBridgeObj = cleanBridgeOutputs.find((d) => d.deviceId === prefs.selectedOutputId);
                  return (
                    <>
                      <select
                        id="diag-bridge-output"
                        value={prefs.selectedOutputId}
                        onChange={(e) => updatePrefs({ selectedOutputId: e.target.value })}
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-[12px] cursor-pointer focus:outline-none focus:border-[var(--th-accent)] ${isLight ? 'bg-white border-slate-200' : 'bg-black/25 border-white/[0.1]'}`}
                        style={{ color: isLight ? '#0f172a' : '#f1f5f9' }}
                      >
                        <option value="">Select Voicemeeter / CABLE Input...</option>
                        {cleanBridgeOutputs.map((d, idx) => (
                          <option key={d.deviceId || idx} value={d.deviceId}>
                            {d.displayLabel}{d.discordPair ? ` → Discord: ${d.discordPair}` : (d.isBridge ? ' (Virtual Bridge)' : '')}
                          </option>
                        ))}
                      </select>
                      {selectedBridgeObj?.discordPair && (
                        <p className="text-[11px] text-emerald-400">
                          Discord Input pair: <strong className="font-mono">{selectedBridgeObj.discordPair}</strong>
                        </p>
                      )}
                      {outputIsVoicemeeter && voicemeeterRunning === false && (
                        <div className="rounded-lg border border-amber-400/40 bg-amber-500/12 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-300">
                          <span className="flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Voicemeeter Not Running — B1 won&apos;t send audio. Turn ON B1 on Virtual Input.</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => launchVoicemeeter?.()}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-300/50 bg-amber-400/20 text-[10.5px] font-semibold cursor-pointer hover:bg-amber-400/30 whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" aria-hidden="true" />
                            Open Voicemeeter
                          </button>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={bridgeLoopbackState === 'testing'}
                          onClick={() => verifyBridgeLoopback?.()}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                            bridgeLoopbackState === 'pass'
                              ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                              : bridgeLoopbackState === 'fail' || bridgeLoopbackState === 'missing'
                                ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                                : btnCls
                          }`}
                        >
                          <Activity className="w-3 h-3" aria-hidden="true" />
                          {bridgeLoopbackState === 'testing' ? 'Testing...' : 'Verify Bridge Loopback'}
                        </button>
                        {bridgeLoopbackState === 'pass' && (
                          <span className="text-[11px] font-semibold text-emerald-400">
                            PASS · {typeof bridgeLoopbackResult?.peakDb === 'number' ? `${bridgeLoopbackResult.peakDb.toFixed(1)} dB` : 'signal ok'}
                          </span>
                        )}
                        {bridgeLoopbackState === 'fail' && (
                          <span className="text-[11px] font-semibold text-amber-400">
                            FAIL — check Voicemeeter B1 or use VB-CABLE
                          </span>
                        )}
                        {bridgeLoopbackState === 'missing' && (
                          <span className="text-[11px] font-semibold text-amber-400">
                            {bridgeLoopbackResult?.message || 'Paired Discord mic not found'}
                          </span>
                        )}
                      </div>
                      {prefs.selectedOutputId && !outputIsVirtualCable && (
                        <p className="text-[11px] text-amber-400">
                          Tip: pick a virtual cable input (not speakers) to avoid feedback.
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px]">
              <label className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border cursor-pointer ${wellCls}`}>
                <span className="min-w-0">
                  <span className="block font-semibold">Auto-start when bridge armed</span>
                  <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>Launch Auto Studio automatically on app start</span>
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs.autoStartBridge)}
                  onChange={(e) => updatePrefs({ autoStartBridge: e.target.checked })}
                  className="accent-[var(--th-accent)] cursor-pointer shrink-0"
                />
              </label>

              <label className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border cursor-pointer ${wellCls}`}>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <Keyboard className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                    Global shortcuts while live
                  </span>
                  <span className="block text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>Ctrl+Shift+M Mute · Ctrl+Shift+B Raw/Auto</span>
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs.hotkeysEnabled)}
                  onChange={(e) => updatePrefs({ hotkeysEnabled: e.target.checked })}
                  className="accent-[var(--th-accent)] cursor-pointer shrink-0"
                />
              </label>
            </div>

            {/* Windows Quick Actions + On-Demand Bridge Installer */}
            <div className="flex flex-wrap items-center gap-2">
              {!autoVoiceRoute.needsVirtualBridge && (
                <button
                  type="button"
                  onClick={() => setShowBridgeHelperInDiag((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-medium cursor-pointer ${btnCls}`}
                >
                  <Radio className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                  {showBridgeHelperInDiag ? 'Hide Bridge Installer' : 'Bridge Installer (Voicemeeter / VB-CABLE)'}
                </button>
              )}
              <button
                type="button"
                onClick={openSoundSettings}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-medium cursor-pointer ${btnCls}`}
              >
                Windows Sound Settings
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={openMicPrivacy}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-medium cursor-pointer ${btnCls}`}
              >
                Mic Privacy
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>

            {!autoVoiceRoute.needsVirtualBridge && showBridgeHelperInDiag && (
              <VirtualBridgeInstallerCard compact />
            )}

            {bridgeDiagnostics && (
              <div className={`rounded-xl border p-3 text-[11.5px] space-y-2 ${wellCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold" style={{ color: isLight ? '#0f172a' : '#f1f5f9' }}>
                    Bridge &amp; Voicemeeter Diagnostics ({bridgeDiagnostics.bridgeLabel})
                  </div>
                  <span className={`px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${
                    bridgeDiagnostics.status === 'healthy'
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                      : bridgeDiagnostics.status === 'error'
                        ? 'bg-red-500/15 border-red-400/35 text-red-300'
                        : bridgeDiagnostics.status === 'warn'
                          ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                          : borderCls
                  }`}>
                    {bridgeDiagnostics.status === 'healthy' ? 'Healthy' : bridgeDiagnostics.status === 'error' ? 'Action Needed' : bridgeDiagnostics.status === 'warn' ? 'Check Setup' : 'Ready'}
                  </span>
                </div>
                {bridgeDiagnostics.findings.length > 0 && (
                  <div className="space-y-1.5">
                    {bridgeDiagnostics.findings.map((f) => (
                      <div key={f.id} className={`rounded-lg border px-2.5 py-1.5 ${
                        f.severity === 'error'
                          ? 'border-red-400/35 bg-red-500/10 text-red-200'
                          : f.severity === 'warn'
                            ? 'border-amber-400/35 bg-amber-500/10 text-amber-200'
                            : 'border-[var(--th-accent)]/30 text-[var(--text-muted)]'
                      }`}>
                        <strong className="block">{f.title}</strong>
                        <span>{f.detail}</span>
                      </div>
                    ))}
                  </div>
                )}
                {bridgeDiagnostics.recommendVbCable && (
                  <p className="text-emerald-400 font-medium">
                    Simpler option: Install free VB-CABLE (direct wire) to avoid Voicemeeter MME/WDM buffer mismatch and B1 routing complexity.
                  </p>
                )}
                <ul className="list-disc pl-4 space-y-0.5" style={{ color: 'var(--text-muted)' }}>
                  {bridgeDiagnostics.checklist.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <p className="text-[10.5px] opacity-80" style={{ color: 'var(--text-muted)' }}>
                  {bridgeDiagnostics.readOnlyNote}
                </p>
              </div>
            )}

            <div className={`rounded-xl border p-3 text-[11.5px] space-y-1 ${wellCls}`} style={{ color: 'var(--text-muted)' }}>
              <div className="font-semibold" style={{ color: isLight ? '#0f172a' : '#f1f5f9' }}>Discord Voice Checklist</div>
              <div>1. Set <strong>Input Device</strong> to <strong>{autoVoiceRoute.discordInputDevice}</strong>.</div>
              <div>2. Keep Discord <strong>Krisp / Noise Suppression</strong> set to <strong>None</strong> to avoid double processing.</div>
              <div>3. Keep <strong>Automatic Gain Control</strong> Off and Windows mic format at <strong>48000 Hz</strong>.</div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
