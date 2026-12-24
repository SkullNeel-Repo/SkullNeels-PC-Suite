const { EventEmitter } = require('events');
const telemetryService = require('./telemetry-service');
const { isProtectedProcessName } = require('./anticheat-guard');

const VIRTUAL_DESC_REGEX = /Virtual|Hyper-V|WSL|Loopback|TAP|TUN|Wintun|KM-TEST|Bluetooth/i;

function formatTrafficRate(bytesPerSec) {
  const b = Math.max(0, Number(bytesPerSec) || 0);
  if (b < 1000) {
    const v = String(Math.round(b));
    return { value: v, unit: 'B/s', text: `${v} B/s` };
  }
  if (b < 1e6) {
    const kb = b / 1e3;
    const v = kb < 100 ? kb.toFixed(1) : String(Math.round(kb));
    return { value: v, unit: 'KB/s', text: `${v} KB/s` };
  }
  if (b < 1e9) {
    const mb = b / 1e6;
    const v = mb < 100 ? mb.toFixed(2) : mb.toFixed(1);
    return { value: v, unit: 'MB/s', text: `${v} MB/s` };
  }
  const gb = b / 1e9;
  const v = gb.toFixed(2);
  return { value: v, unit: 'GB/s', text: `${v} GB/s` };
}

function formatDataVolume(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1000) return `${Math.round(b)} B`;
  if (b < 1e6) {
    const kb = b / 1e3;
    return `${kb < 100 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  if (b < 1e9) {
    const mb = b / 1e6;
    return `${mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
  }
  return `${(b / 1e9).toFixed(2)} GB`;
}

function parseAppBwLine(line) {
  if (typeof line !== 'string' || !line.startsWith('APPBW|')) return null;
  const parts = line.split('|');
  if (parts.length < 2) return null;
  const parsedStatus = parseInt(parts[1], 10);
  const etwStatus = Number.isFinite(parsedStatus) ? parsedStatus : -1;
  const rawEntries = parts.slice(2).join('|').trim();
  const processes = [];
  if (rawEntries) {
    const items = rawEntries.split(';');
    for (const item of items) {
      if (!item) continue;
      const fields = item.split(':');
      if (fields.length < 6) continue;
      const pid = parseInt(fields[0], 10);
      const sessionTx = Number(fields[fields.length - 1]);
      const sessionRx = Number(fields[fields.length - 2]);
      const txBps = Number(fields[fields.length - 3]);
      const rxBps = Number(fields[fields.length - 4]);
      const name = fields.slice(1, fields.length - 4).join(':').trim() || `PID ${pid}`;
      if (!Number.isInteger(pid) || pid < 0) continue;
      if (!Number.isFinite(rxBps) || !Number.isFinite(txBps) || !Number.isFinite(sessionRx) || !Number.isFinite(sessionTx)) continue;
      const safeRxBps = Math.max(0, rxBps);
      const safeTxBps = Math.max(0, txBps);
      const safeSessRx = Math.max(0, sessionRx);
      const safeSessTx = Math.max(0, sessionTx);
      const sessionTotal = safeSessRx + safeSessTx;
      const downFmt = formatTrafficRate(safeRxBps);
      const upFmt = formatTrafficRate(safeTxBps);
      const isProtected = pid <= 4 || pid === process.pid || isProtectedProcessName(name);
      processes.push({
        pid,
        name,
        rxBps: safeRxBps,
        txBps: safeTxBps,
        downValue: downFmt.value,
        downUnit: downFmt.unit,
        downFormattedText: downFmt.text,
        upValue: upFmt.value,
        upUnit: upFmt.unit,
        upFormattedText: upFmt.text,
        sessionRx: safeSessRx,
        sessionTx: safeSessTx,
        sessionTotal,
        sessionRxText: formatDataVolume(safeSessRx),
        sessionTxText: formatDataVolume(safeSessTx),
        sessionTotalText: formatDataVolume(sessionTotal),
        protected: isProtected
      });
    }
  }
  return { etwStatus, processes };
}

class LiveBandwidthMonitor extends EventEmitter {
  constructor(options = {}) {
    super();
    this.lastSample = null;
    this.sessionRxBytes = 0;
    this.sessionTxBytes = 0;
    this.current = {
      downBytesPerSec: 0,
      upBytesPerSec: 0,
      downValue: '0',
      downUnit: 'B/s',
      downFormattedText: '0 B/s',
      upValue: '0',
      upUnit: 'B/s',
      upFormattedText: '0 B/s',
      downMBps: 0,
      upMBps: 0,
      downMbps: 0,
      upMbps: 0,
      sessionRxBytes: 0,
      sessionTxBytes: 0,
      sessionTotalBytes: 0,
      sessionRxText: '0 B',
      sessionTxText: '0 B',
      sessionTotalText: '0 B',
      totalRxMB: 0,
      totalTxMB: 0,
      adapterLabel: 'Active NIC',
      updatedAt: 0
    };
    this.isStopping = false;
    this.demandActive = false;
    this.appBwActive = false;
    this.appBwCurrent = {
      etwStatus: -1,
      processes: [],
      updatedAt: 0
    };
    this.lastEmitAt = 0;
    this.watchdogTimer = null;

    this._onBwLine = (line) => this.handleBwLine(line);
    this._onAppBwLine = (line) => this.handleAppBwLine(line);
    if (options.subscribeTelemetry !== false) {
      telemetryService.on('bw', this._onBwLine);
      telemetryService.on('appbw', this._onAppBwLine);
    }
  }

  startStaleWatchdog() {
    if (this.watchdogTimer) return;
    this.watchdogTimer = setInterval(() => {
      if (this.isStopping || (!this.demandActive && !this.appBwActive)) return;
      const now = Date.now();
      if (this.demandActive && this.lastEmitAt > 0 && (now - this.lastEmitAt) > 4500 &&
          (this.current.downBytesPerSec > 0 || this.current.upBytesPerSec > 0)) {
        // Clear stale non-zero rates to 0 B/s and reset baseline so next tick cannot spike
        this.lastSample = null;
        this.current = {
          ...this.current,
          downBytesPerSec: 0,
          upBytesPerSec: 0,
          downValue: '0',
          downUnit: 'B/s',
          downFormattedText: '0 B/s',
          upValue: '0',
          upUnit: 'B/s',
          upFormattedText: '0 B/s',
          downMBps: 0,
          upMBps: 0,
          downMbps: 0,
          upMbps: 0,
          updatedAt: now
        };
        this.emit('traffic', this.current);
      }
      if (this.appBwActive && this.appBwCurrent.updatedAt > 0 && (now - this.appBwCurrent.updatedAt) > 6000 &&
          (this.appBwCurrent.processes.length > 0 || this.appBwCurrent.etwStatus === 0)) {
        this.appBwCurrent = {
          ...this.appBwCurrent,
          processes: [],
          updatedAt: now
        };
        this.emit('appBandwidth', this.appBwCurrent);
      }
    }, 4500);
    if (typeof this.watchdogTimer.unref === 'function') this.watchdogTimer.unref();
  }

  stopStaleWatchdog() {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  handleBwLine(line) {
    if (!this.demandActive || this.isStopping) return;
    if (!line || !line.startsWith('BW|')) return;

    const parts = line.split('|');
    if (parts.length < 4) return;
    const rx = Number(parts[1]);
    const tx = Number(parts[2]);
    const adapterLabel = parts.slice(3).join('|').trim() || 'Active NIC';
    if (!Number.isFinite(rx) || !Number.isFinite(tx) || rx < 0 || tx < 0) return;

    const now = Date.now();
    if (this.lastSample && this.lastSample.adapterLabel !== adapterLabel) {
      // Adapter changed: reset baseline without emitting a counter spike or inflating session totals
      this.lastSample = { rx, tx, ts: now, adapterLabel };
      this.current = {
        ...this.current,
        downBytesPerSec: 0,
        upBytesPerSec: 0,
        downValue: '0',
        downUnit: 'B/s',
        downFormattedText: '0 B/s',
        upValue: '0',
        upUnit: 'B/s',
        upFormattedText: '0 B/s',
        downMBps: 0,
        upMBps: 0,
        downMbps: 0,
        upMbps: 0,
        totalRxMB: Number((rx / 1e6).toFixed(1)),
        totalTxMB: Number((tx / 1e6).toFixed(1)),
        adapterLabel,
        updatedAt: now
      };
      this.lastEmitAt = now;
      this.emit('traffic', this.current);
      return;
    }

    if (this.lastSample && now > this.lastSample.ts) {
      const dtSec = (now - this.lastSample.ts) / 1000;
      const dRx = rx >= this.lastSample.rx ? (rx - this.lastSample.rx) : 0;
      const dTx = tx >= this.lastSample.tx ? (tx - this.lastSample.tx) : 0;

      if (dtSec >= 0.25 && dtSec <= 60) {
        this.sessionRxBytes += dRx;
        this.sessionTxBytes += dTx;
        const sessionTotalBytes = this.sessionRxBytes + this.sessionTxBytes;

        const downBytesPerSec = dRx / dtSec;
        const upBytesPerSec = dTx / dtSec;
        const downFmt = formatTrafficRate(downBytesPerSec);
        const upFmt = formatTrafficRate(upBytesPerSec);

        this.current = {
          downBytesPerSec,
          upBytesPerSec,
          downValue: downFmt.value,
          downUnit: downFmt.unit,
          downFormattedText: downFmt.text,
          upValue: upFmt.value,
          upUnit: upFmt.unit,
          upFormattedText: upFmt.text,
          downMBps: Number((downBytesPerSec / 1e6).toFixed(2)),
          upMBps: Number((upBytesPerSec / 1e6).toFixed(2)),
          downMbps: Number(((downBytesPerSec * 8) / 1e6).toFixed(2)),
          upMbps: Number(((upBytesPerSec * 8) / 1e6).toFixed(2)),
          sessionRxBytes: this.sessionRxBytes,
          sessionTxBytes: this.sessionTxBytes,
          sessionTotalBytes,
          sessionRxText: formatDataVolume(this.sessionRxBytes),
          sessionTxText: formatDataVolume(this.sessionTxBytes),
          sessionTotalText: formatDataVolume(sessionTotalBytes),
          totalRxMB: Number((rx / 1e6).toFixed(1)),
          totalTxMB: Number((tx / 1e6).toFixed(1)),
          adapterLabel,
          updatedAt: now
        };
        this.lastEmitAt = now;
        this.emit('traffic', this.current);
      }
    }
    this.lastSample = { rx, tx, ts: now, adapterLabel };
  }

  start() {
    this.setDemand(true);
  }

  /**
   * Pause/resume NIC polling based on UI or Live Net Traffic overlay visibility so hidden tray mode uses 0% CPU.
   */
  setDemand(active) {
    const needed = Boolean(active);
    this.demandActive = needed;
    if (this.isStopping) return;
    if (!needed) {
      this.lastSample = null;
      if (!this.appBwActive) this.stopStaleWatchdog();
    } else {
      this.startStaleWatchdog();
    }
    telemetryService.setBwDemand(needed);
  }

  getLatest() {
    return this.current;
  }

  handleAppBwLine(line) {
    if (!this.appBwActive || this.isStopping) return;
    const parsed = parseAppBwLine(line);
    if (!parsed) return;
    this.appBwCurrent = {
      etwStatus: parsed.etwStatus,
      processes: parsed.processes,
      updatedAt: Date.now()
    };
    this.emit('appBandwidth', this.appBwCurrent);
  }

  setAppBwDemand(active) {
    const needed = Boolean(active);
    const changed = this.appBwActive !== needed;
    this.appBwActive = needed;
    if (this.isStopping) return;
    if (!needed) {
      this.appBwCurrent = { etwStatus: -1, processes: [], updatedAt: 0 };
      if (!this.demandActive) this.stopStaleWatchdog();
      if (changed) {
        this.emit('appBandwidth', this.appBwCurrent);
      }
    } else {
      this.startStaleWatchdog();
    }
    telemetryService.setAppBwDemand(needed);
  }

  getLatestAppBandwidth() {
    return this.appBwCurrent;
  }

  stop() {
    this.isStopping = true;
    this.demandActive = false;
    this.appBwActive = false;
    this.appBwCurrent = { etwStatus: -1, processes: [], updatedAt: 0 };
    this.lastSample = null;
    this.stopStaleWatchdog();
    if (typeof telemetryService.removeListener === 'function') {
      telemetryService.removeListener('bw', this._onBwLine);
      telemetryService.removeListener('appbw', this._onAppBwLine);
    }
    telemetryService.setBwDemand(false);
    telemetryService.setAppBwDemand(false);
  }
}

module.exports = new LiveBandwidthMonitor();
module.exports.LiveBandwidthMonitor = LiveBandwidthMonitor;
module.exports.VIRTUAL_DESC_REGEX = VIRTUAL_DESC_REGEX;
module.exports.formatTrafficRate = formatTrafficRate;
module.exports.formatDataVolume = formatDataVolume;
module.exports.parseAppBwLine = parseAppBwLine;
