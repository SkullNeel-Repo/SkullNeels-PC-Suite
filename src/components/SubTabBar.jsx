import React from 'react';
import Icon3D from './Icon3D';

/**
 * Commercial segmented sub-tab navigation strip used across multi-tool modules.
 */
export default function SubTabBar({ tabs = [], activeId, onChange, ariaLabel = 'Section views' }) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="chrono-well p-1.5 rounded-2xl border border-white/[0.08] flex flex-wrap lg:flex-nowrap items-center gap-1 overflow-x-auto"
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
            className={`group flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-sans font-semibold tracking-[0.01em] cursor-pointer whitespace-nowrap shrink-0 border transition-colors duration-150 ${
              isActive
                ? 'chrono-btn font-bold border-transparent shadow-[0_6px_16px_rgba(var(--th-accent-rgb),0.28)]'
                : 'border-transparent text-slate-300 hover:text-white hover:bg-white/[0.06] hover:border-white/[0.10]'
            }`}
          >
            {tab.icon && (
              <span
                className={`inline-flex items-center justify-center w-6 h-6 rounded-lg shrink-0 transition-colors duration-150 ${
                  isActive
                    ? 'bg-black/20 border border-white/20'
                    : 'bg-white/[0.04] border border-white/[0.06] group-hover:bg-white/[0.08]'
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
                    ? 'opacity-80'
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
