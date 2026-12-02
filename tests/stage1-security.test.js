const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

test('native sn_telemetry.sha256 stores full 64-char lowercase hex matching sn_telemetry.exe', () => {
  const telemetryService = require(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'));
  const exePath = path.join(ROOT, 'electron', 'native', 'sn_telemetry.exe');
  const shaPath = path.join(ROOT, 'electron', 'native', 'sn_telemetry.sha256');

  assert.ok(fs.existsSync(exePath), 'sn_telemetry.exe must exist');
  assert.ok(fs.existsSync(shaPath), 'sn_telemetry.sha256 must exist');

  const recorded = fs.readFileSync(shaPath, 'utf8').trim();
  assert.match(recorded, /^[0-9a-f]{64}$/, 'sn_telemetry.sha256 must be exact 64-char lowercase hex');

  const actual = crypto.createHash('sha256').update(fs.readFileSync(exePath)).digest('hex');
  assert.equal(actual, recorded, 'sn_telemetry.sha256 must match compiled sn_telemetry.exe byte-for-byte');
  assert.equal(typeof telemetryService.verifyBinaryIntegrity, 'function');
  assert.equal(telemetryService.verifyBinaryIntegrity(exePath, recorded), true);
});

test('verifyBinaryIntegrity rejects 1-byte tamper, truncated hashes, and missing files', () => {
  const { verifyBinaryIntegrity } = require(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'));
  const exePath = path.join(ROOT, 'electron', 'native', 'sn_telemetry.exe');
  const recorded = fs.readFileSync(path.join(ROOT, 'electron', 'native', 'sn_telemetry.sha256'), 'utf8').trim();

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage1-tamper-'));
  try {
    const tamperedExe = path.join(tmpDir, 'sn_telemetry.exe');
    const buf = Buffer.from(fs.readFileSync(exePath));
    const mid = Math.floor(buf.length / 2);
    buf[mid] = buf[mid] ^ 0x01;
    fs.writeFileSync(tamperedExe, buf);

    assert.equal(verifyBinaryIntegrity(tamperedExe, recorded), false, '1-byte tamper must be rejected');
    assert.equal(verifyBinaryIntegrity(exePath, recorded.slice(0, 12)), false, 'truncated hash must be rejected');
    assert.equal(verifyBinaryIntegrity(exePath, recorded.toUpperCase()), false, 'non-lowercase hash must be rejected');
    assert.equal(verifyBinaryIntegrity(path.join(tmpDir, 'missing.exe'), recorded), false, 'missing file must be rejected');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('telemetry-service bans %LOCALAPPDATA% compile/spawn when elevated or packaged', async () => {
  const telemetryService = require(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'));
  const { NativeTelemetryService } = telemetryService;
  assert.equal(typeof NativeTelemetryService, 'function');

  // 1. Restricted context returns ONLY verified unpacked prebuilt binary and never touches %LOCALAPPDATA%
  const svc = new NativeTelemetryService();
  let binDirCalled = false;
  svc.resolveBinDir = () => {
    binDirCalled = true;
    throw new Error('Must not access %LOCALAPPDATA% binDir when elevated or packaged');
  };
  svc.cachedExePath = path.join(
    process.env.LOCALAPPDATA || os.tmpdir(),
    'PCCleanerSuite',
    'bin',
    'sn_telemetry_forged.exe'
  );

  const elevatedPath = await svc.ensureCompiledBinary({ isElevated: true, isPackaged: false });
  const packagedPath = await svc.ensureCompiledBinary({ isElevated: false, isPackaged: true });
  const expectedPrebuilt = path.resolve(svc.resolvePrebuiltBinary());

  assert.equal(elevatedPath, expectedPrebuilt);
  assert.equal(packagedPath, expectedPrebuilt);
  assert.equal(binDirCalled, false);
  assert.equal(telemetryService.isInLocalAppData(elevatedPath), false);

  // 2. If prebuilt binary is tampered in elevated/packaged mode, refuse without fallback to %LOCALAPPDATA%
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage1-svc-'));
  try {
    const forgedExe = path.join(tmpDir, 'sn_telemetry.exe');
    const badStamp = path.join(tmpDir, 'sn_telemetry.sha256');
    const origBuf = Buffer.from(fs.readFileSync(expectedPrebuilt));
    origBuf[origBuf.length - 1] ^= 0xff;
    fs.writeFileSync(forgedExe, origBuf);
    fs.writeFileSync(badStamp, fs.readFileSync(svc.resolvePrebuiltStamp(), 'utf8'), 'utf8');

    const svcTampered = new NativeTelemetryService();
    svcTampered.resolvePrebuiltBinary = () => forgedExe;
    svcTampered.resolvePrebuiltStamp = () => badStamp;
    svcTampered.resolveBinDir = () => {
      throw new Error('Must not compile in %LOCALAPPDATA% on tamper when elevated/packaged');
    };

    assert.equal(await svcTampered.ensureCompiledBinary({ isElevated: true }), null);
    assert.equal(await svcTampered.ensureCompiledBinary({ isPackaged: true }), null);

    svcTampered.wantHw = true;
    await svcTampered.syncProcess({ isElevated: true });
    assert.equal(svcTampered.proc, null, 'syncProcess must not spawn tampered binary');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('scheduler.js defaults to RunLevel Limited, skips RAM trim during protected game/fullscreen, and bans Highest on %LOCALAPPDATA%', async () => {
  const scheduler = require(path.join(ROOT, 'electron', 'engines', 'scheduler.js'));
  const schedulerSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'scheduler.js'), 'utf8');

  // Verify createScheduledTask defaults to Limited (never Highest on %LOCALAPPDATA%)
  assert.match(schedulerSrc, /runLevel\s*=\s*'Limited'/);
  assert.match(schedulerSrc, /useElevated\s*\?\s*'Highest'\s*:\s*'Limited'/);
  assert.doesNotMatch(schedulerSrc, /let res = await runPowerShell\(buildScript\('Highest'\)/);

  // Verify elevated path is strictly ProgramData\SkullNeelsPCSuite\scripts with disabled inheritance & SYSTEM/Admin/Users ACLs
  const elevatedDir = scheduler.getElevatedMaintenanceScriptsDir();
  assert.match(elevatedDir, /SkullNeelsPCSuite[\\/]scripts$/i);
  assert.equal(scheduler.isUserWritableStagePath(elevatedDir), false);
  assert.equal(scheduler.isUserWritableStagePath(scheduler.getMaintenanceDir()), true);
  assert.match(schedulerSrc, /\/inheritance:r/);
  assert.match(schedulerSrc, /S-1-5-18/);
  assert.match(schedulerSrc, /S-1-5-32-544/);
  assert.match(schedulerSrc, /S-1-5-32-545/);

  // Runtime refusal check: registerInteractiveTaskPs MUST refuse Highest pointing to %LOCALAPPDATA%
  const localPs1 = path.join(scheduler.getMaintenanceDir(), 'silent_maintenance.ps1');
  const blockedRes = await scheduler.registerInteractiveTaskPs({
    taskName: scheduler.TASK_NAME,
    triggerPs: '$trigger = New-ScheduledTaskTrigger -AtLogOn -User $userId',
    execute: 'powershell.exe',
    argumentsStr: `-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${localPs1}"`,
    workingDir: scheduler.getMaintenanceDir(),
    runLevel: 'Highest'
  });
  assert.notEqual(blockedRes.code, 0, 'Must refuse RunLevel Highest targeting %LOCALAPPDATA% script');
  assert.match(blockedRes.stderr, /Security policy violation/i);

  // Also refuse Highest targeting any non-ProgramData path for SkullNeelMaintenance
  const nonAdminRes = await scheduler.registerInteractiveTaskPs({
    taskName: scheduler.TASK_NAME,
    triggerPs: '$trigger = New-ScheduledTaskTrigger -AtLogOn -User $userId',
    execute: 'powershell.exe',
    argumentsStr: `-File "C:\\CustomUserDir\\silent_maintenance.ps1"`,
    workingDir: 'C:\\CustomUserDir',
    runLevel: 'Highest'
  });
  assert.notEqual(nonAdminRes.code, 0, 'Must refuse RunLevel Highest outside ProgramData scripts dir');

  // Verify maintenance script skips RAM trim when protected game/anti-cheat or fullscreen app is active
  const psBody = scheduler.buildMaintenanceScriptBody();
  assert.match(psBody, /SHQueryUserNotificationState/);
  assert.match(psBody, /IsFullscreenAppActive/);
  assert.match(psBody, /\$skipTrim\s*=\s*\$true/);
  assert.match(psBody, /vgc|easyanticheat|battleye/i);
  assert.match(psBody, /steamapps\[\\\\\/\]common/i);

  // Validate PowerShell AST syntax of generated silent_maintenance.ps1
  const systemInfo = require(path.join(ROOT, 'electron', 'engines', 'system-info.js'));
  const psEscapedBody = psBody.replace(/'/g, "''");
  const parseRes = await systemInfo.runPowerShellFile(
    `$errs = $null; $null = [System.Management.Automation.Language.Parser]::ParseInput('${psEscapedBody}', [ref]$null, [ref]$errs); Write-Output $errs.Count`,
    10000
  );
  assert.equal(parseRes.code, 0);
  assert.equal(parseRes.stdout.trim(), '0', 'Generated silent_maintenance.ps1 must have zero PowerShell syntax errors');

  // Verify verifyProtectedAcl rejects an ordinary temp dir with inherited/user-writable ACLs
  const looseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage1-loose-'));
  try {
    assert.equal(await scheduler.verifyProtectedAcl(looseDir), false);
  } finally {
    fs.rmSync(looseDir, { recursive: true, force: true });
    systemInfo.shutdownPowerShellWorker();
  }
});

test('package.json dist* scripts invoke npm run build:native before electron-builder', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  for (const key of ['dist', 'dist:portable', 'dist:installer']) {
    const script = pkg.scripts[key];
    assert.ok(script, `Missing script ${key}`);
    const buildNativeIdx = script.indexOf('npm run build:native');
    const builderIdx = script.indexOf('electron-builder');
    assert.ok(buildNativeIdx !== -1, `${key} must run npm run build:native`);
    assert.ok(builderIdx !== -1, `${key} must invoke electron-builder`);
    assert.ok(buildNativeIdx < builderIdx, `${key} must run build:native BEFORE electron-builder`);
  }
});

test('Electron mainWindow enables sandbox: true, preload uses only electron IPC, and index.html CSP omits unsafe-inline from script-src', () => {
  const mainJs = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(ROOT, 'electron', 'preload.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  assert.match(mainJs, /nodeIntegration:\s*false/);
  assert.match(mainJs, /contextIsolation:\s*true/);
  assert.match(mainJs, /sandbox:\s*true/);
  assert.doesNotMatch(mainJs, /sandbox:\s*false/);

  // Ensure preload only requires electron (sandbox-compatible)
  const requires = [...preloadJs.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]);
  assert.deepEqual(requires, ['electron'], 'preload.js must only require electron under sandbox: true');

  // Parse CSP meta tag
  const cspMatch = indexHtml.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  assert.ok(cspMatch, 'index.html must define Content-Security-Policy meta tag');
  const csp = cspMatch[1];
  const scriptSrc = csp.split(';').map(s => s.trim()).find(s => s.startsWith('script-src '));
  const defaultSrc = csp.split(';').map(s => s.trim()).find(s => s.startsWith('default-src '));
  assert.ok(scriptSrc, 'CSP must define script-src');
  assert.equal(scriptSrc.includes("'unsafe-inline'"), false, 'script-src must NOT allow unsafe-inline');
  if (defaultSrc) {
    assert.equal(defaultSrc.includes("'unsafe-inline'"), false, 'default-src must NOT allow unsafe-inline');
  }
});

test('runPowerShellFile uses -EncodedCommand for <=6000 chars and private owner-scoped temp dir with unconditional cleanup for >6000 chars', async () => {
  const systemInfo = require(path.join(ROOT, 'electron', 'engines', 'system-info.js'));
  assert.equal(systemInfo.PS_ENCODED_COMMAND_MAX_CHARS, 6000);

  const beforeDirs = new Set(
    fs.readdirSync(os.tmpdir()).filter(name => name.startsWith('sn-ps-'))
  );
  const hadLegacyDir = fs.existsSync(path.join(os.tmpdir(), 'pccleaner_scripts'));

  // 1. Short command <= 6000 chars -> -EncodedCommand, zero temp dirs or .ps1 created
  const shortRes = await systemInfo.runPowerShellFile('Write-Output "SHORT_ENC_OK"', 10000);
  assert.equal(shortRes.code, 0);
  assert.equal(shortRes.stdout, 'SHORT_ENC_OK');

  const afterShortDirs = fs.readdirSync(os.tmpdir()).filter(name => name.startsWith('sn-ps-') && !beforeDirs.has(name));
  assert.equal(afterShortDirs.length, 0, 'Scripts <= 6000 chars must not create any temp script dir on disk');
  if (!hadLegacyDir) {
    assert.equal(fs.existsSync(path.join(os.tmpdir(), 'pccleaner_scripts')), false, 'Legacy predictable pccleaner_scripts dir must not be created');
  }

  // 2. Large command > 6000 chars -> private owner-scoped dir + unconditional unlink in finally
  const pad = '# ' + 'x'.repeat(6050) + '\n';
  const largeOk = await systemInfo.runPowerShellFile(`${pad}Write-Output "LARGE_FILE_OK"`, 15000);
  assert.equal(largeOk.code, 0);
  assert.equal(largeOk.stdout, 'LARGE_FILE_OK');

  const privDir = await systemInfo.ensurePrivatePsTempDir();
  assert.ok(fs.existsSync(privDir), 'Private PowerShell temp dir should exist');
  assert.equal(fs.readdirSync(privDir).length, 0, 'All temporary .ps1 files must be unlinked after success');

  // Verify owner-only ACL on private temp dir (no BUILTIN\Users or Everyone)
  if (process.platform === 'win32') {
    const icaclsOut = execFileSync('icacls.exe', [privDir], { encoding: 'utf8' });
    assert.doesNotMatch(icaclsOut, /BUILTIN\\Users|Everyone|NT AUTHORITY\\Authenticated Users/i);
  }

  // 3. Large command failing with non-zero exit must STILL unlink .ps1 unconditionally
  const largeFail = await systemInfo.runPowerShellFile(`${pad}exit 7`, 15000);
  assert.equal(largeFail.code, 7);
  assert.equal(fs.readdirSync(privDir).length, 0, 'All temporary .ps1 files must be unlinked after failure');

  systemInfo.shutdownPowerShellWorker();
});
