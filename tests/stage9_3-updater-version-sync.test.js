const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');

const REPO_ROOT = path.resolve(__dirname, '..');
const updater = require('../electron/engines/updater');

test('NSIS build/installer.nsh has ZERO taskkill /T tree-kill commands', () => {
  const nshPath = path.join(REPO_ROOT, 'build', 'installer.nsh');
  const nsh = fs.readFileSync(nshPath, 'utf8');
  const lines = nsh.split(/\r?\n/);
  const taskkillLines = lines.filter(l => /taskkill/i.test(l));

  assert.ok(taskkillLines.length >= 2, 'Expected image-only taskkill lines in installer.nsh');
  for (const line of taskkillLines) {
    assert.equal(/\s\/T(?:\s|$)/i.test(line), false, `Found forbidden /T tree-kill in installer.nsh: ${line}`);
  }
  assert.ok(/taskkill\.exe"\s+\/IM\s+"\$\{APP_EXECUTABLE_FILENAME\}"\s+\/F/i.test(nsh));
  assert.ok(/taskkill\.exe"\s+\/IM\s+"sn_telemetry\.exe"\s+\/F/i.test(nsh));
});

test('updater.js stages under <userData>/updates/ and builds detached Wait-Process + Start-Process handoff without .ps1 files', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-updater-stage93-'));
  try {
    const stagingDir = updater.getUpdatesStagingDir(tmpRoot);
    assert.equal(stagingDir, path.join(path.resolve(tmpRoot), 'updates'));
    assert.ok(fs.existsSync(stagingDir));

    const installerPath = path.join(stagingDir, 'SkullNeels-PC-Suite-Setup-1.3.1-x64.exe');
    const payload = Buffer.from('MZ-dummy-verified-setup-binary');
    fs.writeFileSync(installerPath, payload);
    const sha256 = crypto.createHash('sha256').update(payload).digest('hex');

    const cmd = updater.buildDecoupledLaunchCommand(installerPath, 42424);
    assert.equal(cmd.spawnOptions.detached, true);
    assert.equal(cmd.spawnOptions.stdio, 'ignore');
    assert.equal(cmd.spawnOptions.windowsHide, true);
    assert.ok(cmd.args.includes('-EncodedCommand'));
    const encodedIdx = cmd.args.indexOf('-EncodedCommand');
    const decodedScript = Buffer.from(cmd.args[encodedIdx + 1], 'base64').toString('utf16le');
    assert.match(decodedScript, /Wait-Process -Id 42424 -Timeout 12/i);
    assert.match(decodedScript, /Start-Sleep -Milliseconds 600/i);
    assert.match(decodedScript, /Start-Process -FilePath/i);
    assert.equal(/\.ps1/i.test(decodedScript), false, 'Must not write or invoke any .ps1 file on disk');

    let spawnCalled = null;
    let unrefCalled = false;
    const fakeSpawn = (exe, args, opts) => {
      spawnCalled = { exe, args, opts };
      const child = new EventEmitter();
      child.pid = 98765;
      child.unref = () => { unrefCalled = true; };
      return child;
    };

    const res = await updater.launchVerifiedInstaller(installerPath, {
      expectedPath: installerPath,
      expectedSha256: sha256,
      pid: 42424,
      spawnFn: fakeSpawn
    });

    assert.equal(res.success, true);
    assert.equal(res.launching, true);
    assert.equal(res.pid, 98765);
    assert.ok(spawnCalled);
    assert.equal(spawnCalled.opts.detached, true);
    assert.equal(spawnCalled.opts.stdio, 'ignore');
    assert.equal(spawnCalled.opts.windowsHide, true);
    assert.equal(unrefCalled, true);

    // Cleanup only runs after version increases
    const noClean = updater.cleanupStaleUpdateInstallers({
      userDataPath: tmpRoot,
      currentVersion: '1.3.0',
      lastSeenAppVersion: '1.3.0'
    });
    assert.equal(noClean.cleaned, false);
    assert.ok(fs.existsSync(installerPath));

    const didClean = updater.cleanupStaleUpdateInstallers({
      userDataPath: tmpRoot,
      currentVersion: '1.3.1',
      lastSeenAppVersion: '1.3.0'
    });
    assert.equal(didClean.cleaned, true);
    assert.equal(fs.existsSync(installerPath), false);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('updater.js refuses missing/unverified paths and returns { success: false } without deleting file if spawn fails', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-updater-fail-'));
  try {
    const stagingDir = updater.getUpdatesStagingDir(tmpRoot);
    const installerPath = path.join(stagingDir, 'SkullNeels-PC-Suite-Setup-1.3.1-x64.exe');
    const payload = Buffer.from('MZ-verified-installer');
    fs.writeFileSync(installerPath, payload);
    const sha256 = crypto.createHash('sha256').update(payload).digest('hex');

    // 1. Missing file
    const missingRes = await updater.launchVerifiedInstaller(
      path.join(stagingDir, 'SkullNeels-PC-Suite-Setup-9.9.9-x64.exe'),
      {
        expectedPath: path.join(stagingDir, 'SkullNeels-PC-Suite-Setup-9.9.9-x64.exe'),
        expectedSha256: sha256
      }
    );
    assert.equal(missingRes.success, false);
    assert.match(missingRes.error, /does not exist/i);

    // 2. Unverified / mismatched session path
    const mismatchRes = await updater.launchVerifiedInstaller(installerPath, {
      expectedPath: path.join(stagingDir, 'Other-Setup-1.0.0-x64.exe'),
      expectedSha256: sha256
    });
    assert.equal(mismatchRes.success, false);
    assert.match(mismatchRes.error, /does not match/i);

    // 3. Spawn failure keeps verified file intact for Explorer reveal fallback
    const failingSpawn = () => {
      const child = new EventEmitter();
      child.pid = 55555;
      child.unref = () => {};
      setImmediate(() => child.emit('error', new Error('ENOENT powershell.exe')));
      return child;
    };
    const spawnFailRes = await updater.launchVerifiedInstaller(installerPath, {
      expectedPath: installerPath,
      expectedSha256: sha256,
      spawnFn: failingSpawn
    });
    assert.equal(spawnFailRes.success, false);
    assert.match(spawnFailRes.error, /ENOENT/i);
    assert.ok(fs.existsSync(installerPath), 'Verified installer should remain on disk for Explorer fallback');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('sync-version.mjs & release.mjs --dry-run auto-correct stale package.json from higher Git tag', async () => {
  const { syncVersion } = await import(pathToFileURL(path.join(REPO_ROOT, 'scripts', 'sync-version.mjs')).href);
  const { runRelease } = await import(pathToFileURL(path.join(REPO_ROOT, 'scripts', 'release.mjs')).href);

  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-sync-ver-'));
  try {
    fs.mkdirSync(path.join(tmpRepo, 'electron', 'engines'), { recursive: true });
    fs.writeFileSync(path.join(tmpRepo, 'package.json'), JSON.stringify({ name: 'test-app', version: '1.2.0' }, null, 2));
    fs.writeFileSync(path.join(tmpRepo, 'package-lock.json'), JSON.stringify({
      name: 'test-app',
      version: '1.2.0',
      packages: { '': { version: '1.2.0' } }
    }, null, 2));
    fs.writeFileSync(
      path.join(tmpRepo, 'electron', 'engines', 'telemetry_native.cs'),
      '[assembly: AssemblyVersion("1.2.0.0")]\n[assembly: AssemblyFileVersion("1.2.0.0")]\n'
    );
    fs.writeFileSync(path.join(tmpRepo, 'CHANGELOG.json'), JSON.stringify({
      schemaVersion: 1,
      releases: [{ version: '1.2.0', date: '2026-12-01', title: 'v1.2.0', changes: ['Initial'], fixes: [] }]
    }, null, 2));

    const fakeGit = (_root, args) => {
      if (args[0] === 'tag' && args[1] === '--list') {
        return { status: 0, stdout: 'v1.2.0\nv1.3.0\n', stderr: '' };
      }
      if (args[0] === 'tag' && args[1] === '-l') {
        return { status: 0, stdout: '', stderr: '' };
      }
      if (args[0] === 'log') {
        return { status: 0, stdout: 'fix(updater): decouple NSIS handoff\nfeat(ci): auto-sync version\n', stderr: '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    };

    const noopLogger = { log: () => {}, error: () => {} };

    // 1. release.mjs --dry-run auto-corrects stale 1.2.0 -> base 1.3.0
    const patchDry = runRelease({
      rootDir: tmpRepo,
      bumpType: 'patch',
      dryRun: true,
      runGitFn: fakeGit,
      runGhReleasesFn: () => [],
      logger: noopLogger
    });
    assert.equal(patchDry.stalePackageCorrected, true);
    assert.equal(patchDry.baseVersion, '1.3.0');
    assert.equal(patchDry.nextVersion, '1.3.1');

    const minorDry = runRelease({
      rootDir: tmpRepo,
      bumpType: 'minor',
      dryRun: true,
      runGitFn: fakeGit,
      runGhReleasesFn: () => [],
      logger: noopLogger
    });
    assert.equal(minorDry.nextVersion, '1.4.0');

    // Ensure --dry-run did NOT mutate package.json
    assert.equal(JSON.parse(fs.readFileSync(path.join(tmpRepo, 'package.json'), 'utf8')).version, '1.2.0');

    // 2. syncVersion --auto updates all manifests + telemetry_native.cs + CHANGELOG.json
    let nativeBuilt = false;
    const syncRes = syncVersion({
      rootDir: tmpRepo,
      auto: true,
      ci: true,
      runGitFn: fakeGit,
      runNativeBuildFn: () => { nativeBuilt = true; return 0; },
      logger: noopLogger
    });
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.target, '1.3.0');
    assert.equal(nativeBuilt, true);

    const checkRes = syncVersion({
      rootDir: tmpRepo,
      check: true,
      runGitFn: fakeGit,
      logger: noopLogger
    });
    assert.equal(checkRes.ok, true);
    assert.equal(checkRes.inSync, true);
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test('scripts/sync-version.mjs --check passes on current repository state', async () => {
  const { syncVersion } = await import(pathToFileURL(path.join(REPO_ROOT, 'scripts', 'sync-version.mjs')).href);
  const res = syncVersion({
    rootDir: REPO_ROOT,
    check: true,
    logger: { log: () => {}, error: () => {} }
  });
  assert.equal(res.ok, true);
  assert.equal(res.inSync, true, `Out of sync: ${res.violations.join('; ')}`);
});

test('launchVerifiedInstaller keeps event loop refd until settleTimer resolves in isolated Node process', () => {
  const { execFileSync } = require('node:child_process');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-updater-ref-'));
  try {
    const stagingDir = updater.getUpdatesStagingDir(tmpRoot);
    const installerPath = path.join(stagingDir, 'SkullNeels-PC-Suite-Setup-1.3.1-x64.exe');
    const payload = Buffer.from('MZ-ref-test');
    fs.writeFileSync(installerPath, payload);
    const sha256 = crypto.createHash('sha256').update(payload).digest('hex');

    const script = `
      const { EventEmitter } = require('node:events');
      const updater = require(${JSON.stringify(path.join(REPO_ROOT, 'electron', 'engines', 'updater.js'))});
      updater.launchVerifiedInstaller(${JSON.stringify(installerPath)}, {
        expectedPath: ${JSON.stringify(installerPath)},
        expectedSha256: ${JSON.stringify(sha256)},
        pid: 42424,
        spawnFn: () => {
          const child = new EventEmitter();
          child.pid = 77777;
          child.unref = () => {};
          return child;
        }
      }).then((res) => {
        process.stdout.write('RESOLVED:' + res.success + ':' + res.pid);
      });
    `;

    const stdout = execFileSync(process.execPath, ['-e', script], { encoding: 'utf8', timeout: 5000 });
    assert.equal(stdout.trim(), 'RESOLVED:true:77777');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
