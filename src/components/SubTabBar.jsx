import React from 'react';
import Icon3D from './Icon3D';
import { useTheme } from '../context/ThemeContext';

/**
 * Commercial segmented sub-tab navigation strip used across multi-tool modules.
 */
export default function SubTabBar({ tabs = [], activeId, onChange, ariaLabel = 'Section views' }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="chrono-well p-1.5 rounded-2xl border border-white/[0.08] flex flex-wrap items-center gap-1.5"
    >
      {tabs.map((tab) => {
        const isActive = activeId === tab.id;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange?.(tab.id)}
            className={`group flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11.5px] font-sans font-semibold tracking-[0.01em] cursor-pointer whitespace-nowrap shrink-0 border ${
              isActive
                ? 'chrono-btn font-bold border-transparent shadow-[0_6px_16px_rgba(var(--th-accent-rgb),0.28)]'
                : isLight
                  ? 'border-transparent text-slate-700 hover:text-slate-950 hover:bg-slate-900/[0.06] hover:border-slate-900/15'
                  : 'border-transparent text-slate-200 hover:text-white hover:bg-white/[0.07] hover:border-white/[0.14]'
            }`}
          >
            {tab.icon && (
              <span
                className={`inline-flex items-center justify-center w-6 h-6 rounded-lg shrink-0 ${
                  isActive
                    ? 'bg-black/20 border border-white/20'
                    : isLight
                      ? 'bg-slate-900/[0.06] border border-slate-900/10 group-hover:bg-slate-900/10'
                      : 'bg-white/[0.05] border border-white/[0.08] group-hover:bg-white/[0.10]'
                }`}
              >
                <Icon3D name={tab.icon} size={15} active={isActive} />
              </span>
            )}
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
              <span
                className={`text-[9.5px] font-mono font-bold whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'opacity-85'
                    : isLight
                      ? 'text-slate-500'
                      : 'text-slate-400'
                }`}
              >
                · {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
