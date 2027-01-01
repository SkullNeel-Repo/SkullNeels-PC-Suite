import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Trash2, RotateCcw, ChevronDown, ChevronUp, ShieldCheck, Info, Sparkles, X, AlertTriangle } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import SafetyTierBadge from '../SafetyTierBadge';
import DiscordGracefulRestartModal from './DiscordGracefulRestartModal';

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  if (n >= 1024 ** 3) return `${(n / (1024 ** 3)).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / (1024 ** 2)).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${Math.round(n)} B`;
}

export default function DiscordOptimizerPanel({ onLog }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const borderCls = isLight ? 'border-slate-200' : 'border-white/[0.08]';
  const cardCls = isLight ? 'chrono-plate bg-white border-slate-200' : 'chrono-plate border-white/[0.08]';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.06]';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.12] text-slate-100 hover:border-white/25 hover:bg-white/[0.08]';

  const [scan, setScan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [message, setMessage] = useState(null);
  const [showChecklist, setShowChecklist] = useState(false);
  const [krispDismissed, setKrispDismissed] = useState(false);

  // Graceful close & relaunch prompt state
  const [promptAction, setPromptAction] = useState(null);
  const [promptBusy, setPromptBusy] = useState(false);
  const [promptError, setPromptError] = useState('');

  const loadScan = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.scanDiscord?.();
      if (res && res.ok) setScan(res);
    } catch (err) {
      setMessage({ tone: 'error', text: err?.message || 'Could not scan Discord installations.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadScan();
  }, [loadScan]);

  const executeToggle = async (ch, setting, nextVal) => {
    const key = `${ch.id}:${setting.key}`;
    setBusyKey(key);
    setMessage(null);
    try {
      const res = await window.electronAPI?.setDiscordSetting?.({
        channel: ch.id,
        settingKey: setting.key,
        value: nextVal
      });
      if (res?.requiresClose) {
        setPromptError('');
        setPromptAction({ type: 'setting', channel: ch, setting, nextVal });
        return;
      }
      if (!res?.ok) {
        setMessage({ tone: 'error', text: res?.error || 'Could not update Discord setting.' });
        return;
      }
      onLog?.({ title: `${ch.name} updated`, type: 'success', message: `${setting.label} → ${nextVal ? 'On' : 'Off'}` });
      setMessage({ tone: 'success', text: `${ch.name}: ${setting.label} set to ${nextVal ? 'On' : 'Off'} (original backed up).` });
      await loadScan();
    } finally {
      setBusyKey('');
    }
  };

  const executeApplyRecommended = async (ch, pendingSettings) => {
    setBusyKey(`recommended:${ch.id}`);
    setMessage(null);
    let appliedCount = 0;
    const errors = [];
    try {
      for (const s of pendingSettings) {
        const res = await window.electronAPI?.setDiscordSetting?.({
          channel: ch.id,
          settingKey: s.key,
          value: Boolean(s.recommendedValue)
        });
        if (res?.requiresClose) {
          setPromptError('');
          setPromptAction({ type: 'apply_recommended', channel: ch, pendingSettings });
          return { ok: false, requiresClose: true };
        }
        if (res?.ok) appliedCount += 1;
        else errors.push(res?.error || s.label);
      }
      if (errors.length > 0) {
        setMessage({ tone: 'error', text: `${ch.name}: applied ${appliedCount}, failed ${errors.join(', ')}.` });
        return { ok: false, error: errors[0] };
      }
      const text = `${ch.name}: applied ${appliedCount} recommended setting${appliedCount === 1 ? '' : 's'} (original baselines saved).`;
      onLog?.({ title: `${ch.name} optimized`, type: 'success', message: text });
      setMessage({ tone: 'success', text });
      await loadScan();
      return { ok: true, appliedCount };
    } finally {
      setBusyKey('');
    }
  };

  const handleToggleClick = (ch, setting) => {
    const nextVal = !setting.value;
    if (ch.running) {
      setPromptError('');
      setPromptAction({ type: 'setting', channel: ch, setting, nextVal });
      return;
    }
    executeToggle(ch, setting, nextVal);
  };

  const handleApplyRecommendedClick = (ch) => {
    const pendingSettings = (ch.settings || []).filter(
      (s) => s.recommendedValue !== null && Boolean(s.value) !== Boolean(s.recommendedValue)
    );
    if (pendingSettings.length === 0) return;
    if (ch.running) {
      setPromptError('');
      setPromptAction({ type: 'apply_recommended', channel: ch, pendingSettings });
      return;
    }
    executeApplyRecommended(ch, pendingSettings);
  };

  const handleRevertSetting = async (ch, setting) => {
    const key = `revert:${ch.id}:${setting.key}`;
    setBusyKey(key);
    setMessage(null);
    try {
      const res = await window.electronAPI?.revertDiscordSetting?.({
        channel: ch.id,
        settingKey: setting.key
      });
      if (!res?.ok) {
        setMessage({ tone: 'error', text: res?.error || 'Could not revert setting.' });
        return;
      }
      onLog?.({ title: `${ch.name} reverted`, type: 'info', message: `${setting.label} restored to original value.` });
      setMessage({ tone: 'success', text: `${ch.name}: ${setting.label} reverted to your original baseline.` });
      await loadScan();
    } finally {
      setBusyKey('');
    }
  };

  const handleRevertAll = async (ch) => {
    setBusyKey(`revertAll:${ch.id}`);
    setMessage(null);
    try {
      const res = await window.electronAPI?.revertAllDiscordChanges?.(ch.id);
      setMessage({
        tone: res?.ok ? 'success' : 'error',
        text: res?.ok
          ? `Reverted ${res.revertedCount} ${ch.name} change${res.revertedCount === 1 ? '' : 's'} to original baselines.`
          : (res?.errors?.[0] || 'Could not revert all changes.')
      });
      await loadScan();
    } finally {
      setBusyKey('');
    }
  };

  const executeCleanCache = async (ch) => {
    setBusyKey(`cache:${ch.id}`);
    setMessage(null);
    try {
      const res = await window.electronAPI?.cleanDiscordCache?.(ch.id);
      if (!res?.ok) {
        setMessage({ tone: 'error', text: res?.error || 'Cache clean failed.' });
        return;
      }
      const text = `Cleaned ${formatBytes(res.freedBytes)} from ${ch.name} safe cache (logins & tokens untouched).`;
      onLog?.({ title: `${ch.name} cache cleaned`, type: 'success', message: text });
      setMessage({ tone: 'success', text });
      await loadScan();
    } finally {
      setBusyKey('');
    }
  };

  const handlePromptConfirm = async (relaunch) => {
    if (!promptAction) return;
    setPromptBusy(true);
    setPromptError('');
    try {
      const closeRes = await window.electronAPI?.closeDiscordGracefully?.(promptAction.channel.id);
      if (closeRes?.stillRunning) {
        setPromptError(closeRes.message || `${promptAction.channel.name} stayed open. Quit it from the system tray and try again.`);
        return;
      }
      if (promptAction.type === 'setting') {
        const setRes = await window.electronAPI?.setDiscordSetting?.({
          channel: promptAction.channel.id,
          settingKey: promptAction.setting.key,
          value: promptAction.nextVal
        });
        if (!setRes?.ok) {
          setPromptError(setRes?.error || 'Could not write settings.json.');
          return;
        }
        setMessage({ tone: 'success', text: `${promptAction.channel.name}: ${promptAction.setting.label} set to ${promptAction.nextVal ? 'On' : 'Off'}.` });
      } else if (promptAction.type === 'apply_recommended') {
        const batchRes = await executeApplyRecommended(promptAction.channel, promptAction.pendingSettings || []);
        if (batchRes && !batchRes.ok) {
          setPromptError(batchRes.error || 'Could not apply all recommended settings.');
          return;
        }
      } else if (promptAction.type === 'cache') {
        await executeCleanCache(promptAction.channel);
      }
      if (relaunch) {
        await window.electronAPI?.relaunchDiscord?.(promptAction.channel.id);
      }
      setPromptAction(null);
      await loadScan();
    } finally {
      setPromptBusy(false);
    }
  };

  const channels = Array.isArray(scan?.channels) ? scan.channels : [];
  const leftover = Array.isArray(scan?.leftoverChannels) ? scan.leftoverChannels : [];
  const hwRec = scan?.hwRecommendation;
  const krispGuard = scan?.krispGuard;

  const promptActionLabel =
    promptAction?.type === 'cache'
      ? 'clean safe cache files'
      : promptAction?.type === 'apply_recommended'
        ? `apply ${promptAction?.pendingSettings?.length || 1} recommended settings`
        : `change ${promptAction?.setting?.label || 'this setting'}`;

  return (
    <div className="space-y-4">
      {/* Header card */}
      <section className={`rounded-2xl border p-5 space-y-4 ${cardCls}`}>
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <h2 className="text-[16px] font-bold tracking-tight">Discord Optimizer</h2>
              <SafetyTierBadge
                entryId="discord_optimizer"
                tier="safe_recommended"
                plainSummary="Backs up settings.json, cleans safe caches preserving logins/tokens, and applies independent reversible settings."
                compact
              />
            </div>
            <p className="text-[13px] max-w-3xl" style={{ color: 'var(--text-muted)' }}>
              Auto-detects installed <strong>Discord</strong>, <strong>Discord PTB</strong>, and <strong>Discord Canary</strong> builds on your rig. Every toggle is backed by an atomic <span className="font-mono">settings.json</span> backup and independent Config Ledger rollback.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={loadScan}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-50 ${btnCls}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Re-Scan Installs
          </button>
        </div>

        {/* GPU-aware HW Accel & Video Encoder Recommendation */}
        {hwRec && (
          <div className={`rounded-xl border px-4 py-3 flex flex-wrap items-start gap-2.5 text-[12.5px] ${wellCls}`}>
            <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-[var(--th-accent)]" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  GPU Encode &amp; Hardware Accel ({hwRec.label})
                </span>
                {hwRec.encoder && (
                  <span className="px-1.5 py-0.5 rounded border border-emerald-400/35 bg-emerald-500/12 text-emerald-300 font-mono text-[10.5px] font-semibold">
                    {hwRec.encoder}
                  </span>
                )}
                {hwRec.supportsAv1 && (
                  <span className="px-1.5 py-0.5 rounded border border-cyan-400/35 bg-cyan-500/12 text-cyan-300 font-mono text-[10.5px] font-semibold">
                    AV1 Ready
                  </span>
                )}
              </div>
              <p className="leading-snug" style={{ color: 'var(--text-muted)' }}>{hwRec.reason}</p>
            </div>
          </div>
        )}

        {/* Honest Read-Only Krisp Double-Suppression Guard */}
        {krispGuard?.active && !krispDismissed && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 flex items-start justify-between gap-3 text-[12px] ${
              isLight ? 'bg-amber-50 border-amber-300 text-amber-900' : 'chrono-well bg-amber-500/10 border-amber-400/35 text-amber-200'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <span className="font-semibold">Krisp Double-Suppression Guard ({krispGuard.driverName}): </span>
                <span className="opacity-90">
                  {krispGuard.message} Turn Discord Krisp / Noise Suppression to <strong>None</strong> whenever <strong>Voice Studio RNNoise / Echo Shield</strong> or a <strong>GPU vendor mic</strong> (NVIDIA Broadcast / AMD Noise Suppression) is active.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setKrispDismissed(true)}
              aria-label="Dismiss Krisp guard notice"
              className="p-1 rounded-md shrink-0 cursor-pointer hover:bg-amber-400/20"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {message && (
        <div
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl border text-[12.5px] flex items-center justify-between gap-3 ${
            message.tone === 'error'
              ? (isLight ? 'bg-red-50 border-red-200 text-red-800' : 'chrono-plate bg-red-500/10 border-red-500/30 text-red-200')
              : (isLight ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'chrono-plate bg-emerald-500/10 border-emerald-500/30 text-emerald-200')
          }`}
        >
          <span className="min-w-0 flex-1">{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            aria-label="Dismiss message"
            className={`p-1 rounded-md shrink-0 cursor-pointer transition-colors ${
              message.tone === 'error'
                ? (isLight ? 'hover:bg-red-200/70 text-red-800' : 'hover:bg-red-400/20 text-red-200')
                : (isLight ? 'hover:bg-emerald-200/70 text-emerald-800' : 'hover:bg-emerald-400/20 text-emerald-200')
            }`}
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Channel Cards */}
      {loading && !scan ? (
        <div className={`rounded-2xl border p-10 text-center text-[13px] ${cardCls}`} style={{ color: 'var(--text-muted)' }}>
          Scanning installed Discord builds...
        </div>
      ) : channels.length === 0 ? (
        <div className={`rounded-2xl border p-10 text-center ${cardCls}`}>
          <h3 className="text-[14px] font-semibold">No active Discord installs detected</h3>
          <p className="text-[12.5px] mt-1 max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
            We did not find Discord, Discord PTB, or Discord Canary executables on this rig. You can still use the Voice Input Studio and Mic & Audio Hygiene tabs for any microphone or voice app.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
          {channels.map((ch) => {
            const pendingRec = (ch.settings || []).filter(
              (s) => s.recommendedValue !== null && Boolean(s.value) !== Boolean(s.recommendedValue)
            );
            return (
              <section key={ch.id} className={`rounded-2xl border p-4 flex flex-col gap-3 ${cardCls}`}>
                {/* Aligned channel header */}
                <div className="flex flex-wrap items-start justify-between gap-3 px-1">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h3 className="text-[15px] font-bold">{ch.name}</h3>
                      <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>·</span>
                      <span className={`text-[12px] font-medium ${ch.running ? 'text-amber-400' : 'text-emerald-400'}`}>
                        {ch.running ? 'Running' : 'Closed'}
                      </span>
                      {ch.hasBackup && (
                        <>
                          <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>·</span>
                          <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>Backup ready</span>
                        </>
                      )}
                    </div>
                    <div className="text-[12px] font-mono tabular-nums mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      Safe cache: {formatBytes(ch.cacheBytes)} ({ch.cacheFiles || 0} files)
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end items-center gap-1.5 shrink-0">
                    {pendingRec.length > 0 && (
                      <button
                        type="button"
                        disabled={busyKey === `recommended:${ch.id}`}
                        onClick={() => handleApplyRecommendedClick(ch)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--th-accent)] text-slate-950 text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:opacity-95 disabled:opacity-45"
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        Apply Recommended ({pendingRec.length})
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyKey === `cache:${ch.id}` || ch.cacheBytes <= 0}
                      onClick={() => (ch.running ? setPromptAction({ type: 'cache', channel: ch }) : executeCleanCache(ch))}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 ${btnCls}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Clean Cache
                    </button>
                    {ch.canRevertAny && (
                      <button
                        type="button"
                        disabled={busyKey === `revertAll:${ch.id}`}
                        onClick={() => handleRevertAll(ch)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 ${btnCls}`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Revert All
                      </button>
                    )}
                  </div>
                </div>

                {/* Inner frosted wells matching BrowsersTab */}
                <div className="space-y-2 flex-1">
                  {(ch.settings || []).map((s) => {
                    const isBusy = busyKey === `${ch.id}:${s.key}` || busyKey === `revert:${ch.id}:${s.key}` || busyKey === `recommended:${ch.id}`;
                    const matchesRec = s.recommendedValue === null || Boolean(s.value) === Boolean(s.recommendedValue);
                    return (
                      <div key={s.key} className={`rounded-xl border px-3.5 py-3 flex items-start justify-between gap-3 ${wellCls}`}>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 text-[13px]">
                            <span className="font-semibold">{s.label}</span>
                            {s.ledger?.canRevert && (
                              <span className="text-[11px] font-medium text-[var(--th-accent)]">Modified</span>
                            )}
                            {s.recommendedValue !== null && !matchesRec && (
                              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                · Suggest {s.recommendedValue ? 'On' : 'Off'}
                              </span>
                            )}
                          </div>
                          <p className="text-[12px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                            {s.description}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {s.ledger?.canRevert && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRevertSetting(ch, s)}
                              title={`Restore original: ${s.ledger.originalValue ? 'On' : 'Off'}`}
                              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-45 ${btnCls}`}
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                              Revert
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleClick(ch, s)}
                            className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors disabled:opacity-45 ${
                              s.value
                                ? 'bg-[var(--th-accent)] border-[var(--th-accent)] text-slate-950'
                                : btnCls
                            }`}
                          >
                            {s.value ? 'On' : 'Off'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Orphaned %APPDATA% leftover notice */}
      {leftover.length > 0 && (
        <div className={`rounded-xl border px-4 py-3 text-[12px] ${cardCls}`} style={{ color: 'var(--text-muted)' }}>
          <strong style={{ color: 'var(--text-primary)' }}>Leftover folders ignored:</strong>{' '}
          {leftover.map((l) => `${l.name} (${formatBytes(l.cacheBytes)} data only, no executable)`).join(' · ')}.
        </div>
      )}

      {/* Expandable Read-Only Voice, Video & Krisp Checklist */}
      {Array.isArray(scan?.checklist) && scan.checklist.length > 0 && (
        <section className={`rounded-2xl border overflow-hidden ${cardCls}`}>
          <button
            type="button"
            onClick={() => setShowChecklist((v) => !v)}
            className={`w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer ${isLight ? 'hover:bg-slate-50' : 'hover:bg-white/[0.03]'}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Info className="w-4 h-4 shrink-0 text-[var(--th-accent)]" aria-hidden="true" />
              <span className="text-[13.5px] font-semibold truncate">
                Read-Only Voice, Video & Krisp Tuning Checklist
              </span>
            </div>
            {showChecklist ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
          </button>

          {showChecklist && (
            <div className={`px-4 pb-4 pt-3 border-t grid grid-cols-1 md:grid-cols-2 gap-3 ${borderCls}`}>
              {scan.checklist.map((item) => (
                <div key={item.id} className={`rounded-xl border p-3.5 text-[12.5px] ${wellCls}`}>
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {item.title}
                    <span className="font-normal" style={{ color: 'var(--text-muted)' }}> · {item.category}</span>
                  </div>
                  <div className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{item.where}</div>
                  <p className="text-[12px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>{item.recommendation}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <DiscordGracefulRestartModal
        isOpen={Boolean(promptAction)}
        channelName={promptAction?.channel?.name || 'Discord'}
        actionLabel={promptActionLabel}
        isBusy={promptBusy}
        errorMsg={promptError}
        onCancel={() => { if (!promptBusy) setPromptAction(null); }}
        onCloseOnly={() => handlePromptConfirm(false)}
        onCloseAndRelaunch={() => handlePromptConfirm(true)}
      />
    </div>
  );
}
