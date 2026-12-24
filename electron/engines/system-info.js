const { execFile, spawn } = require('child_process');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const fs = require('fs');
const net = require('net');
const { StringDecoder } = require('string_decoder');
const { resolveSystemBinary } = require('./engine-utils');

let cachedIsAdmin = null;
let cachedUserSid = null;
let privatePsTempDir = null;
let privatePsTempDirPromise = null;
const PS_ENCODED_COMMAND_MAX_CHARS = 6000;
const PS_WORKER_MAX_BUFFER_BYTES = 16 * 1024 * 1024;
const PS_WORKER_MAX_STDERR_BYTES = 2 * 1024 * 1024;
const PS_WORKER_CRASH_WINDOW_MS = 15000;
const PS_WORKER_MAX_CRASHES_IN_WINDOW = 4;

/**
 * Safely wraps/escapes a string for inclusion inside a PowerShell single-quoted literal ('...').
 * Single-quoted strings in PowerShell never expand variables or subexpressions.
 */
function escapePsSingle(value) {
  return String(value ?? '')
    .replace(/[\r\n\0]/g, ' ')
    .replace(/['\u2018\u2019\u201A\u201B]/g, "''");
}

function isValidHostOrIp(host) {
  const s = String(host ?? '').trim();
  if (!s || s.length > 253) return false;
  if (net.isIP(s)) return true;
  return /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(s);
}

function parseIpv4Octets(ip) {
  if (net.isIP(ip) !== 4) return null;
  const parts = ip.split('.').map(Number);
  return parts.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255) ? parts : null;
}

function parseIpv6Hextets(ip) {
  const clean = String(ip ?? '').trim().replace(/^\[|\]$/g, '');
  if (!clean || clean.includes('%') || net.isIP(clean) !== 6) return null;
  const halves = clean.split('::');
  if (halves.length > 2) return null;

  const parseSegment = (seg) => {
    if (!seg) return [];
    const tokens = seg.split(':');
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.includes('.') && i === tokens.length - 1) {
        const v4 = parseIpv4Octets(tok);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(tok)) return null;
        out.push(parseInt(tok, 16));
      }
    }
    return out;
  };

  const left = parseSegment(halves[0]);
  const right = halves.length === 2 ? parseSegment(halves[1]) : [];
  if (!left || !right) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array(missing).fill(0), ...right];
}

function classifyIpScope(ip) {
  const clean = String(ip ?? '').trim().replace(/^\[|\]$/g, '').split('%')[0];
  const ver = net.isIP(clean);
  if (ver === 4) {
    const [o1, o2] = parseIpv4Octets(clean);
    const isUnspecified = o1 === 0;
    const isLoopback = o1 === 127;
    const isLinkLocal = o1 === 169 && o2 === 254;
    const isPrivateLan = o1 === 10 || (o1 === 172 && o2 >= 16 && o2 <= 31) || (o1 === 192 && o2 === 168);
    const isCgnat = o1 === 100 && o2 >= 64 && o2 <= 127;
    const isMulticast = o1 >= 224 && o1 <= 239;
    const isReserved = o1 >= 240;
    const isPublic = !isUnspecified && !isLoopback && !isLinkLocal && !isPrivateLan && !isCgnat && !isMulticast && !isReserved;
    return { isValid: true, version: 4, isUnspecified, isLoopback, isLinkLocal, isPrivateLan, isCgnat, isMulticast, isReserved, isPublic };
  }
  if (ver === 6) {
    const h = parseIpv6Hextets(clean);
    if (!h) {
      return { isValid: false, version: 6, isUnspecified: false, isLoopback: false, isLinkLocal: false, isPrivateLan: false, isCgnat: false, isMulticast: false, isReserved: false, isPublic: false };
    }
    const isAllZero = h.every(w => w === 0);
    if (isAllZero) {
      return { isValid: true, version: 6, isUnspecified: true, isLoopback: false, isLinkLocal: false, isPrivateLan: false, isCgnat: false, isMulticast: false, isReserved: false, isPublic: false };
    }
    if (h.slice(0, 7).every(w => w === 0) && h[7] === 1) {
      return { isValid: true, version: 6, isUnspecified: false, isLoopback: true, isLinkLocal: false, isPrivateLan: false, isCgnat: false, isMulticast: false, isReserved: false, isPublic: false };
    }
    // IPv4-mapped (::ffff:a.b.c.d) or IPv4-compatible (::a.b.c.d)
    if (h.slice(0, 5).every(w => w === 0) && (h[5] === 0xffff || h[5] === 0)) {
      const v4 = `${(h[6] >> 8) & 0xff}.${h[6] & 0xff}.${(h[7] >> 8) & 0xff}.${h[7] & 0xff}`;
      return { ...classifyIpScope(v4), version: 6 };
    }
    const isLinkLocal = (h[0] & 0xffc0) === 0xfe80;
    const isPrivateLan = (h[0] & 0xfe00) === 0xfc00;
    const isMulticast = (h[0] & 0xff00) === 0xff00;
    const isPublic = !isLinkLocal && !isPrivateLan && !isMulticast;
    return { isValid: true, version: 6, isUnspecified: false, isLoopback: false, isLinkLocal, isPrivateLan, isCgnat: false, isMulticast, isReserved: false, isPublic };
  }
  return { isValid: false, version: 0, isUnspecified: false, isLoopback: false, isLinkLocal: false, isPrivateLan: false, isCgnat: false, isMulticast: false, isReserved: false, isPublic: false };
}

/**
 * Checks whether a hostname or IP belongs to localhost, loopback, link-local, RFC1918/ULA private, or reserved ranges.
 * @param {string} hostname
 * @param {{ allowLocalLan?: boolean }} [options]
 */
function isPrivateOrRestrictedHost(hostname, options = {}) {
  const { allowLocalLan = false } = options;
  let host = String(hostname ?? '').trim().replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  if (!host || /\s|%/.test(host)) return true;

  // Normalize decimal/hex/octal IPv4 forms via WHATWG URL parser
  if (!net.isIP(host)) {
    try {
      const normalized = new URL(`https://${host}`).hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
      if (normalized) host = normalized;
    } catch {
      return true;
    }
  }

  if (net.isIP(host)) {
    const scope = classifyIpScope(host);
    if (!scope.isValid || scope.isUnspecified || scope.isLinkLocal || scope.isMulticast || scope.isReserved) {
      return true;
    }
    if (allowLocalLan) {
      return !(scope.isPublic || scope.isPrivateLan || scope.isLoopback);
    }
    return !scope.isPublic;
  }

  const isLocalHost =
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === 'ip6-localhost' ||
    host === 'ip6-loopback';
  const isLanDomain =
    host.endsWith('.local') ||
    host.endsWith('.localdomain') ||
    host.endsWith('.internal') ||
    host.endsWith('.lan') ||
    host.endsWith('.home') ||
    !host.includes('.');

  if (isLocalHost || isLanDomain) {
    return !allowLocalLan;
  }
  return false;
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
      execFile(resolveSystemBinary('whoami.exe'), ['/groups', '/fo', 'csv', '/nh'], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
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
  constructor(options = {}) {
    this.proc = null;
    this.busy = false;
    this.queue = [];
    this.idleTimer = null;
    this.buffer = '';
    this.bufferBytes = 0;
    this.stdoutDecoder = new StringDecoder('utf8');
    this.cmdCounter = 0;
    this.activeJob = null;
    this.disabled = false;
    this.maxBufferBytes = typeof options.maxBufferBytes === 'number' && options.maxBufferBytes >= 1024
      ? options.maxBufferBytes
      : PS_WORKER_MAX_BUFFER_BYTES;
    this.maxStderrBytes = typeof options.maxStderrBytes === 'number' && options.maxStderrBytes >= 512
      ? options.maxStderrBytes
      : PS_WORKER_MAX_STDERR_BYTES;
    this.crashTimestamps = [];
    this.cooldownUntil = 0;
    this.spawnFn = typeof options.spawnFn === 'function' ? options.spawnFn : spawn;
    this.psExePath = typeof options.psExePath === 'string' && options.psExePath
      ? options.psExePath
      : resolveSystemBinary('powershell.exe');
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
        '  $__parts = $__req.Split("|", 4);',
        '  if ($__parts.Length -lt 4) { continue };',
        '  $__id = $__parts[0]; $__startTag = $__parts[1]; $__endTag = $__parts[2]; $__b64 = $__parts[3];',
        '  [Console]::Out.WriteLine($__startTag);',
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

      const child = this.spawnFn(this.psExePath, [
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
      this.bufferBytes = 0;
      this.stdoutDecoder = new StringDecoder('utf8');

      child.stdout.on('data', (chunk) => {
        if (this.proc !== child) return;
        const text = typeof chunk === 'string' ? chunk : this.stdoutDecoder.write(chunk);
        const chunkBytes = Buffer.byteLength(text, 'utf8');
        if (this.bufferBytes + chunkBytes > this.maxBufferBytes) {
          this.handleBufferOverflow(`PowerShell worker stdout exceeded ${this.maxBufferBytes} bytes`);
          return;
        }
        this.buffer += text;
        this.bufferBytes += chunkBytes;
        this.tryFinishActiveJob();
      });

      child.stderr.on('data', (chunk) => {
        if (this.proc !== child || !this.activeJob) return;
        const text = chunk.toString('utf8');
        if (this.activeJob.stderrBuf.length < this.maxStderrBytes) {
          this.activeJob.stderrBuf += text.slice(0, this.maxStderrBytes - this.activeJob.stderrBuf.length);
        }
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

  handleBufferOverflow(msg) {
    const job = this.activeJob;
    this.activeJob = null;
    this.busy = false;
    this.destroy();
    if (job) {
      if (job.timer) clearTimeout(job.timer);
      job.resolve({
        stdout: '',
        stderr: msg,
        code: 1,
        timedOut: false,
        overflow: true,
        error: new Error(msg)
      });
    }
    this.pump();
  }

  handleCrash(msg) {
    this.proc = null;
    this.buffer = '';
    this.bufferBytes = 0;
    this.stdoutDecoder = new StringDecoder('utf8');
    const now = Date.now();
    this.crashTimestamps = this.crashTimestamps.filter((ts) => (now - ts) <= PS_WORKER_CRASH_WINDOW_MS);
    this.crashTimestamps.push(now);
    if (this.crashTimestamps.length >= PS_WORKER_MAX_CRASHES_IN_WINDOW) {
      this.cooldownUntil = now + PS_WORKER_CRASH_WINDOW_MS;
    }
    const job = this.activeJob;
    this.activeJob = null;
    this.busy = false;
    if (job) {
      if (job.timer) clearTimeout(job.timer);
      job.resolve(null); // Trigger clean fallback to isolated runPowerShellFile
    }
    if (this.queue.length > 0 && !this.disabled) {
      this.pump();
    } else if (!this.busy && this.queue.length === 0) {
      this.scheduleIdleReap();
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
    this.bufferBytes = Buffer.byteLength(this.buffer, 'utf8');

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
    if (this.disabled || Date.now() < this.cooldownUntil) return Promise.resolve(null);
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
      while (this.queue.length > 0) {
        const job = this.queue.shift();
        job?.resolve(null);
      }
      return;
    }

    this.setIdleUnref(false);
    const req = this.queue.shift();
    this.busy = true;
    const id = ++this.cmdCounter;
    const nonce = crypto.randomBytes(8).toString('hex');
    const startTag = `__SN_S_${id}_${nonce}__`;
    const endTag = `__SN_E_${id}_${nonce}__`;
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

    // Single-line request framed with per-command random nonce for [Console]::In.ReadLine() loop
    const wrapper = `${id}|${startTag}|${endTag}|${b64}\n`;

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

  destroy(options = {}) {
    if (options && options.disable) {
      this.disabled = true;
    }
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    const p = this.proc;
    this.proc = null;
    this.buffer = '';
    this.bufferBytes = 0;
    this.stdoutDecoder = new StringDecoder('utf8');

    const pendingActive = this.activeJob;
    this.activeJob = null;
    this.busy = false;
    const pendingQueue = this.queue.splice(0, this.queue.length);

    if (p) {
      try { if (p.stdin && !p.stdin.destroyed) p.stdin.end(); } catch {}
      try { p.kill(); } catch {}
    }

    if (pendingActive) {
      if (pendingActive.timer) clearTimeout(pendingActive.timer);
      try { pendingActive.resolve(null); } catch {}
    }
    for (const qJob of pendingQueue) {
      try { qJob?.resolve?.(null); } catch {}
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
    execFile(resolveSystemBinary('whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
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
          await new Promise(/** @param {(value?: void) => void} resolve */ (resolve) => {
            execFile(
              resolveSystemBinary('icacls.exe'),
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
    execFile(resolveSystemBinary('powershell.exe'), args, {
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
  const needsIsolation = Boolean(options.isolated) ||
    /\bAdd-Type\b|\bStart-Process\b|(?:^|[;\s|&{}()])exit\b|\[Environment\]::Exit\b/i.test(cmdStr);
  if (!needsIsolation) {
    const pooledRes = await psWorker.run(cmdStr, timeoutMs);
    if (pooledRes !== null) return pooledRes;
  }
  return await runPowerShellFile(cmdStr, timeoutMs);
}

function shutdownPowerShellWorker() {
  psWorker.destroy({ disable: true });
  cleanupPrivatePsTempDir();
}

let prepareElevationHandler = null;
function setPrepareElevationHandler(fn) {
  prepareElevationHandler = typeof fn === 'function' ? fn : null;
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
    if (typeof prepareElevationHandler === 'function') {
      prepareElevationHandler();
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
  PersistentPsWorker,
  runPowerShell,
  runPowerShellFile,
  ensurePrivatePsTempDir,
  shutdownPowerShellWorker,
  createTtlCache,
  checkIsAdmin,
  setPrepareElevationHandler,
  restartAsAdmin,
  getSystemStats,
  safeStr,
  safeStrArray,
  escapePsSingle,
  isValidHostOrIp,
  classifyIpScope,
  isPrivateOrRestrictedHost
};
