const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

test('telemetry_native.cs embeds PE metadata, telemetry-service.js passes /win32icon, and one-shot CLI modes work', async () => {
  const csSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'telemetry_native.cs'), 'utf8');
  const svcSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'), 'utf8');
  const telemetryService = require(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'));

  // 1. PE Assembly attributes in telemetry_native.cs
  assert.match(csSrc, /\[assembly:\s*AssemblyTitle\("SkullNeel's PC Suite Telemetry Helper"\)\]/);
  assert.match(csSrc, /\[assembly:\s*AssemblyDescription\("User-mode hardware and ETW telemetry service"\)\]/);
  assert.match(csSrc, /\[assembly:\s*AssemblyCompany\("SkullNeel"\)\]/);
  assert.match(csSrc, /\[assembly:\s*AssemblyProduct\("SkullNeel's PC Suite"\)\]/);
  assert.match(csSrc, /\[assembly:\s*AssemblyVersion\("[0-9.]+"\)\]/);
  assert.match(csSrc, /\[assembly:\s*AssemblyFileVersion\("[0-9.]+"\)\]/);

  // 2. Least-privilege handle flags & anti-cheat guard alignment for --trim-ram
  assert.match(csSrc, /const\s+uint\s+PROCESS_SET_QUOTA\s*=\s*0x0100/);
  assert.match(csSrc, /const\s+uint\s+PROCESS_QUERY_LIMITED_INFORMATION\s*=\s*0x1000/);
  assert.doesNotMatch(csSrc, /PROCESS_ALL_ACCESS|PROCESS_VM_READ|PROCESS_VM_WRITE|PROCESS_VM_OPERATION/);
  assert.match(csSrc, /--trim-ram/);
  assert.match(csSrc, /--notify-shell-change/);
  assert.match(csSrc, /SHChangeNotify\(/);
  assert.match(csSrc, /ProtectedTrimProcessRegex/);
  assert.match(csSrc, /ProtectedTrimPathRegex/);
  assert.match(csSrc, /pid\s*<=\s*4\s*\|\|\s*pid\s*==\s*selfPid/);

  // 3. Icon passed during compilation in telemetry-service.js
  assert.match(svcSrc, /\/win32icon:/);
  assert.match(svcSrc, /favicon\.ico/);

  // 4. Compiled sn_telemetry.exe SHA-256 & PE VersionInfo + one-shot execution
  const exePath = path.join(ROOT, 'electron', 'native', 'sn_telemetry.exe');
  const shaPath = path.join(ROOT, 'electron', 'native', 'sn_telemetry.sha256');
  const recordedSha = fs.readFileSync(shaPath, 'utf8').trim();
  assert.match(recordedSha, /^[0-9a-f]{64}$/);
  assert.equal(telemetryService.verifyBinaryIntegrity(exePath, recordedSha), true);

  if (process.platform === 'win32') {
    const versionJson = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-Item -LiteralPath '${exePath.replace(/'/g, "''")}').VersionInfo | Select-Object ProductName,FileDescription,CompanyName,FileVersion | ConvertTo-Json -Compress`
      ],
      { encoding: 'utf8' }
    ).trim();
    const vi = JSON.parse(versionJson);
    assert.equal(vi.ProductName, "SkullNeel's PC Suite");
    assert.equal(vi.FileDescription, "SkullNeel's PC Suite Telemetry Helper");
    assert.equal(vi.CompanyName, 'SkullNeel');
    assert.ok(vi.FileVersion);

    const notifyRes = await telemetryService.runOneShot(['--notify-shell-change'], { timeoutMs: 8000 });
    assert.equal(notifyRes.ok, true);
    assert.equal(notifyRes.code, 0);

    const trimRes = await telemetryService.runOneShot(['--trim-ram'], { timeoutMs: 15000 });
    assert.equal(trimRes.ok, true);
    assert.equal(trimRes.code, 0);
    const trimJson = JSON.parse(trimRes.stdout);
    assert.equal(typeof trimJson.trimmedCount, 'number');
    assert.equal(typeof trimJson.skippedCount, 'number');
    assert.ok(trimJson.trimmedCount >= 0);
    assert.ok(trimJson.skippedCount >= 0);
  }
});

test('optimizer.js flushRamWorkingSet and win-branding.js avoid Add-Type and invoke verified sn_telemetry.exe', async () => {
  const optimizer = require(path.join(ROOT, 'electron', 'engines', 'optimizer.js'));
  const winBranding = require(path.join(ROOT, 'electron', 'win-branding.js'));
  const telemetryService = require(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'));

  // 1. Primary path flushRamWorkingSet avoids Add-Type and delegates to telemetryService.runOneShot(['--trim-ram'])
  const flushFnSource = optimizer.flushRamWorkingSet.toString();
  assert.doesNotMatch(flushFnSource, /Add-Type/i, 'flushRamWorkingSet must not use PowerShell Add-Type');
  assert.doesNotMatch(flushFnSource, /buildSafeMemoryTrimPs/, 'flushRamWorkingSet must not build Add-Type trim script');
  assert.match(flushFnSource, /runOneShot\(\s*\[\s*['"]--trim-ram['"]\s*\]/);

  // 2. win-branding.js avoids Add-Type entirely and delegates SHChangeNotify to sn_telemetry.exe --notify-shell-change
  const winBrandingSrc = fs.readFileSync(path.join(ROOT, 'electron', 'win-branding.js'), 'utf8');
  assert.doesNotMatch(winBrandingSrc, /Add-Type/i, 'win-branding.js must not use PowerShell Add-Type');
  const regFnSource = winBranding.registerWindowsAumidAndRefreshAsync.toString();
  assert.match(regFnSource, /runOneShot\(\s*\[\s*['"]--notify-shell-change['"]\s*\]/);

  // 3. runOneShot rejects tampered prebuilt binary in restricted mode without fallback
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage2-oneshot-'));
  try {
    const forgedExe = path.join(tmpDir, 'sn_telemetry.exe');
    const badStamp = path.join(tmpDir, 'sn_telemetry.sha256');
    const origBuf = Buffer.from(fs.readFileSync(path.join(ROOT, 'electron', 'native', 'sn_telemetry.exe')));
    origBuf[Math.floor(origBuf.length / 2)] ^= 0xff;
    fs.writeFileSync(forgedExe, origBuf);
    fs.writeFileSync(badStamp, fs.readFileSync(path.join(ROOT, 'electron', 'native', 'sn_telemetry.sha256'), 'utf8'), 'utf8');

    const svc = new telemetryService.NativeTelemetryService();
    svc.resolvePrebuiltBinary = () => forgedExe;
    svc.resolvePrebuiltStamp = () => badStamp;
    const res = await svc.runOneShot(['--trim-ram'], { isElevated: true });
    assert.equal(res.ok, false);
    assert.notEqual(res.code, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('tools.js removes bulk key=clear extraction, validates SSID, decodes XML, cleans temp dir, and UI/IPC match', async () => {
  const tools = require(path.join(ROOT, 'electron', 'engines', 'tools.js'));
  const mainJs = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(ROOT, 'electron', 'preload.js'), 'utf8');
  const toolsTabSrc = fs.readFileSync(path.join(ROOT, 'src', 'tabs', 'AdvancedToolsTab.jsx'), 'utf8');

  // 1. Bulk getter must NOT invoke key=clear or extract passwords
  const bulkFnSrc = tools.getWifiProfilesAndKey.toString();
  assert.doesNotMatch(bulkFnSrc, /key=clear/i, 'getWifiProfilesAndKey must never extract key=clear in bulk');
  assert.doesNotMatch(bulkFnSrc, /Key Content/i, 'getWifiProfilesAndKey must not parse plaintext Key Content');
  assert.match(bulkFnSrc, /\bsignal\b/);
  assert.match(bulkFnSrc, /\bisCurrent\b/);

  // 2. IPC & UI wiring parity
  assert.match(mainJs, /ipcMain\.handle\(\s*['"]tools:revealWifiKey['"]/);
  assert.match(preloadJs, /revealWifiKey:\s*\(ssid\)\s*=>\s*ipcRenderer\.invoke\(\s*['"]tools:revealWifiKey['"],\s*ssid\s*\)/);
  assert.match(toolsTabSrc, /revealWifiKey/);
  assert.match(toolsTabSrc, /Reveal Key/);

  // 3. Invalid SSIDs rejected immediately with zero temp directories left behind
  const beforeTmp = new Set(fs.readdirSync(os.tmpdir()).filter(n => n.startsWith('sn-wifi-')));
  const invalidInputs = ['', '   ', null, undefined, '*', 'My?Wifi', '../evil', 'bad\\path', 'bad"quote', 'bad\nline', 'x'.repeat(65)];
  for (const badSsid of invalidInputs) {
    const res = await tools.revealWifiKey(badSsid, {
      skipAclHardening: true,
      execNetshFn: async () => {
        throw new Error(`execNetshFn should never be invoked for invalid SSID: ${String(badSsid)}`);
      }
    });
    assert.equal(res.success, false, `Expected invalid SSID rejected: ${String(badSsid)}`);
    assert.equal(res.password, '');
  }
  const afterInvalidTmp = fs.readdirSync(os.tmpdir()).filter(n => n.startsWith('sn-wifi-') && !beforeTmp.has(n));
  assert.equal(afterInvalidTmp.length, 0, 'Invalid SSIDs must leave zero sn-wifi-* temp dirs');

  // 4. Valid SSID reveals key from locale-independent XML (with XML entities) and cleans temp dir unconditionally
  let capturedFolder = '';
  const okRes = await tools.revealWifiKey("Home's Wi-Fi 5G", {
    skipAclHardening: true,
    execNetshFn: async (args) => {
      const folderArg = args.find(a => a.startsWith('folder='));
      assert.ok(folderArg, 'netsh export must receive folder= arg');
      assert.ok(args.includes('export') && args.includes('profile') && args.includes('key=clear'));
      capturedFolder = folderArg.slice('folder='.length);
      const xml = `<?xml version="1.0"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">
  <name>Home&apos;s Wi-Fi 5G</name>
  <MSM><security><authEncryption><authentication>WPA2PSK</authentication><encryption>AES</encryption></authEncryption>
  <sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>P@ss&amp;&lt;123&gt;</keyMaterial></sharedKey></security></MSM>
</WLANProfile>`;
      fs.writeFileSync(path.join(capturedFolder, 'Wi-Fi-Home.xml'), xml, 'utf8');
      return { ok: true, stdout: 'Interface profile saved.', stderr: '' };
    }
  });
  assert.equal(okRes.success, true);
  assert.equal(okRes.ssid, "Home's Wi-Fi 5G");
  assert.equal(okRes.password, 'P@ss&<123>');
  assert.equal(okRes.isOpen, false);
  assert.ok(capturedFolder);
  assert.equal(fs.existsSync(capturedFolder), false, 'Temp XML folder must be unconditionally removed after success');

  // 5. Open network XML without sharedKey returns None / Open
  const openRes = await tools.revealWifiKey('CafeGuest', {
    skipAclHardening: true,
    execNetshFn: async (args) => {
      const folder = args.find(a => a.startsWith('folder=')).slice('folder='.length);
      const xml = `<WLANProfile><name>CafeGuest</name><MSM><security><authEncryption><authentication>open</authentication><encryption>none</encryption></authEncryption></security></MSM></WLANProfile>`;
      fs.writeFileSync(path.join(folder, 'Wi-Fi-Cafe.xml'), xml, 'utf8');
      return { ok: true, stdout: '', stderr: '' };
    }
  });
  assert.equal(openRes.success, true);
  assert.equal(openRes.password, 'None / Open');
  assert.equal(openRes.isOpen, true);

  // 6. Failure / throw inside netsh still cleans temp dir unconditionally in finally
  let thrownFolder = '';
  const failRes = await tools.revealWifiKey('BrokenNet', {
    skipAclHardening: true,
    execNetshFn: async (args) => {
      thrownFolder = args.find(a => a.startsWith('folder=')).slice('folder='.length);
      fs.writeFileSync(path.join(thrownFolder, 'partial.xml'), '<WLANProfile/>', 'utf8');
      throw new Error('simulated netsh crash');
    }
  });
  assert.equal(failRes.success, false);
  assert.ok(thrownFolder);
  assert.equal(fs.existsSync(thrownFolder), false, 'Temp XML folder must be unconditionally removed even on failure');
});

test('scripts/sign-windows.js skips cleanly unsigned, builds SHA-256 RFC 3161 args, and syncs post-sign SHA-256', async () => {
  const signWin = require(path.join(ROOT, 'scripts', 'sign-windows.js'));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const verifyPs1Path = path.join(ROOT, 'scripts', 'verify-signatures.ps1');
  const signingDocPath = path.join(ROOT, 'SIGNING.md');
  const builderBat = fs.readFileSync(path.join(ROOT, 'windows_setup_builder.bat'), 'utf8');

  // 1. Package wiring & companion scripts/docs
  assert.match(String(pkg.build.afterPack || ''), /scripts\/sign-windows\.js/);
  assert.match(String(pkg.build?.win?.signtoolOptions?.sign || ''), /scripts\/sign-windows\.js/);
  assert.ok(fs.existsSync(verifyPs1Path), 'scripts/verify-signatures.ps1 must exist');
  const verifyPs1 = fs.readFileSync(verifyPs1Path, 'utf8');
  assert.match(verifyPs1, /Get-AuthenticodeSignature/);
  assert.match(verifyPs1, /sn_telemetry\.exe/);
  assert.match(verifyPs1, /sn_telemetry\.sha256/);
  assert.ok(fs.existsSync(signingDocPath), 'SIGNING.md must exist');
  const signingDoc = fs.readFileSync(signingDocPath, 'utf8');
  assert.match(signingDoc, /Certum/i);
  assert.match(signingDoc, /SignPath/i);
  assert.match(signingDoc, /wdsi\/filesubmission/i);
  assert.match(builderBat, /WIN_CERT_SHA1/);
  assert.match(builderBat, /CSC_LINK/);
  assert.match(builderBat, /verify-signatures\.ps1/);

  // 2. Signing config resolution & arg builder
  assert.deepEqual(signWin.resolveSigningConfig({}), {
    enabled: false,
    mode: 'unsigned',
    timestampUrl: 'https://timestamp.digicert.com'
  });

  const sha1Cfg = signWin.resolveSigningConfig({ WIN_CERT_SHA1: 'AA BB CC 11 22' });
  assert.equal(sha1Cfg.enabled, true);
  assert.equal(sha1Cfg.mode, 'sha1');
  assert.equal(sha1Cfg.sha1, 'AABBCC1122');
  const sha1Args = signWin.buildSignToolArgs('C:\\app\\test.exe', sha1Cfg);
  assert.ok(sha1Args.includes('/fd') && sha1Args[sha1Args.indexOf('/fd') + 1] === 'SHA256');
  assert.ok(sha1Args.includes('/tr') && sha1Args[sha1Args.indexOf('/tr') + 1] === sha1Cfg.timestampUrl);
  assert.ok(sha1Args.includes('/td') && sha1Args[sha1Args.indexOf('/td') + 1] === 'SHA256');
  assert.ok(sha1Args.includes('/sha1') && sha1Args[sha1Args.indexOf('/sha1') + 1] === 'AABBCC1122');

  const pfxCfg = signWin.resolveSigningConfig({
    CSC_LINK: 'C:\\certs\\code.pfx',
    CSC_KEY_PASSWORD: 'secret-pass',
    WIN_TIMESTAMP_URL: 'http://timestamp.sectigo.com'
  });
  assert.equal(pfxCfg.enabled, true);
  assert.equal(pfxCfg.mode, 'pfx');
  const pfxArgs = signWin.buildSignToolArgs('C:\\app\\test.exe', pfxCfg);
  assert.ok(pfxArgs.includes('/fd') && pfxArgs[pfxArgs.indexOf('/fd') + 1] === 'SHA256');
  assert.ok(pfxArgs.includes('/tr') && pfxArgs[pfxArgs.indexOf('/tr') + 1] === 'http://timestamp.sectigo.com');
  assert.ok(pfxArgs.includes('/td') && pfxArgs[pfxArgs.indexOf('/td') + 1] === 'SHA256');
  assert.ok(pfxArgs.includes('/f') && pfxArgs[pfxArgs.indexOf('/f') + 1] === 'C:\\certs\\code.pfx');
  assert.ok(pfxArgs.includes('/p') && pfxArgs[pfxArgs.indexOf('/p') + 1] === 'secret-pass');

  // 3. afterPack & sign on temp mock unpacked output
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage2-sign-'));
  try {
    const appOutDir = path.join(tmpDir, 'win-unpacked');
    const nativeDir = path.join(appOutDir, 'resources', 'app.asar.unpacked', 'electron', 'native');
    fs.mkdirSync(nativeDir, { recursive: true });
    const mockExe = path.join(nativeDir, 'sn_telemetry.exe');
    const mockSha = path.join(nativeDir, 'sn_telemetry.sha256');
    const unsignedPayload = Buffer.from('MZ-MOCK-UNSIGNED-BINARY-PAYLOAD');
    fs.writeFileSync(mockExe, unsignedPayload);
    const preSignSha = crypto.createHash('sha256').update(unsignedPayload).digest('hex');
    fs.writeFileSync(mockSha, preSignSha, 'utf8');

    // Unsigned run skips cleanly
    const unsignedRes = await signWin.afterPack(
      { appOutDir, electronPlatformName: 'win32' },
      { env: {} }
    );
    assert.equal(unsignedRes.signed, false);
    assert.equal(unsignedRes.skipped, true);
    assert.equal(fs.readFileSync(mockSha, 'utf8').trim(), preSignSha);

    const unsignedSignRes = await signWin.sign({ path: mockExe }, null, { env: {} });
    assert.equal(unsignedSignRes.signed, false);
    assert.equal(unsignedSignRes.skipped, true);

    // Signed afterPack signs mock binary (mutating bytes like Authenticode) and syncs post-sign 64-char SHA-256
    const signedRes = await signWin.afterPack(
      { appOutDir, electronPlatformName: 'win32' },
      {
        env: { WIN_CERT_SHA1: 'DEADBEEF00112233' },
        signtoolPath: 'mock-signtool.exe',
        execFileFn: async (_tool, args) => {
          const target = args[args.length - 1];
          const existing = fs.readFileSync(target);
          fs.writeFileSync(target, Buffer.concat([existing, Buffer.from('-AUTHENTICODE-SIG-BLOCK')]));
          return { stdout: 'Successfully signed', stderr: '' };
        }
      }
    );
    assert.equal(signedRes.signed, true);
    assert.equal(signedRes.skipped, false);
    assert.match(signedRes.sha256, /^[0-9a-f]{64}$/);
    assert.notEqual(signedRes.sha256, preSignSha);

    const actualPostSha = crypto.createHash('sha256').update(fs.readFileSync(mockExe)).digest('hex');
    const recordedPostSha = fs.readFileSync(mockSha, 'utf8').trim();
    assert.equal(recordedPostSha, actualPostSha, 'sn_telemetry.sha256 must match post-sign sn_telemetry.exe byte-for-byte');
    assert.equal(signedRes.sha256, actualPostSha);

    // Subsequent sign() call in same run preserves afterPack signature instead of double-signing
    let reSignedCount = 0;
    const secondPass = await signWin.sign(
      { path: mockExe },
      null,
      {
        env: { WIN_CERT_SHA1: 'DEADBEEF00112233' },
        signtoolPath: 'mock-signtool.exe',
        execFileFn: async () => {
          reSignedCount++;
          return { stdout: '', stderr: '' };
        }
      }
    );
    assert.equal(secondPass.signed, true);
    assert.equal(secondPass.alreadySigned, true);
    assert.equal(reSignedCount, 0);
    assert.equal(fs.readFileSync(mockSha, 'utf8').trim(), actualPostSha);

    // Direct sign() on another mock binary (e.g. Setup.exe) invokes signtool with SHA-256 + RFC 3161
    const mockSetup = path.join(tmpDir, 'Mock-Setup.exe');
    fs.writeFileSync(mockSetup, Buffer.from('MZ-SETUP-EXE'));
    let capturedArgs = null;
    const setupRes = await signWin.sign(
      { path: mockSetup, name: "SkullNeel's PC Suite" },
      null,
      {
        env: { WIN_CERT_SHA1: 'DEADBEEF00112233', WIN_TIMESTAMP_URL: 'http://time.certum.pl' },
        signtoolPath: 'mock-signtool.exe',
        execFileFn: async (_tool, args) => {
          capturedArgs = args;
          return { stdout: 'Signed', stderr: '' };
        }
      }
    );
    assert.equal(setupRes.signed, true);
    assert.ok(Array.isArray(capturedArgs));
    assert.ok(capturedArgs.includes('/fd') && capturedArgs.includes('SHA256'));
    assert.ok(capturedArgs.includes('/tr') && capturedArgs.includes('http://time.certum.pl'));
    assert.ok(capturedArgs.includes('/td') && capturedArgs.includes('SHA256'));
    assert.ok(capturedArgs.includes('/sha1') && capturedArgs.includes('DEADBEEF00112233'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
