const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const sessionHistory = require('../electron/engines/session-history');
const crashLog = require('../electron/engines/crash-log');
const gameProfiles = require('../electron/engines/game-profiles');
const dnsVerifier = require('../electron/engines/dns-verifier');
const optimizer = require('../electron/engines/optimizer');
const diagnosticsExport = require('../electron/engines/diagnostics-export');
const ipcValidator = require('../electron/ipc-validator');
const { parseDismAnalyzeOutput } = require('../electron/engines/cleaner');
const { parseWingetUpgradeOutput } = require('../electron/engines/winget-updater');
const updaterUtils = require('../electron/engines/updater-utils');

function makeTempDir(prefix = 'sn-phase8-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function rmTempDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {}
}

// ---------------------------------------------------------------------------
// 1. Gaming Session History (opt-in, capped ring, .bak recovery, compare)
// ---------------------------------------------------------------------------
test('session-history defaults disabled, persists opt-in, caps at 100, recovers .bak, compares', () => {
  const dir = makeTempDir('sn-sess-');
  try {
    assert.equal(sessionHistory.isGamingSessionHistoryEnabled({ userDataPath: dir }), false);
    const ignored = sessionHistory.recordGamingSession({ gameName: 'Valorant', avgFps: 300 }, { userDataPath: dir });
    assert.equal(ignored.recorded, false);
    assert.equal(ignored.reason, 'disabled');

    sessionHistory.setGamingSessionHistoryEnabled(true, { userDataPath: dir });
    assert.equal(sessionHistory.isGamingSessionHistoryEnabled({ userDataPath: dir }), true);

    for (let i = 0; i < 115; i++) {
      const res = sessionHistory.recordGamingSession({
        id: `gs-${i}`,
        gameName: i % 2 === 0 ? 'Cyberpunk 2077' : 'CS2',
        profileId: i % 2 === 0 ? 'cp77' : 'cs2',
        durationSec: 600 + i,
        avgFps: 100 + i,
        fps1Low: 70 + i,
        fps01Low: 55 + i,
        peakCpuTempC: 65,
        peakGpuTempC: 72,
        activeProfile: 'Gaming',
        ultraEnabled: i % 2 === 0
      }, { userDataPath: dir });
      assert.equal(res.recorded, true);
    }

    const hist = sessionHistory.getGamingSessionHistory({ userDataPath: dir });
    assert.equal(hist.totalCount, sessionHistory.MAX_SESSION_HISTORY);
    assert.equal(hist.entries[0].id, 'gs-114');

    const cmp = sessionHistory.compareGamingSessions('gs-100', 'gs-114', { userDataPath: dir });
    assert.equal(cmp.ok, true);
    assert.equal(cmp.deltas.avgFps, 14);
    assert.equal(cmp.deltas.fps1Low, 14);
    assert.equal(cmp.deltas.durationSec, 14);

    // Corrupt primary JSON and confirm .bak recovery
    fs.writeFileSync(path.join(dir, sessionHistory.SESSION_HISTORY_FILENAME), '{corrupt', 'utf8');
    const recovered = sessionHistory.getGamingSessionHistory({ userDataPath: dir });
    assert.equal(recovered.recoveredFromBackup, true);
    assert.equal(recovered.totalCount, 100);

    sessionHistory.clearGamingSessionHistory({ userDataPath: dir });
    const afterClear = sessionHistory.getGamingSessionHistory({ userDataPath: dir });
    assert.equal(afterClear.totalCount, 0);
    assert.equal(afterClear.enabled, true);
  } finally {
    rmTempDir(dir);
  }
});

test('game-profiles watcher records gaming session history only when opt-in enabled', async () => {
  const dir = makeTempDir('sn-gp-hist-');
  try {
    const profile = { id: 'test-game', name: 'Test Game', processName: 'testgame.exe', enabled: true, gamingUltra: true };
    gameProfiles.saveGameProfiles([profile], dir);
    const watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: dir,
      enableBackgroundPolling: false,
      onApplyProfile: async () => ({ baseline: { ok: true }, appliedActions: ['gaming_ultra'] }),
      onRevertProfile: async () => ({ reverted: true }),
      minDigestSamples: 0
    });

    // Disabled by default -> zero records
    await watcher.engageProfileManually('test-game');
    await watcher.disengageActiveProfile('manual-stop');
    assert.equal(sessionHistory.getGamingSessionHistory({ userDataPath: dir }).totalCount, 0);

    // Enable opt-in -> records session on revert
    sessionHistory.setGamingSessionHistoryEnabled(true, { userDataPath: dir });
    await watcher.engageProfileManually('test-game');
    await watcher.disengageActiveProfile('manual-stop');
    const hist = sessionHistory.getGamingSessionHistory({ userDataPath: dir });
    assert.equal(hist.totalCount, 1);
    assert.equal(hist.entries[0].gameName, 'Test Game');
    assert.equal(hist.entries[0].ultraEnabled, true);
    watcher.destroy();
  } finally {
    rmTempDir(dir);
  }
});

// ---------------------------------------------------------------------------
// 2. Structured Offline Crash Log & Privacy Redaction
// ---------------------------------------------------------------------------
test('crash-log caps at 50, redacts secrets/paths/emails, strips proto keys, recovers .bak', () => {
  const dir = makeTempDir('sn-crash-');
  try {
    const badMeta = JSON.parse('{"__proto__":{"polluted":true},"apiKey":"sk-secret-123","safe":"ok"}');
    for (let i = 0; i < 60; i++) {
      const res = crashLog.recordCrashEvent({
        source: i % 2 === 0 ? 'main_uncaught' : 'render_process_gone',
        reason: 'crashed',
        exitCode: i === 59 ? -1073741819 : 1,
        message: `Error ${i} for C:\\Users\\AliceSecret\\AppData Bearer abcDEF1234567890 alice@example.com`,
        stack: 'at foo (C:\\Users\\AliceSecret\\index.js:1:1)\npassword=TopSecretValue99',
        meta: badMeta
      }, { userDataPath: dir });
      assert.equal(res.recorded, true);
    }

    assert.equal(({}).polluted, undefined);
    const log = crashLog.getCrashLog({ userDataPath: dir });
    assert.equal(log.totalCount, crashLog.MAX_CRASH_LOG_ENTRIES);
    assert.equal(log.summary.totalCount, 50);
    assert.equal(log.entries[0].exitCode, -1073741819);

    const serialized = JSON.stringify(log.entries);
    assert.ok(!serialized.includes('AliceSecret'));
    assert.ok(!serialized.includes('abcDEF1234567890'));
    assert.ok(!serialized.includes('alice@example.com'));
    assert.ok(!serialized.includes('TopSecretValue99'));
    assert.ok(!serialized.includes('sk-secret-123'));

    // Corrupt primary and verify .bak recovery
    fs.writeFileSync(path.join(dir, crashLog.CRASH_LOG_FILENAME), 'not json', 'utf8');
    const recovered = crashLog.getCrashLog({ userDataPath: dir });
    assert.equal(recovered.recoveredFromBackup, true);
    assert.equal(recovered.totalCount, 50);

    crashLog.clearCrashLog({ userDataPath: dir });
    assert.equal(crashLog.getCrashLog({ userDataPath: dir }).totalCount, 0);
  } finally {
    rmTempDir(dir);
  }
});

// ---------------------------------------------------------------------------
// 3. Network DNS & Route Compare Scorecard
// ---------------------------------------------------------------------------
test('dns-verifier network scorecard caps at 60, filters, compares, clears', () => {
  const dir = makeTempDir('sn-score-');
  try {
    for (let i = 0; i < 70; i++) {
      const r = dnsVerifier.recordNetworkScorecardEntry({
        id: `sc-${i}`,
        adapter: i % 2 === 0 ? 'Ethernet' : 'Wi-Fi',
        dnsPreset: i % 3 === 0 ? 'Cloudflare' : 'Quad9',
        latencyMs: 10 + i,
        jitterMs: 1.5,
        bufferbloatGrade: 'A',
        bufferbloatMs: 4 + i,
        downloadMbps: 500 - i,
        uploadMbps: 200,
        leakVerdict: 'zero_leak'
      }, dir);
      assert.equal(r.recorded, true);
    }
    const all = dnsVerifier.getNetworkScorecard(dir);
    assert.equal(all.length, dnsVerifier.MAX_NETWORK_SCORECARD_ENTRIES);
    assert.equal(all[0].id, 'sc-69');

    const wifiOnly = dnsVerifier.getNetworkScorecard(dir, { adapter: 'Wi-Fi' });
    assert.ok(wifiOnly.length > 0 && wifiOnly.every(e => e.adapter === 'Wi-Fi'));

    const cmp = dnsVerifier.compareNetworkScorecardEntries('sc-60', 'sc-69', dir);
    assert.equal(cmp.ok, true);
    assert.equal(cmp.deltas.latencyMs, 9);
    assert.equal(cmp.deltas.downloadMbps, -9);

    assert.equal(dnsVerifier.clearNetworkScorecard(dir), true);
    assert.equal(dnsVerifier.getNetworkScorecard(dir).length, 0);
  } finally {
    rmTempDir(dir);
  }
});

// ---------------------------------------------------------------------------
// 4. Smart Boot Startup Impact & Debloater Dry-Run Preview
// ---------------------------------------------------------------------------
test('optimizer getBootStartupImpact handles fallback gracefully and parses Event IDs 100-110', async () => {
  const nonWin = await optimizer.getBootStartupImpact({ platform: 'linux' });
  assert.equal(nonWin.available, false);
  assert.deepEqual(nonWin.entries, []);

  const denied = await optimizer.getBootStartupImpact({
    platform: 'win32',
    execFn: async () => JSON.stringify({ __error: 'Access is denied' })
  });
  assert.equal(denied.available, false);
  assert.match(denied.reason, /Administrator/i);

  const ok = await optimizer.getBootStartupImpact({
    platform: 'win32',
    execFn: async () => JSON.stringify([
      { Id: 100, BootTime: '14250', TimeCreated: '2026-01-01T00:00:00.000Z' },
      { Id: 101, FriendlyName: 'Discord', Path: 'C:\\Users\\Me\\Discord.exe', DegradationTime: '1850' },
      { Id: 102, FriendlyName: 'Steam', Path: 'C:\\Program Files\\Steam\\steam.exe', DegradationTime: '3200' }
    ])
  });
  assert.equal(ok.available, true);
  assert.equal(ok.totalBootMs, 14250);
  assert.equal(ok.entries.length, 2);
  assert.equal(ok.entries[0].appName, 'Steam');
  assert.equal(ok.entries[0].bootImpactMs, 3200);
});

test('optimizer previewDebloaterChanges is strictly read-only and extracts actions', () => {
  const preview = optimizer.previewDebloaterChanges(['telemetry', 'bing_search', 'does_not_exist']);
  assert.equal(preview.dryRun, true);
  assert.equal(preview.count, 2);
  assert.deepEqual(preview.unknownIds, ['does_not_exist']);
  const tel = preview.items.find(i => i.id === 'telemetry');
  assert.ok(tel.applyActions.some(a => a.kind === 'set_service' && a.service === 'DiagTrack'));
  const bing = preview.items.find(i => i.id === 'bing_search');
  assert.ok(bing.applyActions.some(a => a.kind === 'set_registry' && a.name === 'DisableSearchBoxSuggestions'));
});

// ---------------------------------------------------------------------------
// 5. Diagnostics Export: Crash Log Summary & Dry-Run Preview Helpers
// ---------------------------------------------------------------------------
test('diagnostics-export includes crashLog summary and provides cleaner/uninstaller preview helpers', async () => {
  const dir = makeTempDir('sn-diag-');
  try {
    crashLog.recordCrashEvent({
      source: 'telemetry_abnormal_exit',
      reason: 'exit',
      exitCode: 42,
      message: 'Helper stopped for C:\\Users\\BobSecret\\bin'
    }, { userDataPath: dir });

    const rep = await diagnosticsExport.generateDiagnosticReport({
      format: 'markdown',
      includePublicIp: false,
      userDataPath: dir,
      isAdmin: false,
      sysStatsData: { platform: 'win32', arch: 'x64', osRelease: '10.0.22631', uptimeHours: '2.0' },
      rigProfileData: { cpu: { name: 'Test CPU', cores: 8, logicalProcessors: 16 }, gpus: [], ram: { totalGB: 32 }, storage: [], chassis: {}, power: {}, motherboard: {}, bios: {} },
      adaptersData: [],
      tweaksData: [],
      gamingStatusData: { active: false },
      startupItemsData: [],
      schedulerStatusData: { exists: false },
      currentDnsData: null,
      lastLeakResult: null,
      customProfiles: [],
      speedtestHistory: [],
      ledgerData: { totalCount: 0, activeCount: 0, reversibleActiveCount: 0, revertedCount: 0 },
      extraDiagnosticContext: 'token=SUPER_SECRET_XYZ email=bob@corp.test https://link-ip.nextdns.io/abc123/secret999'
    });

    assert.equal(rep.success, true);
    assert.equal(rep.report.crashLog.totalCount, 1);
    assert.match(rep.content, /Offline Crash Log Summary/);
    assert.ok(!rep.content.includes('BobSecret'));
    assert.ok(!rep.content.includes('SUPER_SECRET_XYZ'));
    assert.ok(!rep.content.includes('bob@corp.test'));
    assert.ok(!rep.content.includes('secret999'));

    const filtered = diagnosticsExport.filterLargeCleanerDryRunItems([
      { path: 'a.tmp', sizeBytes: 10 * 1024 * 1024 },
      { path: 'big.log', sizeBytes: 120 * 1024 * 1024 },
      { path: 'med.bin', sizeBytes: 55 * 1024 * 1024 }
    ]);
    assert.equal(filtered.totalCount, 2);
    assert.equal(filtered.items[0].path, 'big.log');

    const uninst = diagnosticsExport.formatUninstallerLeftoverReport('DemoApp', [
      { type: 'file', path: 'C:\\Users\\BobSecret\\AppData\\Local\\DemoApp', sizeBytes: 2048, risk: 'safe' }
    ], { format: 'markdown' });
    assert.equal(uninst.success, true);
    assert.ok(!uninst.content.includes('BobSecret'));
  } finally {
    rmTempDir(dir);
  }
});

// ---------------------------------------------------------------------------
// 6. Fuzz: ipc-validator.js
// ---------------------------------------------------------------------------
test('fuzz ipc-validator against proto pollution, smart quotes, UNC, traversal, huge strings, NaN/Inf, null bytes', () => {
  const protoPayload = JSON.parse('{"__proto__":{"x":1},"constructor":{"y":2},"prototype":{"z":3}}');
  assert.equal(ipcValidator.isPlainObject(protoPayload), false);
  assert.equal(({}).x, undefined);

  // Null bytes rejected in strings & paths
  assert.equal(ipcValidator.validateString('hello\0world').valid, false);
  assert.equal(ipcValidator.validateWindowsPath('C:\\Temp\\foo\0bar.txt').valid, false);

  // Traversal & UNC rejected when allowUnc: false
  assert.equal(ipcValidator.validateWindowsPath('\\\\server\\share\\file.exe', { allowUnc: false }).valid, false);
  assert.equal(ipcValidator.validateWindowsPath('C:\\Temp\\..\\Windows\\System32\\cmd.exe').valid, false);

  // Huge payload rejected
  const huge = 'a'.repeat(50000);
  assert.equal(ipcValidator.validateString(huge, { maxLength: 1024 }).valid, false);

  // Unicode smart quotes handled without throwing
  const smartQuotes = '“hello” ‘world’';
  assert.equal(ipcValidator.validateString(smartQuotes, { maxLength: 64 }).valid, true);

  // NaN / Infinity / -Infinity rejected by validatePid
  for (const bad of [NaN, Infinity, -Infinity, -1, 0, 1.5, '123abc', null, undefined]) {
    assert.equal(ipcValidator.validatePid(bad).valid, false);
  }
  assert.equal(ipcValidator.validatePid(1234).valid, true);

  // Channel validator never throws on fuzzed args
  const fuzzArgsList = [
    [protoPayload],
    [huge],
    ['\0\0\0'],
    [NaN, Infinity, -Infinity],
    ['\\\\evil\\share\\payload.exe'],
    ['..\\..\\secret']
  ];
  for (const ch of Object.keys(ipcValidator.CHANNEL_VALIDATORS)) {
    for (const args of fuzzArgsList) {
      assert.doesNotThrow(() => ipcValidator.validateChannelArgs(ch, args));
    }
  }
});

// ---------------------------------------------------------------------------
// 7. Fuzz: parseDismAnalyzeOutput (EN/DE/FR/ES/JP)
// ---------------------------------------------------------------------------
test('fuzz parseDismAnalyzeOutput across EN/DE/FR/ES/JP and garbage inputs', () => {
  const samples = [
    'Component Store Size : 8.42 GB\nActual Size of Component Store : 6.10 GB\nComponent Store Cleanup Recommended : Yes\nNumber of Reclaimable Packages : 3',
    'Größe des Komponentenspeichers : 9,50 GB\nTatsächliche Größe des Komponentenspeichers : 7,25 GB\nBereinigung des Komponentenspeichers empfohlen : Ja\nAnzahl wiederverwendbarer Pakete : 2',
    'Taille du magasin de composants : 12,30 Go\nTaille réelle du magasin de composants : 9,10 Go\nNettoyage du magasin de composants recommandé : Oui\nNombre de packages récupérables : 4',
    'Tamaño del almacén de componentes : 7,80 GB\nTamaño real del almacén de componentes : 5,40 GB\nSe recomienda la limpieza del almacén de componentes : Sí\nNúmero de paquetes recuperables : 1',
    'コンポーネント ストアのサイズ : 10.20 GB\nコンポーネント ストアの実際のサイズ : 8.05 GB\nコンポーネント ストアのクリーンアップを推奨 : はい\n再利用可能なパッケージの数 : 5'
  ];
  for (const s of samples) {
    const parsed = parseDismAnalyzeOutput(s);
    assert.equal(typeof parsed, 'object');
    assert.ok(Number.isFinite(parsed.explorerReportedBytes));
    assert.ok(Number.isFinite(parsed.actualBytes));
    assert.ok(Number.isFinite(parsed.estimatedReclaimableBytes));
  }
  for (const bad of ['', null, undefined, '\0\0\0', '🎲'.repeat(500)]) {
    assert.doesNotThrow(() => parseDismAnalyzeOutput(bad));
  }
});

// ---------------------------------------------------------------------------
// 8. Fuzz: parseWingetUpgradeOutput with CJK/wide chars
// ---------------------------------------------------------------------------
test('fuzz parseWingetUpgradeOutput with CJK/wide chars and malformed tables', () => {
  const sample = [
    'Name                               Id                           Version   Available Source',
    '------------------------------------------------------------------------------------------',
    '日本語アプリテスト                 Vendor.JpApp                 1.0.0     1.2.0     winget',
    '中文软件工具                       Vendor.CnTool                2.1.0     2.2.0     winget',
    '7-Zip 24.08 (x64)                  7zip.7zip                    24.08     24.09     winget',
    '3 upgrades available.'
  ].join('\n');
  const parsed = parseWingetUpgradeOutput(sample);
  assert.ok(Array.isArray(parsed));
  assert.ok(parsed.some(p => p.id === '7zip.7zip'));
  for (const bad of ['', null, undefined, '---', '日本語のみ\nテスト']) {
    assert.doesNotThrow(() => parseWingetUpgradeOutput(bad));
  }
});

// ---------------------------------------------------------------------------
// 9. Fuzz: diagnostics-export redaction
// ---------------------------------------------------------------------------
test('fuzz diagnostics-export sanitizeDiagnosticText never leaks secrets or public IP', () => {
  const secretCases = [
    { raw: 'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.secretpayload.sig', leak: 'secretpayload' },
    { raw: `api_key=${['sk', 'live', '9876543210abcdef'].join('_')}`, leak: '9876543210abcdef' },
    { raw: 'password="MyUltraSecretPassword!"', leak: 'MyUltraSecretPassword' },
    { raw: 'https://link-ip.nextdns.io/abc123/deadbeef99', leak: 'deadbeef99' },
    { raw: 'https://mysecret.dns.nextdns.io/dns-query', leak: 'mysecret' },
    { raw: 'https://custom-doh.example.com/dns-query/privatetoken88', leak: 'privatetoken88' },
    { raw: 'Contact: user.name@private-domain.org', leak: 'private-domain.org' },
    { raw: 'Path: C:\\Users\\SuperSecretUser\\Documents\\foo.txt', leak: 'SuperSecretUser' },
    { raw: 'Public IP: 203.0.113.42', leak: '203.0.113.42', knownPublicIps: ['203.0.113.42'] }
  ];
  for (const c of secretCases) {
    const out = diagnosticsExport.sanitizeDiagnosticText(c.raw, {
      includePublicIp: false,
      knownPublicIps: c.knownPublicIps || []
    });
    assert.ok(!out.includes(c.leak), `Leak detected for "${c.leak}" in "${out}"`);
  }
});

// ---------------------------------------------------------------------------
// 10. Fuzz: updater-utils URL allowlist, SHA-256, and SemVer edge cases
// ---------------------------------------------------------------------------
test('fuzz updater-utils URL allowlist, parseSha256Sums, and SemVer edge cases', () => {
  // URL allowlist
  const badUrls = [
    '',
    null,
    'http://github.com/owner/repo/releases/latest',
    'https://evil.com/github.com/release.exe',
    'https://github.com.evil.com/file.exe',
    'javascript:alert(1)',
    'file:///C:/Windows/cmd.exe',
    'https://user:pass@github.com/a/b'
  ];
  for (const u of badUrls) {
    assert.equal(updaterUtils.isAllowedReleaseUrl(u), false, `Should reject ${u}`);
  }
  assert.equal(
    updaterUtils.isAllowedReleaseUrl('https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.3.2/app.exe'),
    true
  );

  // SHA256SUMS parsing rejects truncated/invalid hashes
  const validHex = 'a'.repeat(64);
  const sums = updaterUtils.parseSha256Sums([
    `${validHex}  SkullNeels-PC-Suite-Setup-2.3.2-x64.exe`,
    `deadbeef  truncated.exe`,
    `not-a-hash  bad.exe`,
    `${'B'.repeat(64)} *app-portable.exe`
  ].join('\n'));
  assert.equal(sums['SkullNeels-PC-Suite-Setup-2.3.2-x64.exe'], validHex);
  assert.equal(sums['app-portable.exe'], 'b'.repeat(64));
  assert.equal(Object.hasOwn(sums, 'truncated.exe'), false);
  assert.equal(Object.hasOwn(sums, 'bad.exe'), false);

  // SemVer edge cases
  assert.deepEqual(updaterUtils.parseSemver('v2.3.2')?.prerelease, []);
  assert.ok(updaterUtils.parseSemver('2.4.0-alpha.1')?.prerelease.length > 0);
  assert.equal(updaterUtils.parseSemver('not-a-version'), null);
  assert.equal(updaterUtils.parseSemver('999.999.999\0'), null);
  assert.equal(updaterUtils.compareSemver('2.3.2', '2.3.3'), -1);
  assert.equal(updaterUtils.compareSemver('2.10.0', '2.9.9'), 1);
  assert.equal(updaterUtils.compareSemver('2.3.2', '2.3.2'), 0);
});
