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
const voiceModels = require('./engines/voice-models');

function createVoiceAudioWindowController({
  getUserDataPath,
  onHostEvent,
  getDistDir
} = {}) {
  let hostWin = null;
  let readyPromise = null;
  let resolveReady = null;
  let ipcRegistered = false;
  let lastError = '';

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
      if (typeof onHostEvent === 'function' && payload && typeof payload === 'object') {
        onHostEvent(payload);
      }
    });

    ipcMain.handle('voice-host:readModelBytes', async (event, modelId) => {
      if (!hostWin || hostWin.isDestroyed() || event?.sender?.id !== hostWin.webContents?.id) {
        return { ok: false, error: 'Unauthorized caller.' };
      }
      const spec = voiceModels.getModelSpec(modelId);
      if (!spec) return { ok: false, error: 'Unknown model ID.' };
      const dir = voiceModels.getVoiceModelsDir(getUserDataPath?.());
      const filePath = path.join(dir, spec.fileName);
      const check = await voiceModels.verifyVoiceModelFile(filePath, spec);
      if (!check.valid) return { ok: false, error: `Model integrity failed (${check.reason}).` };
      try {
        const buf = fs.readFileSync(filePath);
        return { ok: true, modelId: spec.id, fileName: spec.fileName, bytes: buf };
      } catch (err) {
        return { ok: false, error: err?.message || 'Could not read model bytes.' };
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
      backgroundColor: '#000000',
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false // ONLY this bare audio-only window stays unthrottled
      }
    });

    hostWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    hostWin.webContents.on('will-navigate', (ev) => {
      ev.preventDefault();
    });
    hostWin.webContents.on('render-process-gone', (_ev, details) => {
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
      hostWin.webContents.send('voice-host:command', command);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to send command to audio host.' };
    }
  }

  function destroyHostWindow() {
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
    getHostPid,
    isHostAlive
  };
}

module.exports = {
  createVoiceAudioWindowController
};
