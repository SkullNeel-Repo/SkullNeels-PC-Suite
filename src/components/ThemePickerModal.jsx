import React, { useState, useMemo, useEffect } from 'react';
import { Check, X, Sparkles } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { getThemeSignature } from '../themes/themeSignatures.mjs';
import ForgedIcon from './ForgedIcon';
import ThemeSignatureEmblem from './ThemeSignatureEmblem';

const GROUPS = ['All', 'Originals', 'Gold & Glass', 'Doomsday', 'Matrix & Cyber', 'Marvel Heroes'];

export default function ThemePickerModal({ isOpen, onClose }) {
  const { themeId, themes, selectTheme } = useTheme();
  const [groupFilter, setGroupFilter] = useState('All');

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const visibleThemes = useMemo(() => {
    if (groupFilter === 'All') return themes;
    return themes.filter(t => t.group === groupFilter);
  }, [themes, groupFilter]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose UI Theme"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
      className="fixed inset-0 z-[85] bg-black/78 backdrop-blur-md flex items-center justify-center p-4 font-sans"
    >
      <div className="chrono-popover rounded-2xl max-w-5xl w-full border-t-2 border-t-[#ff5500] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between bg-black/35 shrink-0">
          <div className="flex items-center space-x-3">
            <img src="./logo.png" alt="Logo" className="w-8 h-8 object-contain" />
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-sm font-extrabold text-white tracking-wider uppercase">
                  Cockpit Theme &amp; Collector Studio
                </h3>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                  {themes.length} ICONIC THEMES
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Each theme carries bespoke emblems, architectural backdrops, sculpted 3D icon materials, and calibrated contrast.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="Close theme picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Group Filter Strip */}
        <div className="px-5 py-2.5 border-b border-white/[0.06] bg-black/25 flex flex-wrap items-center gap-2 shrink-0">
          {GROUPS.map((g) => {
            const count = g === 'All' ? themes.length : themes.filter(t => t.group === g).length;
            const active = groupFilter === g;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`px-3 py-1 rounded-full text-[11px] font-mono font-bold transition cursor-pointer border ${
                  active
                    ? 'chrono-btn border-transparent'
                    : 'chrono-btn-subtle text-slate-300 hover:text-white'
                }`}
              >
                {g.toUpperCase()} ({count})
              </button>
            );
          })}
        </div>

        {/* Collector Theme Grid */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visibleThemes.map((t) => {
            const isSelected = themeId === t.id;
            const sig = getThemeSignature(t.id);
            const previewIsLight = Boolean(t.isLight);

            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTheme(t.id)}
                data-theme-card={t.id}
                className={`group text-left rounded-2xl p-3.5 transition-all cursor-pointer border relative flex flex-col justify-between space-y-2.5 ${
                  isSelected
                    ? 'chrono-well border-[#ff5500] ring-2 ring-[#ff5500]/40'
                    : 'chrono-well border-white/10 hover:border-white/30 hover:-translate-y-0.5'
                }`}
              >
                {/* Top Identity Row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/40 text-slate-300 border border-white/10 uppercase tracking-wider inline-block">
                      {sig.signatureLabel}
                    </span>
                    <div className="font-extrabold text-xs text-white tracking-wide pt-0.5 truncate">
                      {t.name}
                    </div>
                  </div>
                  {isSelected ? (
                    <span className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-400 flex items-center justify-center text-emerald-300 shrink-0">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  ) : (
                    <span className="w-6 h-6 rounded-full bg-black/30 border border-white/10 flex items-center justify-center shrink-0">
                      <ThemeSignatureEmblem themeId={t.id} size={16} />
                    </span>
                  )}
                </div>

                {/* Live Collector Emblem + Material + Icon Preview Stage */}
                <div
                  className="rounded-xl p-2.5 flex items-center justify-between gap-2 border relative overflow-hidden"
                  style={{
                    background: previewIsLight
                      ? `linear-gradient(135deg, ${sig.cardSampleBg} 0%, ${t.swatches[1]}55 60%, ${t.swatches[2]}28 100%)`
                      : `linear-gradient(135deg, ${sig.cardSampleBg} 0%, ${t.swatches[0]} 55%, ${t.swatches[2]}30 100%)`,
                    borderColor: previewIsLight ? 'rgba(15, 23, 42, 0.16)' : `${t.accentHex}55`
                  }}
                >
                  {/* Collector Emblem Showcase */}
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border shadow-sm"
                      style={{
                        background: previewIsLight ? 'rgba(255,255,255,0.88)' : 'rgba(0,0,0,0.45)',
                        borderColor: previewIsLight ? `${t.accentHex}45` : `${t.accentHex}60`
                      }}
                    >
                      <ThemeSignatureEmblem themeId={t.id} size={26} />
                    </span>
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center space-x-1">
                        <span className="w-3 h-3 rounded-full border border-white/40" style={{ background: t.swatches[0] }} />
                        <span className="w-3 h-3 rounded-full border border-white/40" style={{ background: t.swatches[1] }} />
                        <span className="w-3 h-3 rounded-full border border-white/40 shadow" style={{ background: t.swatches[2] }} />
                      </div>
                      <span
                        className="text-[8.5px] font-mono font-bold uppercase tracking-wider truncate"
                        style={{ color: previewIsLight ? sig.accentTextHex : sig.accentTextHex }}
                      >
                        {t.group}
                      </span>
                    </div>
                  </div>

                  {/* Sculpted Icon Quartet */}
                  <div className="flex items-center space-x-1 shrink-0">
                    <ForgedIcon name="overview" size={19} paletteOverride={t.iconPalette} />
                    <ForgedIcon name="debloaters" size={19} paletteOverride={t.iconPalette} />
                    <ForgedIcon name="speedtest" size={19} paletteOverride={t.iconPalette} />
                    <ForgedIcon name="network" size={19} paletteOverride={t.iconPalette} />
                  </div>
                </div>

                {/* Motif Description */}
                <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">
                  {t.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-black/40 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2 text-[11px] font-mono text-slate-400">
            <Sparkles className="w-3.5 h-3.5 text-[#ff661a]" />
            <span>Theme preference saves automatically and applies across all tabs, emblems &amp; in-game HUD.</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer"
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );
}
