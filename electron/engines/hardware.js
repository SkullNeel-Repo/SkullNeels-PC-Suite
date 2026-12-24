const { EventEmitter } = require('events');
const os = require('os');
const telemetryService = require('./telemetry-service');
const { resolveFrameGenInfo } = require('../hud-telemetry-deck');

const FRAMETIME_BUFFER_CAP = 1500;
const FRAMETIME_MIN_LOW_SAMPLES = 100;
const FRAMETIME_MAX_GAP_MS = 2000;

function sanitizeCsvCell(value) {
  let str = String(value ?? '').replace(/[\r\n]+/g, ' ').replace(/,/g, ' ');
  if (/^[=+\-@\t\r\n]/.test(str)) {
    str = `'${str}`;
  }
  return str;
}

function computeFrameTimeMetrics(samplesMs) {
  if (!Array.isArray(samplesMs) || samplesMs.length === 0) {
    return { count: 0, avgFrameTimeMs: null, fps1Low: null, fps01Low: null };
  }
  const valid = [];
  let sum = 0;
  for (let i = 0; i < samplesMs.length; i++) {
    const v = Number(samplesMs[i]);
    if (Number.isFinite(v) && v >= 0.01 && v <= FRAMETIME_MAX_GAP_MS) {
      valid.push(v);
      sum += v;
    }
  }
  const n = valid.length;
  if (n === 0) {
    return { count: 0, avgFrameTimeMs: null, fps1Low: null, fps01Low: null };
  }
  const avgFrameTimeMs = Number((sum / n).toFixed(2));
  if (n < FRAMETIME_MIN_LOW_SAMPLES) {
    return { count: n, avgFrameTimeMs, fps1Low: null, fps01Low: null };
  }

  valid.sort((a, b) => a - b);
  const k1 = Math.max(1, Math.floor(n * 0.01));
  let sum1 = 0;
  for (let i = n - k1; i < n; i++) sum1 += valid[i];
  const mean1Ms = sum1 / k1;
  const fps1Low = mean1Ms > 0 ? Math.round(1000 / mean1Ms) : null;

  const k01 = Math.max(1, Math.floor(n * 0.001));
  let sum01 = 0;
  for (let i = n - k01; i < n; i++) sum01 += valid[i];
  const mean01Ms = sum01 / k01;
  const fps01Low = mean01Ms > 0 ? Math.round(1000 / mean01Ms) : null;

  return { count: n, avgFrameTimeMs, fps1Low, fps01Low };
}

class FrameTimeRingBuffer {
  constructor(capacity = FRAMETIME_BUFFER_CAP) {
    this.capacity = capacity;
    this.samples = new Float64Array(capacity);
    this.head = 0;
    this.count = 0;
    this.fgPid = 0;
  }

  reset(nextFgPid = 0) {
    this.head = 0;
    this.count = 0;
    this.fgPid = Number(nextFgPid) || 0;
  }

  push(dtMs, fgPid = this.fgPid) {
    const pid = Number(fgPid) || 0;
    if (pid !== 0 && this.fgPid !== 0 && pid !== this.fgPid) {
      this.reset(pid);
    } else if (pid !== 0 && this.fgPid === 0) {
      this.fgPid = pid;
    }
    const v = Number(dtMs);
    if (!Number.isFinite(v) || v < 0.01) return false;
    if (v > FRAMETIME_MAX_GAP_MS) {
      this.reset(pid || this.fgPid);
      return false;
    }
    this.samples[this.head] = v;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
    return true;
  }

  getMetrics() {
    if (this.count === 0) {
      return { count: 0, avgFrameTimeMs: null, fps1Low: null, fps01Low: null };
    }
    const arr = new Array(this.count);
    const start = (this.head - this.count + this.capacity) % this.capacity;
    for (let i = 0; i < this.count; i++) {
      arr[i] = this.samples[(start + i) % this.capacity];
    }
    return computeFrameTimeMetrics(arr);
  }
}

function getNodeCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.irq + t.idle;
  }
  return { idle, total };
}

class LiveHardwareMonitor extends EventEmitter {
  constructor() {
    super();
    this.isStopping = false;
    this.demandActive = false;
    this.overlayActive = false;
    this.lastNodeCpu = getNodeCpuTimes();

    this.current = {
      cpuUsage: 0,
      cpuTemp: null,
      gpuUsage: 0,
      gpuTemp: null,
      gpuName: '',
      fps: null,
      renderedFps: null,
      frameGenActive: false,
      fgMultiplier: null,
      fgRatio: null,
      fgBadgeText: '',
      avgFrameTimeMs: null,
      fps1Low: null,
      fps01Low: null,
      fpsSource: '',
      fpsApp: '',
      etwStatus: -1,
      driverFree: true,
      d3dFullscreen: false,
      fpsAdvisory: '',
      cpuTempAdvisory: '',
      source: 'User-Mode Sensors',
      updatedAt: 0
    };

    this._onHwLine = (line) => this.handleHwLine(line);
    telemetryService.on('hw', this._onHwLine);
  }

  sampleNodeCpuUsage() {
    const now = getNodeCpuTimes();
    const dIdle = now.idle - this.lastNodeCpu.idle;
    const dTotal = now.total - this.lastNodeCpu.total;
    this.lastNodeCpu = now;
    if (dTotal <= 0) return this.current.cpuUsage || 0;
    return Math.min(100, Math.max(0, Math.round(((dTotal - dIdle) / dTotal) * 100)));
  }

  handleHwLine(line) {
    if (!this.demandActive || this.isStopping) return;
    if (!line || !line.startsWith('HW|')) return;

    const parts = line.split('|');
    // Format: HW|hasMahm|cpuUsage|cpuTemp|gpuUsage|gpuTemp|fps|fpsSrc|fpsApp|gpuName|etwStatus|driverFlag|d3dFs|avgFrameTimeMs|fps1Low|fps01Low[|renderedFps|frameGenActive]
    if (parts.length < 8) return;

    const hasMahm = parts[1] === '1';
    const rawCpuUsage = parseFloat(parts[2]);
    const rawCpuTemp = parseFloat(parts[3]);
    const rawGpuUsage = parseFloat(parts[4]);
    const rawGpuTemp = parseFloat(parts[5]);
    let fps = parseFloat(parts[6]);
    const fpsSource = parts[7] || '';
    const fpsApp = parts[8] || '';
    const parsedGpuName = (parts[9] || '').trim();
    const etwStatus = parts.length >= 11 ? parseInt(parts[10], 10) : -1;
    const d3dFullscreen = parts.length >= 13 ? parts[12] === '1' : false;
    const rawAvgFrameTimeMs = parts.length >= 14 ? parseFloat(parts[13]) : NaN;
    const rawFps1Low = parts.length >= 15 ? parseFloat(parts[14]) : NaN;
    const rawFps01Low = parts.length >= 16 ? parseFloat(parts[15]) : NaN;
    const rawRenderedFps = parts.length >= 17 ? parseFloat(parts[16]) : NaN;
    const rawFgFlag = parts.length >= 18 ? parts[17] === '1' : false;

    const cpuUsage = (Number.isFinite(rawCpuUsage) && rawCpuUsage >= 0)
      ? Math.round(rawCpuUsage)
      : this.sampleNodeCpuUsage();
    const cpuTemp = (Number.isFinite(rawCpuTemp) && rawCpuTemp > 0.5) ? Math.round(rawCpuTemp) : null;
    const validGpuUsage = (Number.isFinite(rawGpuUsage) && rawGpuUsage >= 0) ? Math.round(rawGpuUsage) : null;
    const validGpuTemp = (Number.isFinite(rawGpuTemp) && rawGpuTemp > 0.5) ? Math.round(rawGpuTemp) : null;
    const now = Date.now();

    if (fps > 0) {
      fps = Math.round(fps);
    } else {
      fps = null;
    }

    const avgFrameTimeMs = (fps !== null && Number.isFinite(rawAvgFrameTimeMs) && rawAvgFrameTimeMs > 0)
      ? Number(rawAvgFrameTimeMs.toFixed(2))
      : null;
    const fps1Low = (fps !== null && Number.isFinite(rawFps1Low) && rawFps1Low > 0)
      ? Math.round(rawFps1Low)
      : null;
    const fps01Low = (fps !== null && Number.isFinite(rawFps01Low) && rawFps01Low > 0)
      ? Math.round(rawFps01Low)
      : null;
    const renderedFps = (fps !== null && Number.isFinite(rawRenderedFps) && rawRenderedFps > 0)
      ? Math.round(rawRenderedFps)
      : null;
    const fgInfo = resolveFrameGenInfo({ fps, renderedFps, frameGenActive: rawFgFlag });
    const frameGenActive = fgInfo.isFrameGenActive;

    const fpsAdvisory = (this.overlayActive && fps === null && etwStatus === 5) ? 'needs-admin' : '';
    const cpuTempAdvisory = (cpuTemp === null) ? 'acpi-unavailable' : '';

    const srcParts = [];
    if (cpuTemp !== null) srcParts.push(hasMahm ? 'MAHM' : 'ACPI');
    if (etwStatus === 0) srcParts.push('ETW');
    if (validGpuTemp !== null && !hasMahm) {
      if (/nvidia|geforce|rtx|gtx|quadro|tesla/i.test(parsedGpuName)) {
        srcParts.push('NVML');
      } else if (/amd|radeon|rx\s?\d/i.test(parsedGpuName)) {
        srcParts.push('ADL');
      } else if (/intel|arc|iris|uhd/i.test(parsedGpuName)) {
        srcParts.push('Intel GPU');
      } else {
        srcParts.push('GPU');
      }
    }
    const sourceLabel = srcParts.length > 0 ? srcParts.join(' + ') : 'User-Mode OS';

    this.current = {
      cpuUsage,
      cpuTemp,
      gpuUsage: validGpuUsage !== null ? validGpuUsage : (this.current.gpuUsage || 0),
      gpuTemp: validGpuTemp !== null ? validGpuTemp : this.current.gpuTemp,
      gpuName: parsedGpuName || this.current.gpuName || 'System GPU',
      fps,
      renderedFps,
      frameGenActive,
      fgMultiplier: fgInfo.multiplier,
      fgRatio: fgInfo.ratio,
      fgBadgeText: fgInfo.badgeText,
      avgFrameTimeMs,
      fps1Low,
      fps01Low,
      fpsSource,
      fpsApp,
      etwStatus: Number.isFinite(etwStatus) ? etwStatus : -1,
      driverFree: true,
      d3dFullscreen,
      fpsAdvisory,
      cpuTempAdvisory,
      source: sourceLabel,
      updatedAt: now
    };
    if (fps !== null && fps > 0) {
      const resolvedGpuTemp = validGpuTemp !== null ? validGpuTemp : this.current.gpuTemp;
      const resolvedGpuUsage = validGpuUsage !== null ? validGpuUsage : (this.current.gpuUsage || 0);
      this.recordFrameSample({
        ts: now,
        fps,
        frameTimeMs: avgFrameTimeMs || Number((1000 / fps).toFixed(2)),
        fps1Low,
        fps01Low,
        cpuTemp,
        gpuTemp: resolvedGpuTemp,
        cpuUsage,
        gpuUsage: resolvedGpuUsage,
        throttled: (cpuTemp !== null && cpuTemp >= 92) || (resolvedGpuTemp !== null && resolvedGpuTemp >= 85),
        app: fpsApp || 'Foreground'
      });
    }
    this.emit('stats', this.current);
  }

  recordFrameSample(sample) {
    if (!this.frameSessionSamples) this.frameSessionSamples = [];
    this.frameSessionSamples.push(sample);
    if (this.frameSessionSamples.length > 360) {
      this.frameSessionSamples.splice(0, this.frameSessionSamples.length - 360);
    }
  }

  getFrameTimeSessionSummary() {
    return computeFrameSessionSummary(this.frameSessionSamples || []);
  }

  resetFrameTimeSession() {
    this.frameSessionSamples = [];
    return { reset: true };
  }

  exportFrameTimeCsv() {
    const samples = this.frameSessionSamples || [];
    const header = 'timestamp_iso,app,fps,frame_time_ms,fps_1_low,fps_01_low,cpu_temp_c,gpu_temp_c,cpu_usage_pct,gpu_usage_pct,throttled';
    const rows = samples.map(s => [
      new Date(s.ts || Date.now()).toISOString(),
      sanitizeCsvCell(s.app || ''),
      s.fps ?? '',
      s.frameTimeMs ?? '',
      s.fps1Low ?? '',
      s.fps01Low ?? '',
      s.cpuTemp ?? '',
      s.gpuTemp ?? '',
      s.cpuUsage ?? '',
      s.gpuUsage ?? '',
      s.throttled ? '1' : '0'
    ].join(','));
    return [header, ...rows].join('\n');
  }

  start() {
    this.setDemand(true);
  }

  /**
   * Pause/resume telemetry dynamically based on UI or Overlay visibility so background Tray mode uses 0% CPU.
   */
  setDemand(active) {
    const needed = Boolean(active);
    this.demandActive = needed;
    if (this.isStopping) return;
    telemetryService.setHwDemand(needed);
    telemetryService.setFpsDemand(needed && this.overlayActive);
  }

  /**
   * Enable or disable native Windows ETW FPS trace strictly when Stats Overlay is visible.
   */
  setOverlayActive(active) {
    this.overlayActive = Boolean(active);
    if (this.isStopping) return;
    telemetryService.setIntervalMs(this.overlayActive ? 1000 : 1500);
    telemetryService.setFpsDemand(this.demandActive && this.overlayActive);
  }

  async ensureStandalonePrerequisites() {
    return await telemetryService.ensureStandalonePrerequisites();
  }

  getLatest() {
    return this.current;
  }

  stop() {
    this.isStopping = true;
    this.demandActive = false;
    this.overlayActive = false;
    if (typeof telemetryService.removeListener === 'function') {
      telemetryService.removeListener('hw', this._onHwLine);
    }
    telemetryService.setHwDemand(false);
    telemetryService.setFpsDemand(false);
  }
}

function computeFrameSessionSummary(samples = []) {
  const valid = (Array.isArray(samples) ? samples : []).filter(s => s && Number(s.frameTimeMs) > 0);
  if (valid.length === 0) {
    return {
      sampleCount: 0,
      appName: '',
      avgFps: 0,
      fps1Low: 0,
      fps01Low: 0,
      avgFrameTimeMs: 0,
      p99FrameTimeMs: 0,
      maxFrameTimeMs: 0,
      stutterCount: 0,
      stutterRatePct: 0,
      peakCpuTemp: null,
      peakGpuTemp: null,
      avgCpuTemp: null,
      avgGpuTemp: null,
      throttleCount: 0,
      hasThermalData: false,
      smoothnessGrade: 'No Session Data',
      samples: []
    };
  }

  const fts = valid.map(s => Number(s.frameTimeMs)).sort((a, b) => a - b);
  const avgFt = fts.reduce((a, b) => a + b, 0) / fts.length;
  const medianFt = fts[Math.floor(fts.length / 2)];
  const p99Ft = fts[Math.min(fts.length - 1, Math.floor(fts.length * 0.99))];
  const p999Ft = fts[Math.min(fts.length - 1, Math.floor(fts.length * 0.999))];
  const maxFt = fts[fts.length - 1];
  const stutterThreshold = Math.max(medianFt * 2.0, medianFt + 12);
  const stutterCount = valid.filter(s => Number(s.frameTimeMs) >= stutterThreshold).length;
  const stutterRatePct = Number(((stutterCount / valid.length) * 100).toFixed(1));
  const avgFps = avgFt > 0 ? Math.round(1000 / avgFt) : 0;
  const fps1Low = p99Ft > 0 ? Math.round(1000 / p99Ft) : 0;
  const fps01Low = p999Ft > 0 ? Math.round(1000 / p999Ft) : 0;

  const cpuTemps = valid.map(s => Number(s.cpuTemp)).filter(v => Number.isFinite(v) && v > 0);
  const gpuTemps = valid.map(s => Number(s.gpuTemp)).filter(v => Number.isFinite(v) && v > 0);
  const peakCpuTemp = cpuTemps.length > 0 ? Math.round(Math.max(...cpuTemps)) : null;
  const peakGpuTemp = gpuTemps.length > 0 ? Math.round(Math.max(...gpuTemps)) : null;
  const avgCpuTemp = cpuTemps.length > 0 ? Math.round(cpuTemps.reduce((a, b) => a + b, 0) / cpuTemps.length) : null;
  const avgGpuTemp = gpuTemps.length > 0 ? Math.round(gpuTemps.reduce((a, b) => a + b, 0) / gpuTemps.length) : null;
  const throttleCount = valid.filter(s => Boolean(s.throttled) || Number(s.cpuTemp) >= 92 || Number(s.gpuTemp) >= 85).length;

  const smoothnessGrade = stutterRatePct <= 0.5 ? 'Silky Smooth'
    : stutterRatePct <= 2.5 ? 'Good Pacing'
    : stutterRatePct <= 6.0 ? 'Occasional Stutters'
    : 'Heavy Hitching';

  return {
    sampleCount: valid.length,
    appName: valid[valid.length - 1].app || 'Foreground Session',
    avgFps,
    fps1Low,
    fps01Low,
    avgFrameTimeMs: Number(avgFt.toFixed(2)),
    p99FrameTimeMs: Number(p99Ft.toFixed(2)),
    maxFrameTimeMs: Number(maxFt.toFixed(2)),
    stutterCount,
    stutterRatePct,
    peakCpuTemp,
    peakGpuTemp,
    avgCpuTemp,
    avgGpuTemp,
    throttleCount,
    hasThermalData: cpuTemps.length > 0 || gpuTemps.length > 0,
    smoothnessGrade,
    samples: valid.slice(-120)
  };
}

module.exports = new LiveHardwareMonitor();
module.exports.LiveHardwareMonitor = LiveHardwareMonitor;
module.exports.FrameTimeRingBuffer = FrameTimeRingBuffer;
module.exports.computeFrameTimeMetrics = computeFrameTimeMetrics;
module.exports.computeFrameSessionSummary = computeFrameSessionSummary;
module.exports.sanitizeCsvCell = sanitizeCsvCell;
module.exports.FRAMETIME_BUFFER_CAP = FRAMETIME_BUFFER_CAP;
module.exports.FRAMETIME_MIN_LOW_SAMPLES = FRAMETIME_MIN_LOW_SAMPLES;
module.exports.FRAMETIME_MAX_GAP_MS = FRAMETIME_MAX_GAP_MS;
