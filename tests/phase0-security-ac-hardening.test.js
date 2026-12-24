const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { escapePsSingle } = require('../electron/engines/system-info');
const anticheatGuard = require('../electron/engines/anticheat-guard');
const appstore = require('../electron/engines/appstore');
const scheduler = require('../electron/engines/scheduler');
const tools = require('../electron/engines/tools');
const universalSuite = require('../electron/engines/universal-suite');

const ROOT = path.resolve(__dirname, '..');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// ---------------------------------------------------------------------------
// 1. Centralized Unicode-safe escapePsSingle()
// ---------------------------------------------------------------------------
test('Phase 0 #1: escapePsSingle escapes ASCII and Unicode smart single quotes and strips CRLF/NUL', () => {
  const input = "a'b\u2018c\u2019d\u201Ae\u201Bf\r\ng\0h";
  assert.equal(escapePsSingle(input), "a''b''c''d''e''f  g h");
});

test('Phase 0 #1: win-branding, network, scheduler, tools, and updater reuse escapePsSingle without raw replace', () => {
  const files = [
    'electron/win-branding.js',
    'electron/engines/network.js',
    'electron/engines/scheduler.js',
    'electron/engines/tools.js',
    'electron/engines/updater.js'
  ];
  for (const rel of files) {
    const src = readRepo(rel);
    assert.match(src, /escapePsSingle/, `${rel} must import/use escapePsSingle`);
    assert.doesNotMatch(src, /\.replace\(\/'\/g,\s*"''"\)/, `${rel} must not use raw .replace(/'/g, "''")`);
  }
  const winBrandSrc = readRepo('electron/win-branding.js');
  assert.doesNotMatch(winBrandSrc, /function escapePsSingle\s*\(/, 'win-branding.js must not define duplicate escapePsSingle');
  const schedSrc = readRepo('electron/engines/scheduler.js');
  assert.doesNotMatch(schedSrc, /function escapePsSingle\s*\(/, 'scheduler.js must not define duplicate escapePsSingle');
});

// ---------------------------------------------------------------------------
// 2. Safe PS interpolation in uninstaller.js and optimizer.js
// ---------------------------------------------------------------------------
test('Phase 0 #2: uninstaller.js uses base64 UTF-8 JSON and optimizer.js uses single-quoted Description', () => {
  const uninstSrc = readRepo('electron/engines/uninstaller.js');
  assert.match(uninstSrc, /FromBase64String\(/, 'uninstaller.js must pass payload via UTF-8 base64 JSON');
  assert.match(uninstSrc, /ConvertFrom-Json/, 'uninstaller.js must decode payload with ConvertFrom-Json');

  const optSrc = readRepo('electron/engines/optimizer.js');
  assert.match(optSrc, /\$desc\s*=\s*'\$\{escapePsSingle\(/, 'optimizer.js must single-quote $desc via escapePsSingle');
  assert.match(optSrc, /-Description \$desc\b/, 'optimizer.js must pass -Description $desc');
});

// ---------------------------------------------------------------------------
// 3. network.js hardening
// ---------------------------------------------------------------------------
test('Phase 0 #3: network.js renames $pId to $targetPid, checks lstatSync before icacls /deny, drops pccleaner_scripts bypass, normalizes paths', () => {
  const netSrc = readRepo('electron/engines/network.js');
  const guardStart = netSrc.indexOf('async function enforceBlockedProcessGuard');
  assert.ok(guardStart !== -1, 'enforceBlockedProcessGuard must exist');
  const guardEnd = netSrc.indexOf('\n}', guardStart + 1200);
  const guardBody = netSrc.slice(guardStart, guardEnd === -1 ? guardStart + 3500 : guardEnd);

  assert.doesNotMatch(guardBody, /\$pId\b/, 'enforceBlockedProcessGuard must not shadow automatic $PID with $pId');
  assert.match(guardBody, /\$targetPid\b/, 'enforceBlockedProcessGuard must use $targetPid');
  assert.match(guardBody, /\$targetPid -eq \$PID/, 'enforceBlockedProcessGuard must guard against killing self ($PID)');
  assert.match(guardBody, /resolveSystemBinary\('tasklist\.exe'\)/, 'enforceBlockedProcessGuard must resolve tasklist.exe');

  assert.match(netSrc, /lstatSync[\s\S]{0,180}!lstat\.isSymbolicLink\(\) && lstat\.isFile\(\)/, 'network.js must verify non-symlink regular file before icacls /deny');
  assert.doesNotMatch(netSrc, /includes\('pccleaner_scripts'\)/, 'network.js must remove pccleaner_scripts bypass');
  assert.match(netSrc, /path\.win32\.normalize/, 'network.js normalizePathKey must use path.win32.normalize');
});

// ---------------------------------------------------------------------------
// 4. appstore.js catalog allowlist enforcement
// ---------------------------------------------------------------------------
test('Phase 0 #4: appstore.installCatalogApp rejects unknown appId even with caller-supplied wingetId/name', async () => {
  const res = await appstore.installCatalogApp({
    appId: 'not-in-catalog-xyz',
    wingetId: 'Evil.Package',
    name: 'Evil Package'
  });
  assert.equal(res.success, false);
  assert.equal(res.rejected, true);
});

// ---------------------------------------------------------------------------
// 5. anticheat-guard.js hardening & enforcement
// ---------------------------------------------------------------------------
test('Phase 0 #5: anticheat-guard blocks .. traversal, 8.3 short paths, ControlSet001 subkeys, explorer, origin, and League of Legends', () => {
  assert.equal(anticheatGuard.isProtectedProcessName('explorer.exe'), true);
  assert.equal(anticheatGuard.isProtectedProcessName('Origin.exe'), true);
  assert.equal(anticheatGuard.isProtectedProcessName('League of Legends.exe'), true);
  assert.equal(anticheatGuard.isProtectedPath('C:\\Temp\\foo\\..\\Riot Games\\VALORANT\\val.exe'), true);
  // Unresolved 8.3 short path must fail closed
  assert.equal(anticheatGuard.isProtectedPath('C:\\NONEXIST~1\\PROGRA~1\\foo.exe'), true);
  // ControlSet001 and nested Parameters subkey (no trailing $ anchor)
  assert.equal(anticheatGuard.isProtectedRegistryPath('HKLM\\SYSTEM\\ControlSet001\\Services\\vgk\\Parameters'), true);
  assert.equal(anticheatGuard.isProtectedRegistryPath('HKLM\\SYSTEM\\CurrentControlSet\\Services\\BEService\\Parameters'), true);
  // Benign control remains allowed
  assert.equal(anticheatGuard.isProtectedRegistryPath('HKLM\\SYSTEM\\CurrentControlSet\\Services\\MyBenignSvc\\Parameters'), false);
});

test('Phase 0 #5: uninstaller.js, tools.js, and universal-suite.js enforce anticheat-guard', () => {
  const uninstSrc = readRepo('electron/engines/uninstaller.js');
  const runNativeIdx = uninstSrc.indexOf('async function runNativeUninstaller');
  assert.ok(runNativeIdx !== -1);
  assert.match(uninstSrc.slice(runNativeIdx, runNativeIdx + 1800), /anticheatGuard|isProtectedPath|isProtectedProcessName/);

  const uninstAppIdx = uninstSrc.indexOf('async function uninstallApplication');
  assert.ok(uninstAppIdx !== -1);
  assert.match(uninstSrc.slice(uninstAppIdx, uninstAppIdx + 1800), /anticheatGuard|isProtectedPath|isProtectedProcessName/);

  const toolsSrc = readRepo('electron/engines/tools.js');
  const cleanDirIdx = toolsSrc.indexOf('async function cleanEmptyDirsAndBrokenShortcuts');
  assert.ok(cleanDirIdx !== -1);
  assert.match(toolsSrc.slice(cleanDirIdx, cleanDirIdx + 800), /isProtectedPath\(/);

  const usSrc = readRepo('electron/engines/universal-suite.js');
  assert.match(usSrc, /anticheatGuard\.isProtectedPath\(/);
});

// ---------------------------------------------------------------------------
// 6. telemetry_native.cs regex parity & two-step OpenProcess
// ---------------------------------------------------------------------------
test('Phase 0 #6: telemetry_native.cs matches anticheat-guard regexes 1:1 and uses two-step OpenProcess', () => {
  const cs = readRepo('electron/engines/telemetry_native.cs');
  const extract = (name) => {
    const m = cs.match(new RegExp(`static readonly Regex ${name}\\s*=\\s*new Regex\\(\\s*@"([^"]+)"`));
    assert.ok(m, `${name} must exist in telemetry_native.cs`);
    return m[1].replace(/""/g, '"');
  };
  assert.equal(extract('ProtectedTrimProcessRegex'), anticheatGuard.PS_PROTECTED_PROCESS_PATTERN);
  assert.equal(extract('ProtectedTrimPathRegex'), anticheatGuard.PS_PROTECTED_PATH_PATTERN);

  const trimStart = cs.indexOf('static int TrimWorkingSetsOneShot()');
  const trimEnd = cs.indexOf('static extern int', trimStart);
  const trimBody = cs.slice(trimStart, trimEnd === -1 ? trimStart + 4500 : trimEnd);
  assert.match(trimBody, /OpenProcess\(PROCESS_QUERY_LIMITED_INFORMATION,/);
  assert.match(trimBody, /OpenProcess\(PROCESS_SET_QUOTA,/);
  assert.doesNotMatch(trimBody, /PROCESS_SET_QUOTA\s*\|\s*PROCESS_QUERY_LIMITED_INFORMATION/);
  assert.doesNotMatch(trimBody, /PROCESS_ALL_ACCESS/);
});

// ---------------------------------------------------------------------------
// 7. scheduler.js hardening
// ---------------------------------------------------------------------------
test('Phase 0 #7: scheduler.js drops stale AC pattern, checks USERPROFILE/homedir, enforces parentDir ACLs, removes Remove-Item -Recurse, stores elevated logs in ProgramData', () => {
  const schedSrc = readRepo('electron/engines/scheduler.js');
  assert.doesNotMatch(schedSrc, /PS_ACTIVE_GAMING_OR_AC_PROC_PATTERN/, 'stale duplicate AC pattern must be removed');
  assert.match(schedSrc, /PS_PROTECTED_PROCESS_PATTERN/, 'scheduler.js must reuse shared PS_PROTECTED_PROCESS_PATTERN');
  assert.match(schedSrc, /process\.env\.USERPROFILE/);
  assert.match(schedSrc, /os\.homedir\(\)/);

  // USERPROFILE/homedir must be flagged user-writable
  assert.equal(scheduler.isUserWritableStagePath(path.join(os.homedir(), 'evil.ps1')), true);
  assert.equal(scheduler.isUserWritableStagePath('%USERPROFILE%\\evil.ps1'), true);

  // parentDir ACL applied before scriptsDir creation and verified on register/run
  assert.match(schedSrc, /applyProtectedAcl\(parentDir,\s*true\)/);
  assert.match(schedSrc, /verifyProtectedAcl\(parentDir\)/);
  assert.match(schedSrc, /verifyProtectedAcl\(path\.dirname\(elevatedDir\)\)/);

  // Maintenance script body must avoid recursive Remove-Item / Get-ChildItem
  const body = scheduler.buildMaintenanceScriptBody({ elevated: true, maintenanceDir: 'C:\\ProgramData\\SkullNeelsPCSuite' });
  assert.doesNotMatch(body, /Remove-Item[^\n]*-Recurse/i);
  assert.doesNotMatch(body, /Get-ChildItem[^\n]*-Recurse/i);
  assert.match(body, /System\.Collections\.Generic\.Stack\[string\]/);
  assert.match(body, /C:\\ProgramData\\SkullNeelsPCSuite[\\/]+last_maintenance\.json/);
});

// ---------------------------------------------------------------------------
// 8. cleaner.js ReparsePoint-safe walker, accurate locked capture, try/finally
// ---------------------------------------------------------------------------
test('Phase 0 #8: cleaner.js eliminates Get-ChildItem -Recurse, captures locked metadata before try, and wraps service stop/start in try/finally', () => {
  const cleanerSrc = readRepo('electron/engines/cleaner.js');
  assert.doesNotMatch(cleanerSrc, /Get-ChildItem[^\n]*-Recurse/i, 'cleaner.js must not use Get-ChildItem -Recurse');
  assert.match(cleanerSrc, /buildReparseSafeWalkPs/);
  assert.match(cleanerSrc, /\$fileName = \$item\.Name/);
  assert.match(cleanerSrc, /\$len = \[int64\]\$item\.Length/);
  assert.match(cleanerSrc, /try\s*\{[\s\S]*?Stop-Service[\s\S]*?\}\s*finally\s*\{[\s\S]*?Start-Service/);
});

// ---------------------------------------------------------------------------
// 9. tools.js Wi-Fi key reveal & XML hardening
// ---------------------------------------------------------------------------
test('Phase 0 #9: tools.js rejects Enterprise/non-open XML without sharedKey, keeps Open accurate, and enforces exact SSID match & zero-fill', async () => {
  const entXml = '<WLANProfile><name>Corp</name><MSM><security><authEncryption><authentication>WPA2</authentication></authEncryption></security></MSM></WLANProfile>';
  const entRes = tools.extractKeyFromWlanXml(entXml);
  assert.equal(entRes.success, false);
  assert.equal(entRes.isEnterprise, true);
  assert.notEqual(entRes.password, 'None / Open');

  const openXml = '<WLANProfile><name>Cafe</name><MSM><security><authEncryption><authentication>open</authentication></authEncryption></security></MSM></WLANProfile>';
  const openRes = tools.extractKeyFromWlanXml(openXml);
  assert.equal(openRes.success, true);
  assert.equal(openRes.isOpen, true);
  assert.equal(openRes.password, 'None / Open');

  // Wrong SSID XML must be rejected (no fallback to first XML)
  const mismatchRes = await tools.revealWifiKey('TargetSSID', {
    skipAclHardening: true,
    execNetshFn: async (args) => {
      const folderArg = args.find((a) => a.startsWith('folder='));
      const dir = folderArg.slice('folder='.length);
      fs.writeFileSync(path.join(dir, 'other.xml'), '<WLANProfile><name>OtherSSID</name><MSM><security><sharedKey><keyMaterial>Secret123</keyMaterial></sharedKey></security></MSM></WLANProfile>');
      return { code: 0, stdout: '', stderr: '' };
    }
  });
  assert.equal(mismatchRes.success, false);
  assert.equal(mismatchRes.password, '');

  const toolsSrc = readRepo('electron/engines/tools.js');
  assert.match(toolsSrc, /String\.fromCodePoint/);
  assert.doesNotMatch(toolsSrc, /String\.fromCharCode/);
  assert.match(toolsSrc, /resolveSystemBinary\('powershell\.exe'\)/);
  assert.match(toolsSrc, /resolveSystemBinary\('icacls\.exe'\)/);
  assert.match(toolsSrc, /Buffer\.alloc\(st\.size,\s*0\)/);
  assert.match(toolsSrc, /if\s*\(!aclOk\)/);
});

// ---------------------------------------------------------------------------
// 10. win-branding.js Electron.lnk cleanup guard
// ---------------------------------------------------------------------------
test('Phase 0 #10: win-branding.js gates Electron.lnk cleanup on !app.isPackaged and exact resolved repo root', () => {
  const wb = readRepo('electron/win-branding.js');
  assert.match(wb, /const isDevElectronLnk = !app\.isPackaged\b/);
  assert.match(wb, /if \(process\.platform !== 'win32' \|\| app\.isPackaged\) return false;/);
  assert.doesNotMatch(wb, /if\s*\(!info\)/);
  assert.match(wb, /path\.resolve\(__dirname,\s*'\.\.',\s*'node_modules',\s*'electron',\s*'dist',\s*'electron\.exe'\)/);
});

// ---------------------------------------------------------------------------
// 11. universal-suite.js async bounded capture scan & delete safety
// ---------------------------------------------------------------------------
test('Phase 0 #11: universal-suite.js scanGameCaptures is async/bounded and deleteGameCaptures refuses outside-root/symlink/protected targets', async () => {
  const scanPromise = universalSuite.scanGameCaptures({ maxFiles: 5, maxEntries: 50, timeoutMs: 2000 });
  assert.ok(scanPromise instanceof Promise, 'scanGameCaptures must be async');
  const scanRes = await scanPromise;
  assert.equal(scanRes.ok, true);
  assert.equal(typeof scanRes.scannedEntries, 'number');
  assert.equal(typeof scanRes.truncated, 'boolean');

  const outsideTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-phase0-outside-'));
  const outsideFile = path.join(outsideTmp, 'keep.mp4');
  fs.writeFileSync(outsideFile, 'data');
  try {
    const delRes = await universalSuite.deleteGameCaptures([outsideFile], { permanent: true });
    assert.equal(delRes.deletedCount, 0);
    assert.equal(delRes.failed.length, 1);
    assert.equal(fs.existsSync(outsideFile), true);
  } finally {
    fs.rmSync(outsideTmp, { recursive: true, force: true });
  }

  const usSrc = readRepo('electron/engines/universal-suite.js');
  assert.match(usSrc, /fs\.lstatSync\(fp\)/);
  assert.match(usSrc, /fs\.realpathSync\(fp\)/);
  assert.match(usSrc, /isAllowedSteamCaptureSubpath/);
});

// ---------------------------------------------------------------------------
// 12. game-profiles.js resolveSystemBinary & manifest path containment
// ---------------------------------------------------------------------------
test('Phase 0 #12: game-profiles.js uses resolveSystemBinary and checks manifest path containment', () => {
  const gp = readRepo('electron/engines/game-profiles.js');
  assert.doesNotMatch(gp, /execFile(?:Sync)?\(\s*'(?:tasklist\.exe|reg|reg\.exe|powershell\.exe)'/i);
  assert.match(gp, /resolveSystemBinary\('tasklist\.exe'\)/);
  assert.match(gp, /function isManifestPathInsideRoot/);
  assert.ok((gp.match(/isManifestPathInsideRoot\(/g) || []).length >= 4);
});
