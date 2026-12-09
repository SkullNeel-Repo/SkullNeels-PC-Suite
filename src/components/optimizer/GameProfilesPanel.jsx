import React, { useState, useEffect, useCallback } from 'react';
import {
  Gamepad2,
  Plus,
  Trash2,
  Save,
  ShieldCheck,
  Power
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

export default function GameProfilesPanel({ onLog }) {
  const { showToast } = useActionModal();
  const [profiles, setProfiles] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadProfiles = useCallback(async () => {
    const list = await window.electronAPI?.getGameProfiles?.().catch(() => []);
    if (Array.isArray(list)) setProfiles(list);
  }, []);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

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
              Per-Game Automatic Profile Switcher
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Automatically switches power plan, HUD corner, and DNS when a matched game executable enters foreground.
          </p>
        </div>
        <span className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2.5 py-1 inline-flex items-center gap-1" data-chip-tone="keep">
          <ShieldCheck className="w-3 h-3" />
          100% READ-ONLY FOREGROUND WATCHER
        </span>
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
            className="w-full bg-[#07090e] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500]"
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
            className="w-full bg-[#07090e] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500]"
          />
        </div>
        <div className="md:col-span-2 space-y-1">
          <label className="text-[10px] text-slate-400 uppercase block">Power Plan</label>
          <select
            value={form.powerPlan}
            onChange={(e) => setForm((f) => ({ ...f, powerPlan: e.target.value }))}
            className="w-full bg-[#07090e] border border-white/15 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500]"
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
            className="w-full bg-[#07090e] border border-white/15 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500]"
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
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 cursor-pointer transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
