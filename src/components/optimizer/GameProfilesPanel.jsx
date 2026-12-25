import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Trash2,
  Save,
  ShieldCheck,
  Power,
  Clock,
  Flame,
  FolderOpen,
  Radar,
  Cpu,
  Search,
  X,
  Check,
  Loader2,
  Play,
  Square,
  CheckCircle2
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';
import OptimizerInfoTooltip from './OptimizerInfoTooltip';
import { useActionModal } from '../../context/ActionModalContext';

const EMPTY_FORM = {
  name: '',
  processName: '',
  powerPlan: 'unchanged',
  priorityMode: 'unchanged',
  gamingUltraMode: false,
  hudCorner: 'middle-left',
  hudMode: 'compact',
  dnsPresetId: 'unchanged',
  autoShowHud: true,
  notes: ''
};

const HUD_POSITION_OPTIONS = [
  { value: 'top-left', label: 'Top Left' },
  { value: 'top-center', label: 'Top Center' },
  { value: 'top-right', label: 'Top Right' },
  { value: 'middle-left', label: 'Middle Left' },
  { value: 'middle-right', label: 'Middle Right' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'bottom-center', label: 'Bottom Center' },
  { value: 'bottom-right', label: 'Bottom Right' },
  { value: 'hidden', label: 'Hide HUD During Game' },
  { value: 'unchanged', label: 'Keep Current HUD' }
];

const HUD_MODE_OPTIONS = [
  { value: 'default', label: 'Keep Current Mode' },
  { value: 'compact', label: 'Compact' },
  { value: 'important', label: 'Important' },
  { value: 'detailed', label: 'Detailed' },
  { value: 'off', label: 'Off (Hidden)' }
];

const HUD_MODE_LABELS = {
  default: 'Current',
  compact: 'Compact',
  important: 'Important',
  detailed: 'Detailed',
  off: 'Off'
};

const POWER_PLAN_LABELS = {
  ultimate_performance: 'Ultimate Performance',
  high_performance: 'High Performance',
  balanced: 'Balanced',
  unchanged: 'Unchanged'
};

const PRIORITY_MODE_LABELS = {
  high_foreground: 'High Foreground',
  unchanged: 'Unchanged'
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
  const [engagingId, setEngagingId] = useState('');
  const [watcherStatus, setWatcherStatus] = useState({
    watcherEnabled: true,
    postGameDigestEnabled: true,
    enabledProfilesCount: 0,
    pollingActive: false,
    transitionState: 'idle',
    activeProfile: null,
    lastTransitionAt: '',
    lastError: ''
  });
  const [digests, setDigests] = useState([]);
  const [configuringWatcher, setConfiguringWatcher] = useState(false);

  // .exe picker drawer state ('installed' | 'processes' | null)
  const [pickerMode, setPickerMode] = useState(null);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerFilter, setPickerFilter] = useState('');
  const [detectedGames, setDetectedGames] = useState([]);
  const [runningProcesses, setRunningProcesses] = useState([]);
  const [browsingExe, setBrowsingExe] = useState(false);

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

  const handleBrowseExe = async () => {
    setBrowsingExe(true);
    try {
      const res = await window.electronAPI?.browseGameExecutable?.();
      if (!res || res.canceled) return;
      if (res.blocked) {
        showToast?.({
          title: 'Protected Process Blocked',
          message: res.error || 'Selected executable is a protected system or anti-cheat process.',
          type: 'error',
          statusLabel: 'BLOCKED'
        });
        return;
      }
      if (res.processName) {
        setForm((prev) => ({
          ...prev,
          processName: res.processName,
          name: prev.name.trim() ? prev.name : (res.suggestedName || res.processName.replace(/\.exe$/i, ''))
        }));
        setPickerMode(null);
      }
    } finally {
      setBrowsingExe(false);
    }
  };

  const openPicker = async (mode) => {
    if (pickerMode === mode) {
      setPickerMode(null);
      return;
    }
    setPickerMode(mode);
    setPickerFilter('');
    setPickerLoading(true);
    try {
      if (mode === 'installed') {
        const list = await window.electronAPI?.detectInstalledGames?.().catch(() => []);
        setDetectedGames(Array.isArray(list) ? list : []);
      } else if (mode === 'processes') {
        const list = await window.electronAPI?.listRunningProcesses?.().catch(() => []);
        setRunningProcesses(Array.isArray(list) ? list : []);
      }
    } finally {
      setPickerLoading(false);
    }
  };

  const applyPickedExecutable = (displayName, exeName) => {
    setForm((prev) => ({
      ...prev,
      name: displayName || prev.name || exeName.replace(/\.exe$/i, ''),
      processName: exeName
    }));
    setPickerMode(null);
  };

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

  const handleEngageProfileNow = async (prof) => {
    setEngagingId(prof.id);
    try {
      const res = await window.electronAPI?.engageGameProfileNow?.(prof.id);
      if (res?.status) setWatcherStatus((prev) => ({ ...prev, ...res.status }));
      if (res?.success) {
        const actionsText = Array.isArray(res.appliedActions) && res.appliedActions.length > 0
          ? res.appliedActions.join(', ')
          : 'session tracking active';
        showToast?.({
          title: `${prof.name} Profile Engaged`,
          message: `Verified OS changes applied (${actionsText}). Safe while game is running — zero process injection.`,
          type: 'success',
          statusLabel: 'ENGAGED'
        });
        onLog?.({ title: `Engaged ${prof.name}`, type: 'success', message: `Applied: ${actionsText}` });
      } else {
        showToast?.({
          title: 'Profile Engage Failed',
          message: res?.error || 'Could not apply profile changes. Run as Administrator for full power/MMCSS tuning.',
          type: 'error',
          statusLabel: 'FAILED'
        });
      }
    } finally {
      setEngagingId('');
    }
  };

  const handleDisengageSession = async () => {
    setEngagingId('__disengage__');
    try {
      const res = await window.electronAPI?.disengageActiveGameProfile?.();
      if (res?.status) setWatcherStatus((prev) => ({ ...prev, ...res.status }));
      if (res?.digest) {
        setDigests((prev) => [res.digest, ...prev.filter((d) => d.id !== res.digest.id)].slice(0, 20));
      }
      showToast?.({
        title: 'Game Session Ended & Reverted',
        message: res?.digest
          ? `Baseline power, priority & HUD restored. Recorded Post-Game Analysis for ${res.digest.gameName}.`
          : 'Baseline power plan, foreground priority and HUD position restored cleanly.',
        type: 'info',
        statusLabel: 'REVERTED'
      });
    } finally {
      setEngagingId('');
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

  const persistProfiles = async (nextList, toastTitle, { optimistic = true } = {}) => {
    const previousList = profiles;
    if (optimistic) {
      setProfiles(nextList);
    }
    setSaving(true);
    try {
      const res = await window.electronAPI?.saveGameProfiles?.(nextList);
      if (res?.success) {
        const savedList = Array.isArray(res.profiles) ? res.profiles : nextList;
        setProfiles(savedList);
        if (res.status && typeof res.status === 'object') {
          setWatcherStatus((prev) => ({ ...prev, ...res.status }));
        } else {
          const status = await window.electronAPI?.getGameWatcherStatus?.().catch(() => null);
          if (status) setWatcherStatus((prev) => ({ ...prev, ...status }));
        }
        showToast?.({
          title: toastTitle,
          message: `Saved ${savedList.length} per-game profile(s).`,
          type: 'success',
          statusLabel: 'SAVED'
        });
        onLog?.({ title: toastTitle, type: 'success', message: `Updated per-game profile rules (${savedList.length} total).` });
        return true;
      }
      if (optimistic) setProfiles(previousList);
      showToast?.({
        title: 'Profile Rejected',
        message: res?.error || 'Could not save game profile (anti-cheat or invalid process name blocked).',
        type: 'error',
        statusLabel: 'BLOCKED'
      });
      return false;
    } catch (err) {
      if (optimistic) setProfiles(previousList);
      showToast?.({
        title: 'Profile Save Failed',
        message: err?.message || 'Unexpected error saving profile.',
        type: 'error',
        statusLabel: 'ERROR'
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAddProfile = async (e) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    const cleanProc = form.processName.trim();
    if (!cleanName || !cleanProc) return;
    const normalizedProc = (cleanProc.toLowerCase().endsWith('.exe') ? cleanProc : `${cleanProc}.exe`).toLowerCase();
    const duplicate = profiles.some((p) => String(p?.processName || '').trim().toLowerCase() === normalizedProc);
    if (duplicate) {
      showToast?.({
        title: 'Duplicate Game Process',
        message: `A profile for "${normalizedProc}" already exists.`,
        type: 'warning',
        statusLabel: 'EXISTS'
      });
      return;
    }
    const newId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `gp-${crypto.randomUUID()}`
      : `gp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const newProfile = {
      id: newId,
      name: cleanName,
      processName: normalizedProc,
      enabled: true,
      powerPlan: form.powerPlan,
      priorityMode: form.priorityMode,
      gamingUltraMode: Boolean(form.gamingUltraMode),
      hudCorner: form.hudCorner,
      hudMode: form.hudCorner === 'hidden' ? 'off' : form.hudMode,
      dnsPresetId: form.dnsPresetId,
      autoShowHud: Boolean(form.autoShowHud && form.hudMode !== 'off'),
      notes: form.notes.trim()
    };
    const ok = await persistProfiles([...profiles, newProfile], 'Game Profile Added');
    if (ok) setForm(EMPTY_FORM);
  };

  const handleToggleEnabled = async (id) => {
    const next = profiles.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p));
    await persistProfiles(next, 'Game Profile Toggled');
  };

  const handleToggleGamingUltraMode = async (id) => {
    const next = profiles.map((p) => {
      if (p.id !== id) return p;
      const cur = p.gamingUltraMode !== undefined ? Boolean(p.gamingUltraMode) : p.powerPlan === 'ultimate_performance';
      return { ...p, gamingUltraMode: !cur };
    });
    await persistProfiles(next, 'Gaming Ultra Auto-Switch Updated');
  };

  const handleToggleAutoShowHud = async (id) => {
    const next = profiles.map((p) => (p.id === id ? { ...p, autoShowHud: !(p.autoShowHud !== false) } : p));
    await persistProfiles(next, 'Per-Game Auto-HUD Updated');
  };

  const handleDelete = async (id) => {
    const next = profiles.filter((p) => p.id !== id);
    await persistProfiles(next, 'Game Profile Removed');
  };

  const existingProcSet = new Set(profiles.map((p) => String(p.processName || '').toLowerCase()));
  const pickerQuery = pickerFilter.trim().toLowerCase();
  const filteredDetected = detectedGames.filter((g) =>
    !pickerQuery ||
    g.name.toLowerCase().includes(pickerQuery) ||
    g.processName.toLowerCase().includes(pickerQuery) ||
    g.source.toLowerCase().includes(pickerQuery)
  );
  const filteredProcesses = runningProcesses.filter((p) =>
    !pickerQuery ||
    p.processName.toLowerCase().includes(pickerQuery) ||
    (p.windowTitle || '').toLowerCase().includes(pickerQuery) ||
    (p.suggestedName || '').toLowerCase().includes(pickerQuery)
  );

  const activeProf = watcherStatus.activeProfile;

  return (
    <div data-search-target="optimizer-game-profiles" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-[#ff5500]/40">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon3D name="gaming" size={22} active className="shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Per-Game Automatic Profile Switcher &amp; Live Watcher
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Polls foreground &amp; running game executables (even minimized), switches Windows Power Plan &amp; HUD placement cleanly, and records Post-Game Analysis on exit.
            </p>
          </div>
        </div>
        <span className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2.5 py-1 inline-flex items-center gap-1 shrink-0" data-chip-tone="keep">
          <ShieldCheck className="w-3 h-3" />
          100% READ-ONLY FOREGROUND WATCHER
        </span>
      </div>

      {/* Live Foreground Watcher Controls & Active Session Banner */}
      <div className="chrono-well rounded-xl p-3.5 space-y-2.5 font-mono text-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon3D name="gaming" size={20} active={Boolean(watcherStatus.watcherEnabled)} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-white font-bold flex items-center gap-2 flex-wrap">
                <span>Live Auto-Switch Watcher</span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full border ${
                  watcherStatus.transitionState === 'engaging' || watcherStatus.transitionState === 'reverting'
                    ? 'bg-amber-950/70 text-amber-300 border-amber-500/45'
                    : activeProf
                    ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/45'
                    : watcherStatus.watcherEnabled
                      ? 'bg-cyan-950/60 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-900/60 text-slate-400 border-white/15'
                }`}>
                  {watcherStatus.transitionState === 'engaging'
                    ? 'SWITCHING PROFILE...'
                    : watcherStatus.transitionState === 'reverting'
                      ? 'REVERTING TO ORIGINAL...'
                      : activeProf
                    ? `ENGAGED: ${activeProf.name}`
                    : watcherStatus.watcherEnabled
                      ? `ARMED (${profiles.filter((p) => p.enabled).length} ACTIVE RULES)`
                      : 'PAUSED'}
                </span>
              </div>
              <div className="text-[10.5px] text-slate-400 font-sans">
                Works when minimized or in-game. Applies real OS power plans &amp; HUD anchors without touching game memory or anti-cheat.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={configuringWatcher}
                onClick={() => handleToggleWatcher({ watcherEnabled: !watcherStatus.watcherEnabled })}
                aria-pressed={Boolean(watcherStatus.watcherEnabled)}
                className={`px-3 py-1.5 rounded-lg text-[10.5px] font-bold border transition cursor-pointer whitespace-nowrap ${
                  watcherStatus.watcherEnabled
                    ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-300'
                    : 'chrono-btn-subtle text-slate-400'
                }`}
              >
                AUTO-SWITCH: {watcherStatus.watcherEnabled ? 'ON' : 'OFF'}
              </button>
              <OptimizerInfoTooltip
                title="Live Per-Game Auto-Switch Watcher"
                safetyTier="safe_recommended"
                recommendation="Keep ON for automatic zero-touch power plan, foreground scheduler priority, and HUD positioning when a configured game starts."
                osImpact="Uses <0.1% idle CPU via ETW + native tasklist (5s cadence, skipped automatically when ETW is active). Restores your baseline automatically on game exit."
                subsystem="Read-only process list + Windows Power Plan + Foreground Priority + Frosted Glass HUD"
              />
            </div>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={configuringWatcher}
                onClick={() => handleToggleWatcher({ postGameDigestEnabled: !watcherStatus.postGameDigestEnabled })}
                aria-pressed={Boolean(watcherStatus.postGameDigestEnabled)}
                className={`px-3 py-1.5 rounded-lg text-[10.5px] font-bold border transition cursor-pointer whitespace-nowrap ${
                  watcherStatus.postGameDigestEnabled
                    ? 'bg-cyan-950/60 border-cyan-500/45 text-cyan-300'
                    : 'chrono-btn-subtle text-slate-400'
                }`}
              >
                POST-GAME DIGEST: {watcherStatus.postGameDigestEnabled ? 'ON' : 'OFF'}
              </button>
              <OptimizerInfoTooltip
                title="Automatic Post-Game FPS & Thermal Digest"
                safetyTier="safe_recommended"
                recommendation="Recommended ON — summarizes avg FPS, 1%/0.1% lows, stutter count, and peak CPU/GPU temperatures after each matched session."
                osImpact="Negligible overhead (<0.05% CPU). Aggregates in-memory ETW telemetry samples already collected during gameplay and writes a small local JSON entry on exit."
                subsystem="User-mode ETW frame-time aggregator (local session history JSON)"
              />
            </div>
          </div>
        </div>

        {/* Verified Active Profile Telemetry Strip */}
        {activeProf && (
          <div className="rounded-lg bg-emerald-950/35 border border-emerald-500/35 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Active Session: {activeProf.name}</span>
                <code className="text-[10px] px-1.5 py-0.5 rounded bg-black/45 text-cyan-300 border border-white/10">
                  {activeProf.processName}
                </code>
                <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  via {activeProf.detectionSource || 'auto'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
                <span>Applied OS changes:</span>
                {Array.isArray(activeProf.appliedActions) && activeProf.appliedActions.length > 0 ? (
                  activeProf.appliedActions.map((act, idx) => (
                    <span key={`${act}-${idx}`} className="px-1.5 py-0.5 rounded sn-tone-success border text-[10px]">
                      {act}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-400">Session telemetry recording</span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={handleDisengageSession}
              disabled={engagingId === '__disengage__'}
              className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/45 text-rose-200 text-[10.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              {engagingId === '__disengage__' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Square className="w-3 h-3" />}
              <span>END SESSION &amp; ANALYZE</span>
            </button>
          </div>
        )}
      </div>

      <SafetyTierBadge
        variant="banner"
        title="Anti-Cheat Safe Game Detection"
        safety={{
          tier: 'safe_recommended',
          plainSummary: 'Uses read-only ETW telemetry & native tasklist.exe process queries (zero PowerShell spikes, zero DLL injection, zero hooks) — safe to apply while a game is already open.',
          nativeMethod: 'Read-only process polling with verified Power Plan, High Foreground priority, and automatic HUD mode/position restore on exit.'
        }}
      />

      {/* Add Profile Form + .exe Quick Picker Toolbar */}
      <form onSubmit={handleAddProfile} className="chrono-well rounded-xl p-3.5 space-y-3 font-mono text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
          <span className="text-[10.5px] font-bold text-slate-300 uppercase tracking-wider">
            Select Executable Source
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleBrowseExe}
              disabled={browsingExe}
              className="px-2.5 py-1.5 rounded-lg chrono-btn-subtle text-[10.5px] font-bold text-slate-200 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {browsingExe ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderOpen className="w-3.5 h-3.5 text-[#ff7029]" />}
              <span>Browse .exe</span>
            </button>
            <button
              type="button"
              onClick={() => openPicker('installed')}
              aria-expanded={pickerMode === 'installed'}
              className={`px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold border flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                pickerMode === 'installed'
                  ? 'bg-[#ff5500]/20 border-[#ff5500]/60 text-white'
                  : 'chrono-btn-subtle text-slate-200 hover:text-white'
              }`}
            >
              <Radar className="w-3.5 h-3.5 text-emerald-400" />
              <span>Auto-Detect Games</span>
            </button>
            <button
              type="button"
              onClick={() => openPicker('processes')}
              aria-expanded={pickerMode === 'processes'}
              className={`px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold border flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                pickerMode === 'processes'
                  ? 'bg-[#ff5500]/20 border-[#ff5500]/60 text-white'
                  : 'chrono-btn-subtle text-slate-200 hover:text-white'
              }`}
            >
              <Cpu className="w-3.5 h-3.5 text-cyan-300" />
              <span>Running Processes</span>
            </button>
          </div>
        </div>

        {/* Inline Searchable Picker Drawer for Installed Games or Running Processes */}
        {pickerMode && (
          <div className="rounded-xl p-3 bg-black/35 border border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-bold text-white">
                {pickerMode === 'installed' ? (
                  <>
                    <Radar className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Verified Installed Games (Steam · Epic · Riot · Xbox · Battle.net · GOG · Ubisoft · EA)</span>
                  </>
                ) : (
                  <>
                    <Cpu className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Active User-Mode Running Processes</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3 h-3 text-slate-500 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={pickerFilter}
                    onChange={(e) => setPickerFilter(e.target.value)}
                    placeholder={pickerMode === 'installed' ? 'Filter games...' : 'Filter processes...'}
                    aria-label={pickerMode === 'installed' ? 'Filter detected games' : 'Filter running processes'}
                    className="sn-input rounded-lg pl-7 pr-2.5 py-1 text-[11px] w-44"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPickerMode(null)}
                  aria-label="Close executable picker"
                  className="p-1 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {pickerLoading ? (
              <div className="py-4 text-center text-[11px] text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{pickerMode === 'installed' ? 'Scanning launcher manifests, Windows registry & PE GUI signatures...' : 'Reading active user-mode processes...'}</span>
              </div>
            ) : pickerMode === 'installed' ? (
              filteredDetected.length === 0 ? (
                <div className="py-4 text-center text-[11px] text-slate-400">
                  No verified installed games found matching that filter. Use Browse .exe to select any game binary manually.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-52 overflow-y-auto pr-1">
                  {filteredDetected.map((g) => {
                    const alreadyAdded = existingProcSet.has(g.processName.toLowerCase());
                    return (
                      <button
                        key={`${g.source}:${g.processName}`}
                        type="button"
                        title={g.fullPath || g.processName}
                        onClick={() => applyPickedExecutable(g.name, g.processName)}
                        className="text-left rounded-lg px-2.5 py-2 border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] hover:border-[#ff5500]/50 transition cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-bold text-white truncate">{g.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {g.processName} · <span className="text-emerald-300/90">{g.source}</span>
                          </div>
                          {g.engineHint && (
                            <div className="text-[9.5px] text-cyan-300/85 truncate mt-0.5">
                              {g.engineHint}{g.subsystem ? ` · PE ${g.subsystem}` : ''}
                            </div>
                          )}
                        </div>
                        {alreadyAdded && (
                          <span className="text-[9.5px] text-emerald-300 inline-flex items-center gap-0.5 shrink-0">
                            <Check className="w-3 h-3" /> Added
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )
            ) : filteredProcesses.length === 0 ? (
              <div className="py-4 text-center text-[11px] text-slate-400">
                No matching user processes running right now. Launch a game or use Browse .exe.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-52 overflow-y-auto pr-1">
                {filteredProcesses.map((proc) => (
                  <button
                    key={proc.processName}
                    type="button"
                    title={proc.fullPath || proc.processName}
                    onClick={() => applyPickedExecutable(proc.suggestedName, proc.processName)}
                    className="text-left rounded-lg px-2.5 py-2 border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] hover:border-cyan-400/50 transition cursor-pointer"
                  >
                    <div className="text-[11.5px] font-bold text-white truncate">{proc.processName}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {proc.windowTitle || proc.suggestedName}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
          <div className="md:col-span-2 space-y-1">
            <label htmlFor="gp-game-name" className="text-[10px] text-slate-400 uppercase block">Game Name</label>
            <input
              id="gp-game-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Valorant"
              required
              className="w-full sn-input rounded-lg px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="md:col-span-3 space-y-1">
            <label htmlFor="gp-exe-name" className="text-[10px] text-slate-400 uppercase block">Executable (.exe)</label>
            <input
              id="gp-exe-name"
              type="text"
              value={form.processName}
              onChange={(e) => setForm((f) => ({ ...f, processName: e.target.value }))}
              placeholder="e.g. VALORANT-Win64-Shipping.exe"
              required
              className="w-full sn-input rounded-lg px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <label htmlFor="gp-power-plan" className="text-[10px] text-slate-400 uppercase block">Power Plan</label>
              <OptimizerInfoTooltip
                title="Per-Game Windows Power Plan"
                safetyTier="safe_recommended"
                recommendation="Use Ultimate or High Performance on plugged-in desktops/laptops. Avoid Ultimate while running on battery."
                osImpact="Eliminates CPU core parking & P-state ramp latency during matches (+3–10% steadier 1% low FPS); reverts to your original Windows plan on exit."
                subsystem="powercfg /setactive + AC Min Processor State 100%"
              />
            </div>
            <select
              id="gp-power-plan"
              value={form.powerPlan}
              onChange={(e) => setForm((f) => ({ ...f, powerPlan: e.target.value }))}
              className="w-full sn-select rounded-lg px-2 py-1.5 text-xs"
            >
              <option value="ultimate_performance">Ultimate Perf</option>
              <option value="high_performance">High Perf</option>
              <option value="balanced">Balanced</option>
              <option value="unchanged">Unchanged</option>
            </select>
          </div>
          <div className="md:col-span-2 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <label htmlFor="gp-priority-mode" className="text-[10px] text-slate-400 uppercase block whitespace-nowrap">Priority</label>
              <OptimizerInfoTooltip
                title="Foreground Process Scheduler Priority"
                safetyTier="safe_recommended"
                recommendation="Recommended ON for competitive shooters and frame-paced titles. 100% OS-level — never touches game memory or anti-cheat."
                osImpact="Prioritizes the active game window with short, responsive CPU time slices and high GPU scheduling priority to reduce input jitter."
                subsystem="Windows Priority Control & Game Scheduling"
              />
            </div>
            <select
              id="gp-priority-mode"
              value={form.priorityMode}
              onChange={(e) => setForm((f) => ({ ...f, priorityMode: e.target.value }))}
              className="w-full sn-select rounded-lg px-2 py-1.5 text-xs"
            >
              <option value="high_foreground">High Foreground</option>
              <option value="unchanged">Unchanged</option>
            </select>
          </div>
          <div className="md:col-span-2 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <label htmlFor="gp-hud-corner" className="text-[10px] text-slate-400 uppercase block">HUD Zone</label>
              <OptimizerInfoTooltip
                title="Per-Game HUD Zone & Preferred Mode"
                safetyTier="safe_recommended"
                recommendation="Pick Middle Left or Middle Right to avoid blocking in-game minimaps, kill feeds, and health bars at screen corners."
                osImpact="Automatically switches to your preferred HUD mode and zone when this game launches, then restores your previous HUD state on exit."
                subsystem="Always-On-Top Frosted Glass Overlay (zero hooks)"
              />
            </div>
            <select
              id="gp-hud-corner"
              value={form.hudCorner}
              onChange={(e) => setForm((f) => ({
                ...f,
                hudCorner: e.target.value,
                hudMode: e.target.value === 'hidden' ? 'off' : (f.hudMode === 'off' ? 'compact' : f.hudMode),
                autoShowHud: e.target.value === 'hidden' ? false : f.autoShowHud
              }))}
              className="w-full sn-select rounded-lg px-2 py-1.5 text-xs"
            >
              {HUD_POSITION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-1">
            <button
              type="submit"
              disabled={saving}
              title="Add per-game profile"
              className="w-full px-2.5 py-2 rounded-lg chrono-btn text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? <Save className="w-3.5 h-3.5 animate-pulse" /> : <Plus className="w-3.5 h-3.5" />}
              <span>ADD</span>
            </button>
          </div>
        </div>

        {/* Gaming Ultra Mode & Auto-Show HUD Option Rows */}
        <div className="space-y-2 pt-2 border-t border-white/[0.06]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-[11px] font-sans text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(form.gamingUltraMode)}
                onChange={(e) => setForm((f) => ({ ...f, gamingUltraMode: e.target.checked }))}
                className="accent-[#ff5500] w-3.5 h-3.5 rounded cursor-pointer"
              />
              <Flame className={`w-3.5 h-3.5 shrink-0 ${form.gamingUltraMode ? 'text-[#ff7029]' : 'text-slate-500'}`} />
              <span>
                <strong className="text-white">Turn On Gaming Ultra Mode</strong> when this game launches (auto-reverts to original/default on close)
              </span>
            </label>
            <span className={`text-[10px] font-mono ${form.gamingUltraMode ? 'text-[#ff7029]' : 'text-slate-400'}`}>
              {form.gamingUltraMode ? 'Ultra Mode armed' : 'Plan & Priority only'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-[11px] font-sans text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={form.hudCorner !== 'hidden' && form.hudMode !== 'off' && Boolean(form.autoShowHud)}
                disabled={form.hudCorner === 'hidden' || form.hudMode === 'off'}
                onChange={(e) => setForm((f) => ({ ...f, autoShowHud: e.target.checked }))}
                className="accent-[#ff5500] w-3.5 h-3.5 rounded cursor-pointer"
              />
              <span>
                <strong className="text-white">Preferred HUD Mode</strong> when this game launches (auto-restores previous HUD on exit)
              </span>
            </label>
            <div className="flex items-center gap-2">
              <select
                id="gp-hud-mode"
                aria-label="Preferred HUD mode for this game"
                value={form.hudCorner === 'hidden' ? 'off' : form.hudMode}
                disabled={form.hudCorner === 'hidden'}
                onChange={(e) => setForm((f) => ({
                  ...f,
                  hudMode: e.target.value,
                  autoShowHud: e.target.value === 'off' ? false : true
                }))}
                className="sn-select rounded-lg px-2 py-1 text-[10.5px]"
              >
                {HUD_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </form>

      {/* Saved Profiles List */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
        {profiles.length === 0 ? (
          <div className="chrono-well rounded-xl p-6 text-center text-xs font-mono text-slate-400 xl:col-span-2">
            No per-game profiles configured yet. Click Auto-Detect Games or Browse .exe above.
          </div>
        ) : (
          profiles.map((prof) => {
            const isEngaged = activeProf && activeProf.id === prof.id;
            return (
              <div
                key={prof.id}
                className={`chrono-well rounded-xl p-3.5 flex flex-col justify-between gap-2.5 border transition ${
                  isEngaged
                    ? 'border-emerald-400/60 bg-emerald-950/20'
                    : prof.enabled
                      ? 'border-emerald-500/30'
                      : 'border-white/5 opacity-70'
                }`}
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-white">{prof.name}</span>
                    <code className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/50 text-cyan-300 border border-white/10">
                      {prof.processName}
                    </code>
                    {isEngaged && (
                      <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                        LIVE NOW
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-mono text-slate-400">
                    <span>Ultra Mode: <strong className={(prof.gamingUltraMode !== undefined ? prof.gamingUltraMode : prof.powerPlan === 'ultimate_performance') ? 'text-[#ff7029]' : 'text-slate-400'}>{(prof.gamingUltraMode !== undefined ? prof.gamingUltraMode : prof.powerPlan === 'ultimate_performance') ? 'ON (Auto-Revert)' : 'OFF'}</strong></span>
                    <span>• Plan: <strong className="text-slate-200">{POWER_PLAN_LABELS[prof.powerPlan] || prof.powerPlan}</strong></span>
                    <span>• Priority: <strong className="text-cyan-300">{PRIORITY_MODE_LABELS[prof.priorityMode || (prof.powerPlan !== 'unchanged' ? 'high_foreground' : 'unchanged')]}</strong></span>
                    <span>• HUD Mode: <strong className="text-emerald-300">{prof.hudCorner === 'hidden' ? 'Off' : (HUD_MODE_LABELS[prof.hudMode] || 'Current')}</strong></span>
                    <span>• Zone: <strong className="text-slate-200">{prof.hudCorner}</strong></span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => handleToggleGamingUltraMode(prof.id)}
                    disabled={saving}
                    aria-pressed={Boolean(prof.gamingUltraMode !== undefined ? prof.gamingUltraMode : prof.powerPlan === 'ultimate_performance')}
                    title="Toggle Gaming Ultra Mode for this game (automatically reverts to original on game close)"
                    className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold border cursor-pointer transition whitespace-nowrap inline-flex items-center gap-1 ${
                      (prof.gamingUltraMode !== undefined ? prof.gamingUltraMode : prof.powerPlan === 'ultimate_performance')
                        ? 'bg-[#ff5500]/20 border-[#ff5500]/55 text-[#ff8a4c] hover:bg-[#ff5500]/30'
                        : 'bg-slate-900/60 border-white/15 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Flame className="w-3 h-3" />
                    <span>ULTRA: {(prof.gamingUltraMode !== undefined ? prof.gamingUltraMode : prof.powerPlan === 'ultimate_performance') ? 'ON' : 'OFF'}</span>
                  </button>
                  {prof.hudCorner !== 'hidden' && (
                    <button
                      type="button"
                      onClick={() => handleToggleAutoShowHud(prof.id)}
                      disabled={saving}
                      aria-pressed={prof.autoShowHud !== false}
                      title="Toggle automatic HUD activation when this game launches"
                      className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold border cursor-pointer transition whitespace-nowrap ${
                        prof.autoShowHud !== false
                          ? 'bg-cyan-950/60 border-cyan-400/45 text-cyan-200 hover:bg-cyan-900/60'
                          : 'bg-slate-900/60 border-white/15 text-slate-400 hover:text-white'
                      }`}
                    >
                      HUD: {prof.autoShowHud !== false ? 'AUTO ON' : 'MANUAL'}
                    </button>
                  )}
                  {isEngaged ? (
                    <button
                      type="button"
                      onClick={handleDisengageSession}
                      disabled={engagingId === '__disengage__'}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border bg-rose-950/60 border-rose-500/45 text-rose-200 hover:bg-rose-900/70 inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Square className="w-3 h-3" />
                      <span>END</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleEngageProfileNow(prof)}
                      disabled={Boolean(engagingId) || saving}
                      title="Immediately apply this profile's OS power plan, priority & auto-show HUD safely"
                      className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border bg-cyan-950/55 border-cyan-500/40 text-cyan-200 hover:bg-cyan-900/60 inline-flex items-center gap-1 cursor-pointer transition disabled:opacity-50"
                    >
                      {engagingId === prof.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                      <span>ENGAGE NOW</span>
                    </button>
                  )}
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
                    <span>{prof.enabled ? 'AUTO ON' : 'PAUSED'}</span>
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
            );
          })
        )}
      </div>

      {/* Post-Game Session Digests */}
      <div className="pt-2 border-t border-white/[0.08] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Icon3D name="health_score" size={18} active className="shrink-0" />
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
            No post-game session digests logged yet. Play a matched game (or click ENGAGE NOW → END SESSION) with Post-Game Digest enabled to capture automatic FPS, 1%/0.1% lows, peak temperatures, and verified applied optimizations.
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 font-mono">
            {digests.slice(0, 6).map((d) => (
              <div key={d.id} className="chrono-well rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{d.gameName}</div>
                    <div className="text-[10px] text-slate-400 flex items-center gap-2 flex-wrap">
                      <span>{d.processName}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {formatDuration(d.durationSec)}
                      </span>
                      {d.detectionSource && (
                        <>
                          <span>•</span>
                          <span className="text-cyan-300/80">{d.detectionSource}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/40 shrink-0">
                    {d.smoothnessGrade || 'Recorded'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-[10px]">
                  <div className="bg-black/35 rounded-lg px-2 py-1">
                    <div className="text-slate-400">AVG FPS</div>
                    <div className="text-xs font-black text-[#22f3c4]">{d.avgFps > 0 ? d.avgFps : '--'}</div>
                  </div>
                  <div className="bg-black/35 rounded-lg px-2 py-1">
                    <div className="text-slate-400">1% / 0.1%</div>
                    <div className="text-xs font-bold text-cyan-300">
                      {d.fps1Low > 0 ? `${d.fps1Low} / ${d.fps01Low}` : '-- / --'}
                    </div>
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
                {Array.isArray(d.appliedActions) && d.appliedActions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[9.5px] text-slate-300">
                    <span className="text-slate-500 uppercase">Applied:</span>
                    {d.appliedActions.map((act, idx) => (
                      <span key={`${d.id || 'digest'}-${act}-${idx}`} className="px-1.5 py-0.5 rounded sn-tone-success border text-[9.5px]">
                        {act}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
