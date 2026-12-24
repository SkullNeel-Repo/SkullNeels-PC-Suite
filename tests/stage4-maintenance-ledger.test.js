const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const configLedger = require(path.join(ROOT, 'electron', 'engines', 'config-ledger.js'));
const optimizer = require(path.join(ROOT, 'electron', 'engines', 'optimizer.js'));
const dns = require(path.join(ROOT, 'electron', 'engines', 'dns.js'));
const tools = require(path.join(ROOT, 'electron', 'engines', 'tools.js'));
const restorePoint = require(path.join(ROOT, 'electron', 'engines', 'restore-point.js'));
const telemetryService = require(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'));
const wingetUpdater = require(path.join(ROOT, 'electron', 'engines', 'winget-updater.js'));

test('config-ledger persists atomically, recovers from .bak on corruption, enforces immutable originalState, and supports dryRun + revert', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage4-ledger-'));
  try {
    // 1. First-touch rule: originalState captured once and never overwritten by repeat toggles
    const firstRes = await configLedger.recordSuiteChange({
      id: 'debloat_tweak:ntfs_speed',
      kind: 'debloat_tweak',
      target: 'ntfs_speed',
      label: 'NTFS 8.3 & Timestamp Debloat',
      category: 'Disk & I/O',
      originalState: { isApplied: false, ntfsDisable8dot3NameCreation: 2, ntfsDisableLastAccessUpdate: 0x80000002 },
      currentState: { isApplied: true, ntfsDisable8dot3NameCreation: 1, ntfsDisableLastAccessUpdate: 1 }
    }, tmpDir);
    assert.equal(firstRes.success, true);
    assert.equal(firstRes.firstTouch, true);

    const firstCapturedAt = firstRes.entry.firstModifiedAt;
    await new Promise(r => setTimeout(r, 15));

    // Repeat modification attempts to pass a different originalState; ledger MUST ignore it and preserve first originalState
    const secondRes = await configLedger.recordSuiteChange({
      id: 'debloat_tweak:ntfs_speed',
      kind: 'debloat_tweak',
      target: 'ntfs_speed',
      label: 'NTFS 8.3 & Timestamp Debloat',
      category: 'Disk & I/O',
      originalState: { isApplied: true, ntfsDisable8dot3NameCreation: 1, ntfsDisableLastAccessUpdate: 1 },
      currentState: { isApplied: true, ntfsDisable8dot3NameCreation: 1, ntfsDisableLastAccessUpdate: 1 }
    }, tmpDir);
    assert.equal(secondRes.success, true);
    assert.equal(secondRes.firstTouch, false);
    assert.equal(secondRes.entry.firstModifiedAt, firstCapturedAt);
    assert.deepEqual(secondRes.entry.originalState, {
      isApplied: false,
      ntfsDisable8dot3NameCreation: 2,
      ntfsDisableLastAccessUpdate: 0x80000002
    });

    // Add more entries across categories (service_mode, gaming_ultra, dns_adapter, non-reversible startup_item)
    await configLedger.recordSuiteChange({
      id: 'service_mode:DiagTrack',
      kind: 'service_mode',
      target: 'DiagTrack',
      label: 'DiagTrack Service',
      originalState: { startType: 'Automatic', status: 'Running' },
      currentState: { startType: 'Disabled', status: 'Stopped' }
    }, tmpDir);

    await configLedger.recordSuiteChange({
      id: 'gaming_ultra:global',
      kind: 'gaming_ultra',
      target: 'gaming_ultra',
      label: 'Gaming Ultra Mode',
      originalState: { active: false, powerSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e' },
      currentState: { active: true }
    }, tmpDir);

    await configLedger.recordSuiteChange({
      id: 'dns_adapter:Ethernet',
      kind: 'dns_adapter',
      target: 'Ethernet',
      label: 'DNS Profile (Ethernet)',
      originalState: { isDhcp: true, ipv4: [], ipv6: [], dohActive: false, dohTemplate: null },
      currentState: { isDhcp: false, ipv4: ['1.1.1.1'], ipv6: [], dohActive: true, dohTemplate: 'https://cloudflare-dns.com/dns-query' }
    }, tmpDir);

    await configLedger.recordSuiteChange({
      id: 'startup_item:C:\\Users\\Test\\Startup\\MyApp.lnk',
      kind: 'startup_item',
      target: 'MyApp',
      label: 'Startup Shortcut: MyApp',
      originalState: { exists: true, storage: 'folder', path: 'C:\\Users\\Test\\Startup\\MyApp.lnk', name: 'MyApp' },
      currentState: { exists: false, storage: 'folder', path: 'C:\\Users\\Test\\Startup\\MyApp.lnk', name: 'MyApp' },
      reversible: false,
      revertReason: 'Deleted shortcut cannot be recreated automatically.'
    }, tmpDir);

    const ledgerPath = configLedger.getLedgerFilePath(tmpDir);
    const bakPath = configLedger.getLedgerBackupPath(tmpDir);
    assert.ok(fs.existsSync(ledgerPath), 'suite_config_ledger.json must exist');
    assert.ok(fs.existsSync(bakPath), 'suite_config_ledger.json.bak must exist');
    assert.equal(fs.existsSync(`${ledgerPath}.tmp`), false, 'No leftover .tmp file after atomic rename');

    // 2. Corruption recovery from .bak
    fs.writeFileSync(ledgerPath, '{{{CORRUPT_JSON_TRUNCATED', 'utf8');
    const recovered = configLedger.getSuiteConfigLedger(tmpDir);
    assert.equal(recovered.recoveredFromBackup, true, 'Must report recovery from .bak');
    assert.equal(recovered.totalCount, 5);
    assert.equal(recovered.activeCount, 5);
    assert.equal(recovered.reversibleActiveCount, 4);

    // Primary file should now be repaired on disk
    const repairedJson = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    assert.equal(repairedJson.entries.length, 5);

    // 3. Dry-run preview must not invoke handlers or mutate ledger
    const handlerCalls = [];
    const dryPlan = await configLedger.revertAllSuiteChanges({
      dryRun: true,
      userDataPath: tmpDir,
      handlers: {
        debloat_tweak: async () => { handlerCalls.push('debloat'); return { success: true }; }
      }
    });
    assert.equal(dryPlan.dryRun, true);
    assert.equal(dryPlan.total, 5);
    assert.equal(dryPlan.reversibleCount, 4);
    assert.equal(dryPlan.nonReversibleCount, 1);
    assert.equal(handlerCalls.length, 0, 'dryRun must not execute any revert handlers');

    // 4. Single-item revert + Revert All execution
    const mockHandlers = {
      debloat_tweak: async (entry) => {
        handlerCalls.push({ kind: entry.kind, target: entry.target, orig: entry.originalState });
        return { success: true };
      },
      service_mode: async (entry) => {
        handlerCalls.push({ kind: entry.kind, target: entry.target, orig: entry.originalState });
        return { success: true };
      },
      gaming_ultra: async (entry) => {
        handlerCalls.push({ kind: entry.kind, target: entry.target, orig: entry.originalState });
        return { success: true };
      },
      dns_adapter: async (entry) => {
        handlerCalls.push({ kind: entry.kind, target: entry.target, orig: entry.originalState });
        return { success: true };
      },
      startup_item: async () => ({ success: true })
    };

    const singleRevert = await configLedger.revertLedgerEntry('debloat_tweak:ntfs_speed', {
      userDataPath: tmpDir,
      handlers: mockHandlers
    });
    assert.equal(singleRevert.success, true);
    assert.equal(singleRevert.entry.status, 'reverted');
    assert.deepEqual(singleRevert.entry.originalState, {
      isApplied: false,
      ntfsDisable8dot3NameCreation: 2,
      ntfsDisableLastAccessUpdate: 0x80000002
    });

    const allRes = await configLedger.revertAllSuiteChanges({
      dryRun: false,
      userDataPath: tmpDir,
      handlers: mockHandlers
    });
    assert.equal(allRes.success, true);
    assert.equal(allRes.revertedCount, 3, '3 remaining reversible items must revert');
    assert.equal(allRes.skippedCount, 1, '1 non-reversible shortcut must skip');
    assert.equal(allRes.failedCount, 0);
    assert.equal(handlerCalls.length, 4);

    const afterAll = configLedger.getSuiteConfigLedger(tmpDir);
    assert.equal(afterAll.revertedCount, 4);
    assert.equal(afterAll.activeCount, 1); // only non-reversible manual shortcut remains active
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('optimizer.js and dns.js capture first-touch baselines into ledger and handle NTFS 0x80000002 + WOW6432Node/ProgramData startup', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage4-hooks-'));
  try {
    // 1. Check NTFS debloater script saves prior values & defaults LastAccess revert to 0x80000002 (not 0)
    const optSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'optimizer.js'), 'utf8');
    assert.match(optSrc, /PrevNtfsDisable8dot3NameCreation/);
    assert.match(optSrc, /PrevNtfsDisableLastAccessUpdate/);
    assert.match(optSrc, /0x80000002/);
    assert.doesNotMatch(optSrc, /NtfsDisableLastAccessUpdate"\s+-Value\s+0\b/);

    // Check getStartupPrograms enumerates WOW6432Node and CommonStartup/ProgramData
    assert.match(optSrc, /HKLM:\\\\Software\\\\WOW6432Node\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Run/i);
    assert.match(optSrc, /CommonStartup|ProgramData/i);

    // 2. isAllowedStartupTarget accepts WOW6432Node & ProgramData Startup items while rejecting traversal/other keys
    const programDataStartupItem = path.join(
      process.env.ProgramData || 'C:\\ProgramData',
      'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Helper.lnk'
    );
    const appDataStartupItem = path.join(
      process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
      'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'UserApp.lnk'
    );
    const startupRootOnly = path.join(
      process.env.ProgramData || 'C:\\ProgramData',
      'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'
    );

    assert.equal(optimizer.isAllowedStartupTarget('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'), true);
    assert.equal(optimizer.isAllowedStartupTarget('HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'), true);
    assert.equal(optimizer.isAllowedStartupTarget('HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'), true);
    assert.equal(optimizer.isAllowedStartupTarget(programDataStartupItem), true);
    assert.equal(optimizer.isAllowedStartupTarget(appDataStartupItem), true);
    assert.equal(optimizer.isAllowedStartupTarget(startupRootOnly), false);
    assert.equal(optimizer.isAllowedStartupTarget(path.join(startupRootOnly, '..', 'evil.exe')), false);
    assert.equal(optimizer.isAllowedStartupTarget('HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce'), false);

    // 3. Wire hooks: setDebloaterTweak -> ledger
    const debloatRes = await optimizer.setDebloaterTweak('ntfs_speed', true, {
      userDataPath: tmpDir,
      runPowerShellFn: async () => ({
        code: 0,
        stdout: JSON.stringify({
          BeforeState: false,
          AfterState: true,
          Before8dot3: 2,
          BeforeLastAccess: 2147483650,
          After8dot3: 1,
          AfterLastAccess: 1,
          Error: null
        }),
        stderr: ''
      })
    });
    assert.equal(debloatRes.success, true);

    // Wire hooks: setServiceMode -> ledger
    const svcRes = await optimizer.setServiceMode('DiagTrack', 'Disabled', {
      userDataPath: tmpDir,
      runPowerShellFn: async () => ({
        code: 0,
        stdout: JSON.stringify({
          Result: 'SUCCESS',
          PrevStartType: 'Automatic',
          PrevStatus: 'Running',
          AfterStartType: 'Disabled',
          AfterStatus: 'Stopped'
        }),
        stderr: ''
      })
    });
    assert.equal(svcRes.success, true);

    // Wire hooks: dns.setDnsServers repeat toggle preserves original DHCP baseline
    await dns.setDnsServers('Ethernet', ['1.1.1.1', '1.0.0.1'], [], {
      userDataPath: tmpDir,
      dohTemplate: 'https://cloudflare-dns.com/dns-query',
      getCurrentDnsFn: async () => ({ isDhcp: true, ipv4: ['192.168.1.1'], ipv6: [], dohActive: false, dohTemplate: null }),
      runPowerShellFn: async () => ({ code: 0, stdout: 'SUCCESS', stderr: '' })
    });
    await dns.setDnsServers('Ethernet', ['8.8.8.8', '8.8.4.4'], [], {
      userDataPath: tmpDir,
      dohTemplate: 'https://dns.google/dns-query',
      getCurrentDnsFn: async () => { throw new Error('Should not re-query baseline after first touch'); },
      runPowerShellFn: async () => ({ code: 0, stdout: 'SUCCESS', stderr: '' })
    });

    const ledger = configLedger.getSuiteConfigLedger(tmpDir);
    assert.equal(ledger.totalCount, 3);
    const ntfsEntry = ledger.entries.find(e => e.id === 'debloat_tweak:ntfs_speed');
    assert.equal(ntfsEntry.originalState.ntfsDisableLastAccessUpdate, 0x80000002);
    assert.equal(ntfsEntry.originalState.ntfsDisable8dot3NameCreation, 2);

    const dnsEntry = ledger.entries.find(e => e.id === 'dns_adapter:Ethernet');
    assert.equal(dnsEntry.originalState.isDhcp, true);
    assert.deepEqual(dnsEntry.currentState.ipv4, ['8.8.8.8', '8.8.4.4']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('tools.js supports recursive dedupe (depth<=4), bottom-up empty dirs, truncation reporting, and isProtectedFileSystemPath', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage4-tools-'));
  try {
    // 1. Recursive findDuplicateFiles (depth <= 4, skips depth 5, dotfiles, node_modules, $RECYCLE.BIN, symlinks)
    const dupPayload = Buffer.alloc(2048, 0x5a);
    const otherPayload = Buffer.alloc(2048, 0x3b);
    const d0 = path.join(tmpDir, 'dedupe');
    const d4 = path.join(d0, 'a', 'b', 'c', 'd');
    const d5 = path.join(d4, 'e');
    const dotDir = path.join(d0, '.git');
    const nmDir = path.join(d0, 'node_modules');
    const recDir = path.join(d0, '$RECYCLE.BIN');

    fs.mkdirSync(d5, { recursive: true });
    fs.mkdirSync(dotDir, { recursive: true });
    fs.mkdirSync(nmDir, { recursive: true });
    fs.mkdirSync(recDir, { recursive: true });

    fs.writeFileSync(path.join(d0, 'root.bin'), dupPayload);
    fs.writeFileSync(path.join(d4, 'depth4.bin'), dupPayload);
    fs.writeFileSync(path.join(d5, 'depth5_ignored.bin'), dupPayload);
    fs.writeFileSync(path.join(dotDir, 'dotfile_ignored.bin'), dupPayload);
    fs.writeFileSync(path.join(d0, '.hidden_ignored.bin'), dupPayload);
    fs.writeFileSync(path.join(nmDir, 'pkg_ignored.bin'), dupPayload);
    fs.writeFileSync(path.join(recDir, 'trash_ignored.bin'), dupPayload);
    fs.writeFileSync(path.join(d0, 'unique.bin'), otherPayload);

    // Optional symlink test (may require Developer Mode or Admin on Windows)
    const symlinkPath = path.join(d0, 'link_ignored.bin');
    try {
      fs.symlinkSync(path.join(d0, 'root.bin'), symlinkPath);
    } catch {}

    const dupGroups = await tools.findDuplicateFiles('Downloads', { rootDir: d0 });
    assert.equal(dupGroups.length, 1, 'Only depth 0 + depth 4 real files must form 1 duplicate group');
    const matchedPaths = dupGroups[0].files.map(f => f.path).sort();
    assert.deepEqual(matchedPaths, [
      path.join(d0, 'root.bin'),
      path.join(d4, 'depth4.bin')
    ].sort());

    // 2. Bottom-up collectEmptyDirsAsync & cleanEmptyDirsAndBrokenShortcuts
    const emptyRoot = path.join(tmpDir, 'orphans');
    const nestedGrand = path.join(emptyRoot, 'parent', 'child', 'grandchild');
    const mixedDir = path.join(emptyRoot, 'mixed');
    const mixedEmptySub = path.join(mixedDir, 'subEmpty');
    fs.mkdirSync(nestedGrand, { recursive: true });
    fs.mkdirSync(mixedEmptySub, { recursive: true });
    fs.writeFileSync(path.join(mixedDir, 'keep.txt'), 'keep');

    const emptyDirs = await tools.collectEmptyDirsAsync([emptyRoot], 50);
    const grandIdx = emptyDirs.indexOf(nestedGrand);
    const childIdx = emptyDirs.indexOf(path.join(emptyRoot, 'parent', 'child'));
    const parentIdx = emptyDirs.indexOf(path.join(emptyRoot, 'parent'));
    assert.ok(grandIdx !== -1 && childIdx !== -1 && parentIdx !== -1);
    assert.ok(grandIdx < childIdx && childIdx < parentIdx, 'Deepest directories must appear BEFORE parent directories (bottom-up)');
    assert.equal(emptyDirs.includes(mixedEmptySub), true);
    assert.equal(emptyDirs.includes(mixedDir), false);
    assert.equal(emptyDirs.includes(emptyRoot), false);

    const cleanRes = await tools.cleanEmptyDirsAndBrokenShortcuts(emptyDirs);
    assert.equal(cleanRes.success, true);
    assert.equal(cleanRes.cleanedCount, 4);
    assert.equal(cleanRes.skippedCount, 0);
    assert.equal(fs.existsSync(path.join(emptyRoot, 'parent')), false);
    assert.equal(fs.existsSync(path.join(mixedDir, 'keep.txt')), true);

    // 3. scanEmptyDirsAndBrokenShortcuts reports scannedShortcuts, totalShortcuts, truncated
    const lnkRoot = path.join(tmpDir, 'shortcuts');
    fs.mkdirSync(lnkRoot, { recursive: true });
    for (let i = 0; i < 5; i++) {
      fs.writeFileSync(path.join(lnkRoot, `app${i}.lnk`), 'dummy');
    }
    const scanRes = await tools.scanEmptyDirsAndBrokenShortcuts({
      tempRoots: [],
      shortcutRoots: [lnkRoot],
      maxShortcuts: 3,
      runPowerShellFn: async () => ({
        code: 0,
        stdout: JSON.stringify([{ Path: path.join(lnkRoot, 'app0.lnk'), Target: 'C:\\Missing\\app0.exe', Name: 'app0.lnk' }]),
        stderr: ''
      })
    });
    assert.equal(scanRes.scannedShortcuts, 3);
    assert.equal(scanRes.totalShortcuts, 5);
    assert.equal(scanRes.truncated, true);
    assert.equal(scanRes.brokenLinks.length, 1);

    const emptyScanRes = await tools.scanEmptyDirsAndBrokenShortcuts({
      tempRoots: [],
      shortcutRoots: [path.join(tmpDir, 'nonexistent-shortcuts')]
    });
    assert.deepEqual(emptyScanRes, {
      emptyDirs: [],
      brokenLinks: [],
      scannedShortcuts: 0,
      totalShortcuts: 0,
      truncated: false
    });

    // 4. isProtectedFileSystemPath guards critical OS paths & system files
    assert.equal(tools.isProtectedFileSystemPath('C:\\Windows\\System32\\cmd.exe'), true);
    assert.equal(tools.isProtectedFileSystemPath('C:\\Program Files\\MyApp\\app.exe'), true);
    assert.equal(tools.isProtectedFileSystemPath('C:\\Program Files (x86)\\OldApp\\app.exe'), true);
    assert.equal(tools.isProtectedFileSystemPath('C:\\ProgramData\\Microsoft\\Windows\\Defender'), true);
    assert.equal(tools.isProtectedFileSystemPath('C:\\$Recycle.Bin\\S-1-5-21\\file.tmp'), true);
    assert.equal(tools.isProtectedFileSystemPath('C:\\System Volume Information\\data'), true);
    assert.equal(tools.isProtectedFileSystemPath('C:\\pagefile.sys'), true);
    assert.equal(tools.isProtectedFileSystemPath('C:\\'), true);
    assert.equal(tools.isProtectedFileSystemPath(''), true);
    assert.equal(tools.isProtectedFileSystemPath('C:\\Users\\Alice\\Downloads\\big.iso'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('restore-point.js propagates errors with enabled: null and telemetry-service.js reports addedToPerfLogUsers + requiresRelogon', async () => {
  // 1. restore-point.js error propagation
  const emptyFail = await restorePoint.getRestorePoints({
    runPowerShellFn: async () => ({ code: 1, stdout: '', stderr: 'Access denied' })
  });
  assert.equal(emptyFail.enabled, null);
  assert.deepEqual(emptyFail.points, []);
  assert.match(emptyFail.error, /Access denied/i);

  const jsonErrorFail = await restorePoint.getRestorePoints({
    runPowerShellFn: async () => ({
      code: 0,
      stdout: JSON.stringify({ Enabled: null, Points: [], Error: 'Provider failure' }),
      stderr: ''
    })
  });
  assert.equal(jsonErrorFail.enabled, null);
  assert.deepEqual(jsonErrorFail.points, []);
  assert.equal(jsonErrorFail.error, 'Provider failure');

  const malformedFail = await restorePoint.getRestorePoints({
    runPowerShellFn: async () => ({ code: 0, stdout: 'NOT-JSON', stderr: '' })
  });
  assert.equal(malformedFail.enabled, null);
  assert.deepEqual(malformedFail.points, []);
  assert.ok(malformedFail.error);

  const validDisabled = await restorePoint.getRestorePoints({
    runPowerShellFn: async () => ({
      code: 0,
      stdout: JSON.stringify({ Enabled: false, Points: [], Error: null }),
      stderr: ''
    })
  });
  assert.equal(validDisabled.enabled, false);
  assert.equal(validDisabled.error, null);

  // 2. telemetry-service.js Performance Log Users relogon signaling
  const svc = new telemetryService.NativeTelemetryService();
  const newlyAdded = await svc.ensureStandalonePrerequisites({
    runPowerShellFn: async () => ({
      code: 0,
      stdout: JSON.stringify({ Added: true, AlreadyMember: false, InToken: false, RequiresRelogon: true, Error: null }),
      stderr: ''
    })
  });
  assert.equal(newlyAdded.driverFree, true);
  assert.equal(newlyAdded.addedToPerfLogUsers, true);
  assert.equal(newlyAdded.requiresRelogon, true);

  const alreadyActive = await svc.ensureStandalonePrerequisites({
    runPowerShellFn: async () => ({
      code: 0,
      stdout: JSON.stringify({ Added: false, AlreadyMember: true, InToken: true, RequiresRelogon: false, Error: null }),
      stderr: ''
    })
  });
  assert.equal(alreadyActive.driverFree, true);
  assert.equal(alreadyActive.addedToPerfLogUsers, false);
  assert.equal(alreadyActive.requiresRelogon, false);
});

test('winget-updater.js uses strict execFile, locale-independent column parser, ID validation, anti-cheat refusal, progress streaming & abort', async () => {
  // 1. Static check: strictly execFile, zero shell interpolation
  const wingetSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'winget-updater.js'), 'utf8');
  assert.match(wingetSrc, /execFile/);
  assert.doesNotMatch(wingetSrc, /shell\s*:\s*true/);
  assert.doesNotMatch(wingetSrc, /\bchild_process['"]?\)\.exec\(/);

  // 2. ID validation
  assert.equal(wingetUpdater.isValidWingetId('VideoLAN.VLC'), true);
  assert.equal(wingetUpdater.isValidWingetId('Microsoft.VCRedist.2015+.x64'), true);
  assert.equal(wingetUpdater.isValidWingetId('7zip.7zip'), true);
  assert.equal(wingetUpdater.isValidWingetId(''), false);
  assert.equal(wingetUpdater.isValidWingetId('x'), false);
  assert.equal(wingetUpdater.isValidWingetId('--all'), false);
  assert.equal(wingetUpdater.isValidWingetId('VideoLAN.VLC & calc.exe'), false);
  assert.equal(wingetUpdater.isValidWingetId('VideoLAN.VLC;whoami'), false);
  assert.equal(wingetUpdater.isValidWingetId('a'.repeat(129)), false);

  // 3. Locale-independent parser stripping spinner noise, ANSI codes, and non-English footers
  const sampleLocalizedStdout = [
    '\r   - \r   \\ \r   | \r   / \r   ',
    '\x1b[32m  ██████████████████████████████  100%\x1b[0m',
    '   - \rName                                                         ID                                Version         Verfügbar       Quelle',
    '-------------------------------------------------------------------------------------------------------------------------------------',
    'VLC media player                                             VideoLAN.VLC                      3.0.23          3.0.24          winget',
    'Microsoft Visual C++ v14 Redistributable (x64) - 14.51.36247 Microsoft.VCRedist.2015+.x64      14.51.36247.0   14.52.37029.0   winget',
    'Ubisoft Connect                                              Ubisoft.Connect                   < 175.2.0.13423 175.2.0.13423   winget',
    'Riot Vanguard                                                RiotGames.Vanguard                1.14.0          1.15.0          winget',
    'Easy Anti-Cheat                                              EpicGames.EasyAntiCheat         4.0.0           4.1.0           winget',
    '26 Aktualisierungen verfügbar.',
    '2 Pakete verfügen über Versionsnummern, die nicht ermittelt werden können.'
  ].join('\r\n');

  const parsed = wingetUpdater.parseWingetUpgradeOutput(sampleLocalizedStdout);
  assert.equal(parsed.length, 5);
  assert.deepEqual(parsed[0], {
    name: 'VLC media player',
    id: 'VideoLAN.VLC',
    version: '3.0.23',
    available: '3.0.24',
    source: 'winget',
    protected: false
  });
  assert.equal(parsed[1].id, 'Microsoft.VCRedist.2015+.x64');
  assert.equal(parsed[1].protected, false);
  assert.equal(parsed[2].id, 'Ubisoft.Connect');
  assert.equal(parsed[2].version, '< 175.2.0.13423');
  assert.equal(parsed[2].available, '175.2.0.13423');
  assert.equal(parsed[2].protected, true);
  assert.equal(parsed[3].id, 'RiotGames.Vanguard');
  assert.equal(parsed[3].protected, true);
  assert.equal(parsed[4].id, 'EpicGames.EasyAntiCheat');
  assert.equal(parsed[4].protected, true);

  // 4. Refuse protected anti-cheat packages and invalid IDs without invoking execFile
  let spawnedCount = 0;
  const refusedVanguard = await wingetUpdater.updateWingetPackage('RiotGames.Vanguard', {
    name: 'Riot Vanguard',
    execFileFn: () => { spawnedCount++; }
  });
  assert.equal(refusedVanguard.success, false);
  assert.equal(refusedVanguard.protected, true);
  assert.equal(spawnedCount, 0);

  const refusedBadId = await wingetUpdater.updateWingetPackage('bad;calc', {
    execFileFn: () => { spawnedCount++; }
  });
  assert.equal(refusedBadId.success, false);
  assert.equal(spawnedCount, 0);

  // 5. Silent vs interactive flags + streaming progress
  const capturedCalls = [];
  const progressEvents = [];
  const okUpdate = await wingetUpdater.updateWingetPackage(
    'VideoLAN.VLC',
    {
      interactive: false,
      execFileFn: (file, args, _opts, cb) => {
        capturedCalls.push({ file, args });
        const fakeChild = new EventEmitter();
        fakeChild.stdout = new EventEmitter();
        fakeChild.stderr = new EventEmitter();
        fakeChild.kill = () => {};
        setImmediate(() => {
          fakeChild.stdout.emit('data', Buffer.from('Downloading https://example.org/vlc.exe  45%\r\n'));
          fakeChild.stdout.emit('data', Buffer.from('Starting package install... 100%\r\n'));
          cb(null, 'Successfully installed', '');
        });
        return fakeChild;
      }
    },
    (ev) => progressEvents.push(ev)
  );
  assert.equal(okUpdate.success, true);
  assert.equal(capturedCalls[0].file, 'winget.exe');
  assert.ok(capturedCalls[0].args.includes('--silent'));
  assert.ok(capturedCalls[0].args.includes('--exact'));
  assert.ok(progressEvents.some(e => e.stage === 'downloading' && e.percent === 45));
  assert.ok(progressEvents.some(e => e.stage === 'completed' && e.percent === 100));

  // 6. Cooperative abort via abortWingetUpdate()
  let killed = false;
  let abortTrigger = null;
  const abortPromise = wingetUpdater.updateWingetPackage('OpenJS.NodeJS.LTS', {
    interactive: true,
    execFileFn: (_file, args, opts, cb) => {
      assert.ok(args.includes('--interactive'));
      const fakeChild = new EventEmitter();
      fakeChild.stdout = new EventEmitter();
      fakeChild.stderr = new EventEmitter();
      fakeChild.kill = () => { killed = true; };
      opts.signal.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        cb(err, '', '');
      }, { once: true });
      setImmediate(() => {
        abortTrigger = wingetUpdater.abortWingetUpdate();
      });
      return fakeChild;
    }
  });
  const abortedRes = await abortPromise;
  assert.equal(abortTrigger?.aborted, true);
  assert.equal(abortedRes.success, false);
  assert.equal(abortedRes.aborted, true);
  assert.equal(killed, true);
});

test('Stage 4 IPC, preload, CheckpointsTab, and AdvancedToolsTab wiring is complete', () => {
  const mainJs = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(ROOT, 'electron', 'preload.js'), 'utf8');
  const checkpointsTab = fs.readFileSync(path.join(ROOT, 'src', 'tabs', 'CheckpointsTab.jsx'), 'utf8');
  const appStoreTab = fs.readFileSync(path.join(ROOT, 'src', 'tabs', 'AppStoreTab.jsx'), 'utf8');
  const wingetPanel = fs.readFileSync(path.join(ROOT, 'src', 'components', 'tools', 'WingetUpdatesPanel.jsx'), 'utf8');

  assert.match(mainJs, /ledger:getSuiteConfigLedger/);
  assert.match(mainJs, /ledger:revertLedgerEntry/);
  assert.match(mainJs, /ledger:revertAllSuiteChanges/);
  assert.match(mainJs, /tools:checkWingetAvailable/);
  assert.match(mainJs, /tools:scanOutdatedApps/);
  assert.match(mainJs, /tools:updateWingetPackage/);
  assert.match(mainJs, /tools:abortWingetUpdate/);
  assert.match(mainJs, /tools:wingetProgress/);

  assert.match(preloadJs, /getSuiteConfigLedger/);
  assert.match(preloadJs, /revertLedgerEntry/);
  assert.match(preloadJs, /revertAllSuiteChanges/);
  assert.match(preloadJs, /checkWingetAvailable/);
  assert.match(preloadJs, /scanOutdatedApps/);
  assert.match(preloadJs, /updateWingetPackage/);
  assert.match(preloadJs, /abortWingetUpdate/);
  assert.match(preloadJs, /onWingetProgress/);

  assert.match(checkpointsTab, /Suite Config Ledger/);
  assert.match(checkpointsTab, /REVERT ALL SUITE CHANGES/i);
  assert.match(checkpointsTab, /runActionModal/);
  assert.match(checkpointsTab, /revertAllSuiteChanges/);

  assert.match(wingetPanel, /App Updates \(Winget\)/);
  assert.match(appStoreTab, /WingetUpdatesPanel/);
  assert.match(appStoreTab, /onWingetProgress/);
  assert.match(appStoreTab, /updateWingetPackage/);
});
