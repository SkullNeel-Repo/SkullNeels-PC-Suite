const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');

const diagnosticsExport = require(path.join(ROOT, 'electron', 'engines', 'diagnostics-export.js'));
const updater = require(path.join(ROOT, 'electron', 'engines', 'updater.js'));
const ipcValidator = require(path.join(ROOT, 'electron', 'ipc-validator.js'));
const trayMod = require(path.join(ROOT, 'electron', 'tray.js'));

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function createMockHttpsRequester(handlerMap) {
  return (reqOpts, onRes) => {
    const urlStr = `${reqOpts.protocol}//${reqOpts.hostname}${reqOpts.path}`;
    const req = new EventEmitter();
    req.destroyed = false;
    req.destroy = (err) => {
      req.destroyed = true;
      if (err) setImmediate(() => req.emit('error', err));
    };
    req.end = () => {
      setImmediate(() => {
        if (req.destroyed) return;
        const entry = handlerMap[urlStr];
        if (!entry) {
          const res = new PassThrough();
          res.statusCode = 404;
          res.headers = {};
          onRes(res);
          res.end('Not Found');
          return;
        }
        if (entry.hang) {
          return; // Intentionally never respond to test timeout
        }
        const res = new PassThrough();
        res.statusCode = entry.statusCode || 200;
        res.headers = entry.headers || {};
        onRes(res);
        if (entry.chunks) {
          for (const ch of entry.chunks) {
            res.write(ch);
          }
          res.end();
        } else {
          res.end(entry.body ?? '');
        }
      });
    };
    return req;
  };
}

test('Stage 8: diagnostics-export.js enforces mandatory privacy redaction and produces clean Markdown & JSON reports', async () => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage8-diag-'));
  try {
    const sampleFixture = {
      format: 'markdown',
      includePublicIp: false,
      userDataPath: userDataDir,
      isAdmin: true,
      appVersion: '1.2.0',
      sysStatsData: {
        platform: 'win32',
        arch: 'x64',
        osRelease: '10.0.26100',
        uptimeHours: '12.5',
        cpuModel: 'AMD Ryzen 7 7800X3D',
        cpuCores: 16,
        totalMemGB: '32.0'
      },
      rigProfileData: {
        cpu: { name: 'AMD Ryzen 7 7800X3D', cores: 8, logicalProcessors: 16, architecture: 'x64' },
        ram: { totalGB: 32, speedMHz: 6000, memoryType: 'DDR5', moduleCount: 2 },
        gpus: [{ name: 'NVIDIA GeForce RTX 4080', vendor: 'NVIDIA', isDiscrete: true, isIntegrated: false, driverVersion: '566.36' }],
        storage: [
          { friendlyName: 'WD Black SN850X', mediaType: 'NVMe', busType: 'NVMe', sizeGB: 1863 },
          { friendlyName: 'Seagate Backup', mediaType: 'HDD', busType: 'SATA', sizeGB: 3726 }
        ],
        chassis: { isLaptop: false, formFactor: 'Desktop' },
        power: { hasBattery: false, onBattery: false, estimatedChargeRemaining: null },
        motherboard: { manufacturer: 'ASUSTeK', product: 'ROG STRIX B650E-F', vendor: 'ASUS' },
        bios: { version: '3024', releaseDate: '2025-02-01' }
      },
      adaptersData: [
        {
          Name: 'Ethernet',
          InterfaceDescription: 'Intel I225-V',
          Status: 'Up',
          MacAddress: 'AA-BB-CC-11-22-33',
          LinkSpeed: '2.5 Gbps',
          DnsIPv4: ['45.90.28.0', '45.90.30.0'],
          DnsIPv6: ['2a07:a8c0::deadb3']
        }
      ],
      currentDnsData: {
        presetName: 'My NextDNS',
        currentPreset: 'nextdns_custom',
        isDhcp: false,
        dohActive: true,
        dohTemplate: 'https://dns.nextdns.io/deadb3',
        ipv4: ['45.90.28.0'],
        ipv6: ['2a07:a8c0::deadb3']
      },
      customProfiles: [
        {
          id: 'p1',
          name: 'Private NextDNS',
          provider: 'NextDNS',
          profileId: 'deadb3',
          doh: 'https://dns.nextdns.io/deadb3',
          linkIpUrl: 'https://link-ip.nextdns.io/deadb3/superSecretToken999'
        }
      ],
      lastLeakResult: {
        leakVerdict: 'SECURE_DOH_VERIFIED',
        protocolName: 'Windows 11 Native DoH (Encrypted)',
        publicIp: '203.0.113.77',
        nextdnsProfile: 'deadb3',
        timestamp: '2026-12-03T02:00:00Z'
      },
      publicIpData: { ip: '203.0.113.77', status: 'success' },
      speedtestHistory: Array.from({ length: 7 }, (_, i) => ({
        timestamp: `2026-12-0${i + 1}T00:00:00Z`,
        providerName: `Server-${i + 1}`,
        downloadMbps: 500 + i,
        uploadMbps: 250 + i,
        pingMs: 8 + i,
        publicIp: '203.0.113.77'
      })),
      tweaksData: [
        { id: 'telemetry', name: 'Disable Telemetry', category: 'Privacy', isApplied: true },
        { id: 'hibernation', name: 'Disable Hibernation', category: 'Storage', isApplied: false }
      ],
      gamingStatusData: { active: true, powerScheme: 'Ultimate Performance' },
      startupItemsData: [
        { Name: 'Discord', Location: 'HKCU', Command: '"C:\\Users\\AliceSmith\\AppData\\Local\\Discord\\Update.exe"' },
        { Name: 'Steam', Location: 'HKCU', Command: '"C:\\Users\\John Doe\\Desktop\\tool.exe"' }
      ],
      schedulerStatusData: { exists: true, state: 'Ready', frequency: 'daily', time: '03:00', runLevel: 'Limited' },
      ledgerData: { totalCount: 4, activeCount: 2, reversibleActiveCount: 2, revertedCount: 2 },
      extraDiagnosticContext: {
        wifiXml: '<MSM><security><sharedKey><keyMaterial>MySuperSecretWifiKey!</keyMaterial></sharedKey></security></MSM>',
        netshOut: 'Key Content            : AnotherWifiSecret88',
        wifiKey: 'DirectFieldSecret',
        bssid: '00:1A:2B:3C:4D:5E',
        traceLine: 'ip=203.0.113.77\nloc=US'
      }
    };

    const mdRes = await diagnosticsExport.generateDiagnosticReport(sampleFixture);
    assert.equal(mdRes.success, true);
    assert.equal(mdRes.format, 'markdown');
    assert.match(mdRes.content, /# SkullNeel's PC Suite — Diagnostic Report/);
    assert.match(mdRes.content, /Anti-Cheat & Integrity Policy Compliance/);
    assert.match(mdRes.content, /AMD Ryzen 7 7800X3D/);
    assert.match(mdRes.content, /NVMe/);
    assert.match(mdRes.content, /HDD/);
    assert.match(mdRes.content, /SECURE_DOH_VERIFIED/);
    assert.match(mdRes.content, /Gaming Ultra Mode:\*\* ENGAGED/);
    assert.match(mdRes.content, /2 active \/ 4 total/);
    assert.equal(mdRes.report.speedtests.length, 5, 'Should include at most the last 5 speedtests');

    // JSON export check
    const jsonRes = await diagnosticsExport.generateDiagnosticReport({ ...sampleFixture, format: 'json' });
    assert.equal(jsonRes.success, true);
    const parsedJson = JSON.parse(jsonRes.content);
    assert.equal(parsedJson.app.version, '1.2.0');
    assert.equal(parsedJson.antiCheatPolicy.userModeOnly, true);
    assert.equal(parsedJson.maintenance.startupCount, 2);

    // Mandatory redactions across BOTH Markdown & JSON
    for (const serialized of [mdRes.content, jsonRes.content]) {
      assert.equal(serialized.includes('MySuperSecretWifiKey!'), false, 'Wi-Fi XML keyMaterial must be stripped');
      assert.equal(serialized.includes('AnotherWifiSecret88'), false, 'Wi-Fi Key Content must be stripped');
      assert.equal(serialized.includes('DirectFieldSecret'), false, 'wifiKey field must be stripped');
      assert.equal(serialized.includes('superSecretToken999'), false, 'NextDNS Linked-IP secret URL must be stripped');
      assert.equal(serialized.includes('deadb3'), false, 'NextDNS profile ID must be stripped');
      assert.equal(serialized.includes('AliceSmith'), false, 'Windows username in C:\\Users\\ must be stripped');
      assert.equal(serialized.includes('John Doe'), false, 'Spaced Windows username in C:\\Users\\ must be stripped');
      assert.equal(serialized.includes('11-22-33'), false, 'Last 3 MAC octets must be stripped');
      assert.equal(serialized.includes('3C:4D:5E'), false, 'Last 3 BSSID octets must be stripped');
      assert.equal(serialized.includes('203.0.113.77'), false, 'Public IP must be stripped unless includePublicIp=true');
    }
    assert.ok(jsonRes.content.includes('C:\\\\Users\\\\<REDACTED>\\\\AppData\\\\Local'));
    assert.ok(mdRes.content.includes('AA-BB-CC-XX-XX-XX'));
    assert.ok(jsonRes.content.includes('00:1A:2B:XX:XX:XX'));

    // Opt-in includePublicIp: true keeps public IP while still redacting everything else
    const optInRes = await diagnosticsExport.generateDiagnosticReport({
      ...sampleFixture,
      format: 'json',
      includePublicIp: true
    });
    assert.equal(optInRes.content.includes('203.0.113.77'), true, 'Public IP should appear when includePublicIp === true');
    assert.equal(optInRes.content.includes('MySuperSecretWifiKey!'), false, 'Wi-Fi keys stay redacted even with includePublicIp');
    assert.equal(optInRes.content.includes('superSecretToken999'), false, 'NextDNS secrets stay redacted even with includePublicIp');
  } finally {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('Stage 8: Command Palette indexes all tabs/subtabs/quick actions and ranks queries deterministically', async () => {
  const paletteUrl = pathToFileURL(path.join(ROOT, 'src', 'utils', 'commandPalette.mjs')).href;
  const { PALETTE_STATIC_ENTRIES, rankPaletteItems } = await import(paletteUrl);

  assert.ok(PALETTE_STATIC_ENTRIES.length >= 25, 'Palette should index all tabs, subtabs, and quick actions');

  const requiredActionIds = [
    'flushRam',
    'quickClean',
    'toggleGameHud',
    'toggleNetHud',
    'toggleGamingUltra',
    'flushDns',
    'runDnsLeakTest',
    'openThemePicker',
    'exportDiagnostics',
    'checkUpdates',
    'revertAllChanges'
  ];
  for (const act of requiredActionIds) {
    assert.ok(
      PALETTE_STATIC_ENTRIES.some(e => e.actionId === act),
      `Missing quick action "${act}" in PALETTE_STATIC_ENTRIES`
    );
  }

  const flushRamTop = rankPaletteItems(PALETTE_STATIC_ENTRIES, 'flush ram')[0];
  assert.equal(flushRamTop.actionId, 'flushRam');

  const winsxsTop = rankPaletteItems(PALETTE_STATIC_ENTRIES, 'winsxs')[0];
  assert.equal(winsxsTop.subTab, 'system');

  const leakTop = rankPaletteItems(PALETTE_STATIC_ENTRIES, 'dns leak')[0];
  assert.equal(leakTop.actionId, 'runDnsLeakTest');

  const revertTop = rankPaletteItems(PALETTE_STATIC_ENTRIES, 'revert all')[0];
  assert.equal(revertTop.actionId, 'revertAllChanges');

  const diagTop = rankPaletteItems(PALETTE_STATIC_ENTRIES, 'export diagnostic')[0];
  assert.equal(diagTop.actionId, 'exportDiagnostics');

  const emptyRank = rankPaletteItems(PALETTE_STATIC_ENTRIES, '');
  assert.equal(emptyRank.length, PALETTE_STATIC_ENTRIES.length);

  // Zero OS hooks for Ctrl+K: strictly DOM keydown in App.jsx + compact button in Header.jsx
  const appJsx = readText('src/App.jsx');
  const headerJsx = readText('src/components/Header.jsx');
  assert.match(appJsx, /window\.addEventListener\(['"]keydown['"]/);
  assert.match(appJsx, /e\.key\?\.\s*toLowerCase\(\)\s*===\s*['"]k['"]/);
  assert.match(headerJsx, /Ctrl\+K/);
});

test('Stage 8: updater.js compareSemver, draft/prerelease rejection, URL allowlist & redirect safety', async () => {
  updater.resetUpdaterStateForTests();

  // Semver comparison
  assert.equal(updater.compareSemver('1.2.1', '1.2.0'), 1);
  assert.equal(updater.compareSemver('v2.0.0', '1.9.9'), 1);
  assert.equal(updater.compareSemver('v1.2.0', '1.2.0'), 0);
  assert.equal(updater.compareSemver('1.2.0', '1.3.0'), -1);
  assert.equal(updater.compareSemver('1.3.0', '1.3.0-beta.1'), 1);
  assert.equal(updater.compareSemver('1.3.0-alpha.1', '1.3.0-beta.1'), -1);

  // Strict HTTPS release host allowlist
  assert.equal(updater.isAllowedReleaseUrl('https://api.github.com/repos/SkullNeel-Repo/SkullNeels-PC-Suite/releases/latest'), true);
  assert.equal(updater.isAllowedReleaseUrl('https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v1.3.0/SkullNeels-PC-Suite-Setup-1.3.0-x64.exe'), true);
  assert.equal(updater.isAllowedReleaseUrl('https://objects.githubusercontent.com/github-production-release-asset/12345'), true);
  assert.equal(updater.isAllowedReleaseUrl('https://release-assets.githubusercontent.com/assets/abc'), true);

  assert.equal(updater.isAllowedReleaseUrl('http://github.com/foo'), false);
  assert.equal(updater.isAllowedReleaseUrl('https://evil.example.com/Setup-x64.exe'), false);
  assert.equal(updater.isAllowedReleaseUrl('https://github.com.evil.com/Setup-x64.exe'), false);
  assert.equal(updater.isAllowedReleaseUrl('https://user:pass@github.com/foo'), false);
  assert.equal(updater.isAllowedReleaseUrl('https://127.0.0.1/latest'), false);
  assert.equal(updater.isAllowedReleaseUrl('file:///C:/Temp/Setup.exe'), false);

  // Reject draft === true
  const draftCheck = await updater.checkForStableUpdate({
    currentVersion: '1.2.0',
    requestImpl: createMockHttpsRequester({
      [updater.RELEASES_LATEST_URL]: {
        body: JSON.stringify({
          tag_name: 'v1.3.0',
          draft: true,
          prerelease: false,
          assets: []
        })
      }
    })
  });
  assert.equal(draftCheck.updateAvailable, false);
  assert.equal(draftCheck.reason, 'rejected_unstable');

  // Reject prerelease === true
  const preCheck = await updater.checkForStableUpdate({
    currentVersion: '1.2.0',
    requestImpl: createMockHttpsRequester({
      [updater.RELEASES_LATEST_URL]: {
        body: JSON.stringify({
          tag_name: 'v1.3.0',
          draft: false,
          prerelease: true,
          assets: []
        })
      }
    })
  });
  assert.equal(preCheck.updateAvailable, false);
  assert.equal(preCheck.reason, 'rejected_unstable');

  // Reject unstable tag suffix even when prerelease flag is false
  const betaTagCheck = await updater.checkForStableUpdate({
    currentVersion: '1.2.0',
    requestImpl: createMockHttpsRequester({
      [updater.RELEASES_LATEST_URL]: {
        body: JSON.stringify({
          tag_name: 'v1.3.0-beta.2',
          draft: false,
          prerelease: false,
          assets: []
        })
      }
    })
  });
  assert.equal(betaTagCheck.updateAvailable, false);
  assert.equal(betaTagCheck.reason, 'rejected_unstable');

  // Accept clean newer stable release and parse Before-Update Changes & Fixes
  const stableCheck = await updater.checkForStableUpdate({
    currentVersion: '1.2.0',
    requestImpl: createMockHttpsRequester({
      [updater.RELEASES_LATEST_URL]: {
        body: JSON.stringify({
          tag_name: 'v1.3.0',
          name: "SkullNeel's PC Suite v1.3.0",
          draft: false,
          prerelease: false,
          body: '## Changes\n- Added Rig Diagnostics\n## Fixes\n- Fixed DNS leak fallback\n',
          assets: [
            {
              name: 'SkullNeels-PC-Suite-Setup-1.3.0-x64.exe',
              browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v1.3.0/SkullNeels-PC-Suite-Setup-1.3.0-x64.exe',
              size: 1024
            },
            {
              name: 'SHA256SUMS.txt',
              browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v1.3.0/SHA256SUMS.txt',
              size: 120
            }
          ]
        })
      }
    })
  });
  assert.equal(stableCheck.success, true);
  assert.equal(stableCheck.updateAvailable, true);
  assert.equal(stableCheck.latestVersion, '1.3.0');
  assert.deepEqual(stableCheck.release.parsedNotes.changes, ['Added Rig Diagnostics']);
  assert.deepEqual(stableCheck.release.parsedNotes.fixes, ['Fixed DNS leak fallback']);

  // Timeout check
  const timeoutCheck = await updater.checkForStableUpdate({
    currentVersion: '1.2.0',
    timeoutMs: 60,
    requestImpl: createMockHttpsRequester({
      [updater.RELEASES_LATEST_URL]: { hang: true }
    })
  });
  assert.equal(timeoutCheck.success, false);
  assert.match(timeoutCheck.error, /timed out/i);

  // Regression: timeout timer must stay ref'd so Node event loop cannot exit before timeout settles
  const childOut = execFileSync(
    process.execPath,
    [
      '-e',
      [
        "const { EventEmitter } = require('node:events');",
        "const updater = require('./electron/engines/updater.js');",
        'let settled = false;',
        'const hangReq = () => { const r = new EventEmitter(); r.destroy = () => {}; r.end = () => {}; return r; };',
        'updater.checkForStableUpdate({ currentVersion: "1.2.0", timeoutMs: 40, requestImpl: hangReq }).then((res) => {',
        '  settled = true;',
        '  if (res.success || !/timed out/i.test(res.error || "")) process.exit(2);',
        '});',
        'process.on("exit", (code) => { if (!settled && code === 0) process.exitCode = 3; console.log("SETTLED:" + settled); });'
      ].join('\n')
    ],
    { cwd: ROOT, encoding: 'utf8' }
  );
  assert.match(childOut, /SETTLED:true/);
});

test('Stage 8: updater.js parseSha256Sums, allowlisted redirect download, 1-byte tamper immediate deletion, and verified launch guard', async () => {
  updater.resetUpdaterStateForTests();
  const exeBytes = Buffer.from('MZ-FAKE-VALID-SETUP-PAYLOAD-BYTES-FOR-STAGE8-TEST-0001');
  const validSha256 = crypto.createHash('sha256').update(exeBytes).digest('hex');

  const sumsText = [
    `${validSha256}  SkullNeels-PC-Suite-Setup-1.3.0-x64.exe`,
    `0123456789abcdef  Truncated-Should-Be-Ignored.exe`
  ].join('\n');

  assert.equal(updater.parseSha256Sums(sumsText, 'SkullNeels-PC-Suite-Setup-1.3.0-x64.exe'), validSha256);
  assert.equal(updater.parseSha256Sums(sumsText, 'Truncated-Should-Be-Ignored.exe'), null);
  assert.equal(updater.parseSha256Sums(sumsText, 'Missing.exe'), null);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage8-upd-'));
  const stagingDir = updater.getUpdatesStagingDir(tmpDir);
  try {
    const setupGithubUrl = 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v1.3.0/SkullNeels-PC-Suite-Setup-1.3.0-x64.exe';
    const setupCdnUrl = 'https://objects.githubusercontent.com/github-production-release-asset/130/SkullNeels-PC-Suite-Setup-1.3.0-x64.exe';
    const sumsUrl = 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v1.3.0/SHA256SUMS.txt';

    const baseRelease = {
      version: '1.3.0',
      draft: false,
      prerelease: false,
      installerAsset: {
        name: 'SkullNeels-PC-Suite-Setup-1.3.0-x64.exe',
        url: setupGithubUrl,
        size: exeBytes.length
      },
      sumsAsset: {
        name: 'SHA256SUMS.txt',
        url: sumsUrl,
        size: sumsText.length
      }
    };

    // 1. Disallowed redirect host MUST fail & leave zero files
    const badRedirectRes = await updater.downloadAndVerifyUpdate({
      release: baseRelease,
      currentVersion: '1.2.0',
      userDataPath: tmpDir,
      destDir: stagingDir,
      requestImpl: createMockHttpsRequester({
        [sumsUrl]: { body: sumsText },
        [setupGithubUrl]: {
          statusCode: 302,
          headers: { location: 'https://evil-mirror.example.com/Setup.exe' }
        }
      })
    });
    assert.equal(badRedirectRes.success, false);
    assert.match(badRedirectRes.error, /allowlist/i);
    assert.deepEqual(fs.readdirSync(stagingDir), []);

    // 2. 1-byte tampered stream MUST fail SHA-256 verification and DELETE immediately
    const tamperedBytes = Buffer.from(exeBytes);
    tamperedBytes[Math.floor(tamperedBytes.length / 2)] ^= 0x01;
    const tamperRes = await updater.downloadAndVerifyUpdate({
      release: baseRelease,
      currentVersion: '1.2.0',
      userDataPath: tmpDir,
      destDir: stagingDir,
      requestImpl: createMockHttpsRequester({
        [sumsUrl]: { body: sumsText },
        [setupGithubUrl]: { statusCode: 302, headers: { location: setupCdnUrl } },
        [setupCdnUrl]: { chunks: [tamperedBytes] }
      })
    });
    assert.equal(tamperRes.success, false);
    assert.equal(tamperRes.tampered, true);
    assert.equal(tamperRes.deleted, true);
    assert.deepEqual(fs.readdirSync(stagingDir), [], 'Tampered download and .part file must be deleted immediately');

    // 3. Valid allowlisted redirect download -> passes timingSafeEqual and permits explicit launch
    const progressEvents = [];
    const okRes = await updater.downloadAndVerifyUpdate({
      release: baseRelease,
      currentVersion: '1.2.0',
      userDataPath: tmpDir,
      destDir: stagingDir,
      onProgress: (p) => progressEvents.push(p),
      requestImpl: createMockHttpsRequester({
        [sumsUrl]: { body: sumsText },
        [setupGithubUrl]: { statusCode: 302, headers: { location: setupCdnUrl } },
        [setupCdnUrl]: { chunks: [exeBytes.subarray(0, 20), exeBytes.subarray(20)] }
      })
    });
    assert.equal(okRes.success, true);
    assert.equal(okRes.sha256, validSha256);
    assert.ok(fs.existsSync(okRes.filePath));
    assert.ok(progressEvents.some(p => p.phase === 'verified' && p.percent === 100));

    let launchedPath = null;
    const launchOk = await updater.launchVerifiedInstaller(okRes.filePath, {
      currentVersion: '1.2.0',
      openInstallerFn: async (p) => {
        launchedPath = p;
        return { success: true };
      }
    });
    assert.equal(launchOk.success, true);
    assert.equal(launchedPath, okRes.filePath);

    // 4. Tamper verified file on disk right before launch -> launchVerifiedInstaller refuses & deletes
    const diskBuf = Buffer.from(fs.readFileSync(okRes.filePath));
    diskBuf[0] ^= 0xff;
    fs.writeFileSync(okRes.filePath, diskBuf);
    let launchedTampered = false;
    const launchBlocked = await updater.launchVerifiedInstaller(okRes.filePath, {
      currentVersion: '1.2.0',
      expectedPath: okRes.filePath,
      expectedSha256: validSha256,
      openInstallerFn: async () => {
        launchedTampered = true;
        return { success: true };
      }
    });
    assert.equal(launchBlocked.success, false);
    assert.equal(launchBlocked.tampered, true);
    assert.equal(launchBlocked.deleted, true);
    assert.equal(launchedTampered, false);
    assert.equal(fs.existsSync(okRes.filePath), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Stage 8: Dual update notifications deduplicate by lastNotifiedVersion and defer while d3dFullscreen === true', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage8-notify-'));
  const settingsFile = path.join(tmpDir, 'tray_settings.json');
  try {
    const notifications = [];
    let hwState = { d3dFullscreen: true };

    const notifier = updater.createUpdateNotifier({
      getSettings: () => trayMod.loadSettings(true, { settingsPath: settingsFile }),
      saveSettings: (partial) => trayMod.saveSettings(partial, { settingsPath: settingsFile }),
      getHardwareLatest: () => hwState,
      notifyUser: (title, body) => notifications.push({ title, body })
    });

    // 1. Live fullscreen game active -> defer desktop notification cleanly
    const deferred = notifier.notifyIfEligible({ version: '1.3.0' });
    assert.equal(deferred.notified, false);
    assert.equal(deferred.deferred, true);
    assert.equal(deferred.reason, 'd3d_fullscreen');
    assert.equal(notifications.length, 0);
    assert.equal(trayMod.loadSettings(true, { settingsPath: settingsFile }).lastNotifiedVersion, '');

    // Still fullscreen on next telemetry tick -> keep deferred
    const stillFs = notifier.handleHardwareTelemetry({ d3dFullscreen: true });
    assert.equal(stillFs.notified, false);
    assert.equal(stillFs.deferred, true);
    assert.equal(notifications.length, 0);

    // 2. Game exits fullscreen -> flush deferred notification ONCE and persist lastNotifiedVersion
    hwState = { d3dFullscreen: false };
    const flushed = notifier.handleHardwareTelemetry({ d3dFullscreen: false });
    assert.equal(flushed.notified, true);
    assert.equal(notifications.length, 1);
    assert.match(notifications[0].title, /v1\.3\.0/);
    assert.equal(trayMod.loadSettings(true, { settingsPath: settingsFile }).lastNotifiedVersion, '1.3.0');

    // 3. Repeated check for v1.3.0 MUST deduplicate (zero spam)
    const dup = notifier.notifyIfEligible({ version: '1.3.0' });
    assert.equal(dup.notified, false);
    assert.equal(dup.deduplicated, true);
    assert.equal(notifications.length, 1);

    // 4. Newer version v1.4.0 notifies once
    const nextVer = notifier.notifyIfEligible({ version: '1.4.0' });
    assert.equal(nextVer.notified, true);
    assert.equal(notifications.length, 2);
    assert.equal(trayMod.loadSettings(true, { settingsPath: settingsFile }).lastNotifiedVersion, '1.4.0');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Stage 8: CHANGELOG.json and lastSeenAppVersion trigger offline post-update changelog diff cleanly', () => {
  const pkg = JSON.parse(readText('package.json'));
  const changelog = updater.readBundledChangelog();
  assert.ok(Array.isArray(changelog.releases) && changelog.releases.length >= 2);
  assert.ok(pkg.build.files.includes('CHANGELOG.json'), 'package.json build.files must bundle CHANGELOG.json');

  // Upgrade from 1.0.0 -> 1.2.0 shows combined 1.2.0 + 1.1.0 entries
  const multiDiff = updater.getPostUpdateChangelog({
    currentVersion: '1.2.0',
    lastSeenAppVersion: '1.0.0',
    changelogData: changelog
  });
  assert.equal(multiDiff.shouldShow, true);
  assert.equal(multiDiff.currentVersion, '1.2.0');
  assert.equal(multiDiff.previousVersion, '1.0.0');
  assert.deepEqual(multiDiff.releases.map(r => r.version), ['1.2.0', '1.1.0']);
  assert.ok(multiDiff.changes.length > 0);
  assert.ok(multiDiff.fixes.length > 0);

  // Already seen currentVersion -> does not show
  const sameVer = updater.getPostUpdateChangelog({
    currentVersion: '1.2.0',
    lastSeenAppVersion: '1.2.0',
    changelogData: changelog
  });
  assert.equal(sameVer.shouldShow, false);
  assert.deepEqual(sameVer.releases, []);

  // Pre-existing install missing lastSeenAppVersion -> shows current version card once
  const legacyUpgrade = updater.getPostUpdateChangelog({
    currentVersion: '1.2.0',
    lastSeenAppVersion: '',
    settingsExisted: true,
    changelogData: changelog
  });
  assert.equal(legacyUpgrade.shouldShow, true);
  assert.equal(legacyUpgrade.releases[0].version, '1.2.0');
});

test('Stage 8: IPC validator, preload parity, main.js wiring, Overview rig specs, and README documentation checks', () => {
  const mainJs = readText('electron/main.js');
  const preloadJs = readText('electron/preload.js');
  const overviewJsx = readText('src/tabs/SystemOverviewTab.jsx');
  const readme = readText('README.md');

  // IPC guard & preload parity for Stage 8 channels
  const guardedStage8Channels = [
    'diagnostics:buildReport',
    'diagnostics:exportReport',
    'updater:check',
    'updater:download',
    'updater:launchVerifiedInstaller'
  ];
  for (const ch of guardedStage8Channels) {
    assert.equal(typeof ipcValidator.CHANNEL_VALIDATORS[ch], 'function', `Missing IPC validator for ${ch}`);
    assert.ok(preloadJs.includes(ch), `preload.js missing channel ${ch}`);
    const escaped = ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(mainJs, new RegExp(`ipcMain\\.handle\\(\\s*['"]${escaped}['"]\\s*,\\s*ipcValidator\\.guard`));
  }

  assert.equal(ipcValidator.validateChannelArgs('updater:launchVerifiedInstaller', ['..\\evil.exe']).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('updater:launchVerifiedInstaller', ['C:\\Updates\\SkullNeels-PC-Suite-Setup-1.3.0-x64.exe']).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('diagnostics:buildReport', [{ format: 'xml' }]).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('diagnostics:buildReport', [{ format: 'markdown', includePublicIp: false }]).valid, true);

  // Rig specs rendered in SystemOverviewTab without cooler/fan fields
  assert.match(overviewJsx, /Verified Rig Specs/);
  assert.match(overviewJsx, /rigProfile\?\.cpu/);
  assert.match(overviewJsx, /rigProfile\?\.ram/);
  assert.match(overviewJsx, /rigProfile\?\.motherboard/);
  assert.match(overviewJsx, /rigProfile\?\.chassis/);
  assert.doesNotMatch(overviewJsx, /cooler|fanRpm/i);

  // README alignment
  assert.match(readme, /SkullNeel's PC Suite/);
  assert.match(readme, /ANTI_CHEAT_POLICY\.md/);
  assert.match(readme, /npm run verify:ac/);
  assert.match(readme, /npm test/);
  assert.match(readme, /SIGNING\.md/);
  assert.match(readme, /advisories\/update-advisories\.json/);
});
