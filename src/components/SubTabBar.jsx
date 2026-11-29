import React from 'react';
import ForgedIcon from './ForgedIcon';

/**
 * Commercial segmented sub-tab navigation strip used across multi-tool modules.
 */
export default function SubTabBar({ tabs = [], activeId, onChange, ariaLabel = 'Section views' }) {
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
            className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-sans font-bold tracking-wide transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
              isActive
                ? 'chrono-btn border-transparent shadow-[0_6px_18px_rgba(var(--th-accent-rgb),0.32)]'
                : 'border-transparent text-slate-300 hover:text-white hover:bg-white/[0.06] hover:border-white/[0.08]'
            }`}
          >
            {tab.icon && <ForgedIcon name={tab.icon} size={18} active={isActive} />}
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
              <span
                className={`text-[9.5px] font-mono font-extrabold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-current/35 opacity-95'
                    : 'bg-black/35 text-slate-300 border-white/10'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
