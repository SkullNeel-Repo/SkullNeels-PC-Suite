const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const deck = require('../electron/hud-telemetry-deck');
const ipcValidator = require('../electron/ipc-validator');
const trayModule = require('../electron/tray');
const overlayMod = require('../electron/overlay');

const ROOT = path.join(__dirname, '..');

test('Unified HUD: single-key cycle follows exact 1->2->3->4->5 order', () => {
  assert.equal(deck.getNextTelemetryDeckMode('off'), 'compact');
  assert.equal(deck.getNextTelemetryDeckMode('compact'), 'important');
  assert.equal(deck.getNextTelemetryDeckMode('important'), 'detailed');
  assert.equal(deck.getNextTelemetryDeckMode('detailed'), 'off');
  assert.equal(deck.getNextTelemetryDeckMode(deck.getNextTelemetryDeckMode('detailed')), 'compact');
});

test('Unified HUD: resolveActiveGameName returns accurate title or blank when idle', () => {
  assert.equal(deck.resolveActiveGameName({ activeGameProfile: 'Ranked CS2' }), 'Ranked CS2');
  assert.equal(deck.resolveActiveGameName({ fpsApp: 'cs2.exe' }), 'Counter-Strike 2');
  assert.equal(deck.resolveActiveGameName({ fpsApp: 'VALORANT-Win64-Shipping.exe' }), 'VALORANT');
  assert.equal(deck.resolveActiveGameName({ fpsApp: 'Cyberpunk2077.exe' }), 'Cyberpunk 2077');
  assert.equal(deck.resolveActiveGameName({ fpsApp: 'gtavi.exe' }), 'GTA VI');
  assert.equal(deck.resolveActiveGameName({ fpsApp: 'MyIndieGame-Win64-Shipping.exe' }), 'MyIndieGame');

  // Non-games / idle must be strictly blank ('')
  assert.equal(deck.resolveActiveGameName({}), '');
  assert.equal(deck.resolveActiveGameName({ fpsApp: 'explorer.exe' }), '');
  assert.equal(deck.resolveActiveGameName({ fpsApp: 'chrome.exe' }), '');
  assert.equal(deck.resolveActiveGameName({ fpsApp: 'dwm.exe' }), '');
  assert.equal(deck.resolveActiveGameName({ fpsApp: 'Discord.exe' }), '');
  assert.equal(deck.resolveActiveGameName({ fpsApp: 'System Telemetry' }), '');
  assert.equal(deck.resolveActiveGameName({ activeGameProfile: 'Default' }), '');
});

test('Unified HUD: resolveGamePingForHud shows ping ONLY for relevant online games with real RTT', () => {
  assert.equal(deck.resolveGamePingForHud({ fpsApp: 'cs2.exe', pingMs: 14.4 }), 14);
  assert.equal(deck.resolveGamePingForHud({ fpsApp: 'VALORANT-Win64-Shipping.exe', pingMs: 32 }), 32);
  // Single-player / offline -> hidden (null)
  assert.equal(deck.resolveGamePingForHud({ fpsApp: 'Cyberpunk2077.exe', pingMs: 14 }), null);
  assert.equal(deck.resolveGamePingForHud({ fpsApp: 'eldenring.exe', pingMs: 22 }), null);
  // Desktop / no game -> hidden (null)
  assert.equal(deck.resolveGamePingForHud({ fpsApp: 'explorer.exe', pingMs: 12 }), null);
  assert.equal(deck.resolveGamePingForHud({ pingMs: 12 }), null);
  // Local/gateway or invalid ping -> hidden (null)
  assert.equal(deck.resolveGamePingForHud({ fpsApp: 'cs2.exe', pingMs: 1, pingScope: 'local' }), null);
  assert.equal(deck.resolveGamePingForHud({ fpsApp: 'cs2.exe', pingMs: 0 }), null);
  assert.equal(deck.resolveGamePingForHud({ fpsApp: 'cs2.exe', pingMs: null }), null);
});

test('Unified HUD: resizable scale clamps 0.75-1.50 and smart color tones are accurate', () => {
  assert.equal(deck.normalizeHudScale(0.5), 0.75);
  assert.equal(deck.normalizeHudScale(1.25), 1.25);
  assert.equal(deck.normalizeHudScale(2.5), 1.5);
  assert.equal(deck.normalizeHudScale('bad', 1.1), 1.1);

  const sz1 = deck.getTelemetryDeckWindowSize('detailed', 1.0);
  const sz15 = deck.getTelemetryDeckWindowSize('detailed', 1.5);
  assert.ok(sz15.width > sz1.width && sz15.height > sz1.height);

  // Dynamic color coding helpers
  assert.equal(deck.getLoadTone(35), 'good');
  assert.equal(deck.getLoadTone(72), 'amber');
  assert.equal(deck.getLoadTone(92), 'danger');
  assert.equal(deck.getFpsTone(165), 'good');
  assert.equal(deck.getFpsTone(90), 'cool');
  assert.equal(deck.getFpsTone(45), 'amber');
  assert.equal(deck.getFpsTone(22), 'danger');
  assert.equal(deck.getFrameTimeTone(6.2), 'good');
  assert.equal(deck.getFrameTimeTone(12.0), 'cool');
  assert.equal(deck.getFrameTimeTone(22.5), 'amber');
  assert.equal(deck.getFrameTimeTone(40.0), 'danger');
  assert.equal(deck.getTempTone(55), 'good');
  assert.equal(deck.getTempTone(76), 'amber');
  assert.equal(deck.getTempTone(89), 'danger');
  assert.equal(deck.getPingTone(18), 'good');
  assert.equal(deck.getPingTone(55), 'amber');
  assert.equal(deck.getPingTone(110), 'danger');
});

test('Unified HUD: IPC validator & tray settings persist mode, scale, customizable hotkey & untouched net HUD', () => {
  assert.equal(ipcValidator.validateChannelArgs('tray:updateSettings', [{ statsHudMode: 'important' }]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('tray:updateSettings', [{ statsHudMode: 'bogus' }]).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('tray:updateSettings', [{ statsHudScale: 1.2 }]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('tray:updateSettings', [{ statsHudScale: 3.0 }]).valid, false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-hud-s20-'));
  try {
    const saved = trayModule.saveSettings(
      {
        statsHudMode: 'detailed',
        statsHudScale: 1.25,
        hudToggleHotkey: 'Ctrl+Shift+H',
        statsHudCorner: 'bottom-right',
        netHudCorner: 'top-center'
      },
      { userDataDir: tmpDir }
    );
    assert.equal(saved.statsHudMode, 'detailed');
    assert.equal(saved.showStatsOverlay, true);
    assert.equal(saved.statsHudScale, 1.25);
    assert.equal(saved.hudToggleHotkey, 'Ctrl+Shift+H');
    assert.equal(saved.statsHudCorner, 'bottom-right');
    assert.equal(saved.netHudCorner, 'top-center');

    // Bare key rejected -> preserves custom Ctrl+Shift+H
    const afterBad = trayModule.saveSettings({ hudToggleHotkey: 'H' }, { userDataDir: tmpDir });
    assert.equal(afterBad.hudToggleHotkey, 'Ctrl+Shift+H');

    // Empty string cleanly disables hotkey
    const afterDisable = trayModule.saveSettings({ hudToggleHotkey: '' }, { userDataDir: tmpDir });
    assert.equal(afterDisable.hudToggleHotkey, '');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Unified HUD: overlay.html strict CSP, logo watermark, zero backdrop-filter, and redundant draft files removed', () => {
  const html = fs.readFileSync(path.join(ROOT, 'electron', 'overlay.html'), 'utf8');
  assert.ok(html.includes('Content-Security-Policy'), 'overlay.html must keep strict CSP');
  assert.ok(!/backdrop-filter/i.test(html), 'overlay.html must have zero DWM backdrop-filter blur');
  assert.ok(html.includes('../public/logo.png'), 'overlay.html must use real app logo watermark');
  assert.ok(html.includes('./overlay-renderer.js'), 'overlay.html must load external renderer script');
  assert.ok(!html.includes('id="dVer"') && !/v2\.2\.3/.test(html), 'overlay.html must not display app version');
  assert.equal(/<script(?![^>]*src=)/i.test(html), false, 'overlay.html must have zero inline scripts');

  const gallerySrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'gaming', 'HudStyleGallery.jsx'), 'utf8');
  assert.ok(!/v2\.2\.3/.test(gallerySrc), 'HudStyleGallery preview must not display app version');

  assert.equal(fs.existsSync(path.join(ROOT, 'electron', 'telemetry-deck.html')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'electron', 'telemetry-deck-renderer.js')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'electron', 'telemetry-deck.js')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'hud-preview.html')), false);

  const rendererSrc = fs.readFileSync(path.join(ROOT, 'electron', 'overlay-renderer.js'), 'utf8');
  assert.ok(!rendererSrc.includes('dVer'), 'renderer must not populate app version');
  assert.ok(rendererSrc.includes('root.style.zoom'), 'renderer must resize via crisp vector zoom');
  assert.ok(rendererSrc.includes('--hud-rail'), 'renderer must update dynamic health accent rail');
  assert.ok(rendererSrc.includes('cPingWrap') && rendererSrc.includes('dPingRow'), 'renderer must gate ping rows');

  assert.equal(typeof overlayMod.createOverlayController, 'function');
  assert.equal(typeof overlayMod.updateOverlayMode, 'function');
  assert.equal(typeof overlayMod.updateOverlayScale, 'function');
  assert.equal(typeof overlayMod.updateOverlayHotkey, 'function');
});
