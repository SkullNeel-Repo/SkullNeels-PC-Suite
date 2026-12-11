import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play,
  Square,
  ArrowDown,
  ArrowUp,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import Icon3D from '../components/Icon3D';
import ActionStageHost from '../components/ActionStageHost';
import { useTheme } from '../context/ThemeContext';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';

const UNITS = [
  { id: 'Mbps', label: 'Mbps', factorFromBytes: (b) => (b * 8) / 1e6, decimals: () => 2, ticks: [0, 10, 50, 100, 250, 500, 1000] },
  { id: 'MBps', label: 'MBps', factorFromBytes: (b) => b / 1e6, decimals: () => 2, ticks: [0, 1.25, 6.25, 12.5, 31.25, 62.5, 125] },
  { id: 'GBps', label: 'GBps', factorFromBytes: (b) => b / 1e9, decimals: () => 5, ticks: [0, 0.00125, 0.00625, 0.0125, 0.03125, 0.0625, 0.125] }
];

const MBPS_NOTCHES = [0, 5, 10, 25, 50, 100, 250, 500, 1000, 2500];

function quantizeBps(bps) {
  const safe = Math.max(0, Number(bps) || 0);
  return safe >= 50000 ? Math.round(safe / 10000) * 10000 : Math.round(safe);
}

function convertBytesPerSec(bps, unitId) {
  const canonical = quantizeBps(bps);
  const unit = UNITS.find(u => u.id === unitId) || UNITS[0];
  return unit.factorFromBytes(canonical);
}

function formatSpeedValue(bps, unitId) {
  const unit = UNITS.find(u => u.id === unitId) || UNITS[0];
  const val = convertBytesPerSec(bps, unitId);
  return val.toFixed(unit.decimals(val));
}

function computeStreamSummary(samples, reportedStats, avgOverrideBps) {
  if (reportedStats && typeof reportedStats.peakBps === 'number') {
    return {
      peakBps: quantizeBps(reportedStats.peakBps),
      minBps: quantizeBps(reportedStats.minBps),
      avgBps: quantizeBps(reportedStats.avgBps ?? avgOverrideBps ?? 0)
    };
  }
  const valid = (samples || []).filter(v => Number.isFinite(v) && v > 0);
  if (!valid.length && !(avgOverrideBps > 0)) return null;
  const steadySlice = valid.length >= 4 ? valid.slice(1) : valid;
  const avgRaw = (avgOverrideBps !== null && avgOverrideBps !== undefined)
    ? avgOverrideBps
    : (steadySlice.reduce((s, v) => s + v, 0) / Math.max(1, steadySlice.length));
  return {
    peakBps: quantizeBps(valid.length ? Math.max(...valid, avgRaw) : avgRaw),
    minBps: quantizeBps(steadySlice.length ? Math.min(...steadySlice) : avgRaw),
    avgBps: quantizeBps(avgRaw)
  };
}

function formatTickValue(val, unitId) {
  if (val === 0) return '0';
  if (unitId === 'GBps') return val.toFixed(5).replace(/0+$/, '').replace(/\.$/, '');
  if (unitId === 'MBps') return Number(val.toFixed(2)).toString();
  return String(val);
}

/**
 * Piecewise logarithmic-like Ookla dial normalization so both 10 Mbps and 1000 Mbps lines look responsive.
 */
function mbpsToGaugeRatio(mbps) {
  const v = Math.max(0, Number(mbps) || 0);
  if (v <= 0) return 0;
  for (let i = 1; i < MBPS_NOTCHES.length; i++) {
    if (v <= MBPS_NOTCHES[i]) {
      const prev = MBPS_NOTCHES[i - 1];
      const next = MBPS_NOTCHES[i];
      const segStart = (i - 1) / (MBPS_NOTCHES.length - 1);
      const segSpan = 1 / (MBPS_NOTCHES.length - 1);
      return segStart + ((v - prev) / (next - prev)) * segSpan;
    }
  }
  return 1;
}

function safeText(val, fallback = '') {
  if (val === null || val === undefined || typeof val === 'object') return fallback;
  const s = String(val).trim();
  return s === '[object Object]' ? fallback : s;
}

function validateCustomEndpointInput(rawUrl, allowLocalLan) {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return 'Enter an HTTPS speedtest endpoint URL (e.g. https://speed.example.com).';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'Enter a valid URL starting with https://.';
  }
  if (parsed.protocol !== 'https:') {
    return 'Endpoint URL must start with https://.';
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const isPrivateOrLocal =
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^(fc|fd|fe80)/i.test(host);
  if (/^169\.254\./.test(host) || /^fe80/i.test(host)) {
    return 'Link-local endpoints (169.254.0.0/16, fe80::/10) are not permitted.';
  }
  if (isPrivateOrLocal && !allowLocalLan) {
    return 'Private or loopback hosts require enabling the Local LAN opt-in checkbox.';
  }
  return '';
}

export default function SpeedtestTab({ onLog, isNetOverlayEnabled = true, onToggleNetOverlay }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const _cachedSpd = getTabCache('speedtest');
  const [unit, setUnit] = useState(() => _cachedSpd?.unit || 'Mbps');
  const [providerId, setProviderId] = useState(() => _cachedSpd?.providerId || 'auto');
  const [endpointId, setEndpointId] = useState(() => _cachedSpd?.endpointId || '');
  const [customEndpoint, setCustomEndpoint] = useState(() => _cachedSpd?.customEndpoint || '');
  const [allowLocalLan, setAllowLocalLan] = useState(() => Boolean(_cachedSpd?.allowLocalLan));
  const [customEndpointError, setCustomEndpointError] = useState('');
  const [providersInfo, setProvidersInfo] = useState(() => _cachedSpd?.providersInfo || { librespeedPool: [] });
  const [isRunning, setIsRunning] = useState(false);
  const [stage, setStage] = useState(() => (_cachedSpd?.stage && !['connecting', 'ping', 'download', 'upload'].includes(_cachedSpd.stage)) ? _cachedSpd.stage : 'idle');
  const [progressPct, setProgressPct] = useState(() => _cachedSpd?.progressPct || 0);
  const [statusMessage, setStatusMessage] = useState(() => _cachedSpd?.statusMessage || 'Ready — Select Mbps / MBps / GBps and launch multi-stream benchmark.');
  const [errorMsg, setErrorMsg] = useState('');

  const [liveBps, setLiveBps] = useState(0);
  const [meta, setMeta] = useState(() => _cachedSpd?.meta || null);
  const [pingMs, setPingMs] = useState(() => _cachedSpd?.pingMs ?? null);
  const [jitterMs, setJitterMs] = useState(() => _cachedSpd?.jitterMs ?? null);
  const [minPingMs, setMinPingMs] = useState(() => _cachedSpd?.minPingMs ?? null);
  const [maxPingMs, setMaxPingMs] = useState(() => _cachedSpd?.maxPingMs ?? null);
  const [downloadPingMs, setDownloadPingMs] = useState(() => _cachedSpd?.downloadPingMs ?? null);
  const [uploadPingMs, setUploadPingMs] = useState(() => _cachedSpd?.uploadPingMs ?? null);
  const [downloadBps, setDownloadBps] = useState(() => _cachedSpd?.downloadBps ?? null);
  const [uploadBps, setUploadBps] = useState(() => _cachedSpd?.uploadBps ?? null);
  const [dlWave, setDlWave] = useState(() => _cachedSpd?.dlWave || []);
  const [ulWave, setUlWave] = useState(() => _cachedSpd?.ulWave || []);
  const [lastResult, setLastResult] = useState(() => _cachedSpd?.lastResult || null);

  const [history, setHistory] = useState(() => _cachedSpd?.history || []);
  const [liveNicBw, setLiveNicBw] = useState({
    downMBps: 0,
    upMBps: 0,
    downFormattedText: '0 B/s',
    upFormattedText: '0 B/s',
    sessionTotalText: '0 B',
    downBytesPerSec: 0,
    upBytesPerSec: 0,
    adapterLabel: 'Active NIC'
  });

  const isMountedRef = useRef(true);

  useEffect(() => {
    if (!isRunning) {
      patchTabCache('speedtest', {
        unit, providerId, endpointId, customEndpoint, allowLocalLan, providersInfo,
        stage, progressPct, statusMessage, meta,
        pingMs, jitterMs, minPingMs, maxPingMs, downloadPingMs, uploadPingMs,
        downloadBps, uploadBps, dlWave, ulWave, lastResult, history
      });
    }
  }, [isRunning, unit, providerId, endpointId, customEndpoint, allowLocalLan, providersInfo, stage, progressPct, statusMessage, meta, pingMs, jitterMs, minPingMs, maxPingMs, downloadPingMs, uploadPingMs, downloadBps, uploadBps, dlWave, ulWave, lastResult, history]);

  useEffect(() => {
    isMountedRef.current = true;
    loadInitialState();

    const unsubProgress = window.electronAPI?.onSpeedtestProgress?.((p) => {
      if (!isMountedRef.current || !p) return;
      if (p.stage) setStage(p.stage);
      if (typeof p.progressPct === 'number') setProgressPct(p.progressPct);
      if (p.message) setStatusMessage(p.message);
      if (p.meta) setMeta(p.meta);
      if (typeof p.pingMs === 'number') setPingMs(p.pingMs);
      if (typeof p.jitterMs === 'number') setJitterMs(p.jitterMs);
      if (typeof p.minPingMs === 'number') setMinPingMs(p.minPingMs);
      if (typeof p.maxPingMs === 'number') setMaxPingMs(p.maxPingMs);
      if (typeof p.downloadPingMs === 'number') setDownloadPingMs(p.downloadPingMs);
      if (typeof p.uploadPingMs === 'number') setUploadPingMs(p.uploadPingMs);

      if (p.download?.bps !== undefined) setDownloadBps(p.download.bps);
      if (p.upload?.bps !== undefined) setUploadBps(p.upload.bps);

      if (typeof p.currentBps === 'number') {
        setLiveBps(p.currentBps);
        if (p.stage === 'download') {
          setDlWave(prev => [...prev.slice(-59), p.currentBps]);
        } else if (p.stage === 'upload') {
          setUlWave(prev => [...prev.slice(-59), p.currentBps]);
        }
      }

      if (p.stage === 'complete' && p.result) {
        setLastResult(p.result);
        setDownloadBps(p.result.download?.bps ?? 0);
        setUploadBps(p.result.upload?.bps ?? 0);
        setLiveBps(0);
        setIsRunning(false);
      }
    });

    const unsubBw = window.electronAPI?.onLiveBandwidth?.((bw) => {
      if (isMountedRef.current && bw) setLiveNicBw(bw);
    });

    return () => {
      isMountedRef.current = false;
      if (typeof unsubProgress === 'function') unsubProgress();
      if (typeof unsubBw === 'function') unsubBw();
    };
  }, []);

  const loadInitialState = async () => {
    try {
      const [hist, bw, provs] = await Promise.all([
        window.electronAPI?.getSpeedtestHistory?.().catch(() => []),
        window.electronAPI?.getLiveBandwidth?.().catch(() => null),
        window.electronAPI?.getSpeedtestProviders?.().catch(() => null)
      ]);
      if (Array.isArray(hist)) setHistory(hist);
      if (bw) setLiveNicBw(bw);
      if (provs && typeof provs === 'object') setProvidersInfo(provs);
    } catch {}
  };

  const handleStartTest = async () => {
    if (isRunning) return;
    if (providerId === 'custom') {
      const err = validateCustomEndpointInput(customEndpoint, allowLocalLan);
      if (err) {
        setCustomEndpointError(err);
        setErrorMsg(err);
        return;
      }
      setCustomEndpointError('');
    }
    setIsRunning(true);
    setErrorMsg('');
    setStage('connecting');
    setProgressPct(2);
    setLiveBps(0);
    setPingMs(null);
    setJitterMs(null);
    setMinPingMs(null);
    setMaxPingMs(null);
    setDownloadPingMs(null);
    setUploadPingMs(null);
    setDownloadBps(null);
    setUploadBps(null);
    setDlWave([]);
    setUlWave([]);
    setLastResult(null);
    setStatusMessage(
      providerId === 'librespeed'
        ? 'Probing LibreSpeed HTTPS server pool...'
        : providerId === 'custom'
          ? 'Validating and probing custom HTTPS speedtest endpoint...'
          : 'Contacting Cloudflare Anycast Edge (with LibreSpeed failover)...'
    );

    onLog?.({
      title: 'Speedtest Started',
      type: 'info',
      message: `Running multi-stream Ping, Download, and Upload benchmark (${providerId})...`
    });

    try {
      const res = await window.electronAPI?.runSpeedtest?.({
        providerId,
        endpointId,
        customEndpoint: customEndpoint.trim(),
        allowLocalLan
      });
      if (!isMountedRef.current) return;

      if (res?.success) {
        setStage('complete');
        setProgressPct(100);
        setLastResult(res);
        setDownloadBps(res.download?.bps ?? 0);
        setUploadBps(res.upload?.bps ?? 0);
        setLiveBps(0);
        setStatusMessage(`Completed in ${res.durationSec}s (${res.totalDataMB} MB transferred)`);
        const hist = await window.electronAPI?.getSpeedtestHistory?.().catch(() => null);
        if (Array.isArray(hist)) setHistory(hist);

        onLog?.({
          title: 'Speedtest Complete',
          type: 'success',
          message: `Down ${formatSpeedValue(res.download?.bps, unit)} ${unit} • Up ${formatSpeedValue(res.upload?.bps, unit)} ${unit} • Ping ${res.pingMs} ms • Server: ${res.meta?.serverName}`
        });
      } else {
        setStage(res?.aborted ? 'idle' : 'error');
        setLiveBps(0);
        if (!res?.aborted) {
          const msg = safeText(res?.error, 'Speedtest failed to complete.');
          setErrorMsg(msg);
          setStatusMessage(msg);
          onLog?.({ title: 'Speedtest Failed', type: 'error', message: msg });
        } else {
          setStatusMessage('Speedtest aborted by user.');
        }
      }
    } catch (err) {
      setStage('error');
      setLiveBps(0);
      setErrorMsg(err?.message || 'Unexpected speedtest error.');
      setStatusMessage(err?.message || 'Unexpected speedtest error.');
    } finally {
      if (isMountedRef.current) setIsRunning(false);
    }
  };

  const handleAbort = async () => {
    try {
      await window.electronAPI?.abortSpeedtest?.();
      setIsRunning(false);
      setStage('idle');
      setProgressPct(0);
      setLiveBps(0);
      setStatusMessage('Speedtest aborted by user.');
      onLog?.({ title: 'Speedtest Aborted', type: 'warning', message: 'User aborted ongoing speedtest benchmark.' });
    } catch {}
  };

  const handleClearHistory = async () => {
    await window.electronAPI?.clearSpeedtestHistory?.();
    setHistory([]);
    onLog?.({ title: 'Speedtest History Cleared', type: 'info', message: 'Cleared stored speedtest benchmark history.' });
  };

  // Dial SVG Geometry (270° sweep: -225° to +45° where top 12-o'clock is -90°)
  // Ookla-style fallback: needle & arc sweep live while testing, then smoothly return to 0 / GO when finished
  const dialBps = isRunning ? liveBps : 0;
  const dialMbps = (dialBps * 8) / 1e6;
  const gaugeRatio = mbpsToGaugeRatio(dialMbps);
  const angleDeg = -225 + gaugeRatio * 270;
  const rad = (angleDeg * Math.PI) / 180;
  const cx = 150;
  const cy = 150;
  const radius = 114;
  const circumference = 2 * Math.PI * radius;
  const sweepLen = circumference * 0.75; // 270 deg
  const activeStrokeLen = sweepLen * gaugeRatio;
  const needleX = cx + Math.cos(rad) * 86;
  const needleY = cy + Math.sin(rad) * 86;

  const dialAccent =
    stage === 'upload'
      ? (isLight ? '#ea580c' : '#ff661a')
      : stage === 'ping'
        ? (isLight ? '#0284c7' : '#38bdf8')
        : (isLight ? '#0d9488' : '#22f3c4');

  const unitConfig = UNITS.find(u => u.id === unit) || UNITS[0];
  const dialTickPoints = useMemo(() => {
    const tickNotchMbps = [0, 10, 50, 100, 250, 500, 1000, 2500];
    return tickNotchMbps.map((m) => {
      const r = mbpsToGaugeRatio(m);
      const a = ((-225 + r * 270) * Math.PI) / 180;
      const bytesPerSec = (m * 1e6) / 8;
      const converted = unitConfig.factorFromBytes(bytesPerSec);
      return {
        x1: cx + Math.cos(a) * 95,
        y1: cy + Math.sin(a) * 95,
        x2: cx + Math.cos(a) * 103,
        y2: cy + Math.sin(a) * 103,
        tx: cx + Math.cos(a) * 130,
        ty: cy + Math.sin(a) * 130,
        label: formatTickValue(converted, unit)
      };
    });
  }, [unit, unitConfig]);

  const buildPolyline = (samples, maxBpsRef) => {
    if (!samples || samples.length < 2) return '';
    const w = 440;
    const h = 110;
    const maxBps = Math.max(maxBpsRef, ...samples, 100000);
    return samples
      .map((val, idx) => {
        const x = (idx / Math.max(1, samples.length - 1)) * w;
        const y = h - 8 - (Math.min(1, val / maxBps) * (h - 20));
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const chartPeakBps = Math.max(100000, ...dlWave, ...ulWave);
  const dlLine = buildPolyline(dlWave, chartPeakBps);
  const ulLine = buildPolyline(ulWave, chartPeakBps);
  const dlStats = computeStreamSummary(dlWave, lastResult?.downloadStats, downloadBps);
  const ulStats = computeStreamSummary(ulWave, lastResult?.uploadStats, uploadBps);

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">

      {/* Header Bar + Unit Switcher + Live Tray Rate Pill */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center space-x-3 min-w-0">
          <Icon3D name="speedtest" size={34} active />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                Precision Network Speedtest
              </h2>
              <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                MULTI-STREAM BENCH
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              6-stream parallel download, server-confirmed upload, jitter & bufferbloat diagnostics with live unit switching.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Live Background PC Bandwidth Monitor + Overlay Toggle */}
          <div className="chrono-well px-3 py-1.5 rounded-xl flex items-center space-x-2 text-xs font-mono border border-white/10 whitespace-nowrap shrink-0">
            <Icon3D name="overview" size={15} active className="shrink-0" />
            <span className="text-[10px] text-slate-400 uppercase font-bold">LIVE</span>
            <span className="text-emerald-300 font-bold">↓ {liveNicBw.downFormattedText || `${Number(liveNicBw.downMBps || 0).toFixed(2)} MB/s`}</span>
            <span className="text-slate-600">|</span>
            <span className="text-[#ff7029] font-bold">↑ {liveNicBw.upFormattedText || `${Number(liveNicBw.upMBps || 0).toFixed(2)} MB/s`}</span>
            <span className="text-slate-600 hidden sm:inline">•</span>
            <span className="text-slate-300 text-[10px] hidden sm:inline">{liveNicBw.sessionTotalText || '0 B'}</span>
            {onToggleNetOverlay && (
              <button
                type="button"
                onClick={onToggleNetOverlay}
                title="Toggle Live Internet Traffic HUD"
                className={`ml-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                  isNetOverlayEnabled
                    ? 'bg-cyan-950/80 text-cyan-300 border-cyan-500/50'
                    : 'bg-black/45 text-slate-400 border-white/10 hover:text-white'
                }`}
              >
                {isNetOverlayEnabled ? 'HUD ON' : 'HUD OFF'}
              </button>
            )}
          </div>

          {/* Unit Toggle: Mbps | MBps | GBps */}
          <div className="chrono-well bg-black/60 border border-white/10 rounded-xl p-1 flex items-center space-x-1 font-mono shrink-0" role="group" aria-label="Speed unit selector">
            {UNITS.map((u) => {
              const active = unit === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setUnit(u.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    active
                      ? 'chrono-btn'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {u.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Ookla-Grade Cockpit Plate */}
      <div className="chrono-plate rounded-2xl p-5 lg:p-6 shadow-2xl space-y-6">
        <ActionStageHost
          active={isRunning}
          actionType="speedtest"
          speedMbps={dialMbps}
          stage={stage}
          progressPct={progressPct}
          metricValue={convertBytesPerSec(isRunning ? liveBps : (lastResult?.download?.bps || 0), unit)}
          metricUnit={unit}
          metricLabel={stage === 'upload' ? 'Upload' : stage === 'download' ? 'Download' : stage === 'ping' ? 'Latency Probe' : 'Speedtest'}
          metricDecimals={unit === 'GBps' ? 4 : 2}
          statusLabel={statusMessage}
          compact
        />
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">

          {/* Left: 270-deg Chronometer Speedometer Dial */}
          <div className="xl:col-span-5 flex flex-col items-center justify-center space-y-4">
            <div className="relative w-[19.5rem] h-[18.5rem] flex items-center justify-center">
              <svg viewBox="0 0 300 285" className="w-full h-full overflow-visible">
                <defs>
                  <linearGradient id="dlGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#06b6d4" />
                    <stop offset="100%" stopColor="#22f3c4" />
                  </linearGradient>
                  <linearGradient id="ulGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#f59e0b" />
                    <stop offset="100%" stopColor="#ff5500" />
                  </linearGradient>
                </defs>

                {/* Base 270 deg track */}
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={isLight ? 'rgba(15, 23, 42, 0.16)' : '#131926'}
                  strokeWidth="14"
                  strokeLinecap="round"
                  strokeDasharray={`${sweepLen} ${circumference}`}
                  transform={`rotate(135 ${cx} ${cy})`}
                />

                {/* Active glowing sweep */}
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={stage === 'upload' ? 'url(#ulGrad)' : 'url(#dlGrad)'}
                  strokeWidth="14"
                  strokeLinecap="round"
                  strokeDasharray={`${Math.max(0, activeStrokeLen)} ${circumference}`}
                  transform={`rotate(135 ${cx} ${cy})`}
                  style={{ transition: isRunning ? 'stroke-dasharray 160ms linear' : 'stroke-dasharray 380ms ease-out' }}
                />

                {/* Calibration Ticks & Dynamic Unit Labels */}
                {dialTickPoints.map((pt, i) => (
                  <g key={i}>
                    <line x1={pt.x1} y1={pt.y1} x2={pt.x2} y2={pt.y2} stroke={isLight ? '#64748b' : '#475569'} strokeWidth="1.5" />
                    <text
                      x={pt.tx}
                      y={pt.ty}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={isLight ? '#334155' : '#94a3b8'}
                      fontSize="11"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      {pt.label}
                    </text>
                  </g>
                ))}

                {/* Sweeping Needle */}
                <line
                  x1={cx}
                  y1={cy}
                  x2={needleX}
                  y2={needleY}
                  stroke={dialAccent}
                  strokeWidth="3"
                  strokeLinecap="round"
                  style={{ transition: isRunning ? 'all 160ms linear' : 'all 380ms ease-out', opacity: isRunning ? 1 : 0.45 }}
                />
                {isRunning && <circle cx={cx} cy={cy} r="7" fill="#0d121c" stroke={dialAccent} strokeWidth="2.5" />}
              </svg>

              {/* Center Ookla GO Ring (Default/Fallback state) */}
              {!isRunning && (
                <button
                  type="button"
                  onClick={handleStartTest}
                  title={lastResult ? 'Run Speedtest Again' : 'Start Speedtest'}
                  className="chrono-dial-face chrono-go-dial absolute left-1/2 top-[43.5%] -translate-x-1/2 -translate-y-1/2 w-[5.5rem] h-[5.5rem] rounded-full bg-[#090d16]/95 hover:bg-[#0f172a] border-2 border-[#22f3c4]/70 hover:border-[#22f3c4] shadow-[0_0_24px_rgba(34,243,196,0.22)] hover:shadow-[0_0_32px_rgba(34,243,196,0.45)] flex flex-col items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer z-10"
                >
                  <span className="text-xl font-black font-mono tracking-[0.18em] text-white pl-1">
                    GO
                  </span>
                  {lastResult && (
                    <span className="text-[8.5px] font-mono font-bold tracking-widest text-[#22f3c4] uppercase mt-0.5">
                      AGAIN
                    </span>
                  )}
                </button>
              )}

              {/* Digital Center Readout */}
              <div className="absolute inset-x-0 bottom-2 flex flex-col items-center text-center pointer-events-none">
                <span className={`text-[10px] font-mono font-extrabold tracking-[0.2em] uppercase px-2 py-0.5 rounded border mb-1 ${
                  stage === 'upload'
                    ? 'bg-[#ff5500]/15 text-[#ff7029] border-[#ff5500]/40'
                    : stage === 'download'
                      ? 'bg-emerald-950/70 text-[#22f3c4] border-emerald-500/40'
                      : stage === 'ping'
                        ? 'bg-cyan-950/70 text-cyan-300 border-cyan-500/40'
                        : stage === 'complete'
                          ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/30'
                          : 'bg-black/60 text-slate-400 border-white/10'
                }`}>
                  {!isRunning ? (stage === 'complete' ? 'COMPLETE' : stage === 'error' ? 'RETRY' : 'STANDBY') : stage.toUpperCase()}
                </span>
                <div className="text-2xl font-black font-mono text-white tracking-tight leading-none">
                  {formatSpeedValue(dialBps, unit)}
                </div>
                <div className="text-[11px] font-mono font-bold text-[#ff7029] mt-0.5">
                  {unit}
                </div>
              </div>
            </div>

            {/* Endpoint / Provider Selector */}
            <form
              className="w-full max-w-sm chrono-well p-3 rounded-xl border border-white/10 space-y-2 text-xs font-mono"
              aria-labelledby="speedtest-endpoint-heading"
              onSubmit={(e) => {
                e.preventDefault();
                handleStartTest();
              }}
            >
              <div className="flex items-center justify-between">
                <label id="speedtest-endpoint-heading" htmlFor="speedtest-provider-select" className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Benchmark Endpoint
                </label>
                <span className="text-[10px] text-cyan-300">
                  {providerId === 'auto' ? 'Auto-Failover' : providerId.toUpperCase()}
                </span>
              </div>

              <select
                id="speedtest-provider-select"
                name="providerId"
                disabled={isRunning}
                value={providerId}
                onChange={(e) => {
                  setProviderId(e.target.value);
                  setCustomEndpointError('');
                  setErrorMsg('');
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-xs text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                <option value="auto">Auto (Cloudflare Primary → LibreSpeed Fallback)</option>
                <option value="cloudflare">Cloudflare Anycast Edge Only</option>
                <option value="librespeed">LibreSpeed HTTPS Fallback Pool</option>
                <option value="custom">Custom HTTPS Endpoint (LibreSpeed-compatible)</option>
              </select>

              {providerId === 'librespeed' && (
                <div className="space-y-1">
                  <label htmlFor="speedtest-ls-node" className="text-[10px] text-slate-400 block">
                    LibreSpeed Server Node
                  </label>
                  <select
                    id="speedtest-ls-node"
                    name="endpointId"
                    disabled={isRunning}
                    value={endpointId}
                    onChange={(e) => setEndpointId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-xs text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
                  >
                    <option value="">Auto-Select Fastest Node (≤ 3s Probe)</option>
                    {(providersInfo?.librespeedPool || []).map((ep) => (
                      <option key={ep.id} value={ep.id}>
                        {ep.name} ({ep.host})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {providerId === 'custom' && (
                <div className="space-y-2 pt-1">
                  <div className="space-y-1">
                    <label htmlFor="speedtest-custom-url" className="text-[10px] text-slate-300 block">
                      Custom HTTPS Base URL
                    </label>
                    <input
                      id="speedtest-custom-url"
                      name="customEndpoint"
                      type="url"
                      disabled={isRunning}
                      value={customEndpoint}
                      onChange={(e) => {
                        setCustomEndpoint(e.target.value);
                        if (customEndpointError) setCustomEndpointError('');
                      }}
                      onBlur={() => {
                        if (customEndpoint.trim()) {
                          setCustomEndpointError(validateCustomEndpointInput(customEndpoint, allowLocalLan));
                        }
                      }}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={Boolean(customEndpointError)}
                      aria-describedby="speedtest-custom-help speedtest-custom-error"
                      placeholder="https://speed.example.com/backend"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-xs text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-cyan-400"
                    />
                    <span id="speedtest-custom-help" className="text-[10px] text-slate-400 block">
                      HTTPS required. Exposes LibreSpeed empty.php &amp; garbage.php.
                    </span>
                    {customEndpointError && (
                      <span id="speedtest-custom-error" role="alert" className="text-[10px] text-rose-300 block">
                        {customEndpointError}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center space-x-2">
                    <input
                      id="speedtest-allow-lan"
                      name="allowLocalLan"
                      type="checkbox"
                      disabled={isRunning}
                      checked={allowLocalLan}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setAllowLocalLan(checked);
                        if (customEndpointError) {
                          setCustomEndpointError(validateCustomEndpointInput(customEndpoint, checked));
                        }
                      }}
                      className="rounded border-white/30 accent-cyan-400 cursor-pointer"
                    />
                    <label htmlFor="speedtest-allow-lan" className="text-[10px] text-slate-300 cursor-pointer">
                      Allow private LAN / loopback IPs (opt-in)
                    </label>
                  </div>
                </div>
              )}
            </form>

            {/* GO / ABORT Control & Live Progress */}
            <div className="w-full max-w-sm space-y-2.5">
              {!isRunning ? (
                <button
                  type="button"
                  onClick={handleStartTest}
                  className="w-full py-3 rounded-2xl chrono-btn text-sm font-mono font-extrabold uppercase tracking-[0.18em] flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{lastResult ? 'GO — RUN TEST AGAIN' : 'GO — START SPEEDTEST'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleAbort}
                  className="w-full py-3 rounded-2xl bg-rose-950/80 hover:bg-rose-600 border border-rose-500/60 text-rose-200 hover:text-white text-sm font-mono font-extrabold uppercase tracking-[0.18em] flex items-center justify-center space-x-2 transition cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-current" />
                  <span>ABORT TEST ({progressPct}%)</span>
                </button>
              )}

              <div className="space-y-1">
                <div className="w-full h-1.5 rounded-full bg-black/75 border border-white/10 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      stage === 'upload'
                        ? 'bg-gradient-to-r from-amber-500 to-[#ff5500]'
                        : 'bg-gradient-to-r from-cyan-400 to-[#22f3c4]'
                    }`}
                    style={{ width: `${Math.max(stage === 'idle' ? 0 : 4, progressPct)}%` }}
                  />
                </div>
                <div className="text-[11px] font-mono text-slate-400 text-center leading-snug px-2">
                  {statusMessage}
                </div>
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/45 text-rose-200 text-xs flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>
          </div>

          {/* Right: 4 KPI Metric Cards + Real-Time Waveform */}
          <div className="xl:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* DOWNLOAD RESULT */}
              <div className="chrono-well p-4 rounded-2xl border border-emerald-500/30 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  <span className="flex items-center space-x-1.5 text-emerald-300">
                    <ArrowDown className="w-3.5 h-3.5" />
                    <span>DOWNLOAD SPEED</span>
                  </span>
                  <span>{stage === 'download' && isRunning ? 'SAMPLING...' : downloadBps !== null ? 'VERIFIED' : 'WAIT'}</span>
                </div>
                <div className="text-3xl font-black font-mono text-white">
                  {downloadBps !== null ? formatSpeedValue(downloadBps, unit) : '—'}
                  <span className="text-sm font-bold text-emerald-400 ml-2">{unit}</span>
                </div>
                <div className="text-[11px] font-mono text-slate-400 flex flex-wrap gap-2">
                  {downloadBps !== null ? (
                    <>
                      <span>{formatSpeedValue(downloadBps, 'Mbps')} Mbps</span>
                      <span>•</span>
                      <span>{formatSpeedValue(downloadBps, 'MBps')} MBps</span>
                      <span>•</span>
                      <span>{formatSpeedValue(downloadBps, 'GBps')} GBps</span>
                    </>
                  ) : (
                    <span>6 parallel keep-alive HTTPS streams</span>
                  )}
                </div>
                {dlStats && (
                  <div className="pt-1.5 mt-1 border-t border-white/10 grid grid-cols-3 gap-1.5 text-[10px] font-mono">
                    <div className="bg-black/35 rounded-md px-1.5 py-0.5 flex items-center justify-between">
                      <span className="text-slate-400">TOP</span>
                      <span className="text-emerald-300 font-bold">{formatSpeedValue(dlStats.peakBps, unit)}</span>
                    </div>
                    <div className="bg-black/35 rounded-md px-1.5 py-0.5 flex items-center justify-between">
                      <span className="text-slate-400">AVG</span>
                      <span className="text-white font-bold">{formatSpeedValue(dlStats.avgBps, unit)}</span>
                    </div>
                    <div className="bg-black/35 rounded-md px-1.5 py-0.5 flex items-center justify-between">
                      <span className="text-slate-400">LOW</span>
                      <span className="text-amber-300 font-bold">{formatSpeedValue(dlStats.minBps, unit)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* UPLOAD RESULT */}
              <div className="chrono-well p-4 rounded-2xl border border-[#ff5500]/35 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  <span className="flex items-center space-x-1.5 text-[#ff7029]">
                    <ArrowUp className="w-3.5 h-3.5" />
                    <span>UPLOAD SPEED</span>
                  </span>
                  <span>{stage === 'upload' && isRunning ? 'SAMPLING...' : uploadBps !== null ? 'ACKED' : 'WAIT'}</span>
                </div>
                <div className="text-3xl font-black font-mono text-white">
                  {uploadBps !== null ? formatSpeedValue(uploadBps, unit) : '—'}
                  <span className="text-sm font-bold text-[#ff7029] ml-2">{unit}</span>
                </div>
                <div className="text-[11px] font-mono text-slate-400 flex flex-wrap gap-2">
                  {uploadBps !== null ? (
                    <>
                      <span>{formatSpeedValue(uploadBps, 'Mbps')} Mbps</span>
                      <span>•</span>
                      <span>{formatSpeedValue(uploadBps, 'MBps')} MBps</span>
                      <span>•</span>
                      <span>{formatSpeedValue(uploadBps, 'GBps')} GBps</span>
                    </>
                  ) : (
                    <span>Server-confirmed HTTP 200 multi-stream upload</span>
                  )}
                </div>
                {ulStats && (
                  <div className="pt-1.5 mt-1 border-t border-white/10 grid grid-cols-3 gap-1.5 text-[10px] font-mono">
                    <div className="bg-black/35 rounded-md px-1.5 py-0.5 flex items-center justify-between">
                      <span className="text-slate-400">TOP</span>
                      <span className="text-[#ff7029] font-bold">{formatSpeedValue(ulStats.peakBps, unit)}</span>
                    </div>
                    <div className="bg-black/35 rounded-md px-1.5 py-0.5 flex items-center justify-between">
                      <span className="text-slate-400">AVG</span>
                      <span className="text-white font-bold">{formatSpeedValue(ulStats.avgBps, unit)}</span>
                    </div>
                    <div className="bg-black/35 rounded-md px-1.5 py-0.5 flex items-center justify-between">
                      <span className="text-slate-400">LOW</span>
                      <span className="text-amber-300 font-bold">{formatSpeedValue(ulStats.minBps, unit)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* IDLE PING & JITTER */}
              <div className="chrono-well p-4 rounded-2xl border border-cyan-500/25 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  <span className="whitespace-nowrap">IDLE PING & JITTER</span>
                  <span className="text-cyan-400 whitespace-nowrap shrink-0">10 PROBES</span>
                </div>
                <div className="flex items-baseline space-x-4 font-mono">
                  <div>
                    <span className="text-2xl font-black text-white">{pingMs !== null ? pingMs : '—'}</span>
                    <span className="text-xs text-cyan-400 ml-1">ms</span>
                  </div>
                  <div className="text-xs text-slate-300">
                    Jitter: <strong className="text-white">{jitterMs !== null ? `${jitterMs} ms` : '—'}</strong>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  {minPingMs !== null ? `Min ${minPingMs} ms • Max ${maxPingMs} ms` : 'Median round-trip time over warm socket'}
                </div>
              </div>

              {/* LOADED LATENCY (BUFFERBLOAT GRADE) */}
              {(() => {
                const bb = lastResult?.bufferbloat || (() => {
                  if (pingMs === null || (downloadPingMs === null && uploadPingMs === null)) return null;
                  const dlDelta = downloadPingMs !== null ? Math.max(0, Math.round(downloadPingMs - pingMs)) : 0;
                  const ulDelta = uploadPingMs !== null ? Math.max(0, Math.round(uploadPingMs - pingMs)) : 0;
                  const worst = Math.max(dlDelta, ulDelta);
                  if (worst <= 5) return { grade: 'A+', worstDeltaMs: worst, dlDeltaMs: dlDelta, ulDeltaMs: ulDelta, summary: 'Zero noticeable bufferbloat under saturation.' };
                  if (worst <= 15) return { grade: 'A', worstDeltaMs: worst, dlDeltaMs: dlDelta, ulDeltaMs: ulDelta, summary: 'Very low latency inflation — responsive under load.' };
                  if (worst <= 30) return { grade: 'B', worstDeltaMs: worst, dlDeltaMs: dlDelta, ulDeltaMs: ulDelta, summary: 'Mild latency increase during heavy transfers.' };
                  if (worst <= 60) return { grade: 'C', worstDeltaMs: worst, dlDeltaMs: dlDelta, ulDeltaMs: ulDelta, summary: 'Moderate bufferbloat — gaming ping may spike during downloads.' };
                  if (worst <= 120) return { grade: 'D', worstDeltaMs: worst, dlDeltaMs: dlDelta, ulDeltaMs: ulDelta, summary: 'High bufferbloat — enable router SQM / QoS.' };
                  return { grade: 'F', worstDeltaMs: worst, dlDeltaMs: dlDelta, ulDeltaMs: ulDelta, summary: 'Severe bufferbloat — router queue management strongly recommended.' };
                })();
                const bbTone = !bb ? 'info' : (bb.grade === 'A+' || bb.grade === 'A') ? 'keep' : (bb.grade === 'B' || bb.grade === 'C') ? 'warning' : 'danger';

                return (
                  <div className="chrono-well p-4 rounded-2xl border border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                      <span className="truncate">BUFFERBLOAT &amp; LOADED PING</span>
                      {bb ? (
                        <span
                          className="safety-chip rounded-full border font-mono font-extrabold text-[10px] px-2 py-0.5 shrink-0"
                          data-chip-tone={bbTone}
                        >
                          GRADE {bb.grade} (+{bb.worstDeltaMs} ms)
                        </span>
                      ) : (
                        <span className="text-slate-400 whitespace-nowrap shrink-0">UNDER LOAD</span>
                      )}
                    </div>
                    <div className="flex items-center space-x-4 font-mono text-sm pt-1">
                      <div>
                        <span className="text-[10px] text-emerald-400 block">DL LOADED</span>
                        <strong className="text-white text-base">
                          {downloadPingMs !== null ? `${downloadPingMs} ms` : '—'}
                        </strong>
                      </div>
                      <div className="h-7 w-[1px] bg-white/10" />
                      <div>
                        <span className="text-[10px] text-[#ff7029] block">UL LOADED</span>
                        <strong className="text-white text-base">
                          {uploadPingMs !== null ? `${uploadPingMs} ms` : '—'}
                        </strong>
                      </div>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {bb ? bb.summary : 'Measures ping stability and bufferbloat grade (A+ to F) under saturation'}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Real-Time Throughput Stability Graph */}
            <div className="chrono-well p-4 rounded-2xl border border-white/10 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="font-bold text-slate-300 uppercase tracking-wider">
                  LIVE THROUGHPUT STABILITY TRACE ({unit})
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[#22f3c4]">● Download</span>
                  <span className="text-[#ff7029]">● Upload</span>
                  <span className="text-slate-300">
                    Top: {formatSpeedValue(dlStats ? Math.max(dlStats.peakBps, ulStats?.peakBps || 0) : chartPeakBps, unit)} {unit}
                  </span>
                  {dlStats && (
                    <span className="text-slate-400">
                      Avg: {formatSpeedValue(dlStats.avgBps, unit)} • Low: {formatSpeedValue(dlStats.minBps, unit)} {unit}
                    </span>
                  )}
                </div>
              </div>

              <div className="h-28 w-full bg-black/55 rounded-xl border border-white/5 overflow-hidden relative">
                <svg viewBox="0 0 440 110" preserveAspectRatio="none" className="w-full h-full">
                  <line x1="0" y1="27" x2="440" y2="27" stroke={isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.06)'} strokeWidth="1" />
                  <line x1="0" y1="55" x2="440" y2="55" stroke={isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.06)'} strokeWidth="1" />
                  <line x1="0" y1="83" x2="440" y2="83" stroke={isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.06)'} strokeWidth="1" />
                  {dlLine && (
                    <polyline
                      fill="none"
                      stroke={isLight ? '#0d9488' : '#22f3c4'}
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={dlLine}
                    />
                  )}
                  {ulLine && (
                    <polyline
                      fill="none"
                      stroke={isLight ? '#ea580c' : '#ff661a'}
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={ulLine}
                    />
                  )}
                </svg>
                {!dlLine && !ulLine && (
                  <div className="absolute inset-0 flex items-center justify-center text-[11px] font-mono text-slate-600">
                    Click GO to stream real-time Download & Upload curves
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Route & Connection Identity Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-white/[0.08] font-mono text-xs">
          <div className="chrono-well p-3 rounded-xl flex items-center space-x-3">
            <Icon3D name="network" size={22} active className="shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500 uppercase font-bold">ISP & Client Route</div>
              <div className="font-bold text-white truncate">
                {meta?.isp ? `${meta.isp}${meta.asn ? ` (${meta.asn})` : ''}` : 'Auto-detected on start'}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {meta && (meta.clientIp || meta.clientLocation)
                  ? [meta.clientIp, meta.clientLocation].filter(Boolean).join(' • ')
                  : 'IPv4/IPv6 + Geo Routing'}
              </div>
            </div>
          </div>

          <div className="chrono-well p-3 rounded-xl flex items-center space-x-3">
            <Icon3D name="smart_drive" size={22} active className="shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500 uppercase font-bold">
                Active Benchmark Endpoint
                {meta?.providerId ? ` • ${String(meta.providerId).toUpperCase()}` : ''}
              </div>
              <div className="font-bold text-white truncate">
                {meta?.serverName || 'Cloudflare Anycast Edge (Auto)'}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {meta?.failoverFrom
                  ? `Failover from ${meta.failoverFrom} (${meta.failoverReason || 'unavailable'}) • `
                  : ''}
                {lastResult && lastResult.totalDataMB !== undefined && lastResult.durationSec !== undefined
                  ? `${lastResult.totalDataMB} MB in ${lastResult.durationSec}s (${lastResult.endpointHost || meta?.endpointHost || 'auto'})`
                  : (lastResult?.endpointHost || meta?.endpointHost || 'Multi-stream HTTP/TLS PoP')}
              </div>
            </div>
          </div>

          <div className="chrono-well p-3 rounded-xl flex items-center space-x-3">
            <Icon3D name="wifi" size={22} active className="shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500 uppercase font-bold">Live System Traffic (Auto-Scale)</div>
              <div className="font-bold text-white truncate">
                ↓ {liveNicBw.downFormattedText || '0 B/s'} <span className="text-slate-500 mx-1">•</span> ↑ {liveNicBw.upFormattedText || '0 B/s'} <span className="text-slate-400 text-[10px]">({liveNicBw.sessionTotalText || '0 B'})</span>
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                Adapter: {safeText(liveNicBw.adapterLabel, 'Active NIC')} (Live in Tray &amp; Net HUD)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Benchmark History Plate */}
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-3">
        <div className="flex items-center justify-between border-b border-[#1b2230] pb-2.5">
          <div className="flex items-center space-x-2">
            <Icon3D name="speedtest" size={20} active className="shrink-0" />
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider">
              Speedtest Benchmark History ({history.length})
            </h3>
            <span className="text-[10px] font-mono text-slate-400">
              (Values automatically shown in {unit})
            </span>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              className="px-2.5 py-1 rounded-lg chrono-btn-subtle text-[10px] font-mono font-bold text-slate-300 hover:text-rose-300 flex items-center space-x-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>CLEAR HISTORY</span>
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="chrono-well p-4 rounded-xl text-center text-xs font-mono text-slate-500">
            No saved speedtest runs yet. Click GO — START SPEEDTEST above to benchmark your line.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {history.slice(0, 9).filter(Boolean).map((h, idx) => {
              const dt = h.timestamp ? new Date(h.timestamp) : null;
              const timeStr = dt && !Number.isNaN(dt.getTime())
                ? dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : 'Recent';
              return (
              <div key={h.id || `hist_${idx}`} className="chrono-well p-3 rounded-xl font-mono text-xs space-y-1.5 border border-white/[0.06]">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span className="truncate font-bold text-slate-200">{safeText(h.serverName, 'Edge Server')}</span>
                  <span>{timeStr}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-emerald-300 font-bold">
                    ↓ {formatSpeedValue(h.downloadBps, unit)} {unit}
                  </span>
                  <span className="text-[#ff7029] font-bold">
                    ↑ {formatSpeedValue(h.uploadBps, unit)} {unit}
                  </span>
                  <span className="text-cyan-300 text-[11px]">
                    {h.pingMs ?? '--'} ms
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 truncate">
                  {safeText(h.isp, 'ISP')}
                  {h.providerId || h.endpointHost ? ` • ${String(h.providerId || 'edge').toUpperCase()}${h.endpointHost ? ` (${h.endpointHost})` : ''}` : ''}
                  {` • Jitter ${h.jitterMs ?? '--'} ms • ${h.totalDataMB ?? 0} MB`}
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
}
