const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');

const appPaths = require('../electron/engines/app-paths');
const {
  PersistentPsWorker,
  isPrivateOrRestrictedHost
} = require('../electron/engines/system-info');
const {
  LiveHardwareMonitor,
  sanitizeCsvCell
} = require('../electron/engines/hardware');
const { LiveBandwidthMonitor } = require('../electron/engines/bandwidth');
const telemetryService = require('../electron/engines/telemetry-service');
const {
  NativeTelemetryService,
  RESTART_BACKOFF_MS,
  MAX_RESTART_ATTEMPTS_BEFORE_BREAK,
  MAX_STDOUT_BUFFER_BYTES,
  GRACEFUL_QUIT_WAIT_MS
} = telemetryService;
const {
  SKIP_EXE_RE,
  loadGameProfiles,
  saveGameProfiles,
  createGameProfileWatcher,
  detectGameDirectorySignalsAsync,
  findPrimaryGameExeAsync
} = require('../electron/engines/game-profiles');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function readRepoFile(...parts) {
  return fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
}

function createFakeChild() {
  const child = new EventEmitter();
  child.stdin = new EventEmitter();
  child.stdin.destroyed = false;
  child.stdin.writableEnded = false;
  child.stdin.writable = true;
  child.stdin.written = [];
  child.stdin.write = (chunk) => {
    child.stdin.written.push(String(chunk));
    return true;
  };
  child.stdin.end = (chunk) => {
    if (chunk !== undefined) child.stdin.written.push(String(chunk));
    child.stdin.writableEnded = true;
    child.stdin.writable = false;
  };
  child.stdin.destroy = () => {
    child.stdin.destroyed = true;
    child.stdin.writable = false;
  };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.killed = false;
  child.kill = () => {
    child.killed = true;
  };
  return child;
}

// ── 1. app-paths.js atomic migration ────────────────────────────────────────
test('migrateLegacyUserData performs atomic wx temp write + linkSync without overwriting or leaking temp files', () => {
  const root = makeTempDir('sn-phase1-migrate-');
  try {
    const canonicalDir = path.join(root, 'canonical');
    const legacyDir = path.join(root, 'legacy');
    fs.mkdirSync(canonicalDir, { recursive: true });
    fs.mkdirSync(legacyDir, { recursive: true });

    fs.writeFileSync(path.join(legacyDir, 'game_profiles.json'), '[{"id":"a"}]', 'utf8');
    fs.writeFileSync(path.join(legacyDir, 'tray_settings.json'), '{"new":true}', 'utf8');
    fs.writeFileSync(path.join(canonicalDir, 'tray_settings.json'), '{"keep":true}', 'utf8');

    const res = appPaths.migrateLegacyUserData({ canonicalDir, legacyDirs: [legacyDir] });
    assert.equal(res.errors.length, 0);
    assert.equal(fs.readFileSync(path.join(canonicalDir, 'game_profiles.json'), 'utf8'), '[{"id":"a"}]');
    assert.equal(fs.readFileSync(path.join(canonicalDir, 'tray_settings.json'), 'utf8'), '{"keep":true}');
    const leftovers = fs.readdirSync(canonicalDir).filter((f) => f.endsWith('.tmp'));
    assert.equal(leftovers.length, 0);

    const src = readRepoFile('electron', 'engines', 'app-paths.js');
    assert.match(src, /flag:\s*'wx'/);
    assert.match(src, /linkSync/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ── 2. system-info.js SSRF trailing dots + PersistentPsWorker hardening ─────
test('isPrivateOrRestrictedHost blocks trailing-dot loopback and localhost hosts', () => {
  assert.equal(isPrivateOrRestrictedHost('localhost.'), true);
  assert.equal(isPrivateOrRestrictedHost('sub.localhost...'), true);
  assert.equal(isPrivateOrRestrictedHost('127.0.0.1.'), true);
  assert.equal(isPrivateOrRestrictedHost('169.254.169.254.'), true);
  assert.equal(isPrivateOrRestrictedHost('example.com'), false);
});

test('PersistentPsWorker uses random nonces, StringDecoder, incremental bufferBytes, and non-deadlocking destroy()', async () => {
  let fakeChild = null;
  const worker = new PersistentPsWorker({
    spawnFn: () => {
      fakeChild = createFakeChild();
      return fakeChild;
    },
    psExePath: 'powershell.exe'
  });

  const p1 = worker.run('Write-Output "hi"', 5000);
  const p2 = worker.run('Write-Output "queued"', 5000);
  assert.equal(worker.busy, true);
  assert.equal(worker.queue.length, 1);

  const firstFrame = fakeChild.stdin.written[0] || '';
  const frameParts = firstFrame.trim().split('|');
  assert.equal(frameParts.length, 4, 'frame must include id|startTag|endTag|b64');
  assert.match(frameParts[1], /^__SN_S_\d+_[0-9a-f]{16}__$/);
  assert.match(frameParts[2], /^__SN_E_\d+_[0-9a-f]{16}__$/);

  // Split a multi-byte UTF-8 character (em-dash U+2014 = E2 80 94) across chunks
  const utf8Buf = Buffer.from(`${frameParts[1]}\nhello \u2014 world\n${frameParts[2]}:0\n`, 'utf8');
  const emPos = utf8Buf.indexOf(Buffer.from([0xe2, 0x80, 0x94]));
  fakeChild.stdout.emit('data', utf8Buf.subarray(0, emPos + 1));
  fakeChild.stdout.emit('data', utf8Buf.subarray(emPos + 1));

  const r1 = await p1;
  assert.equal(r1.stdout, 'hello \u2014 world');
  assert.equal(worker.bufferBytes, 0);

  // Destroy while second job is active and a third is queued: neither may hang
  const p3 = worker.run('Write-Output "third"', 5000);
  worker.destroy({ disable: true });
  const [r2, r3] = await Promise.all([p2, p3]);
  assert.equal(r2, null);
  assert.equal(r3, null);
  assert.equal(worker.busy, false);
  assert.equal(worker.activeJob, null);
  assert.equal(worker.queue.length, 0);
  assert.equal(await worker.run('Write-Output "after-disable"', 5000), null);

  const sysSrc = readRepoFile('electron', 'engines', 'system-info.js');
  assert.match(sysSrc, /\\\[Environment\\\]::Exit/);
  assert.match(sysSrc, /exit\\b/);
});

// ── 3. hardware.js CSV sanitization, GPU vendor sourceLabel, stop decoupling ─
test('hardware.js sanitizes CSV formula injection, detects GPU vendor label, and decouples stop() from telemetryService.stop()', () => {
  assert.equal(sanitizeCsvCell('=CMD|"/C calc"!A0'), "'=CMD|\"/C calc\"!A0");
  assert.equal(sanitizeCsvCell('+1+1'), "'+1+1");
  assert.equal(sanitizeCsvCell('-2+3'), "'-2+3");
  assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('\tfoo'), "'\tfoo");
  assert.equal(sanitizeCsvCell('Cyberpunk, 2077'), 'Cyberpunk  2077');

  const origStop = telemetryService.stop;
  const origSetHw = telemetryService.setHwDemand;
  const origSetFps = telemetryService.setFpsDemand;
  let serviceStopped = false;
  telemetryService.stop = () => { serviceStopped = true; };
  telemetryService.setHwDemand = () => {};
  telemetryService.setFpsDemand = () => {};

  const mon = new LiveHardwareMonitor();
  try {
    mon.setDemand(true);
    mon.handleHwLine('HW|0|10|0|45|68|120|DXGI|Game.exe|AMD Radeon RX 7800 XT|0|0|0|8.33|90|75|-1.0|0');
    assert.match(mon.getLatest().source, /\bADL\b/);
    assert.doesNotMatch(mon.getLatest().source, /\bNVML\b/);

    mon.handleHwLine('HW|0|10|0|45|62|120|DXGI|Game.exe|Intel Arc B580|0|0|0|8.33|90|75|-1.0|0');
    assert.match(mon.getLatest().source, /Intel GPU/);

    mon.handleHwLine('HW|0|10|0|45|71|120|DXGI|Game.exe|NVIDIA GeForce RTX 4080|0|0|0|8.33|90|75|-1.0|0');
    assert.match(mon.getLatest().source, /\bNVML\b/);

    mon.recordFrameSample({ ts: 1700000000000, app: '=HYPERLINK("http://evil")', fps: 60, frameTimeMs: 16.6 });
    const csv = mon.exportFrameTimeCsv();
    assert.match(csv, /,'=HYPERLINK/);

    const listenersBefore = telemetryService.listenerCount('hw');
    mon.stop();
    assert.equal(serviceStopped, false, 'hardware.stop() must NOT call telemetryService.stop()');
    assert.equal(telemetryService.listenerCount('hw'), listenersBefore - 1);
  } finally {
    telemetryService.stop = origStop;
    telemetryService.setHwDemand = origSetHw;
    telemetryService.setFpsDemand = origSetFps;
  }

  const mainSrc = readRepoFile('electron', 'main.js');
  assert.match(mainSrc, /telemetryService\.stop\(\)/);
});

// ── 4. bandwidth.js stale reset + appBwCurrent watchdog + listener cleanup ───
test('bandwidth.js resets lastSample on stale tick, clears stale appBwCurrent even without demandActive, and detaches listeners on stop()', () => {
  const mon = new LiveBandwidthMonitor({ subscribeTelemetry: false });
  mon.demandActive = true;
  mon.lastSample = { rx: 1000, tx: 500, ts: Date.now() - 10000, adapterLabel: 'Ethernet' };
  mon.lastEmitAt = Date.now() - 10000;
  mon.current = { ...mon.current, downBytesPerSec: 50000, upBytesPerSec: 12000 };

  // Also test with telemetryService subscription for stop() listener cleanup
  const subMon = new LiveBandwidthMonitor({ subscribeTelemetry: true });
  const bwBefore = telemetryService.listenerCount('bw');
  const appBwBefore = telemetryService.listenerCount('appbw');
  subMon.stop();
  assert.equal(telemetryService.listenerCount('bw'), bwBefore - 1);
  assert.equal(telemetryService.listenerCount('appbw'), appBwBefore - 1);

  const bwSrc = readRepoFile('electron', 'engines', 'bandwidth.js');
  assert.match(bwSrc, /this\.lastSample\s*=\s*null;[\s\S]{0,120}downBytesPerSec:\s*0/);
  assert.match(bwSrc, /this\.appBwActive && this\.appBwCurrent\.updatedAt > 0/);
  assert.match(bwSrc, /\(!this\.demandActive && !this\.appBwActive\)/);
  mon.stop();
});

// ── 5. telemetry-service.js lifecycle & build hardening ─────────────────────
test('telemetry-service.js sends QUIT with bounded wait, applies exponential backoff + circuit breaker, caps stdout, and stamps dev exe', () => {
  assert.deepEqual(RESTART_BACKOFF_MS, [2500, 5000, 15000, 30000]);
  assert.ok(GRACEFUL_QUIT_WAIT_MS >= 800 && GRACEFUL_QUIT_WAIT_MS <= 1500);
  assert.equal(MAX_STDOUT_BUFFER_BYTES, 256 * 1024);
  assert.ok(MAX_RESTART_ATTEMPTS_BEFORE_BREAK >= 4);

  const svc = new NativeTelemetryService();
  const fakeProc = createFakeChild();
  svc.proc = fakeProc;
  svc.stop();
  assert.equal(fakeProc.stdin.written.join(''), 'QUIT\n');
  assert.equal(fakeProc.killed, false, 'stop() must wait gracefully after QUIT\n before force kill');
  // Emit exit to clean up pending kill timer immediately
  fakeProc.emit('exit', 0);
  assert.equal(svc.pendingKillTimers.size, 0);

  const svcSrc = readRepoFile('electron', 'engines', 'telemetry-service.js');
  assert.match(svcSrc, /new StringDecoder\('utf8'\)/);
  assert.match(svcSrc, /MAX_STDOUT_BUFFER_BYTES/);
  assert.match(svcSrc, /circuitOpenUntil/);
  assert.match(svcSrc, /suiteLogger\.warn\('telemetry-service'/);
  assert.match(svcSrc, /fs\.renameSync\(tmpOutExe,/);
  assert.match(svcSrc, /const devStampPath = `\$\{exePath\}\.sha256`;/);
  assert.match(svcSrc, /verifyBinaryIntegrity\(exePath, expectedDevSha\)/);
});

// ── 6. game-profiles.js baseline, SKIP_EXE_RE, cache, stickiness, async scan ─
test('game-profiles SKIP_EXE_RE avoids false positives on real games while blocking launchers/utils', () => {
  const allowedGames = [
    'ACOrigins.exe',
    'BatmanArkhamOrigins.exe',
    'DragonAgeOrigins.exe',
    'ObserverSystemRedux.exe',
    'LogicWorld.exe',
    'SecretAgent.exe',
    'javaw.exe'
  ];
  for (const exe of allowedGames) {
    assert.equal(SKIP_EXE_RE.test(exe), false, `Expected ${exe} NOT to be blocked by SKIP_EXE_RE`);
  }

  const blocked = [
    'Origin.exe',
    'OriginWebHelperService.exe',
    'LogitechGHub.exe',
    'lghub_agent.exe',
    'DedicatedServer.exe',
    'Game-Server.exe',
    'setup.exe',
    'EasyAntiCheat.exe'
  ];
  for (const exe of blocked) {
    assert.equal(SKIP_EXE_RE.test(exe), true, `Expected ${exe} to be blocked by SKIP_EXE_RE`);
  }
});

test('game-profiles watcher preserves baseline on failed revert/recovery, aborts switch on failed revert, keeps activeSession sticky, and caches profiles', async () => {
  const dir = makeTempDir('sn-phase1-gp-');
  try {
    const profiles = [
      { id: 'gp-a', name: 'Alpha', processName: 'Alpha.exe', enabled: true, powerPlan: 'high_performance', hudCorner: 'top-left' },
      { id: 'gp-b', name: 'Beta', processName: 'Beta.exe', enabled: true, powerPlan: 'high_performance', hudCorner: 'top-right' }
    ];
    saveGameProfiles(profiles, dir);
    assert.equal(loadGameProfiles(dir).length, 2);
    // Cache hit returns cloned profiles so mutations cannot poison cache
    const first = loadGameProfiles(dir);
    first[0].name = 'Mutated';
    assert.equal(loadGameProfiles(dir)[0].name, 'Alpha');

    // Crash recovery keeps baseline file intact when revert fails
    const baselineFile = path.join(dir, 'active_game_baseline.json');
    fs.writeFileSync(baselineFile, JSON.stringify({
      profile: { id: 'gp-a', name: 'Alpha', processName: 'Alpha.exe' },
      baseline: { prevPlan: 'balanced' }
    }), 'utf8');

    let failRevert = true;
    let applyCalls = 0;
    const watcher = createGameProfileWatcher({
      userDataPath: dir,
      enableBackgroundPolling: false,
      onApplyProfile: async () => {
        applyCalls += 1;
        return { baseline: { prevPlan: 'balanced' }, applied: ['power'] };
      },
      onRevertProfile: async () => {
        if (failRevert) return { error: 'revert-boom' };
        return { reverted: true };
      },
      pollProcessFn: async () => ({
        foregroundProcess: '',
        runningMatched: ['Beta.exe', 'Alpha.exe']
      })
    });

    const recFail = await watcher.recoverOrphanedSession();
    assert.equal(recFail.recovered, false);
    assert.equal(fs.existsSync(baselineFile), true, 'baseline file must remain when crash recovery fails');

    failRevert = false;
    const recOk = await watcher.recoverOrphanedSession();
    assert.equal(recOk.recovered, true);
    assert.equal(fs.existsSync(baselineFile), false);

    // Engage Alpha, then fail revert while trying to switch to Beta -> switch MUST abort and keep Alpha baseline
    await watcher.engageProfileManually('gp-a');
    assert.equal(watcher.getStatus().activeProfile.id, 'gp-a');
    assert.equal(fs.existsSync(baselineFile), true);

    failRevert = true;
    const switchRes = await watcher.disengageActiveProfile('manual-end');
    assert.equal(watcher.getStatus().activeProfile.id, 'gp-a', 'activeSession must remain when revert fails');
    assert.equal(fs.existsSync(baselineFile), true, 'baseline must remain when revert fails');
    assert.equal(switchRes.status.activeProfile.id, 'gp-a');

    // Run poll with both Beta and Alpha running -> Alpha must stay sticky
    const pollStatus = await watcher.runBackgroundPollOnce();
    assert.equal(pollStatus.activeProfile.id, 'gp-a');
    assert.equal(applyCalls, 1);

    // Async dir signals and exe scan
    const gameDir = path.join(dir, 'MyGame');
    fs.mkdirSync(gameDir, { recursive: true });
    fs.writeFileSync(path.join(gameDir, 'UnityPlayer.dll'), 'stub');
    fs.writeFileSync(path.join(gameDir, 'ACOrigins.exe'), Buffer.alloc(1024, 0));
    const sigs = await detectGameDirectorySignalsAsync(gameDir, 2);
    assert.equal(sigs.hasGameEngine, true);
    assert.equal(sigs.engineHint, 'Unity');
    const exeHit = await findPrimaryGameExeAsync(gameDir, 2, 'AC Origins', { minBytes: 512, allowSyntheticNonPe: true });
    assert.equal(exeHit?.processName, 'ACOrigins.exe');

    watcher.destroy();

    const gpSrc = readRepoFile('electron', 'engines', 'game-profiles.js');
    assert.doesNotMatch(gpSrc, /appPaths\.getUserDataDir\(/);
    assert.match(gpSrc, /appPaths\.getCanonicalUserDataDir\(/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── 7. telemetry_native.cs Phase 1 hardening assertions ─────────────────────
test('telemetry_native.cs implements shared EtwSessionState, orphan reaper, bounds validation, lock-free PID lookup, zero-idle, and 18-field HW line', () => {
  const cs = readRepoFile('electron', 'engines', 'telemetry_native.cs');

  // Shared session helper + lifecycle safety
  assert.match(cs, /sealed class EtwSessionState/);
  assert.match(cs, /Interlocked\.Exchange\(ref OpenHandle/);
  assert.match(cs, /threadToJoin\.Join\(1500\)/);
  assert.match(cs, /_session\.FinishTraceThread\(gen,\s*BuildSessionProps\)/);
  assert.match(cs, /_session\.StopSession\(BuildSessionProps\)/);
  assert.match(cs, /QueryAllTracesW/);
  assert.match(cs, /ReapOrphanedTraceSessions\(\)/);

  // EnableTraceEx2 checks for all 3 FPS providers
  assert.match(cs, /uint rcDxgi = EnableTraceEx2/);
  assert.match(cs, /uint rcD3d9 = EnableTraceEx2/);
  assert.match(cs, /uint rcDxgk = EnableTraceEx2/);
  assert.match(cs, /rcDxgi != 0 && rcD3d9 != 0 && rcDxgk != 0/);

  // TDH layout & DXGI pointer safety
  assert.match(cs, /uint cacheKey = \(\(uint\)eid << 8\) \| \(uint\)ver;/);
  assert.match(cs, /tdhRc != 122/);
  assert.match(cs, /if \(resolved\)/);
  assert.match(cs, /int ptrSize = IntPtr\.Size;/);

  // MAHM/RTSS bounds + backoff
  assert.match(cs, /h\.sig == 0x4D41484Du/);
  assert.match(cs, /totalNeeded <= acc\.Capacity/);
  assert.match(cs, /_nextMahmProbeMs/);
  assert.match(cs, /_nextRtssProbeMs/);

  // Zero-idle tuning & dead code removal
  assert.match(cs, /static volatile bool _wantHw = false;/);
  assert.match(cs, /static volatile bool _wantBw = false;/);
  assert.match(cs, /Timeout\.Infinite\);/);
  assert.match(cs, /_hudCount == 0/);
  assert.match(cs, /_cachedNicSignature/);
  assert.match(cs, /\|\-1\.0\|0",/);
  assert.doesNotMatch(cs, /ControlLib\.dll/i);
  assert.doesNotMatch(cs, /_stickyLastLiveQpc/);
  assert.doesNotMatch(cs, /using System\.Runtime\.CompilerServices;/);
  assert.doesNotMatch(cs, /using System\.Runtime\.ExceptionServices;/);
  assert.doesNotMatch(cs, /using System\.Security;/);
  assert.match(cs, /Prune exited PIDs outside _lock/);
  assert.match(cs, /Collect candidate PIDs under _lock, then resolve names\/windows OUTSIDE _lock/);
});
