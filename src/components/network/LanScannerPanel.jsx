import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Wifi,
  RefreshCw,
  Search,
  Router,
  Monitor,
  Smartphone,
  Tv,
  Gamepad2,
  ShieldCheck,
  Loader2
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

function DeviceIcon({ deviceClass }) {
  const cls = 'w-4 h-4 shrink-0';
  if (deviceClass?.includes('Router')) return <Router className={`${cls} text-amber-400`} />;
  if (deviceClass?.includes('This PC') || deviceClass?.includes('PC')) return <Monitor className={`${cls} text-cyan-400`} />;
  if (deviceClass?.includes('Phone')) return <Smartphone className={`${cls} text-emerald-400`} />;
  if (deviceClass?.includes('TV') || deviceClass?.includes('IoT')) return <Tv className={`${cls} text-violet-400`} />;
  if (deviceClass?.includes('Console')) return <Gamepad2 className={`${cls} text-rose-400`} />;
  return <Wifi className={`${cls} text-slate-400`} />;
}

export default function LanScannerPanel({ onLog }) {
  const [scanData, setScanData] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [error, setError] = useState('');

  const runScan = useCallback(async () => {
    setIsScanning(true);
    setError('');
    try {
      const res = await window.electronAPI?.scanLanDevices?.();
      if (res && res.ok) {
        setScanData(res);
        onLog?.({
          title: 'LAN Wi-Fi Device Scan Complete',
          type: 'success',
          message: `Discovered ${res.devices?.length || 0} device(s) on ${res.subnet || 'local LAN'} in ${res.durationMs || 0}ms.`
        });
      } else {
        setError(res?.error || 'Unable to scan local network devices.');
      }
    } catch (err) {
      setError(err?.message || 'LAN scan failed.');
    } finally {
      setIsScanning(false);
    }
  }, [onLog]);

  useEffect(() => {
    runScan();
  }, [runScan]);

  const devices = Array.isArray(scanData?.devices) ? scanData.devices : [];

  const filteredDevices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return devices.filter((dev) => {
      if (classFilter === 'gateway' && !dev.isGateway) return false;
      if (classFilter === 'mobile' && !String(dev.deviceClass || '').toLowerCase().includes('phone')) return false;
      if (classFilter === 'unknown' && !String(dev.vendor || '').toLowerCase().includes('private') && !String(dev.vendor || '').toLowerCase().includes('unknown') && !String(dev.vendor || '').toLowerCase().includes('generic')) return false;
      if (!q) return true;
      return (
        String(dev.ip || '').toLowerCase().includes(q) ||
        String(dev.mac || '').toLowerCase().includes(q) ||
        String(dev.vendor || '').toLowerCase().includes(q) ||
        String(dev.hostname || '').toLowerCase().includes(q) ||
        String(dev.deviceClass || '').toLowerCase().includes(q)
      );
    });
  }, [devices, searchTerm, classFilter]);

  return (
    <section aria-label="LAN Wi-Fi Device Scanner" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Icon3D name="network" size={26} active className="shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
                LAN &amp; Wi-Fi Connected Devices Scanner
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Discover every PC, phone, game console, smart TV, and router currently active on your local network using zero-driver ARP &amp; ping discovery.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={runScan}
            disabled={isScanning}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isScanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{isScanning ? 'Scanning LAN...' : 'Scan Network'}</span>
          </button>
        </div>

        <SafetyTierBadge
          compact
          tier="safe_recommended"
          plainSummary="Read-only ARP & ping discovery on your local subnet. Makes zero router or firewall changes."
        />

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
          <div className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Active Devices</div>
            <div className="text-lg font-black text-white mt-0.5">{devices.length}</div>
          </div>
          <div className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Subnet</div>
            <div className="text-sm font-bold text-cyan-300 mt-1">{scanData?.subnet || 'Detecting...'}</div>
          </div>
          <div className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Router Gateway</div>
            <div className="text-sm font-bold text-amber-300 mt-1">{scanData?.gatewayIp || 'Auto'}</div>
          </div>
          <div className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">This PC IP</div>
            <div className="text-sm font-bold text-emerald-300 mt-1">{scanData?.localIp || '--'}</div>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter by IP, MAC address, hostname, or vendor..."
              aria-label="Filter discovered LAN devices"
              className="w-full pl-9 pr-3 py-2 rounded-xl sn-input text-xs font-mono"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Device filters">
            {[
              { id: 'all', label: `All (${devices.length})` },
              { id: 'gateway', label: 'Gateway' },
              { id: 'mobile', label: 'Phones' },
              { id: 'unknown', label: 'Private / Unknown MAC' }
            ].map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setClassFilter(btn.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold transition cursor-pointer border whitespace-nowrap ${
                  classFilter === btn.id
                    ? 'bg-[#ff5500]/20 border-[#ff5500]/60 text-white'
                    : 'chrono-btn-subtle border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-xl px-3 py-2 border sn-tone-danger text-xs font-mono">
            {error}
          </div>
        )}

        {/* Device Table */}
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left border-collapse font-mono text-xs tabular-nums">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.03] text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3">Device / Hostname</th>
                <th className="py-2.5 px-3">IP Address</th>
                <th className="py-2.5 px-3">MAC Address</th>
                <th className="py-2.5 px-3">Manufacturer / Vendor</th>
                <th className="py-2.5 px-3">Class</th>
                <th className="py-2.5 px-3 text-right">Ping</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 px-4 text-center text-slate-400">
                    {isScanning ? 'Scanning subnet ARP table and resolving hostnames...' : 'No matching devices found on this filter.'}
                  </td>
                </tr>
              ) : (
                filteredDevices.map((dev) => (
                  <tr key={`${dev.ip}-${dev.mac}`} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <DeviceIcon deviceClass={dev.deviceClass} />
                        <span className="font-bold text-white">
                          {dev.hostname || (dev.isGateway ? 'Network Gateway' : 'Unnamed Device')}
                        </span>
                        {dev.isLocalHost && (
                          <span className="text-[10px] font-bold text-emerald-300 inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" /> THIS PC
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-cyan-300 font-bold">{dev.ip}</td>
                    <td className="py-2.5 px-3 text-slate-300">{dev.mac}</td>
                    <td className="py-2.5 px-3 text-slate-200">{dev.vendor}</td>
                    <td className="py-2.5 px-3 text-slate-400">{dev.deviceClass}</td>
                    <td className="py-2.5 px-3 text-right">
                      {dev.latencyMs !== null && dev.latencyMs !== undefined ? (
                        <span className={dev.latencyMs <= 5 ? 'text-emerald-300 font-bold' : dev.latencyMs <= 25 ? 'text-amber-300' : 'text-rose-300'}>
                          {dev.latencyMs === 0 ? '<1 ms' : `${dev.latencyMs} ms`}
                        </span>
                      ) : (
                        <span className="text-slate-500">--</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
