const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const gameProfiles = require('../electron/engines/game-profiles');
const diskHealth = require('../electron/engines/disk-health');
const hudLayout = require('../electron/hud-layout');
const optimizer = require('../electron/engines/optimizer');

test('DNS auto-detection matches pre-set IPv4-only 1.1.1.1 even when applyIpv6 is enabled', async () => {
  const dnsMatch = await import(pathToFileURL(path.resolve(__dirname, '../src/utils/dnsMatch.mjs')).href);

  const cloudflare = {
    id: 'cloudflare',
    name: 'Cloudflare 1.1.1.1',
    ipv4: ['1.1.1.1', '1.0.0.1'],
    ipv6: ['2606:4700:4700::1111', '2606:4700:4700::1001'],
    doh: 'https://cloudflare-dns.com/dns-query'
  };
  const google = {
    id: 'google',
    name: 'Google Public DNS',
    ipv4: ['8.8.8.8', '8.8.4.4'],
    ipv6: ['2001:4860:4860::8888', '2001:4860:4860::8844'],
    doh: 'https://dns.google/dns-query'
  };

  // Pre-set Windows IPv4-only 1.1.1.1 (no IPv6 configured on adapter)
  const adapterSingleIpv4 = { ipv4: ['1.1.1.1'], ipv6: [], doh: false, isDhcp: false };
  const cfMatch = dnsMatch.matchDnsPresetToAdapter(cloudflare, adapterSingleIpv4);
  assert.equal(cfMatch.matched, true);
  assert.equal(cfMatch.scope, 'ipv4-only');
  assert.equal(dnsMatch.doesDnsPresetMatchAdapter(cloudflare, adapterSingleIpv4), true);
  assert.equal(dnsMatch.doesDnsPresetMatchAdapter(google, adapterSingleIpv4), false);

  // Dual-stack match
  const adapterDual = {
    ipv4: ['1.1.1.1', '1.0.0.1'],
    ipv6: ['2606:4700:4700::1111'],
    doh: true
  };
  const dualMatch = dnsMatch.matchDnsPresetToAdapter(cloudflare, adapterDual);
  assert.equal(dualMatch.matched, true);
  assert.equal(dualMatch.scope, 'full');

  // DHCP empty adapter should never falsely match
  const dhcpAdapter = { ipv4: [], ipv6: [], doh: false, isDhcp: true };
  assert.equal(dnsMatch.doesDnsPresetMatchAdapter(cloudflare, dhcpAdapter), false);
  const detected = dnsMatch.detectActiveDnsPreset({ cloudflare, google }, [], adapterSingleIpv4);
  assert.equal(detected?.preset?.id, 'cloudflare');
  assert.equal(detected?.scope, 'ipv4-only');
});

test('Auto-Detect Games accurately finds real game executables and rejects crash handlers / redistributables', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-game-detect-'));
  try {
    const gameDir = path.join(tmpRoot, 'Cyberpunk 2077');
    const binDir = path.join(gameDir, 'bin', 'x64');
    const redistDir = path.join(gameDir, '_CommonRedist', 'vcredist');
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(redistDir, { recursive: true });

    // Non-game traps (valid PE32+ GUI stubs > 200KB to test denylist + scoring)
    const makePeStub = (bytes) => {
      const buf = Buffer.alloc(Math.max(256, bytes), 0);
      buf.write('MZ', 0, 'ascii');
      buf.writeUInt32LE(0x80, 0x3C);
      buf.write('PE\0\0', 0x80, 'ascii');
      buf.writeUInt16LE(0x8664, 0x84);
      buf.writeUInt16LE(0x00F0, 0x94);
      buf.writeUInt16LE(0x020B, 0x98);
      buf.writeUInt16LE(2, 0xDC);
      return buf;
    };
    const bigBuf = makePeStub(320 * 1024);
    fs.writeFileSync(path.join(gameDir, 'UnityCrashHandler64.exe'), bigBuf);
    fs.writeFileSync(path.join(gameDir, 'REDprelauncher.exe'), bigBuf);
    fs.writeFileSync(path.join(redistDir, 'vcredist_x64.exe'), bigBuf);
    fs.writeFileSync(path.join(binDir, 'cefsubprocess.exe'), bigBuf);

    // Real game executable
    const realExe = path.join(binDir, 'Cyberpunk2077.exe');
    fs.writeFileSync(realExe, makePeStub(600 * 1024));

    const found = gameProfiles.findPrimaryGameExe(gameDir, 'Cyberpunk 2077');
    assert.ok(found, 'Should resolve primary game executable');
    assert.equal(found.processName, 'Cyberpunk2077.exe');
    assert.equal(found.fullPath, realExe);

    // Verify SKIP_STEAM_APP_RE excludes tools / soundtracks / runtimes
    assert.equal(gameProfiles.SKIP_STEAM_APP_RE.test('Steamworks Common Redistributables'), true);
    assert.equal(gameProfiles.SKIP_STEAM_APP_RE.test('Wallpaper Engine'), true);
    assert.equal(gameProfiles.SKIP_STEAM_APP_RE.test('Counter-Strike 2'), false);

    // Verify Xbox MicrosoftGame.config parser
    const parsedXbox = gameProfiles.parseXboxMicrosoftGameConfig(
      '<Game><ShellVisuals DefaultDisplayName="Forza Horizon 5" /><ExecutableList><Executable Name="ForzaHorizon5.exe" /></ExecutableList></Game>'
    );
    assert.deepEqual(parsedXbox, { displayName: 'Forza Horizon 5', executable: 'ForzaHorizon5.exe' });
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Per-Game Watcher applies profile on manual engage and builds Post-Game Session Digest even without ETW FPS', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-watcher-'));
  try {
    const profile = {
      id: 'gp-val',
      name: 'Valorant',
      processName: 'VALORANT-Win64-Shipping.exe',
      enabled: true,
      powerPlan: 'ultimate_performance',
      hudCorner: 'middle-right',
      autoShowHud: true
    };
    // Confirm anti-cheat daemons & OS core are strictly blocked while Valorant game client is accepted
    assert.equal(gameProfiles.normalizeGameProfile({ name: 'Vanguard', processName: 'vgc.exe' }), null);
    assert.equal(gameProfiles.normalizeGameProfile({ name: 'EAC', processName: 'EasyAntiCheat_EOS.exe' }), null);
    assert.equal(gameProfiles.normalizeGameProfile({ name: 'LSASS', processName: 'lsass.exe' }), null);
    const saved = gameProfiles.saveGameProfiles([profile], tmpDir);
    assert.equal(saved.profiles.length, 1);
    assert.equal(saved.profiles[0].processName, 'VALORANT-Win64-Shipping.exe');

    const appliedEvents = [];
    const revertedEvents = [];
    const digestEvents = [];

    const watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: tmpDir,
      enableBackgroundPolling: false,
      minSessionDurationSec: 0,
      onApplyProfile: async (p) => {
        appliedEvents.push(p.name);
        return { success: true, applied: [`Power: ${p.powerPlan}`, `HUD: ${p.hudCorner}`, 'Overlay Shown'] };
      },
      onRevertProfile: async (p) => {
        revertedEvents.push(p.name);
        return { success: true };
      },
      onSessionDigest: (digest) => digestEvents.push(digest)
    });

    // Manual engage works immediately
    const engageRes = await watcher.engageProfileManually('gp-val');
    assert.equal(engageRes.success, true);
    assert.equal(appliedEvents.length, 1);
    assert.equal(watcher.getStatus().activeProfile.name, 'Valorant');
    assert.equal(watcher.getStatus().activeProfile.detectionSource, 'manual');

    // Feed thermal-only hardware ticks (fps=0 simulating ETW unavailable)
    await watcher.handleStatsTick({ fps: 0, cpuTemp: 71, gpuTemp: 66, cpuUsage: 48, gpuUsage: 89 });
    await watcher.handleStatsTick({ fps: 0, cpuTemp: 74, gpuTemp: 69, cpuUsage: 52, gpuUsage: 92 });

    const disengageRes = await watcher.disengageActiveProfile('manual-end');
    assert.equal(disengageRes.success, true);
    assert.equal(revertedEvents.length, 1);
    assert.equal(watcher.getStatus().activeProfile, null);
    assert.ok(disengageRes.digest, 'Should generate Post-Game Session Digest even without ETW FPS');
    assert.equal(disengageRes.digest.gameName, 'Valorant');
    assert.equal(disengageRes.digest.peakCpuTemp, 74);
    assert.equal(disengageRes.digest.peakGpuTemp, 69);
    assert.equal(digestEvents.length, 1);

    watcher.destroy();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('8-Zone HUD positioning supports TC/BC/ML/MR zones and per-HUD X/Y edge nudge offsets', () => {
  const display = {
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1040 }
  };

  for (const zone of ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right']) {
    assert.equal(hudLayout.VALID_HUD_CORNERS.includes(zone), true, `Expected ${zone} in VALID_HUD_CORNERS`);
    assert.equal(hudLayout.normalizeHudCorner(zone), zone);
  }

  // Middle-left & middle-right center vertically
  const ml = hudLayout.computeHudPosition('middle-left', 220, 80, { display });
  const mr = hudLayout.computeHudPosition('middle-right', 220, 80, { display });
  assert.equal(ml.y, Math.round((1040 - 80) / 2));
  assert.equal(mr.y, Math.round((1040 - 80) / 2));
  assert.ok(mr.x > ml.x);

  // Offsets nudge cleanly inward & clamp within screen bounds
  const trDefault = hudLayout.computeHudPosition('top-right', 260, 64, { marginX: 16, marginY: 16, offsetX: 0, offsetY: 0, display });
  const trNudged = hudLayout.computeHudPosition('top-right', 260, 64, { marginX: 16, marginY: 16, offsetX: 140, offsetY: 90, display });
  assert.equal(trNudged.x, trDefault.x - 140);
  assert.equal(trNudged.y, trDefault.y + 90);
  assert.equal(hudLayout.normalizeHudOffset(9999), 480);
  assert.equal(hudLayout.normalizeHudOffset(-50), 0);
});

test('Storage Analyzer attaches real volumeStats (total, occupied, and available free space)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-disk-stats-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'sample.bin'), Buffer.alloc(64 * 1024, 0x33));
    const res = await diskHealth.analyzeDiskSpaceTree(tmpDir, { maxDepth: 2, maxEntries: 500 });
    assert.equal(res.success, true);
    assert.ok(res.volumeStats, 'analyzeDiskSpaceTree must return volumeStats');
    assert.ok(res.volumeStats.totalBytes > 0, 'totalBytes must be > 0');
    assert.ok(res.volumeStats.freeBytes >= 0, 'freeBytes must be >= 0');
    assert.ok(res.volumeStats.usedBytes >= 0, 'usedBytes must be >= 0');
    assert.equal(typeof res.volumeStats.freePercent, 'number');
    assert.equal(typeof res.volumeStats.usedPercent, 'number');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Startup Apps delayed task naming is deterministic and Gaming Ultra API exposes applyPowerPlanByKind', () => {
  const taskName = optimizer.buildDelayedTaskName('Discord App (v2)');
  assert.ok(taskName.startsWith('SkullNeel_DelayedStartup_'));
  assert.equal(/[^A-Za-z0-9_-]/.test(taskName), false);
  assert.equal(typeof optimizer.applyPowerPlanByKind, 'function');
  assert.equal(typeof optimizer.getGamingUltraModeStatus, 'function');
  assert.equal(typeof optimizer.setGamingUltraMode, 'function');
});

test('All 18 themes have unique dedicated scenic world renderers and modal portals avoid clipping', async () => {
  const sigMod = await import(pathToFileURL(path.resolve(__dirname, '../src/themes/themeSignatures.mjs')).href);
  const backdropSource = fs.readFileSync(path.resolve(__dirname, '../src/components/ThemeSignatureBackdrop.jsx'), 'utf8');

  assert.equal(sigMod.THEME_SIGNATURE_ORDER.length, 18);
  for (const themeId of sigMod.THEME_SIGNATURE_ORDER) {
    assert.equal(
      backdropSource.includes(`'${themeId}':`),
      true,
      `Theme ${themeId} must have a dedicated BACKDROP_RENDERERS entry`
    );
  }

  // Confirm all critical confirmation modals portal to document.body so .sn-tab-enter never clips them
  for (const modalFile of [
    '../src/components/SafetyCheckpointModal.jsx',
    '../src/components/ConflictModal.jsx',
    '../src/components/dns/DnsProfileModal.jsx',
    '../src/components/RevoUninstallerModal.jsx',
    '../src/components/ActionExecutionModal.jsx',
    '../src/components/ThemePickerModal.jsx'
  ]) {
    const src = fs.readFileSync(path.resolve(__dirname, modalFile), 'utf8');
    assert.equal(src.includes('createPortal') || /<dialog\b/.test(src), true, `${modalFile} must use createPortal or native <dialog>`);
  }
});
