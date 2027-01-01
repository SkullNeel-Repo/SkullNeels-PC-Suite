import { useState } from 'react';
import {
  Mic,
  Radio,
  Sparkles,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ShieldCheck,
  Square,
  AudioWaveform
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';

/**
 * NVIDIA Broadcast-style 4-step guided walkthrough for Voice Input Studio.
 * Reads live state from VoiceStudioContext so users can configure, test,
 * and turn on noise suppression / Discord routing from left to right.
 */
export default function VoiceStudioWalkthrough({
  onJumpToBridge = null,
  onJumpToReadiness = null,
  onOpenSetupWizard = null
}) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const [collapsed, setCollapsed] = useState(false);

  const {
    prefs,
    prioritizedInputDevices,
    windowsEndpoints,
    isScanningDevices,
    refreshDevices,
    autoVoiceRoute,
    isActive,
    bypassAll,
    reconnectState,
    startSession,
    stopSession,
    discordReadiness,
    validatingDiscord,
    validateDiscordVoice,
    setWizardOpen
  } = useVoiceStudio();

  const hasChromiumNamedMic = prioritizedInputDevices.some((d) => Boolean(String(d?.label || '').trim()));
  const winPhysicalMics = (windowsEndpoints?.inputs || []).filter((n) => !/\b(voicemeeter\s+out|cable\s+output)\b/i.test(String(n || '')));
  const isLoopback = (lbl) => /\b(voicemeeter\s+out|cable\s+output)\b/i.test(String(lbl || ''));
  const hasNamedMic = hasChromiumNamedMic || winPhysicalMics.length > 0;
  const selectedMicObj = prioritizedInputDevices.find((d) => d.deviceId === prefs?.selectedDeviceId);
  const safeSelectedObjLabel = selectedMicObj?.label && !isLoopback(selectedMicObj.label) ? selectedMicObj.label : '';
  const safePrefLabel = prefs?.selectedDeviceLabel && !isLoopback(prefs.selectedDeviceLabel) ? prefs.selectedDeviceLabel : '';
  const firstPhysicalChromium = prioritizedInputDevices.find((d) => Boolean(String(d?.label || '').trim()) && !isLoopback(d.label))?.label || '';
  const rawMicLabel = safeSelectedObjLabel
    || safePrefLabel
    || winPhysicalMics[0]
    || firstPhysicalChromium
    || 'Click Re-Scan to load names';
  const selectedMicLabel = String(rawMicLabel || '').replace(/^(?:default|communications)\s*-\s*/i, '').trim() || rawMicLabel;

  const step1Done = hasNamedMic;
  const step2Done = !autoVoiceRoute?.needsVirtualBridge;
  const step3Done = isActive && !bypassAll;
  const step4Done = discordReadiness?.overall === 'ready';

  const completedSteps = [step1Done, step2Done, step3Done, step4Done].filter(Boolean).length;
  const progressRatio = completedSteps / 4;

  // Highlight the first incomplete step just like a guided NVIDIA Broadcast setup flow
  const activeStepNum = !step1Done ? 1 : (!step2Done ? 2 : (!step3Done ? 3 : (!step4Done ? 4 : 0)));

  const cardCls = isLight ? 'chrono-plate bg-white border-slate-200' : 'chrono-plate border-white/[0.08]';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.08]';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.12] text-slate-100 hover:border-white/25 hover:bg-white/[0.08]';

  const stepTileCls = (done, num) => {
    if (done) {
      return isLight
        ? 'bg-emerald-50/80 border-emerald-300 text-slate-900'
        : 'bg-emerald-500/[0.07] border-emerald-400/35 text-slate-100';
    }
    if (activeStepNum === num) {
      return isLight
        ? 'bg-white border-[var(--th-accent)] ring-1 ring-[var(--th-accent)]/35 text-slate-900'
        : 'bg-[var(--th-accent)]/[0.07] border-[var(--th-accent)]/55 ring-1 ring-[var(--th-accent)]/25 text-slate-100';
    }
    return wellCls;
  };

  const numBadgeCls = (done, num) => {
    if (done) return 'bg-emerald-500/20 text-emerald-400 border-emerald-400/40';
    if (activeStepNum === num) return 'bg-[var(--th-accent)] text-slate-950 border-[var(--th-accent)]';
    return isLight
      ? 'bg-slate-200 text-slate-600 border-slate-300'
      : 'bg-white/[0.08] text-slate-300 border-white/15';
  };

  return (
    <section
      role="region"
      aria-label="Voice Studio step-by-step setup walkthrough"
      className={`rounded-2xl border overflow-hidden ${cardCls}`}
    >
      {/* Top GPU-composited completion hairline */}
      <div className={`h-[3px] w-full ${isLight ? 'bg-slate-200' : 'bg-white/[0.08]'}`}>
        <div
          className={`h-full w-full origin-left transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            completedSteps === 4 ? 'bg-emerald-400' : 'bg-[var(--th-accent)]'
          }`}
          style={{ transform: `scaleX(${progressRatio.toFixed(4)})` }}
        />
      </div>

      <div className="p-4 space-y-3">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
            <h3 className="text-[13.5px] font-bold tracking-tight">
              Quick Setup Walkthrough
            </h3>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10.5px] font-mono font-semibold tabular-nums ${
                completedSteps === 4
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-400'
                  : 'border-[var(--th-accent)]/40 text-[var(--th-accent)]'
              }`}
            >
              {completedSteps === 4 ? '4/4 Ready' : `Step ${activeStepNum} of 4 · ${completedSteps}/4 Done`}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenSetupWizard && (
              <button
                type="button"
                id="voice-setup-wizard-btn"
                onClick={onOpenSetupWizard}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer bg-[var(--th-accent)] text-slate-950 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)]"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                60s Setup Wizard
              </button>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11.5px] font-medium cursor-pointer ${btnCls}`}
            >
              {collapsed ? <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />}
              {collapsed ? 'Show Guide' : 'Hide Guide'}
            </button>
          </div>
        </div>

        {/* 4-Step NVIDIA Broadcast-Style Flow */}
        {!collapsed && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {/* Step 1: Microphone */}
            <div className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-colors ${stepTileCls(step1Done, 1)}`}>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-bold">
                    <span className={`w-5 h-5 rounded-full border text-[10.5px] font-mono font-bold inline-flex items-center justify-center ${numBadgeCls(step1Done, 1)}`}>
                      {step1Done ? <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> : '1'}
                    </span>
                    <Mic className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                    Choose Mic
                  </span>
                  <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: step1Done ? '#34d399' : 'var(--text-muted)' }}>
                    {step1Done ? 'Ready' : 'Action'}
                  </span>
                </div>
                <p className="text-[11px] leading-snug truncate" title={selectedMicLabel} style={{ color: 'var(--text-muted)' }}>
                  {selectedMicLabel}
                </p>
              </div>
              <button
                type="button"
                disabled={isScanningDevices}
                onClick={() => refreshDevices({ unlockLabels: true })}
                className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer disabled:opacity-60 ${btnCls}`}
              >
                <RefreshCw className={`w-3 h-3 ${isScanningDevices ? 'animate-spin' : ''}`} aria-hidden="true" />
                {isScanningDevices ? 'Scanning...' : 'Re-Scan Mics'}
              </button>
            </div>

            {/* Step 2: Virtual Bridge / GPU Route */}
            <div className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-colors ${stepTileCls(step2Done, 2)}`}>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-bold">
                    <span className={`w-5 h-5 rounded-full border text-[10.5px] font-mono font-bold inline-flex items-center justify-center ${numBadgeCls(step2Done, 2)}`}>
                      {step2Done ? <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> : '2'}
                    </span>
                    <Radio className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                    Voice Bridge
                  </span>
                  <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: step2Done ? '#34d399' : '#f59e0b' }}>
                    {step2Done ? 'Linked' : 'Needed'}
                  </span>
                </div>
                <p className="text-[11px] leading-snug truncate" title={autoVoiceRoute?.shortLabel} style={{ color: 'var(--text-muted)' }}>
                  {step2Done
                    ? (autoVoiceRoute?.shortLabel || 'GPU / Bridge detected')
                    : 'Optional for NVIDIA/AMD GPU mic'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => (onJumpToBridge ? onJumpToBridge() : setWizardOpen(true))}
                className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer ${
                  !step2Done ? 'bg-amber-500/15 border-amber-400/40 text-amber-300' : btnCls
                }`}
              >
                <Radio className="w-3 h-3" aria-hidden="true" />
                {step2Done ? 'View Bridge' : 'Install Bridge'}
              </button>
            </div>

            {/* Step 3: Turn On Effects (NVIDIA Broadcast-style hero toggle) */}
            <div className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-colors ${stepTileCls(step3Done, 3)}`}>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-bold">
                    <span className={`w-5 h-5 rounded-full border text-[10.5px] font-mono font-bold inline-flex items-center justify-center ${numBadgeCls(step3Done, 3)}`}>
                      {step3Done ? <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> : '3'}
                    </span>
                    <AudioWaveform className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                    Noise Removal
                  </span>
                  <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: step3Done ? '#34d399' : 'var(--text-muted)' }}>
                    {isActive ? (bypassAll ? 'Raw' : 'Live') : 'Off'}
                  </span>
                </div>
                <p className="text-[11px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {isActive
                    ? (bypassAll ? 'Bypassed — raw mic active' : 'Live cleanup active · monitor & A/B below')
                    : 'Start Auto Studio to enable live cleanup'}
                </p>
              </div>
              <button
                type="button"
                onClick={isActive || reconnectState !== 'idle' ? stopSession : () => startSession()}
                className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer transition-colors ${
                  isActive || reconnectState !== 'idle'
                    ? (isLight ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-red-500 text-white hover:bg-red-600')
                    : 'bg-[var(--th-accent)] text-slate-950 hover:opacity-95'
                }`}
              >
                {isActive || reconnectState !== 'idle'
                  ? <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                  : <Mic className="w-3 h-3" aria-hidden="true" />}
                {isActive ? 'Stop Studio' : reconnectState !== 'idle' ? 'Cancel' : 'Start Auto Studio'}
              </button>
            </div>

            {/* Step 4: Verify & Connect to Discord */}
            <div className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-colors ${stepTileCls(step4Done, 4)}`}>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-bold">
                    <span className={`w-5 h-5 rounded-full border text-[10.5px] font-mono font-bold inline-flex items-center justify-center ${numBadgeCls(step4Done, 4)}`}>
                      {step4Done ? <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> : '4'}
                    </span>
                    <ShieldCheck className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                    Link Discord
                  </span>
                  <span className="text-[10px] font-mono tabular-nums" style={{ color: step4Done ? '#34d399' : 'var(--text-muted)' }}>
                    {discordReadiness?.passedCount ?? 0}/{discordReadiness?.totalCount ?? 5}
                  </span>
                </div>
                <p className="text-[11px] leading-snug truncate" title={discordReadiness?.expectedDevice} style={{ color: 'var(--text-muted)' }}>
                  Pick: {discordReadiness?.expectedDevice || 'Virtual Mic'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={validatingDiscord}
                  onClick={() => {
                    validateDiscordVoice();
                    onJumpToReadiness?.();
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer disabled:opacity-55 ${btnCls}`}
                >
                  <RefreshCw className={`w-3 h-3 ${validatingDiscord ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {validatingDiscord ? 'Checking...' : 'Check'}
                </button>
                <button
                  type="button"
                  onClick={() => setWizardOpen(true)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer ${btnCls}`}
                >
                  Guide
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
