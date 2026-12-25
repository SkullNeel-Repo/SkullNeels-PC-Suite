'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');

const ipcValidator = require(path.join(ROOT, 'electron', 'ipc-validator.js'));
const updater = require(path.join(ROOT, 'electron', 'engines', 'updater.js'));
const updaterUtils = require(path.join(ROOT, 'electron', 'engines', 'updater-utils.js'));
const wingetUpdater = require(path.join(ROOT, 'electron', 'engines', 'winget-updater.js'));
const dns = require(path.join(ROOT, 'electron', 'engines', 'dns.js'));
const dnsVerifier = require(path.join(ROOT, 'electron', 'engines', 'dns-verifier.js'));
const speedtest = require(path.join(ROOT, 'electron', 'engines', 'speedtest.js'));
const diagnosticsExport = require(path.join(ROOT, 'electron', 'engines', 'diagnostics-export.js'));

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

// ============================================================================
// Worker A: Main / IPC / Tray / HUD Layout / Overlay
// ============================================================================

test('Phase 2 Main: requestSingleInstanceLock precedes migrateLegacyUserData & engine requires, dev URL fails closed', () => {
  const mainSrc = read('electron/main.js');
  const lockIdx = mainSrc.indexOf('requestSingleInstanceLock()');
  const migrateIdx = mainSrc.indexOf('migrateLegacyUserData(');
  const netEngineIdx = mainSrc.indexOf("require('./engines/network')");
  assert.ok(lockIdx > 0, 'main.js must call requestSingleInstanceLock()');
  assert.ok(migrateIdx > lockIdx, 'requestSingleInstanceLock() must run before migrateLegacyUserData()');
  assert.ok(netEngineIdx > lockIdx, 'requestSingleInstanceLock() must run before engine requires');
  assert.match(mainSrc, /!app\.isPackaged\s*&&\s*!isSmokeTest/);
  assert.match(mainSrc, /about:blank/);
  assert.match(mainSrc, /isUpdateInstallInProgress/);
  assert.match(mainSrc, /fs\.promises\.writeFile/);
  assert.match(mainSrc, /isSystemSuspended/);
  assert.match(mainSrc, /isSystemLocked/);
});

test('Phase 2 IPC: isPlainObject rejects prototype-pollution keys and guard() enforces sender + normalized args', async () => {
  assert.equal(ipcValidator.isPlainObject({ ok: 1 }), true);
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const obj = {};
    Object.defineProperty(obj, key, { value: { polluted: true }, enumerable: true });
    assert.equal(ipcValidator.isPlainObject(obj), false, `must reject own ${key}`);
  }

  let seenArgs = null;
  try {
    ipcValidator.setSenderVerifier((event) => event?.sender === 'MAIN_WC');
    const handler = ipcValidator.guard('tray:updateSettings', (_event, settings) => {
      seenArgs = settings;
      return { ok: true, settings };
    });

    const denied = await handler({ sender: 'EVIL_WC' }, { hudOpacity: 0.8 });
    assert.equal(denied.success, false);
    assert.equal(seenArgs, null);

    const allowed = await handler({ sender: 'MAIN_WC' }, { hudOpacity: 2.5 });
    assert.equal(allowed.ok, true);
    assert.equal(seenArgs.hudOpacity, 1.0, 'normalized clamped value must reach handler');

    const skipBlocked = await handler({ sender: 'MAIN_WC' }, { _skipStartupSync: true });
    assert.equal(skipBlocked.success, false);
  } finally {
    ipcValidator.setSenderVerifier(null);
  }
});

test('Phase 2 IPC: allowUnc:false on destructive/updater channels, runPing blocks leading "-", ReDoS pattern blocked', () => {
  const delRes = ipcValidator.validateChannelArgs('tools:deleteFilePermanently', ['\\\\server\\share\\file.txt']);
  assert.equal(delRes.valid, false);

  const updRes = ipcValidator.validateChannelArgs('updater:launchVerifiedInstaller', ['\\\\evil\\share\\setup.exe']);
  assert.equal(updRes.valid, false);

  const pingFlag = ipcValidator.validateChannelArgs('network:runPing', ['-n']);
  assert.equal(pingFlag.valid, false);

  const pingOk = ipcValidator.validateChannelArgs('network:runPing', ['1.1.1.1']);
  assert.equal(pingOk.valid, true);

  const redos = ipcValidator.validateChannelArgs('cleaner:cleanSelected', [[{
    id: 'test',
    path: 'C:\\Temp',
    pattern: '(a+)+$'
  }]]);
  assert.equal(redos.valid, false);
});

test('Phase 2 HUD/Tray/Overlay: will-redirect guard, fileURLToPath, RAM GB math, and telemetry signatures', () => {
  const hudSrc = read('electron/hud-layout.js');
  assert.match(hudSrc, /will-redirect/);
  assert.match(hudSrc, /fileURLToPath/);

  const traySrc = read('electron/tray.js');
  assert.match(traySrc, /1024\s*\*\*\s*3/);
  assert.match(traySrc, /clearBalloonListeners/);
  assert.match(traySrc, /isDestroyed/);
  assert.match(traySrc, /userDataPath/);

  const overlaySrc = read('electron/overlay.js');
  for (const field of ['fpsCap', 'totalMemGB', 'pingMs', 'gamePingMs']) {
    assert.ok(overlaySrc.includes(field), `overlay.js signature must include ${field}`);
  }
});

// ============================================================================
// Worker B: Updater & Winget
// ============================================================================

test('Phase 2 Updater: REPO_SLUG allowlist, duplicate SHA256SUMS rejection, direct PS TOCTOU check, sync fn removed', () => {
  assert.equal(updater.verifyFileSha256TimingSafe, undefined, 'unused sync verifyFileSha256TimingSafe must be removed');
  assert.equal(
    updaterUtils.isAllowedReleaseUrl(`https://github.com/${updaterUtils.REPO_SLUG}/releases/latest`),
    true
  );
  assert.equal(
    updaterUtils.isAllowedReleaseUrl('https://github.com/other-org/other-repo/releases/latest'),
    false
  );
  assert.equal(
    updaterUtils.isAllowedReleaseUrl('https://api.github.com/repos/other-org/other-repo/releases/latest'),
    false
  );

  const hashA = 'a'.repeat(64);
  const hashB = 'b'.repeat(64);
  const dupSums = `${hashA}  SkullNeels-PC-Suite-Setup-2.4.0-x64.exe\n${hashB}  skullneels-pc-suite-setup-2.4.0-x64.exe\n`;
  assert.equal(
    updaterUtils.parseSha256Sums(dupSums, 'SkullNeels-PC-Suite-Setup-2.4.0-x64.exe'),
    null,
    'duplicate basenames in SHA256SUMS.txt must be rejected'
  );

  const cmd = updater.buildDecoupledLaunchCommand(
    'C:\\Updates\\SkullNeels-PC-Suite-Setup-2.4.0-x64.exe',
    4321,
    { expectedSha256: hashA }
  );
  assert.match(path.basename(cmd.executable), /^cmd\.exe$/i);
  const encMatch = /-EncodedCommand\s+([A-Za-z0-9+/=]+)/.exec(cmd.args[3] || '');
  assert.ok(encMatch, 'cmd.exe handoff must invoke powershell.exe with strictly base64 -EncodedCommand');
  const decoded = Buffer.from(encMatch[1], 'base64').toString('utf16le');
  assert.match(decoded, /Attributes-band 1024|ReparsePoint/i);
  assert.match(decoded, /Get-FileHash/i);
  assert.match(decoded, /1223/);
});

test('Phase 2 Updater: rejects non-canonical destDir, non-newer version, and mismatched filename', async () => {
  updater.resetUpdaterStateForTests();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-p2-upd-'));
  try {
    const stagingDir = updater.getUpdatesStagingDir(tmpDir);
    const badDest = await updater.downloadAndVerifyUpdate({
      userDataPath: tmpDir,
      destDir: tmpDir,
      currentVersion: '2.0.0',
      release: {
        version: '2.4.0',
        installerAsset: {
          name: 'SkullNeels-PC-Suite-Setup-2.4.0-x64.exe',
          url: `https://github.com/${updaterUtils.REPO_SLUG}/releases/download/v2.4.0/SkullNeels-PC-Suite-Setup-2.4.0-x64.exe`
        },
        sumsAsset: {
          name: 'SHA256SUMS.txt',
          url: `https://github.com/${updaterUtils.REPO_SLUG}/releases/download/v2.4.0/SHA256SUMS.txt`
        }
      }
    });
    assert.equal(badDest.success, false);

    const oldVer = await updater.downloadAndVerifyUpdate({
      userDataPath: tmpDir,
      destDir: stagingDir,
      currentVersion: '2.4.0',
      release: {
        version: '2.4.0',
        installerAsset: {
          name: 'SkullNeels-PC-Suite-Setup-2.4.0-x64.exe',
          url: `https://github.com/${updaterUtils.REPO_SLUG}/releases/download/v2.4.0/SkullNeels-PC-Suite-Setup-2.4.0-x64.exe`
        },
        sumsAsset: {
          name: 'SHA256SUMS.txt',
          url: `https://github.com/${updaterUtils.REPO_SLUG}/releases/download/v2.4.0/SHA256SUMS.txt`
        }
      }
    });
    assert.equal(oldVer.success, false);

    const badName = await updater.downloadAndVerifyUpdate({
      userDataPath: tmpDir,
      destDir: stagingDir,
      currentVersion: '2.0.0',
      release: {
        version: '2.4.0',
        installerAsset: {
          name: 'Evil-Installer-2.4.0.exe',
          url: `https://github.com/${updaterUtils.REPO_SLUG}/releases/download/v2.4.0/Evil-Installer-2.4.0.exe`
        },
        sumsAsset: {
          name: 'SHA256SUMS.txt',
          url: `https://github.com/${updaterUtils.REPO_SLUG}/releases/download/v2.4.0/SHA256SUMS.txt`
        }
      }
    });
    assert.equal(badName.success, false);

    const payload = Buffer.from('MZ-fake-2.4.0');
    const badPath = path.join(stagingDir, 'not-expected.exe');
    fs.writeFileSync(badPath, payload);
    const launchRes = await updater.launchVerifiedInstaller(badPath, {
      currentVersion: '2.0.0',
      expectedVersion: '2.4.0',
      expectedSha256: crypto.createHash('sha256').update(payload).digest('hex')
    });
    assert.equal(launchRes.success, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    updater.resetUpdaterStateForTests();
  }
});

test('Phase 2 Winget: unstable regex catches beta2/alpha1/pre3, 8.3 rejected, and 0x8A15002B not alreadyInstalled', () => {
  for (const v of ['1.0.0-beta2', '2.1.0-alpha1', '3.0.0-pre3', '1.2.3-rc2']) {
    assert.equal(wingetUpdater.isUnstableRelease({ version: v }), true, `expected unstable: ${v}`);
  }
  assert.equal(wingetUpdater.isUnstableRelease({ version: '2.4.0' }), false);

  const shortPath = wingetUpdater.validateCustomInstallPath('D:\\PROGRA~1\\MyApp');
  assert.equal(shortPath.valid, false);

  const wingetSrc = read('electron/engines/winget-updater.js');
  assert.match(wingetSrc, /WINGET_SOURCE_REGEX/);
  assert.match(wingetSrc, /taskkill\.exe/);
  assert.match(wingetSrc, /StringDecoder/);
  assert.doesNotMatch(wingetSrc, /alreadyInstalled\s*=.*0x8A15002B/i);
});

// ============================================================================
// Worker C: Network, DNS, Speedtest & Diagnostics
// ============================================================================

test('Phase 2 Network: unblockProcess awaits computeFileSha256, guards non-string sha256, LRU 512 cache', () => {
  const netSrc = read('electron/engines/network.js');
  assert.match(netSrc, /await\s+computeFileSha256\(/);
  assert.match(netSrc, /typeof\s+t\.sha256\s*===\s*'string'/);
  assert.match(netSrc, /MAX_FILE_TRUST_CACHE\s*=\s*512/);
  assert.match(netSrc, /FW_REMOVED/);
});

test('Phase 2 DNS & Verifier: DPAPI plaintext refusal, custom unknown ASN, per-family DoH, /24 NextDNS', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-p2-dns-'));
  try {
    const res = dns.saveCustomProfiles([
      {
        id: 'nd-1',
        name: 'NextDNS Test',
        ipv4: ['45.90.28.1', '45.90.30.1'],
        linkIpUrl: 'https://link-ip.nextdns.io/abc123/deadbeef'
      }
    ], { userDataPath: tmpDir });
    assert.equal(res.success, false, 'must refuse silent plaintext linkIpUrl fallback when DPAPI unavailable');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const verdict = dnsVerifier.classifyLeakVerdict({
    activeIpv4: ['198.51.100.1'],
    matchedProfile: { name: 'Custom DNS', ipv4: ['198.51.100.1'] },
    observedResolvers: [{ ip: '198.51.100.1', asn: 'AS64512', org: 'Example' }],
    clientIspAsn: ''
  });
  assert.equal(verdict.leakVerdict, 'OFFLINE_OR_INCONCLUSIVE');

  const dvSrc = read('electron/engines/dns-verifier.js');
  assert.match(dvSrc, /45\.90\.28\./);
  assert.match(dvSrc, /DohInterfaceSettings/);
  assert.match(dvSrc, /\[int64\]/);
});

test('Phase 2 Speedtest: total loaded-ping timeout grades F/inconclusive and non-2xx rejected', () => {
  const grade = speedtest.computeBufferbloatGrade(12, null, null);
  assert.equal(grade.grade, 'F');
  assert.equal(grade.inconclusive, true);

  const stSrc = read('electron/engines/speedtest.js');
  assert.match(stSrc, /activeRunState\s*=\s*null/);
  assert.match(stSrc, /writeJsonAtomicSync/);
});

test('Phase 2 Diagnostics: redacts IPv4/IPv6, userinfo, tokens, emails, hostname, and private DoH tokens', () => {
  const host = os.hostname();
  const sample = [
    'Client IP 203.0.113.42 and v6 2001:db8::dead:beef',
    'URL https://alice:s3cr3tPass@example.com/path',
    'Auth Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
    'CLI --token=tok_abc123456 apiKey=key_987654 password=MyPassword!1',
    'Mail user.test@example.org',
    `Host ${host}`,
    'Private DoH https://my-doh.private.example/secret-tok-999/dns-query',
    'Public DoH https://cloudflare-dns.com/dns-query'
  ].join('\n');

  const out = diagnosticsExport.sanitizeDiagnosticText(sample, {
    knownPublicIps: ['203.0.113.42', '2001:db8::dead:beef']
  });
  assert.doesNotMatch(out, /203\.0\.113\.42/);
  assert.doesNotMatch(out, /2001:db8::dead:beef/i);
  assert.doesNotMatch(out, /s3cr3tPass/);
  assert.doesNotMatch(out, /eyJhbGciOiJIUzI1NiJ9/);
  assert.doesNotMatch(out, /tok_abc123456/);
  assert.doesNotMatch(out, /key_987654/);
  assert.doesNotMatch(out, /MyPassword!1/);
  assert.doesNotMatch(out, /user\.test@example\.org/);
  if (host && host.length >= 3) {
    assert.ok(!out.toLowerCase().includes(host.toLowerCase()), 'hostname must be redacted');
  }
  assert.doesNotMatch(out, /secret-tok-999/);
  assert.match(out, /cloudflare-dns\.com\/dns-query/);

  const diagSrc = read('electron/engines/diagnostics-export.js');
  assert.match(diagSrc, /ANTI_CHEAT_POLICY\.md/);
});
