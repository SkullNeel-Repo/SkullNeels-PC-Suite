import React from 'react';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import Icon3D from '../Icon3D';
import { safeText, toArray } from '../../utils/networkHelpers';
import SafetyTierBadge from '../SafetyTierBadge';
import { useSafetyAndRig, NETWORK_ACTION_META_MAP } from '../../hooks/useSafetyAndRig';

export default function NetworkRepairPanel({
  adapters,
  selectedAdapter,
  setSelectedAdapter,
  currentAdapterData,
  publicIp,
  troubleshooterActions,
  actionStatuses,
  runningAction,
  isAdmin,
  resolveSafety: resolveSafetyProp,
  onLog,
  onTriggerAction
}) {
  const { resolveSafety: hookResolveSafety } = useSafetyAndRig();
  const resolveSafety = resolveSafetyProp || hookResolveSafety;

  return (
    <>
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[#1b2230] pb-3">
          <div className="flex items-center space-x-2">
            <Icon3D name="wifi" size={20} active className="shrink-0" />
            <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-widest">
              ACTIVE HARDWARE ADAPTER:
            </span>
            {adapters.length > 0 && (
              <select
                value={selectedAdapter}
                onChange={(e) => setSelectedAdapter(e.target.value)}
                className="bg-[#07090e] border border-[#1b2230] text-slate-200 text-xs font-mono font-bold rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#ff5500] cursor-pointer"
              >
                {adapters.map((adp, idx) => {
                  const adpName = safeText(adp?.Name, `Adapter ${idx + 1}`);
                  const adpDesc = safeText(adp?.InterfaceDescription, 'Ethernet');
                  return (
                    <option key={`${adpName}-${idx}`} value={adpName} className="bg-[#0c0f16]">
                      {adpName} ({adpDesc})
                    </option>
                  );
                })}
              </select>
            )}
            {safeText(currentAdapterData?.LinkSpeed) && (
              <span className="text-[10px] bg-black/60 text-emerald-400 font-mono px-2 py-0.5 rounded border border-white/5">
                {safeText(currentAdapterData.LinkSpeed)}
              </span>
            )}
          </div>

          <div className="flex items-center space-x-2 text-xs font-mono">
            <span className="text-slate-500 uppercase text-[10px] font-bold">Public IP:</span>
            <span className="font-bold text-white bg-black/80 border border-white/10 px-2 py-0.5 rounded-md">
              {safeText(publicIp, 'Unavailable')}
            </span>
          </div>
        </div>

        {currentAdapterData ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
              <div className="chrono-well p-3 rounded-xl space-y-1">
                <span className="text-slate-500 text-[10px] uppercase font-sans font-bold block">Local IPv4 Address</span>
                <span className="font-bold text-white text-sm block">
                  {toArray(currentAdapterData.IPv4).join(', ') || 'N/A'}
                </span>
              </div>
              <div className="chrono-well p-3 rounded-xl space-y-1">
                <span className="text-slate-500 text-[10px] uppercase font-sans font-bold block">Default Gateway (Router)</span>
                <span className="font-bold text-white text-sm block">
                  {toArray(currentAdapterData.DefaultGateway).join(', ') || 'None (DHCP)'}
                </span>
              </div>
              <div className="chrono-well p-3 rounded-xl space-y-1">
                <span className="text-slate-500 text-[10px] uppercase font-sans font-bold block">MAC Hardware Address</span>
                <span className="text-slate-300 block text-xs mt-0.5">
                  {safeText(currentAdapterData.MacAddress, 'N/A')}
                </span>
              </div>
            </div>

            <div className="chrono-well p-3 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-xs font-mono font-bold uppercase tracking-wider">
                  Active Resolver Configuration
                </span>
                {(() => {
                  const dnsList = toArray(currentAdapterData.DnsIPv4 || currentAdapterData.DnsServers);
                  const isNextDns = dnsList.some(ip => ip.startsWith('45.90.'));
                  const isCloudflare = dnsList.includes('1.1.1.1');

                  if (isNextDns) {
                    return (
                      <span className="text-[10px] bg-emerald-950/80 text-emerald-300 border border-emerald-500/60 px-2 py-0.5 rounded font-mono font-bold">
                        NextDNS Private Profile
                      </span>
                    );
                  }
                  if (isCloudflare) {
                    return (
                      <span className="text-[10px] bg-blue-950/80 text-blue-300 border border-blue-500/60 px-2 py-0.5 rounded font-mono font-bold">
                        Cloudflare (1.1.1.1)
                      </span>
                    );
                  }
                  return (
                    <span className="text-[10px] bg-slate-900 text-slate-400 border border-slate-700 px-2 py-0.5 rounded font-mono">
                      Router DHCP Default
                    </span>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs font-mono">
                <div className="bg-black/60 p-2 rounded-lg border border-white/5">
                  <span className="text-slate-500 text-[10px] uppercase font-semibold block mb-1">IPv4 DNS Servers:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {toArray(currentAdapterData.DnsIPv4).length > 0 ? (
                      toArray(currentAdapterData.DnsIPv4).map((ip, idx) => (
                        <span key={idx} className="bg-[#0f1926] border border-emerald-500/30 text-emerald-300 px-2 py-0.5 rounded font-bold text-xs select-all">
                          {ip}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-500 text-xs">Assigned via DHCP</span>
                    )}
                  </div>
                </div>

                <div className="bg-black/60 p-2 rounded-lg border border-white/5">
                  <span className="text-slate-500 text-[10px] uppercase font-semibold block mb-1">IPv6 DNS Servers:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {toArray(currentAdapterData.DnsIPv6).length > 0 ? (
                      toArray(currentAdapterData.DnsIPv6).map((ip, idx) => (
                        <span key={idx} className="bg-[#0f1926] border border-cyan-500/30 text-cyan-300 px-2 py-0.5 rounded font-bold text-xs select-all break-all">
                          {ip}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-500 text-xs">None configured</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500 py-1">No active network adapters detected.</div>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest">
            WINDOWS NETWORK RECOVERY MATRIX
          </h3>
        </div>

        <SafetyTierBadge
          variant="banner"
          title="Network Repair Clarity Guide"
          safety={{
            tier: 'optional',
            plainSummary: 'DNS Flush and ARP Clear are non-disruptive Safe & Recommended fixes. Renew IP drops internet for ~3–5s, while Winsock and TCP/IP resets rewrite socket/stack registry keys and require a reboot.',
            expectedImpact: 'Restores broken routing, stale DNS lookups, and corrupt VPN/proxy socket hooks.',
            sideEffects: 'Winsock/TCP/IP stack resets prompt for a Restore Point first and require a Windows restart to take full effect.',
            nativeMethod: 'ipconfig & netsh standard Windows networking commands.',
            chips: []
          }}
          onLog={onLog}
        />

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {troubleshooterActions.map((action) => {
            const status = actionStatuses[action.id];
            const isRunning = runningAction === action.id;
            const metaId = NETWORK_ACTION_META_MAP[action.id] || action.id;
            const actionSafety = resolveSafety(metaId, action);

            return (
              <div
                key={action.id}
                className="chrono-plate rounded-xl p-4 transition-all flex items-start justify-between gap-3 hover:border-slate-700"
              >
                <div className="space-y-1.5 pr-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#ff5500] bg-[#ff5500]/10 px-1.5 py-0.2 rounded border border-[#ff5500]/30">
                      {action.number}
                    </span>
                    <h3 className="text-xs font-bold text-white tracking-wide">
                      {action.title}
                    </h3>
                    {action.requiresAdmin && !isAdmin && (
                      <span className="text-[9px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-1.5 py-0.2 rounded font-mono">
                        ADMIN REQUIRED
                      </span>
                    )}
                    {status === 'success' && (
                      <span className="flex items-center space-x-1 text-[11px] text-emerald-400 font-mono font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>COMPLETED</span>
                      </span>
                    )}
                    {status === 'error' && (
                      <span className="flex items-center space-x-1 text-[11px] text-rose-400 font-mono font-bold">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>FAILED</span>
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed max-w-xl">
                    {action.description}
                  </p>

                  <div className="pt-0.5">
                    <span className="font-mono text-[11px] text-slate-300 bg-black/60 px-2 py-0.5 rounded border border-white/5">
                      {action.command}
                    </span>
                  </div>

                  <SafetyTierBadge
                    compact
                    safety={actionSafety}
                    restoreLabel={action.title}
                    onLog={onLog}
                  />
                </div>

                <div className="shrink-0 pl-2">
                  <button
                    onClick={() => onTriggerAction(action)}
                    disabled={isRunning || runningAction !== null}
                    className={`min-w-[84px] h-9 px-4 rounded-xl font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                      isRunning
                        ? 'chrono-btn opacity-80 cursor-wait'
                        : 'chrono-btn'
                    }`}
                  >
                    {isRunning ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>...</span>
                      </>
                    ) : (
                      <span>RUN</span>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
