import React, { useState, useEffect, useRef, useCallback } from 'react';
import { RefreshCw, Zap } from 'lucide-react';
import SafetyCheckpointModal from '../components/SafetyCheckpointModal';
import Icon3D from '../components/Icon3D';
import SubTabBar from '../components/SubTabBar';
import WifiKeysPanel from '../components/tools/WifiKeysPanel';
import { useActionModal } from '../context/ActionModalContext';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import { useNetworkTroubleshooter } from '../hooks/useNetworkTroubleshooter';
import { useSafetyAndRig } from '../hooks/useSafetyAndRig';
import NetworkRepairPanel from '../components/network/NetworkRepairPanel';
import SocketGuardPanel from '../components/network/SocketGuardPanel';
import RouteDiagnosticsPanel from '../components/network/RouteDiagnosticsPanel';
import LanScannerPanel from '../components/network/LanScannerPanel';
import DNSChangerTab from './DNSChangerTab';

function NetworkWifiKeysSection({ onLog, safety }) {
  const { showToast } = useActionModal();
  const [wifiData, setWifiData] = useState(() => getTabCache('tools:wifi')?.wifiData || { currentSsid: '', signalQuality: '', savedNetworks: [] });
  const [revealedKeys, setRevealedKeys] = useState({});
  const [visibleKeys, setVisibleKeys] = useState({});
  const [revealingSsid, setRevealingSsid] = useState(null);
  const [wifiKeyErrors, setWifiKeyErrors] = useState({});
  const [copyStatus, setCopyStatus] = useState(null);
  const [isWifiLoading, setIsWifiLoading] = useState(false);
  const copyTimerRef = useRef(null);
  const lastCopyAnnouncementRef = useRef('');

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const loadWifi = useCallback(async (force = true) => {
    const cached = getTabCache('tools:wifi')?.wifiData;
    if (force || !cached?.savedNetworks?.length) setIsWifiLoading(true);
    try {
      const data = await window.electronAPI?.getWifiProfilesAndKey?.(Boolean(force));
      if (data) {
        setWifiData(data);
        if (force) {
          setRevealedKeys({});
          setVisibleKeys({});
          setWifiKeyErrors({});
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsWifiLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWifi(false);
  }, [loadWifi]);

  useEffect(() => {
    if (wifiData.currentSsid || wifiData.savedNetworks?.length) {
      patchTabCache('tools:wifi', { wifiData });
    }
  }, [wifiData]);

  const revealSingleWifiKey = useCallback(async (ssid) => {
    if (Object.prototype.hasOwnProperty.call(revealedKeys, ssid)) {
      return revealedKeys[ssid];
    }
    setRevealingSsid(ssid);
    setWifiKeyErrors((prev) => {
      const next = { ...prev };
      delete next[ssid];
      return next;
    });
    try {
      const res = await window.electronAPI?.revealWifiKey?.(ssid);
      if (res && res.success) {
        setRevealedKeys((prev) => ({ ...prev, [ssid]: res.password || 'None / Open' }));
        return res.password || 'None / Open';
      }
      const errMsg = res?.error || 'Unable to reveal Wi-Fi key.';
      setWifiKeyErrors((prev) => ({ ...prev, [ssid]: errMsg }));
      return null;
    } catch (e) {
      setWifiKeyErrors((prev) => ({ ...prev, [ssid]: e?.message || 'Unable to reveal Wi-Fi key.' }));
      return null;
    } finally {
      setRevealingSsid(null);
    }
  }, [revealedKeys]);

  const toggleRevealKey = useCallback(async (ssid) => {
    if (Object.prototype.hasOwnProperty.call(revealedKeys, ssid)) {
      setVisibleKeys((prev) => ({ ...prev, [ssid]: !prev[ssid] }));
      return;
    }
    const pwd = await revealSingleWifiKey(ssid);
    if (pwd !== null) {
      setVisibleKeys((prev) => ({ ...prev, [ssid]: true }));
    }
  }, [revealedKeys, revealSingleWifiKey]);

  const getToggleKeyLabel = useCallback((isVisible) => (isVisible ? 'Hide Key' : 'Reveal Key'), []);

  const announceCopyFeedback = useCallback((ssid, ok) => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    let label = ok ? 'Copied' : 'Copy failed';
    if (label === lastCopyAnnouncementRef.current) {
      label += '\u00A0';
    }
    lastCopyAnnouncementRef.current = label;
    setCopyStatus({ ssid, ok, label });
    copyTimerRef.current = setTimeout(() => {
      setCopyStatus(null);
    }, 2000);
  }, []);

  const copyPassword = useCallback(async (ssid) => {
    const pwd = Object.prototype.hasOwnProperty.call(revealedKeys, ssid)
      ? revealedKeys[ssid]
      : await revealSingleWifiKey(ssid);
    if (pwd == null) {
      announceCopyFeedback(ssid, false);
      return;
    }
    try {
      await navigator.clipboard.writeText(pwd);
      announceCopyFeedback(ssid, true);
    } catch {
      const previousFocus = document.activeElement;
      const field = Object.assign(document.createElement('textarea'), { value: pwd });
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
      document.body.append(field);
      field.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } finally {
        field.remove();
        previousFocus?.focus?.({ preventScroll: true });
      }
      announceCopyFeedback(ssid, ok);
    }
  }, [announceCopyFeedback, revealedKeys, revealSingleWifiKey]);

  return (
    <WifiKeysPanel
      wifiData={wifiData}
      revealedKeys={revealedKeys}
      visibleKeys={visibleKeys}
      revealingSsid={revealingSsid}
      wifiKeyErrors={wifiKeyErrors}
      copyStatus={copyStatus}
      isWifiLoading={isWifiLoading}
      safety={safety}
      onLog={onLog}
      showToast={showToast}
      onRefresh={() => loadWifi(true)}
      onToggleRevealKey={toggleRevealKey}
      onCopyPassword={copyPassword}
      getToggleKeyLabel={getToggleKeyLabel}
    />
  );
}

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
        <NetworkWifiKeysSection onLog={onLog} safety={resolveSafety('network_wifi_keys')} />
      )}
    </div>
  );
}
