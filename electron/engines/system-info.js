const { execFile, spawn } = require('child_process');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const fs = require('fs');
const net = require('net');

let cachedIsAdmin = null;
let cachedUserSid = null;
let privatePsTempDir = null;
let privatePsTempDirPromise = null;
const PS_ENCODED_COMMAND_MAX_CHARS = 6000;

/**
 * Safely wraps/escapes a string for inclusion inside a PowerShell single-quoted literal ('...').
 * Single-quoted strings in PowerShell never expand variables or subexpressions.
 */
function escapePsSingle(value) {
  return String(value ?? '').replace(/[\r\n\0]/g, ' ').replace(/'/g, "''");
}

function isValidHostOrIp(host) {
  const s = String(host ?? '').trim();
  if (!s || s.length > 253) return false;
  if (net.isIP(s)) return true;
  return /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(s);
}

/**
 * Lightweight short-TTL cache with in-flight deduplication and write invalidation.
 */
function createTtlCache(defaultTtlMs = 4000) {
  let cached = null;
  let expiresAt = 0;
  let inflight = null;

  return {
    async getOrLoad(loader, ttlMs = defaultTtlMs) {
      const now = Date.now();
      if (cached !== null && now < expiresAt) {
        return cached;
      }
      if (inflight) return await inflight;
      inflight = (async () => {
        try {
          const val = await loader();
          cached = val;
          expiresAt = Date.now() + ttlMs;
          return val;
        } finally {
          inflight = null;
        }
      })();
      return await inflight;
    },
    invalidate() {
      cached = null;
      expiresAt = 0;
    }
  };
}

/**
 * Checks whether the current process is running with elevated Administrator privileges (cached per process lifetime).
 * Uses fast native `whoami /groups` SID check (~15-40ms vs ~200ms cold PowerShell CLR boot) with PowerShell fallback.
 */
async function checkIsAdmin() {
  if (cachedIsAdmin !== null) return cachedIsAdmin;
  try {
    const nativeRes = await new Promise((resolve) => {
      execFile('whoami.exe', ['/groups', '/fo', 'csv', '/nh'], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
        if (err || !stdout) return resolve(null);
        // Locale-independent Integrity Level SIDs: High (S-1-16-12288) or System (S-1-16-16384)
        resolve(/S-1-16-(12288|16384)/.test(stdout));
      });
    });
    if (typeof nativeRes === 'boolean') {
      cachedIsAdmin = nativeRes;
      return cachedIsAdmin;
    }
  } catch {}
  try {
    const cmd = `([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)`;
    const result = await runPowerShell(cmd, { isolated: true });
    cachedIsAdmin = result.stdout.toLowerCase().includes('true');
    return cachedIsAdmin;
  } catch {
    return false;
  }
}

/**
 * Warm persistent PowerShell host eliminating ~180-350ms CLR startup latency on repeat queries.
 * Auto-closes after idle period so background Tray RAM returns cleanly to 0 MB.
 */
class PersistentPsWorker {
  constructor() {
    this.proc = null;
    this.busy = false;
    this.queue = [];
    this.idleTimer = null;
    this.buffer = '';
    this.cmdCounter = 0;
    this.activeJob = null;
    this.disabled = false;
  }

  scheduleIdleReap() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.busy || this.queue.length > 0 || !this.proc) return;
    this.idleTimer = setTimeout(() => {
      if (!this.busy && this.queue.length === 0) {
        this.destroy();
      }
    }, 15000);
    if (typeof this.idleTimer.unref === 'function') this.idleTimer.unref();
  }

  setIdleUnref(unrefed) {
    if (!this.proc) return;
    try {
      if (unrefed) {
        if (typeof this.proc.unref === 'function') this.proc.unref();
        if (typeof this.proc.stdin?.unref === 'function') this.proc.stdin.unref();
        if (typeof this.proc.stdout?.unref === 'function') this.proc.stdout.unref();
        if (typeof this.proc.stderr?.unref === 'function') this.proc.stderr.unref();
      } else {
        if (typeof this.proc.ref === 'function') this.proc.ref();
        if (typeof this.proc.stdin?.ref === 'function') this.proc.stdin.ref();
        if (typeof this.proc.stdout?.ref === 'function') this.proc.stdout.ref();
        if (typeof this.proc.stderr?.ref === 'function') this.proc.stderr.ref();
      }
    } catch {}
  }

  spawnWorker() {
    if (this.proc) return true;
    try {
      const loopScript = [
        '$ErrorActionPreference = "Continue";',
        '$OutputEncoding = [System.Text.Encoding]::UTF8;',
        '[Console]::InputEncoding = [System.Text.Encoding]::UTF8;',
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;',
        'while ($null -ne ($__req = [Console]::In.ReadLine())) {',
        '  $__req = $__req.Trim(); if (-not $__req) { continue };',
        '  $__parts = $__req.Split("|", 3);',
        '  if ($__parts.Length -lt 3) { continue };',
        '  $__id = $__parts[0]; $__endTag = $__parts[1]; $__b64 = $__parts[2];',
        '  [Console]::Out.WriteLine("__SN_S_" + $__id + "__");',
        '  $__snCode = 0; $__snErr = "";',
        '  try {',
        '    $ErrorActionPreference = "Continue"; $LASTEXITCODE = 0;',
        '    $__code = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($__b64));',
        '    $__out = (& ([ScriptBlock]::Create($__code)) 2>&1 | ForEach-Object {',
        '      if ($_ -is [System.Management.Automation.ErrorRecord]) { $__snErr += $_.ToString() + "`n" } else { $_ }',
        '    } | Out-String -Width 4096).Trim();',
        '    if ($__out) { [Console]::Out.WriteLine($__out) };',
        '    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { $__snCode = [int]$LASTEXITCODE }',
        '  } catch {',
        '    $__snCode = 1; $__snErr = $_.Exception.Message',
        '  };',
        '  if ($__snErr) { [Console]::Out.WriteLine("__SN_PSERR__:" + $__snErr.Trim()) };',
        '  [Console]::Out.WriteLine($__endTag + ":" + $__snCode);',
        '  [Console]::Out.Flush()',
        '}'
      ].join(' ');
      const encodedBootstrap = Buffer.from(loopScript, 'utf16le').toString('base64');

      const child = spawn('powershell.exe', [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy', 'Bypass',
        '-EncodedCommand', encodedBootstrap
      ], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });
      this.proc = child;
      this.buffer = '';

      child.stdout.on('data', (chunk) => {
        if (this.proc !== child) return;
        this.buffer += chunk.toString('utf8');
        this.tryFinishActiveJob();
      });

      child.stderr.on('data', (chunk) => {
        if (this.proc !== child || !this.activeJob) return;
        this.activeJob.stderrBuf += chunk.toString('utf8');
      });

      child.on('error', () => {
        if (this.proc === child) this.handleCrash('PowerShell worker process error');
      });
      child.stdin.on('error', () => {});
      child.stdout.on('error', () => {});
      child.stderr.on('error', () => {});

      child.on('exit', () => {
        if (this.proc === child) this.handleCrash('PowerShell worker exited');
      });
      return true;
    } catch {
      this.proc = null;
      return false;
    }
  }

  handleCrash(msg) {
    this.proc = null;
    this.buffer = '';
    const job = this.activeJob;
    this.activeJob = null;
    this.busy = false;
    if (job) {
      if (job.timer) clearTimeout(job.timer);
      job.resolve(null); // Trigger clean fallback to isolated runPowerShellFile
    }
    while (this.queue.length > 0 && !this.proc) {
      const next = this.queue.shift();
      this.pump();
      if (!this.proc && next) next.resolve(null);
      break;
    }
  }

  tryFinishActiveJob() {
    const job = this.activeJob;
    if (!job) return;
    const endMarkerRe = new RegExp(`\\r?\\n?${job.endTag}:(-?\\d+)\\r?\\n?`);
    const endMatch = endMarkerRe.exec(this.buffer);
    if (!endMatch) return;

    const startIdx = this.buffer.indexOf(job.startTag);
    let body = '';
    if (startIdx >= 0) {
      body = this.buffer.slice(startIdx + job.startTag.length, endMatch.index);
    } else {
      body = this.buffer.slice(0, endMatch.index);
    }
    this.buffer = this.buffer.slice(endMatch.index + endMatch[0].length);

    if (job.timer) clearTimeout(job.timer);
    this.activeJob = null;
    this.busy = false;

    const rawOut = body.replace(/^[\r\n]+|[\r\n]+$/g, '').trim();
    const errMarker = '__SN_PSERR__:';
    let stdout = rawOut;
    let errExtra = '';
    const errPos = rawOut.lastIndexOf(errMarker);
    if (errPos >= 0) {
      stdout = rawOut.slice(0, errPos).trim();
      errExtra = rawOut.slice(errPos + errMarker.length).trim();
    }
    const stderr = [job.stderrBuf.trim(), errExtra].filter(Boolean).join('\n');
    const code = parseInt(endMatch[1], 10) || (errExtra ? 1 : 0);

    job.resolve({ stdout, stderr, code, timedOut: false, error: code !== 0 ? new Error(stderr || `Exit ${code}`) : null });
    this.pump();
  }

  run(command, timeoutMs) {
    if (this.disabled) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.queue.push({ command, timeoutMs, resolve });
      this.pump();
    });
  }

  pump() {
    if (this.busy || this.queue.length === 0) {
      if (!this.busy && this.queue.length === 0) {
        this.setIdleUnref(true);
        this.scheduleIdleReap();
      }
      return;
    }

    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (!this.spawnWorker()) {
      const job = this.queue.shift();
      job?.resolve(null);
      return;
    }

    this.setIdleUnref(false);
    const req = this.queue.shift();
    this.busy = true;
    const id = ++this.cmdCounter;
    const startTag = `__SN_S_${id}__`;
    const endTag = `__SN_E_${id}__`;
    const b64 = Buffer.from(String(req.command || ''), 'utf8').toString('base64');

    const job = {
      id,
      startTag,
      endTag,
      stderrBuf: '',
      resolve: req.resolve,
      timer: setTimeout(() => {
        if (this.activeJob === job) {
          this.activeJob = null;
          this.busy = false;
          this.destroy();
          req.resolve({
            stdout: '',
            stderr: `Timed out after ${Math.round(req.timeoutMs / 1000)}s`,
            code: 1,
            timedOut: true,
            error: new Error('Timed out')
          });
          this.pump();
        }
      }, req.timeoutMs)
    };
    this.activeJob = job;

    // Single-line request framed directly for [Console]::In.ReadLine() loop
    const wrapper = `${id}|${endTag}|${b64}\n`;

    try {
      this.proc.stdin.write(wrapper);
    } catch {
      if (job.timer) clearTimeout(job.timer);
      this.activeJob = null;
      this.busy = false;
      this.destroy();
      req.resolve(null);
      this.pump();
    }
  }

  destroy() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    const p = this.proc;
    this.proc = null;
    this.buffer = '';
    if (p) {
      try { if (p.stdin && !p.stdin.destroyed) p.stdin.end(); } catch {}
      try { p.kill(); } catch {}
    }
  }
}

const psWorker = new PersistentPsWorker();

function cleanupPrivatePsTempDir() {
  const dir = privatePsTempDir;
  privatePsTempDir = null;
  if (!dir) return;
  try {
    if (fs.existsSync(dir) && !fs.lstatSync(dir).isSymbolicLink()) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch {}
}

try {
  process.once('beforeExit', () => psWorker.destroy());
  process.once('exit', () => cleanupPrivatePsTempDir());
} catch {}

async function getCurrentUserSid() {
  if (cachedUserSid) return cachedUserSid;
  if (process.platform !== 'win32') return null;
  cachedUserSid = await new Promise((resolve) => {
    execFile('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const match = /"(S-1-[0-9-]+)"/.exec(stdout);
      resolve(match ? match[1] : null);
    });
  });
  return cachedUserSid;
}

async function ensurePrivatePsTempDir() {
  if (privatePsTempDir) {
    try {
      const st = fs.lstatSync(privatePsTempDir);
      if (st.isDirectory() && !st.isSymbolicLink()) {
        return privatePsTempDir;
      }
    } catch {}
    privatePsTempDir = null;
  }
  if (privatePsTempDirPromise) return await privatePsTempDirPromise;

  privatePsTempDirPromise = (async () => {
    try {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-ps-'));
      try { fs.chmodSync(dir, 0o700); } catch {}
      if (process.platform === 'win32') {
        const sid = await getCurrentUserSid();
        if (sid) {
          await new Promise((resolve) => {
            execFile(
              'icacls.exe',
              [dir, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`],
              { windowsHide: true, timeout: 5000 },
              () => resolve()
            );
          });
        }
      }
      const st = fs.lstatSync(dir);
      if (!st.isDirectory() || st.isSymbolicLink()) {
        throw new Error('Unsafe private PowerShell temp directory');
      }
      privatePsTempDir = dir;
      return dir;
    } finally {
      privatePsTempDirPromise = null;
    }
  })();

  return await privatePsTempDirPromise;
}

function execPsArgs(args, timeoutMs) {
  return new Promise((resolve) => {
    execFile('powershell.exe', args, {
      maxBuffer: 20 * 1024 * 1024,
      timeout: timeoutMs,
      windowsHide: true
    }, (err, stdout, stderr) => {
      const timedOut = Boolean(err && err.killed);
      const rawErr = stderr ? stderr.trim() : '';
      resolve({
        stdout: stdout ? stdout.trim() : '',
        stderr: timedOut ? (rawErr || `Timed out after ${Math.round(timeoutMs / 1000)}s`) : rawErr,
        code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
        timedOut,
        error: err || null
      });
    });
  });
}

async function runPowerShellFile(command, timeoutMs) {
  const cmdStr = String(command ?? '');
  if (!cmdStr.trim()) {
    return { stdout: '', stderr: '', code: 0, timedOut: false, error: null };
  }

  // Pass scripts <= 6000 UTF-16 chars directly in memory via -EncodedCommand (no .ps1 on disk)
  if (cmdStr.length <= PS_ENCODED_COMMAND_MAX_CHARS) {
    const encoded = Buffer.from(cmdStr, 'utf16le').toString('base64');
    return await execPsArgs([
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-EncodedCommand', encoded
    ], timeoutMs);
  }

  // Larger scripts: write exclusively to a private owner-scoped temp dir and unlink unconditionally
  let scriptPath = null;
  try {
    const tmpDir = await ensurePrivatePsTempDir();
    scriptPath = path.join(tmpDir, `ps_${process.pid}_${crypto.randomBytes(12).toString('hex')}.ps1`);
    const utf8Bom = Buffer.from([0xEF, 0xBB, 0xBF]);
    const content = Buffer.concat([utf8Bom, Buffer.from(cmdStr, 'utf8')]);
    fs.writeFileSync(scriptPath, content, { flag: 'wx', mode: 0o600 });
    return await execPsArgs([
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-File', scriptPath
    ], timeoutMs);
  } catch (writeErr) {
    return {
      stdout: '',
      stderr: writeErr ? writeErr.message : 'PowerShell execution failed',
      code: 1,
      timedOut: false,
      error: writeErr
    };
  } finally {
    if (scriptPath) {
      try { fs.unlinkSync(scriptPath); } catch {}
    }
  }
}

/**
 * Executes a PowerShell command safely via warm pooled worker (zero CLR startup delay)
 * with automatic isolated `-EncodedCommand` / private `.ps1` execution for `Add-Type` scripts or fallback cases.
 */
async function runPowerShell(command, options = {}) {
  const timeoutMs = typeof options.timeoutMs === 'number' ? options.timeoutMs : 120000;
  const cmdStr = String(command || '');
  const needsIsolation = Boolean(options.isolated) || /\bAdd-Type\b|\bStart-Process\b|\bexit\s+\d*/i.test(cmdStr);
  if (!needsIsolation) {
    const pooledRes = await psWorker.run(cmdStr, timeoutMs);
    if (pooledRes !== null) return pooledRes;
  }
  return await runPowerShellFile(cmdStr, timeoutMs);
}

function shutdownPowerShellWorker() {
  psWorker.destroy();
  cleanupPrivatePsTempDir();
}

function restartAsAdmin() {
  const { app } = require('electron');
  const isPackaged = Boolean(app && app.isPackaged);
  let targetCmd;

  if (!isPackaged) {
    const electronExe = escapePsSingle(process.execPath);
    const appDir = escapePsSingle(path.resolve(__dirname, '..', '..'));
    targetCmd = `Start-Process -FilePath '${electronExe}' -ArgumentList '. --as-admin' -WorkingDirectory '${appDir}' -Verb RunAs`;
  } else {
    const exePath = escapePsSingle(process.execPath);
    targetCmd = `Start-Process -FilePath '${exePath}' -ArgumentList '--as-admin' -Verb RunAs`;
  }

  try {
    if (typeof global.skullNeelPrepareElevation === 'function') {
      global.skullNeelPrepareElevation();
    }
  } catch {}

  runPowerShell(targetCmd, { isolated: true }).then(() => {
    setTimeout(() => {
      app.exit(0);
    }, 150);
  });
}

/**
 * Retrieves system memory, CPU, and OS info.
 */
async function getSystemStats() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memUsagePercent = Math.round((usedMem / totalMem) * 100);

  const cpus = os.cpus();
  const cpuModel = cpus.length > 0 ? cpus[0].model : 'Unknown CPU';
  const cpuCores = cpus.length;

  return {
    osRelease: os.release(),
    platform: os.platform(),
    arch: os.arch(),
    hostname: os.hostname(),
    uptimeHours: (os.uptime() / 3600).toFixed(1),
    totalMemGB: (totalMem / (1024 ** 3)).toFixed(1),
    freeMemGB: (freeMem / (1024 ** 3)).toFixed(1),
    usedMemGB: (usedMem / (1024 ** 3)).toFixed(1),
    memUsagePercent,
    cpuModel,
    cpuCores
  };
}

/**
 * Coerces PowerShell / WMI / registry values into safe primitives so empty {} objects never reach React JSX.
 */
function safeStr(val, fallback = '') {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (val instanceof Date) return val.toISOString();
  if (Array.isArray(val)) {
    const joined = val.map(v => safeStr(v, '')).filter(Boolean).join(', ');
    return joined || fallback;
  }
  if (typeof val === 'object') {
    if (typeof val.value === 'string' || typeof val.value === 'number') return String(val.value);
    if (typeof val.Value === 'string' || typeof val.Value === 'number') return String(val.Value);
    return fallback;
  }
  return String(val);
}

function safeStrArray(val) {
  if (!val) return [];
  const arr = Array.isArray(val) ? val : [val];
  return arr.map(v => safeStr(v, '')).filter(Boolean);
}

module.exports = {
  PS_ENCODED_COMMAND_MAX_CHARS,
  runPowerShell,
  runPowerShellFile,
  ensurePrivatePsTempDir,
  shutdownPowerShellWorker,
  createTtlCache,
  checkIsAdmin,
  restartAsAdmin,
  getSystemStats,
  safeStr,
  safeStrArray,
  escapePsSingle,
  isValidHostOrIp
};
