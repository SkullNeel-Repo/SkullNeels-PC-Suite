import React, { useState, useEffect } from 'react';
import SubTabBar from '../components/SubTabBar';
import Icon3D from '../components/Icon3D';
import DNSChangerTab from './DNSChangerTab';
import CheckpointsTab from './CheckpointsTab';

const SECURITY_TABS = [
  { id: 'dns', label: 'DNS & DoH Shield', icon: 'dns' },
  { id: 'checkpoints', label: 'Restore & Rollback', icon: 'checkpoints' }
];

export default function SecurityHub({ onLog, isAdmin, onRestartAdmin, initialSubTab = 'dns', subTabKey = 0, autoPromptRevertAllSeq = 0, focusTargetId = null, focusSeq = 0 }) {
  const [subTab, setSubTab] = useState(
    ['dns', 'checkpoints'].includes(initialSubTab) ? initialSubTab : 'dns'
  );

  useEffect(() => {
    if (['dns', 'checkpoints'].includes(initialSubTab)) {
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
                DNS Privacy & System Recovery
              </h2>
              <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                SHIELD & ROLLBACK
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Encrypted DNS-over-HTTPS (DoH) tunnel control, zero-leak verification, and Windows restore point checkpoints.
            </p>
          </div>
        </div>
      </div>

      <SubTabBar
        tabs={SECURITY_TABS}
        activeId={subTab}
        onChange={setSubTab}
        ariaLabel="DNS and recovery views"
      />

      {subTab === 'dns' && <DNSChangerTab embedded onLog={onLog} isAdmin={isAdmin} onRestartAdmin={onRestartAdmin} />}
      {subTab === 'checkpoints' && (
        <CheckpointsTab
          embedded
          onLog={onLog}
          isAdmin={isAdmin}
          onRestartAdmin={onRestartAdmin}
          autoPromptRevertAllSeq={autoPromptRevertAllSeq}
          focusTargetId={focusTargetId}
          focusSeq={focusSeq}
        />
      )}
    </div>
  );
}
