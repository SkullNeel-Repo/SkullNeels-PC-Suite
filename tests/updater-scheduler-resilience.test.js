const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const updater = require('../electron/engines/updater');
const scheduler = require('../electron/engines/scheduler');
const appPaths = require('../electron/engines/app-paths');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function decodeEncodedPs(launchCmd) {
  const joined = Array.isArray(launchCmd.args) ? launchCmd.args.join(' ') : '';
  const m = joined.match(/-EncodedCommand\s+([A-Za-z0-9+/=]+)/i);
  assert.ok(m, 'Expected -EncodedCommand payload in decoupled launch command');
  return Buffer.from(m[1], 'base64').toString('utf16le');
}

function createFakeHttpsRequest(handler) {
  return (reqOptions, cb) => {
    const req = new EventEmitter();
    req.setTimeout = () => {};
    req.destroy = () => {};
    req.end = () => {
      setImmediate(() => {
        try {
          const outcome = handler(reqOptions);
          if (outcome instanceof Error) {
            req.emit('error', outcome);
            return;
          }
          const res = new EventEmitter();
          res.statusCode = outcome.statusCode || 200;
          res.headers = outcome.headers || {};
          res.resume = () => {};
          res.setEncoding = () => {};
          cb(res);
          const chunks = Array.isArray(outcome.chunks)
            ? outcome.chunks
            : [Buffer.from(outcome.body || '', 'utf8')];
          for (const ch of chunks) {
            res.emit('data', Buffer.isBuffer(ch) ? ch : Buffer.from(String(ch)));
          }
          res.emit('end');
        } catch (err) {
          req.emit('error', err);
        }
      });
    };
    return req;
  };
}

function createFakeElectronNet(handler) {
  return {
    request(opts) {
      const req = new EventEmitter();
      req.setHeader = () => {};
      req.abort = () => {};
      req.end = () => {
        setImmediate(() => {
          try {
            const outcome = handler(opts);
            if (outcome instanceof Error) {
              req.emit('error', outcome);
              return;
            }
            const res = new EventEmitter();
            res.statusCode = outcome.statusCode || 200;
            res.headers = outcome.headers || {};
            res.resume = () => {};
            req.emit('response', res);
            const chunks = Array.isArray(outcome.chunks)
              ? outcome.chunks
              : [Buffer.from(outcome.body || '', 'utf8')];
            for (const ch of chunks) {
              res.emit('data', Buffer.isBuffer(ch) ? ch : Buffer.from(String(ch)));
            }
            res.emit('end');
          } catch (err) {
            req.emit('error', err);
          }
        });
      };
      return req;
    }
  };
}

test('Updater allowlist includes github-releases.githubusercontent.com and blocks unknown hosts', () => {
  assert.equal(updater.ALLOWED_RELEASE_HOSTS.has('github-releases.githubusercontent.com'), true);
  assert.equal(
    updater.isAllowedReleaseUrl('https://github-releases.githubusercontent.com/12345/Setup.exe'),
    true
  );
  assert.equal(
    updater.isAllowedReleaseUrl('https://evil.example.com/Setup.exe'),
    false
  );
});

test('Electron net.request transport enforces redirect: manual and falls back to Node IPv4 on transient failure', async () => {
  const seenElectronUrls = [];
  const seenNodeOpts = [];

  const fakeElectronNet = createFakeElectronNet((opts) => {
    seenElectronUrls.push(opts);
    return new Error('net::ERR_CONNECTION_RESET');
  });

  const fakeHttps = createFakeHttpsRequest((reqOpts) => {
    seenNodeOpts.push({ hostname: reqOpts.hostname, path: reqOpts.path, family: reqOpts.family });
    return {
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ok: true })
    };
  });

  const result = await updater.performAllowlistedHttpsRequestWithRetry(
    'https://api.github.com/repos/SkullNeel-Repo/SkullNeels-PC-Suite/releases',
    {
      electronNetImpl: fakeElectronNet,
      useElectronNet: true,
      requestImpl: fakeHttps,
      retries: 1,
      retryDelayMs: 5,
      timeoutMs: 2000
    }
  );

  assert.equal(result.statusCode, 200);
  assert.equal(seenElectronUrls.length, 1);
  assert.equal(seenElectronUrls[0].redirect, 'manual', 'Electron net.request must disable automatic redirects');
  assert.equal(seenNodeOpts.length, 1);
  assert.equal(seenNodeOpts[0].family, 4, 'Retry fallback must pin IPv4 to avoid IPv6 blackholes');
});

test('Electron net.request blocks redirects to non-allowlisted hosts immediately', async () => {
  const fakeElectronNet = createFakeElectronNet(() => ({
    statusCode: 302,
    headers: { location: 'https://untrusted-mirror.example.org/payload.exe' },
    body: ''
  }));

  await assert.rejects(
    () => updater.performAllowlistedHttpsRequestWithRetry(
      'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/latest',
      {
        electronNetImpl: fakeElectronNet,
        useElectronNet: true,
        retries: 1,
        retryDelayMs: 5
      }
    ),
    /Redirect blocked outside HTTPS release allowlist/i
  );
});

test('checkForStableUpdate falls back to github.com/releases/latest on HTTP 503 and TLS/network errors on api.github.com', async () => {
  for (const mode of ['http_503', 'tls_error']) {
    updater.resetUpdaterStateForTests();
    const reqImpl = createFakeHttpsRequest((reqOpts) => {
      if (reqOpts.hostname === 'api.github.com') {
        if (mode === 'http_503') {
          return { statusCode: 503, headers: {}, body: 'Service Unavailable' };
        }
        const err = new Error('unable to verify the first certificate');
        err.code = 'UNABLE_TO_VERIFY_LEAF_SIGNATURE';
        return err;
      }
      if (reqOpts.hostname === 'github.com' && String(reqOpts.path).endsWith('/releases/latest')) {
        return {
          statusCode: 302,
          headers: {
            location: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/tag/v2.1.0'
          },
          body: ''
        };
      }
      if (reqOpts.hostname === 'github.com' && String(reqOpts.path).endsWith('/SHA256SUMS.txt')) {
        const fakeHash = 'a'.repeat(64);
        return {
          statusCode: 200,
          headers: {},
          body: `${fakeHash}  SkullNeels-PC-Suite-Setup-2.1.0-x64.exe\n`
        };
      }
      return { statusCode: 404, headers: {}, body: 'Not Found' };
    });

    const res = await updater.checkForStableUpdate({
      currentVersion: '1.4.4',
      requestImpl: reqImpl,
      useElectronNet: false,
      retries: 0,
      retryDelayMs: 5
    });

    assert.equal(res.updateAvailable, true, `Fallback should succeed for ${mode}: ${res.error || ''}`);
    assert.equal(res.resolvedViaWebFallback, true, `Fallback flag should be set for ${mode}`);
    assert.equal(res.release.version, '2.1.0');
    assert.equal(res.release.installerAsset.name, 'SkullNeels-PC-Suite-Setup-2.1.0-x64.exe');
    assert.ok(res.release.sumsAsset, 'Fallback must discover SHA256SUMS.txt');
  }
});

test('verifyFileSha256StreamTimingSafe and safeMoveFileWithRetry survive transient Windows Defender EBUSY/EPERM locks', async () => {
  const tmpDir = makeTempDir('sn-updater-lock-');
  try {
    const partPath = path.join(tmpDir, 'Setup.exe.part');
    const finalPath = path.join(tmpDir, 'Setup.exe');
    const payload = Buffer.from('SkullNeel verified setup binary payload v2.1.0');
    const expectedHash = crypto.createHash('sha256').update(payload).digest('hex');
    fs.writeFileSync(partPath, payload);

    // Simulate 2 EBUSY opens on fs.createReadStream before succeeding
    let openAttempts = 0;
    const origCreateReadStream = fs.createReadStream;
    fs.createReadStream = function patchedReadStream(p, opts) {
      if (p === partPath && openAttempts < 2) {
        openAttempts += 1;
        const stream = new EventEmitter();
        stream.destroy = () => {};
        setImmediate(() => {
          const e = new Error('EBUSY: resource busy or locked');
          e.code = 'EBUSY';
          stream.emit('error', e);
        });
        return stream;
      }
      return origCreateReadStream.call(this, p, opts);
    };

    try {
      const verifyRes = await updater.verifyFileSha256StreamTimingSafe(partPath, expectedHash, {
        maxAttempts: 5,
        baseDelayMs: 5
      });
      assert.equal(verifyRes.valid, true);
      assert.equal(verifyRes.actualHex, expectedHash);
      assert.equal(openAttempts, 2);
    } finally {
      fs.createReadStream = origCreateReadStream;
    }

    // Simulate EPERM on renameFn to verify copy+unlink fallback
    let renameCalls = 0;
    await updater.safeMoveFileWithRetry(partPath, finalPath, {
      maxAttempts: 3,
      baseDelayMs: 5,
      renameFn: () => {
        renameCalls += 1;
        const e = new Error('EPERM: operation not permitted');
        e.code = 'EPERM';
        throw e;
      }
    });
    assert.ok(renameCalls >= 2, 'Should retry rename before copy+unlink fallback');
    assert.equal(fs.existsSync(finalPath), true, 'Final file must exist after copy fallback');
    assert.equal(fs.existsSync(partPath), false, 'Part file should be cleaned up after copy fallback');
    assert.deepEqual(fs.readFileSync(finalPath), payload);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('buildDecoupledLaunchCommand hardens multi-process exit wait, admin detection, silent->interactive fallback, handoff log, and --post-update relaunch', () => {
  const verifiedPath = 'C:\\Users\\Test\\AppData\\Local\\SkullNeelsPCSuite\\updates\\SkullNeels-PC-Suite-Setup-2.0.0-x64.exe';
  const handoffLogPath = 'C:\\Users\\Test\\AppData\\Roaming\\SkullNeel\'s PC Suite\\updates\\last_install_handoff.json';

  const silentCmd = updater.buildDecoupledLaunchCommand(verifiedPath, 42424, {
    mode: 'silent',
    handoffLogPath
  });
  const psSilent = decodeEncodedPs(silentCmd);

  assert.match(psSilent, /Wait-Process -Id 42424 -Timeout 12/i);
  assert.match(psSilent, /Start-Sleep -Milliseconds 600/i);
  assert.match(psSilent, /SkullNeel's PC Suite/i, 'Must wait for all remaining Suite helper/renderer processes');
  assert.match(psSilent, /sn_telemetry/i, 'Must wait for telemetry helper process to release locks');
  assert.match(psSilent, /WindowsPrincipal/i, 'Must detect existing Administrator elevation');
  assert.match(psSilent, /Verb='RunAs'|-Verb RunAs/i, 'Must use RunAs when not already elevated');
  assert.match(psSilent, /\$fb=\$true|\$fallbackUsed = \$true/i, 'Must automatically fall back to visible wizard if /S fails');
  assert.match(psSilent, /1223/, 'Must not re-prompt if user explicitly cancelled UAC (1223)');
  assert.match(psSilent, /'--show-window',?\s*'--post-update'/i, 'Must relaunch visibly with post-update changelog flag');
  assert.match(psSilent, /last_install_handoff\.json/i, 'Must write diagnostic handoff result JSON');
  assert.equal(/\.ps1/i.test(psSilent), false, 'Must never write or execute temporary .ps1 scripts');

  const interactiveCmd = updater.buildDecoupledLaunchCommand(verifiedPath, 42424, {
    mode: 'interactive',
    handoffLogPath
  });
  const psInteractive = decodeEncodedPs(interactiveCmd);
  assert.match(psInteractive, /mode\s*=\s*'interactive'/i);
  assert.equal(psInteractive.includes("ArgumentList '/S'"), false, 'Interactive mode must not pass /S');
  assert.match(psInteractive, /'--show-window',?\s*'--post-update'/i);
});

test('shouldForceShowMainWindowOnLaunch overrides startMinimized and --tray after updates', () => {
  const sampleChangelog = {
    releases: {
      '2.0.0': {
        changes: ['New major release'],
        fixes: ['Hardened self-updater']
      }
    }
  };

  // Case 1: Normal tray launch with same version and no pending update -> stays in tray
  const normalTray = updater.shouldForceShowMainWindowOnLaunch({
    argv: ['app.exe', '--tray'],
    traySettings: { startMinimized: true, lastSeenAppVersion: '1.4.4', pendingPostUpdateVersion: '' },
    currentVersion: '1.4.4',
    settingsExisted: true,
    changelogData: sampleChangelog
  });
  assert.equal(normalTray.shouldShow, false);
  assert.equal(normalTray.openedAsTray, true);

  // Case 2: Version upgraded from 1.4.4 -> 2.0.0 -> MUST override startMinimized & --tray and show changelog
  const afterUpgrade = updater.shouldForceShowMainWindowOnLaunch({
    argv: ['app.exe', '--tray'],
    traySettings: { startMinimized: true, lastSeenAppVersion: '1.4.4', pendingPostUpdateVersion: '' },
    currentVersion: '2.0.0',
    settingsExisted: true,
    changelogData: sampleChangelog
  });
  assert.equal(afterUpgrade.shouldShow, true);
  assert.equal(afterUpgrade.openedAsTray, false);
  assert.equal(afterUpgrade.hasPendingPostUpdate, true);
  assert.equal(afterUpgrade.postUpdate.shouldShow, true);

  // Case 3: Pending post-update target version reached -> MUST stay open visibly
  const pendingReached = updater.shouldForceShowMainWindowOnLaunch({
    argv: ['app.exe', '--tray'],
    traySettings: { startMinimized: true, lastSeenAppVersion: '2.0.0', pendingPostUpdateVersion: '2.0.0' },
    currentVersion: '2.0.0',
    settingsExisted: true,
    changelogData: sampleChangelog
  });
  assert.equal(pendingReached.shouldShow, true);
  assert.equal(pendingReached.openedAsTray, false);
  assert.equal(pendingReached.hasPendingPostUpdate, true);

  // Case 4: Explicit --post-update CLI flag from installer relaunch -> MUST stay open visibly
  const cliPostUpdate = updater.shouldForceShowMainWindowOnLaunch({
    argv: ['app.exe', '--tray', '--show-window', '--post-update'],
    traySettings: { startMinimized: true, lastSeenAppVersion: '2.0.0', pendingPostUpdateVersion: '' },
    currentVersion: '2.0.0',
    settingsExisted: true,
    changelogData: sampleChangelog
  });
  assert.equal(cliPostUpdate.shouldShow, true);
  assert.equal(cliPostUpdate.openedAsTray, false);
  assert.equal(cliPostUpdate.postUpdate.shouldShow, true);
});

test('LEGACY_USER_FILES migrates scheduler config and maintenance history across updates', () => {
  assert.ok(appPaths.LEGACY_USER_FILES.includes('scheduler_config.json'));
  assert.ok(appPaths.LEGACY_USER_FILES.includes('last_maintenance.json'));
  assert.ok(appPaths.LEGACY_USER_FILES.includes('maintenance_history.json'));
});

test('Scheduler config persistence and schtasks.exe fallback parser handle 12h/24h schedules', () => {
  const tmpDir = makeTempDir('sn-sched-cfg-');
  try {
    const saved = scheduler.saveSchedulerConfig(
      { enabled: true, frequency: 'weekly', time: '03:30' },
      tmpDir
    );
    assert.equal(saved.enabled, true);
    assert.equal(saved.frequency, 'weekly');
    assert.equal(saved.time, '03:30');

    const loaded = scheduler.loadSchedulerConfig(tmpDir);
    assert.equal(loaded.enabled, true);
    assert.equal(loaded.frequency, 'weekly');
    assert.equal(loaded.time, '03:30');

    const parsed12h = scheduler.parseSchtasksListOutput([
      'TaskName:                             \\SkullNeelMaintenance',
      'Status:                               Ready',
      'Last Run Time:                        12/10/2026 3:30:00 AM',
      'Next Run Time:                        12/17/2026 3:30:00 AM',
      'Last Result:                          0',
      'Task To Run:                          powershell.exe -File "C:\\ProgramData\\SkullNeelsPCSuite\\scripts\\silent_maintenance.ps1"',
      'Schedule Type:                        Weekly',
      'Start Time:                           3:30:00 PM',
      'Run Level:                            Limited'
    ].join('\r\n'));

    assert.equal(parsed12h.exists, true);
    assert.equal(parsed12h.frequency, 'weekly');
    assert.equal(parsed12h.time, '15:30');
    assert.equal(parsed12h.lastTaskResult, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('reconcileScheduledTaskOnStartup adopts existing task, restores missing task after update, and migrates legacy task', async () => {
  // Scenario A: Schedule was saved before update, Windows task vanished during upgrade -> auto-restore!
  const tmpA = makeTempDir('sn-sched-reconcile-a-');
  try {
    scheduler.saveSchedulerConfig({ enabled: true, frequency: 'daily', time: '04:15' }, tmpA);
    let createdArgs = null;
    const resA = await scheduler.reconcileScheduledTaskOnStartup({
      userDataPath: tmpA,
      getStatusFn: async () => ({ exists: false }),
      createTaskFn: async (freq, time) => {
        createdArgs = { freq, time };
        return { success: true, status: { exists: true, frequency: freq, time } };
      },
      ensureScriptFn: async () => path.join(tmpA, 'silent_maintenance.ps1'),
      unregisterTaskFn: async () => ({ success: true })
    });

    assert.equal(resA.action, 'restored');
    assert.equal(resA.restored, true);
    assert.deepEqual(createdArgs, { freq: 'daily', time: '04:15' });
  } finally {
    fs.rmSync(tmpA, { recursive: true, force: true });
  }

  // Scenario B: Existing Windows task from pre-v1.4.5 with no scheduler_config.json -> adopt into config & refresh script
  const tmpB = makeTempDir('sn-sched-reconcile-b-');
  try {
    let refreshedScript = false;
    const expectedScriptPath = path.join(scheduler.getMaintenanceDir(), 'silent_maintenance.ps1');
    const resB = await scheduler.reconcileScheduledTaskOnStartup({
      userDataPath: tmpB,
      getStatusFn: async (name) => {
        if (name === scheduler.TASK_NAME) {
          return {
            exists: true,
            frequency: 'weekly',
            time: '02:00',
            runLevel: 'Limited',
            actionArguments: `-File "${expectedScriptPath}"`
          };
        }
        return { exists: false };
      },
      createTaskFn: async () => ({ success: true }),
      ensureScriptFn: async () => {
        refreshedScript = true;
        return expectedScriptPath;
      },
      unregisterTaskFn: async () => ({ success: true })
    });

    assert.equal(refreshedScript, true);
    assert.ok(['synced', 'repaired', 'adopted'].includes(resB.action));
    const adoptedCfg = scheduler.loadSchedulerConfig(tmpB);
    assert.equal(adoptedCfg.enabled, true);
    assert.equal(adoptedCfg.frequency, 'weekly');
    assert.equal(adoptedCfg.time, '02:00');
  } finally {
    fs.rmSync(tmpB, { recursive: true, force: true });
  }

  // Scenario C: Legacy task name found -> migrate cleanly to canonical SkullNeelMaintenance
  const tmpC = makeTempDir('sn-sched-reconcile-c-');
  try {
    let migratedTo = null;
    let removedLegacy = null;
    const resC = await scheduler.reconcileScheduledTaskOnStartup({
      userDataPath: tmpC,
      getStatusFn: async (name) => {
        if (name === 'SkullNeelSuiteMaintenance') {
          return { exists: true, frequency: 'onlogon', time: '' };
        }
        return { exists: false };
      },
      createTaskFn: async (freq, time, targetName) => {
        migratedTo = { freq, time, targetName };
        return { success: true, status: { exists: true, frequency: freq, time } };
      },
      ensureScriptFn: async () => path.join(tmpC, 'silent_maintenance.ps1'),
      unregisterTaskFn: async (legacyName) => {
        removedLegacy = legacyName;
        return { success: true };
      }
    });

    assert.equal(resC.action, 'migrated_legacy_task');
    assert.equal(resC.restored, true);
    assert.equal(migratedTo.freq, 'onlogon');
    assert.equal(migratedTo.targetName, scheduler.TASK_NAME);
    assert.equal(removedLegacy, 'SkullNeelSuiteMaintenance');
  } finally {
    fs.rmSync(tmpC, { recursive: true, force: true });
  }
});

test('Maintenance script captures freedBytes, durationMs, skipReason, and history while staying anti-cheat safe', () => {
  const body = scheduler.buildMaintenanceScriptBody();
  assert.match(body, /freedBytes/);
  assert.match(body, /durationMs/);
  assert.match(body, /skipReason/);
  assert.match(body, /maintenance_history\.json/);
  assert.equal(/WinRing0|ReadProcessMemory|WriteProcessMemory|SetWindowsHookEx/i.test(body), false);
});

test('createMaintenanceRunNotifier notifies once per run, defers during fullscreen games, and catches runs completed while app was closed', () => {
  let settings = { lastNotifiedMaintenanceRunAt: '' };
  let hwLatest = { d3dFullscreen: true };
  const desktopNotifs = [];
  const ipcEvents = [];

  const summary = {
    ranAt: '2026-12-10T03:00:02.000Z',
    durationMs: 1240,
    freedBytes: 128 * 1024 * 1024,
    tempSweptItems: 92,
    tempErrors: 0,
    trimmedProcs: 0,
    skippedTrim: true,
    skipReason: 'fullscreen_app',
    status: 'completed_trim_skipped'
  };

  const notifier = scheduler.createMaintenanceRunNotifier({
    readLastSummary: () => summary,
    getSettings: () => settings,
    saveSettings: (partial) => { settings = { ...settings, ...partial }; },
    getHardwareLatest: () => hwLatest,
    notifyUser: (title, body) => desktopNotifs.push({ title, body }),
    onRunDetected: (formatted) => ipcEvents.push(formatted)
  });

  // 1. Run detected while user is in a fullscreen game -> deferred, zero desktop popups
  const deferred = notifier.checkForNewRun();
  assert.equal(deferred.deferred, true);
  assert.equal(deferred.notified, false);
  assert.equal(desktopNotifs.length, 0);

  // 2. Game exits fullscreen -> notification fires immediately with clear skip reason & freed space
  hwLatest = { d3dFullscreen: false };
  const flushed = notifier.handleHardwareTelemetry({ d3dFullscreen: false });
  assert.equal(flushed.notified, true);
  assert.equal(desktopNotifs.length, 1);
  assert.equal(ipcEvents.length, 1);
  assert.match(desktopNotifs[0].body, /128\.0 MB/i);
  assert.match(desktopNotifs[0].body, /Fullscreen app\/game active/i);
  assert.equal(settings.lastNotifiedMaintenanceRunAt, summary.ranAt);

  // 3. Subsequent polls for the same ranAt are strictly deduplicated
  const dup = notifier.checkForNewRun();
  assert.equal(dup.notified, false);
  assert.equal(dup.deduplicated, true);
  assert.equal(desktopNotifs.length, 1);
});

test('classifyUpdaterError categorizes offline, tls, proxy, disk_lock, timeout, rate_limit, server, and allowlist with clear actionable hints', () => {
  const cases = [
    { err: Object.assign(new Error('getaddrinfo ENOTFOUND api.github.com'), { code: 'ENOTFOUND' }), category: 'offline', retryable: true },
    { err: Object.assign(new Error('unable to verify the first certificate'), { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' }), category: 'tls', retryable: true },
    { err: new Error('HTTP 407 Proxy Authentication Required'), category: 'proxy', retryable: true },
    { err: Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }), category: 'disk_lock', retryable: true },
    { err: Object.assign(new Error('Request timed out'), { code: 'ETIMEDOUT' }), category: 'timeout', retryable: true },
    { err: new Error('GitHub API rate limit exceeded (403)'), category: 'rate_limit', retryable: true },
    { err: new Error('GitHub returned HTTP 503 Service Unavailable'), category: 'server', retryable: true },
    { err: new Error('Blocked download URL outside allowlist'), category: 'allowlist', retryable: false }
  ];

  for (const tc of cases) {
    const classified = updater.classifyUpdaterError(tc.err, 'download');
    assert.equal(classified.category, tc.category, `Expected category ${tc.category} for ${tc.err.message}`);
    assert.equal(classified.retryable, tc.retryable);
    assert.ok(classified.message.length > 10, 'Expected clear user-facing error message');
    assert.ok(classified.hint.length > 10, 'Expected actionable troubleshooting hint');
  }
});

test('performAllowlistedHttpsRequestWithRetry uses exponential backoff and reports onRetry attempts', async () => {
  let calls = 0;
  const retryEvents = [];
  const res = await updater.performAllowlistedHttpsRequestWithRetry(
    updater.RELEASES_LATEST_URL,
    {
      retries: 2,
      retryDelayMs: 5,
      onRetry: (evt) => retryEvents.push(evt),
      requestImpl: createFakeHttpsRequest(() => {
        calls += 1;
        if (calls <= 2) {
          const err = new Error('read ECONNRESET');
          err.code = 'ECONNRESET';
          return err;
        }
        return { statusCode: 200, body: '{"ok":true}' };
      })
    }
  );

  assert.equal(calls, 3);
  assert.equal(res.statusCode, 200);
  assert.equal(retryEvents.length, 2);
  assert.equal(retryEvents[0].attempt, 1);
  assert.equal(retryEvents[1].attempt, 2);
  assert.ok(retryEvents[1].retryInMs >= retryEvents[0].retryInMs, 'Backoff delay should grow monotonically');
});

test('checkForStableUpdate persists release cache and falls back cleanly when offline', async () => {
  updater.resetUpdaterStateForTests();
  const tmpDir = makeTempDir('sn-updater-offline-cache-');
  try {
    const releasePayload = {
      tag_name: 'v2.1.0',
      name: 'SkullNeel\'s PC Suite v2.1.0',
      draft: false,
      prerelease: false,
      published_at: '2026-12-10T10:00:00Z',
      html_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/tag/v2.1.0',
      body: '## What Changed\n- Offline resilient updater\n## What Was Fixed\n- Installer stays visible',
      assets: [
        {
          name: 'SkullNeels-PC-Suite-Setup-2.1.0-x64.exe',
          size: 4096,
          browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SkullNeels-PC-Suite-Setup-2.1.0-x64.exe'
        },
        {
          name: 'SHA256SUMS.txt',
          size: 128,
          browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SHA256SUMS.txt'
        }
      ]
    };

    // 1. Online check succeeds and persists updates/release_cache.json
    const onlineRes = await updater.checkForStableUpdate({
      currentVersion: '1.4.4',
      userDataPath: tmpDir,
      requestImpl: createFakeHttpsRequest(() => ({
        statusCode: 200,
        body: JSON.stringify(releasePayload)
      }))
    });
    assert.equal(onlineRes.success, true);
    assert.equal(onlineRes.updateAvailable, true);
    assert.equal(fs.existsSync(updater.getReleaseCachePath(tmpDir)), true);

    // 2. Fresh startup while offline -> hydrates cached v2.1.0 release with offlineFallback=true
    updater.resetUpdaterStateForTests();
    const offlineCached = await updater.checkForStableUpdate({
      currentVersion: '1.4.4',
      userDataPath: tmpDir,
      retries: 0,
      requestImpl: createFakeHttpsRequest(() => {
        const err = new Error('getaddrinfo ENOTFOUND api.github.com');
        err.code = 'ENOTFOUND';
        return err;
      })
    });
    assert.equal(offlineCached.offlineFallback, true);
    assert.equal(offlineCached.updateAvailable, true);
    assert.equal(offlineCached.release.version, '2.1.0');
    assert.equal(offlineCached.errorCategory, 'offline');
    assert.ok(offlineCached.errorHint.length > 10);

    // 3. Offline with no prior cache -> falls back cleanly with bundled changelog summary and clear offline error
    const emptyDir = makeTempDir('sn-updater-offline-nocache-');
    try {
      updater.resetUpdaterStateForTests();
      const offlineNoCache = await updater.checkForStableUpdate({
        currentVersion: '1.4.4',
        userDataPath: emptyDir,
        retries: 0,
        requestImpl: createFakeHttpsRequest(() => {
          const err = new Error('getaddrinfo ENOTFOUND api.github.com');
          err.code = 'ENOTFOUND';
          return err;
        })
      });
      assert.equal(offlineNoCache.success, false);
      assert.equal(offlineNoCache.offlineFallback, true);
      assert.equal(offlineNoCache.errorCategory, 'offline');
      assert.ok(offlineNoCache.errorHint.length > 10);
      assert.ok(offlineNoCache.offlineChangelog, 'Expected bundled changelog info when offline without cache');
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('downloadAndVerifyUpdate emits retrying progress events before succeeding on retry', async () => {
  updater.resetUpdaterStateForTests();
  const tmpDir = makeTempDir('sn-updater-dl-retry-');
  try {
    const setupBuf = Buffer.from('MZ-dummy-verified-setup-payload-v2.1.0');
    const sha = crypto.createHash('sha256').update(setupBuf).digest('hex');
    const sumsText = `${sha}  SkullNeels-PC-Suite-Setup-2.1.0-x64.exe\n`;
    const setupUrl = 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SkullNeels-PC-Suite-Setup-2.1.0-x64.exe';
    const sumsUrl = 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SHA256SUMS.txt';

    let setupAttempts = 0;
    const progressEvents = [];
    const res = await updater.downloadAndVerifyUpdate({
      userDataPath: tmpDir,
      currentVersion: '1.4.4',
      retries: 2,
      retryDelayMs: 5,
      onProgress: (evt) => progressEvents.push(evt),
      release: {
        version: '2.1.0',
        installerAsset: {
          name: 'SkullNeels-PC-Suite-Setup-2.1.0-x64.exe',
          size: setupBuf.length,
          url: setupUrl
        },
        sumsAsset: {
          name: 'SHA256SUMS.txt',
          size: sumsText.length,
          url: sumsUrl
        }
      },
      requestImpl: createFakeHttpsRequest((opts) => {
        if (String(opts.path || '').includes('SHA256SUMS.txt')) {
          return { statusCode: 200, body: sumsText };
        }
        setupAttempts += 1;
        if (setupAttempts === 1) {
          const err = new Error('read ECONNRESET');
          err.code = 'ECONNRESET';
          return err;
        }
        return {
          statusCode: 200,
          headers: { 'content-length': String(setupBuf.length) },
          chunks: [setupBuf]
        };
      })
    });

    assert.equal(res.success, true);
    assert.equal(res.sha256, sha);
    assert.equal(setupAttempts, 2);
    assert.ok(progressEvents.some((p) => p.phase === 'retrying'), 'Should emit retrying progress event to UI');
    assert.ok(progressEvents.some((p) => p.phase === 'verified'), 'Should emit verified progress event');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('performOneClickUpdate defaults to visible interactive setup with -WindowStyle Normal and post-update changelog relaunch', async () => {
  updater.resetUpdaterStateForTests();
  const tmpDir = makeTempDir('sn-updater-oneclick-visible-');
  try {
    const setupBuf = Buffer.from('MZ-visible-setup-installer-v2.1.0');
    const sha = crypto.createHash('sha256').update(setupBuf).digest('hex');
    const sumsText = `${sha}  SkullNeels-PC-Suite-Setup-2.1.0-x64.exe\n`;
    const setupUrl = 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SkullNeels-PC-Suite-Setup-2.1.0-x64.exe';
    const sumsUrl = 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SHA256SUMS.txt';

    let spawnedCmd = null;
    const res = await updater.performOneClickUpdate({
      currentVersion: '1.4.4',
      userDataPath: tmpDir,
      requestImpl: createFakeHttpsRequest((opts) => {
        const reqPath = String(opts.path || '');
        if (reqPath.includes('/releases/latest')) {
          return {
            statusCode: 200,
            body: JSON.stringify({
              tag_name: 'v2.1.0',
              draft: false,
              prerelease: false,
              html_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/tag/v2.1.0',
              assets: [
                { name: 'SkullNeels-PC-Suite-Setup-2.1.0-x64.exe', size: setupBuf.length, browser_download_url: setupUrl },
                { name: 'SHA256SUMS.txt', size: sumsText.length, browser_download_url: sumsUrl }
              ]
            })
          };
        }
        if (reqPath.includes('SHA256SUMS.txt')) {
          return { statusCode: 200, body: sumsText };
        }
        return {
          statusCode: 200,
          headers: { 'content-length': String(setupBuf.length) },
          chunks: [setupBuf]
        };
      }),
      spawnFn: (exe, args) => {
        spawnedCmd = { exe, args };
        return { pid: 99999, unref() {} };
      }
    });

    assert.equal(res.success, true);
    assert.equal(res.mode, 'interactive');
    assert.ok(spawnedCmd, 'Expected decoupled installer command to spawn');
    const psScript = decodeEncodedPs(spawnedCmd);
    assert.match(psScript, /-WindowStyle Normal/i, 'Interactive setup must stay visible on screen');
    assert.equal(psScript.includes("ArgumentList '/S'"), false, 'Default one-click update must not run hidden silent /S');
    assert.match(psScript, /'--show-window',?\s*'--post-update'/i, 'Must automatically relaunch Suite visibly with release changelogs');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('evaluateTrayVisibilitySafeguard prevents hiding to system tray or hibernating during update and post-update launch', () => {
  const duringDownload = updater.evaluateTrayVisibilitySafeguard({
    state: { downloading: true },
    installingHandoff: false,
    postUpdatePending: false,
    action: 'hide'
  });
  assert.equal(duringDownload.allowHideToTray, false);
  assert.equal(duringDownload.allowHibernate, false);
  assert.equal(duringDownload.forceShowWindow, true);
  assert.equal(duringDownload.reason, 'update_download_in_progress');

  const duringInstall = updater.evaluateTrayVisibilitySafeguard({
    state: { downloading: false },
    installingHandoff: true,
    postUpdatePending: false,
    action: 'hide'
  });
  assert.equal(duringInstall.allowHideToTray, false);
  assert.equal(duringInstall.allowHibernate, false);
  assert.equal(duringInstall.forceShowWindow, true);
  assert.equal(duringInstall.reason, 'update_install_in_progress');

  const postUpdateHibernate = updater.evaluateTrayVisibilitySafeguard({
    state: { downloading: false },
    installingHandoff: false,
    postUpdatePending: true,
    action: 'hibernate'
  });
  assert.equal(postUpdateHibernate.allowHibernate, false);
  assert.equal(postUpdateHibernate.forceShowWindow, true);
  assert.equal(postUpdateHibernate.reason, 'post_update_changelog_pending');

  const idleHide = updater.evaluateTrayVisibilitySafeguard({
    state: { downloading: false },
    installingHandoff: false,
    postUpdatePending: false,
    action: 'hide'
  });
  assert.equal(idleHide.allowHideToTray, true);
  assert.equal(idleHide.allowHibernate, true);
  assert.equal(idleHide.forceShowWindow, false);
});

test('Electron main process enforces visible tray safeguards and interactive updater defaults', () => {
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');

  assert.match(mainSrc, /evaluateTrayVisibilitySafeguard/, 'main.js must wire evaluateTrayVisibilitySafeguard');
  assert.match(mainSrc, /pulseTopmost/, 'main.js must support foreground topmost pulse on update/post-update');
  assert.match(mainSrc, /updater\.checkForStableUpdate\(\{\s*userDataPath:\s*app\.getPath\('userData'\)/, 'main.js must pass userDataPath for offline release cache');
  assert.match(mainSrc, /lastInstallHandoffWarning:\s*lastInstallHandoffWarning\s*\|\|\s*''/, 'updater:getStatus must expose lastInstallHandoffWarning');
});

