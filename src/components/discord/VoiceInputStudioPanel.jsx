import { useState, useRef } from 'react';
import {
  Mic,
  MicOff,
  Square,
  Play,
  RefreshCw,
  Copy,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
  Sparkles,
  ShieldCheck,
  RotateCcw,
  Leaf,
  X,
  AlertTriangle,
  ExternalLink,
  Volume2,
  Activity,
  AudioWaveform
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import {
  DEFAULT_VOICE_PREFS,
  MIN_GATE_THRESHOLD_DB,
  MAX_GATE_THRESHOLD_DB,
  STUDIO_VOICE_PROFILES,
  getStudioVoicePatch,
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
import {
  computeEcoOptimizationPlan,
  formatEcoBadgeLabel
} from '../../utils/ecoOptimizer.mjs';
import DiscordBridgeWizardModal from './DiscordBridgeWizardModal';
import VirtualBridgeInstallerCard from './VirtualBridgeInstallerCard';
import RawVsCleanedPlayer from './RawVsCleanedPlayer';
import DiscordReadinessValidatorCard from './DiscordReadinessValidatorCard';
import SpectrogramTestBench from './SpectrogramTestBench';
import ProModeToneDrawer from './ProModeToneDrawer';
import LeakFinderModal from './LeakFinderModal';
import AutoTuneWizardModal from './AutoTuneWizardModal';
import SmartPresetModal from './SmartPresetModal';
import EcoOptimizerCard from './EcoOptimizerCard';
import VoiceSetupWizardModal from './VoiceSetupWizardModal';

function vendorSuffix(vendorPriority) {
  if (vendorPriority === 'nvidia_broadcast') return ' (NVIDIA GPU)';
  if (vendorPriority === 'amd_noise_suppression') return ' (AMD GPU)';
  if (vendorPriority === 'intel_ai_audio') return ' (Intel GPU)';
  return '';
}

function ToggleSwitch({ checked, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)] ${
        checked
          ? 'border-[var(--th-accent)] bg-[var(--th-accent)]'
          : 'border-white/20 bg-white/10'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-150 ${
          checked ? 'translate-x-5.5' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export default function VoiceInputStudioPanel() {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const cardCls = isLight ? 'chrono-plate bg-white border-slate-200' : 'chrono-plate border-white/[0.08]';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.08]';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.12] text-slate-100 hover:border-white/25 hover:bg-white/[0.08]';
  const mutedStyle = { color: 'var(--text-muted)' };

  const {
    prefs,
    updatePrefs,
    setEngineMode,
    prioritizedInputDevices,
    outputDevices,
    windowsEndpoints,
    isScanningDevices,
    refreshDevices,
    selectMicrophone,
    engine,
    autoVoiceRoute,
    selectBridgeMode,
    bridgeDiagnostics,
    humDetectedHz,
    leakShieldId,
    setLeakShieldMode,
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
    bridgeStatus,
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
    errorNote,
    setErrorNote,
    micPermissionDenied,
    setMicPermissionDenied,
    recalibrateHint,
    wizardOpen,
    setWizardOpen,
    startSession,
    stopSession,
    lastPrefUndo,
    undoLastPrefChange,
    dismissLastPrefUndo,
    hasModifiedDspDefaults,
    resetPrefsToDefaults,
    openMicPrivacy,
    openSoundSettings
  } = useVoiceStudio();

  const [testOpen, setTestOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [spectrogramOpen, setSpectrogramOpen] = useState(false);
  const [leakFinderOpen, setLeakFinderOpen] = useState(false);
  const [autoTuneOpen, setAutoTuneOpen] = useState(false);
  const [smartPresetOpen, setSmartPresetOpen] = useState(false);
  const [ecoOpen, setEcoOpen] = useState(false);
  const [setupWizardOpen, setSetupWizardOpen] = useState(false);
  const [copiedDiscordName, setCopiedDiscordName] = useState(false);
  const [bundleCopyState, setBundleCopyState] = useState('idle');
  const [bundleCopyErr, setBundleCopyErr] = useState('');
  const readinessRef = useRef(null);

  const selectedInputObj = prioritizedInputDevices.find((d) => d.deviceId === prefs.selectedDeviceId);
  const activeMicLabel = stripChromiumDevicePrefix(selectedInputObj?.label || prefs.selectedDeviceLabel || '');
  const hasVendorGpuMic = prioritizedInputDevices.some(
    (d) => d.vendorPriority === 'nvidia_broadcast' || d.vendorPriority === 'amd_noise_suppression'
  );
  const gpuDenoiseActive = Boolean(autoVoiceRoute?.gpuComputeActive);
  const cleanBridgeOutputs = getCleanVirtualBridgeOutputs(outputDevices);
  const noiseRemovalOn = Boolean(prefs.rnnoiseOn && prefs.engineMode !== 'transparent');
  const noiseStrengthPct = Math.round((prefs.rnnoiseStrength ?? 0.9) * 100);
  const echoShieldOn = Boolean(prefs.loopbackAecOn !== false && prefs.loopbackAecMode !== 'off');
  const studioVoiceOn = Boolean(prefs.studioVoiceOn);
  const studioVoiceProfile = prefs.studioVoiceProfile || 'default';
  const meterPct = (db) => Math.max(0, Math.min(100, Math.round(((db + 90) / 90) * 100)));
  const glitchCount = workletStats ? workletStats.underruns + workletStats.overruns : 0;

  const audioCpuLabel = isActive
    ? (resourceUsage?.audioHostAlive ? `${Number(resourceUsage.audioHostCpuPct || 0).toFixed(1)}% CPU` : 'Live')
    : 'Standby';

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

  const handleCopyDiscordName = () => {
    const name = autoVoiceRoute?.discordInputDevice || '';
    if (!name) return;
    navigator.clipboard?.writeText?.(name)?.then(() => {
      setCopiedDiscordName(true);
      window.setTimeout(() => setCopiedDiscordName(false), 1800);
    }).catch(() => {});
  };

  const handleCopySupportBundle = async () => {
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

  const physicalInputOptions = prioritizedInputDevices.filter(
    (d) => d.deviceId !== 'default' && d.deviceId !== 'communications' && !isVirtualLoopbackMicLabel(d.label)
  );
  const displayMicList = physicalInputOptions.length > 0 ? physicalInputOptions : prioritizedInputDevices;

  return (
    <div className="space-y-3">
      {/* Modals */}
      <DiscordBridgeWizardModal isOpen={wizardOpen} onClose={() => setWizardOpen(false)} />
      <LeakFinderModal
        isOpen={leakFinderOpen}
        onClose={() => setLeakFinderOpen(false)}
        onOpenDiscordCheck={() => {
          setAdvancedOpen(true);
          window.setTimeout(() => readinessRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }), 80);
        }}
      />
      <AutoTuneWizardModal isOpen={autoTuneOpen} onClose={() => setAutoTuneOpen(false)} />
      <SmartPresetModal isOpen={smartPresetOpen} onClose={() => setSmartPresetOpen(false)} activeMicLabel={activeMicLabel} />
      <VoiceSetupWizardModal isOpen={setupWizardOpen} onClose={() => setSetupWizardOpen(false)} activeMicLabel={activeMicLabel} />

      {/* 1. Primary Microphone Bar (calm single-row hub) */}
      <section className={`rounded-2xl border p-4 space-y-3 ${cardCls}`} aria-label="Microphone and Auto-Route">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Mic className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
            <h2 className="text-[15px] font-bold tracking-tight">Microphone</h2>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10.5px] font-mono tabular-nums ${
                isActive
                  ? 'border-emerald-400/35 bg-emerald-500/12 text-emerald-300'
                  : 'border-white/15 bg-white/[0.04] text-slate-400'
              }`}
              title="Isolated audio host CPU usage (does not include open UI graphics)"
            >
              {audioCpuLabel}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isActive && (
              <button
                type="button"
                onClick={toggleMute}
                aria-pressed={muted}
                title={muted ? 'Unmute microphone' : 'Mute microphone'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] font-semibold cursor-pointer ${
                  muted ? 'border-amber-400/45 bg-amber-500/15 text-amber-300' : btnCls
                }`}
              >
                {muted ? <MicOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Mic className="w-3.5 h-3.5" aria-hidden="true" />}
                {muted ? 'Muted' : 'Mute'}
              </button>
            )}
            <button
              type="button"
              onClick={() => (isActive ? stopSession?.() : startSession?.())}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer transition-opacity hover:opacity-90 ${
                isActive
                  ? 'border border-red-400/40 bg-red-500/15 text-red-300'
                  : 'bg-[var(--th-accent)] text-slate-950'
              }`}
            >
              {isActive ? <Square className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
              {isActive ? 'Stop' : 'Start'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Active microphone"
            value={prefs.selectedDeviceId || ''}
            onChange={(e) => {
              const val = e.target.value;
              selectMicrophone(val, Boolean(val));
            }}
            className={`flex-1 min-w-0 rounded-xl border px-3 py-2 text-[12.5px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)] ${wellCls}`}
          >
            <option value="">Auto-Select Best GPU / Default Mic</option>
            {displayMicList.map((d) => {
              const clean = stripChromiumDevicePrefix(d.label) || 'Microphone';
              return (
                <option key={d.deviceId} value={d.deviceId}>
                  {clean}{vendorSuffix(d.vendorPriority)}
                </option>
              );
            })}
            {!displayMicList.length && (windowsEndpoints?.inputs || []).filter((n) => !isVirtualLoopbackMicLabel(n)).map((name) => (
              <option key={`win:${name}`} value="" disabled>{name} (Re-Scan to bind)</option>
            ))}
          </select>
          <button
            type="button"
            disabled={isScanningDevices}
            onClick={() => refreshDevices({ unlockLabels: true })}
            title="Re-scan microphones and GPU audio drivers"
            aria-label="Re-scan microphones"
            className={`p-2 rounded-xl border cursor-pointer disabled:opacity-50 shrink-0 ${btnCls}`}
          >
            <RefreshCw className={`w-4 h-4 ${isScanningDevices ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
          {prefs.manualMicOverride && hasVendorGpuMic && (
            <button
              type="button"
              onClick={() => {
                updatePrefs({ manualMicOverride: false });
                refreshDevices?.({ unlockLabels: true });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[var(--th-accent)]/40 text-[11.5px] font-semibold text-[var(--th-accent)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Use GPU Mic
            </button>
          )}
        </div>

        {/* 2. Smart Auto-Route Strip (1 clean line) */}
        <div className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] ${wellCls}`}>
          {gpuDenoiseActive ? (
            <>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                <span className="font-semibold text-emerald-300">
                  Active: {autoVoiceRoute.vendor === 'nvidia' ? 'NVIDIA Broadcast' : 'AMD Noise Suppression'}
                </span>
                <span style={mutedStyle}>→ set Discord Input to</span>
                <code className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-400/25 font-mono text-[11px] text-emerald-300 truncate">
                  {autoVoiceRoute.discordInputDevice}
                </code>
              </div>
              <button
                type="button"
                onClick={handleCopyDiscordName}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer shrink-0 ${btnCls}`}
              >
                {copiedDiscordName ? <CheckCircle2 className="w-3 h-3 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                {copiedDiscordName ? 'Copied' : 'Copy'}
              </button>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {Array.isArray(autoVoiceRoute?.availableBridgeModes) && autoVoiceRoute.availableBridgeModes.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Detected bridge modes">
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                    <span style={mutedStyle}>Bridge:</span>
                    {autoVoiceRoute.availableBridgeModes.map((m) => {
                      const active = m.kind === 'gpu_vendor'
                        ? autoVoiceRoute.routeId === m.id
                        : (autoVoiceRoute.bridgeOutputId === m.deviceId || prefs.selectedOutputId === m.deviceId);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => selectBridgeMode?.(m)}
                          aria-pressed={active}
                          className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                            active ? 'border-[var(--th-accent)] text-[var(--th-accent)]' : btnCls
                          }`}
                        >
                          {m.shortLabel || m.label}
                        </button>
                      );
                    })}
                    {autoVoiceRoute?.discordInputDevice && (
                      <code className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-400/25 font-mono text-[10.5px] text-emerald-300 truncate">
                        {autoVoiceRoute.discordInputDevice}
                      </code>
                    )}
                  </div>
                ) : (
                  <span style={mutedStyle}>
                    No NVIDIA/AMD GPU mic detected — install VB-CABLE to route cleaned audio to Discord.
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {autoVoiceRoute?.needsVirtualBridge ? (
                  <button
                    type="button"
                    onClick={() => setWizardOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--th-accent)]/45 text-[11px] font-semibold text-[var(--th-accent)] cursor-pointer"
                  >
                    Install VB-CABLE
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCopyDiscordName}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${btnCls}`}
                  >
                    {copiedDiscordName ? <CheckCircle2 className="w-3 h-3 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                    {copiedDiscordName ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Conditional Status Alerts (hidden when clean) */}
      {errorNote && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] text-red-300">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{errorNote}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {micPermissionDenied && (
              <button type="button" onClick={() => openMicPrivacy?.()} className="underline text-[11.5px] font-semibold cursor-pointer">
                Mic Privacy
              </button>
            )}
            <button type="button" onClick={() => { setErrorNote(''); setMicPermissionDenied(false); }} aria-label="Dismiss error" className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {reconnectState !== 'idle' && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2 flex items-center justify-between gap-2 text-[12px] text-amber-300">
          <span>Microphone disconnected — auto-reconnect resumes when plugged back in.</span>
          <button type="button" onClick={() => retryReconnect?.()} className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${btnCls}`}>
            Retry Now
          </button>
        </div>
      )}

      {staleDeviceNotice && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2 flex items-center justify-between gap-2 text-[11.5px] text-amber-200">
          <span>{staleDeviceNotice}</span>
          <button type="button" onClick={() => setStaleDeviceNotice('')} aria-label="Dismiss notice" className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {lastPrefUndo && (
        <div id="voice-unified-undo-banner" className="rounded-xl border border-[var(--th-accent)]/35 bg-[var(--th-accent)]/10 px-3.5 py-2 flex items-center justify-between gap-2 text-[12px]">
          <span>Applied <strong>{lastPrefUndo.label}</strong> ({lastPrefUndo.count} setting{lastPrefUndo.count === 1 ? '' : 's'}).</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button id="voice-unified-undo-btn" type="button" onClick={undoLastPrefChange} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${btnCls}`}>
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Undo
            </button>
            <button type="button" onClick={dismissLastPrefUndo} aria-label="Dismiss undo banner" className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 3. Calm NVIDIA Broadcast-Style Microphone Effects */}
      <section className="space-y-2.5" aria-label="Microphone Effects">
        <div className="text-[11px] font-bold uppercase tracking-wider px-1 text-[var(--th-accent)]">
          Microphone Effects
        </div>

        {/* Card 1: Noise Removal */}
        <div className={`rounded-2xl border p-4 space-y-2.5 ${cardCls}`}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold">Noise removal</h3>
              <p className="text-[12px]" style={mutedStyle}>
                {gpuDenoiseActive
                  ? `Handled by ${autoVoiceRoute.vendor === 'nvidia' ? 'NVIDIA Broadcast' : 'AMD Noise Suppression'} GPU driver.`
                  : 'Reduces background noise, fans, hiss, and keyboard clicks.'}
              </p>
            </div>
            <ToggleSwitch
              checked={gpuDenoiseActive || noiseRemovalOn}
              disabled={gpuDenoiseActive}
              label="Toggle noise removal"
              onChange={(on) => updatePrefs({
                rnnoiseOn: on,
                studioNsOn: on,
                engineMode: on && prefs.engineMode === 'transparent' ? 'auto' : prefs.engineMode
              })}
            />
          </div>
          {!gpuDenoiseActive && noiseRemovalOn && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11.5px] font-mono tabular-nums" style={mutedStyle}>
                <span>Strength</span>
                <span>{noiseStrengthPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={noiseStrengthPct}
                aria-label="Noise removal strength"
                onChange={(e) => updatePrefs({ rnnoiseStrength: Math.round(Number(e.target.value)) / 100 })}
                className="w-full h-1.5 accent-[var(--th-accent)] cursor-pointer"
              />
            </div>
          )}
        </div>

        {/* Card 2: Echo & Leak Shield */}
        <div className={`rounded-2xl border p-4 space-y-2.5 ${cardCls}`}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold">Echo &amp; leak shield</h3>
              <p className="text-[12px]" style={mutedStyle}>
                Blocks Discord, YouTube, and game audio leaking back into your mic.
              </p>
            </div>
            <ToggleSwitch
              checked={echoShieldOn}
              label="Toggle echo and leak shield"
              onChange={(on) => setLeakShieldMode?.(on ? (leakShieldId === 'off' ? 'zero_leak' : leakShieldId) : 'off')}
            />
          </div>
          {echoShieldOn && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5" role="group" aria-label="Echo shield mode">
                {[
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'zero_leak', label: 'Zero-Leak (Strict)' }
                ].map((opt) => {
                  const selected = leakShieldId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setLeakShieldMode?.(opt.id)}
                      className={`px-3 py-1 rounded-lg border text-[11.5px] font-semibold cursor-pointer ${
                        selected ? 'border-[var(--th-accent)] text-[var(--th-accent)] bg-[var(--th-accent)]/12' : btnCls
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {isActive && aecStatus?.error && (
                <span className="text-[11px] font-medium text-amber-300" role="alert">
                  AEC warning: {aecStatus.error}
                </span>
              )}
              {isActive && !aecStatus?.error && !aecStatus?.active && !aecStatus?.starting && (
                <span className="text-[11px] font-medium text-amber-300" role="alert">
                  Echo reference inactive — check Advanced → Reference Output.
                </span>
              )}
              {isActive && !aecStatus?.error && aecStatus?.active && workletStats && (workletStats.aecRefDb ?? -90) <= -80 && (
                <span className="text-[11px] font-mono tabular-nums text-amber-300" role="status">
                  Ref silent ({Math.round(workletStats.aecRefDb ?? -90)} dB) — play audio or switch Reference Output
                </span>
              )}
              {isActive && !aecStatus?.error && aecStatus?.active && workletStats && (workletStats.aecRefDb ?? -90) > -80 && (
                <span className="text-[11px] font-mono tabular-nums text-emerald-300">
                  {aecStatus.dualCapture ? 'Dual Capture · ' : ''}Ref {Math.round(workletStats.aecRefDb ?? -90)} dB · Cut {Math.round(workletStats.aecEchoCutDb ?? 0)} dB
                </span>
              )}
            </div>
          )}
        </div>

        {/* Card 3: Studio Voice */}
        <div className={`rounded-2xl border p-4 space-y-2.5 ${cardCls}`}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold">Studio voice</h3>
              <p className="text-[12px]" style={mutedStyle}>
                Shapes clarity, warmth, and sibilance using lightweight broadcast filters.
              </p>
            </div>
            <ToggleSwitch
              checked={studioVoiceOn}
              label="Toggle studio voice"
              onChange={(on) => updatePrefs(getStudioVoicePatch(on, studioVoiceProfile))}
            />
          </div>
          {studioVoiceOn && (
            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor="studio-voice-profile-select" className="text-[12px] font-medium" style={mutedStyle}>
                Microphone profile
              </label>
              <select
                id="studio-voice-profile-select"
                value={studioVoiceProfile}
                onChange={(e) => updatePrefs(getStudioVoicePatch(true, e.target.value))}
                className={`rounded-lg border px-3 py-1.5 text-[12px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)] ${wellCls}`}
              >
                {STUDIO_VOICE_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      {/* 4. Single Clean Microphone Output Meter */}
      <section className={`rounded-2xl border px-4 py-3 space-y-1.5 ${cardCls}`} aria-label="Microphone output level">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-semibold flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
            Microphone output
            {isActive && (
              <span className={`text-[10.5px] font-medium ${muted ? 'text-amber-300' : (gateOpen ? 'text-emerald-300' : 'text-slate-400')}`}>
                {muted ? '· Muted' : gateOpen ? '· Active' : '· Quiet'}
              </span>
            )}
          </span>
          <span className="font-mono tabular-nums text-[11.5px]" style={mutedStyle}>
            {isActive ? `${Math.round(outputDb)} dB` : 'Idle'}
          </span>
        </div>
        <div
          role="meter"
          aria-label="Microphone output level"
          aria-valuemin={-90}
          aria-valuemax={0}
          aria-valuenow={isActive && !muted ? Math.round(outputDb) : -90}
          className={`h-2 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/[0.08]'}`}
        >
          <div
            className="h-full origin-left transition-transform duration-75 bg-[var(--th-accent)]"
            style={{ transform: `scaleX(${isActive && !muted ? meterPct(outputDb) / 100 : 0})` }}
          />
        </div>
        {statusNote && (
          <p className="text-[11px] truncate" style={mutedStyle}>{statusNote}</p>
        )}
      </section>

      {/* 5. Collapsible Test Microphone (Record 30s + Play Raw/Cleaned + Save WAV) */}
      <section className={`rounded-2xl border overflow-hidden ${cardCls}`}>
        <button
          type="button"
          onClick={() => setTestOpen((v) => !v)}
          aria-expanded={testOpen}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 cursor-pointer text-left hover:bg-white/[0.02]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AudioWaveform className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
            <span className="text-[13.5px] font-semibold">Test microphone</span>
            <span className="text-[11.5px] hidden sm:inline truncate" style={mutedStyle}>
              Record 30s to compare Raw vs Cleaned &amp; export WAV
            </span>
          </div>
          {testOpen ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
        </button>
        {testOpen && (
          <div className="px-4 pb-4 pt-1 border-t border-white/[0.06]">
            <RawVsCleanedPlayer />
          </div>
        )}
      </section>

      {/* 6. Single Collapsed Advanced Drawer (all power tools, EQ/Hum, Spectrogram, Discord Check, Support Bundle) */}
      <section className={`rounded-2xl border overflow-hidden ${cardCls}`}>
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          aria-expanded={advancedOpen}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 cursor-pointer text-left hover:bg-white/[0.02]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
            <span className="text-[13.5px] font-semibold">Advanced</span>
            <span className="text-[11.5px] hidden sm:inline truncate" style={mutedStyle}>
              Auto-Tune · Gain &amp; Gate · EQ &amp; Hum · Spectrogram · Discord Check · Diagnostics
            </span>
          </div>
          {advancedOpen ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
        </button>

        {advancedOpen && (
          <div className="p-4 pt-3 border-t border-white/[0.06] space-y-4">
            {/* Helper Action Row */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                id="voice-auto-tune-btn"
                onClick={() => setAutoTuneOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-semibold cursor-pointer ${btnCls}`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                Auto-Tune
              </button>
              <button
                type="button"
                id="voice-smart-preset-btn"
                onClick={() => setSmartPresetOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-semibold cursor-pointer ${btnCls}`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                Smart Preset
              </button>
              <button
                type="button"
                onClick={() => setLeakFinderOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-semibold cursor-pointer ${btnCls}`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                Find Leak
              </button>
              <button
                type="button"
                id="voice-eco-optimizer-btn"
                aria-expanded={ecoOpen}
                onClick={() => setEcoOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-semibold cursor-pointer ${btnCls}`}
              >
                <Leaf className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                {formatEcoBadgeLabel(ecoPlan.count)}
              </button>
              <button
                type="button"
                id="voice-reset-defaults-btn"
                disabled={!hasModifiedDspDefaults}
                onClick={() => resetPrefsToDefaults?.()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-semibold cursor-pointer disabled:opacity-45 ${btnCls}`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Defaults
              </button>
            </div>

            {autoTuneHint && (
              <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-amber-200">
                <span><strong>{autoTuneHint.label}:</strong> {autoTuneHint.reason}</span>
                <button type="button" onClick={() => setAutoTuneOpen(true)} className="underline font-semibold cursor-pointer">
                  Run Auto-Tune
                </button>
              </div>
            )}

            <EcoOptimizerCard isOpen={ecoOpen} onClose={() => setEcoOpen(false)} />

            {/* Gain, Noise Gate & Engine Mode */}
            <div className={`rounded-xl border p-3.5 space-y-3 ${wellCls}`}>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold">Input Gain</span>
                  <span className="font-mono tabular-nums font-bold text-[var(--th-accent)]">
                    {(prefs.inputGainDb || 0) >= 0 ? '+' : ''}{(prefs.inputGainDb || 0).toFixed(1)} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={MIN_GAIN_DB}
                  max={MAX_GAIN_DB}
                  step={0.5}
                  value={prefs.inputGainDb || 0}
                  aria-label="Input gain in decibels"
                  onChange={(e) => updatePrefs({ inputGainDb: Number(e.target.value) })}
                  className="w-full h-1.5 accent-[var(--th-accent)] cursor-pointer"
                />
              </div>

              <div className="space-y-1 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center justify-between text-[12px]">
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(prefs.noiseGateOn)}
                      onChange={(e) => updatePrefs({ noiseGateOn: e.target.checked })}
                      className="accent-[var(--th-accent)] cursor-pointer"
                    />
                    Noise Gate Threshold
                  </label>
                  <span className="font-mono tabular-nums text-[var(--th-accent)]">
                    {prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb} dB
                  </span>
                </div>
                <input
                  id="noise-gate-threshold-slider"
                  type="range"
                  min={MIN_GATE_THRESHOLD_DB}
                  max={MAX_GATE_THRESHOLD_DB}
                  step={1}
                  value={prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb}
                  disabled={!prefs.noiseGateOn}
                  aria-label="Noise gate threshold in decibels"
                  onChange={(e) => updatePrefs({ gateThresholdDb: Number(e.target.value) })}
                  className="w-full h-1.5 accent-[var(--th-accent)] cursor-pointer disabled:opacity-40"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Engine mode">
                  <span className="text-[11px] font-semibold mr-1" style={mutedStyle}>Engine</span>
                  {ENGINE_MODE_OPTIONS.filter((opt) => opt.id !== 'gpu_driver' || autoVoiceRoute?.hasVendorGpuDriver).map((opt) => {
                    const selected = (prefs.engineMode || 'auto') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setEngineMode?.(opt.id)}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                          selected ? 'border-[var(--th-accent)] text-[var(--th-accent)] bg-[var(--th-accent)]/12' : btnCls
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11.5px] font-medium cursor-pointer">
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

            {/* Pro Mode Tone, Hum Notches & Reference Output */}
            <ProModeToneDrawer />

            {/* Live Spectrogram (lazy mounted strictly when expanded to keep idle GPU ~0%) */}
            <div className={`rounded-xl border overflow-hidden ${wellCls}`}>
              <button
                type="button"
                onClick={() => setSpectrogramOpen((v) => !v)}
                aria-expanded={spectrogramOpen}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] font-semibold cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Activity className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                  Live Spectrogram &amp; Signal Bench
                </span>
                {spectrogramOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
              {spectrogramOpen && (
                <div className="p-3 border-t border-white/[0.06]">
                  <SpectrogramTestBench />
                </div>
              )}
            </div>

            {/* Discord Readiness & Virtual Bridge */}
            <div ref={readinessRef} className="space-y-3">
              <DiscordReadinessValidatorCard />
              {cleanBridgeOutputs.length > 0 && (
                <div className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 text-[12px] ${wellCls}`}>
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-semibold">Bridge Loopback Check</span>
                    <span style={mutedStyle}>Status: {bridgeStatus}</span>
                    {bridgeLoopbackResult?.ok && (
                      <span className="text-emerald-300 font-mono text-[11px]">
                        PASS · {bridgeLoopbackResult.peakDb} dB
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={validatingDiscord}
                      onClick={() => validateDiscordVoice?.()}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${btnCls}`}
                    >
                      {validatingDiscord ? 'Checking…' : `Discord Check (${discordReadiness?.passedCount ?? 0}/${discordReadiness?.totalCount ?? 5})`}
                    </button>
                    <button
                      type="button"
                      disabled={bridgeLoopbackState === 'testing'}
                      onClick={() => verifyBridgeLoopback?.()}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${btnCls}`}
                    >
                      {bridgeLoopbackState === 'testing' ? 'Testing…' : 'Verify Loopback'}
                    </button>
                  </div>
                </div>
              )}
              <VirtualBridgeInstallerCard compact />
            </div>

            {/* Diagnostics & Support Bundle */}
            <div className={`rounded-xl border p-3.5 space-y-2 text-[11.5px] ${wellCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">Diagnostics &amp; Support Bundle</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button id="diag-copy-support-bundle-btn" type="button" onClick={handleCopySupportBundle} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${btnCls}`}>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    {bundleCopyState === 'copied' ? 'Copied' : 'Copy Support Bundle'}
                  </button>
                  <button type="button" onClick={() => openSoundSettings?.()} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${btnCls}`}>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    Sound Settings
                  </button>
                  <button type="button" onClick={() => openMicPrivacy?.()} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${btnCls}`}>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    Mic Privacy
                  </button>
                </div>
              </div>
              {bundleCopyErr && <div className="text-red-300">{bundleCopyErr}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5" style={mutedStyle}>
                <div>Live Rate: <strong>{liveRateHz ? `${(liveRateHz / 1000).toFixed(liveRateHz % 1000 === 0 ? 0 : 1)} kHz` : '48 kHz'}</strong></div>
                <div>Hum Guard: <strong>{prefs.humFilterOn ? 'Manual 50–240 Hz ON' : humDetectedHz.length > 0 ? `Engaged (${humDetectedHz.join('/')} Hz)` : 'Flat (no hum)'}</strong></div>
                <div>Buffer Health: <strong>{ringHealth ? `${ringHealth.summary} · ${glitchCount} glitches` : 'Standing by'}</strong></div>
                <div>Bridge: <strong>{bridgeDiagnostics?.bridgeLabel || 'None'}</strong></div>
                <div>Audio Host CPU: <strong>{resourceUsage?.audioHostAlive ? `${Number(resourceUsage.audioHostCpuPct || 0).toFixed(1)}% · ${resourceUsage.audioHostRamMb || 0} MB` : 'Idle'}</strong></div>
                <div>Digital Leak Risks: <strong>{digitalLeakRisks?.length || 0}</strong></div>
              </div>
              {sampleRateWarning?.mismatch && (
                <div className="flex items-center justify-between gap-2 text-amber-200 pt-1">
                  <span>{sampleRateWarning.title}</span>
                  <button type="button" onClick={dismissSampleRateWarning} aria-label="Dismiss sample rate warning" className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-white/[0.06]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.autoStartBridge)}
                    onChange={(e) => updatePrefs({ autoStartBridge: e.target.checked })}
                    className="accent-[var(--th-accent)] cursor-pointer"
                  />
                  Auto-start when bridge armed
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.hotkeysEnabled)}
                    onChange={(e) => updatePrefs({ hotkeysEnabled: e.target.checked })}
                    className="accent-[var(--th-accent)] cursor-pointer"
                  />
                  Global shortcuts while live (Ctrl+Shift+M / B)
                </label>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
