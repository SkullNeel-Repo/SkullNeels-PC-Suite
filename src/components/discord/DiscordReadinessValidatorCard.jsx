import { useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Copy,
  Check,
  SlidersHorizontal,
  Radio,
  Lock,
  Activity,
  Play
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';

function statusBadgeStyle(overall, isLight) {
  if (overall === 'ready') return 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300';
  if (overall === 'needs_fix') return 'bg-red-500/15 border-red-400/35 text-red-300';
  return isLight
    ? 'bg-amber-50 border-amber-300 text-amber-800'
    : 'bg-amber-500/12 border-amber-400/35 text-amber-300';
}

function overallLabel(overall) {
  if (overall === 'ready') return 'Ready for Discord';
  if (overall === 'needs_fix') return 'Bridge Needed';
  return 'Check Binding';
}

function checkIcon(status) {
  if (status === 'pass') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />;
  if (status === 'fail') return <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />;
  return <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />;
}

/**
 * One-click Discord Voice Readiness Validator card.
 * Checks Discord GPU settings (settings.json), active virtual/GPU mic device presence,
 * 48 kHz sample rate & mic privacy, and guides explicit confirmation for Discord's
 * private input device binding without ever reading Discord tokens, cookies, or Local Storage.
 */
export default function DiscordReadinessValidatorCard() {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const cardCls = isLight ? 'chrono-plate bg-white border-slate-200' : 'chrono-plate border-white/[0.08]';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.08]';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.12] text-slate-100 hover:border-white/25 hover:bg-white/[0.08]';

  const {
    discordReadiness,
    validatingDiscord,
    discordValidatedAt,
    validateDiscordVoice,
    confirmDiscordMicBound,
    outputDevices,
    prefs,
    voicemeeterRunning,
    launchVoicemeeter,
    bridgeLoopbackState,
    bridgeLoopbackResult,
    verifyBridgeLoopback,
    copySupportBundle,
    setWizardOpen,
    openSoundSettings,
    openMicPrivacy
  } = useVoiceStudio();

  const selectedOutputObj = (outputDevices || []).find((o) => o.deviceId === prefs?.selectedOutputId);
  const selectedIsVoicemeeter = /voicemeeter/i.test(String(selectedOutputObj?.label || discordReadiness?.expectedDevice || ''));

  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [bundleCopied, setBundleCopied] = useState(false);
  const [bundleError, setBundleError] = useState('');

  const handleCopyDevice = () => {
    const name = discordReadiness?.expectedDevice || '';
    if (!name) return;
    setCopyError('');
    if (!navigator.clipboard?.writeText) {
      setCopyError('Clipboard access unavailable — copy the device name manually.');
      return;
    }
    navigator.clipboard.writeText(name).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }).catch(() => {
      setCopyError('Clipboard access blocked — copy the device name manually.');
    });
  };

  const handleCopySupportBundle = async () => {
    setBundleError('');
    const res = await copySupportBundle?.();
    if (res?.ok) {
      setBundleCopied(true);
      setTimeout(() => setBundleCopied(false), 2000);
    } else {
      setBundleError(res?.error || 'Could not copy redacted support bundle.');
    }
  };

  const handleToggleConfirm = () => {
    if (discordReadiness.isConfirmed) {
      confirmDiscordMicBound('');
    } else {
      confirmDiscordMicBound(discordReadiness.expectedDevice);
    }
  };

  const checkedText = discordValidatedAt
    ? `Checked ${new Date(discordValidatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
    : 'Not yet validated';

  return (
    <section
      role="region"
      aria-label="Discord voice readiness validator"
      className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
            <h3 className="text-[13.5px] font-bold">Discord Voice Readiness Validator</h3>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${statusBadgeStyle(discordReadiness.overall, isLight)}`}>
              {overallLabel(discordReadiness.overall)} · {discordReadiness.passedCount}/{discordReadiness.totalCount}
            </span>
          </div>
          <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            {discordReadiness.summary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="text-[10.5px] font-mono hidden md:inline" style={{ color: 'var(--text-muted)' }}>
            {checkedText}
          </span>
          <button
            type="button"
            onClick={handleCopySupportBundle}
            title="Copy redacted diagnostic snapshot (zero usernames, paths, tokens, or IPs)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold whitespace-nowrap cursor-pointer ${btnCls}`}
          >
            {bundleCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
            {bundleCopied ? 'Bundle Copied' : 'Copy Support Bundle'}
          </button>
          <button
            type="button"
            disabled={validatingDiscord}
            onClick={validateDiscordVoice}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--th-accent)] text-slate-950 text-[12px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-55 hover:opacity-95 transition-opacity"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${validatingDiscord ? 'animate-spin' : ''}`} aria-hidden="true" />
            {validatingDiscord ? 'Validating...' : 'Validate Discord Voice'}
          </button>
        </div>
      </div>

      {/* Expected Discord Input Binding Bar */}
      <div className={`rounded-xl border px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 ${wellCls}`}>
        <div className="min-w-0 space-y-0.5">
          <div className="text-[12px] font-semibold">
            Expected Discord Input Device:{' '}
            <span className="text-[var(--th-accent)] font-mono">{discordReadiness.expectedDevice}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Set this inside Discord → Voice &amp; Video and keep Krisp Off. Never reads Discord logins, cookies, or Local Storage.</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={bridgeLoopbackState === 'testing'}
            onClick={() => verifyBridgeLoopback?.()}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap ${
              bridgeLoopbackState === 'pass'
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                : bridgeLoopbackState === 'fail' || bridgeLoopbackState === 'missing'
                  ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                  : btnCls
            }`}
          >
            <Activity className="w-3.5 h-3.5" aria-hidden="true" />
            {bridgeLoopbackState === 'testing' ? 'Testing...' : 'Verify Bridge Loopback'}
          </button>
          <button
            type="button"
            onClick={handleCopyDevice}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium cursor-pointer ${btnCls}`}
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
            {copied ? 'Copied' : 'Copy Name'}
          </button>
          <button
            type="button"
            aria-pressed={discordReadiness.isConfirmed}
            onClick={handleToggleConfirm}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer transition-colors ${
              discordReadiness.isConfirmed
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                : btnCls
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            {discordReadiness.isConfirmed ? 'Bound & Confirmed' : 'Confirm Selected in Discord'}
          </button>
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium cursor-pointer ${btnCls}`}
          >
            <Radio className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
            Wizard
          </button>
        </div>
      </div>

      {/* Live Bridge Loopback Result & Voicemeeter Not-Running Warning */}
      {(bridgeLoopbackState && bridgeLoopbackState !== 'idle') && (
        <div className={`rounded-xl border px-3 py-2 text-[11.5px] font-medium flex flex-wrap items-center gap-2 ${
          bridgeLoopbackState === 'pass'
            ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-300'
            : bridgeLoopbackState === 'testing'
              ? wellCls
              : 'bg-amber-500/12 border-amber-400/35 text-amber-300'
        }`}>
          {bridgeLoopbackState === 'pass' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
          {(bridgeLoopbackState === 'fail' || bridgeLoopbackState === 'missing') && <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
          <span>
            {bridgeLoopbackState === 'testing' && 'Testing bridge loopback signal...'}
            {bridgeLoopbackState === 'pass' && `PASS · ${typeof bridgeLoopbackResult?.peakDb === 'number' ? `${bridgeLoopbackResult.peakDb.toFixed(1)} dB` : 'signal ok'}`}
            {bridgeLoopbackState === 'fail' && 'FAIL — check Voicemeeter B1 or use VB-CABLE'}
            {bridgeLoopbackState === 'missing' && (bridgeLoopbackResult?.message || 'Paired Discord mic not found')}
          </span>
        </div>
      )}

      {(copyError || bundleError) && (
        <div role="alert" className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-300 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{copyError || bundleError}</span>
        </div>
      )}

      {selectedIsVoicemeeter && voicemeeterRunning === null && (
        <div className={`rounded-xl border px-3 py-2 flex items-center gap-2 text-[11.5px] ${wellCls}`}>
          <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
          <span>Checking Voicemeeter process status…</span>
        </div>
      )}

      {selectedIsVoicemeeter && voicemeeterRunning === false && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/12 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-amber-300">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Voicemeeter Not Running — B1 won&apos;t send audio. Turn ON B1 on Virtual Input.</span>
          </span>
          <button
            type="button"
            onClick={() => launchVoicemeeter?.()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300/50 bg-amber-400/20 text-[11px] font-semibold cursor-pointer hover:bg-amber-400/30 whitespace-nowrap"
          >
            <Play className="w-3 h-3" aria-hidden="true" />
            Open Voicemeeter
          </button>
        </div>
      )}

      {/* 5-Check Validation Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
        {discordReadiness.checks.map((chk) => (
          <div
            key={chk.id}
            className={`rounded-xl border px-3 py-2 flex items-start justify-between gap-2 text-[11.5px] ${wellCls}`}
          >
            <div className="flex items-start gap-2 min-w-0">
              {checkIcon(chk.status)}
              <div className="min-w-0 space-y-0.5">
                <div className="font-semibold leading-tight">{chk.label}</div>
                <div className="leading-snug text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {chk.detail}
                </div>
              </div>
            </div>
            {chk.id === 'audio_hygiene' && chk.status === 'warn' && (
              <button
                type="button"
                onClick={chk.detail.toLowerCase().includes('privacy') ? openMicPrivacy : openSoundSettings}
                className={`p-1 rounded-md border shrink-0 cursor-pointer ${btnCls}`}
                title="Open Windows Settings"
              >
                <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
