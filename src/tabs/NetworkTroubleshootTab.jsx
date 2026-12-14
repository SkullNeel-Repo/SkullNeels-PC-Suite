import React from 'react';
import { RefreshCw, Zap } from 'lucide-react';
import SafetyCheckpointModal from '../components/SafetyCheckpointModal';
import Icon3D from '../components/Icon3D';
import SubTabBar from '../components/SubTabBar';
import AdvancedToolsTab from './AdvancedToolsTab';
import { useNetworkTroubleshooter } from '../hooks/useNetworkTroubleshooter';
import { useSafetyAndRig } from '../hooks/useSafetyAndRig';
import NetworkRepairPanel from '../components/network/NetworkRepairPanel';
import SocketGuardPanel from '../components/network/SocketGuardPanel';
import RouteDiagnosticsPanel from '../components/network/RouteDiagnosticsPanel';
import LanScannerPanel from '../components/network/LanScannerPanel';
import DNSChangerTab from './DNSChangerTab';

export default function NetworkTroubleshootTab({ onLog, isAdmin, onRestartAdmin, initialSubTab = 'sockets', subTabKey = 0 }) {
  const net = useNetworkTroubleshooter({ onLog, isAdmin, initialSubTab, subTabKey });
  const { resolveSafety } = useSafetyAndRig();

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">
      <SafetyCheckpointModal
        isOpen={Boolean(net.safetyTarget)}
        actionName={net.safetyTarget?.name || 'Network Operation'}
        actionDescription={net.safetyTarget?.desc || 'This operation resets low-level Windows networking registry keys.'}
        isCreating={net.isCreatingCheckpoint}
        onConfirmWithCheckpoint={net.handleConfirmCheckpointAndProceed}
        onProceedWithout={() => {
          const toRun = net.safetyTarget?.execute;
          net.setSafetyTarget(null);
          if (toRun) toRun();
        }}
        onCancel={() => net.setSafetyTarget(null)}
      />

      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="min-w-0">
          <div className="flex items-center space-x-3">
            <Icon3D name="network" size={34} active />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                  Network, DNS &amp; Socket Defense
                </h2>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                  NET &amp; DOH SHIELD
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Unified Socket Guard, encrypted DNS-over-HTTPS (DoH), TCP/IP repairs, route loss diagnostics, and Wi-Fi key vault.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {net.hasLastReport && (
            <button
              type="button"
              onClick={net.reopenLastReport}
              className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-slate-300 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
            >
              LAST REPORT
            </button>
          )}
          <button
            onClick={net.refreshNetworkInfo}
            disabled={net.isLoadingAdapters}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${net.isLoadingAdapters ? 'animate-spin text-[#ff5500]' : ''}`} />
            <span>REFRESH ADAPTER</span>
          </button>

          <button
            onClick={net.triggerRunAllWithSafety}
            disabled={net.runningAction !== null}
            className="flex items-center space-x-1.5 px-4 py-1.5 rounded-xl text-xs font-mono font-extrabold uppercase tracking-wider transition cursor-pointer chrono-btn whitespace-nowrap shrink-0"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>RUN ALL 5 FIXES</span>
          </button>
        </div>
      </div>

      <SubTabBar
        tabs={[
          { id: 'sockets', label: 'Socket Guard', icon: 'sockets', badge: net.filteredConnections.length },
          { id: 'dns', label: 'DNS & DoH', icon: 'dns', badge: 'DOH' },
          { id: 'lan', label: 'LAN Scanner', icon: 'wifi', badge: 'ARP' },
          { id: 'repair', label: 'IP Repairs', icon: 'repair', badge: '5' },
          { id: 'route', label: 'Route Loss', icon: 'network', badge: 'MTR' },
          { id: 'wifi', label: 'Wi-Fi Keys', icon: 'wifi' }
        ]}
        activeId={net.subTab}
        onChange={net.setSubTab}
        ariaLabel="Network, DNS, and repair views"
      />

      {net.subTab === 'repair' && (
        <NetworkRepairPanel
          adapters={net.adapters}
          selectedAdapter={net.selectedAdapter}
          setSelectedAdapter={net.setSelectedAdapter}
          currentAdapterData={net.currentAdapterData}
          publicIp={net.publicIp}
          troubleshooterActions={net.troubleshooterActions}
          actionStatuses={net.actionStatuses}
          runningAction={net.runningAction}
          isAdmin={isAdmin}
          resolveSafety={resolveSafety}
          onLog={onLog}
          onTriggerAction={net.triggerActionWithSafety}
        />
      )}

      {net.subTab === 'sockets' && (
        <SocketGuardPanel
          filteredConnections={net.filteredConnections}
          categoryCounts={net.categoryCounts}
          categoryFilter={net.categoryFilter}
          setCategoryFilter={net.setCategoryFilter}
          includeListening={net.includeListening}
          setIncludeListening={net.setIncludeListening}
          connFilter={net.connFilter}
          setConnFilter={net.setConnFilter}
          isLoadingConns={net.isLoadingConns}
          killingPid={net.killingPid}
          securityPolicy={net.securityPolicy}
          guardAlerts={net.guardAlerts}
          setGuardAlerts={net.setGuardAlerts}
          enablePerAppBandwidth={net.enablePerAppBandwidth}
          appBandwidth={net.appBandwidth}
          appBwSort={net.appBwSort}
          appBwSortStatus={net.appBwSortStatus}
          sortedAppBandwidth={net.sortedAppBandwidth}
          connPathByPid={net.connPathByPid}
          isAdmin={isAdmin}
          resolveSafety={resolveSafety}
          onLog={onLog}
          onRefreshSockets={() => {
            net.loadActiveConnections(true);
            net.loadSecurityPolicy();
          }}
          onKillConnection={net.handleKillConnection}
          onBlockAndPrevent={net.handleBlockAndPrevent}
          onMarkFalsePositive={net.handleMarkFalsePositive}
          onReenableFalsePositive={net.handleReenableFalsePositive}
          onRevokeTrust={net.handleRevokeTrust}
          onTogglePerAppBandwidth={net.handleTogglePerAppBandwidth}
          onSortAppBw={net.handleSortAppBw}
          onEnableStandaloneEtw={net.handleEnableStandaloneEtw}
        />
      )}

      {net.subTab === 'dns' && (
        <DNSChangerTab embedded onLog={onLog} isAdmin={isAdmin} onRestartAdmin={onRestartAdmin} />
      )}

      {net.subTab === 'lan' && (
        <LanScannerPanel onLog={onLog} />
      )}

      {net.subTab === 'route' && (
        <RouteDiagnosticsPanel onLog={onLog} />
      )}

      {net.subTab === 'wifi' && (
        <AdvancedToolsTab embedded sectionMode="wifi" onLog={onLog} isAdmin={isAdmin} />
      )}
    </div>
  );
}
