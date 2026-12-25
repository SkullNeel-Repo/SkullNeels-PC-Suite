import React, { useState, useEffect } from 'react';
import SubTabBar from '../components/SubTabBar';
import Icon3D from '../components/Icon3D';
import GeneralCleanTab from './GeneralCleanTab';
import SystemCleanTab from './SystemCleanTab';
import BrowserCleanTab from './BrowserCleanTab';

const CLEANER_TABS = [
  { id: 'general', label: 'Quick & Temp Clean', icon: 'general' },
  { id: 'system', label: 'Windows System Clean', icon: 'system' },
  { id: 'browser', label: 'Browser Cache Purge', icon: 'browser' }
];

const VALID_CLEANER_TABS = new Set(CLEANER_TABS.map((t) => t.id));

export default function CleanerHub({ onLog, isAdmin, onRestartAdmin, initialSubTab = 'general', subTabKey = 0 }) {
  const [subTab, setSubTab] = useState(
    VALID_CLEANER_TABS.has(initialSubTab) ? initialSubTab : 'general'
  );

  useEffect(() => {
    if (VALID_CLEANER_TABS.has(initialSubTab)) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, subTabKey]);

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 font-sans">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center space-x-3">
          <Icon3D name={subTab} size={34} active />
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                System & Browser Cleanup
              </h2>
              <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                PRECISION PURGE
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Unified lock-safe junk sweeper, deep Windows OS update/WinSxS cleaner, and browser cache purge.
            </p>
          </div>
        </div>
      </div>

      <SubTabBar
        tabs={CLEANER_TABS}
        activeId={subTab}
        onChange={setSubTab}
        ariaLabel="System and browser cleanup views"
      />

      {subTab === 'general' && <GeneralCleanTab embedded onLog={onLog} isAdmin={isAdmin} onRestartAdmin={onRestartAdmin} />}
      {subTab === 'system' && <SystemCleanTab embedded onLog={onLog} isAdmin={isAdmin} onRestartAdmin={onRestartAdmin} />}
      {subTab === 'browser' && <BrowserCleanTab embedded onLog={onLog} isAdmin={isAdmin} onRestartAdmin={onRestartAdmin} />}
    </div>
  );
}
