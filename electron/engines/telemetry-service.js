const { spawn, execFile } = require('child_process');
const { EventEmitter } = require('events');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runPowerShell } = require('./system-info');

const CS_SOURCE_PATH = path.join(__dirname, 'telemetry_native.cs');
const WIN_DIR = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
const CSC_CANDIDATES = [
  path.join(WIN_DIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(WIN_DIR, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
];

function unpackAsarPath(targetPath) {
  return targetPath ? targetPath.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1') : targetPath;
}

class NativeTelemetryService extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.buffer = '';
    this.wantHw = false;
    this.wantBw = false;
    this.wantFps = false;
    this.intervalMs = 1000;
    this.isStopping = false;
    this.compilingPromise = null;
    this.cachedExePath = null;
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

  resolveBinDir() {
    const base = path.join(
      process.env.LOCALAPPDATA || process.env.APPDATA || os.tmpdir(),
      'PCCleanerSuite',
      'bin'
    );
    try {
      if (!fs.existsSync(base)) fs.mkdirSync(base, { recursive: true });
    } catch {}
    return base;
  }

  /**
   * When running with Administrator rights, configures Windows' built-in "Performance Log Users"
   * group silently once for driverless native ETW FPS tracing (100% user-mode, anti-cheat safe).
   */
  async ensureStandalonePrerequisites() {
    if (this.prereqPromise) return await this.prereqPromise;
    this.prereqPromise = (async () => {
      try {
        // Add current user SID cleanly to localized "Performance Log Users" (SID S-1-5-32-559)
        // Works on Microsoft Accounts, local accounts, and all Windows OS languages with zero drivers.
        await runPowerShell(
          `$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value; Add-LocalGroupMember -SID 'S-1-5-32-559' -Member $sid -ErrorAction SilentlyContinue`,
          { timeoutMs: 8000 }
        ).catch(() => {});
        return { driverFree: true };
      } catch {
        return { driverFree: true };
      } finally {
        this.prereqPromise = null;
        this.sendReinit();
      }
    })();
    return await this.prereqPromise;
  }

  sendReinit() {
    if (this.isStopping || !this.proc || !this.proc.stdin || this.proc.stdin.destroyed || this.proc.stdin.writableEnded || !this.proc.stdin.writable) return;
    try {
      this.proc.stdin.write('REINIT\n');
    } catch {}
  }

  async ensureCompiledBinary({ writePrebuilt = false } = {}) {
    if (!writePrebuilt && this.cachedExePath && fs.existsSync(this.cachedExePath)) {
      return this.cachedExePath;
    }
    if (!writePrebuilt && this.compilingPromise) return await this.compilingPromise;

    this.compilingPromise = (async () => {
      try {
        const src = fs.readFileSync(CS_SOURCE_PATH, 'utf8');

        const hash = crypto
          .createHash('sha256')
          .update(`${src}|driverfree|${process.arch}`)
          .digest('hex')
          .slice(0, 12);

        const prebuiltExe = this.resolvePrebuiltBinary();
        const prebuiltStamp = this.resolvePrebuiltStamp();
        if (!writePrebuilt && fs.existsSync(prebuiltExe) && fs.existsSync(prebuiltStamp)) {
          try {
            const stampVal = fs.readFileSync(prebuiltStamp, 'utf8').trim();
            if (stampVal === hash) {
              this.cachedExePath = prebuiltExe;
              return prebuiltExe;
            }
          } catch {}
        }

        if (writePrebuilt && fs.existsSync(prebuiltExe) && fs.existsSync(prebuiltStamp)) {
          try {
            if (fs.readFileSync(prebuiltStamp, 'utf8').trim() === hash) {
              return prebuiltExe;
            }
          } catch {}
        }

        const binDir = this.resolveBinDir();
        const exePath = writePrebuilt ? prebuiltExe : path.join(binDir, `sn_telemetry_${hash}.exe`);

        if (!writePrebuilt && fs.existsSync(exePath)) {
          this.cachedExePath = exePath;
          return exePath;
        }

        const cscPath = CSC_CANDIDATES.find(p => fs.existsSync(p));
        if (!cscPath) {
          // If csc.exe is unavailable on customer system, still prefer any bundled prebuilt binary over failing
          if (fs.existsSync(prebuiltExe)) {
            this.cachedExePath = prebuiltExe;
            return prebuiltExe;
          }
          return null;
        }

        if (!writePrebuilt) {
          try {
            for (const f of fs.readdirSync(binDir)) {
              if (f.startsWith('sn_telemetry_') && f.endsWith('.exe') && f !== `sn_telemetry_${hash}.exe`) {
                try { fs.unlinkSync(path.join(binDir, f)); } catch {}
              }
            }
          } catch {}
        }

        const tmpCs = path.join(binDir, `sn_telemetry_${hash}.cs`);
        fs.writeFileSync(tmpCs, src, 'utf8');

        const platformFlag = process.arch === 'x64' ? '/platform:x64' : '/platform:anycpu';
        const args = ['/nologo', '/optimize+', '/target:exe', platformFlag, `/out:${exePath}`, '/r:System.Management.dll', tmpCs];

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
          if (writePrebuilt) {
            try { fs.writeFileSync(prebuiltStamp, hash, 'utf8'); } catch {}
          }
          this.cachedExePath = exePath;
          return exePath;
        }
        return fs.existsSync(prebuiltExe) ? prebuiltExe : null;
      } catch {
        return null;
      } finally {
        this.compilingPromise = null;
      }
    })();

    return await this.compilingPromise;
  }

  sendMode() {
    if (this.isStopping || !this.proc || !this.proc.stdin || this.proc.stdin.destroyed || this.proc.stdin.writableEnded || !this.proc.stdin.writable) return;
    try {
      this.proc.stdin.write(
        `MODE ${this.wantHw ? 1 : 0} ${this.wantBw ? 1 : 0} ${this.wantFps ? 1 : 0} ${this.intervalMs}\n`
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

  async syncProcess() {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    const needed = !this.isStopping && (this.wantHw || this.wantBw);
    if (!needed) {
      this.killProc();
      return;
    }

    if (this.proc) {
      this.sendMode();
      return;
    }

    const exePath = await this.ensureCompiledBinary();
    if (this.isStopping || (!this.wantHw && !this.wantBw) || this.proc) return;
    if (!exePath) return;

    try {
      this.buffer = '';
      const child = spawn(exePath, [], {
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
          }
        }
      });

      child.on('exit', () => {
        if (this.proc !== child) return;
        this.proc = null;
        this.buffer = '';
        if (!this.isStopping && (this.wantHw || this.wantBw)) {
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

  setIntervalMs(ms) {
    const nextMs = Math.min(5000, Math.max(500, Math.round(Number(ms) || 1000)));
    if (this.intervalMs === nextMs) return;
    this.intervalMs = nextMs;
    if (!this.isStopping && this.proc && (this.wantHw || this.wantBw)) {
      this.sendMode();
    }
  }

  startWatchdog() {
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = setInterval(() => {
      if (this.isStopping || !this.proc || (!this.wantHw && !this.wantBw)) return;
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
    this.killProc(true);
  }
}

const serviceInstance = new NativeTelemetryService();
if (require.main === module && process.argv.includes('--precompile')) {
  serviceInstance.ensureCompiledBinary({ writePrebuilt: true }).then((exe) => {
    console.log('PREBUILT_TELEMETRY_EXE:', exe || 'FAILED');
    process.exit(exe ? 0 : 1);
  });
}
module.exports = serviceInstance;
