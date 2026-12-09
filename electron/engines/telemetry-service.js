// @ts-nocheck
const { spawn, execFile } = require('child_process');
const { EventEmitter } = require('events');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runPowerShell, checkIsAdmin } = require('./system-info');
const appPaths = require('./app-paths');

const CS_SOURCE_PATH = path.join(__dirname, 'telemetry_native.cs');
const PKG_JSON_PATH = path.join(__dirname, '..', '..', 'package.json');
const APP_ICON_PATH = unpackAsarPath(path.join(__dirname, '..', '..', 'public', 'favicon.ico'));
const WIN_DIR = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
const CSC_CANDIDATES = [
  path.join(WIN_DIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(WIN_DIR, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
];
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

function formatAssemblyVersion(version) {
  const match = String(version || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return `${match[1]}.${match[2]}.${match[3]}.0`;
}

function readPackageVersion(pkgPath = PKG_JSON_PATH) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (pkg && typeof pkg.version === 'string' && pkg.version.trim()) {
      return pkg.version.trim();
    }
  } catch {}
  return '';
}

function injectAssemblyVersion(csSource, version) {
  const ver4 = formatAssemblyVersion(version);
  if (!ver4 || typeof csSource !== 'string') return csSource;
  return csSource
    .replace(/\[assembly:\s*AssemblyVersion\(\s*"[^"]*"\s*\)\]/g, `[assembly: AssemblyVersion("${ver4}")]`)
    .replace(/\[assembly:\s*AssemblyFileVersion\(\s*"[^"]*"\s*\)\]/g, `[assembly: AssemblyFileVersion("${ver4}")]`);
}

function resolveAppIconPath() {
  try {
    if (APP_ICON_PATH && fs.existsSync(APP_ICON_PATH)) {
      return path.resolve(APP_ICON_PATH);
    }
  } catch {}
  return '';
}

function buildCscArgs(outExePath, csSourcePath) {
  const platformFlag = process.arch === 'x64' ? '/platform:x64' : '/platform:anycpu';
  const args = [
    '/nologo',
    '/optimize+',
    '/target:exe',
    platformFlag,
    `/out:${outExePath}`,
    '/r:System.Management.dll'
  ];
  const iconPath = resolveAppIconPath();
  if (iconPath) {
    args.push(`/win32icon:${iconPath}`);
  }
  args.push(csSourcePath);
  return args;
}

function unpackAsarPath(targetPath) {
  return targetPath ? targetPath.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1') : targetPath;
}

function normalizePath(p) {
  return path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
}

function isInLocalAppData(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') return false;
  if (/%(?:localappdata)%/i.test(targetPath)) return true;
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  if (!localAppData) return false;
  const resolvedTarget = normalizePath(targetPath);
  const resolvedLocal = normalizePath(localAppData);
  return resolvedTarget === resolvedLocal || resolvedTarget.startsWith(resolvedLocal + path.sep);
}

function readStampFile(stampPath) {
  try {
    if (!stampPath || !fs.existsSync(stampPath)) return '';
    return fs.readFileSync(stampPath, 'utf8').replace(/^\uFEFF/, '').trim();
  } catch {
    return '';
  }
}

function normalizeLineEndings(text) {
  return typeof text === 'string' ? text.replace(/\r\n/g, '\n') : '';
}

function computeFileSha256(filePath) {
  const buf = fs.readFileSync(path.resolve(filePath));
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Computes the canonical SHA-256 digest of the C# telemetry source + app icon,
 * normalizing CRLF to LF so git checkout line-ending conversions stay invariant.
 */
function computeSourceSha256(csSource, iconPath, arch = process.arch) {
  const normalizedSrc = normalizeLineEndings(csSource);
  let iconDigest = 'no-icon';
  try {
    if (iconPath && fs.existsSync(iconPath)) {
      iconDigest = computeFileSha256(iconPath);
    }
  } catch {}
  return crypto
    .createHash('sha256')
    .update(`${normalizedSrc}|driverfree|${arch}|icon:${iconDigest}`)
    .digest('hex');
}

/**
 * Verifies a binary file against an expected 64-character lowercase hex SHA-256 digest
 * using constant-time comparison (`crypto.timingSafeEqual`).
 */
function verifyBinaryIntegrity(exePath, expectedSha256) {
  try {
    if (!exePath || typeof exePath !== 'string') return false;
    const expectedHex = typeof expectedSha256 === 'string' ? expectedSha256.trim() : '';
    if (!SHA256_HEX_RE.test(expectedHex)) return false;

    const resolved = path.resolve(exePath);
    if (!fs.existsSync(resolved)) return false;
    const stat = fs.lstatSync(resolved);
    if (stat.isSymbolicLink() || !stat.isFile()) return false;

    const actualBuf = crypto.createHash('sha256').update(fs.readFileSync(resolved)).digest();
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

class NativeTelemetryService extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.buffer = '';
    this.wantHw = false;
    this.wantBw = false;
    this.wantFps = false;
    this.wantAppBw = false;
    this.intervalMs = 1000;
    this.isStopping = false;
    this.compilingPromise = null;
    this.cachedExePath = null;
    this.cachedExeSha256 = null;
    this.restartTimer = null;
    this.watchTimer = null;
    this.procStartedAt = 0;
    this.lastOutputAt = 0;
    this.prereqPromise = null;
    this.hudHwnds = new Map();
  }

  resolvePrebuiltBinary() {
    return unpackAsarPath(path.join(__dirname, '..', 'native', 'sn_telemetry.exe'));
  }

  resolvePrebuiltStamp() {
    return unpackAsarPath(path.join(__dirname, '..', 'native', 'sn_telemetry.sha256'));
  }

  resolvePrebuiltSourceStamp() {
    return unpackAsarPath(path.join(__dirname, '..', 'native', 'sn_telemetry.src.sha256'));
  }

  async getExecutionContext(options = {}) {
    let isPackaged = false;
    if (typeof options.isPackaged === 'boolean') {
      isPackaged = options.isPackaged;
    } else {
      try {
        const electronMod = require('electron');
        if (electronMod && typeof electronMod === 'object' && electronMod.app) {
          isPackaged = Boolean(electronMod.app.isPackaged);
        }
      } catch {}
      if (!isPackaged && /app\.asar/i.test(__dirname)) {
        isPackaged = true;
      }
    }

    let isElevated = false;
    if (typeof options.isElevated === 'boolean') {
      isElevated = options.isElevated;
    } else {
      isElevated = process.argv.includes('--as-admin');
      if (!isElevated) {
        try {
          isElevated = Boolean(await checkIsAdmin());
        } catch {}
      }
    }

    return {
      isPackaged,
      isElevated,
      restricted: isPackaged || isElevated
    };
  }

  verifyPrebuiltBinary() {
    const prebuiltExe = this.resolvePrebuiltBinary();
    const prebuiltStamp = this.resolvePrebuiltStamp();
    if (isInLocalAppData(prebuiltExe)) {
      return { valid: false, exePath: null, sha256: '' };
    }
    const expectedSha = readStampFile(prebuiltStamp);
    if (!verifyBinaryIntegrity(prebuiltExe, expectedSha)) {
      return { valid: false, exePath: null, sha256: '' };
    }
    return { valid: true, exePath: path.resolve(prebuiltExe), sha256: expectedSha };
  }

  resolveBinDir() {
    return appPaths.getTelemetryBinDir();
  }

  /**
   * When running with Administrator rights, configures Windows' built-in "Performance Log Users"
   * group silently once for driverless native ETW FPS tracing (100% user-mode, anti-cheat safe).
   */
  async ensureStandalonePrerequisites(options = {}) {
    const useCustomPs = typeof options.runPowerShellFn === 'function';
    if (!useCustomPs && this.prereqPromise) return await this.prereqPromise;
    const runPs = useCustomPs ? options.runPowerShellFn : runPowerShell;

    const task = (async () => {
      try {
        // Add current user SID cleanly to localized "Performance Log Users" (SID S-1-5-32-559)
        // Works on Microsoft Accounts, local accounts, and all Windows OS languages with zero drivers.
        const script = `
          $ErrorActionPreference = 'Stop'
          try {
            $id = [System.Security.Principal.WindowsIdentity]::GetCurrent()
            $sid = $id.User.Value
            $grpSid = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-32-559')
            $inToken = [bool]($id.Groups -contains $grpSid)
            $alreadyMember = $false
            try {
              $members = Get-LocalGroupMember -SID 'S-1-5-32-559' -ErrorAction Stop
              if ($members | Where-Object { $_.SID -and $_.SID.Value -eq $sid }) {
                $alreadyMember = $true
              }
            } catch {}
            $added = $false
            if (-not $alreadyMember) {
              Add-LocalGroupMember -SID 'S-1-5-32-559' -Member $sid -ErrorAction Stop
              $added = $true
            }
            [PSCustomObject]@{
              Added = $added
              AlreadyMember = $alreadyMember
              InToken = $inToken
              RequiresRelogon = [bool](($added -or $alreadyMember) -and (-not $inToken))
              Error = $null
            } | ConvertTo-Json -Compress
          } catch {
            [PSCustomObject]@{
              Added = $false
              AlreadyMember = $false
              InToken = $false
              RequiresRelogon = $false
              Error = $_.Exception.Message
            } | ConvertTo-Json -Compress
          }
        `;
        const res = await runPs(script, { timeoutMs: 8000 });
        if (res && res.stdout) {
          const match = String(res.stdout).match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]);
            const addedToPerfLogUsers = Boolean(parsed.Added);
            const inToken = typeof parsed.InToken === 'boolean' ? parsed.InToken : !addedToPerfLogUsers;
            const requiresRelogon = typeof parsed.RequiresRelogon === 'boolean'
              ? parsed.RequiresRelogon
              : Boolean(addedToPerfLogUsers && !inToken);
            return {
              driverFree: true,
              addedToPerfLogUsers,
              requiresRelogon,
              ...(parsed.Error ? { error: String(parsed.Error) } : {})
            };
          }
        }
        return {
          driverFree: true,
          addedToPerfLogUsers: false,
          requiresRelogon: false,
          ...(res && res.stderr ? { error: String(res.stderr).trim() } : {})
        };
      } catch (err) {
        return {
          driverFree: true,
          addedToPerfLogUsers: false,
          requiresRelogon: false,
          error: err?.message || 'Failed to configure Performance Log Users group.'
        };
      } finally {
        if (!useCustomPs) this.prereqPromise = null;
        this.sendReinit();
      }
    })();

    if (!useCustomPs) {
      this.prereqPromise = task;
    }
    return await task;
  }

  sendReinit() {
    if (this.isStopping || !this.proc || !this.proc.stdin || this.proc.stdin.destroyed || this.proc.stdin.writableEnded || !this.proc.stdin.writable) return;
    try {
      this.proc.stdin.write('REINIT\n');
    } catch {}
  }

  async ensureCompiledBinary(options = {}) {
    const { writePrebuilt = false } = options;

    if (!writePrebuilt) {
      const ctx = await this.getExecutionContext(options);
      if (ctx.restricted) {
        // Packaged or elevated: strictly allow ONLY app.asar.unpacked\electron\native\sn_telemetry.exe
        // after runtime 64-char SHA-256 verification. Never compile or spawn from %LOCALAPPDATA%.
        const prebuilt = this.verifyPrebuiltBinary();
        if (!prebuilt.valid) {
          this.cachedExePath = null;
          this.cachedExeSha256 = null;
          return null;
        }
        this.cachedExePath = prebuilt.exePath;
        this.cachedExeSha256 = prebuilt.sha256;
        return prebuilt.exePath;
      }

      if (
        this.cachedExePath &&
        this.cachedExeSha256 &&
        verifyBinaryIntegrity(this.cachedExePath, this.cachedExeSha256)
      ) {
        return this.cachedExePath;
      }
      if (this.compilingPromise) return await this.compilingPromise;
    }

    const compileTask = (async () => {
      try {
        const csSourcePath = options.csSourcePath || CS_SOURCE_PATH;
        const pkgJsonPath = options.pkgJsonPath || PKG_JSON_PATH;
        const appVersion = options.appVersion || readPackageVersion(pkgJsonPath);
        const origSrc = fs.readFileSync(csSourcePath, 'utf8');
        const src = appVersion ? injectAssemblyVersion(origSrc, appVersion) : origSrc;
        if (writePrebuilt && src !== origSrc) {
          fs.writeFileSync(csSourcePath, src, 'utf8');
        }

        const iconPath = options.iconPath !== undefined ? options.iconPath : resolveAppIconPath();
        const srcHash = computeSourceSha256(src, iconPath, process.arch);
        const shortSrcHash = srcHash.slice(0, 12);

        const prebuiltExe = this.resolvePrebuiltBinary();
        const prebuiltStamp = this.resolvePrebuiltStamp();
        const prebuiltSrcStamp = this.resolvePrebuiltSourceStamp();
        const recordedExeSha = readStampFile(prebuiltStamp);
        const recordedSrcSha = readStampFile(prebuiltSrcStamp);
        const prebuiltValid = verifyBinaryIntegrity(prebuiltExe, recordedExeSha);

        if (writePrebuilt) {
          if (prebuiltValid && recordedSrcSha === srcHash) {
            return prebuiltExe;
          }
          const cscPath = CSC_CANDIDATES.find(p => fs.existsSync(p));
          if (!cscPath) return null;

          const nativeDir = path.dirname(prebuiltExe);
          if (!fs.existsSync(nativeDir)) fs.mkdirSync(nativeDir, { recursive: true });
          const args = buildCscArgs(prebuiltExe, csSourcePath);
          const compiled = await new Promise((resolve) => {
            execFile(
              cscPath,
              args,
              { windowsHide: true, timeout: 30000 },
              (err) => resolve(!err && fs.existsSync(prebuiltExe))
            );
          });
          if (!compiled) return null;

          const binarySha = computeFileSha256(prebuiltExe);
          fs.writeFileSync(prebuiltStamp, binarySha, 'utf8');
          fs.writeFileSync(prebuiltSrcStamp, srcHash, 'utf8');
          this.cachedExePath = prebuiltExe;
          this.cachedExeSha256 = binarySha;
          return prebuiltExe;
        }

        // Non-elevated, non-packaged dev mode: prefer verified prebuilt if source matches (or no src stamp mismatch)
        if (prebuiltValid && (!recordedSrcSha || recordedSrcSha === srcHash)) {
          this.cachedExePath = prebuiltExe;
          this.cachedExeSha256 = recordedExeSha;
          return prebuiltExe;
        }

        const binDir = this.resolveBinDir();
        const exePath = path.join(binDir, `sn_telemetry_${shortSrcHash}.exe`);
        if (fs.existsSync(exePath)) {
          const sha = computeFileSha256(exePath);
          this.cachedExePath = exePath;
          this.cachedExeSha256 = sha;
          return exePath;
        }

        const cscPath = CSC_CANDIDATES.find(p => fs.existsSync(p));
        if (!cscPath) {
          if (prebuiltValid) {
            this.cachedExePath = prebuiltExe;
            this.cachedExeSha256 = recordedExeSha;
            return prebuiltExe;
          }
          return null;
        }

        try {
          for (const f of fs.readdirSync(binDir)) {
            if (f.startsWith('sn_telemetry_') && f.endsWith('.exe') && f !== `sn_telemetry_${shortSrcHash}.exe`) {
              try { fs.unlinkSync(path.join(binDir, f)); } catch {}
            }
          }
        } catch {}

        const tmpCs = path.join(binDir, `sn_telemetry_${shortSrcHash}.cs`);
        fs.writeFileSync(tmpCs, src, 'utf8');

        const args = buildCscArgs(exePath, tmpCs);

        const compiled = await new Promise((resolve) => {
          execFile(
            cscPath,
            args,
            { windowsHide: true, timeout: 30000 },
            (err) => resolve(!err && fs.existsSync(exePath))
          );
        });

        try { fs.unlinkSync(tmpCs); } catch {}
        if (compiled) {
          const devSha = computeFileSha256(exePath);
          this.cachedExePath = exePath;
          this.cachedExeSha256 = devSha;
          return exePath;
        }
        if (prebuiltValid) {
          this.cachedExePath = prebuiltExe;
          this.cachedExeSha256 = recordedExeSha;
          return prebuiltExe;
        }
        return null;
      } catch {
        return null;
      } finally {
        if (!writePrebuilt) {
          this.compilingPromise = null;
        }
      }
    })();

    if (!writePrebuilt) {
      this.compilingPromise = compileTask;
    }
    return await compileTask;
  }

  sendMode() {
    if (this.isStopping || !this.proc || !this.proc.stdin || this.proc.stdin.destroyed || this.proc.stdin.writableEnded || !this.proc.stdin.writable) return;
    try {
      this.proc.stdin.write(
        `MODE ${this.wantHw ? 1 : 0} ${this.wantBw ? 1 : 0} ${this.wantFps ? 1 : 0} ${this.intervalMs} ${this.wantAppBw ? 1 : 0}\n`
      );
      this.sendHudHwnds();
    } catch {}
  }

  sendHudHwnds() {
    if (this.isStopping || !this.proc || !this.proc.stdin || this.proc.stdin.destroyed || this.proc.stdin.writableEnded || !this.proc.stdin.writable) return;
    try {
      const vals = Array.from(this.hudHwnds.values()).filter(v => v && v !== '0');
      this.proc.stdin.write(`HUD ${vals.length > 0 ? vals.join(' ') : '0'}\n`);
    } catch {}
  }

  setHudHwnd(key, hwndDecimalStr) {
    if (!key) return;
    if (hwndDecimalStr && hwndDecimalStr !== '0') {
      this.hudHwnds.set(key, String(hwndDecimalStr));
    } else {
      this.hudHwnds.delete(key);
    }
    if (!this.isStopping) {
      this.sendHudHwnds();
    }
  }

  verifyResolvedExecutable(exePath, ctx) {
    if (!exePath) return null;
    const resolvedExe = path.resolve(exePath);
    const resolvedPrebuilt = path.resolve(this.resolvePrebuiltBinary());
    if (ctx.restricted) {
      if (isInLocalAppData(resolvedExe) || resolvedExe !== resolvedPrebuilt) {
        this.cachedExePath = null;
        this.cachedExeSha256 = null;
        return null;
      }
      if (!verifyBinaryIntegrity(resolvedExe, readStampFile(this.resolvePrebuiltStamp()))) {
        this.cachedExePath = null;
        this.cachedExeSha256 = null;
        return null;
      }
      return resolvedExe;
    }
    if (resolvedExe === resolvedPrebuilt) {
      if (!verifyBinaryIntegrity(resolvedExe, readStampFile(this.resolvePrebuiltStamp()))) {
        this.cachedExePath = null;
        this.cachedExeSha256 = null;
        return null;
      }
      return resolvedExe;
    }
    if (!this.cachedExeSha256 || !verifyBinaryIntegrity(resolvedExe, this.cachedExeSha256)) {
      this.cachedExePath = null;
      this.cachedExeSha256 = null;
      return null;
    }
    return resolvedExe;
  }

  /**
   * Executes a verified one-shot helper command (e.g. `--trim-ram`, `--notify-shell-change`)
   * using the same 64-char SHA-256 integrity verification and path restrictions as the telemetry daemon.
   */
  async runOneShot(args = [], options = {}) {
    if (process.platform !== 'win32') {
      return { ok: false, code: 1, stdout: '', stderr: 'Unsupported platform' };
    }
    const timeoutMs = typeof options.timeoutMs === 'number' ? options.timeoutMs : 15000;
    const ctx = await this.getExecutionContext(options);
    const exePath = await this.ensureCompiledBinary(options);
    const verifiedExe = this.verifyResolvedExecutable(exePath, ctx);
    if (!verifiedExe) {
      return {
        ok: false,
        code: 1,
        stdout: '',
        stderr: 'Verified native telemetry helper unavailable or failed SHA-256 integrity check.'
      };
    }

    return await new Promise((resolve) => {
      execFile(
        verifiedExe,
        Array.isArray(args) ? args : [],
        { windowsHide: true, timeout: timeoutMs },
        (err, stdout, stderr) => {
          resolve({
            ok: !err,
            code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
            stdout: String(stdout || '').trim(),
            stderr: String(stderr || '').trim()
          });
        }
      );
    });
  }

  async syncProcess(options = {}) {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    const needed = !this.isStopping && (this.wantHw || this.wantBw || this.wantAppBw);
    if (!needed) {
      this.killProc();
      return;
    }

    if (this.proc) {
      this.sendMode();
      return;
    }

    const ctx = await this.getExecutionContext(options);
    const exePath = await this.ensureCompiledBinary(options);
    if (this.isStopping || (!this.wantHw && !this.wantBw && !this.wantAppBw) || this.proc) return;
    const verifiedExe = this.verifyResolvedExecutable(exePath, ctx);
    if (!verifiedExe) return;

    try {
      this.buffer = '';
      const child = spawn(verifiedExe, [], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore']
      });
      this.proc = child;
      child.on('error', () => {});
      if (child.stdin) child.stdin.on('error', () => {});
      if (child.stdout) child.stdout.on('error', () => {});

      this.procStartedAt = Date.now();
      this.lastOutputAt = 0;
      this.sendMode();
      this.startWatchdog();

      child.stdout.on('data', (chunk) => {
        if (this.isStopping || this.proc !== child) return;
        this.lastOutputAt = Date.now();
        this.buffer += chunk.toString('utf8');
        const lines = this.buffer.split(/\r?\n/);
        this.buffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          if (line.startsWith('HW|') && this.wantHw) {
            this.emit('hw', line);
          } else if (line.startsWith('BW|') && this.wantBw) {
            this.emit('bw', line);
          } else if (line.startsWith('APPBW|') && this.wantAppBw) {
            this.emit('appbw', line);
          }
        }
      });

      child.on('exit', () => {
        if (this.proc !== child) return;
        this.proc = null;
        this.buffer = '';
        if (!this.isStopping && (this.wantHw || this.wantBw || this.wantAppBw)) {
          this.restartTimer = setTimeout(() => this.syncProcess(), 2500);
        }
      });
    } catch {
      this.proc = null;
    }
  }

  setHwDemand(active) {
    this.isStopping = false;
    const next = Boolean(active);
    if (this.wantHw === next && (!next || this.proc)) return;
    this.wantHw = next;
    this.syncProcess();
  }

  setBwDemand(active) {
    this.isStopping = false;
    const next = Boolean(active);
    if (this.wantBw === next && (!next || this.proc)) return;
    this.wantBw = next;
    this.syncProcess();
  }

  setFpsDemand(active) {
    this.isStopping = false;
    const next = Boolean(active);
    if (this.wantFps === next && (!next || this.proc)) return;
    this.wantFps = next;
    this.syncProcess();
  }

  setAppBwDemand(active) {
    this.isStopping = false;
    const next = Boolean(active);
    if (this.wantAppBw === next && (!next || this.proc)) return;
    this.wantAppBw = next;
    this.syncProcess();
  }

  setIntervalMs(ms) {
    const nextMs = Math.min(5000, Math.max(500, Math.round(Number(ms) || 1000)));
    if (this.intervalMs === nextMs) return;
    this.intervalMs = nextMs;
    if (!this.isStopping && this.proc && (this.wantHw || this.wantBw || this.wantAppBw)) {
      this.sendMode();
    }
  }

  startWatchdog() {
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = setInterval(() => {
      if (this.isStopping || !this.proc || (!this.wantHw && !this.wantBw && !this.wantAppBw)) return;
      const now = Date.now();
      const refTs = this.lastOutputAt || this.procStartedAt;
      const stallMs = this.lastOutputAt ? 6500 : 12000;
      if (refTs && (now - refTs) > stallMs) {
        this.killProc(true);
        this.syncProcess();
      }
    }, 2500);
    if (typeof this.watchTimer.unref === 'function') this.watchTimer.unref();
  }

  killProc(immediate = false) {
    if (this.watchTimer) {
      clearInterval(this.watchTimer);
      this.watchTimer = null;
    }
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    const p = this.proc;
    this.proc = null;
    this.buffer = '';
    if (p) {
      try { p.stdin?.on?.('error', () => {}); } catch {}
      if (immediate) {
        try { if (p.stdin && !p.stdin.destroyed) p.stdin.destroy(); } catch {}
        try { p.kill(); } catch {}
      } else {
        try {
          if (p.stdin && !p.stdin.destroyed && !p.stdin.writableEnded && p.stdin.writable) {
            p.stdin.end('QUIT\n');
          }
        } catch {}
        const forceTimer = setTimeout(() => {
          try { if (p.stdin && !p.stdin.destroyed) p.stdin.destroy(); } catch {}
          try { if (!p.killed) p.kill(); } catch {}
        }, 180);
        if (typeof forceTimer.unref === 'function') forceTimer.unref();
      }
    }
  }

  stop() {
    this.isStopping = true;
    this.wantHw = false;
    this.wantBw = false;
    this.wantFps = false;
    this.wantAppBw = false;
    this.killProc(true);
  }
}

const serviceInstance = new NativeTelemetryService();
if (require.main === module && process.argv.includes('--precompile')) {
  if (process.platform !== 'win32') {
    console.log('PREBUILT_TELEMETRY_EXE: SKIPPED (non-Windows host — run npm run build:native on Windows x64 to recompile sn_telemetry.exe)');
    process.exit(0);
  }
  serviceInstance.ensureCompiledBinary({ writePrebuilt: true }).then((exe) => {
    console.log('PREBUILT_TELEMETRY_EXE:', exe || 'FAILED');
    process.exit(exe ? 0 : 1);
  });
}
serviceInstance.verifyBinaryIntegrity = verifyBinaryIntegrity;
serviceInstance.computeFileSha256 = computeFileSha256;
serviceInstance.computeSourceSha256 = computeSourceSha256;
serviceInstance.isInLocalAppData = isInLocalAppData;
serviceInstance.formatAssemblyVersion = formatAssemblyVersion;
serviceInstance.readPackageVersion = readPackageVersion;
serviceInstance.injectAssemblyVersion = injectAssemblyVersion;
serviceInstance.NativeTelemetryService = NativeTelemetryService;
module.exports = serviceInstance;
