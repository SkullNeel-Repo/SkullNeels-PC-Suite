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

test('Unified HUD: overlay.html strict CSP, logo watermark, frosted glass blur, and redundant draft files removed', () => {
  const html = fs.readFileSync(path.join(ROOT, 'electron', 'overlay.html'), 'utf8');
  assert.ok(html.includes('Content-Security-Policy'), 'overlay.html must keep strict CSP');
  assert.ok(/backdrop-filter:\s*blur\(/i.test(html), 'overlay.html must use frosted glass backdrop-filter blur');
  assert.ok(/-webkit-backdrop-filter:\s*blur\(/i.test(html), 'overlay.html must include -webkit-backdrop-filter blur');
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

  // Compact-only refinement: Logo + game name + FPS + FG + CPU/GPU usage & temps + ping; no green dot, ms, or 1%
  const compactMatch = html.match(/id="compactView"[\s\S]*?<\/div>/);
  assert.ok(compactMatch, 'overlay.html must define compactView');
  const compactHtml = compactMatch[0];
  assert.ok(!compactHtml.includes('cLiveDot') && !compactHtml.includes('enigma-dot'), 'Compact must not include green dot');
  assert.ok(!compactHtml.includes('cFt') && !compactHtml.includes('c1Low'), 'Compact must not include ms or 1% low');
  assert.ok(compactHtml.includes('cCpu') && compactHtml.includes('cCpuTemp') && compactHtml.includes('cGpu') && compactHtml.includes('cGpuTemp'), 'Compact must show CPU/GPU usage and temps');
  assert.ok(compactHtml.includes('cFgBadge') && compactHtml.includes('cPingWrap'), 'Compact must keep conditional FG badge and game ping');
  // Green dot must be removed from ALL three modes (Compact, Important, Detailed)
  assert.ok(!html.includes('enigma-dot'), 'overlay.html must not include green dot in any mode');
  // No internal labels (ETW, Flip, 0-HOOK, 0-Hook, Present) in any HUD view
  assert.ok(!/\bETW\b|0-HOOK|0-Hook|\bFlip\b|\bPresent\b/i.test(html), 'overlay.html must not display internal labels');
  assert.ok(!/\bETW\b|0-HOOK|0-Hook|\bFlip\b|\bPresent\b/i.test(rendererSrc), 'overlay-renderer.js must not display internal labels');
  // Important & Detailed must still retain their ms / 1%
  assert.ok(html.includes('id="i1Low"') && html.includes('id="d1Low"'));

  assert.equal(typeof overlayMod.createOverlayController, 'function');
  assert.equal(typeof overlayMod.updateOverlayMode, 'function');
  assert.equal(typeof overlayMod.updateOverlayScale, 'function');
  assert.equal(typeof overlayMod.updateOverlayHotkey, 'function');
});

test('Unified HUD: refined zero-hook resolveFrameGenInfo handles delta guard, integer multiplier snap, and dynamic FG', () => {
  assert.deepEqual(deck.resolveFrameGenInfo({}), {
    displayedFps: null,
    renderedFps: null,
    isFrameGenActive: false,
    ratio: null,
    multiplier: null,
    multiplierLabel: '',
    badgeText: ''
  });
  assert.deepEqual(deck.resolveFrameGenInfo({ fps: 144 }), {
    displayedFps: 144,
    renderedFps: 144,
    isFrameGenActive: false,
    ratio: 1,
    multiplier: null,
    multiplierLabel: '',
    badgeText: ''
  });
  // Clean 2x, 3x, 4x integer snaps
  assert.deepEqual(deck.resolveFrameGenInfo({ fps: 120, renderedFps: 60, frameGenActive: true }), {
    displayedFps: 120,
    renderedFps: 60,
    isFrameGenActive: true,
    ratio: 2,
    multiplier: 2,
    multiplierLabel: '2x',
    badgeText: 'FG 2x'
  });
  assert.deepEqual(deck.resolveFrameGenInfo({ fps: 178, renderedFps: 60 }), {
    displayedFps: 178,
    renderedFps: 60,
    isFrameGenActive: true,
    ratio: 2.97,
    multiplier: 3,
    multiplierLabel: '3x',
    badgeText: 'FG 3x'
  });
  assert.deepEqual(deck.resolveFrameGenInfo({ fps: 240, renderedFps: 60 }), {
    displayedFps: 240,
    renderedFps: 60,
    isFrameGenActive: true,
    ratio: 4,
    multiplier: 4,
    multiplierLabel: '4x',
    badgeText: 'FG 4x'
  });
  // Dynamic / fractional ratio (e.g. 1.60x) triggers FG badge without misleading integer multiplier
  assert.deepEqual(deck.resolveFrameGenInfo({ fps: 96, renderedFps: 60 }), {
    displayedFps: 96,
    renderedFps: 60,
    isFrameGenActive: true,
    ratio: 1.6,
    multiplier: null,
    multiplierLabel: '',
    badgeText: 'FG'
  });
  // Low-FPS jitter (22 vs 16 = 1.375x but delta only 6 FPS < 8) must NOT falsely trigger FG
  assert.equal(deck.resolveFrameGenInfo({ fps: 22, renderedFps: 16 }).isFrameGenActive, false);
  // Minor high-FPS jitter (120 vs 100 = 1.20x < 1.30x) must NOT falsely trigger FG
  assert.equal(deck.resolveFrameGenInfo({ fps: 120, renderedFps: 100 }).isFrameGenActive, false);

  // Zero vendor branding claims (no hardcoded DLSS 4x)
  const html = fs.readFileSync(path.join(ROOT, 'electron', 'overlay.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(ROOT, 'electron', 'overlay-renderer.js'), 'utf8');
  const gallery = fs.readFileSync(path.join(ROOT, 'src', 'components', 'gaming', 'HudStyleGallery.jsx'), 'utf8');
  assert.ok(html.includes('cFgBadge') && html.includes('iFgBadge') && html.includes('dFgBadge'));
  assert.ok(renderer.includes('badgeText') && renderer.includes('rendered FPS'));
  assert.ok(!gallery.includes('Simulated Game Frame'), 'Simulated game frame preview stage should be removed');
  assert.ok(!/DLSS\s*\dx/i.test(html) && !/DLSS\s*\dx/i.test(gallery));
});

test('Auto-Switch: non-blocking transition queue reverts on mid-apply game exit and recovers orphaned baseline', async () => {
  const gameProfiles = require('../electron/engines/game-profiles');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-autoswitch-q-'));
  try {
    const profileA = gameProfiles.normalizeGameProfile({
      id: 'p-a',
      name: 'Cyberpunk 2077',
      processName: 'Cyberpunk2077.exe',
      powerPlan: 'ultimate_performance',
      gamingUltraMode: true,
      enabled: true
    });
    const profileB = gameProfiles.normalizeGameProfile({
      id: 'p-b',
      name: 'Counter-Strike 2',
      processName: 'cs2.exe',
      powerPlan: 'high_performance',
      gamingUltraMode: true,
      enabled: true
    });
    gameProfiles.saveGameProfiles([profileA, profileB], tmpDir);

    let resolveApplyA = null;
    const events = [];
    const watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: tmpDir,
      enableBackgroundPolling: false,
      exitDebounceTicks: 1,
      onApplyProfile: (p) => {
        events.push(`apply:${p.id}`);
        if (p.id === 'p-a' && !resolveApplyA) {
          return new Promise((res) => {
            resolveApplyA = () => res({ applied: ['Gaming Ultra Mode: ON'], baseline: { gamingUltraActive: false, previousSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e' } });
          });
        }
        return Promise.resolve({ applied: ['OK'], baseline: { gamingUltraActive: false, previousSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e' } });
      },
      onRevertProfile: (p, baseline, reason) => {
        events.push(`revert:${p.id}:${reason}`);
        return Promise.resolve({ reverted: true });
      }
    });

    // 1. Start applying A (slow PowerShell), immediately exit game -> revert MUST NOT be dropped
    const applyPromise = watcher.engageProfileManually('p-a');
    await watcher.revertActiveSession('game-exited');
    resolveApplyA();
    await applyPromise;
    // Allow queued drain microtasks to complete
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(events, ['apply:p-a', 'revert:p-a:game-exited']);
    assert.equal(watcher.getStatus().activeProfile, null);
    assert.equal(fs.existsSync(path.join(tmpDir, 'active_game_baseline.json')), false);

    // 2. Crash recovery restores orphaned baseline and deletes active_game_baseline.json
    const orphanPath = path.join(tmpDir, 'active_game_baseline.json');
    fs.writeFileSync(orphanPath, JSON.stringify({
      profile: { id: 'p-orphan', name: 'Elden Ring', processName: 'eldenring.exe' },
      baseline: { gamingUltraActive: false, previousSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e' },
      savedAt: new Date().toISOString()
    }));
    const rec = await watcher.recoverOrphanedSession();
    assert.equal(rec.recovered, true);
    assert.equal(events.includes('revert:p-orphan:crash-recovery'), true);
    assert.equal(fs.existsSync(orphanPath), false);

    watcher.destroy();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Static checks: non-blocking WSearch flags, bounded timeout, and unified statsHudMode preservation
  const watcherSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'game-profiles.js'), 'utf8');
  assert.match(watcherSrc, /transitionTimeoutMs/);
  assert.match(watcherSrc, /runWithTimeout\(onApplyProfile\(profile\)/);
  assert.match(watcherSrc, /runWithTimeout\(onRevertProfile\(/);

  const routesSrc = fs.readFileSync(path.join(ROOT, 'electron', 'ipc-extended-routes.js'), 'utf8');
  assert.match(routesSrc, /Promise\.allSettled/);
  assert.match(routesSrc, /baseline\.statsHudMode/);
  assert.match(routesSrc, /const restoredMode = baseline\.statsHudMode/);
  assert.match(routesSrc, /recoverOrphanedSession/);
  assert.doesNotMatch(routesSrc, /getGamingUltraModeStatus\(\{\s*forceRefresh:\s*true\s*\}\)/);

  const optSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'optimizer.js'), 'utf8');
  assert.match(optSrc, /Stop-Service -Name "WSearch" -Force -NoWait/);
  assert.match(optSrc, /sc\.exe start WSearch/);
});

test('Unified HUD: Detailed system status formatters output plain English without hex codewords or GUIDs', () => {
  assert.equal(deck.formatPowerPlanLabel('ultimate_performance'), 'Ultimate Performance');
  assert.equal(deck.formatPowerPlanLabel('high_performance'), 'High Performance');
  assert.equal(deck.formatPowerPlanLabel('SCHEME_MIN'), 'High Performance');
  assert.equal(deck.formatPowerPlanLabel('SCHEME_MAX'), 'Power Saver');
  assert.equal(deck.formatPowerPlanLabel('balanced'), 'Balanced');
  assert.equal(deck.formatPowerPlanLabel('e9a42b02-d5df-448d-aa00-03f14749eb61'), 'Ultimate Performance');
  assert.equal(deck.formatPowerPlanLabel('8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'), 'High Performance');
  assert.equal(deck.formatPowerPlanLabel('381b4222-f694-41f0-9685-ff5bb260df2e'), 'Balanced');
  assert.equal(deck.formatPowerPlanLabel('Ultimate Performance (e9a42b02-d5df-448d-aa00-03f14749eb61)'), 'Ultimate Performance');
  assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}/i.test(deck.formatPowerPlanLabel('Custom Plan (11111111-2222-3333-4444-555555555555)')));

  assert.equal(deck.formatPriorityLabel(38), 'High Foreground');
  assert.equal(deck.formatPriorityLabel('0x26'), 'High Foreground');
  assert.equal(deck.formatPriorityLabel('Win32PrioritySeparation=0x26'), 'High Foreground');
  assert.equal(deck.formatPriorityLabel('high_foreground'), 'High Foreground');
  assert.equal(deck.formatPriorityLabel(2), 'Balanced');
  assert.equal(deck.formatPriorityLabel('0x02'), 'Balanced');
  assert.equal(deck.formatPriorityLabel('0x16'), 'Custom');
  assert.ok(!/0x/i.test(deck.formatPriorityLabel('0x26')));
  assert.ok(!/0x/i.test(deck.formatPriorityLabel('0x16')));
  assert.ok(!/Win32Priority/i.test(deck.formatPriorityLabel('Win32PrioritySeparation=0x26')));

  assert.equal(deck.formatGamingUltraLabel(true), 'Active');
  assert.equal(deck.formatGamingUltraLabel({ active: true }), 'Active');
  assert.equal(deck.formatGamingUltraLabel({ active: false, verifiedCount: 3, totalChecks: 6 }), 'Partial');
  assert.equal(deck.formatGamingUltraLabel({ active: false, verifiedCount: 0, totalChecks: 6 }), 'Off');
  assert.equal(deck.formatGamingUltraLabel(false), 'Off');

  assert.ok(!/ETW/i.test(deck.analyzeHudBottleneck({ fpsAdvisory: 'needs-admin' }).headline));

  const html = fs.readFileSync(path.join(ROOT, 'electron', 'overlay.html'), 'utf8');
  const detHtml = html.slice(html.indexOf('id="detailedView"'));
  assert.ok(detHtml.includes('id="dPowerPlan"') && detHtml.includes('id="dPriority"') && detHtml.includes('id="dUltraStatus"'));
  const compactHtml = html.match(/id="compactView"[\s\S]*?<\/div>/)[0];
  assert.ok(!compactHtml.includes('dPowerPlan') && !compactHtml.includes('Power Plan'));
});

test('Game Profiles & Ultra Mode: hudMode normalization and zero raw hex/registry codewords in UI', () => {
  const gameProfiles = require('../electron/engines/game-profiles');
  for (const mode of ['default', 'compact', 'important', 'detailed', 'off']) {
    const norm = gameProfiles.normalizeGameProfile({ id: `p-${mode}`, name: 'Test Game', processName: 'test.exe', hudMode: mode });
    assert.equal(norm.hudMode, mode);
  }
  const normInvalid = gameProfiles.normalizeGameProfile({ id: 'p-bad', name: 'Bad', processName: 'bad.exe', hudMode: 'ultra-mega' });
  assert.equal(normInvalid.hudMode, 'default');
  const normOff = gameProfiles.normalizeGameProfile({ id: 'p-off', name: 'Off', processName: 'off.exe', hudMode: 'off', autoShowHud: true });
  assert.equal(normOff.autoShowHud, false);

  const profilesUi = fs.readFileSync(path.join(ROOT, 'src', 'components', 'optimizer', 'GameProfilesPanel.jsx'), 'utf8');
  assert.ok(!/0x26/i.test(profilesUi), 'GameProfilesPanel must not display raw 0x26 hex');
  assert.ok(!/Win32PrioritySeparation/i.test(profilesUi), 'GameProfilesPanel must not display Win32PrioritySeparation');
  assert.ok(profilesUi.includes('gp-hud-mode'), 'GameProfilesPanel must include HUD Mode selector');

  const ultraUi = fs.readFileSync(path.join(ROOT, 'src', 'components', 'optimizer', 'GamingUltraModePanel.jsx'), 'utf8');
  const ultraWithoutSanitizer = ultraUi.replace(/const plainSystemText\s*=[\s\S]*?\n\};/, '');
  assert.ok(!/0x26/i.test(ultraWithoutSanitizer), 'GamingUltraModePanel UI must not display raw 0x26 hex');
  assert.ok(!/0x02/i.test(ultraWithoutSanitizer), 'GamingUltraModePanel UI must not display raw 0x02 hex');
  assert.ok(!/0xFFFFFFFF/i.test(ultraWithoutSanitizer), 'GamingUltraModePanel UI must not display raw 0xFFFFFFFF hex');
  assert.ok(!/Win32PrioritySeparation/i.test(ultraWithoutSanitizer), 'GamingUltraModePanel UI must not display Win32PrioritySeparation');
});

test('HUD Alignment & Anti-Crop: corner payload, flex anchoring, no zoom double-scale, and ResizeObserver', () => {
  const overlayJs = fs.readFileSync(path.join(ROOT, 'electron', 'overlay.js'), 'utf8');
  const overlayHtml = fs.readFileSync(path.join(ROOT, 'electron', 'overlay.html'), 'utf8');
  const rendererJs = fs.readFileSync(path.join(ROOT, 'electron', 'overlay-renderer.js'), 'utf8');

  assert.ok(overlayJs.includes('corner: activeCorner'), 'overlay.js must include corner in HUD payload');
  assert.ok(overlayHtml.includes('body[data-corner$="-center"]'), 'overlay.html must center HUD horizontally on *-center anchors');
  assert.ok(overlayHtml.includes('body[data-corner$="-right"]'), 'overlay.html must right-align HUD on *-right anchors');
  assert.ok(overlayHtml.includes('body[data-corner^="middle-"]'), 'overlay.html must vertically center HUD on middle-* anchors');
  assert.ok(overlayHtml.includes('body[data-corner^="bottom-"]'), 'overlay.html must bottom-align HUD on bottom-* anchors');
  assert.ok(overlayHtml.includes('flex-shrink: 0;'), '.deck-root must not shrink inside flex body');

  assert.ok(rendererJs.includes('document.body.dataset.corner = payload.corner'), 'overlay-renderer.js must mirror corner onto body dataset');
  assert.ok(!rendererJs.includes('rect.width * _scale'), 'overlay-renderer.js must not double-multiply zoomed rect.width by _scale');
  assert.ok(!rendererJs.includes('rect.height * _scale'), 'overlay-renderer.js must not double-multiply zoomed rect.height by _scale');
  assert.ok(rendererJs.includes('ResizeObserver'), 'overlay-renderer.js must observe #deckRoot size changes to prevent cropping');
});

test('Global HUD Cycle Hotkey: preserves previous hotkey on conflict, logs transitions, and re-verifies on wake', () => {
  const mainJs = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  assert.ok(mainJs.includes('const previousHotkey = registeredHudHotkey;'), 'registerHudToggleHotkey must preserve previous hotkey before rebinding');
  assert.ok(mainJs.includes('if (previousHotkey && previousHotkey !== validation.hotkey)'), 'registerHudToggleHotkey must restore previous hotkey if new registration fails');
  assert.ok(mainJs.includes("suiteLogger.info('hud-hotkey', `Cycled HUD mode:"), 'cycleStatsOverlayMode must log mode transitions');
  assert.ok(mainJs.includes('!globalShortcut.isRegistered(targetKey)'), 'handlePowerWake must re-register global hotkey if dropped on sleep/lock');
});


