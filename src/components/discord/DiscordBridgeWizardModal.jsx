import { useState, useEffect } from 'react';
import { X, CheckCircle2, Radio, Mic, ShieldCheck, Copy, Check, RefreshCw, SlidersHorizontal, Download, ExternalLink, AlertTriangle } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import { isVirtualCableLabel } from '../../utils/voiceDspMath.mjs';
import { getCleanVirtualBridgeOutputs } from '../../utils/webGpuVoiceEngine.mjs';
import StudioDialog from './StudioDialog';

export default function DiscordBridgeWizardModal({ isOpen, onClose }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const {
    outputDevices,
    virtualCableOutputs,
    refreshDevices,
    prefs,
    updatePrefs,
    isActive,
    startSession,
    bridgeStatus,
    autoVoiceRoute,
    selectBridgeMode,
    discordReadiness,
    bridgeInstallState,
    bridgeInstallNote,
    installVoicemeeterBridge,
    openVbCableUrl,
    calibration,
    openSoundSettings
  } = useVoiceStudio();

  const [step, setStep] = useState(0);
  const [copiedDb, setCopiedDb] = useState(false);
  const [copiedDevice, setCopiedDevice] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [showCableInstall, setShowCableInstall] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setStep(0);
      setCopyError('');
      setShowCableInstall(false);
    }
  }, [isOpen]);

  const hasCable = virtualCableOutputs.length > 0;
  const detectedModes = Array.isArray(autoVoiceRoute?.availableBridgeModes) ? autoVoiceRoute.availableBridgeModes : [];
  const showInstallChoices = detectedModes.length === 0 || showCableInstall;
  const selectedOut = outputDevices.find((o) => o.deviceId === prefs.selectedOutputId);
  const cableSelected = Boolean(selectedOut && isVirtualCableLabel(selectedOut.label));
  const recDb = calibration?.discordSensitivityDb ?? prefs.gateThresholdDb;
  const expectedDevice = discordReadiness?.expectedDevice || autoVoiceRoute?.discordInputDevice || 'CABLE Output (VB-Audio Virtual Cable)';
  const isInstalling = bridgeInstallState === 'installing' || bridgeInstallState === 'rescanning';

  const cardCls = isLight ? 'bg-white border-slate-200 text-slate-900' : 'chrono-plate border-white/15 text-slate-100';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.1]';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.12] text-slate-100 hover:border-white/25';

  const handleEnableBridge = async () => {
    updatePrefs({ bridgeAutoOn: true });
    if (!isActive) {
      await startSession();
    }
  };

  const handleCopyDb = () => {
    setCopyError('');
    if (!navigator.clipboard?.writeText) {
      setCopyError('Clipboard access unavailable — copy the value manually.');
      return;
    }
    navigator.clipboard.writeText(`${recDb} dB`).then(() => {
      setCopiedDb(true);
      setTimeout(() => setCopiedDb(false), 1800);
    }).catch(() => {
      setCopyError('Clipboard access blocked — copy the value manually.');
    });
  };

  const handleCopyDevice = () => {
    setCopyError('');
    if (!navigator.clipboard?.writeText) {
      setCopyError('Clipboard access unavailable — copy the device name manually.');
      return;
    }
    navigator.clipboard.writeText(expectedDevice).then(() => {
      setCopiedDevice(true);
      setTimeout(() => setCopiedDevice(false), 1800);
    }).catch(() => {
      setCopyError('Clipboard access blocked — copy the device name manually.');
    });
  };

  const steps = [
    { id: 'cable', label: '1. Virtual Bridge' },
    { id: 'route', label: '2. Route 48 kHz' },
    { id: 'discord', label: '3. Discord Setup' }
  ];

  return (
    <StudioDialog
      isOpen={isOpen}
      onClose={onClose}
      labelledBy="bridge-wizard-title"
      maxWidthClass="max-w-xl"
    >
      <div>
        <div className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
          <div className="min-w-0">
            <h2 id="bridge-wizard-title" className="text-[16px] font-bold flex items-center gap-2">
              <Radio className="w-4 h-4 text-[var(--th-accent)]" aria-hidden="true" />
              Guided Discord Mic Bridge Wizard
            </h2>
            <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              100% user-mode &amp; anti-cheat safe · VB-CABLE direct wire recommended.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup wizard"
            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${isLight ? 'hover:bg-slate-200 text-slate-600' : 'hover:bg-white/10 text-slate-300'}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
        {/* Step pills */}
        <div className="flex items-center gap-2">
          {steps.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(idx)}
              className={`flex-1 py-1.5 px-2.5 rounded-lg border text-[12px] font-semibold cursor-pointer transition-colors ${
                step === idx
                  ? 'bg-[var(--th-accent)] border-[var(--th-accent)] text-slate-950'
                  : wellCls
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="space-y-4">
          {step === 0 && (
            <div className={`rounded-xl border p-4 space-y-3 ${wellCls}`}>
              <div className="flex items-start gap-2.5">
                {hasCable || !autoVoiceRoute.needsVirtualBridge ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Radio className="w-5 h-5 text-[var(--th-accent)] shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="text-[13.5px] font-bold">
                    {!autoVoiceRoute.needsVirtualBridge
                      ? (hasCable ? 'Local Virtual Audio Bridge Detected' : `${autoVoiceRoute.shortLabel} (No Cable Needed)`)
                      : 'Add a Safe Virtual Audio Bridge'}
                  </div>
                  <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {hasCable
                      ? `Found ${virtualCableOutputs.map((c) => c.label).join(', ')}. VB-CABLE is recommended for zero-setup direct routing to Discord.`
                      : !autoVoiceRoute.needsVirtualBridge
                        ? autoVoiceRoute.summary
                        : 'No GPU vendor mic was detected. Start with free, WHQL-signed VB-CABLE (Direct Wire: CABLE Input → CABLE Output, zero mixer app needed), or optionally install Voicemeeter via Winget if you want a full mixer.'}
                  </p>
                </div>
              </div>
              {detectedModes.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11.5px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                    Detected Bridge Modes — choose one to use:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="Detected bridge modes">
                    {detectedModes.map((m) => {
                      const isCurrent = m.kind === 'gpu_vendor'
                        ? (autoVoiceRoute.routeId === m.id || prefs.selectedDeviceId === m.deviceId)
                        : (autoVoiceRoute.bridgeOutputId === m.deviceId || prefs.selectedOutputId === m.deviceId);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          aria-pressed={isCurrent}
                          onClick={() => selectBridgeMode?.(m)}
                          className={`text-left rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                            isCurrent
                              ? 'border-[var(--th-accent)] text-[var(--th-accent)]'
                              : btnCls
                          }`}
                          style={isCurrent ? { backgroundColor: 'color-mix(in srgb, var(--th-accent) 12%, transparent)' } : undefined}
                        >
                          <div className="text-[12.5px] font-bold flex items-center justify-between gap-2">
                            <span>{m.label}</span>
                            <span className="text-[10px] font-mono uppercase opacity-80">
                              {isCurrent ? 'Selected' : (m.kind === 'gpu_vendor' ? 'GPU' : 'Bridge')}
                            </span>
                          </div>
                          <div className="text-[11px] mt-0.5 opacity-80" style={{ color: 'var(--text-muted)' }}>
                            {m.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {bridgeInstallState !== 'idle' && (
                <div className={`text-[11.5px] ${bridgeInstallState === 'error' ? 'text-red-400' : bridgeInstallState === 'ready' ? 'text-emerald-400' : ''}`}>
                  {bridgeInstallNote}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {showInstallChoices ? (
                  <>
                    <button
                      type="button"
                      onClick={openVbCableUrl}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--th-accent)] text-slate-950 text-[12.5px] font-semibold cursor-pointer"
                    >
                      Get VB-CABLE (Recommended)
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isInstalling}
                      onClick={installVoicemeeterBridge}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-[12px] font-semibold cursor-pointer disabled:opacity-55 ${btnCls}`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      {isInstalling ? 'Installing...' : 'Optional: Install Voicemeeter'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowCableInstall(true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-[12px] font-medium cursor-pointer ${btnCls}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Add Virtual Cable
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => refreshDevices({ unlockLabels: true })}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-[12px] font-medium cursor-pointer ${btnCls}`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Re-scan Audio Devices
                </button>
                <button
                  type="button"
                  onClick={openSoundSettings}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-[12px] font-medium cursor-pointer ${btnCls}`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Windows Sound Settings
                </button>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className={`rounded-xl border p-4 space-y-3 ${wellCls}`}>
              <label htmlFor="wizard-cable-select" className="block text-[13px] font-bold">
                Pick Your Virtual Cable Input Target
              </label>
              <select
                id="wizard-cable-select"
                value={prefs.selectedOutputId}
                onChange={(e) => updatePrefs({ selectedOutputId: e.target.value })}
                className={`w-full px-3 py-2 rounded-lg border text-[12.5px] cursor-pointer focus:outline-none focus:border-[var(--th-accent)] ${cardCls}`}
              >
                <option value="">Choose virtual cable (e.g. CABLE Input / Voicemeeter)...</option>
                {getCleanVirtualBridgeOutputs(outputDevices).map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.displayLabel}{d.discordPair ? ` → Discord: ${d.discordPair}` : (d.isBridge ? ' (Virtual Bridge)' : '')}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[12px]" style={{ color: bridgeStatus === 'active' ? '#34d399' : 'var(--text-muted)' }}>
                  {bridgeStatus === 'active'
                    ? 'Live voice stream is flowing to your virtual cable.'
                    : cableSelected
                      ? 'Ready — click below to arm the bridge & start live audio.'
                      : 'Select CABLE Input (not your speakers) to prevent feedback.'}
                </span>
                <button
                  type="button"
                  onClick={handleEnableBridge}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--th-accent)] text-slate-950 text-[12.5px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Mic className="w-3.5 h-3.5" />
                  {isActive && bridgeStatus === 'active' ? 'Bridge Live' : 'Enable & Start Engine'}
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className={`rounded-xl border p-4 space-y-3 ${wellCls}`}>
              <div className="flex items-center gap-2 text-[13.5px] font-bold">
                <ShieldCheck className="w-4 h-4 text-[var(--th-accent)]" />
                Confirm These Settings in Discord
              </div>

              <div className={`rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${isLight ? 'bg-white border-slate-200' : 'bg-black/20 border-white/10'}`}>
                <div className="min-w-0 text-[12px]">
                  <span className="opacity-75 mr-1">Discord Input Device:</span>
                  <strong className="font-mono text-[var(--th-accent)]">{expectedDevice}</strong>
                </div>
                <button
                  type="button"
                  onClick={handleCopyDevice}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11.5px] font-medium cursor-pointer shrink-0 ${btnCls}`}
                >
                  {copiedDevice ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedDevice ? 'Copied' : 'Copy Name'}
                </button>
              </div>

              <ol className="list-decimal list-inside space-y-2 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                <li>Open <strong>Discord → User Settings → Voice &amp; Video</strong>.</li>
                <li>Set <strong>Input Device</strong> to <strong>{expectedDevice}</strong>.</li>
                <li>Set <strong>Noise Suppression (Krisp)</strong> to <strong>None</strong> whenever <strong>Voice Studio RNNoise / Echo Shield</strong> or a <strong>GPU mic driver</strong> (NVIDIA Broadcast / AMD Noise Suppression) is active.</li>
                <li>Turn <strong>Automatic Gain Control</strong> <strong>Off</strong> and keep Windows mic level at <strong>80–95%</strong>.</li>
              </ol>

              {copyError && (
                <div className="flex items-center gap-1.5 text-[11.5px] text-amber-400" role="alert">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{copyError}</span>
                </div>
              )}

              <div className={`pt-2 border-t flex flex-wrap items-center justify-between gap-2 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                <span className="text-[12px] font-mono tabular-nums">
                  Suggested Discord Sensitivity: <strong>{recDb} dB</strong>
                </span>
                <button
                  type="button"
                  onClick={handleCopyDb}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-medium cursor-pointer ${btnCls}`}
                >
                  {copiedDb ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedDb ? 'Copied' : 'Copy dB'}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className={`px-3.5 py-2 rounded-lg border text-[12.5px] font-medium cursor-pointer disabled:opacity-40 ${btnCls}`}
            >
              Back
            </button>
            {step < 2 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(2, s + 1))}
                className="px-4 py-2 rounded-lg bg-[var(--th-accent)] text-slate-950 text-[12.5px] font-semibold cursor-pointer"
              >
                Next Step
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-[12.5px] font-semibold cursor-pointer"
              >
                Done
              </button>
            )}
          </div>
        </div>
      </div>
      </div>
    </StudioDialog>
  );
}
