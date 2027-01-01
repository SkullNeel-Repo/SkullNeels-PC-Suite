import {
  Radio,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  Play
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';

/**
 * Dedicated 1-click VB-CABLE (recommended passive direct wire) / VB-Audio Voicemeeter
 * (optional mixer) installer helper card for the Voice Input Studio fallback section.
 *
 * Anti-cheat & security invariants:
 *  - Zero custom kernel drivers (.sys) bundled inside SkullNeel's PC Suite
 *  - Zero %TEMP% elevated script execution
 *  - Standalone VB-CABLE opens strictly `https://vb-audio.com/Cable/`
 *  - Voicemeeter installs strictly via allowlisted official Winget ID `VB-Audio.Voicemeeter`
 */
export default function VirtualBridgeInstallerCard({ compact = false }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);

  const {
    audioStatus,
    autoVoiceRoute,
    virtualCableOutputs,
    voicemeeterRunning,
    launchVoicemeeter,
    bridgeInstallState,
    bridgeInstallPct,
    bridgeInstallNote,
    installVoicemeeterBridge,
    openVbCableUrl,
    refreshDevices,
    openSoundSettings
  } = useVoiceStudio();

  const isInstalling = bridgeInstallState === 'installing' || bridgeInstallState === 'rescanning';
  const hasCable = virtualCableOutputs.length > 0;
  const hasVoicemeeter = virtualCableOutputs.some((c) => /voicemeeter/i.test(String(c?.label || '')));
  const hasVbCable = virtualCableOutputs.some((c) => /\b(cable input|vb-?audio|vb-?cable|hi-fi cable)\b/i.test(String(c?.label || '')));
  const bridgeOption = audioStatus?.guidance?.options?.find((o) => o.id === 'local_virtual_bridge');
  const vbCableNeedsReboot = Boolean(bridgeOption?.vbCableInstalledOnDisk && !hasVbCable);
  const needsRescanAfterInstall = bridgeInstallState === 'ready' && !hasVoicemeeter;

  const shellCls = isLight
    ? 'bg-amber-50/90 border-amber-300 text-amber-950'
    : 'chrono-plate bg-amber-500/8 border-amber-400/35 text-slate-100';
  const tileCls = isLight
    ? 'bg-white border-amber-200/90 text-slate-900'
    : 'chrono-well border-white/[0.1] text-slate-100';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.14] text-slate-100 hover:border-white/25 hover:bg-white/[0.08]';
  const mutedColor = isLight ? '#78350f' : 'var(--text-muted)';

  return (
    <section
      role="region"
      aria-label="VB-CABLE and Voicemeeter bridge installer helper"
      className={`rounded-2xl border p-4 space-y-3.5 ${shellCls}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[13.5px] font-bold">
            <Radio className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>Virtual Audio Bridge (VB-CABLE / Voicemeeter)</span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${
              isLight ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300'
            }`}>
              <ShieldCheck className="w-3 h-3" aria-hidden="true" />
              Anti-Cheat Safe · WHQL
            </span>
          </div>
          <p className="text-[12px] leading-relaxed" style={{ color: mutedColor }}>
            {hasCable
              ? `Detected ${virtualCableOutputs.map((c) => c.label).join(', ')}. VB-CABLE is recommended for zero-setup direct routing.`
              : 'No NVIDIA Broadcast or AMD Noise Suppression virtual mic was detected. Add VB-CABLE (recommended passive direct wire: CABLE Input → CABLE Output, zero mixer app required) so Discord receives your cleaned mic.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => refreshDevices({ unlockLabels: true })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-medium whitespace-nowrap cursor-pointer ${btnCls}`}
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Re-Scan Devices
          </button>
          {!compact && (
            <button
              type="button"
              onClick={openSoundSettings}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] font-medium whitespace-nowrap cursor-pointer ${btnCls}`}
              title="Open Windows Sound Settings"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              Sound Settings
            </button>
          )}
        </div>
      </div>

      {/* Two-Option Installer Grid: VB-CABLE Primary, Voicemeeter Optional */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Option 1 (Primary): Standalone VB-CABLE (Passive Direct Wire) */}
        <div className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${tileCls}`}>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-bold">VB-CABLE (Standalone)</span>
              <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase border ${
                hasVbCable
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-400'
                  : vbCableNeedsReboot
                    ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                    : 'bg-[var(--th-accent)]/15 text-[var(--th-accent)] border-[var(--th-accent)]/35'
              }`}>
                {hasVbCable ? 'Detected · Direct Wire' : vbCableNeedsReboot ? 'Restart PC to Activate' : 'Recommended (Direct Wire)'}
              </span>
            </div>
            <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {vbCableNeedsReboot
                ? 'VB-CABLE driver is installed on disk, but Windows has not activated CABLE Input / CABLE Output yet. Restart your PC once, then reopen Voice Studio.'
                : <>Passive direct wire (<strong>CABLE Input → CABLE Output</strong>) — no mixer app needed, always active. Opens VB-Audio&apos;s official page; install it, then click Re-Scan Devices.</>}
            </p>
          </div>
          <button
            type="button"
            onClick={openVbCableUrl}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--th-accent)] text-slate-950 text-[12px] font-semibold cursor-pointer hover:opacity-95 transition-opacity"
          >
            {hasVbCable ? 'VB-CABLE Portal (Reinstall)' : vbCableNeedsReboot ? 'VB-CABLE Portal (Help)' : 'Get Recommended VB-CABLE'}
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Option 2 (Optional Alternative): VB-Audio Voicemeeter */}
        <div className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${tileCls}`}>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-bold">VB-Audio Voicemeeter</span>
              <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase border ${
                hasVoicemeeter
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-400/35'
                  : needsRescanAfterInstall
                    ? 'bg-amber-500/15 text-amber-400 border-amber-400/35'
                    : isLight ? 'bg-slate-100 border-slate-200 text-slate-600' : 'bg-white/[0.06] border-white/15 text-slate-300'
              }`}>
                {hasVoicemeeter ? 'Detected' : needsRescanAfterInstall ? 'Reboot / Re-Scan' : 'Optional Mixer'}
              </span>
            </div>
            <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Optional mixer alternative installed via Winget (<span className="font-mono">VB-Audio.Voicemeeter</span>). <strong>Requires Voicemeeter running + B1 ON</strong> to send audio to Discord.
            </p>

            {/* Live Voicemeeter Running Status Badge & 1-Click Launch */}
            {hasVoicemeeter && (
              <div className={`rounded-lg border px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                voicemeeterRunning === true
                  ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-300'
                  : voicemeeterRunning === null
                    ? 'bg-white/[0.04] border-white/15 text-slate-300'
                    : 'bg-amber-500/12 border-amber-400/40 text-amber-300'
              }`}>
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold">
                    {voicemeeterRunning === true
                      ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      : voicemeeterRunning === null
                        ? <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
                        : <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                    <span>
                      {voicemeeterRunning === true
                        ? 'Voicemeeter Running'
                        : voicemeeterRunning === null
                          ? 'Checking status…'
                          : "Voicemeeter Not Running — B1 won't send audio"}
                    </span>
                  </div>
                  <div className="text-[10.5px] opacity-90">
                    {voicemeeterRunning === null ? 'Scanning active audio processes' : 'Turn ON B1 on Virtual Input'}
                  </div>
                </div>
                {voicemeeterRunning === false && (
                  <button
                    type="button"
                    onClick={() => launchVoicemeeter?.()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300/50 bg-amber-400/20 text-[11px] font-semibold cursor-pointer hover:bg-amber-400/30 whitespace-nowrap"
                  >
                    <Play className="w-3 h-3" aria-hidden="true" />
                    Open Voicemeeter
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={isInstalling || (hasVoicemeeter && voicemeeterRunning === true)}
            title={hasVoicemeeter && voicemeeterRunning === true ? 'Close Voicemeeter first before reinstalling to avoid interrupting calls.' : undefined}
            onClick={installVoicemeeterBridge}
            className={`w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border text-[12px] font-semibold cursor-pointer disabled:opacity-55 ${btnCls}`}
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {bridgeInstallState === 'installing'
              ? `Installing Voicemeeter (${bridgeInstallPct}%)...`
              : bridgeInstallState === 'rescanning'
                ? 'Re-Scanning Audio Devices...'
                : hasVoicemeeter
                  ? (voicemeeterRunning === true ? 'Voicemeeter Active (Close to Reinstall)' : 'Detected — Reinstall')
                  : needsRescanAfterInstall && !hasCable
                    ? 'Installed — Reboot or Re-Scan'
                    : 'Install Optional Voicemeeter'}
          </button>
        </div>
      </div>

      {/* Live Install Progress Bar */}
      {bridgeInstallState !== 'idle' && (
        <div className={`rounded-xl border px-3 py-2.5 space-y-1.5 ${tileCls}`}>
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <span className={`flex items-center gap-1.5 min-w-0 ${
              bridgeInstallState === 'error'
                ? 'text-red-400'
                : bridgeInstallState === 'ready'
                  ? 'text-emerald-400'
                  : ''
            }`}>
              {bridgeInstallState === 'ready' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              {bridgeInstallState === 'error' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              <span className="truncate">{bridgeInstallNote}</span>
            </span>
            {(isInstalling || bridgeInstallState === 'ready') && (
              <span className="font-mono tabular-nums shrink-0">{bridgeInstallPct}%</span>
            )}
          </div>
          {(isInstalling || bridgeInstallState === 'ready') && (
            <div className={`h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
              <div
                className={`h-full w-full origin-left transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${bridgeInstallState === 'ready' ? 'bg-emerald-400' : 'bg-[var(--th-accent)]'}`}
                style={{ transform: `scaleX(${(Math.max(0, Math.min(100, Number(bridgeInstallPct) || 0)) / 100).toFixed(4)})` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Quick 3-Step Verification Strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px]" style={{ color: mutedColor }}>
        <span><strong>1.</strong> Install VB-CABLE (direct wire) or Voicemeeter</span>
        <span><strong>2.</strong> Click <strong>Re-Scan Devices</strong></span>
        <span><strong>3.</strong> Pick <strong>{autoVoiceRoute?.discordInputDevice || 'CABLE Output / Voicemeeter Out'}</strong> in Discord</span>
      </div>
    </section>
  );
}
