import React, { useState, useEffect } from 'react';
import { Eye } from 'lucide-react';
import Icon3D from '../components/Icon3D';
import SubTabBar from '../components/SubTabBar';
import GamingUltraModePanel from '../components/optimizer/GamingUltraModePanel';
import GameProfilesPanel from '../components/optimizer/GameProfilesPanel';
import FrameTimeAnalyticsCard from '../components/optimizer/FrameTimeAnalyticsCard';
import RigBenchmarkPanel from '../components/gaming/RigBenchmarkPanel';
import DesignPreviewStudioModal from '../components/DesignPreviewStudioModal';

const GAMING_SUBTABS = [
  { id: 'ultra', label: 'Gaming Ultra Mode', icon: 'gaming', badge: 'BOOST' },
  { id: 'profiles', label: 'Game Profiles & Auto-Switch', icon: 'apps', badge: 'EXE' },
  { id: 'framepacing', label: 'Frame Pacing & HUD', icon: 'speedtest', badge: '1% LOW' },
  { id: 'benchmark', label: 'Rig Benchmark', icon: 'overview', badge: 'BEFORE/AFTER' }
];

export default function GamingHubTab({ onLog, isAdmin, initialSubTab = 'ultra', subTabKey = 0 }) {
  const validSubTabs = ['ultra', 'profiles', 'framepacing', 'benchmark'];
  const [subTab, setSubTab] = useState(validSubTabs.includes(initialSubTab) ? initialSubTab : 'ultra');
  const [showHudPreview, setShowHudPreview] = useState(false);

  useEffect(() => {
    if (validSubTabs.includes(initialSubTab)) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, subTabKey]);

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 font-sans">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center space-x-3">
          <Icon3D name="gaming" size={34} active />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                Gaming Hub, Frame Pacing &amp; Rig Benchmark
              </h2>
              <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40 font-mono">
                ALL GAMING CONFIGS
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Unified Gaming Ultra Mode boost, per-game executable auto-switch profiles, ETW frame-pacing telemetry, and before-vs-after rig benchmarks.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowHudPreview(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl chrono-btn-subtle border border-cyan-400/40 text-xs font-mono font-bold text-cyan-200 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
        >
          <Eye className="w-3.5 h-3.5 text-cyan-300" />
          <span>Preview Zero-Drop FPS HUDs</span>
        </button>
      </div>

      <SubTabBar
        tabs={GAMING_SUBTABS}
        activeId={subTab}
        onChange={setSubTab}
        ariaLabel="Gaming Hub sections"
      />

      {subTab === 'ultra' && <GamingUltraModePanel onLog={onLog} isAdmin={isAdmin} />}
      {subTab === 'profiles' && <GameProfilesPanel onLog={onLog} />}
      {subTab === 'framepacing' && <FrameTimeAnalyticsCard onLog={onLog} />}
      {subTab === 'benchmark' && <RigBenchmarkPanel onLog={onLog} />}

      <DesignPreviewStudioModal
        isOpen={showHudPreview}
        initialTab="hud"
        onClose={() => setShowHudPreview(false)}
      />
    </div>
  );
}

