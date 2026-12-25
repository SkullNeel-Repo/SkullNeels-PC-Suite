import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Check, X, Sparkles, Layers, Gauge, MousePointerClick } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { getThemeSignature } from '../themes/themeSignatures.mjs';
import { getThemeCollectorConfig } from '../themes/themeCollectorConfig.mjs';
import ForgedIcon from './ForgedIcon';
import ThemeSignatureEmblem from './ThemeSignatureEmblem';
import { ThemeBackdropPreview } from './ThemeSignatureBackdrop';

const GROUPS = ['All', 'Originals', 'Gold & Glass', 'Doomsday', 'Matrix & Cyber', 'Marvel Heroes'];

const EDITION_TABS = [
  {
    id: 'animated',
    title: 'Animated Themes',
    shortBadge: 'A1 KINETIC',
    subtitle: 'Full character & origin kinetic overhaul · Auto-freezes at 0% GPU in games',
    icon: Sparkles
  },
  {
    id: 'static',
    title: 'Static Themes',
    shortBadge: 'S1 EMBLEM GLOW',
    subtitle: 'Collector artwork & bespoke gauges · Calm breathing glow on iconic emblems only',
    icon: Layers
  }
];

export default function ThemePickerModal({ isOpen, onClose }) {
  const {
    theme,
    themeId,
    themes,
    selectTheme,
    themeMotionMode,
    visualSleep,
    selectThemeMotionMode
  } = useTheme();

  // Active edition tab inside the Themes Studio ('animated' | 'static')
  // Switching tabs organizes and displays that edition's themes without changing the live app until a theme is clicked.
  const [catalogEdition, setCatalogEdition] = useState(() => themeMotionMode || 'animated');
  const [groupFilter, setGroupFilter] = useState('All');
  const [hoveredThemeId, setHoveredThemeId] = useState(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    setCatalogEdition(themeMotionMode || 'animated');
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, themeMotionMode]);

  // Strictly click-only theme application (never triggered on hover or focus)
  const handleSelectTheme = (targetTheme) => {
    selectTheme(targetTheme.id);
    if (catalogEdition !== themeMotionMode) {
      selectThemeMotionMode?.(catalogEdition);
    }
  };

  const visibleThemes = useMemo(() => {
    if (groupFilter === 'All') return themes;
    return themes.filter((t) => t.group === groupFilter);
  }, [themes, groupFilter]);

  if (!isOpen) return null;

  const isViewingAnimated = catalogEdition === 'animated';

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose UI Theme"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      className="fixed inset-0 z-[100] bg-black/62 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 font-sans"
    >
      <div className="chrono-popover rounded-2xl max-w-5xl w-full border-t-2 border-t-[#ff5500] overflow-hidden flex flex-col max-h-[90vh] shadow-[0_28px_80px_rgba(0,0,0,0.92)]">
        {/* 1. Pinned Modal Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between bg-black/40 shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img src="./logo.png" alt="Logo" className="w-8 h-8 object-contain shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-extrabold text-white tracking-wider uppercase">
                  Themes Studio
                </h3>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                  {themes.length} WORLDS · 2 EDITIONS
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                Choose Animated or Static below, then click any theme card to apply it immediately.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            aria-label="Close theme picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2. Primary Organized Edition Selector: Animated vs Static */}
        <div className="px-5 pt-3.5 pb-3 border-b border-white/[0.08] bg-black/30 shrink-0 space-y-3">
          <div
            role="tablist"
            aria-label="Theme Edition"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          >
            {EDITION_TABS.map((ed) => {
              const Icon = ed.icon;
              const isTabActive = catalogEdition === ed.id;
              const isCurrentAppliedEdition = themeMotionMode === ed.id;

              return (
                <button
                  key={ed.id}
                  type="button"
                  role="tab"
                  aria-selected={isTabActive}
                  data-theme-edition-tab={ed.id}
                  onClick={() => setCatalogEdition(ed.id)}
                  className={`text-left rounded-xl px-4 py-3 border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                    isTabActive
                      ? 'chrono-well border-[#ff5500] ring-1 ring-[#ff5500]/45 bg-white/[0.06]'
                      : 'bg-black/35 border-white/10 hover:border-white/25 hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border mt-0.5 ${
                        isTabActive
                          ? 'chrono-btn border-transparent'
                          : 'bg-white/[0.05] border-white/10 text-slate-300'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-white">
                          {ed.title}
                        </span>
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-white/[0.08] text-slate-200 border border-white/15">
                          {themes.length}
                        </span>
                        {isCurrentAppliedEdition && (
                          <span className="text-[9.5px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 uppercase tracking-wider">
                            Active Edition
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        {ed.subtitle}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 3. Dedicated Category Filter Row for the Selected Edition */}
          <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter themes by collection">
              {GROUPS.map((g) => {
                const count = g === 'All' ? themes.length : themes.filter((t) => t.group === g).length;
                const active = groupFilter === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGroupFilter(g)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold transition cursor-pointer border whitespace-nowrap ${
                      active
                        ? 'chrono-btn border-transparent'
                        : 'chrono-btn-subtle text-slate-300 hover:text-white'
                    }`}
                  >
                    {g} ({count})
                  </button>
                );
              })}
            </div>

            <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1.5 shrink-0 whitespace-nowrap">
              <MousePointerClick className="w-3 h-3 text-[#ff7029]" />
              <span>
                <strong className="text-white">{visibleThemes.length}</strong>{' '}
                {isViewingAnimated ? 'Animated' : 'Static'} · Click to apply
              </span>
            </div>
          </div>
        </div>

        {/* 4. Organized Theme Catalog Grid under the Chosen Edition */}
        <div
          role="tabpanel"
          data-theme-catalog={catalogEdition}
          aria-label={isViewingAnimated ? 'Animated Themes Catalog' : 'Static Themes Catalog'}
          className="p-5 flex-1 min-h-0 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {visibleThemes.map((t) => {
            const isExactActive = themeId === t.id && themeMotionMode === catalogEdition;
            const isActiveInOtherEdition = themeId === t.id && themeMotionMode !== catalogEdition;
            const sig = getThemeSignature(t.id);
            const collector = getThemeCollectorConfig(t.id);
            const previewIsLight = Boolean(t.isLight);
            const animateThisCard = isViewingAnimated && (isExactActive || hoveredThemeId === t.id);

            return (
              <button
                key={`${catalogEdition}-${t.id}`}
                type="button"
                onClick={() => handleSelectTheme(t)}
                onPointerEnter={() => setHoveredThemeId(t.id)}
                onPointerLeave={() => setHoveredThemeId((prev) => (prev === t.id ? null : prev))}
                data-theme-card={t.id}
                data-theme-card-edition={catalogEdition}
                aria-pressed={isExactActive}
                className={`group text-left rounded-2xl p-3.5 transition-all cursor-pointer border relative flex flex-col justify-between gap-2.5 ${
                  isExactActive
                    ? 'chrono-well border-[#ff5500] ring-2 ring-[#ff5500]/45'
                    : 'chrono-well border-white/10 hover:border-white/30 hover:-translate-y-0.5'
                }`}
              >
                {/* Miniature Edition-Matched World Preview */}
                <div
                  className="rounded-xl h-28 relative overflow-hidden border"
                  style={{
                    background: previewIsLight
                      ? `linear-gradient(135deg, ${sig.cardSampleBg} 0%, ${t.swatches[1]}66 55%, ${t.swatches[2]}30 100%)`
                      : `linear-gradient(135deg, ${sig.cardSampleBg} 0%, ${t.swatches[0]} 60%, ${t.swatches[2]}35 100%)`,
                    borderColor: previewIsLight ? 'rgba(15, 23, 42, 0.16)' : `${t.accentHex}60`
                  }}
                >
                  <div className="absolute inset-0 pointer-events-none opacity-95">
                    <ThemeBackdropPreview themeId={t.id} animated={animateThisCard} />
                  </div>
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background: previewIsLight
                        ? 'linear-gradient(90deg, rgba(248,250,252,0.88) 0%, rgba(248,250,252,0.42) 48%, transparent 100%)'
                        : 'linear-gradient(90deg, rgba(4,6,12,0.84) 0%, rgba(4,6,12,0.34) 50%, transparent 100%)'
                    }}
                  />

                  <div className="relative z-10 h-full p-2.5 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border shadow"
                          style={{
                            background: previewIsLight ? 'rgba(255,255,255,0.92)' : 'rgba(0,0,0,0.62)',
                            borderColor: `${t.accentHex}66`
                          }}
                        >
                          <ThemeSignatureEmblem themeId={t.id} size={22} />
                        </span>
                        <span
                          className="text-[9px] font-mono font-extrabold px-1.5 py-0.5 rounded uppercase tracking-wider border truncate"
                          style={{
                            background: previewIsLight ? 'rgba(255,255,255,0.86)' : 'rgba(0,0,0,0.68)',
                            color: sig.accentTextHex,
                            borderColor: `${t.accentHex}55`
                          }}
                        >
                          {isViewingAnimated ? 'ANIMATED' : 'STATIC'} · {sig.signatureLabel}
                        </span>
                      </div>
                      {isExactActive && (
                        <span
                          className="w-6 h-6 rounded-full bg-emerald-500/95 border border-emerald-200 flex items-center justify-center text-slate-950 shrink-0 shadow-lg"
                          title="Currently active theme and edition"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    <div className="flex items-end justify-between gap-2">
                      <div className="flex items-center space-x-1">
                        <span className="w-3 h-3 rounded-full border border-white/60 shadow-sm" style={{ background: t.swatches[0] }} />
                        <span className="w-3 h-3 rounded-full border border-white/60 shadow-sm" style={{ background: t.swatches[1] }} />
                        <span className="w-3 h-3 rounded-full border border-white/60 shadow-sm" style={{ background: t.swatches[2] }} />
                      </div>
                      <div className="flex items-center space-x-1 bg-black/45 px-1.5 py-1 rounded-lg border border-white/10">
                        <ForgedIcon name="overview" size={15} paletteOverride={t.iconPalette} />
                        <ForgedIcon name="debloaters" size={15} paletteOverride={t.iconPalette} />
                        <ForgedIcon name="speedtest" size={15} paletteOverride={t.iconPalette} />
                        <ForgedIcon name="network" size={15} paletteOverride={t.iconPalette} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Clean Card Metadata */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-extrabold text-xs text-white tracking-wide truncate">
                      {t.name}
                    </div>
                    {isActiveInOtherEdition ? (
                      <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-amber-300 bg-amber-500/15 border border-amber-400/35 px-1.5 py-0.5 rounded shrink-0">
                        Switch to {isViewingAnimated ? 'Animated' : 'Static'}
                      </span>
                    ) : (
                      <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400 shrink-0">
                        {t.group}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1 text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded border max-w-full truncate"
                      style={{
                        color: sig.accentTextHex,
                        borderColor: `${t.accentHex}44`,
                        background: previewIsLight ? 'rgba(15,23,42,0.06)' : `${t.accentHex}14`
                      }}
                    >
                      <Gauge className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{collector.gaugeLabel}</span>
                    </span>
                  </div>

                  <div className="text-[10.5px] font-mono font-semibold text-cyan-300/90 truncate">
                    {isViewingAnimated
                      ? `Kinetic FX: ${collector.kineticLabel}`
                      : `Emblem Glow: ${collector.staticGlowLabel}`}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* 5. Pinned Footer with Clear Current-Applied Status */}
        <div className="px-5 py-3 border-t border-white/[0.08] bg-black/45 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-300 min-w-0">
            <ThemeSignatureEmblem themeId={themeId} size={18} className="shrink-0" />
            <span className="truncate">
              Applied: <strong className="text-white">{theme?.name || 'Forged Carbon'}</strong>{' '}
              <span className="text-slate-400">·</span>{' '}
              <strong className={themeMotionMode === 'animated' ? 'text-cyan-300' : 'text-emerald-300'}>
                {themeMotionMode === 'animated' ? 'Animated (A1)' : 'Static (S1)'}
              </strong>
              {visualSleep ? ' · Visual Sleep (0% GPU)' : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1.5 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer shrink-0"
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
