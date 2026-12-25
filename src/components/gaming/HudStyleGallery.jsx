import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Monitor, Layers, Gauge, RotateCcw } from 'lucide-react';
import { useActionModal } from '../../context/ActionModalContext';
import SafetyTierBadge from '../SafetyTierBadge';

const DEFAULT_HOTKEY = 'Alt+Shift+P';

const MODE_OPTIONS = [
  { id: 'compact', step: '1st Press', label: 'Compact', sub: 'Enigma × Vodka slim glass pill' },
  { id: 'important', step: '2nd Press', label: 'Important', sub: 'LMB × Vodka tactical glass card' },
  { id: 'detailed', step: '3rd Press', label: 'Detailed', sub: 'Vodka × LMB × Enigma full deck' },
  { id: 'off', step: '4th Press', label: 'Off', sub: '5th press turns back on to Compact' }
];

const NEXT_MODE_MAP = {
  off: 'compact',
  compact: 'important',
  important: 'detailed',
  detailed: 'off'
};

const CORNER_OPTIONS = [
  { id: 'top-left', short: 'TL', label: 'Top-Left' },
  { id: 'top-center', short: 'TC', label: 'Top-Center' },
  { id: 'top-right', short: 'TR', label: 'Top-Right' },
  { id: 'middle-left', short: 'ML', label: 'Middle-Left (Avoids Corners)' },
  { id: 'middle-right', short: 'MR', label: 'Middle-Right (Avoids Corners)' },
  { id: 'bottom-left', short: 'BL', label: 'Bottom-Left' },
  { id: 'bottom-center', short: 'BC', label: 'Bottom-Center' },
  { id: 'bottom-right', short: 'BR', label: 'Bottom-Right' }
];
const VALID_CORNER_IDS = CORNER_OPTIONS.map((c) => c.id);
const HUD_GRID_CELLS = [
  'top-left', 'top-center', 'top-right',
  'middle-left', '__game__', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right'
];

const NET_METRIC_CONTROLS = [
  { key: 'download', label: 'Download (↓)' },
  { key: 'upload', label: 'Upload (↑)' },
  { key: 'sessionTotal', label: 'Session Total' },
  { key: 'sparkline', label: 'Activity Sparkline' },
  { key: 'autoDimIdle', label: 'Auto-Dim Idle' },
  { key: 'ping', label: 'Live Ping (ms)' }
];

const VISUAL_ONLY_HUD_KEYS = new Set(['sparkline', 'microBars', 'autoDimIdle']);

const DEFAULT_NET_METRICS = {
  download: true,
  upload: true,
  sessionTotal: true,
  sparkline: true,
  autoDimIdle: true,
  ping: false
};

const HUD_PRESETS = [
  {
    id: 'esports_minimal',
    label: 'Esports Minimal',
    summary: 'FPS + 1% Low + Ping',
    patch: {
      hudPreset: 'esports_minimal',
      statsHudMode: 'compact',
      showStatsOverlay: true,
      statsHudMetrics: {
        fps: true,
        fps1Low: true,
        ping: true,
        cpuTemp: false,
        gpuTemp: false,
        cpuUsage: false,
        gpuUsage: false,
        cpuClock: false,
        gpuClock: false,
        frameTime: false,
        vram: false
      },
      netHudMetrics: {
        download: false,
        upload: false,
        sessionTotal: false,
        sparkline: false,
        autoDimIdle: true,
        ping: true
      }
    }
  },
  {
    id: 'thermal_watch',
    label: 'Thermal Watch',
    summary: 'CPU Temp + GPU Temp + Usage + Clock',
    patch: {
      hudPreset: 'thermal_watch',
      statsHudMode: 'important',
      showStatsOverlay: true,
      statsHudMetrics: {
        fps: false,
        fps1Low: false,
        ping: false,
        cpuTemp: true,
        gpuTemp: true,
        cpuUsage: true,
        gpuUsage: true,
        cpuClock: true,
        gpuClock: true,
        frameTime: false,
        vram: false
      }
    }
  },
  {
    id: 'stream_creator',
    label: 'Stream / Creator',
    summary: 'Frame Time + VRAM + Net Up/Down',
    patch: {
      hudPreset: 'stream_creator',
      statsHudMode: 'detailed',
      showStatsOverlay: true,
      showTraySpeedWidget: true,
      statsHudMetrics: {
        fps: true,
        fps1Low: false,
        ping: false,
        cpuTemp: false,
        gpuTemp: false,
        cpuUsage: false,
        gpuUsage: false,
        cpuClock: false,
        gpuClock: false,
        frameTime: true,
        vram: true
      },
      netHudMetrics: {
        download: true,
        upload: true,
        sessionTotal: true,
        sparkline: true,
        autoDimIdle: true,
        ping: false
      }
    }
  }
];

function mapKeyEventToAccelerator(e) {
  const rawKey = e.key || '';
  if (['Control', 'Shift', 'Alt', 'Meta', 'OS'].includes(rawKey)) {
    return { pending: true };
  }
  if (!e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
    if (rawKey === 'Backspace' || rawKey === 'Delete') {
      return { accelerator: '' };
    }
    return { error: 'Bare modifierless keys are not allowed. Hold Alt, Ctrl, or Shift.' };
  }
  const mods = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');

  let keyToken = '';
  if (rawKey === ' ') keyToken = 'Space';
  else if (rawKey === '+') keyToken = 'Plus';
  else if (/^Arrow(Up|Down|Left|Right)$/i.test(rawKey)) keyToken = rawKey.replace(/^Arrow/i, '');
  else if (/^[a-z]$/i.test(rawKey) || /^F(?:[1-9]|1[0-9]|2[0-4])$/i.test(rawKey)) keyToken = rawKey.toUpperCase();
  else if (/^[0-9]$/.test(rawKey)) keyToken = rawKey;
  else if (['Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete', 'Tab', 'Escape'].includes(rawKey)) keyToken = rawKey;
  else if (/^[,.\-\/\\[\];'`=]$/.test(rawKey)) keyToken = rawKey;
  else return { error: `Key "${rawKey}" is not supported as a global hotkey.` };

  return { accelerator: [...mods, keyToken].join('+') };
}

export default function HudStyleGallery({
  onLog,
  isAdmin = false,
  traySettings: propTraySettings,
  onUpdateTraySetting,
  isOverlayEnabled: propOverlayEnabled,
  onToggleOverlay,
  isNetOverlayEnabled: propNetOverlayEnabled,
  onToggleNetOverlay
}) {
  const { showToast } = useActionModal();
  const [localSettings, setLocalSettings] = useState(null);
  const [localOverlayEnabled, setLocalOverlayEnabled] = useState(false);
  const [hwStats, setHwStats] = useState(null);
  const [hotkeyError, setHotkeyError] = useState('');
  const hotkeyInputRef = useRef(null);

  const traySettings = propTraySettings || localSettings || {
    statsHudMode: 'compact',
    statsHudScale: 1.0,
    statsHudCorner: 'top-left',
    netHudCorner: 'bottom-left',
    hudOpacity: 0.85,
    hudToggleHotkey: DEFAULT_HOTKEY,
    netHudMetrics: DEFAULT_NET_METRICS,
    showTraySpeedWidget: true
  };

  const activeMode = ['off', 'compact', 'important', 'detailed'].includes(traySettings.statsHudMode)
    ? traySettings.statsHudMode
    : (propOverlayEnabled ? 'compact' : 'off');
  const isOverlayEnabled = activeMode !== 'off' || (typeof propOverlayEnabled === 'boolean' ? propOverlayEnabled : localOverlayEnabled);
  const isNetOverlayEnabled = typeof propNetOverlayEnabled === 'boolean'
    ? propNetOverlayEnabled
    : traySettings.showTraySpeedWidget !== false;

  useEffect(() => {
    let active = true;
    if (!propTraySettings) {
      window.electronAPI?.getTraySettings?.().then((s) => {
        if (active && s) setLocalSettings(s);
      }).catch(() => {});
    }
    if (typeof propOverlayEnabled !== 'boolean') {
      window.electronAPI?.getOverlayState?.().then((ov) => {
        if (active && typeof ov === 'boolean') setLocalOverlayEnabled(ov);
      }).catch(() => {});
    }
    window.electronAPI?.getHardwareStats?.().then((hw) => {
      if (active && hw) setHwStats(hw);
    }).catch(() => {});
    return () => { active = false; };
  }, [propTraySettings, propOverlayEnabled]);

  const applySettingPatch = useCallback(async (partial) => {
    if (onUpdateTraySetting) {
      return await onUpdateTraySetting(partial);
    }
    setLocalSettings((prev) => ({
      ...(prev || {}),
      ...partial,
      ...(partial.netHudMetrics ? { netHudMetrics: { ...(prev?.netHudMetrics || DEFAULT_NET_METRICS), ...partial.netHudMetrics } } : {})
    }));
    return await window.electronAPI?.updateTraySettings?.(partial);
  }, [onUpdateTraySetting]);

  const handleSetMode = useCallback(async (mode) => {
    await applySettingPatch({ statsHudMode: mode, showStatsOverlay: mode !== 'off' });
    setLocalOverlayEnabled(mode !== 'off');
    showToast?.({
      title: mode === 'off' ? 'Telemetry HUD Disabled' : `Telemetry HUD: ${mode.toUpperCase()}`,
      message: mode === 'off'
        ? 'Overlay hidden. Press your cycle hotkey anytime to turn back on to Compact.'
        : 'Unified Vodka × LMB × Enigma translucent glass HUD updated.',
      type: 'success',
      statusLabel: 'HUD UPDATED'
    });
  }, [applySettingPatch, showToast]);

  const handleApplyPreset = useCallback(async (preset) => {
    await applySettingPatch(preset.patch);
    setLocalOverlayEnabled(true);
    showToast?.({
      title: `HUD Preset: ${preset.label}`,
      message: preset.summary,
      type: 'success',
      statusLabel: 'PRESET APPLIED'
    });
  }, [applySettingPatch, showToast]);

  const activePresetId = traySettings.hudPreset || '';
  const hudGameOnly = Boolean(traySettings.hudGameOnly);

  const handleCycleMode = useCallback(async () => {
    const next = NEXT_MODE_MAP[activeMode] || 'compact';
    await handleSetMode(next);
  }, [activeMode, handleSetMode]);

  const handleToggleStatsHud = useCallback(async () => {
    if (onToggleOverlay) {
      await onToggleOverlay();
      return;
    }
    await handleSetMode(isOverlayEnabled ? 'off' : 'compact');
  }, [onToggleOverlay, isOverlayEnabled, handleSetMode]);

  const handleToggleNetHud = useCallback(async () => {
    if (onToggleNetOverlay) {
      onToggleNetOverlay();
      return;
    }
    await applySettingPatch({ showTraySpeedWidget: !isNetOverlayEnabled });
  }, [onToggleNetOverlay, applySettingPatch, isNetOverlayEnabled]);

  const activeScale = Number.isFinite(Number(traySettings.statsHudScale))
    ? Math.min(1.5, Math.max(0.75, Number(traySettings.statsHudScale)))
    : 1.0;
  const activeStatsCorner = VALID_CORNER_IDS.includes(traySettings.statsHudCorner)
    ? traySettings.statsHudCorner
    : 'top-left';
  const activeStatsOffsetX = Math.max(0, Math.min(320, Number(traySettings.statsHudOffsetX) || 0));
  const activeStatsOffsetY = Math.max(0, Math.min(320, Number(traySettings.statsHudOffsetY) || 0));
  const activeNetCorner = VALID_CORNER_IDS.includes(traySettings.netHudCorner)
    ? traySettings.netHudCorner
    : 'bottom-left';
  const activeNetOffsetX = Math.max(0, Math.min(320, Number(traySettings.netHudOffsetX) || 0));
  const activeNetOffsetY = Math.max(0, Math.min(320, Number(traySettings.netHudOffsetY) || 0));
  const activeOpacity = (typeof traySettings.hudOpacity === 'number' && Number.isFinite(traySettings.hudOpacity))
    ? Math.min(1, Math.max(0.4, traySettings.hudOpacity))
    : 0.85;
  const activeNetMetrics = { ...DEFAULT_NET_METRICS, ...(traySettings.netHudMetrics || {}) };
  const netMetricsRef = useRef(activeNetMetrics);
  netMetricsRef.current = activeNetMetrics;
  const anyNetMetricTicked = Object.entries(activeNetMetrics).some(([k, v]) => !VISUAL_ONLY_HUD_KEYS.has(k) && Boolean(v));
  const activeHotkey = typeof traySettings.hudToggleHotkey === 'string' ? traySettings.hudToggleHotkey : DEFAULT_HOTKEY;

  const handleToggleNetMetric = (key, checked) => {
    const nextNet = { ...netMetricsRef.current, [key]: checked };
    netMetricsRef.current = nextNet;
    applySettingPatch({ netHudMetrics: nextNet });
  };

  const handleApplyHotkey = async (nextKey) => {
    setHotkeyError('');
    const res = await applySettingPatch({ hudToggleHotkey: nextKey });
    if (res?.hotkeyError) {
      setHotkeyError(res.hotkeyError);
    }
  };

  const handleHotkeyKeyDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const mapped = mapKeyEventToAccelerator(e);
    if (mapped.pending) return;
    if (mapped.error) {
      setHotkeyError(mapped.error);
      return;
    }
    handleApplyHotkey(mapped.accelerator);
    hotkeyInputRef.current?.blur?.();
  };

  const nextLabel = MODE_OPTIONS.find((m) => m.id === (NEXT_MODE_MAP[activeMode] || 'compact'))?.label || 'Compact';

  return (
    <div className="space-y-5">
      <SafetyTierBadge
        compact
        tier="safe_recommended"
        plainSummary="100% click-through OS-layered overlay with zero DLL injection, zero mouse hooks, and zero game memory reads."
      />
      {/* Unified 3-in-1 Telemetry Deck Studio */}
      <div data-hud-style-gallery="true" data-search-target="gaming-hud-studio" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-cyan-400/35">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-300 shrink-0" />
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Unified Telemetry Deck HUD (Vodka × LMB × Enigma)
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              One translucent glass HUD with real app logo watermark, accurate active game title (blank when idle), online-only game ping, dynamic color coding, and customizable single-hotkey cycling.
            </p>
          </div>
        </div>


        {/* 4-Step Mode Selector */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {MODE_OPTIONS.map((opt) => {
            const isActive = activeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSetMode(opt.id)}
                className={`text-left rounded-xl p-3 border transition cursor-pointer ${
                  isActive
                    ? 'border-cyan-400/70 bg-cyan-950/25 shadow-[0_0_20px_rgba(34,211,238,0.14)]'
                    : 'border-white/10 bg-black/30 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-cyan-300 font-bold">{opt.step}</span>
                  {isActive && <span className="text-emerald-300 font-bold">ACTIVE</span>}
                </div>
                <div className="text-xs font-extrabold text-white mt-1">{opt.label}</div>
                <div className="text-[10.5px] text-slate-400 mt-0.5 leading-snug">{opt.sub}</div>
              </button>
            );
          })}
        </div>

        {/* One-Click HUD Profile Presets + Game-Only Visibility Toggle */}
        <div className="pt-3 border-t border-white/[0.08] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <span className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-300">
              One-Click HUD Profile Presets
            </span>
            <label className="inline-flex items-center gap-2 text-[11px] font-mono text-slate-200 px-2.5 py-1.5 rounded-lg chrono-well border border-white/10 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hudGameOnly}
                onChange={(e) => applySettingPatch({ hudGameOnly: e.target.checked })}
                data-testid="hud-game-only-toggle"
                className="w-3.5 h-3.5 accent-cyan-400 rounded cursor-pointer shrink-0"
              />
              <span>Show only in games (hide on desktop)</span>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {HUD_PRESETS.map((preset) => {
              const isActive = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  data-testid={`hud-preset-${preset.id}`}
                  onClick={() => handleApplyPreset(preset)}
                  className={`text-left rounded-xl p-3 border transition cursor-pointer ${
                    isActive
                      ? 'sn-tone-info border-cyan-400/70'
                      : 'border-white/10 bg-black/25 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold">{preset.label}</span>
                    {isActive && (
                      <span className="text-[9.5px] font-mono font-bold text-emerald-300">ACTIVE</span>
                    )}
                  </div>
                  <div className="text-[10.5px] font-mono text-slate-400 mt-1">{preset.summary}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Placement, Resize Scale, Opacity, Customizable Hotkey & Live Net HUD */}
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Sizing, Glass Opacity, Customizable Hotkey &amp; 8-Zone Placement
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Resize smoothly from 75% to 150%, rebind the single 1→2→3→4→5 cycle hotkey, and position both HUDs independently across all 8 perimeter anchors.
            </p>
          </div>
          <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full border bg-emerald-950/75 text-emerald-300 border-emerald-500/45">
            ANTI-CHEAT SAFE · 0 INJECTION
          </span>
        </div>

        {/* Size Scale, Glass Opacity & Customizable Hotkey Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="chrono-well rounded-xl p-3 space-y-2 border border-white/10">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <label htmlFor="hud-scale-slider" className="text-slate-300 font-bold uppercase tracking-wider">
                Stats HUD Size (Resize)
              </label>
              <div className="flex items-center gap-2">
                <span className="text-cyan-300 font-bold">{Math.round(activeScale * 100)}%</span>
                <button
                  type="button"
                  onClick={() => applySettingPatch({ statsHudScale: 1.0 })}
                  className="text-[9.5px] px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer inline-flex items-center gap-0.5"
                  title="Reset size to 100%"
                >
                  <RotateCcw className="w-2.5 h-2.5" /> 100%
                </button>
              </div>
            </div>
            <input
              id="hud-scale-slider"
              type="range"
              min="0.75"
              max="1.5"
              step="0.05"
              value={activeScale}
              onChange={(e) => applySettingPatch({ statsHudScale: Number(e.target.value) })}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div className="chrono-well rounded-xl p-3 space-y-2 border border-white/10">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <label htmlFor="hud-opacity-slider" className="text-slate-300 font-bold uppercase tracking-wider">
                Glass Opacity
              </label>
              <span className="text-[#ff7029] font-bold">{Math.round(activeOpacity * 100)}%</span>
            </div>
            <input
              id="hud-opacity-slider"
              type="range"
              min="0.4"
              max="1"
              step="0.05"
              value={activeOpacity}
              onChange={(e) => applySettingPatch({ hudOpacity: Number(e.target.value) })}
              className="w-full accent-[#ff5500] cursor-pointer"
            />
          </div>

          <div className="chrono-well rounded-xl p-3 space-y-2 border border-white/10">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <label htmlFor="hud-hotkey-input" className="text-slate-300 font-bold uppercase tracking-wider">
                Cycle Hotkey (Customizable)
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleApplyHotkey(DEFAULT_HOTKEY)}
                  className="text-[9.5px] px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyHotkey('')}
                  className="text-[9.5px] px-1.5 py-0.5 rounded bg-white/5 hover:bg-rose-950/60 text-slate-400 hover:text-rose-200 cursor-pointer"
                >
                  Disable
                </button>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={hotkeyInputRef}
                id="hud-hotkey-input"
                type="text"
                readOnly
                value={activeHotkey || 'Disabled'}
                onKeyDown={handleHotkeyKeyDown}
                title="Focus and press any modifier + key combination (e.g. Ctrl+Shift+H), or Backspace to disable"
                className="flex-1 min-w-0 bg-[#07090e] border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-mono font-bold text-cyan-300 focus:outline-none focus-visible:outline-2 focus-visible:outline-[#ff5500] cursor-pointer"
              />
              <button
                type="button"
                onClick={handleCycleMode}
                className="px-2.5 py-1.5 rounded-lg text-[10px] font-mono font-bold bg-[#ff5500] hover:bg-[#ff6a1f] text-white cursor-pointer whitespace-nowrap"
              >
                → {nextLabel}
              </button>
            </div>
            {hotkeyError && (
              <div className="text-[9.5px] font-mono text-amber-300 leading-snug">{hotkeyError}</div>
            )}
          </div>
        </div>

        {/* Stats HUD & Live Net Traffic HUD Split Panels */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {/* Stats HUD 8-Zone Anchor Block */}
          <div data-testid="stats-hud-settings-block" className="chrono-well border border-white/10 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleToggleStatsHud}
                title="Anti-cheat safe translucent glass Telemetry Deck HUD"
                className="flex-1 flex items-center justify-between hover:bg-white/[0.04] p-1.5 rounded-lg transition cursor-pointer"
              >
                <span className="flex items-center space-x-2 text-slate-100 text-xs font-bold">
                  <Monitor className="w-4 h-4 text-[#22f3c4]" />
                  <span>In-Game Telemetry HUD</span>
                </span>
                <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded border ${
                  isOverlayEnabled
                    ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/45'
                    : 'bg-black/40 text-slate-400 border-white/10'
                }`}>
                  {isOverlayEnabled ? activeMode.toUpperCase() : 'OFF'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-12 gap-3 items-center pt-2 border-t border-white/[0.06]">
              <div className="col-span-6 grid grid-cols-3 gap-1 bg-black/55 p-1.5 rounded-lg border border-white/10" role="group" aria-label="Stats HUD 8-zone anchor">
                {HUD_GRID_CELLS.map((cellId) => {
                  if (cellId === '__game__') {
                    return (
                      <span key="stats-game" className="text-[8px] font-mono text-slate-500 flex items-center justify-center uppercase select-none">
                        GAME
                      </span>
                    );
                  }
                  const opt = CORNER_OPTIONS.find((c) => c.id === cellId);
                  const active = activeStatsCorner === cellId;
                  return (
                    <button
                      key={cellId}
                      type="button"
                      aria-label={`Stats HUD ${opt.label}`}
                      aria-pressed={active}
                      title={`Anchor Stats HUD: ${opt.label}`}
                      onClick={() => applySettingPatch({ statsHudCorner: cellId })}
                      className={`py-1 rounded text-[9.5px] font-mono font-bold cursor-pointer transition ${
                        active ? 'bg-[#ff5500] text-white' : 'text-slate-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {opt.short}
                    </button>
                  );
                })}
              </div>
              <div className="col-span-6 space-y-1.5 font-mono text-[10px]">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Nudge X</span>
                  <span className="text-[#ff7029] font-bold">{activeStatsOffsetX}px</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="320"
                  step="8"
                  aria-label="Stats HUD horizontal edge offset"
                  value={activeStatsOffsetX}
                  onChange={(e) => applySettingPatch({ statsHudOffsetX: Number(e.target.value) })}
                  className="w-full accent-[#ff5500] cursor-pointer h-1.5"
                />
                <div className="flex items-center justify-between text-slate-400">
                  <span>Nudge Y</span>
                  <span className="text-[#ff7029] font-bold">{activeStatsOffsetY}px</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="320"
                  step="8"
                  aria-label="Stats HUD vertical edge offset"
                  value={activeStatsOffsetY}
                  onChange={(e) => applySettingPatch({ statsHudOffsetY: Number(e.target.value) })}
                  className="w-full accent-[#ff5500] cursor-pointer h-1.5"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.06] flex flex-wrap gap-2 text-[10px] font-mono text-slate-400">
              <span>• Frosted glass pane for crisp visibility</span>
              <span>• Blank game title when idle</span>
              <span>• Online-only contextual ping</span>
            </div>
          </div>

          {/* Live Net Traffic HUD Block (UNTOUCHED) */}
          <div data-testid="net-hud-settings-block" className="chrono-well border border-white/10 rounded-xl p-3.5 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleToggleNetHud}
                  className="flex-1 flex items-center justify-between hover:bg-white/[0.04] p-1.5 rounded-lg transition cursor-pointer"
                >
                  <span className="flex items-center space-x-2 text-slate-100 text-xs font-bold">
                    <Gauge className="w-4 h-4 text-[#ff7029]" />
                    <span>Live Net Traffic HUD</span>
                  </span>
                  <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded border ${
                    isNetOverlayEnabled
                      ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/45'
                      : 'bg-black/40 text-slate-400 border-white/10'
                  }`}>
                    {isNetOverlayEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-12 gap-3 items-center pt-2 border-t border-white/[0.06]">
                <div className="col-span-6 grid grid-cols-3 gap-1 bg-black/55 p-1.5 rounded-lg border border-white/10" role="group" aria-label="Net HUD 8-zone anchor">
                  {HUD_GRID_CELLS.map((cellId) => {
                    if (cellId === '__game__') {
                      return (
                        <span key="net-game" className="text-[8px] font-mono text-slate-500 flex items-center justify-center uppercase select-none">
                          GAME
                        </span>
                      );
                    }
                    const opt = CORNER_OPTIONS.find((c) => c.id === cellId);
                    const active = activeNetCorner === cellId;
                    return (
                      <button
                        key={cellId}
                        type="button"
                        aria-label={`Net HUD ${opt.label}`}
                        aria-pressed={active}
                        title={`Anchor Net HUD: ${opt.label}`}
                        onClick={() => applySettingPatch({ netHudCorner: cellId })}
                        className={`py-1 rounded text-[9.5px] font-mono font-bold cursor-pointer transition ${
                          active ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {opt.short}
                      </button>
                    );
                  })}
                </div>
                <div className="col-span-6 space-y-1.5 font-mono text-[10px]">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Nudge X</span>
                    <span className="text-cyan-300 font-bold">{activeNetOffsetX}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="320"
                    step="8"
                    aria-label="Net HUD horizontal edge offset"
                    value={activeNetOffsetX}
                    onChange={(e) => applySettingPatch({ netHudOffsetX: Number(e.target.value) })}
                    className="w-full accent-cyan-400 cursor-pointer h-1.5"
                  />
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Nudge Y</span>
                    <span className="text-cyan-300 font-bold">{activeNetOffsetY}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="320"
                    step="8"
                    aria-label="Net HUD vertical edge offset"
                    value={activeNetOffsetY}
                    onChange={(e) => applySettingPatch({ netHudOffsetY: Number(e.target.value) })}
                    className="w-full accent-cyan-400 cursor-pointer h-1.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-2 border-t border-white/[0.06]">
                {NET_METRIC_CONTROLS.map((m) => (
                  <label
                    key={m.key}
                    className="flex items-center gap-1.5 min-h-[30px] px-1.5 rounded-lg hover:bg-white/[0.04] cursor-pointer text-[10.5px] font-mono text-slate-200 select-none"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(activeNetMetrics[m.key])}
                      onChange={(e) => handleToggleNetMetric(m.key, e.target.checked)}
                      className="w-3.5 h-3.5 accent-cyan-400 rounded cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2 shrink-0"
                    />
                    <span className="truncate">{m.label}</span>
                  </label>
                ))}
              </div>
              {isNetOverlayEnabled && !anyNetMetricTicked && (
                <div className="text-[10px] font-mono text-amber-300">
                  All Net HUD metrics unticked — window auto-hidden until a metric is checked.
                </div>
              )}
            </div>

            {hwStats?.fpsAdvisory === 'needs-admin' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await window.electronAPI?.enableStandaloneTelemetry?.();
                  if (res?.requiresRelogon) {
                    onLog?.({
                      title: 'ETW Telemetry Group Configured',
                      type: 'info',
                      message: 'Added your account to Performance Log Users (S-1-5-32-559). Please sign out and sign back in to Windows for standalone ETW FPS tracing.'
                    });
                  } else if (res?.addedToPerfLogUsers === false && res?.error) {
                    onLog?.({
                      title: 'ETW Telemetry Setup Failed',
                      type: 'error',
                      message: res.error
                    });
                  }
                }}
                className="w-full text-left bg-amber-950/45 hover:bg-amber-900/55 border border-amber-500/40 rounded-lg p-2.5 text-[10.5px] font-mono text-amber-200 transition cursor-pointer"
              >
                <div className="font-bold text-amber-300">
                  {isAdmin ? 'Enable Performance Log Users (ETW FPS)' : 'Elevate Once for Standalone ETW FPS'}
                </div>
                <div className="text-[9.5px] text-amber-200/80 mt-0.5">
                  Driverless Windows DXGI/Vulkan trace (zero injection, anti-cheat safe)
                </div>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
