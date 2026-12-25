import React, { useState, useEffect, lazy, Suspense } from 'react';
import Icon3D from '../components/Icon3D';
import SubTabBar from '../components/SubTabBar';
import GamingUltraModePanel from '../components/optimizer/GamingUltraModePanel';
import GameProfilesPanel from '../components/optimizer/GameProfilesPanel';
import FrameTimeAnalyticsCard from '../components/optimizer/FrameTimeAnalyticsCard';
import HudStyleGallery from '../components/gaming/HudStyleGallery';
import RigBenchmarkPanel from '../components/gaming/RigBenchmarkPanel';

const LatencyStackChecklist = lazy(() => import('../components/gaming/LatencyStackChecklist'));
const SessionHistoryCard = lazy(() => import('../components/gaming/SessionHistoryCard'));
const WorkProfilesPanel = lazy(() => import('../components/profiles/WorkProfilesPanel'));

const GAMING_SUBTABS = [
  { id: 'ultra', label: 'Gaming Ultra Mode', icon: 'gaming', badge: 'BOOST' },
  { id: 'hudstyles', label: 'In-Game HUD & Overlay', icon: 'overview', badge: 'STUDIO' },
  { id: 'framepacing', label: 'Frame Pacing & Lows', icon: 'speedtest', badge: '1% LOW' },
  { id: 'profiles', label: 'Game Profiles & Auto-Switch', icon: 'apps', badge: 'EXE' },
  { id: 'latency', label: 'Latency Checklist', icon: 'overview', badge: 'READ-ONLY' },
  { id: 'history', label: 'Session History', icon: 'speedtest', badge: 'DIGESTS' },
  { id: 'workprofiles', label: 'Work Profiles', icon: 'apps', badge: 'FOCUS' },
  { id: 'benchmark', label: 'Rig Benchmark', icon: 'overview', badge: 'BEFORE/AFTER' }
];

const VALID_GAMING_SUBTABS = new Set(GAMING_SUBTABS.map((t) => t.id));

function GamingPanelFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="chrono-plate rounded-2xl p-6 text-xs font-mono text-slate-400 animate-pulse"
    >
      Loading Gaming Hub panel…
    </div>
  );
}

export default function GamingHubTab({
  onLog,
  isAdmin,
  initialSubTab = 'ultra',
  subTabKey = 0,
  traySettings,
  onUpdateTraySetting,
  isOverlayEnabled = false,
  onToggleOverlay,
  isNetOverlayEnabled = true,
  onToggleNetOverlay
}) {
  const [subTab, setSubTab] = useState(VALID_GAMING_SUBTABS.has(initialSubTab) ? initialSubTab : 'ultra');

  useEffect(() => {
    if (VALID_GAMING_SUBTABS.has(initialSubTab)) {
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
                Gaming Hub, HUD Previews &amp; Rig Benchmark
              </h2>
              <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40 font-mono">
                ALL GAMING CONFIGS
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Unified Gaming Ultra Mode boost, interactive browser-rendered HUD style previews, per-game executable profiles, ETW frame-pacing telemetry, and rig benchmarks.
            </p>
          </div>
        </div>
      </div>

      <SubTabBar
        tabs={GAMING_SUBTABS}
        activeId={subTab}
        onChange={setSubTab}
        ariaLabel="Gaming Hub sections"
      />

      {subTab === 'ultra' && <GamingUltraModePanel onLog={onLog} isAdmin={isAdmin} />}
      {subTab === 'hudstyles' && (
        <HudStyleGallery
          onLog={onLog}
          isAdmin={isAdmin}
          traySettings={traySettings}
          onUpdateTraySetting={onUpdateTraySetting}
          isOverlayEnabled={isOverlayEnabled}
          onToggleOverlay={onToggleOverlay}
          isNetOverlayEnabled={isNetOverlayEnabled}
          onToggleNetOverlay={onToggleNetOverlay}
        />
      )}
      {subTab === 'profiles' && <GameProfilesPanel onLog={onLog} />}
      {subTab === 'framepacing' && <FrameTimeAnalyticsCard onLog={onLog} />}
      {subTab === 'latency' && (
        <Suspense fallback={<GamingPanelFallback />}>
          <LatencyStackChecklist />
        </Suspense>
      )}
      {subTab === 'history' && (
        <Suspense fallback={<GamingPanelFallback />}>
          <SessionHistoryCard onLog={onLog} />
        </Suspense>
      )}
      {subTab === 'workprofiles' && (
        <Suspense fallback={<GamingPanelFallback />}>
          <WorkProfilesPanel onLog={onLog} />
        </Suspense>
      )}
      {subTab === 'benchmark' && <RigBenchmarkPanel onLog={onLog} />}
    </div>
  );
}

