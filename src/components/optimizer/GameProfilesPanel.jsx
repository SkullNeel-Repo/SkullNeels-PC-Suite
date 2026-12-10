import React, { useState, useEffect, useCallback } from 'react';
import {
  Gamepad2,
  Plus,
  Trash2,
  Save,
  ShieldCheck,
  Power,
  Radio,
  Clock,
  Flame,
  Sparkles
} from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';
import { useActionModal } from '../../context/ActionModalContext';

const EMPTY_FORM = {
  name: '',
  processName: '',
  powerPlan: 'ultimate_performance',
  hudCorner: 'top-left',
  dnsPresetId: 'unchanged',
  autoShowHud: true,
  notes: ''
};

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m`;
  }
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

export default function GameProfilesPanel({ onLog }) {
  const { showToast } = useActionModal();
  const [profiles, setProfiles] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [watcherStatus, setWatcherStatus] = useState({
    watcherEnabled: true,
    postGameDigestEnabled: true,
    activeProfile: null,
    lastTransitionAt: ''
  });
  const [digests, setDigests] = useState([]);
  const [configuringWatcher, setConfiguringWatcher] = useState(false);

  const loadAll = useCallback(async () => {
    const [list, status, digestList] = await Promise.all([
      window.electronAPI?.getGameProfiles?.().catch(() => []),
      window.electronAPI?.getGameWatcherStatus?.().catch(() => null),
      window.electronAPI?.getGameSessionDigests?.().catch(() => [])
    ]);
    if (Array.isArray(list)) setProfiles(list);
    if (status && typeof status === 'object') setWatcherStatus((prev) => ({ ...prev, ...status }));
    if (Array.isArray(digestList)) setDigests(digestList);
  }, []);

  useEffect(() => {
    loadAll();
    const unsubStatus = window.electronAPI?.onGameWatcherStatus?.((next) => {
      if (next && typeof next === 'object') setWatcherStatus((prev) => ({ ...prev, ...next }));
    });
    const unsubDigest = window.electronAPI?.onGameSessionDigest?.((digest) => {
      if (digest && digest.id) {
        setDigests((prev) => [digest, ...prev.filter((d) => d.id !== digest.id)].slice(0, 20));
      }
    });
    return () => {
      if (typeof unsubStatus === 'function') unsubStatus();
      if (typeof unsubDigest === 'function') unsubDigest();
    };
  }, [loadAll]);

  const handleToggleWatcher = async (patch) => {
    setConfiguringWatcher(true);
    try {
      const res = await window.electronAPI?.configureGameWatcher?.(patch);
      if (res && typeof res === 'object') {
        setWatcherStatus((prev) => ({ ...prev, ...res }));
        onLog?.({
          title: 'Game Profile Watcher Updated',
          type: 'info',
          message: `Auto-Switch: ${res.watcherEnabled ? 'ON' : 'OFF'}, Post-Game Digest: ${res.postGameDigestEnabled ? 'ON' : 'OFF'}.`
        });
      }
    } finally {
      setConfiguringWatcher(false);
    }
  };

  const handleClearDigests = async () => {
    await window.electronAPI?.clearGameSessionDigests?.();
    setDigests([]);
    showToast?.({
      title: 'Session Digests Cleared',
      message: 'Cleared saved post-game performance summaries.',
      type: 'info',
      statusLabel: 'CLEARED'
    });
  };

  const persistProfiles = async (nextList, toastTitle) => {
    setSaving(true);
    try {
      const res = await window.electronAPI?.saveGameProfiles?.(nextList);
      if (res?.success) {
        setProfiles(Array.isArray(res.profiles) ? res.profiles : nextList);
        showToast?.({
          title: toastTitle,
          message: `Saved ${nextList.length} per-game profile(s).`,
          type: 'success',
          statusLabel: 'SAVED'
        });
        onLog?.({ title: toastTitle, type: 'success', message: `Updated per-game profile rules (${nextList.length} total).` });
      } else {
        showToast?.({
          title: 'Profile Rejected',
          message: res?.error || 'Could not save game profile (anti-cheat or invalid process name blocked).',
          type: 'error',
          statusLabel: 'BLOCKED'
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddProfile = async (e) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    const cleanProc = form.processName.trim();
    if (!cleanName || !cleanProc) return;
    const normalizedProc = cleanProc.toLowerCase().endsWith('.exe') ? cleanProc : `${cleanProc}.exe`;
    const newProfile = {
      id: `gp-${Date.now()}`,
      name: cleanName,
      processName: normalizedProc,
      enabled: true,
      powerPlan: form.powerPlan,
      hudCorner: form.hudCorner,
      dnsPresetId: form.dnsPresetId,
      autoShowHud: Boolean(form.autoShowHud),
      notes: form.notes.trim()
    };
    await persistProfiles([...profiles, newProfile], 'Game Profile Added');
    setForm(EMPTY_FORM);
  };

  const handleToggleEnabled = async (id) => {
    const next = profiles.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p));
    await persistProfiles(next, 'Game Profile Toggled');
  };

  const handleDelete = async (id) => {
    const next = profiles.filter((p) => p.id !== id);
    await persistProfiles(next, 'Game Profile Removed');
  };

  return (
    <div data-search-target="optimizer-game-profiles" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-[#ff5500]/40">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-[#ff661a]" />
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Per-Game Automatic Profile Switcher &amp; Live Watcher
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Passively detects matched foreground games via ETW/telemetry ticks, switches power plan &amp; HUD, and reverts cleanly on exit.
          </p>
        </div>
        <span className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2.5 py-1 inline-flex items-center gap-1" data-chip-tone="keep">
          <ShieldCheck className="w-3 h-3" />
          100% READ-ONLY FOREGROUND WATCHER
        </span>
      </div>

      {/* Live Foreground Watcher Controls */}
      <div className="chrono-well rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 font-mono text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <Radio className={`w-4 h-4 shrink-0 ${watcherStatus.watcherEnabled ? 'text-[#22f3c4]' : 'text-slate-500'}`} />
          <div className="min-w-0">
            <div className="text-white font-bold flex items-center gap-2 flex-wrap">
              <span>Live Auto-Switch Watcher</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full border ${
                watcherStatus.activeProfile
                  ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/45'
                  : watcherStatus.watcherEnabled
                    ? 'bg-cyan-950/60 text-cyan-300 border-cyan-500/40'
                    : 'bg-slate-900/60 text-slate-400 border-white/15'
              }`}>
                {watcherStatus.activeProfile
                  ? `ENGAGED: ${watcherStatus.activeProfile.name}`
                  : watcherStatus.watcherEnabled
                    ? 'ARMED (STANDBY)'
                    : 'PAUSED'}
              </span>
            </div>
            <div className="text-[10.5px] text-slate-400 font-sans">
              Automatically applies matched profile on game launch, reverts baseline on exit, and optionally logs a post-game FPS &amp; thermal digest.
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={configuringWatcher}
            onClick={() => handleToggleWatcher({ watcherEnabled: !watcherStatus.watcherEnabled })}
            aria-pressed={Boolean(watcherStatus.watcherEnabled)}
            className={`px-3 py-1.5 rounded-lg text-[10.5px] font-bold border transition cursor-pointer ${
              watcherStatus.watcherEnabled
                ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-300'
                : 'chrono-btn-subtle text-slate-400'
            }`}
          >
            AUTO-SWITCH: {watcherStatus.watcherEnabled ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            disabled={configuringWatcher}
            onClick={() => handleToggleWatcher({ postGameDigestEnabled: !watcherStatus.postGameDigestEnabled })}
            aria-pressed={Boolean(watcherStatus.postGameDigestEnabled)}
            className={`px-3 py-1.5 rounded-lg text-[10.5px] font-bold border transition cursor-pointer ${
              watcherStatus.postGameDigestEnabled
                ? 'bg-cyan-950/60 border-cyan-500/45 text-cyan-300'
                : 'chrono-btn-subtle text-slate-400'
            }`}
          >
            POST-GAME DIGEST: {watcherStatus.postGameDigestEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      <SafetyTierBadge
        variant="banner"
        title="Anti-Cheat Safe Game Detection"
        safety={{
          tier: 'safe_recommended',
          plainSummary: 'Uses read-only Windows foreground window queries (GetForegroundWindow + QueryFullProcessImageName) — zero DLL injection, zero hooks, and anti-cheat process names are automatically blocked.',
          nativeMethod: 'User-mode foreground process polling with automatic profile revert on exit.'
        }}
      />

      {/* Add Profile Form */}
      <form onSubmit={handleAddProfile} className="chrono-well rounded-xl p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end font-mono text-xs">
        <div className="md:col-span-3 space-y-1">
          <label className="text-[10px] text-slate-400 uppercase block">Game Name</label>
          <input
            type="text"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="e.g. Valorant"
            required
            className="w-full sn-input rounded-lg px-2.5 py-1.5 text-xs"
          />
        </div>
        <div className="md:col-span-3 space-y-1">
          <label className="text-[10px] text-slate-400 uppercase block">Executable (.exe)</label>
          <input
            type="text"
            value={form.processName}
            onChange={(e) => setForm((f) => ({ ...f, processName: e.target.value }))}
            placeholder="e.g. VALORANT-Win64-Shipping.exe"
            required
            className="w-full sn-input rounded-lg px-2.5 py-1.5 text-xs"
          />
        </div>
        <div className="md:col-span-2 space-y-1">
          <label className="text-[10px] text-slate-400 uppercase block">Power Plan</label>
          <select
            value={form.powerPlan}
            onChange={(e) => setForm((f) => ({ ...f, powerPlan: e.target.value }))}
            className="w-full sn-select rounded-lg px-2 py-1.5 text-xs"
          >
            <option value="ultimate_performance">Ultimate Perf</option>
            <option value="high_performance">High Perf</option>
            <option value="balanced">Balanced</option>
          </select>
        </div>
        <div className="md:col-span-2 space-y-1">
          <label className="text-[10px] text-slate-400 uppercase block">HUD Corner</label>
          <select
            value={form.hudCorner}
            onChange={(e) => setForm((f) => ({ ...f, hudCorner: e.target.value }))}
            className="w-full sn-select rounded-lg px-2 py-1.5 text-xs"
          >
            <option value="top-left">Top Left</option>
            <option value="top-right">Top Right</option>
            <option value="bottom-left">Bottom Left</option>
            <option value="bottom-right">Bottom Right</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="w-full px-3 py-2 rounded-lg chrono-btn text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Save className="w-3.5 h-3.5 animate-pulse" /> : <Plus className="w-3.5 h-3.5" />}
            <span>ADD PROFILE</span>
          </button>
        </div>
      </form>

      {/* Saved Profiles List */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
        {profiles.length === 0 ? (
          <div className="chrono-well rounded-xl p-6 text-center text-xs font-mono text-slate-400 xl:col-span-2">
            No per-game profiles configured yet. Add a game executable above.
          </div>
        ) : (
          profiles.map((prof) => (
            <div
              key={prof.id}
              className={`chrono-well rounded-xl p-3.5 flex items-center justify-between gap-3 border transition ${
                prof.enabled ? 'border-emerald-500/30' : 'border-white/5 opacity-70'
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-white truncate">{prof.name}</span>
                  <code className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/50 text-cyan-300 border border-white/10">
                    {prof.processName}
                  </code>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-400">
                  <span>Plan: <strong className="text-slate-200">{prof.powerPlan}</strong></span>
                  <span>• HUD: <strong className="text-slate-200">{prof.hudCorner}</strong></span>
                  <span>• Auto-HUD: <strong className="text-slate-200">{prof.autoShowHud ? 'On' : 'Off'}</strong></span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleEnabled(prof.id)}
                  disabled={saving}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border flex items-center gap-1 cursor-pointer transition ${
                    prof.enabled
                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60'
                      : 'bg-slate-900/60 border-white/15 text-slate-400 hover:text-white'
                  }`}
                >
                  <Power className="w-3 h-3" />
                  <span>{prof.enabled ? 'ACTIVE' : 'PAUSED'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(prof.id)}
                  disabled={saving}
                  title="Delete game profile"
                  aria-label={`Delete game profile ${prof.name}`}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 cursor-pointer transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Post-Game Session Digests */}
      <div className="pt-2 border-t border-white/[0.08] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-[#22f3c4]" />
            <h4 className="text-[11px] font-mono font-extrabold text-white uppercase tracking-wider">
              Recent Post-Game Session Digests ({digests.length})
            </h4>
          </div>
          {digests.length > 0 && (
            <button
              type="button"
              onClick={handleClearDigests}
              className="px-2.5 py-1 rounded-lg chrono-btn-subtle text-[10px] font-mono font-bold text-slate-300 cursor-pointer"
            >
              CLEAR HISTORY
            </button>
          )}
        </div>

        {digests.length === 0 ? (
          <div className="chrono-well rounded-xl p-4 text-center text-[11px] font-mono text-slate-400">
            No post-game session digests logged yet. Play a matched game with Post-Game Digest enabled to capture automatic FPS, 1%/0.1% lows, and peak temperatures.
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 font-mono">
            {digests.slice(0, 6).map((d) => (
              <div key={d.id} className="chrono-well rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{d.gameName}</div>
                    <div className="text-[10px] text-slate-400 flex items-center gap-2">
                      <span>{d.processName}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {formatDuration(d.durationSec)}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/40 shrink-0">
                    {d.smoothnessGrade || 'Recorded'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-[10px]">
                  <div className="bg-black/35 rounded-lg px-2 py-1">
                    <div className="text-slate-400">AVG FPS</div>
                    <div className="text-xs font-black text-[#22f3c4]">{d.avgFps ?? '--'}</div>
                  </div>
                  <div className="bg-black/35 rounded-lg px-2 py-1">
                    <div className="text-slate-400">1% / 0.1%</div>
                    <div className="text-xs font-bold text-cyan-300">{d.fps1Low ?? '--'} / {d.fps01Low ?? '--'}</div>
                  </div>
                  <div className="bg-black/35 rounded-lg px-2 py-1">
                    <div className="text-slate-400">PEAK °C</div>
                    <div className="text-xs font-bold text-amber-300">{d.peakCpuTemp || '--'}° / {d.peakGpuTemp || '--'}°</div>
                  </div>
                  <div className="bg-black/35 rounded-lg px-2 py-1">
                    <div className="text-slate-400">STUTTERS</div>
                    <div className={`text-xs font-bold flex items-center gap-1 ${((d.throttleEvents ?? d.throttleCount ?? 0) > 0) ? 'text-rose-400' : 'text-emerald-300'}`}>
                      {((d.throttleEvents ?? d.throttleCount ?? 0) > 0) && <Flame className="w-3 h-3" />}
                      {d.stutterCount ?? 0}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
