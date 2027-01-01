const { spawn, execFile } = require('child_process');
const { EventEmitter } = require('events');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { StringDecoder } = require('string_decoder');
const { runPowerShell, checkIsAdmin } = require('./system-info');
const { suiteLogger } = require('./engine-utils');
const appPaths = require('./app-paths');

const RESTART_BACKOFF_MS = [2500, 5000, 15000, 30000];
const MAX_RESTART_ATTEMPTS_BEFORE_BREAK = 6;
const CIRCUIT_BREAKER_COOLDOWN_MS = 60000;
const STABLE_RUN_RESET_MS = 30000;
const MAX_STDOUT_BUFFER_BYTES = 256 * 1024;
const GRACEFUL_QUIT_WAIT_MS = 1000;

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
    this.stdoutDecoder = new StringDecoder('utf8');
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
    this.restartAttempts = 0;
    this.circuitOpenUntil = 0;
    this.watchTimer = null;
    this.procStartedAt = 0;
    this.lastOutputAt = 0;
    this.prereqPromise = null;
    this.hudHwnds = new Map();
    this.pendingKillTimers = new Set();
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

  getBinaryStatus(options = {}) {
    try {
      const csSourcePath = options.csSourcePath || CS_SOURCE_PATH;
      const pkgJsonPath = options.pkgJsonPath || PKG_JSON_PATH;
      const prebuilt = this.verifyPrebuiltBinary();
      const recordedSrcSha = readStampFile(this.resolvePrebuiltSourceStamp());
      if (!fs.existsSync(csSourcePath)) {
        return {
          valid: prebuilt.valid,
          stale: false,
          reason: prebuilt.valid ? 'ok' : 'missing_binary',
          recordedSrcSha,
          currentSrcSha: ''
        };
      }
      const appVersion = options.appVersion || readPackageVersion(pkgJsonPath);
      const origSrc = fs.readFileSync(csSourcePath, 'utf8');
      const src = appVersion ? injectAssemblyVersion(origSrc, appVersion) : origSrc;
      const iconPath = options.iconPath !== undefined ? options.iconPath : resolveAppIconPath();
      const arch = options.arch || process.arch;
      const validSrcSha = SHA256_HEX_RE.test(recordedSrcSha);
      const currentSrcSha = computeSourceSha256(src, iconPath, arch);
      const stale = Boolean(prebuilt.valid && (!validSrcSha || recordedSrcSha !== currentSrcSha));
      const reason = !prebuilt.valid
        ? 'missing_or_unverified_binary'
        : (!validSrcSha ? 'missing_source_stamp' : (stale ? 'source_hash_mismatch' : 'ok'));
      return {
        valid: prebuilt.valid,
        stale,
        reason,
        recordedSrcSha,
        currentSrcSha,
        exeSha256: prebuilt.sha256 || ''
      };
    } catch {
      return { valid: false, stale: false, reason: 'check_failed', recordedSrcSha: '', currentSrcSha: '' };
    }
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
          if (!cscPath) {
            suiteLogger.warn('telemetry-service', 'csc.exe not found; cannot compile prebuilt sn_telemetry.exe.');
            return null;
          }

          const nativeDir = path.dirname(prebuiltExe);
          if (!fs.existsSync(nativeDir)) fs.mkdirSync(nativeDir, { recursive: true });
          const tmpOutExe = path.join(nativeDir, `sn_telemetry.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp.exe`);
          const args = buildCscArgs(tmpOutExe, csSourcePath);
          const compileRes = await new Promise((resolve) => {
            execFile(
              cscPath,
              args,
              { windowsHide: true, timeout: 30000 },
              (err, stdout, stderr) => resolve({
                ok: !err && fs.existsSync(tmpOutExe),
                err,
                output: String(stderr || stdout || '').trim()
              })
            );
          });
          if (!compileRes.ok) {
            try { if (fs.existsSync(tmpOutExe)) fs.unlinkSync(tmpOutExe); } catch {}
            suiteLogger.warn('telemetry-service', `Prebuilt csc.exe compilation failed: ${compileRes.output || compileRes.err?.message || 'unknown error'}`);
            return null;
          }

          try {
            fs.renameSync(tmpOutExe, prebuiltExe);
          } catch (renameErr) {
            try { if (fs.existsSync(tmpOutExe)) fs.unlinkSync(tmpOutExe); } catch {}
            suiteLogger.warn('telemetry-service', `Atomic rename of sn_telemetry.exe failed: ${renameErr?.message || renameErr}`);
            return null;
          }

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
        const devStampPath = `${exePath}.sha256`;
        if (fs.existsSync(exePath)) {
          const expectedDevSha = readStampFile(devStampPath);
          if (verifyBinaryIntegrity(exePath, expectedDevSha)) {
            this.cachedExePath = exePath;
            this.cachedExeSha256 = expectedDevSha;
            return exePath;
          }
          // Reject untrusted, symlinked, or tampered dev-mode binary
          suiteLogger.warn('telemetry-service', `Dev-mode telemetry binary failed SHA-256 stamp verification; removing ${exePath}`);
          try { fs.unlinkSync(exePath); } catch {}
          try { if (fs.existsSync(devStampPath)) fs.unlinkSync(devStampPath); } catch {}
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
            if (
              f.startsWith('sn_telemetry_') &&
              (f.endsWith('.exe') || f.endsWith('.exe.sha256')) &&
              f !== `sn_telemetry_${shortSrcHash}.exe` &&
              f !== `sn_telemetry_${shortSrcHash}.exe.sha256`
            ) {
              try { fs.unlinkSync(path.join(binDir, f)); } catch {}
            }
          }
        } catch {}

        const tmpCs = path.join(binDir, `sn_telemetry_${shortSrcHash}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.cs`);
        const tmpOutExe = path.join(binDir, `sn_telemetry_${shortSrcHash}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp.exe`);
        fs.writeFileSync(tmpCs, src, { encoding: 'utf8', flag: 'wx', mode: 0o600 });

        const args = buildCscArgs(tmpOutExe, tmpCs);

        const compileRes = await new Promise((resolve) => {
          execFile(
            cscPath,
            args,
            { windowsHide: true, timeout: 30000 },
            (err, stdout, stderr) => resolve({
              ok: !err && fs.existsSync(tmpOutExe),
              err,
              output: String(stderr || stdout || '').trim()
            })
          );
        });

        try { fs.unlinkSync(tmpCs); } catch {}
        if (compileRes.ok) {
          try {
            fs.renameSync(tmpOutExe, exePath);
            const devSha = computeFileSha256(exePath);
            fs.writeFileSync(devStampPath, devSha, 'utf8');
            this.cachedExePath = exePath;
            this.cachedExeSha256 = devSha;
            return exePath;
          } catch (renameErr) {
            try { if (fs.existsSync(tmpOutExe)) fs.unlinkSync(tmpOutExe); } catch {}
            suiteLogger.warn('telemetry-service', `Atomic rename of dev telemetry binary failed: ${renameErr?.message || renameErr}`);
          }
        } else {
          try { if (fs.existsSync(tmpOutExe)) fs.unlinkSync(tmpOutExe); } catch {}
          suiteLogger.warn('telemetry-service', `Dev csc.exe compilation failed: ${compileRes.output || compileRes.err?.message || 'unknown error'}`);
        }
        if (prebuiltValid) {
          this.cachedExePath = prebuiltExe;
          this.cachedExeSha256 = recordedExeSha;
          return prebuiltExe;
        }
        return null;
      } catch (err) {
        suiteLogger.warn('telemetry-service', `ensureCompiledBinary error: ${err?.message || err}`);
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

  emitStatus(event) {
    try {
      this.emit('status', {
        ts: Date.now(),
        ...(event && typeof event === 'object' ? event : { state: String(event || 'unknown') })
      });
    } catch (err) {
      suiteLogger.warn('telemetry-service', `Telemetry status listener error: ${err?.message || err}`);
    }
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

    if (Date.now() < this.circuitOpenUntil) {
      this.emitStatus({ state: 'circuit_open', until: this.circuitOpenUntil });
      return;
    }

    const ctx = await this.getExecutionContext(options);
    const exePath = await this.ensureCompiledBinary(options);
    if (this.isStopping || (!this.wantHw && !this.wantBw && !this.wantAppBw) || this.proc) return;
    const verifiedExe = this.verifyResolvedExecutable(exePath, ctx);
    if (!verifiedExe) {
      this.emitStatus({ state: 'missing_or_unverified_binary', restricted: Boolean(ctx && ctx.restricted) });
      return;
    }

    try {
      this.buffer = '';
      this.stdoutDecoder = new StringDecoder('utf8');
      const child = spawn(verifiedExe, [], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore']
      });
      this.proc = child;
      child.on('error', (err) => {
        suiteLogger.warn('telemetry-service', `Telemetry helper process error: ${err?.message || err}`);
        this.emitStatus({ state: 'process_error', error: String(err?.message || err) });
      });
      if (child.stdin) child.stdin.on('error', () => {});
      if (child.stdout) child.stdout.on('error', () => {});

      this.procStartedAt = Date.now();
      this.lastOutputAt = 0;
      this.sendMode();
      this.startWatchdog();
      this.emitStatus({ state: 'started' });

      child.stdout.on('data', (chunk) => {
        if (this.isStopping || this.proc !== child) return;
        this.lastOutputAt = Date.now();
        const text = typeof chunk === 'string' ? chunk : this.stdoutDecoder.write(chunk);
        this.buffer += text;
        if (Buffer.byteLength(this.buffer, 'utf8') > MAX_STDOUT_BUFFER_BYTES) {
          suiteLogger.warn('telemetry-service', `Telemetry stdout buffer exceeded ${MAX_STDOUT_BUFFER_BYTES} bytes; dropping partial buffer.`);
          const lastNl = this.buffer.lastIndexOf('\n');
          this.buffer = lastNl >= 0 ? this.buffer.slice(lastNl + 1) : '';
          if (Buffer.byteLength(this.buffer, 'utf8') > MAX_STDOUT_BUFFER_BYTES) {
            this.buffer = '';
          }
        }
        const lines = this.buffer.split(/\r?\n/);
        this.buffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          try {
            if (line.startsWith('HW|') && this.wantHw) {
              this.emit('hw', line);
            } else if (line.startsWith('BW|') && this.wantBw) {
              this.emit('bw', line);
            } else if (line.startsWith('APPBW|') && this.wantAppBw) {
              this.emit('appbw', line);
            }
          } catch (err) {
            suiteLogger.warn('telemetry-service', `Telemetry line listener error: ${err?.message || err}`);
          }
        }
      });

      child.on('exit', () => {
        if (this.proc !== child) return;
        const ranForMs = this.procStartedAt ? (Date.now() - this.procStartedAt) : 0;
        this.proc = null;
        this.buffer = '';
        this.stdoutDecoder = new StringDecoder('utf8');
        if (!this.isStopping && (this.wantHw || this.wantBw || this.wantAppBw)) {
          if (ranForMs >= STABLE_RUN_RESET_MS) {
            this.restartAttempts = 0;
          } else {
            this.restartAttempts += 1;
          }
          if (this.restartAttempts >= MAX_RESTART_ATTEMPTS_BEFORE_BREAK) {
            this.circuitOpenUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
            this.restartAttempts = 0;
            suiteLogger.warn('telemetry-service', `Telemetry helper crashed repeatedly; pausing restarts for ${CIRCUIT_BREAKER_COOLDOWN_MS / 1000}s.`);
            this.emitStatus({ state: 'circuit_open', until: this.circuitOpenUntil, cooldownMs: CIRCUIT_BREAKER_COOLDOWN_MS });
            this.restartTimer = setTimeout(() => {
              this.circuitOpenUntil = 0;
              this.emitStatus({ state: 'circuit_closed' });
              this.syncProcess();
            }, CIRCUIT_BREAKER_COOLDOWN_MS);
            if (typeof this.restartTimer.unref === 'function') this.restartTimer.unref();
            return;
          }
          const delayIdx = Math.min(RESTART_BACKOFF_MS.length - 1, Math.max(0, this.restartAttempts - 1));
          const delayMs = RESTART_BACKOFF_MS[delayIdx];
          this.restartTimer = setTimeout(() => this.syncProcess(), delayMs);
          if (typeof this.restartTimer.unref === 'function') this.restartTimer.unref();
        }
      });
    } catch (err) {
      this.proc = null;
      this.procStartedAt = 0;
      this.lastOutputAt = 0;
      suiteLogger.warn('telemetry-service', `Telemetry helper spawn failed: ${err?.message || err}`);
      this.emitStatus({ state: 'spawn_failed', error: String(err?.message || err) });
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
        this.emitStatus({ state: 'stalled', silentMs: now - refTs });
        this.killProc(false);
        this.syncProcess();
      }
    }, 5000);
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
    this.procStartedAt = 0;
    this.lastOutputAt = 0;
    this.buffer = '';
    this.stdoutDecoder = new StringDecoder('utf8');
    if (p) {
      try { p.stdin?.on?.('error', () => {}); } catch {}
      if (immediate) {
        try { if (p.stdin && !p.stdin.destroyed) p.stdin.destroy(); } catch {}
        try { p.kill(); } catch {}
      } else {
        let sentQuit = false;
        try {
          if (p.stdin && !p.stdin.destroyed && !p.stdin.writableEnded && p.stdin.writable) {
            p.stdin.end('QUIT\n');
            sentQuit = true;
          }
        } catch {}
        if (!sentQuit) {
          try { if (p.stdin && !p.stdin.destroyed) p.stdin.destroy(); } catch {}
          try { if (!p.killed) p.kill(); } catch {}
          return;
        }
        const forceTimer = setTimeout(() => {
          this.pendingKillTimers.delete(forceTimer);
          try { if (p.stdin && !p.stdin.destroyed) p.stdin.destroy(); } catch {}
          try { if (!p.killed) p.kill(); } catch {}
        }, GRACEFUL_QUIT_WAIT_MS);
        this.pendingKillTimers.add(forceTimer);
        if (typeof p.once === 'function') {
          p.once('exit', () => {
            clearTimeout(forceTimer);
            this.pendingKillTimers.delete(forceTimer);
          });
        }
        if (typeof forceTimer.unref === 'function') forceTimer.unref();
      }
    }
  }

  /**
   * Opt-in unbuffered direct I/O storage benchmark via sn_telemetry.exe (--bench-disk-unbuffered).
   * Uses FILE_FLAG_NO_BUFFERING | FILE_FLAG_WRITE_THROUGH + CREATE_NEW so RAM page cache is bypassed
   * and there is zero symlink clobber risk.
   */
  async runUnbufferedDiskBenchmark(options = {}) {
    if (process.platform !== 'win32') {
      return { ok: false, unbuffered: true, error: 'Unsupported platform' };
    }
    const rawSize = Number(options.sizeMb);
    const sizeMb = Number.isFinite(rawSize) ? Math.max(16, Math.min(256, Math.round(rawSize))) : 64;
    const args = ['--bench-disk-unbuffered', '--size-mb', String(sizeMb)];
    if (typeof options.targetDir === 'string' && options.targetDir.trim()) {
      args.push('--path', options.targetDir.trim());
    }
    const timeoutMs = typeof options.timeoutMs === 'number' ? options.timeoutMs : 60000;
    const res = await this.runOneShot(args, { timeoutMs });
    if (!res || !res.stdout) {
      return { ok: false, unbuffered: true, error: res?.stderr || 'Native benchmark returned no output' };
    }
    try {
      const parsed = JSON.parse(String(res.stdout).trim().split(/\r?\n/).pop());
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {}
    return { ok: false, unbuffered: true, error: 'Failed to parse native benchmark output' };
  }

  /**
   * Fast read-only check for running processes and services using sn_telemetry.exe (no PowerShell spawn).
   */
  async checkProcsAndServicesNative(options = {}) {
    if (process.platform !== 'win32') {
      return { ok: false, activeProcesses: [], activeServices: [] };
    }
    const procs = Array.isArray(options.processes) ? options.processes.filter((p) => typeof p === 'string' && p.trim()) : [];
    const svcs = Array.isArray(options.services) ? options.services.filter((s) => typeof s === 'string' && s.trim()) : [];
    const args = [];
    if (procs.length > 0) args.push('--check-procs', procs.join(','));
    if (svcs.length > 0) args.push('--check-services', svcs.join(','));
    if (args.length === 0) return { ok: true, activeProcesses: [], activeServices: [] };

    const res = await this.runOneShot(args, { timeoutMs: options.timeoutMs || 4000 });
    if (!res || !res.ok || !res.stdout) {
      return { ok: false, activeProcesses: [], activeServices: [] };
    }
    try {
      const parsed = JSON.parse(String(res.stdout).trim().split(/\r?\n/).pop());
      if (parsed && parsed.ok) {
        return {
          ok: true,
          activeProcesses: Array.isArray(parsed.activeProcesses)
            ? parsed.activeProcesses
            : (procs.length > 0 && Array.isArray(parsed.running) ? parsed.running : []),
          activeServices: Array.isArray(parsed.activeServices)
            ? parsed.activeServices
            : (procs.length === 0 && svcs.length > 0 && Array.isArray(parsed.running) ? parsed.running : [])
        };
      }
    } catch {}
    return { ok: false, activeProcesses: [], activeServices: [] };
  }

  /**
   * Fast read-only Windows Update lock check (processes, services, HKLM reboot flags) via sn_telemetry.exe.
   */
  async checkWindowsUpdateLockNative(options = {}) {
    if (process.platform !== 'win32') {
      return { ok: false, activeProcesses: [], activeServices: [], rebootPending: false };
    }
    const res = await this.runOneShot(['--check-wu-lock'], { timeoutMs: options.timeoutMs || 4000 });
    if (!res || !res.ok || !res.stdout) {
      return { ok: false, activeProcesses: [], activeServices: [], rebootPending: false };
    }
    try {
      const parsed = JSON.parse(String(res.stdout).trim().split(/\r?\n/).pop());
      if (parsed && parsed.ok) {
        return {
          ok: true,
          activeProcesses: Array.isArray(parsed.activeProcesses) ? parsed.activeProcesses.filter(Boolean) : [],
          activeServices: Array.isArray(parsed.activeServices) ? parsed.activeServices.filter(Boolean) : [],
          rebootPending: Boolean(parsed.rebootPending)
        };
      }
    } catch {}
    return { ok: false, activeProcesses: [], activeServices: [], rebootPending: false };
  }

  /**
   * Lists active Windows Core Audio render endpoints (for optional Loopback AEC target selection).
   */
  async listRenderDevices(options = {}) {
    if (process.platform !== 'win32') return { ok: false, devices: [] };
    const res = await this.runOneShot(['--list-render-devices'], { timeoutMs: options.timeoutMs || 5000 });
    if (!res || !res.ok || !res.stdout) return { ok: false, devices: [] };
    try {
      const parsed = JSON.parse(String(res.stdout).trim().split(/\r?\n/).pop());
      if (parsed && parsed.ok && Array.isArray(parsed.devices)) {
        return {
          ok: true,
          devices: parsed.devices
            .filter((d) => d && typeof d.id === 'string' && d.id.length > 0)
            .map((d) => ({
              id: String(d.id).slice(0, 260),
              name: String(d.name || d.id).slice(0, 200),
              isDefault: Boolean(d.isDefault),
              isDefaultComm: Boolean(d.isDefaultComm)
            }))
        };
      }
    } catch {}
    return { ok: false, devices: [] };
  }

  /**
   * Starts a verified user-mode WASAPI loopback capture stream (`sn_telemetry.exe --audio-loopback`).
   * Emits 16 kHz mono Int16Array frames (`160` samples = 10 ms) parsed from 8-byte 'SNLB' headers
   * and forwards real endpoint open/error status events parsed from `stderr` (`SNLB_STATUS:...`).
   * @param {{ deviceId?: string, onFrame?: (pcm: Int16Array) => void, onStatus?: (st: object) => void, onExit?: (code: number | null) => void }} [params]
   * @param {object} [options]
   */
  async createAudioLoopbackStreamer({ deviceId = '', onFrame, onStatus, onExit } = {}, options = {}) {
    if (process.platform !== 'win32') {
      return { ok: false, error: 'WASAPI loopback requires Windows.', stop() {} };
    }
    const ctx = await this.getExecutionContext(options);
    const exePath = await this.ensureCompiledBinary(options);
    const verifiedExe = this.verifyResolvedExecutable(exePath, ctx);
    if (!verifiedExe) {
      return { ok: false, error: 'Verified native telemetry helper unavailable.', stop() {} };
    }

    const args = ['--audio-loopback'];
    const cleanId = typeof deviceId === 'string' ? deviceId.trim() : '';
    if (cleanId && cleanId.length <= 260 && !/[\r\n\0]/.test(cleanId)) {
      args.push('--device-id', cleanId);
    }

    const child = spawn(verifiedExe, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });
    let stopped = false;
    let errCarry = '';
    let receivedRealStatus = false;

    const stop = () => {
      if (stopped) return;
      stopped = true;
      try { child.stdin?.end(); } catch {}
      const timer = setTimeout(() => {
        try { if (!child.killed) child.kill(); } catch {}
      }, 250);
      if (typeof timer.unref === 'function') timer.unref();
    };

    child.stderr?.on('data', (chunk) => {
      if (stopped || !chunk) return;
      errCarry += chunk.toString('utf8');
      if (errCarry.length > 16384) errCarry = errCarry.slice(-4096);
      let nl = errCarry.indexOf('\n');
      while (nl >= 0) {
        const line = errCarry.slice(0, nl).trim();
        errCarry = errCarry.slice(nl + 1);
        if (line.startsWith('SNLB_STATUS:')) {
          try {
            const parsed = JSON.parse(line.slice(12));
            if (parsed && typeof parsed === 'object') {
              receivedRealStatus = true;
              onStatus?.({
                ok: Boolean(parsed.ok),
                active: Boolean(parsed.active),
                deviceId: String(parsed.deviceId || cleanId || '').slice(0, 260),
                deviceName: String(parsed.deviceName || '').slice(0, 200),
                commDeviceName: String(parsed.commDeviceName || '').slice(0, 200),
                sampleRate: Number(parsed.sampleRate) || 0,
                dualCapture: Boolean(parsed.dualCapture),
                eventDriven: Boolean(parsed.eventDriven),
                error: String(parsed.error || '').slice(0, 240)
              });
            }
          } catch {}
        }
        nl = errCarry.indexOf('\n');
      }
    });

    let carrySlab = Buffer.allocUnsafe(65536);
    let carryLen = 0;
    let pcmPool = new Int16Array(2048);

    child.stdout?.on('data', (chunk) => {
      if (stopped || !chunk || chunk.length === 0) return;
      if (carryLen + chunk.length > carrySlab.length) {
        if (chunk.length >= carrySlab.length) {
          carryLen = 0;
          return;
        }
        carryLen = 0; // overflow safety guard
      }
      chunk.copy(carrySlab, carryLen);
      carryLen += chunk.length;
      let pos = 0;
      while (pos + 8 <= carryLen) {
        if (
          carrySlab[pos] !== 0x53 || carrySlab[pos + 1] !== 0x4E
          || carrySlab[pos + 2] !== 0x4C || carrySlab[pos + 3] !== 0x42
        ) {
          pos += 1;
          continue;
        }
        const count = carrySlab.readUInt16LE(pos + 4);
        if (count === 0 || count > 2048) {
          pos += 4;
          continue;
        }
        const frameEnd = pos + 8 + count * 2;
        if (frameEnd > carryLen) break;
        const pcm = pcmPool.subarray(0, count);
        for (let i = 0; i < count; i += 1) {
          pcm[i] = carrySlab.readInt16LE(pos + 8 + i * 2);
        }
        pos = frameEnd;
        try { onFrame?.(pcm); } catch {}
      }
      if (pos > 0) {
        const rem = carryLen - pos;
        if (rem > 0) carrySlab.copy(carrySlab, 0, pos, carryLen);
        carryLen = rem;
      }
    });

    child.on('error', (err) => {
      if (!stopped) onStatus?.({ ok: false, active: false, error: err?.message || 'Loopback process error.' });
    });
    child.on('close', (code) => {
      if (!stopped) {
        stopped = true;
        if (!receivedRealStatus || (code !== 0 && code !== null)) {
          onStatus?.({ ok: false, active: false, error: `Loopback capture exited (${code ?? 'closed'}).` });
        }
        onExit?.(code);
      }
    });

    // Report honest "opening" state until sn_telemetry.exe confirms Core Audio endpoint open
    onStatus?.({ ok: false, active: false, starting: true, deviceId: cleanId, error: '' });
    return { ok: true, stop };
  }

  stop() {
    this.isStopping = true;
    this.wantHw = false;
    this.wantBw = false;
    this.wantFps = false;
    this.wantAppBw = false;
    this.killProc(false);
  }
}

const serviceInstance = new NativeTelemetryService();
if (require.main === module && process.argv.includes('--precompile')) {
  if (process.platform !== 'win32') {
    console.log('PREBUILT_TELEMETRY_EXE: SKIPPED (non-Windows host — run npm run build:native on Windows x64 to recompile sn_telemetry.exe)');
    process.exit(0);
  }
  const genScript = path.join(__dirname, '..', '..', 'scripts', 'gen-shared-contracts.mjs');
  if (fs.existsSync(genScript)) {
    try {
      const { execFileSync } = require('child_process');
      execFileSync(process.execPath, [genScript, '--write'], { stdio: 'inherit' });
    } catch (err) {
      console.error('SHARED_CONTRACTS_GEN_FAILED:', err?.message || err);
      process.exit(1);
    }
  }
  serviceInstance.ensureCompiledBinary({ writePrebuilt: true }).then((exe) => {
    console.log('PREBUILT_TELEMETRY_EXE:', exe || 'FAILED');
    process.exit(exe ? 0 : 1);
  });
}
const exportedService = Object.assign(serviceInstance, {
  verifyBinaryIntegrity,
  computeFileSha256,
  computeSourceSha256,
  isInLocalAppData,
  formatAssemblyVersion,
  readPackageVersion,
  injectAssemblyVersion,
  RESTART_BACKOFF_MS,
  MAX_RESTART_ATTEMPTS_BEFORE_BREAK,
  CIRCUIT_BREAKER_COOLDOWN_MS,
  MAX_STDOUT_BUFFER_BYTES,
  GRACEFUL_QUIT_WAIT_MS,
  NativeTelemetryService
});
module.exports = exportedService;
