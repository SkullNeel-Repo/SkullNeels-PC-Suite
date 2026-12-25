'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const configLedger = require(path.join(ROOT, 'electron', 'engines', 'config-ledger.js'));
const profileBackup = require(path.join(ROOT, 'electron', 'engines', 'profile-backup.js'));
const restorePoint = require(path.join(ROOT, 'electron', 'engines', 'restore-point.js'));
const scheduler = require(path.join(ROOT, 'electron', 'engines', 'scheduler.js'));
const cleaner = require(path.join(ROOT, 'electron', 'engines', 'cleaner.js'));
const optimizer = require(path.join(ROOT, 'electron', 'engines', 'optimizer.js'));
const uninstaller = require(path.join(ROOT, 'electron', 'engines', 'uninstaller.js'));
const tools = require(path.join(ROOT, 'electron', 'engines', 'tools.js'));
const universalSuite = require(path.join(ROOT, 'electron', 'engines', 'universal-suite.js'));
const healthWizard = require(path.join(ROOT, 'electron', 'engines', 'health-wizard.js'));
const extensionsAudit = require(path.join(ROOT, 'electron', 'engines', 'extensions-audit.js'));
const diskHealth = require(path.join(ROOT, 'electron', 'engines', 'disk-health.js'));
const crashDoctor = require(path.join(ROOT, 'electron', 'engines', 'crash-doctor.js'));
const powerInspector = require(path.join(ROOT, 'electron', 'engines', 'power-inspector.js'));
const updateAdvisor = require(path.join(ROOT, 'electron', 'engines', 'update-advisor.js'));
const batteryHealth = require(path.join(ROOT, 'electron', 'engines', 'battery-health.js'));

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Phase 3 config-ledger: startup kinds, prototype guard, latest-wins dedupe, empty .bak protection, concurrent/drift revert guards', async () => {
  assert.ok(configLedger.VALID_KINDS.has('startup_delay'));
  assert.ok(configLedger.VALID_KINDS.has('startup_toggle'));

  const tmpDir = makeTempDir('sn-p3-ledger-');
  try {
    // 1. Prototype-pollution key guard in canonicalize / areStatesEqual
    const polluted = JSON.parse('{"__proto__":{"polluted":true},"a":1}');
    assert.equal(configLedger.areStatesEqual(polluted, { a: 1 }), true);

    // 2. Empty ledger must NOT clobber populated .bak
    const rec = await configLedger.recordSuiteChange({
      kind: 'startup_delay',
      target: 'Discord',
      label: 'Discord Startup Delay',
      originalState: { enabled: true, delayedSeconds: 0 },
      currentState: { enabled: false, delayedSeconds: 45 }
    }, tmpDir);
    assert.equal(rec.success, true);

    // Record again to populate .bak
    await configLedger.recordSuiteChange({
      kind: 'startup_toggle',
      target: 'Slack',
      label: 'Slack Startup Toggle',
      originalState: { enabled: true },
      currentState: { enabled: false }
    }, tmpDir);

    const bakPath = configLedger.getLedgerBackupPath(tmpDir);
    assert.ok(fs.existsSync(bakPath));
    const bakBefore = fs.readFileSync(bakPath, 'utf8');
    assert.ok(bakBefore.includes('Discord'));

    configLedger.writeLedgerAtomicSync({ version: 1, entries: [] }, tmpDir);
    const bakAfter = fs.readFileSync(bakPath, 'utf8');
    assert.equal(bakAfter, bakBefore, 'Empty ledger write must not overwrite populated .bak');

    // 3. Latest-wins dedupe by updatedAt
    const ledgerFile = configLedger.getLedgerFilePath(tmpDir);
    fs.writeFileSync(ledgerFile, JSON.stringify({
      version: 1,
      entries: [
        {
          id: 'dup-1',
          kind: 'startup_toggle',
          target: 'AppX',
          label: 'AppX old',
          originalState: { enabled: true },
          currentState: { enabled: false },
          firstModifiedAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z'
        },
        {
          id: 'dup-1',
          kind: 'startup_toggle',
          target: 'AppX',
          label: 'AppX newest',
          originalState: { enabled: true },
          currentState: { enabled: false },
          firstModifiedAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-02-01T00:00:00.000Z'
        }
      ]
    }), 'utf8');
    const deduped = configLedger.readLedger(tmpDir);
    assert.equal(deduped.entries.length, 1);
    assert.equal(deduped.entries[0].label, 'AppX newest');

    // 4. Concurrent revert guard + state-drift conflict check
    let releaseFirst;
    const gate = new Promise((r) => { releaseFirst = r; });
    const handlers = {
      startup_toggle: async () => {
        await gate;
        return { success: true };
      }
    };
    const p1 = configLedger.revertLedgerEntry('dup-1', { userDataPath: tmpDir, handlers });
    const p2 = configLedger.revertLedgerEntry('dup-1', { userDataPath: tmpDir, handlers });
    const r2 = await p2;
    assert.equal(r2.success, false);
    assert.match(String(r2.error || ''), /in progress|already/i);
    releaseFirst();
    const r1 = await p1;
    assert.equal(r1.success, true);

    // State drift conflict check
    await configLedger.recordSuiteChange({
      kind: 'startup_toggle',
      target: 'DriftApp',
      label: 'DriftApp',
      originalState: { enabled: true },
      currentState: { enabled: false }
    }, tmpDir);
    const curLedger = configLedger.readLedger(tmpDir);
    const driftEntry = curLedger.entries.find((e) => e.target === 'DriftApp');
    const driftRes = await configLedger.revertLedgerEntry(driftEntry.id, {
      userDataPath: tmpDir,
      handlers: {
        startup_toggle: async () => {
          // Mutate currentState mid-revert to simulate concurrent drift
          const l = configLedger.readLedger(tmpDir);
          const idx = l.entries.findIndex((e) => e.id === driftEntry.id);
          if (idx >= 0) l.entries[idx].currentState = { enabled: true, externalChange: true };
          configLedger.writeLedgerAtomicSync(l, tmpDir);
          return { success: true };
        }
      }
    });
    assert.equal(driftRes.success, false);
    assert.equal(driftRes.conflict, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 3 profile-backup: size cap on object payload, array data rejection, appSettings allowlist', () => {
  const tmpDir = makeTempDir('sn-p3-backup-');
  try {
    // 1. >512 KB object payload rejected
    const hugeObj = {
      schemaVersion: profileBackup.BACKUP_SCHEMA_VERSION,
      data: {
        appSettings: { theme: 'a'.repeat(550 * 1024) }
      }
    };
    const hugeRes = profileBackup.importSuiteProfile(hugeObj, tmpDir);
    assert.equal(hugeRes.success, false);
    assert.match(String(hugeRes.error || ''), /512|size|large/i);

    // 2. Array payload.data rejected
    const arrRes = profileBackup.importSuiteProfile({
      schemaVersion: profileBackup.BACKUP_SCHEMA_VERSION,
      data: []
    }, tmpDir);
    assert.equal(arrRes.success, false);

    // 3. appSettings allowlist strips unknown & __proto__ keys
    const rawSettings = JSON.parse('{"theme":"obsidian","evilKey":"dropme","__proto__":{"polluted":true}}');
    const okRes = profileBackup.importSuiteProfile({
      schemaVersion: profileBackup.BACKUP_SCHEMA_VERSION,
      data: { appSettings: rawSettings }
    }, tmpDir);
    assert.equal(okRes.success, true);

    const saved = JSON.parse(fs.readFileSync(path.join(tmpDir, 'app_settings.json'), 'utf8'));
    assert.equal(saved.evilKey, undefined);
    assert.equal(Object.prototype.hasOwnProperty.call(saved, '__proto__'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 3 restore-point: input validation, strict JSON status, 0->0 handling, rstrui execFile, serialized checkpoints', async () => {
  const tmpDir = makeTempDir('sn-p3-rp-');
  try {
    // 1. Rejects loose 'SUCCESS' without valid JSON
    const fakeLoose = await restorePoint.createRestorePoint('Test Point', {
      runPowerShellFn: async () => ({ code: 0, stdout: 'SUCCESS - fake text only', stderr: '' })
    });
    assert.equal(fakeLoose.success, false);

    // 2. Non-string description handled safely (does not throw)
    const nonStr = await restorePoint.createRestorePoint({ bad: true }, {
      runPowerShellFn: async () => ({
        code: 0,
        stdout: JSON.stringify({ Status: 'SUCCESS', BeforeSeq: 1, AfterSeq: 2, CreatedNew: true }),
        stderr: ''
      })
    });
    assert.equal(nonStr.success, true);

    // 3. 0 -> 0 distinguishes throttled vs verificationFailed
    const throttled = await restorePoint.createRestorePoint('Cap', {
      runPowerShellFn: async () => ({
        code: 0,
        stdout: JSON.stringify({ Status: 'SUCCESS', BeforeSeq: 0, AfterSeq: 0, CreatedNew: false }),
        stderr: ''
      })
    });
    assert.equal(throttled.throttledByFrequencyCap, true);

    const verifyFail = await restorePoint.createRestorePoint('Fail', {
      runPowerShellFn: async () => ({
        code: 0,
        stdout: JSON.stringify({ Status: 'SUCCESS', BeforeSeq: 0, AfterSeq: 0, CreatedNew: true }),
        stderr: ''
      })
    });
    assert.equal(verifyFail.verificationFailed, true);

    // 4. openSystemRestoreWizard invokes execFileFn with rstrui.exe
    let calledBin = '';
    const wiz = await restorePoint.openSystemRestoreWizard({
      execFileFn: (bin, _args, _opts, cb) => {
        calledBin = String(bin);
        if (typeof cb === 'function') cb(null, '', '');
      }
    });
    assert.equal(wiz.success, true);
    assert.match(calledBin.toLowerCase(), /rstrui\.exe$/);

    // 5. Serialized concurrent recordActionCheckpoint calls keep all entries
    await Promise.all([
      restorePoint.recordActionCheckpoint({ action: 'A1' }, tmpDir),
      restorePoint.recordActionCheckpoint({ action: 'A2' }, tmpDir),
      restorePoint.recordActionCheckpoint({ action: 'A3' }, tmpDir)
    ]);
    const hist = restorePoint.getActionHistory(tmpDir);
    assert.equal(hist.length, 3);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 3 cleaner: per-run AbortController, single-file multi_path, EU/US DISM sizes, SIGTERM timeout, WU lock, no Clear-Content, thumbnails opt-in', async () => {
  const tmpDir = makeTempDir('sn-p3-clean-');
  try {
    // 1. Abort does not poison subsequent cleanTarget runs
    const targetDir = path.join(tmpDir, 'cache');
    fs.mkdirSync(targetDir);
    fs.writeFileSync(path.join(targetDir, 'a.tmp'), 'hello');
    cleaner.abortActiveClean();
    const resAfterAbort = await cleaner.cleanTarget({ id: 't1', name: 'T1', path: targetDir, type: 'directory' });
    assert.equal(resAfterAbort.status, 'success');
    assert.equal(resAfterAbort.deletedCount, 1);

    // 2. multi_path handles single file (e.g. MEMORY.DMP)
    const dumpFile = path.join(tmpDir, 'MEMORY.DMP');
    fs.writeFileSync(dumpFile, '0123456789');
    const mpRes = await cleaner.cleanTarget({
      id: 'crash_dumps_test',
      name: 'Crash Dumps',
      paths: [dumpFile],
      type: 'multi_path'
    });
    assert.equal(mpRes.deletedCount, 1);
    assert.equal(mpRes.freedBytes, 10);
    assert.equal(fs.existsSync(dumpFile), false);

    // 3. EU & US decimal parsing in parseDismAnalyzeOutput
    const euParsed = cleaner.parseDismAnalyzeOutput([
      'Backups and Disabled Features : 1.234,50 MB',
      'Cache and Temporary Data : 500,50 MB'
    ].join('\n'));
    assert.equal(euParsed.backupsAndDisabledFeaturesBytes, Math.round(1234.5 * 1024 * 1024));
    assert.equal(euParsed.cacheAndTempDataBytes, Math.round(500.5 * 1024 * 1024));

    const usParsed = cleaner.parseDismAnalyzeOutput([
      'Backups and Disabled Features : 1,234.50 MB',
      'Cache and Temporary Data : 500.50 MB'
    ].join('\n'));
    assert.equal(usParsed.backupsAndDisabledFeaturesBytes, Math.round(1234.5 * 1024 * 1024));

    // 4. parseDismError detects killed + SIGTERM timeout
    const sigErr = cleaner.parseDismError({ killed: true, signal: 'SIGTERM' }, '', '');
    assert.equal(sigErr.timedOut, true);

    // 5. No Clear-Content fallback in cleaner.js source
    const cleanerSrc = readRepo('electron/engines/cleaner.js');
    assert.equal(/Clear-Content/i.test(cleanerSrc), false, 'cleaner.js must not fall back to Clear-Content on active logs');
    assert.equal(cleanerSrc.includes('clearContentOnFail: true'), false);

    // 6. checkWindowsUpdateLock checks real services (wuauserv, UsoSvc, BITS, DoSvc)
    let wuScript = '';
    await cleaner.checkWindowsUpdateLock({
      runPowerShellFn: async (s) => {
        wuScript = String(s);
        return { code: 0, stdout: JSON.stringify({ ActiveServices: [], RebootPending: false }), stderr: '' };
      }
    });
    assert.match(wuScript, /wuauserv/);
    assert.match(wuScript, /UsoSvc/);
    assert.match(wuScript, /BITS/);
    assert.match(wuScript, /DoSvc/);

    // 7. quickCleanCache excludes thumbnails by default
    assert.match(cleanerSrc, /includeThumbnails === true/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 3 optimizer & scheduler & uninstaller invariants', async () => {
  // 1. buildDelayedTaskName includes locationPath (no collision for same app name in HKCU vs HKLM)
  const hkcuTask = optimizer.buildDelayedTaskName('MyApp', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run');
  const hklmTask = optimizer.buildDelayedTaskName('MyApp', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run');
  assert.notEqual(hkcuTask, hklmTask);

  // 2. delayNonCriticalStartupApps off-by-one: 3 apps with keepImmediateCount=3 => 0 delayed
  let scheduled = 0;
  const zeroDelay = await optimizer.delayNonCriticalStartupApps({
    keepImmediateCount: 3,
    delaySeconds: 45,
    getStartupProgramsFn: async () => [
      { Name: 'A', Enabled: true, Status: 'active', Protected: false },
      { Name: 'B', Enabled: true, Status: 'active', Protected: false },
      { Name: 'C', Enabled: true, Status: 'active', Protected: false }
    ],
    scheduleDelayedFn: async () => {
      scheduled++;
      return { success: true };
    }
  });
  assert.equal(zeroDelay.delayedCount, 0);
  assert.equal(scheduled, 0);

  // 3. Optimizer Number(null)===0 guard & GUID-only power scheme checks in source
  const optSrc = readRepo('electron/engines/optimizer.js');
  assert.match(optSrc, /function toFiniteIntInRange/);
  assert.match(optSrc, /ledgerWarning/);

  // 4. Scheduler fullscreen guard fails closed & verifies sn_telemetry.exe SHA-256 & does not remove 'Electron' Run key
  const maintBody = scheduler.buildMaintenanceScriptBody({
    userDataDir: 'C:\\Users\\Test\\AppData\\Roaming\\SkullNeel',
    telemetryExePath: 'C:\\Program Files\\SkullNeel\\sn_telemetry.exe',
    telemetrySha256: 'a'.repeat(64)
  });
  assert.match(maintBody, /fullscreen_guard_failed/);
  assert.match(maintBody, /--trim-ram/);
  assert.match(maintBody, /Get-FileHash/);

  const schedSrc = readRepo('electron/engines/scheduler.js');
  assert.equal(schedSrc.includes("Remove-ItemProperty -Path $runKey -Name 'Electron'"), false);
  assert.match(schedSrc, /FromMinutes\(10\)/);
  assert.match(schedSrc, /TimeSpan\]::Zero/);

  // 5. Uninstaller token-scoped skip handler & resolved sc.exe & unchecked DOCUMENTS/USER_DOTDIR
  const uninstSrc = readRepo('electron/engines/uninstaller.js');
  assert.match(uninstSrc, /activeUninstallToken/);
  assert.match(uninstSrc, /resolveSystemBinary\('sc\.exe'\)/);
  assert.match(uninstSrc, /isContainedInsideDir/);
  assert.equal(uninstSrc.includes('& sc.exe delete'), false);
});

test('Phase 3 tools & universal-suite: separate aborts, hardlink/WINDOWS skip, startup command/enabled diff, worker rig benchmark', async () => {
  const tmpDir = makeTempDir('sn-p3-tools-');
  try {
    // 1. findDuplicateFiles skips WINDOWS dir and deduplicates hardlinks
    const winDir = path.join(tmpDir, 'WINDOWS');
    fs.mkdirSync(winDir);
    const payload = Buffer.alloc(2048, 0x42);
    fs.writeFileSync(path.join(winDir, 'a.bin'), payload);
    fs.writeFileSync(path.join(winDir, 'b.bin'), payload);

    const orig = path.join(tmpDir, 'orig.bin');
    const hlink = path.join(tmpDir, 'hlink.bin');
    fs.writeFileSync(orig, payload);
    try {
      fs.linkSync(orig, hlink);
    } catch {}

    const dupes = await tools.findDuplicateFiles('Downloads', { rootDir: tmpDir, minBytes: 100 });
    assert.equal(dupes.length, 0, 'WINDOWS dir copies and hardlinks must not be flagged as duplicates');

    // 2. diffStartupSnapshot detects command and enabled changes
    const diff = universalSuite.diffStartupSnapshot(
      [
        { name: 'Updater', location: 'HKCU\\Run', command: 'C:\\bad\\new.exe', enabled: true },
        { name: 'Helper', location: 'HKCU\\Run', command: 'C:\\helper.exe', enabled: false }
      ],
      [
        { name: 'Updater', location: 'HKCU\\Run', command: 'C:\\good\\old.exe', enabled: true },
        { name: 'Helper', location: 'HKCU\\Run', command: 'C:\\helper.exe', enabled: true }
      ]
    );
    assert.equal(diff.newEntries.length, 0);
    assert.equal(diff.removedEntries.length, 0);
    assert.equal(diff.changedEntries.length, 2);
    assert.equal(diff.changedEntries[0].changeType, 'command');
    assert.equal(diff.changedEntries[1].changeType, 'enabled');

    // 3. tools.js has no per-fallback Add-Type in resolveWindowsShortPath
    const toolsSrc = readRepo('electron/engines/tools.js');
    assert.match(toolsSrc, /Scripting\.FileSystemObject/);
    assert.equal(toolsSrc.includes('public static class SnShortPath'), false);

    // 4. universal-suite runQuickRigBenchmark runs in worker_thread and prefers native unbuffered_direct on Windows
    const bench = await universalSuite.runQuickRigBenchmark();
    assert.equal(bench.ok, true);
    assert.equal(bench.run.executionMode, 'worker_thread');
    assert.ok(
      bench.run.ssd.ioMode === 'unbuffered_direct' || bench.run.ssd.ioMode === 'buffered_os_cache',
      `Unexpected ioMode: ${bench.run.ssd.ioMode}`
    );
    assert.ok(typeof bench.run.ssd.pageCacheNote === 'string' && bench.run.ssd.pageCacheNote.length > 10);

    // 5. Explicit skipUnbuffered forces buffered_os_cache fallback
    const benchBuf = await universalSuite.runQuickRigBenchmark({ skipUnbuffered: true });
    assert.equal(benchBuf.ok, true);
    assert.equal(benchBuf.run.ssd.ioMode, 'buffered_os_cache');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 3 health-wizard & audit engines: safe defaults, numeric versions, file-path reject, BSOD dedupe, error != healthy', async () => {
  // 1. Health wizard defaults
  const startups = Array.from({ length: 10 }, (_, i) => ({
    Name: `App${i}`,
    Command: `C:\\Apps\\App${i}.exe`,
    Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    Enabled: true,
    Status: 'active'
  }));
  const plan = healthWizard.computeSystemHealthScore({
    drives: [{ root: 'C:\\', usedPercent: 50 }],
    startups,
    memUsagePercent: 90,
    dnsDohActive: false,
    hasRecentRestorePoint: false,
    maintenanceState: {}
  });
  const startupAct = plan.actions.find((a) => a.id === 'wizard_review_startup');
  const ramAct = plan.actions.find((a) => a.id === 'wizard_ram_trim');
  const dohAct = plan.actions.find((a) => a.id === 'wizard_enable_doh');
  const quickAct = plan.actions.find((a) => a.id === 'wizard_quick_clean');
  assert.equal(startupAct.tier, 'optional');
  assert.equal(startupAct.defaultSelected, false);
  assert.equal(ramAct.tier, 'optional');
  assert.equal(ramAct.defaultSelected, false);
  assert.equal(dohAct.defaultSelected, false);
  assert.match(quickAct.description, /excluded by default/i);

  // Accurate startup delay pointsRecovered
  const tmpDir = makeTempDir('sn-p3-audits-');
  try {
    const st = healthWizard.recordMaintenanceCompletion('delay_startups', tmpDir, { pointsRecovered: 12 });
    const resolvedPlan = healthWizard.computeSystemHealthScore({
      drives: [{ root: 'C:\\', usedPercent: 50 }],
      startups: [],
      memUsagePercent: 40,
      dnsDohActive: true,
      hasRecentRestorePoint: true,
      maintenanceState: st
    });
    const resAct = resolvedPlan.resolvedActions.find((a) => a.id === 'wizard_review_startup');
    assert.equal(resAct.pointsRecovered, 12);

    // 2. extensions-audit numeric version sort + optional_permissions separation + content_scripts
    const sorted = ['1.2.0', '9.9.9', '10.0.0', '2.10.1'].sort(extensionsAudit.compareVersionsDesc);
    assert.deepEqual(sorted, ['10.0.0', '9.9.9', '2.10.1', '1.2.0']);

    const cls = extensionsAudit.classifyExtensionManifest({
      name: 'Test Ext',
      version: '1.0.0',
      manifest_version: 3,
      permissions: [],
      optional_permissions: ['debugger', 'proxy'],
      content_scripts: [{ matches: ['<all_urls>'] }]
    }, { extensionId: 'testid', browserId: 'chrome' });
    assert.equal(cls.riskLevel, 'medium');
    assert.deepEqual(cls.flaggedPermissions, ['<all_urls>']);
    assert.deepEqual(cls.flaggedOptionalPermissions, ['debugger', 'proxy']);

    // 3. disk-health rejects file paths
    const filePath = path.join(tmpDir, 'not-a-dir.txt');
    fs.writeFileSync(filePath, 'abc');
    const diskFileRes = await diskHealth.analyzeDiskSpaceTree(filePath);
    assert.equal(diskFileRes.success, false);

    // 4. crash-doctor avoids double-counting BSOD + minidump & returns Unknown on query error
    const dumpDir = path.join(tmpDir, 'Minidump');
    fs.mkdirSync(dumpDir);
    fs.writeFileSync(path.join(dumpDir, 'crash1.dmp'), 'dmp');
    const crashRes = await crashDoctor.analyzeSystemCrashes({
      minidumpDir: dumpDir,
      runPowerShellFn: async () => ({
        code: 0,
        stdout: JSON.stringify([{
          Log: 'System',
          Id: 1001,
          Provider: 'BugCheck',
          TimeCreated: '2026-12-01T00:00:00Z',
          Message: 'The computer has rebooted from a bugcheck. 0x00000133'
        }]),
        stderr: ''
      })
    });
    assert.equal(crashRes.counts.bsodCount, 1, '1 Event 1001 + 1 Minidump must not double-count to 2');

    const crashErr = await crashDoctor.analyzeSystemCrashes({
      minidumpDir: path.join(tmpDir, 'no-dumps'),
      runPowerShellFn: async () => ({ code: 1, stdout: '', stderr: 'Access denied' })
    });
    assert.equal(crashErr.stabilityGrade, 'Unknown');

    // 5. power-inspector reports Unknown on access denied
    const pwrErr = await powerInspector.inspectPowerAndWake({
      runPowerCfgFn: async () => ({ ok: false, stdout: '', stderr: 'Requires elevation' })
    });
    assert.equal(pwrErr.drainRiskLevel, 'Unknown');

    // 6. update-advisor reports Unknown on query failure
    const updErr = await updateAdvisor.getUpdateAndDriverAdvisor({
      runPowerShellFn: async () => ({ code: 1, stdout: '', stderr: 'Failed' })
    });
    assert.equal(updErr.overallStatus, 'Unknown');

    // 7. battery-health reports Unknown on query failure instead of Desktop
    const batErr = await batteryHealth.getBatteryHealthReport({
      runPowerShellFn: async () => ({ code: 1, stdout: '', stderr: 'Access denied' })
    });
    assert.equal(batErr.hasBattery, null);
    assert.equal(batErr.statusLabel, 'Unknown');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
