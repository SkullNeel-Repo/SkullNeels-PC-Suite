import React, { useState, useMemo } from 'react';
import { Palette, Check, X, Sparkles } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import ForgedIcon from './ForgedIcon';

const GROUPS = ['All', 'Originals', 'Gold & Glass', 'Doomsday', 'Matrix & Cyber', 'Marvel Heroes'];

export default function ThemePickerModal({ isOpen, onClose }) {
  const { themeId, themes, selectTheme } = useTheme();
  const [groupFilter, setGroupFilter] = useState('All');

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
      className="fixed inset-0 z-[85] bg-black/78 backdrop-blur-md flex items-center justify-center p-4 font-sans"
    >
      <div className="chrono-popover rounded-2xl max-w-5xl w-full border-t-2 border-t-[#ff5500] overflow-hidden flex flex-col max-h-[89vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between bg-black/35 shrink-0">
          <div className="flex items-center space-x-3">
            <img src="./logo.png" alt="Logo" className="w-8 h-8 object-contain" />
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-sm font-extrabold text-white tracking-wider uppercase">
                  Cockpit Theme & Icon Studio
                </h3>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                  {themes.length} THEMES
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Instant live switch across all categories, tabs, sculpted icons, and in-game HUD while preserving the SkullNeel emblem.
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

        {/* Theme Grid */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visibleThemes.map((t) => {
            const isSelected = themeId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTheme(t.id)}
                className={`text-left rounded-2xl p-3.5 transition-all cursor-pointer border relative flex flex-col justify-between space-y-2.5 ${
                  isSelected
                    ? 'chrono-well border-[#ff5500] ring-2 ring-[#ff5500]/40'
                    : 'chrono-well border-white/10 hover:border-white/30'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/40 text-slate-300 border border-white/10 uppercase tracking-wider inline-block">
                      {t.tag}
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
                    <Palette className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </div>

                {/* Live Theme & Icon Preview Strip */}
                <div
                  className="rounded-xl p-2.5 flex items-center justify-between border border-white/15"
                  style={{
                    background: `linear-gradient(135deg, ${t.swatches[0]}, ${t.swatches[1]}44)`
                  }}
                >
                  <div className="flex items-center space-x-1.5">
                    <span className="w-3.5 h-3.5 rounded-full border border-white/40" style={{ background: t.swatches[0] }} />
                    <span className="w-3.5 h-3.5 rounded-full border border-white/40" style={{ background: t.swatches[1] }} />
                    <span className="w-3.5 h-3.5 rounded-full border border-white/40 shadow" style={{ background: t.swatches[2] }} />
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <ForgedIcon name="overview" size={20} paletteOverride={t.iconPalette} />
                    <ForgedIcon name="debloaters" size={20} paletteOverride={t.iconPalette} />
                    <ForgedIcon name="speedtest" size={20} paletteOverride={t.iconPalette} />
                    <ForgedIcon name="network" size={20} paletteOverride={t.iconPalette} />
                  </div>
                </div>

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
            <span>Theme preference saves automatically and applies across all tabs & top-right game HUD.</span>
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
