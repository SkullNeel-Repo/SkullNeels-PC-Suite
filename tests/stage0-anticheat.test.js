const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const guard = require('../electron/engines/anticheat-guard');
const optimizer = require('../electron/engines/optimizer');
const cleaner = require('../electron/engines/cleaner');
const network = require('../electron/engines/network');
const uninstaller = require('../electron/engines/uninstaller');
const verifier = require('../scripts/verify-anticheat-policy');

const REPO_ROOT = path.resolve(__dirname, '..');

test('ANTI_CHEAT_POLICY.md exists and anticheat-guard exports required API', () => {
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'ANTI_CHEAT_POLICY.md')));
  assert.ok(guard.PROTECTED_PROCESS_REGEX instanceof RegExp);
  assert.ok(guard.PROTECTED_PATH_REGEX instanceof RegExp);
  assert.ok(guard.PROTECTED_SERVICE_REGEX instanceof RegExp);
  assert.ok(guard.PROTECTED_REGISTRY_REGEX instanceof RegExp);
  assert.equal(typeof guard.isProtectedProcessName, 'function');
  assert.equal(typeof guard.isProtectedPath, 'function');
  assert.equal(typeof guard.isProtectedService, 'function');
  assert.equal(typeof guard.isProtectedRegistryPath, 'function');
  assert.equal(typeof guard.PS_PROTECTED_PROCESS_PATTERN, 'string');
  assert.equal(typeof guard.PS_PROTECTED_PATH_PATTERN, 'string');
  assert.ok(guard.PS_PROTECTED_PROCESS_PATTERN.length > 50);
  assert.ok(guard.PS_PROTECTED_PATH_PATTERN.length > 50);
  assert.ok(!guard.PS_PROTECTED_PROCESS_PATTERN.includes("'"));
  assert.ok(!guard.PS_PROTECTED_PATH_PATTERN.includes("'"));
  assert.doesNotThrow(() => new RegExp(guard.PS_PROTECTED_PROCESS_PATTERN, 'i'));
  assert.doesNotThrow(() => new RegExp(guard.PS_PROTECTED_PATH_PATTERN, 'i'));
});

test('isProtectedProcessName protects all mandatory anti-cheats', () => {
  const antiCheatProcesses = [
    'vgc', 'vgc.exe', 'vgk', 'vgk.sys', 'vgtray.exe', 'vanguard_service.exe',
    'faceit.exe', 'faceitclient.exe', 'faceitservice.exe',
    'EasyAntiCheat.exe', 'EasyAntiCheat_EOS.exe', 'eac.exe', 'eac_launcher.exe',
    'BEService.exe', 'BEDaisy.sys', 'beclient_x64.exe', 'BattlEye.exe',
    'ricochet.exe', 'PnkBstrA.exe', 'PnkBstrB.exe', 'punkbuster.exe',
    'nProtect.exe', 'GameGuard.des', 'GameMon64.exe',
    'xhunter1.sys', 'wellbia.exe', 'xigncode.exe',
    'HoYoKProtect.sys', 'mhyprot2.sys', 'mhyprot3.sys',
    'SGuard64.exe', 'SGuardSvc64.exe', 'TenProtect.exe',
    'equ8.exe', 'NEACSafe64.exe', 'akros.exe', 'esportal.exe',
    'challengermode.exe', 'fairfight.exe', 'AntiCheat.exe'
  ];
  for (const name of antiCheatProcesses) {
    assert.equal(guard.isProtectedProcessName(name), true, `Expected anti-cheat process protected: ${name}`);
  }
});

test('isProtectedProcessName protects all mandatory game launchers and OS core/security processes', () => {
  const launchersAndCore = [
    // Launchers
    'steam.exe', 'steamwebhelper.exe', 'steamservice.exe',
    'RiotClientServices.exe', 'RiotClientUx.exe',
    'EpicGamesLauncher.exe', 'EpicWebHelper.exe',
    'Battle.net.exe', 'EADesktop.exe', 'EABackgroundService.exe', 'Origin.exe',
    'UbisoftConnect.exe', 'upc.exe', 'GalaxyClient.exe', 'gog.exe',
    'XboxPcApp.exe', 'GamingServices.exe', 'GamingServicesNet.exe',
    // OS Core & Security
    'System', 'Registry', 'smss.exe', 'csrss.exe', 'wininit.exe', 'services.exe',
    'lsass.exe', 'lsaiso.exe', 'dwm.exe', 'audiodg.exe',
    'MsMpEng.exe', 'NisSrv.exe', 'SecurityHealthService.exe', 'SecurityHealthSystray.exe',
    'SmartScreen.exe',
    // Full path input normalization
    'C:\\Program Files\\Riot Vanguard\\vgc.exe'
  ];
  for (const name of launchersAndCore) {
    assert.equal(guard.isProtectedProcessName(name), true, `Expected launcher/OS core protected: ${name}`);
  }
});

test('isProtectedProcessName allows normal user applications', () => {
  const normalApps = [
    'chrome.exe', 'msedge.exe', 'firefox.exe', 'brave.exe', 'opera.exe',
    'notepad.exe', 'notepad++.exe', 'calc.exe', 'vlc.exe', 'spotify.exe',
    'code.exe', 'node.exe', 'python.exe', '7zFM.exe', 'WinRAR.exe',
    'discord.exe', 'slack.exe', 'ms-teams.exe', 'zoom.exe', 'obs64.exe',
    '', null, undefined
  ];
  for (const name of normalApps) {
    assert.equal(guard.isProtectedProcessName(name), false, `Expected normal app allowed: ${String(name)}`);
  }
});

test('isProtectedPath protects anti-cheat, game library, and OS core paths while allowing temp/normal paths', () => {
  const protectedPaths = [
    'C:\\Program Files\\Riot Vanguard\\vgc.exe',
    'C:\\Windows\\System32\\drivers\\vgk.sys',
    'C:\\Windows\\vgkbootstatus.dat',
    'C:\\Program Files (x86)\\EasyAntiCheat_EOS\\EasyAntiCheat_EOS.exe',
    'C:\\Program Files (x86)\\Common Files\\BattlEye\\BEService.exe',
    'C:\\Users\\Alice\\AppData\\Local\\Temp\\faceit_ac.log',
    'C:\\Users\\Alice\\AppData\\Local\\Temp\\eac_setup.tmp',
    'D:\\SteamLibrary\\steamapps\\common\\Counter-Strike Global Offensive\\game\\bin\\win64\\cs2.exe',
    'C:\\Program Files (x86)\\Steam\\steam.exe',
    'C:\\Riot Games\\VALORANT\\live\\VALORANT.exe',
    'C:\\Program Files\\Epic Games\\Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe',
    'C:\\Program Files (x86)\\Battle.net\\Battle.net.exe',
    'C:\\Program Files\\Electronic Arts\\EA Desktop\\EA Desktop\\EADesktop.exe',
    'C:\\Program Files (x86)\\Origin Games\\Apex\\r5apex.exe',
    'C:\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\upc.exe',
    'C:\\Program Files (x86)\\GOG Galaxy\\GalaxyClient.exe',
    'C:\\XboxGames\\Halo Infinite\\content\\Halo.exe',
    'C:\\Program Files\\WindowsApps\\Microsoft.GamingApp_1.0_x64\\XboxPcApp.exe',
    'C:\\Program Files\\Windows Defender\\MsMpEng.exe',
    'C:\\Windows\\System32\\csrss.exe'
  ];
  for (const p of protectedPaths) {
    assert.equal(guard.isProtectedPath(p), true, `Expected protected path: ${p}`);
  }

  const normalPaths = [
    'C:\\Program Files\\Mozilla Firefox\\firefox.exe',
    'C:\\Program Files\\7-Zip\\7zFM.exe',
    'C:\\Users\\Alice\\AppData\\Local\\Temp\\chrome_bits_123\\cache.tmp',
    'C:\\Users\\Alice\\AppData\\Local\\Temp\\each_item.log',
    'C:\\Users\\Alice\\AppData\\Local\\Temp\\beach.png',
    'C:\\Windows\\Temp\\installer_temp_123.log',
    'C:\\Windows\\WinSxS\\Temp\\staging.tmp',
    'C:\\ProgramData\\Microsoft\\Windows Defender\\Scans\\History\\Service\\DetectionHistory'
  ];
  for (const p of normalPaths) {
    assert.equal(guard.isProtectedPath(p), false, `Expected normal path allowed: ${p}`);
  }
});

test('isProtectedService and isProtectedRegistryPath protect anti-cheats/OS security and permit normal targets', () => {
  for (const svc of ['vgk', 'vgc', 'EasyAntiCheat', 'EasyAntiCheat_EOS', 'BEService', 'BEDaisy', 'FACEIT', 'PnkBstrA', 'xhunter1', 'HoYoKProtect', 'mhyprot3', 'SGuardSvc64', 'GamingServices', 'WinDefend', 'MpsSvc', 'TrustedInstaller']) {
    assert.equal(guard.isProtectedService(svc), true, `Expected protected service: ${svc}`);
  }
  for (const svc of ['DiagTrack', 'dmwappushservice', 'RetailDemo', 'Fax', 'SysMain', 'XblAuthManager', 'XboxGipSvc', 'MyAppUpdateSvc']) {
    assert.equal(guard.isProtectedService(svc), false, `Expected non-protected service: ${svc}`);
  }

  for (const reg of [
    'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\vgk',
    'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Services\\BEService',
    'HKLM:\\SOFTWARE\\Riot Vanguard',
    'HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam',
    'HKLM:\\SOFTWARE\\Microsoft\\Windows Defender',
    'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard',
    'HKLM:\\'
  ]) {
    assert.equal(guard.isProtectedRegistryPath(reg), true, `Expected protected registry key: ${reg}`);
  }

  for (const reg of [
    'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\7-Zip',
    'HKCU:\\Software\\Notepad++',
    'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\MyCustomAppSvc'
  ]) {
    assert.equal(guard.isProtectedRegistryPath(reg), false, `Expected normal registry key allowed: ${reg}`);
  }
});

test('optimizer, cleaner, network, and uninstaller enforce anticheat-guard protections', async () => {
  const trimPs = optimizer.buildSafeMemoryTrimPs({ countVar: '$trimCnt' });
  assert.ok(trimPs.includes('PROCESS_SET_QUOTA = 0x0100'));
  assert.ok(trimPs.includes('PROCESS_QUERY_LIMITED_INFORMATION = 0x1000'));
  assert.ok(!trimPs.includes('PROCESS_ALL_ACCESS'));
  assert.ok(trimPs.includes(guard.PS_PROTECTED_PROCESS_PATTERN));
  assert.ok(trimPs.includes(guard.PS_PROTECTED_PATH_PATTERN));

  const svcRes = await optimizer.setServiceMode('vgk', 'Disabled');
  assert.equal(svcRes.success, false);
  const startupRes = await optimizer.removeStartupProgram('vgtray', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run');
  assert.equal(startupRes.success, false);

  const cleanCloseRes = await cleaner.closeConflictingApps(['vgc.exe', 'steam.exe', 'csrss.exe']);
  assert.equal(cleanCloseRes.success, false);
  assert.deepEqual(cleanCloseRes.closed, []);
  assert.equal(cleanCloseRes.blocked.length, 3);

  const clsVgc = network.classifySocketProcess({ pid: 4444, processName: 'vgc.exe', processPath: 'D:\\Custom\\Riot Vanguard\\vgc.exe' });
  assert.equal(clsVgc.isCoreProtected, true);
  assert.equal(clsVgc.allowTerminate, false);
  assert.equal(clsVgc.allowBlock, false);

  const clsSteam = network.classifySocketProcess({ pid: 5555, processName: 'steam.exe', processPath: 'D:\\Steam\\steam.exe' });
  assert.equal(clsSteam.isCoreProtected, true);
  assert.equal(clsSteam.allowTerminate, false);
  assert.equal(clsSteam.allowBlock, false);

  const blkVgc = await network.blockProcess({ pid: 4444, processName: 'vgc.exe', processPath: 'D:\\Custom\\Riot Vanguard\\vgc.exe' });
  assert.equal(blkVgc.success, false);
  assert.equal(blkVgc.isCoreProtected, true);

  assert.equal(uninstaller.isProtectedPath('C:\\Program Files\\Riot Vanguard'), true);
  assert.equal(uninstaller.isProtectedPath('C:\\Program Files\\MyNormalApp'), false);
  assert.equal(uninstaller.isProtectedRegistryPath('HKLM:\\SYSTEM\\CurrentControlSet\\Services\\EasyAntiCheat'), true);
  assert.equal(uninstaller.isProtectedRegistryPath('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\7-Zip'), false);

  const scanRefused = await uninstaller.scanApplicationLeftovers({
    name: 'Riot Vanguard',
    installLocation: 'C:\\Program Files\\Riot Vanguard',
    registryPath: 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Riot Vanguard'
  });
  assert.equal(scanRefused.protectedRefused, true);
  assert.deepEqual(scanRefused.fileItems, []);
  assert.deepEqual(scanRefused.registryItems, []);
});

test('verify-anticheat-policy passes on repo and flags forbidden APIs synthetically', () => {
  const repoResult = verifier.verifyAntiCheatPolicy(REPO_ROOT);
  assert.equal(repoResult.ok, true, `Repo verification failed: ${JSON.stringify(repoResult.violations)}`);
  assert.ok(repoResult.scannedFiles > 20);

  const samples = [
    'const drv = "WinRing0x64.sys";',
    'ReadProcessMemory(hProc, addr, buf, sz, out read);',
    'WriteProcessMemory(hProc, addr, buf, sz, out written);',
    'VirtualAllocEx(hProc, IntPtr.Zero, 4096, 0x3000, 0x40);',
    'CreateRemoteThread(hProc, IntPtr.Zero, 0, fn, arg, 0, out tid);',
    'SetWindowsHookExW(13, cb, mod, 0);',
    'OpenProcess(PROCESS_ALL_ACCESS, false, pid);',
    'OpenProcess(0x1F0FFF, false, pid);',
    'bcdedit /set testsigning on',
    'Add-MpPreference -ExclusionPath C:\\temp',
    'Set-MpPreference -DisableRealtimeMonitoring $true',
    'win.setIgnoreMouseEvents(true, { forward: true });'
  ];
  for (const code of samples) {
    const hits = verifier.scanContent(code, 'synthetic.js');
    assert.ok(hits.length > 0, `Expected verify-anticheat-policy to flag: ${code}`);
  }
});
