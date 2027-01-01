/**
 * Dedicated Lightweight Hidden Audio-Only BrowserWindow Host (100% user-mode, sandboxed).
 *
 * Isolates real-time AudioWorklet + setSinkId virtual-bridge streaming from the heavy
 * React/Tailwind/3D/Canvas mainWindow so mainWindow can keep `backgroundThrottling: true`
 * and fully hibernate in the system tray (~0% GPU, <= 3% CPU target while audio stays live).
 */

const fs = require('fs');
const path = require('path');
const { BrowserWindow, ipcMain } = require('electron');
const telemetryService = require('./engines/telemetry-service');

function createVoiceAudioWindowController({
  onHostEvent,
  getDistDir
} = {}) {
  let hostWin = null;
  let readyPromise = null;
  let resolveReady = null;
  let ipcRegistered = false;
  let lastError = '';
  let loopbackHandle = null;
  let loopbackDeviceId = '';
  let loopbackGen = 0;
  let lastAecEndpointKey = '';
  let awaitingStart = false;

  function stopLoopbackAec() {
    loopbackGen += 1;
    if (loopbackHandle) {
      try { loopbackHandle.stop?.(); } catch {}
      loopbackHandle = null;
      loopbackDeviceId = '';
    }
  }

  async function syncLoopbackAec(enabled, deviceId = '') {
    const cleanId = typeof deviceId === 'string' ? deviceId.trim().slice(0, 260) : '';
    if (!enabled || !hostWin || hostWin.isDestroyed()) {
      stopLoopbackAec();
      return;
    }
    if (loopbackHandle && loopbackDeviceId === cleanId) return;
    stopLoopbackAec();
    const myGen = loopbackGen;
    try {
      const res = await telemetryService.createAudioLoopbackStreamer({
        deviceId: cleanId,
        onFrame: (pcm) => {
          if (myGen !== loopbackGen || !hostWin || hostWin.isDestroyed()) {
            if (myGen === loopbackGen) stopLoopbackAec();
            return;
          }
          try { hostWin.webContents.send('voice-host:aecRef', pcm); } catch {}
        },
        onStatus: (st) => {
          if (myGen !== loopbackGen) return;
          const nextKey = st?.ok && st?.active
            ? `${st.deviceName || ''}|${st.commDeviceName || ''}`
            : '';
          if (nextKey && lastAecEndpointKey && nextKey !== lastAecEndpointKey && hostWin && !hostWin.isDestroyed()) {
            try { hostWin.webContents.send('voice-host:command', { type: 'aec_reset_lag' }); } catch {}
          }
          if (nextKey) lastAecEndpointKey = nextKey;
          if (typeof onHostEvent === 'function') {
            onHostEvent({ type: 'aec_status', ...st });
          }
        },
        onExit: () => {
          if (myGen !== loopbackGen) return;
          loopbackHandle = null;
          loopbackDeviceId = '';
          lastAecEndpointKey = '';
        }
      });
      if (myGen !== loopbackGen || !hostWin || hostWin.isDestroyed()) {
        try { res?.stop?.(); } catch {}
        return;
      }
      if (res?.ok) {
        loopbackHandle = res;
        loopbackDeviceId = cleanId;
      } else if (typeof onHostEvent === 'function') {
        onHostEvent({ type: 'aec_status', ok: false, active: false, error: res?.error || 'WASAPI loopback unavailable.' });
      }
    } catch (err) {
      if (myGen !== loopbackGen) return;
      if (typeof onHostEvent === 'function') {
        onHostEvent({ type: 'aec_status', ok: false, active: false, error: err?.message || 'WASAPI loopback failed.' });
      }
    }
  }

  function resolveHostHtmlPath() {
    const distDir = typeof getDistDir === 'function' ? getDistDir() : path.join(__dirname, '..', 'dist');
    const distHtml = path.join(distDir, 'voice-audio-host.html');
    if (fs.existsSync(distHtml)) return distHtml;
    return path.join(__dirname, '..', 'public', 'voice-audio-host.html');
  }

  function registerInternalIpc() {
    if (ipcRegistered) return;
    ipcRegistered = true;

    ipcMain.on('voice-host:event', (event, payload) => {
      if (!hostWin || hostWin.isDestroyed() || event?.sender?.id !== hostWin.webContents?.id) return;
      if (payload && payload.type === 'host_ready' && typeof resolveReady === 'function') {
        const done = resolveReady;
        resolveReady = null;
        done(true);
      }
      if (payload && (payload.type === 'started' || payload.type === 'error')) {
        awaitingStart = false;
      }
      if (payload && payload.type === 'stopped' && (!awaitingStart || payload.crashed)) {
        awaitingStart = false;
        stopLoopbackAec();
      }
      if (typeof onHostEvent === 'function' && payload && typeof payload === 'object') {
        onHostEvent(payload);
      }
    });
  }

  async function ensureHostWindow() {
    registerInternalIpc();
    if (hostWin && !hostWin.isDestroyed()) {
      if (readyPromise) await readyPromise;
      return hostWin;
    }

    readyPromise = new Promise((resolve) => {
      resolveReady = resolve;
    });

    const preloadPath = path.join(__dirname, 'voice-audio-preload.js');
    hostWin = new BrowserWindow({
      width: 1,
      height: 1,
      show: false,
      frame: false,
      skipTaskbar: true,
      focusable: false,
      paintWhenInitiallyHidden: false,
      backgroundColor: '#000000',
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        webgl: false,
        backgroundThrottling: false // ONLY this bare audio-only window stays unthrottled
      }
    });

    hostWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    hostWin.webContents.on('will-navigate', (ev) => {
      ev.preventDefault();
    });
    hostWin.webContents.on('render-process-gone', (_ev, details) => {
      stopLoopbackAec();
      lastError = `Hidden audio host exited (${details?.reason || 'crashed'}).`;
      const prevWin = hostWin;
      hostWin = null;
      readyPromise = null;
      if (typeof resolveReady === 'function') {
        const done = resolveReady;
        resolveReady = null;
        done(false);
      }
      try { if (prevWin && !prevWin.isDestroyed()) prevWin.destroy(); } catch {}
      if (typeof onHostEvent === 'function') {
        onHostEvent({ type: 'error', name: 'HostCrashed', message: lastError });
        onHostEvent({ type: 'stopped', crashed: true });
      }
    });
    hostWin.on('closed', () => {
      stopLoopbackAec();
      hostWin = null;
      readyPromise = null;
      resolveReady = null;
    });

    const htmlPath = resolveHostHtmlPath();
    try {
      await hostWin.loadFile(htmlPath);
    } catch (err) {
      lastError = err?.message || 'Failed to load hidden audio host.';
      if (typeof resolveReady === 'function') {
        const done = resolveReady;
        resolveReady = null;
        done(false);
      }
      throw err;
    }

    let readyTimer = null;
    const ok = await Promise.race([
      readyPromise.then((res) => {
        if (readyTimer) { clearTimeout(readyTimer); readyTimer = null; }
        return res;
      }),
      new Promise((resolve) => {
        readyTimer = setTimeout(() => {
          readyTimer = null;
          resolve(false);
        }, 2500);
      })
    ]);
    if (!ok) {
      lastError = 'Hidden audio host timed out before reporting ready.';
      return null;
    }
    return hostWin;
  }

  async function sendCommand(command) {
    if (!command || typeof command !== 'object') return { ok: false, error: 'Invalid command.' };
    if (command.type === 'start' || command.type === 'loopback') {
      const win = await ensureHostWindow();
      if (!win) {
        return { ok: false, error: lastError || 'Hidden audio host did not report ready.' };
      }
    }
    if (!hostWin || hostWin.isDestroyed()) {
      return { ok: false, error: lastError || 'Hidden audio host is not running.' };
    }
    try {
      if (command.type === 'start') {
        awaitingStart = true;
      } else if (command.type === 'stop') {
        awaitingStart = false;
      }
      hostWin.webContents.send('voice-host:command', command);
      if (command.type === 'start') {
        const cfg = command.config || {};
        const wantAec = Boolean(cfg.loopbackAecOn !== false && cfg.loopbackAecMode !== 'off' && !cfg.bypassAll);
        syncLoopbackAec(wantAec, 'loopbackDeviceId' in cfg ? (cfg.loopbackDeviceId || '') : '');
      } else if (command.type === 'stop') {
        stopLoopbackAec();
      } else if (command.type === 'loopback_aec') {
        const nextDev = 'deviceId' in command ? (command.deviceId || '') : loopbackDeviceId;
        syncLoopbackAec(Boolean(command.enabled && command.mode !== 'off'), nextDev);
      } else if (command.type === 'config' && command.config) {
        const cfg = command.config;
        if ('loopbackAecOn' in cfg || 'loopbackAecMode' in cfg || 'loopbackDeviceId' in cfg || 'bypassAll' in cfg) {
          const wantAec = Boolean(cfg.loopbackAecOn !== false && cfg.loopbackAecMode !== 'off' && !cfg.bypassAll);
          const nextDev = 'loopbackDeviceId' in cfg ? (cfg.loopbackDeviceId || '') : loopbackDeviceId;
          syncLoopbackAec(wantAec, nextDev);
        }
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to send command to audio host.' };
    }
  }

  function destroyHostWindow() {
    stopLoopbackAec();
    if (hostWin && !hostWin.isDestroyed()) {
      try { hostWin.destroy(); } catch {}
    }
    hostWin = null;
    readyPromise = null;
    resolveReady = null;
  }

  function getHostPid() {
    try {
      if (hostWin && !hostWin.isDestroyed() && hostWin.webContents && !hostWin.webContents.isDestroyed()) {
        return hostWin.webContents.getOSProcessId();
      }
    } catch {}
    return null;
  }

  function isHostAlive() {
    return Boolean(hostWin && !hostWin.isDestroyed());
  }

  return {
    ensureHostWindow,
    sendCommand,
    destroyHostWindow,
    stopLoopbackAec,
    getHostPid,
    isHostAlive
  };
}

module.exports = {
  createVoiceAudioWindowController
};
