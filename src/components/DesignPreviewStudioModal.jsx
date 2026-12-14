import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Check,
  Monitor,
  Sparkles,
  Layers,
  Gauge,
  Cpu
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import hudModesImg from '../assets/images/preview_hud_modes_1797245631844.jpg';
import ironManStaticImg from '../assets/images/preview_theme_ironman_static_1797245632098.jpg';
import spiderVerseAnimImg from '../assets/images/preview_theme_spiderverse_animated_1797245633410.jpg';
import matrixAnimImg from '../assets/images/preview_theme_matrix_animated_1797245636414.jpg';
import doomStaticImg from '../assets/images/preview_theme_doom_static_1797245635993.jpg';
import goldBronzeStaticImg from '../assets/images/preview_theme_goldbronze_static_1797245635412.jpg';

const HUD_OPTIONS = [
  {
    id: 'hud-zero-text',
    label: 'Option A: Zero-Overhead Pure Text HUD',
    dwmCost: '~0.1% GPU · 0 blur · 0 SVG',
    desc: 'Crisp single-pass outlined tabular numbers floating directly over gameplay. Preserves Windows Independent Flip (iFlip) for zero frame drops.'
  },
  {
    id: 'hud-tactical-strip',
    label: 'Option B: Compact Tactical Strip + GPU Micro-Bars',
    dwmCost: '~0.3% GPU · scaleX bars · PresentMon 1% Low',
    desc: 'Ultra-compact translucent strip with GPU-composited scaleX load bars, live PresentMon SwapChain FPS, 1% Low, and frametime ms.'
  },
  {
    id: 'hud-side-vertical',
    label: 'Option C: Vertical Side-Edge Minimal Stack',
    dwmCost: '~0.2% GPU · Leaves all 4 corners free',
    desc: 'Slender vertical readout docked to middle-left or middle-right edge so in-game minimaps, ammo, and killfeeds are never blocked.'
  }
];

const STATIC_THEME_STYLES = [
  {
    id: 'static-collector-drama',
    title: 'Static Option S1: Full Collector Artwork & Bespoke Gauges',
    badge: '0% CPU · High Visual Impact',
    summary: 'Unmistakable pre-rendered universe artwork per theme (Stark crimson titanium + Arc Reactor, Latverian forged iron runes, Spider-Verse comic burst, etc.), custom theme-shaped circular dials, and distinct card silhouettes.',
    cards: [
      { name: 'Iron Man — Stark Lab (Static)', img: ironManStaticImg, dialAccent: '#38bdf8', dialLabel: 'Arc Core Dial' },
      { name: 'Dr. Doom — Latverian Forge (Static)', img: doomStaticImg, dialAccent: '#34d399', dialLabel: 'Runic Iron Dial' }
    ]
  },
  {
    id: 'static-sleek-glass',
    title: 'Static Option S2: Sleek Executive Collector Glass',
    badge: '0% CPU · Ultra-Readable Luxury',
    summary: 'Subtle high-craft bespoke architectural textures (brushed carbon titanium, Swiss guilloche dial etching, hairline metallic bevels) with calm dark center fields engineered for effortless 12-hour readability.',
    cards: [
      { name: 'Gold Bronze — Swiss Tourbillon (Static)', img: goldBronzeStaticImg, dialAccent: '#fbbf24', dialLabel: 'Chronograph Dial' },
      { name: 'Iron Man — Sleek Scrim Overlay (Static)', img: ironManStaticImg, dialAccent: '#f97316', dialLabel: 'Minimal HUD Dial' }
    ]
  }
];

const ANIMATED_THEME_STYLES = [
  {
    id: 'animated-kinetic-collector',
    title: 'Animated Option A1: Kinetic Collector FX (Auto-Freezes in Games)',
    badge: 'GPU Transform/Opacity Only · Auto-Pauses on Gaming',
    summary: 'Full collector backdrop paired with live GPU-composited signature motion per theme (Matrix phosphor light sweep, Spider-Verse halftone pulse, Iron Man arc reactor breath, Doom emerald forge aura). Zero CPU repaints, auto-sleeps during gaming.',
    cards: [
      { name: 'Matrix — Live Phosphor CRT Grid (Animated)', img: matrixAnimImg, accent: '#22c55e', fxClass: 'animate-pulse' },
      { name: 'Spider-Verse — Kinetic Comic Burst (Animated)', img: spiderVerseAnimImg, accent: '#f43f5e', fxClass: 'animate-pulse' }
    ]
  },
  {
    id: 'animated-subtle-ambient',
    title: 'Animated Option A2: Subtle Living Ambient Shimmer',
    badge: 'Ultra-Light GPU · Distraction-Free Motion',
    summary: 'Keeps the rich 90%+ collector artwork calm and rock-solid while animating only delicate ambient light rims, dial needle sweep, and soft edge shimmer. Instantly switches to Static mode with 1 toggle.',
    cards: [
      { name: 'Iron Man — Ambient Arc Pulse (Animated)', img: ironManStaticImg, accent: '#38bdf8', fxClass: 'animate-pulse' },
      { name: 'Dr. Doom — Soft Emerald Forge Glow (Animated)', img: doomStaticImg, accent: '#10b981', fxClass: 'animate-pulse' }
    ]
  }
];

export default function DesignPreviewStudioModal({ isOpen, initialTab = 'hud', onClose }) {
  const { selectThemeMotionMode } = useTheme();
  const dialogRef = useRef(null);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [selectedHud, setSelectedHud] = useState('hud-side-vertical');
  const [selectedStatic, setSelectedStatic] = useState('static-collector-drama');
  const [selectedAnimated, setSelectedAnimated] = useState('animated-kinetic-collector');

  const handleApplySelections = async () => {
    const hudPatch =
      selectedHud === 'hud-side-vertical'
        ? { statsHudLayout: 'side-stack', statsHudCorner: 'middle-left', statsHudOffsetX: 10, statsHudOffsetY: 0 }
        : selectedHud === 'hud-tactical-strip'
        ? { statsHudLayout: 'horizontal', statsHudMetrics: { microBars: true } }
        : { statsHudLayout: 'horizontal', statsHudMetrics: { microBars: false, sparkline: false } };
    const targetMotion = activeTab === 'static' ? 'static' : 'animated';
    selectThemeMotionMode?.(targetMotion);
    try {
      await window.electronAPI?.updateTraySettings?.({ ...hudPatch, themeMotionMode: targetMotion });
    } catch {}
    onClose?.();
  };

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, isOpen]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen && !dlg.open) {
      try { dlg.showModal(); } catch {}
    } else if (!isOpen && dlg.open) {
      try { dlg.close(); } catch {}
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => { e.preventDefault(); onClose?.(); }}
      aria-label="Design Preview Studio — FPS HUD, Static & Animated Theme Concepts"
      className="fixed inset-0 m-auto w-[min(96vw,1120px)] max-h-[90vh] rounded-2xl bg-[#070b14] text-slate-100 border border-white/15 shadow-2xl p-0 overflow-hidden backdrop:bg-black/80"
    >
      <div className="flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 bg-[#0b1120]">
          <div>
            <h2 className="text-base font-extrabold tracking-wide text-white uppercase">
              Design Preview Studio — Choose Your HUD &amp; 90%+ Theme Direction
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Compare PresentMon-style Zero-Drop FPS HUDs, Static 0%-CPU Theme Art, and Animated Dynamic Theme FX side-by-side before we apply them across all 18 themes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Design Preview Studio"
            className="p-2 rounded-xl chrono-btn-subtle text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-white/10 bg-[#090e1a]" role="tablist">
          {[
            { id: 'hud', label: '1. FPS HUD Previews', icon: Monitor },
            { id: 'static', label: '2. Static Theme Overhaul (0% CPU)', icon: Layers },
            { id: 'animated', label: '3. Animated Theme Overhaul (Dynamic FX)', icon: Sparkles }
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-mono font-bold transition cursor-pointer border whitespace-nowrap ${
                activeTab === id
                  ? 'bg-[#ff5500]/20 border-[#ff5500]/70 text-white'
                  : 'chrono-btn-subtle border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'hud' && (
            <div className="space-y-4">
              <div className="rounded-2xl overflow-hidden border border-white/15 bg-black relative">
                <img
                  src={hudModesImg}
                  alt="Side-by-side comparison of Zero-Overhead Pure Text HUD and Compact Tactical Strip HUD over live gameplay"
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[380px] object-contain bg-black"
                />
                <div className="p-3 bg-gradient-to-t from-black/95 via-black/80 to-transparent text-xs text-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span>PresentMon-Style ETW Upgrade: Per-SwapChain locking + filtering DXGI_PRESENT_TEST + removing double-EMA lag.</span>
                  <span className="font-mono text-emerald-300 font-bold">100% User-Mode · Anti-Cheat Safe</span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {HUD_OPTIONS.map((opt) => {
                  const active = selectedHud === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedHud(opt.id)}
                      className={`text-left rounded-xl p-4 border transition cursor-pointer space-y-2.5 ${
                        active
                          ? 'bg-[#ff5500]/12 border-[#ff5500]/70'
                          : 'bg-white/[0.03] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-extrabold text-white">{opt.label}</span>
                        {active && <Check className="w-4 h-4 text-[#ff661a] shrink-0" />}
                      </div>
                      <div className="text-[10.5px] font-mono text-emerald-300">{opt.dwmCost}</div>
                      <p className="text-xs text-slate-300 leading-relaxed">{opt.desc}</p>

                      {/* Mini Live HTML Preview Box */}
                      <div className="rounded-lg bg-slate-950/90 border border-white/10 p-2.5 font-mono tabular-nums text-[11px]">
                        {opt.id === 'hud-zero-text' && (
                          <div className="text-emerald-300 font-black tracking-tight" style={{ textShadow: '0 1px 2px #000' }}>
                            240 FPS · 4.1ms · 1% 198 · CPU 38% 58°C · GPU 94% 64°C
                          </div>
                        )}
                        {opt.id === 'hud-tactical-strip' && (
                          <div className="flex items-center gap-2 text-white">
                            <span className="text-cyan-300 font-black">240 FPS</span>
                            <span className="text-slate-400">1% 198</span>
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-slate-300">GPU</span>
                              <div className="w-10 h-1.5 bg-slate-800 rounded overflow-hidden">
                                <div className="h-full bg-amber-400" style={{ width: '94%' }} />
                              </div>
                              <span className="text-amber-300">64°C</span>
                            </div>
                          </div>
                        )}
                        {opt.id === 'hud-side-vertical' && (
                          <div className="space-y-0.5 text-[10.5px]">
                            <div className="flex justify-between"><span className="text-slate-400">FPS</span><span className="text-emerald-300 font-black">240 (1% 198)</span></div>
                            <div className="flex justify-between"><span className="text-slate-400">CPU</span><span className="text-cyan-300 font-bold">38% · 58°C</span></div>
                            <div className="flex justify-between"><span className="text-slate-400">GPU</span><span className="text-amber-300 font-bold">94% · 64°C</span></div>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'static' && (
            <div className="space-y-4">
              <div className="chrono-well rounded-xl p-3.5 text-xs text-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-white">Static Theme Mode (Separate Preview):</strong> Pre-rendered compressed collector art decoded once in GPU texture memory = <strong className="text-emerald-300">0.0% continuous CPU usage</strong> &amp; zero frame pacing jitter.
                </span>
                <span className="font-mono text-[11px] text-cyan-300">User Toggle: Static ↔ Animated</span>
              </div>

              {STATIC_THEME_STYLES.map((style) => {
                const active = selectedStatic === style.id;
                return (
                  <div
                    key={style.id}
                    className={`rounded-2xl p-4 border space-y-3 transition ${
                      active ? 'bg-[#ff5500]/10 border-[#ff5500]/70' : 'bg-white/[0.02] border-white/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-extrabold text-white">{style.title}</h3>
                          <span className="text-[10.5px] font-mono text-emerald-300">{style.badge}</span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1">{style.summary}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedStatic(style.id)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold cursor-pointer border whitespace-nowrap ${
                          active
                            ? 'bg-[#ff5500] border-[#ff661a] text-white'
                            : 'chrono-btn-subtle border-white/15 text-slate-200 hover:text-white'
                        }`}
                      >
                        {active ? 'Selected for Static' : 'Choose Static Style'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {style.cards.map((card) => (
                        <div key={card.name} className="rounded-xl overflow-hidden border border-white/15 relative bg-black">
                          <img
                            src={card.img}
                            alt={card.name}
                            referrerPolicy="no-referrer"
                            className="w-full aspect-video object-cover"
                          />
                          {/* Simulated App Overlay showing crisp legibility over the collector art */}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent p-3 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-mono font-bold text-white bg-black/65 px-2.5 py-1 rounded-lg border border-white/15">
                                {card.name}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono bg-black/70 px-2 py-1 rounded-lg border border-white/15" style={{ color: card.dialAccent }}>
                                <Gauge className="w-3 h-3" /> {card.dialLabel}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 font-mono text-[10.5px] tabular-nums">
                              <div className="bg-black/70 border border-white/15 rounded-lg p-2">
                                <div className="text-slate-400">CPU</div>
                                <div className="text-white font-black">34% · 54°C</div>
                              </div>
                              <div className="bg-black/70 border border-white/15 rounded-lg p-2">
                                <div className="text-slate-400">GPU</div>
                                <div className="text-white font-black">62% · 61°C</div>
                              </div>
                              <div className="bg-black/70 border border-white/15 rounded-lg p-2">
                                <div className="text-slate-400">RAM</div>
                                <div className="text-white font-black">11.4 / 32 GB</div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'animated' && (
            <div className="space-y-4">
              <div className="chrono-well rounded-xl p-3.5 text-xs text-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-white">Animated Theme Mode (Separate Preview):</strong> Pure GPU compositor effects (transform &amp; opacity only) that automatically enter <strong className="text-emerald-300">Visual Sleep (0% GPU)</strong> whenever a game is running or minimized.
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-amber-300">
                  <Cpu className="w-3.5 h-3.5" /> Auto-Pauses In Games
                </span>
              </div>

              {ANIMATED_THEME_STYLES.map((style) => {
                const active = selectedAnimated === style.id;
                return (
                  <div
                    key={style.id}
                    className={`rounded-2xl p-4 border space-y-3 transition ${
                      active ? 'bg-[#ff5500]/10 border-[#ff5500]/70' : 'bg-white/[0.02] border-white/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-extrabold text-white">{style.title}</h3>
                          <span className="text-[10.5px] font-mono text-cyan-300">{style.badge}</span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1">{style.summary}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedAnimated(style.id)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold cursor-pointer border whitespace-nowrap ${
                          active
                            ? 'bg-[#ff5500] border-[#ff661a] text-white'
                            : 'chrono-btn-subtle border-white/15 text-slate-200 hover:text-white'
                        }`}
                      >
                        {active ? 'Selected for Animated' : 'Choose Animated Style'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {style.cards.map((card) => (
                        <div key={card.name} className="rounded-xl overflow-hidden border border-white/15 relative bg-black">
                          <img
                            src={card.img}
                            alt={card.name}
                            referrerPolicy="no-referrer"
                            className="w-full aspect-video object-cover"
                          />
                          {/* Live GPU animated shimmer overlay preview */}
                          <div
                            className={`absolute inset-0 pointer-events-none ${card.fxClass}`}
                            style={{
                              background: `radial-gradient(circle at 82% 22%, ${card.accent}35 0%, transparent 55%)`
                            }}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent p-3 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-mono font-bold text-white bg-black/70 px-2.5 py-1 rounded-lg border border-white/15">
                                {card.name}
                              </span>
                              <span className="text-[10px] font-mono font-bold bg-black/75 px-2 py-1 rounded-lg border border-white/15" style={{ color: card.accent }}>
                                LIVE FX PREVIEW
                              </span>
                            </div>
                            <div className="bg-black/75 border border-white/15 rounded-lg p-2.5 flex items-center justify-between font-mono text-[10.5px]">
                              <span className="text-slate-200">PC Health Score · 98 / 100</span>
                              <span className="font-bold" style={{ color: card.accent }}>GPU FX ACTIVE</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Selection Summary */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#0b1120] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-mono text-slate-300">
            Selected Previews: <strong className="text-white">{selectedHud.replace('hud-', '').toUpperCase()}</strong> · Static: <strong className="text-emerald-300">{selectedStatic === 'static-collector-drama' ? 'S1 Collector Art' : 'S2 Sleek Glass'}</strong> · Animated: <strong className="text-cyan-300">{selectedAnimated === 'animated-kinetic-collector' ? 'A1 Kinetic FX' : 'A2 Subtle Ambient'}</strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleApplySelections}
              className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer"
            >
              Apply Selected Live
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl chrono-btn-subtle border border-white/15 text-xs font-mono font-bold uppercase tracking-wider text-slate-200 hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
