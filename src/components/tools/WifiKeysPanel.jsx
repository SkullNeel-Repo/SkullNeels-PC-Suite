import React from 'react';
import { RefreshCw, Key, Loader2, EyeOff, Eye, Check, Copy } from 'lucide-react';
import ForgedIcon from '../ForgedIcon';
import SafetyTierBadge from '../SafetyTierBadge';

export default function WifiKeysPanel({
  wifiData,
  revealedKeys,
  visibleKeys,
  revealingSsid,
  wifiKeyErrors,
  copyStatus,
  isWifiLoading,
  safety,
  onLog,
  showToast,
  onRefresh,
  onToggleRevealKey,
  onCopyPassword,
  getToggleKeyLabel
}) {
  return (
    <div className="space-y-4">
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-cyan-500/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="flex items-center space-x-3">
            <ForgedIcon name="wifi" size={30} active />
            <div>
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Wi-Fi Signal Analyzer &amp; Saved Key Viewer
              </h3>
              <p className="text-xs text-slate-400">
                Active interface: <strong className="text-white font-mono">{wifiData.currentSsid}</strong> • Signal: <strong className="text-emerald-400 font-mono">{wifiData.signalQuality}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isWifiLoading}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw aria-hidden="true" className={`w-3.5 h-3.5 ${isWifiLoading ? 'animate-spin text-[#ff5500]' : ''}`} />
            <span>REFRESH NETWORKS</span>
          </button>
        </div>

        <SafetyTierBadge
          variant="banner"
          title="Opt-In Wi-Fi Key Security"
          safety={safety || {
            tier: 'safe_recommended',
            plainSummary: 'Initial Wi-Fi scanning never extracts saved passwords in bulk. Passphrases are only read for the single SSID you click Reveal Key on, then temp files are deleted immediately.',
            expectedImpact: 'Read-only inspection with zero modifications to network adapters or profiles.',
            sideEffects: 'None — passwords stay masked until explicitly revealed.',
            nativeMethod: 'netsh wlan export profile (single SSID on explicit click) + XML parse.',
            chips: []
          }}
          onLog={onLog}
          showToast={showToast}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3">
          {wifiData.savedNetworks.length === 0 ? (
            <div className="chrono-well p-6 rounded-xl text-center text-xs text-slate-500 font-mono col-span-2">
              No saved Wi-Fi profiles detected on this computer.
            </div>
          ) : (
            wifiData.savedNetworks.map((net) => {
              const hasFetchedKey = Object.prototype.hasOwnProperty.call(revealedKeys, net.ssid);
              const isVisible = Boolean(hasFetchedKey && visibleKeys[net.ssid]);
              const isRevealing = revealingSsid === net.ssid;
              const rowError = wifiKeyErrors[net.ssid];
              const rowCopyState = copyStatus && copyStatus.ssid === net.ssid ? copyStatus : null;

              return (
                <div
                  key={net.ssid}
                  className={`p-4 rounded-xl border transition flex flex-col justify-between space-y-3 ${
                    net.isCurrent
                      ? 'chrono-plate border-emerald-500/50 shadow-[0_0_12px_rgba(16,185,129,0.15)]'
                      : 'chrono-well border-white/[0.08]'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-extrabold text-white text-xs font-mono">{net.ssid}</span>
                        {net.isCurrent && (
                          <span className="text-[9px] bg-emerald-950 text-emerald-400 border border-emerald-800 px-1.5 py-0.2 rounded font-mono font-bold">
                            CONNECTED
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono block mt-0.5">
                        Auth: {net.auth} ({net.cipher}){net.signal && net.signal !== 'N/A' ? ` • Signal: ${net.signal}` : ''}
                      </span>
                    </div>
                    <Key aria-hidden="true" className="w-4 h-4 text-slate-500" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="chrono-well p-2.5 rounded-xl flex items-center justify-between gap-2 font-mono text-xs">
                      <span className="text-slate-300 select-all font-bold truncate">
                        {isVisible ? revealedKeys[net.ssid] : '••••••••••••'}
                      </span>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleRevealKey(net.ssid)}
                          disabled={isRevealing}
                          className="min-w-7 min-h-7 px-2 py-1 rounded chrono-btn-subtle text-[10px] font-mono font-bold text-slate-300 hover:text-white inline-flex items-center space-x-1 transition cursor-pointer"
                        >
                          {isRevealing ? (
                            <Loader2 aria-hidden="true" className="w-3 h-3 animate-spin" />
                          ) : isVisible ? (
                            <EyeOff aria-hidden="true" className="w-3 h-3" />
                          ) : (
                            <Eye aria-hidden="true" className="w-3 h-3" />
                          )}
                          <span>{getToggleKeyLabel(isVisible)}</span>
                        </button>
                        <span className="relative inline-flex items-center">
                          <button
                            type="button"
                            onClick={() => onCopyPassword(net.ssid)}
                            data-copied={rowCopyState?.ok ? '' : undefined}
                            data-failed={rowCopyState && !rowCopyState.ok ? '' : undefined}
                            className="min-w-7 min-h-7 p-1.5 rounded hover:bg-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center transition cursor-pointer"
                            aria-label={`Copy Wi-Fi key for ${net.ssid}`}
                            title={`Copy Wi-Fi key for ${net.ssid}`}
                          >
                            {rowCopyState?.ok ? (
                              <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span
                            role="status"
                            className={`ml-1 text-[10px] font-mono transition-opacity ${
                              rowCopyState
                                ? (rowCopyState.ok ? 'opacity-100 text-emerald-400' : 'opacity-100 text-rose-400')
                                : 'opacity-0 pointer-events-none w-0 overflow-hidden'
                            }`}
                          >
                            {rowCopyState ? rowCopyState.label : ''}
                          </span>
                        </span>
                      </div>
                    </div>
                    {rowError && (
                      <p className="text-[10px] font-mono text-rose-400 px-1">{rowError}</p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
