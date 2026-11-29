const { EventEmitter } = require('events');
const os = require('os');
const telemetryService = require('./telemetry-service');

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
    // Format: HW|hasMahm|cpuUsage|cpuTemp|gpuUsage|gpuTemp|fps|fpsSrc|fpsApp|gpuName|etwStatus|driverFlag|d3dFs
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

    const fpsAdvisory = (this.overlayActive && fps === null && etwStatus === 5) ? 'needs-admin' : '';
    const cpuTempAdvisory = (cpuTemp === null) ? 'acpi-unavailable' : '';

    const srcParts = [];
    if (cpuTemp !== null) srcParts.push(hasMahm ? 'MAHM' : 'ACPI');
    if (etwStatus === 0) srcParts.push('ETW');
    if (validGpuTemp !== null && !hasMahm) srcParts.push('NVML');
    const sourceLabel = srcParts.length > 0 ? srcParts.join(' + ') : 'User-Mode OS';

    this.current = {
      cpuUsage,
      cpuTemp,
      gpuUsage: validGpuUsage !== null ? validGpuUsage : (this.current.gpuUsage || 0),
      gpuTemp: validGpuTemp !== null ? validGpuTemp : this.current.gpuTemp,
      gpuName: parsedGpuName || this.current.gpuName || 'System GPU',
      fps,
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
    this.emit('stats', this.current);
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
    telemetryService.stop();
  }
}

module.exports = new LiveHardwareMonitor();
