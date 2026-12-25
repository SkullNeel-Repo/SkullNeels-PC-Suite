const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');

const updater = require('../electron/engines/updater');

test('Stage 9.8: buildDecoupledLaunchCommand uses cmd.exe /d /s /c powershell.exe with detached:true + windowsHide:true and includes skullneels-pc-suite ProgramFiles candidate', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage98-cmd-'));
  try {
    const installerPath = path.join(tmpRoot, 'SkullNeels-PC-Suite-Setup-1.4.2-x64.exe');
    const cmd = updater.buildDecoupledLaunchCommand(installerPath, 12345);

    assert.match(path.basename(cmd.executable), /^cmd\.exe$/i);
    assert.equal(cmd.args[0], '/d');
    assert.equal(cmd.args[1], '/s');
    assert.equal(cmd.args[2], '/c');
    assert.equal(cmd.spawnOptions.detached, true);
    assert.equal(cmd.spawnOptions.stdio, 'ignore');
    assert.equal(cmd.spawnOptions.windowsHide, true);

    const encMatch = /-EncodedCommand\s+([A-Za-z0-9+/=]+)/.exec(cmd.args[3] || '');
    assert.ok(encMatch, 'cmdLine must invoke powershell.exe with -EncodedCommand');
    const decoded = Buffer.from(encMatch[1], 'base64').toString('utf16le');
    assert.match(decoded, /\$env:ProgramFiles\s+"skullneels-pc-suite\\SkullNeel's PC Suite\.exe"/i);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Stage 9.8: buildDecoupledLaunchCommand stays safely under Windows cmd.exe 8191-char limit', () => {
  const cmd = updater.buildDecoupledLaunchCommand(
    'C:\\Users\\ExampleUser\\AppData\\Roaming\\SkullNeelsPCSuite\\updates\\SkullNeels-PC-Suite-Setup-2.5.0-x64.exe',
    42424,
    {
      expectedSha256: '3b43630c50a5c507939b313a0d9d6164716dac565f96a047438f37cd8aeeff87',
      relaunchExePath: "C:\\Program Files\\SkullNeel's PC Suite\\SkullNeel's PC Suite.exe"
    }
  );
  const fullArgsLen = cmd.args.join(' ').length;
  assert.ok(fullArgsLen < 7500, `cmd.exe args length (${fullArgsLen}) too close to 8191-char limit`);
});

test('Stage 9.8: launchVerifiedInstaller fails fast when child exits prematurely with code 0 before settle window', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage98-early-exit-'));
  try {
    const stagingDir = updater.getUpdatesStagingDir(tmpRoot);
    const installerPath = path.join(stagingDir, 'SkullNeels-PC-Suite-Setup-1.4.2-x64.exe');
    const payload = Buffer.from('MZ-verified-setup-1.4.2');
    fs.writeFileSync(installerPath, payload);
    const sha256 = crypto.createHash('sha256').update(payload).digest('hex');

    const fakeSpawn = () => {
      const child = new EventEmitter();
      child.pid = 54321;
      child.unref = () => {};
      setTimeout(() => {
        child.emit('exit', 0, null);
      }, 150);
      return child;
    };

    const res = await updater.launchVerifiedInstaller(installerPath, {
      expectedPath: installerPath,
      expectedSha256: sha256,
      pid: 12345,
      spawnFn: fakeSpawn
    });

    assert.equal(res.success, false);
    assert.notEqual(res.launching, true);
    assert.match(String(res.error || ''), /exited prematurely/i);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Stage 9.8: Windows cmd.exe -> powershell.exe handoff with detached:true + windowsHide:true survives parent Node process.exit(0)', {
  skip: process.platform !== 'win32' ? 'Windows-only survival test' : false
}, async () => {
  const markerPath = path.join(
    os.tmpdir(),
    `sn-stage98-survival-${process.pid}-${Date.now()}.txt`
  );
  const cmd = updater.buildDecoupledLaunchCommand('C:\\nonexistent.exe', process.pid);

  const parentScript = `
    const { spawn } = require('node:child_process');
    const markerPath = ${JSON.stringify(markerPath)};
    const psScript = [
      "$ErrorActionPreference = 'SilentlyContinue'",
      "Wait-Process -Id " + process.pid + " -Timeout 10 -ErrorAction SilentlyContinue",
      "Start-Sleep -Milliseconds 150",
      "[System.IO.File]::WriteAllText('" + markerPath.replace(/'/g, "''") + "', 'SURVIVED:' + $PID)"
    ].join('; ');
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    const child = spawn(${JSON.stringify(cmd.executable)}, [
      '/d', '/s', '/c',
      'powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ' + encoded
    ], ${JSON.stringify(cmd.spawnOptions)});
    child.unref();
    setTimeout(() => process.exit(0), 650);
  `;

  try {
    const parentExitCode = await new Promise((resolve, reject) => {
      const p = spawn(process.execPath, ['-e', parentScript], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      let stderr = '';
      p.stderr.on('data', (d) => { stderr += d.toString(); });
      p.on('error', reject);
      p.on('exit', (code) => {
        if (code !== 0) reject(new Error(`Parent Node process failed (${code}): ${stderr}`));
        else resolve(code);
      });
    });
    assert.equal(parentExitCode, 0);

    const deadline = Date.now() + 6000;
    while (!fs.existsSync(markerPath) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(fs.existsSync(markerPath), true, 'PowerShell handoff must survive parent process.exit(0) and write marker file');
    const content = fs.readFileSync(markerPath, 'utf8');
    assert.match(content, /^SURVIVED:\d+$/);
  } finally {
    try { fs.unlinkSync(markerPath); } catch {}
  }
});
