const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const cleaner = require('../electron/engines/cleaner');
const cleanerBrowsers = require('../electron/engines/cleaner-browsers');
const optimizer = require('../electron/engines/optimizer');
const dns = require('../electron/engines/dns');
const restorePoint = require('../electron/engines/restore-point');
const tools = require('../electron/engines/tools');
const ipcValidator = require('../electron/ipc-validator');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('telemetry_native.cs eliminates 24.9-day Environment.TickCount wraparound, hardens LoadLibraryEx, supports multi-GPU & dynamic PDH refresh', () => {
  const cs = fs.readFileSync(path.join(__dirname, '..', 'electron', 'engines', 'telemetry_native.cs'), 'utf8');
  const codeOnly = cs.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(codeOnly.includes('Environment.TickCount'), false, 'Environment.TickCount must not be used in code in telemetry_native.cs');
  assert.match(cs, /MonotonicMs\(\)/);
  assert.match(cs, /LoadLibraryEx/);
  assert.match(cs, /LOAD_LIBRARY_SEARCH_SYSTEM32/);
  assert.match(cs, /_nvmlDevices/);
  assert.match(cs, /atiadlxx\.dll/i);
  assert.doesNotMatch(cs, /ControlLib\.dll/i);
  assert.match(cs, /RefreshPdhGpuEngineInstances|engtype_3D/);
});

test('cleaner-browsers discovers Vivaldi, Arc, Zen, LibreWolf, Opera multi-profile, and Gecko %LOCALAPPDATA% cache2', async () => {
  const root = makeTempDir('sn-browsers-');
  try {
    const localAppData = path.join(root, 'Local');
    const appData = path.join(root, 'Roaming');

    // Create Firefox Roaming profile + Local cache2 (real Windows Gecko layout)
    const ffLocalCache = path.join(localAppData, 'Mozilla', 'Firefox', 'Profiles', 'abc.default-release', 'cache2');
    const ffRoamingProfile = path.join(appData, 'Mozilla', 'Firefox', 'Profiles', 'abc.default-release');
    fs.mkdirSync(ffLocalCache, { recursive: true });
    fs.mkdirSync(ffRoamingProfile, { recursive: true });
    fs.writeFileSync(path.join(ffLocalCache, 'entry1.bin'), Buffer.alloc(4096, 1));

    // Create Vivaldi & Zen profiles
    fs.mkdirSync(path.join(localAppData, 'Vivaldi', 'User Data', 'Default', 'Cache'), { recursive: true });
    fs.mkdirSync(path.join(localAppData, 'zen', 'Profiles', 'z1.default', 'cache2'), { recursive: true });
    fs.writeFileSync(path.join(localAppData, 'zen', 'Profiles', 'z1.default', 'cache2', 'z.bin'), Buffer.alloc(2048, 2));

    const targets = cleaner.getBrowserTargets({
      LOCALAPPDATA: localAppData,
      APPDATA: appData,
      ProgramFiles: path.join(root, 'PF'),
      'ProgramFiles(x86)': path.join(root, 'PF86')
    });

    const ids = targets.map(t => t.id);
    assert.ok(ids.includes('firefox_cache'), 'Should detect Firefox');
    assert.ok(ids.includes('vivaldi_cache'), 'Should detect Vivaldi');
    assert.ok(ids.includes('zen_cache'), 'Should detect Zen Browser');

    const ffTarget = targets.find(t => t.id === 'firefox_cache');
    const analyzed = await cleaner.analyzeTarget(ffTarget);
    assert.equal(analyzed.exists, true);
    assert.equal(analyzed.size, 4096);
    assert.equal(analyzed.count, 1);

    const geckoDirs = cleanerBrowsers.getGeckoCacheDirs(ffTarget.browserMeta);
    assert.equal(geckoDirs.length, 1);
    assert.ok(geckoDirs[0].includes('Local'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('cleaner directory walker and cleaner honor AbortSignal mid-walk', async () => {
  const root = makeTempDir('sn-abort-');
  try {
    fs.writeFileSync(path.join(root, 'a.tmp'), 'hello');
    const ac = new AbortController();
    ac.abort();

    const sizeRes = await cleaner.getDirSizeAsync(root, 0, { signal: ac.signal });
    assert.equal(sizeRes.aborted, true);
    assert.equal(sizeRes.count, 0);

    const cleanRes = await cleaner.cleanDirectoryContentsAsync(root, 0, { signal: ac.signal, honorGlobalAbort: false });
    assert.equal(cleanRes.aborted, true);
    assert.equal(cleanRes.deletedCount, 0);
    assert.equal(fs.existsSync(path.join(root, 'a.tmp')), true, 'File must not be deleted when already aborted');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('optimizer StartupApproved binary decoder, toggle, and anti-cheat guard work accurately', async () => {
  assert.equal(optimizer.parseStartupApprovedBytes([0x02, 0, 0, 0]), true);
  assert.equal(optimizer.parseStartupApprovedBytes([0x00, 0, 0, 0]), true);
  assert.equal(optimizer.parseStartupApprovedBytes([0x06, 0, 0, 0]), true);
  assert.equal(optimizer.parseStartupApprovedBytes([0x03, 0, 0, 0]), false);
  assert.equal(optimizer.parseStartupApprovedBytes([0x07, 0, 0, 0]), false);

  const mapped = optimizer.resolveStartupApprovedTarget('Discord', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run');
  assert.equal(mapped.approvedKey, 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run');

  // Protected anti-cheat entry must be refused
  const blocked = await optimizer.setStartupProgramEnabled('vgtray', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', false, {
    skipLedger: true,
    runPowerShellFn: async () => ({ stdout: 'SUCCESS', stderr: '' })
  });
  assert.equal(blocked.success, false);
  assert.match(blocked.error, /Protected/i);

  // Normal app toggle writes binary StartupApproved value
  let capturedScript = '';
  const okRes = await optimizer.setStartupProgramEnabled('Discord', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', false, {
    skipLedger: true,
    runPowerShellFn: async (script) => {
      capturedScript = script;
      return { stdout: 'SUCCESS', stderr: '' };
    }
  });
  assert.equal(okRes.success, true);
  assert.equal(okRes.enabled, false);
  assert.match(capturedScript, /StartupApproved\\Run/);
  assert.match(capturedScript, /\[byte\]3/);
});

test('dns atomic profile persistence, InterfaceGuid revert fallback, and Linked-IP auto-refresher', async () => {
  const dir = makeTempDir('sn-dns-');
  try {
    const saveRes = dns.saveCustomProfiles([
      {
        id: 'nd-1',
        name: 'My NextDNS',
        ipv4: ['45.90.28.0'],
        linkIpUrl: 'https://link-ip.nextdns.io/abc123/secret999'
      }
    ], dir, { allowPlaintextFallback: true });
    assert.equal(saveRes.success, true);

    const loaded = dns.loadCustomProfiles(dir);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].linkIpUrl, 'https://link-ip.nextdns.io/abc123/secret999');

    const revertPs = dns.buildRevertDnsScript('Ethernet', 'all', '{1234-ABCD}');
    assert.match(revertPs, /InterfaceGuid -ieq \$hintGuid/);

    const syncedUrls = [];
    const refresher = dns.createLinkedIpAutoRefresher({
      userDataPath: dir,
      syncFn: async (url) => {
        syncedUrls.push(url);
        return { success: true };
      }
    });
    const status = refresher.configure(30);
    assert.equal(status.enabled, true);
    assert.equal(status.intervalMinutes, 30);
    const runRes = await refresher.runNow();
    assert.equal(runRes.syncedCount, 1);
    assert.deepEqual(syncedUrls, ['https://link-ip.nextdns.io/abc123/secret999']);
    refresher.stop();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('restore-point detects Windows 24-hour frequency cap when sequence number does not advance', async () => {
  const throttled = await restorePoint.createRestorePoint('Test Checkpoint', {
    runPowerShellFn: async () => ({
      stdout: JSON.stringify({ Status: 'SUCCESS', BeforeSeq: 42, AfterSeq: 42, CreatedNew: false }),
      stderr: '',
      code: 0
    })
  });
  assert.equal(throttled.success, false);
  assert.equal(throttled.throttledByFrequencyCap, true);
  assert.match(throttled.warning, /24[\s-]hours?/i);

  const created = await restorePoint.createRestorePoint('Fresh Checkpoint', {
    runPowerShellFn: async () => ({
      stdout: JSON.stringify({ Status: 'SUCCESS', BeforeSeq: 42, AfterSeq: 43, CreatedNew: true }),
      stderr: '',
      code: 0
    })
  });
  assert.equal(created.success, true);
  assert.equal(created.throttledByFrequencyCap, false);
  assert.equal(created.sequenceNumber, 43);
});

test('tools Duplicate Hunter uses SHA-256, custom rootPath, and honors AbortSignal', async () => {
  const dir = makeTempDir('sn-dup-');
  try {
    const payload = Buffer.alloc(4096, 0x5a);
    fs.writeFileSync(path.join(dir, 'file1.bin'), payload);
    fs.writeFileSync(path.join(dir, 'file2.bin'), payload);
    fs.writeFileSync(path.join(dir, 'unique.bin'), Buffer.alloc(4096, 0x33));

    const groups = await tools.findDuplicateFiles('Downloads', { rootPath: dir, minBytes: 100, concurrency: 2 });
    assert.equal(groups.length, 1);
    assert.equal(groups[0].algorithm, 'sha256');
    assert.equal(groups[0].hash.length, 64, 'SHA-256 hex digest must be 64 chars');
    assert.equal(groups[0].files.length, 2);

    // Aborted scan returns empty quickly
    const ac = new AbortController();
    ac.abort();
    const abortedGroups = await tools.findDuplicateFiles('Downloads', { rootPath: dir, minBytes: 100, signal: ac.signal });
    assert.equal(abortedGroups.length, 0);

    // getLargeFiles custom rootPath
    const large = await tools.getLargeFiles(1, { rootPath: dir });
    assert.ok(Array.isArray(large));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ipc-validator validates optimizer:setStartupProgramEnabled and tools:findDuplicateFiles named folders', () => {
  assert.equal(
    ipcValidator.validateChannelArgs('optimizer:setStartupProgramEnabled', ['Discord', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', false]).valid,
    true
  );
  assert.equal(
    ipcValidator.validateChannelArgs('optimizer:setStartupProgramEnabled', ['Discord', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'nope']).valid,
    false
  );
  assert.equal(
    ipcValidator.validateChannelArgs('tools:findDuplicateFiles', ['Downloads', { maxDepth: 6, concurrency: 4 }]).valid,
    true
  );
  assert.equal(
    ipcValidator.validateChannelArgs('tools:findDuplicateFiles', ['D:\\Games', { maxDepth: 4 }]).valid,
    true
  );
  assert.equal(
    ipcValidator.validateChannelArgs('tools:findDuplicateFiles', ['C:\\Users\\..\\Windows']).valid,
    false
  );
});
