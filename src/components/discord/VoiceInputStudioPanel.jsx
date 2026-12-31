import { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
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
  ShieldCheck
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import { isVirtualCableLabel, VOICE_FOCUS_MODES } from '../../utils/voiceDspMath.mjs';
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
import VoiceprintCard from './VoiceprintCard';
import ProModeToneDrawer from './ProModeToneDrawer';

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
    recordSideBySideSample,
    recording,
    autoVoiceRoute,
    autoStages,
    bridgeDiagnostics,
    humDetectedHz,
    gpuComputeTelemetry,
    leakCancelMode,
    workletStats,
    ringHealth,
    resourceUsage,
    useDedicatedHost,
    hostWavePreview,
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
    listenMode,
    setListenMode,
    bridgeStatus,
    bridgeNote,
    voicemeeterRunning,
    launchVoicemeeter,
    bridgeLoopbackState,
    bridgeLoopbackResult,
    verifyBridgeLoopback,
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
    wizardOpen,
    setWizardOpen,
    startSession,
    stopSession,
    openMicPrivacy,
    openSoundSettings,
    rawAnalyserRef,
    cleanAnalyserRef
  } = useVoiceStudio();

  const [diagOpen, setDiagOpen] = useState(false);
  const [step2Open, setStep2Open] = useState(false);
  const [copiedDiscordName, setCopiedDiscordName] = useState(false);
  const [showBridgeHelperInDiag, setShowBridgeHelperInDiag] = useState(false);
  const canvasRef = useRef(null);

  // Throttled ~25 FPS minimal visualizer — strictly cancels rAF when hidden/sleeping (zero tray GPU/CPU)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const drawIdle = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth || 320;
      const height = canvas.clientHeight || 56;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      const g = canvas.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, height);
      g.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(226, 232, 240, 0.16)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(0, height / 2);
      g.lineTo(width, height / 2);
      g.stroke();
    };

    if (!isActive) {
      drawIdle();
      return undefined;
    }

    if (useDedicatedHost) {
      if (!hostWavePreview?.clean?.length) {
        drawIdle();
        return undefined;
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth || 320;
      const height = canvas.clientHeight || 56;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      const g = canvas.getContext('2d');
      if (!g) return undefined;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, height);
      const accent = getComputedStyle(canvas).getPropertyValue('--th-accent').trim() || '#f97316';
      const rawArr = hostWavePreview.raw || hostWavePreview.clean;
      const cleanArr = hostWavePreview.clean;
      if (prefs.vizMode === 'spectrum') {
        const bars = Math.min(36, cleanArr.length);
        const gap = 3;
        const barW = Math.max(2, (width - gap * (bars - 1)) / bars);
        for (let i = 0; i < bars; i += 1) {
          const v = Math.min(1, Math.abs(cleanArr[i]) * 4.5);
          const bh = Math.max(2, v * (height - 8));
          g.fillStyle = bypassAll ? '#f59e0b' : accent;
          g.globalAlpha = 0.25 + v * 0.75;
          g.fillRect(i * (barW + gap), height - bh - 4, barW, bh);
        }
        g.globalAlpha = 1;
      } else {
        g.strokeStyle = isLight ? 'rgba(100,116,139,0.38)' : 'rgba(148,163,184,0.3)';
        g.lineWidth = 1.25;
        g.beginPath();
        for (let i = 0; i < rawArr.length; i += 1) {
          const x = (i / Math.max(1, rawArr.length - 1)) * width;
          const y = height / 2 + rawArr[i] * (height * 0.44);
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();

        g.strokeStyle = bypassAll ? '#f59e0b' : accent;
        g.lineWidth = 2;
        g.beginPath();
        for (let i = 0; i < cleanArr.length; i += 1) {
          const x = (i / Math.max(1, cleanArr.length - 1)) * width;
          const y = height / 2 + cleanArr[i] * (height * 0.44);
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
      return undefined;
    }

    let rafId = 0;
    let lastDrawMs = 0;
    let rawBuf = null;
    let cleanBuf = null;
    let freqBuf = null;

    const renderFrame = (now) => {
      if (document.visibilityState !== 'visible' || document.documentElement.getAttribute('data-visual-sleep') === 'true') {
        rafId = 0;
        return;
      }
      if (now - lastDrawMs < 40) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }
      lastDrawMs = now;

      const rawAn = rawAnalyserRef.current;
      const cleanAn = cleanAnalyserRef.current;
      if (!rawAn || !cleanAn) {
        rafId = 0;
        return;
      }

      if (!rawBuf || rawBuf.length !== rawAn.fftSize) rawBuf = new Float32Array(rawAn.fftSize);
      if (!cleanBuf || cleanBuf.length !== cleanAn.fftSize) cleanBuf = new Float32Array(cleanAn.fftSize);
      if (!freqBuf || freqBuf.length !== cleanAn.frequencyBinCount) freqBuf = new Uint8Array(cleanAn.frequencyBinCount);

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth || 320;
      const height = canvas.clientHeight || 56;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      const g = canvas.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, height);

      const accent = getComputedStyle(canvas).getPropertyValue('--th-accent').trim() || '#f97316';
      if (prefs.vizMode === 'spectrum') {
        cleanAn.getByteFrequencyData(freqBuf);
        const bars = 36;
        const gap = 3;
        const barW = Math.max(2, (width - gap * (bars - 1)) / bars);
        for (let i = 0; i < bars; i += 1) {
          const idx = Math.floor((i / bars) * (freqBuf.length * 0.65));
          const v = freqBuf[idx] / 255;
          const bh = Math.max(2, v * (height - 8));
          g.fillStyle = accent;
          g.globalAlpha = 0.25 + v * 0.75;
          g.fillRect(i * (barW + gap), height - bh - 4, barW, bh);
        }
        g.globalAlpha = 1;
      } else {
        rawAn.getFloatTimeDomainData(rawBuf);
        cleanAn.getFloatTimeDomainData(cleanBuf);
        g.strokeStyle = isLight ? 'rgba(100,116,139,0.38)' : 'rgba(148,163,184,0.3)';
        g.lineWidth = 1.25;
        g.beginPath();
        for (let i = 0; i < rawBuf.length; i += 4) {
          const x = (i / (rawBuf.length - 1)) * width;
          const y = height / 2 + rawBuf[i] * (height * 0.44);
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();

        g.strokeStyle = bypassAll ? '#f59e0b' : accent;
        g.lineWidth = 2;
        g.beginPath();
        for (let i = 0; i < cleanBuf.length; i += 4) {
          const x = (i / (cleanBuf.length - 1)) * width;
          const y = height / 2 + cleanBuf[i] * (height * 0.44);
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
      rafId = requestAnimationFrame(renderFrame);
    };

    const syncLoop = () => {
      if (document.visibilityState === 'visible' && document.documentElement.getAttribute('data-visual-sleep') !== 'true') {
        if (!rafId) rafId = requestAnimationFrame(renderFrame);
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    syncLoop();
    document.addEventListener('visibilitychange', syncLoop);
    const mo = new MutationObserver(syncLoop);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-visual-sleep'] });
    return () => {
      document.removeEventListener('visibilitychange', syncLoop);
      mo.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isActive, useDedicatedHost, hostWavePreview, isLight, prefs.vizMode, bypassAll, rawAnalyserRef, cleanAnalyserRef]);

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

      {/* NVIDIA Broadcast-style 4-Step Guided Walkthrough */}
      <VoiceStudioWalkthrough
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
                title={`Total CPU ${resourceUsage.totalCpuPct}% · Audio Host ${resourceUsage.audioHostCpuPct}% / ${resourceUsage.audioHostRamMb} MB · UI ${resourceUsage.uiCpuPct}% / ${resourceUsage.uiRamMb} MB · Tray target <= 3% CPU / <= 1% GPU`}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-mono tabular-nums whitespace-nowrap ${
                  resourceUsage.totalCpuPct <= (resourceUsage.inTray ? 3 : 8)
                    ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-300'
                    : 'bg-amber-500/12 border-amber-400/35 text-amber-300'
                }`}
              >
                CPU {resourceUsage.totalCpuPct}% · Audio {resourceUsage.audioHostRamMb} MB
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                      <span className="px-2 py-0.5 rounded-md border text-[10.5px] font-semibold shrink-0" style={{ borderColor: 'var(--th-accent)', color: 'var(--th-accent)' }}>
                        Bridge: {autoVoiceRoute.needsVirtualBridge ? 'Needed' : outputIsVoicemeeter ? 'Voicemeeter' : outputIsVirtualCable ? 'VB-CABLE' : 'GPU Direct'}
                      </span>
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

          {/* Engine Mode Selector + Transparent / Broadcast Polish preset + Voice Focus */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Live voice engine mode">
              <span className="text-[11px] font-semibold mr-1" style={{ color: 'var(--text-muted)' }}>
                Engine
              </span>
              {ENGINE_MODE_OPTIONS.map((opt) => {
                const selected = (prefs.engineMode || 'auto') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.desc}
                    aria-pressed={selected}
                    onClick={() => setEngineMode?.(opt.id)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                      selected
                        ? 'border-[var(--th-accent)]/60 text-[var(--th-accent)]'
                        : btnCls
                    }`}
                    style={selected ? { backgroundColor: 'color-mix(in srgb, var(--th-accent) 14%, transparent)' } : undefined}
                  >
                    {opt.label}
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
              <label
                title="Keep OFF for headsets/headphones so game or Discord audio never ducks or eats your words. Turn ON only if using open speakers."
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer whitespace-nowrap ${btnCls}`}
              >
                <input
                  type="checkbox"
                  checked={Boolean(prefs.echoCancel)}
                  onChange={(e) => updatePrefs({ echoCancel: e.target.checked })}
                  className="accent-[var(--th-accent)] cursor-pointer"
                />
                Echo Cancel (Speakers)
              </label>

              <button
                type="button"
                disabled={!isActive || recording}
                onClick={() => recordSideBySideSample?.()}
                title={isActive ? 'Record a quick sample to compare raw vs cleaned voice' : 'Start Auto Studio first to test your mic'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50 ${btnCls}`}
              >
                <Mic className="w-3 h-3 text-[var(--th-accent)]" aria-hidden="true" />
                {recording ? 'Testing...' : 'Test My Mic (5s)'}
              </button>
            </div>
          </div>

          {/* Minimal Waveform / Spectrum Canvas */}
          <div className={`rounded-lg border px-2 py-1 overflow-hidden ${isLight ? 'bg-white border-slate-200' : 'bg-black/25 border-white/[0.06]'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5">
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
                    {' · '}Tone {workletStats.toneMatchPct}%{' · '}{glitchCount === 0 ? '0 glitches' : `${glitchCount} glitches`}
                  </span>
                )}
              </span>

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

              <div className="flex flex-wrap items-center gap-2">
                {/* Real-time GPU Compute Load Meter (WebGPU shader dispatch % or system GPU %) */}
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

                <div className={`inline-flex p-0.5 rounded-md border text-[10.5px] font-medium ${isLight ? 'bg-slate-100 border-slate-200' : 'bg-white/[0.04] border-white/[0.08]'}`}>
                  {['waveform', 'spectrum'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updatePrefs({ vizMode: mode })}
                      className={`px-2 py-0.5 rounded capitalize cursor-pointer ${
                        prefs.vizMode === mode ? 'bg-[var(--th-accent)] text-slate-950 font-semibold' : ''
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <canvas
              ref={canvasRef}
              className="w-full h-[56px] block"
              aria-label={`Live microphone ${prefs.vizMode} visualizer`}
            />
          </div>

          {/* Raw vs Enhanced Meters + Headphone A/B Monitor */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-center pt-0.5">
            <div className="grid grid-cols-2 gap-3 text-[11px] font-mono tabular-nums">
              <div>
                <div className="flex justify-between mb-1">
                  <span style={{ color: 'var(--text-muted)' }}>Raw</span>
                  <span>{Math.round(inputDb)} dB</span>
                </div>
                <div className={`h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
                  <div
                    className="h-full bg-slate-400 transition-transform duration-75 origin-left"
                    style={{ transform: `scaleX(${meterPct(inputDb) / 100})` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span style={{ color: 'var(--text-muted)' }}>{bypassAll ? 'Bypassed' : 'Enhanced'}</span>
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

            <div className={`inline-flex p-0.5 rounded-lg border gap-0.5 shrink-0 ${isLight ? 'bg-white border-slate-200' : 'bg-black/25 border-white/[0.08]'}`} role="group" aria-label="Headphone monitor">
              {[
                { id: 'off', label: 'Off', icon: VolumeX },
                { id: 'raw', label: 'Raw', icon: Volume2 },
                { id: 'clean', label: 'Enhanced', icon: Volume2 }
              ].map((m) => {
                const Icon = m.icon;
                const active = listenMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setListenMode(m.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                      active ? 'bg-[var(--th-accent)] text-slate-950 font-semibold' : ''
                    }`}
                  >
                    <Icon className="w-3 h-3" aria-hidden="true" />
                    {m.label}
                  </button>
                );
              })}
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

      {/* Live Side-by-Side Raw vs Cleaned Audio Comparison Player + Export WAV / Report */}
      <RawVsCleanedPlayer />

      {/* 1-Click VB-CABLE / Voicemeeter Virtual Bridge Installer Helper Card (fallback section when bridge missing) */}
      {autoVoiceRoute.needsVirtualBridge && (
        <div ref={bridgeSectionRef}>
          <VirtualBridgeInstallerCard />
        </div>
      )}

      {/* Step 2 — Advanced Tweaks (collapsed by default so Step 1 stays uncluttered & Spectrogram stays unmounted) */}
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
            <span className="px-2 py-0.5 rounded-full border border-[var(--th-accent)]/45 text-[var(--th-accent)] text-[10.5px] font-bold uppercase tracking-wide whitespace-nowrap">
              Step 2
            </span>
            <span className="text-[13.5px] font-bold">Advanced Tweaks</span>
            {!step2Open && (
              <span className="text-[11.5px] truncate hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
                Only My Voice · Neural Packs · De-Esser · Plosive · De-Reverb · Clarity · EQ · Spectrogram · Discord Check
              </span>
            )}
          </div>
          <span className="text-[11px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
            {step2Open ? 'Hide' : 'Optional'}
          </span>
        </button>

        {step2Open && (
          <div className={`px-4 pb-4 pt-3 border-t space-y-3 ${borderCls}`}>
            {/* Only My Voice (Local Acoustic Voiceprint + Verified Optional Neural Packs) */}
            <VoiceprintCard />

            {/* Optional Pro Mode Tone Drawer (collapsed by default) */}
            <ProModeToneDrawer />

            {/* One-Click Discord Voice Readiness Validator Card */}
            <div ref={readinessSectionRef}>
              <DiscordReadinessValidatorCard />
            </div>

            {/* Live Audio Spectrogram Test Bench (unmounted when Step 2 is collapsed for ~0% idle GPU) */}
            <SpectrogramTestBench />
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
                {liveRateHz ? `${Math.round(liveRateHz / 1000)} kHz` : '48 kHz'} · {autoVoiceRoute.shortLabel} · {bridgeDiagnostics?.driftPpm ? `${bridgeDiagnostics.driftPpm > 0 ? '+' : ''}${bridgeDiagnostics.driftPpm} ppm drift · ` : ''}Leak Fix: {leakCancelMode === 'aec' ? 'Built-in AEC' : 'Off'}
              </span>
            )}
          </div>
          <span className="text-[11px] font-semibold shrink-0" style={{ color: sampleRateWarning ? '#f59e0b' : 'var(--text-muted)' }}>
            {sampleRateWarning ? `${(sampleRateWarning.actualHz / 1000).toFixed(1)} kHz check` : '48 kHz OK'}
          </span>
        </button>

        {diagOpen && (
          <div className={`px-4 pb-4 pt-3 border-t space-y-3 ${borderCls}`}>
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
                    <div>Dynamic Cuts: <strong>De-Ess {workletStats.deEssCutDb ?? 0} dB · Plosive {workletStats.plosiveCutDb ?? 0} dB · De-Reverb {workletStats.deReverbCutDb ?? 0} dB · Speaker {workletStats.speakerGateDb ?? 0} dB</strong></div>
                  )}
                  <div>Echo Cancel: <strong>{leakCancelMode === 'aec' ? 'Built-in Adaptive Echo Cancellation' : 'Off (headset-safe)'}</strong></div>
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
