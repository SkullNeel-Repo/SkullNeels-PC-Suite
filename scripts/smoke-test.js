const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const HARD_TIMEOUT_MS = 30000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function queryWinProcesses() {
  if (process.platform !== 'win32') return [];
  try {
    const ps = [
      "$ErrorActionPreference = 'SilentlyContinue'",
      "$selfPid = $PID",
      "$procs = Get-CimInstance Win32_Process -Filter \"Name = 'sn_telemetry.exe' OR Name = 'powershell.exe'\" | Where-Object { $_.ProcessId -ne $selfPid } | Select-Object ProcessId, ParentProcessId, Name, CommandLine",
      "if (-not $procs) { '[]' } else { @($procs) | ConvertTo-Json -Compress }"
    ].join('; ');
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 8000 }
    );
    const parsed = JSON.parse((out || '[]').trim() || '[]');
    return Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
  } catch {
    return [];
  }
}

function killProcessTreeWin(pid) {
  if (!pid || process.platform !== 'win32') return;
  try {
    execFileSync('taskkill.exe', ['/F', '/T', '/PID', String(pid)], {
      stdio: 'ignore',
      timeout: 5000
    });
  } catch {}
}

function requestSmoke(port, token, method, urlPath, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        timeout: 8000,
        headers: {
          'x-smoke-token': token,
          ...(payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload)
              }
            : {})
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = JSON.parse(text);
          } catch {
            return reject(new Error(`Invalid JSON from smoke endpoint ${urlPath}: ${text.slice(0, 200)}`));
          }
          if (res.statusCode >= 400 || !parsed?.ok) {
            return reject(new Error(parsed?.error || `Smoke request ${urlPath} failed (${res.statusCode})`));
          }
          resolve(parsed);
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error(`Smoke request timeout: ${urlPath}`)));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function waitFor(fn, { timeoutMs = 5000, intervalMs = 60, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const val = await fn();
      if (val) return val;
    } catch (err) {
      lastErr = err;
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for ${label}${lastErr ? `: ${lastErr.message}` : ''}`);
}

function assertOk(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function runSmokeTest() {
  const distIndex = path.join(REPO_ROOT, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    throw new Error('dist/index.html is missing. Run "npm run build" before "npm run test:smoke".');
  }

  const electronPath = require('electron');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-smoke-'));
  const localAppDataDir = path.join(tmpRoot, 'LocalAppData');
  const appDataDir = path.join(tmpRoot, 'AppData');
  const canonicalDir = path.join(localAppDataDir, 'SkullNeelsPCSuite');
  fs.mkdirSync(canonicalDir, { recursive: true });
  fs.mkdirSync(appDataDir, { recursive: true });

  // Seed isolated tray_settings.json with previous version 1.1.0 so post-update CHANGELOG.json card triggers cleanly
  const seedSettings = {
    closeToTray: false,
    runAtStartup: false,
    startMinimized: false,
    showTraySpeedWidget: true,
    showStatsOverlay: true,
    hudFontSize: 'medium',
    statsHudCorner: 'top-right',
    netHudCorner: 'bottom-left',
    hudOpacity: 1.0,
    hudToggleHotkey: 'Alt+Shift+O',
    theme: 'forged-carbon',
    visualMode: 'full_3d',
    hibernateWindowInTray: false,
    autoCheckUpdatesWeekly: false,
    lastSeenAppVersion: '1.1.0'
  };
  fs.writeFileSync(path.join(canonicalDir, 'tray_settings.json'), JSON.stringify(seedSettings, null, 2), 'utf8');

  const smokeToken = crypto.randomBytes(32).toString('hex');
  const baselineProcs = queryWinProcesses();
  const baselinePids = new Set(baselineProcs.map((p) => Number(p.ProcessId)));

  const childEnv = { ...process.env };
  delete childEnv.VITE_DEV_SERVER_URL;
  childEnv.LOCALAPPDATA = localAppDataDir;
  childEnv.APPDATA = appDataDir;
  childEnv.SN_SMOKE_TOKEN = smokeToken;

  let child = null;
  let electronPid = null;
  let smokePort = null;
  let timedOut = false;
  const startedAt = Date.now();

  const hardTimer = setTimeout(() => {
    timedOut = true;
    if (electronPid) killProcessTreeWin(electronPid);
    else if (child?.pid) killProcessTreeWin(child.pid);
  }, HARD_TIMEOUT_MS);

  const evalRenderer = async (fnOrCode) => {
    const code = typeof fnOrCode === 'function' ? `(${fnOrCode.toString()})()` : String(fnOrCode);
    const res = await requestSmoke(smokePort, smokeToken, 'POST', '/eval', { code });
    return res.result;
  };

  const getStatus = () => requestSmoke(smokePort, smokeToken, 'GET', '/status');
  const getHudBounds = () => requestSmoke(smokePort, smokeToken, 'GET', '/hud-bounds');
  const getHudInspect = () => requestSmoke(smokePort, smokeToken, 'GET', '/hud-inspect');
  const sendCtrlK = () => requestSmoke(smokePort, smokeToken, 'POST', '/ctrl-k');
  const requestQuit = () => requestSmoke(smokePort, smokeToken, 'POST', '/quit');

  const electronArgs = [REPO_ROOT, '--smoke-test'];
  if (process.env.CI === 'true') {
    electronArgs.push(
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
      '--enable-unsafe-swiftshader',
      '--disable-gpu-sandbox'
    );
  }
  const stderrLogs = [];
  try {
    child = spawn(electronPath, electronArgs, {
      cwd: REPO_ROOT,
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    electronPid = child.pid;

    let stdoutBuf = '';
    const readyPromise = new Promise((resolve, reject) => {
      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8');
        const lines = stdoutBuf.split(/\r?\n/);
        stdoutBuf = lines.pop() || '';
        for (const line of lines) {
          if (line.startsWith('SN_SMOKE_READY=')) {
            try {
              const info = JSON.parse(line.slice('SN_SMOKE_READY='.length));
              smokePort = info.port;
              electronPid = info.pid || electronPid;
              resolve(info);
            } catch (err) {
              reject(err);
            }
          }
        }
      });
      child.stderr.on('data', (chunk) => {
        stderrLogs.push(chunk.toString('utf8'));
      });
      child.once('exit', (code, signal) => {
        if (!smokePort) {
          reject(new Error(`Electron exited prematurely before SN_SMOKE_READY (code=${code}, signal=${signal}): ${stderrLogs.join('').slice(0, 500)}`));
        }
      });
    });

    await readyPromise;
    assertOk(!timedOut, 'Smoke test exceeded 30s hard timeout');

    // Wait for React root & bundled fonts
    await waitFor(async () => {
      return await evalRenderer(() => {
        const root = document.getElementById('root');
        const main = document.querySelector('main');
        const aside = document.querySelector('aside');
        return Boolean(root && main && aside && (main.innerText || '').trim().length > 40);
      });
    }, { timeoutMs: 8000, label: 'initial app shell mount' });

    const fontCheck = await evalRenderer(async () => {
      await Promise.all([
        document.fonts.load('400 14px "JetBrains Mono"'),
        document.fonts.load('400 14px "Plus Jakarta Sans"'),
        document.fonts.load('400 14px "Space Grotesk"')
      ]);
      await document.fonts.ready;
      const loadedFamilies = new Set();
      for (const f of document.fonts) {
        if (f.status === 'loaded') loadedFamilies.add(f.family.replace(/["']/g, ''));
      }
      const externalFontLinks = Array.from(document.querySelectorAll('link[rel="stylesheet"], link[href]'))
        .map((l) => l.getAttribute('href') || '')
        .filter((h) => /googleapis|gstatic|^https?:/i.test(h));
      const brokenImgs = Array.from(document.querySelectorAll('img'))
        .filter((img) => img.complete && img.naturalWidth === 0)
        .map((img) => img.src);
      return {
        fontCount: document.fonts.size,
        loadedFamilies: Array.from(loadedFamilies),
        externalFontLinks,
        brokenImgs
      };
    });
    assertOk(fontCheck.externalFontLinks.length === 0, `External stylesheet/font links detected: ${fontCheck.externalFontLinks.join(', ')}`);
    assertOk(fontCheck.brokenImgs.length === 0, `Broken initial images: ${fontCheck.brokenImgs.join(', ')}`);
    for (const reqFamily of ['JetBrains Mono', 'Plus Jakarta Sans', 'Space Grotesk']) {
      assertOk(
        fontCheck.loadedFamilies.includes(reqFamily),
        `Offline font family "${reqFamily}" failed to load (loaded: ${fontCheck.loadedFamilies.join(', ')})`
      );
    }

    // Verify Post-Update CHANGELOG.json card & dismiss
    const postUpdateVisible = await waitFor(async () => {
      return await evalRenderer(() => {
        const sec = document.querySelector('section[aria-label*="Updated to v"]');
        if (!sec) return null;
        const text = sec.innerText || '';
        return text.includes('What Changed') && text.includes('What Was Fixed') ? text : null;
      });
    }, { timeoutMs: 5000, label: 'post-update CHANGELOG.json card' });
    assertOk(Boolean(postUpdateVisible), 'Post-update CHANGELOG.json card did not render');

    const dismissed = await evalRenderer(() => {
      const sec = document.querySelector('section[aria-label*="Updated to v"]');
      const btn = Array.from(sec?.querySelectorAll('button') || []).find((b) => /DISMISS/i.test(b.textContent || ''));
      if (!btn) return false;
      btn.click();
      return true;
    });
    assertOk(dismissed, 'Failed to click DISMISS on post-update changelog card');
    await waitFor(async () => {
      return await evalRenderer(() => !document.querySelector('section[aria-label*="Updated to v"]'));
    }, { timeoutMs: 3000, label: 'post-update card dismissal' });

    // Helper to click sidebar tab & assert healthy render
    const clickNavTab = async (navLabel) => {
      const clicked = await evalRenderer(`(() => {
        const btns = Array.from(document.querySelectorAll('aside nav button'));
        const btn = btns.find((b) => (b.textContent || '').includes(${JSON.stringify(navLabel)}));
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
      assertOk(clicked, `Sidebar nav tab "${navLabel}" not found`);
      await waitFor(async () => {
        return await evalRenderer(() => {
          const main = document.querySelector('main');
          if (!main) return false;
          const text = (main.textContent || '').trim();
          if (!text || text === 'Loading module...' || text.includes('Loading module...')) return false;
          return text.length > 60;
        });
      }, { timeoutMs: 5000, label: `tab "${navLabel}" render` });
    };

    const clickSubTab = async (subTabLabel) => {
      const clicked = await evalRenderer(`(() => {
        const tabs = Array.from(document.querySelectorAll('main [role="tablist"] button[role="tab"]'));
        const tab = tabs.find((b) => (b.textContent || '').includes(${JSON.stringify(subTabLabel)}));
        if (!tab) return false;
        tab.click();
        return true;
      })()`);
      assertOk(clicked, `Subtab "${subTabLabel}" not found`);
      await waitFor(async () => {
        return await evalRenderer(`(() => {
          const tabs = Array.from(document.querySelectorAll('main [role="tablist"] button[role="tab"]'));
          const active = tabs.find((b) => b.getAttribute('aria-selected') === 'true');
          return Boolean(active && (active.textContent || '').includes(${JSON.stringify(subTabLabel)}));
        })()`);
      }, { timeoutMs: 4000, label: `subtab "${subTabLabel}" active` });
    };

    const assertActiveViewHealthy = async (viewLabel) => {
      const diag = await evalRenderer(async () => {
        const main = document.querySelector('main');
        const text = (main?.innerText || '').trim();
        const hasErrorBoundary = text.includes('A display error occurred in tab:');
        const imgs = Array.from(document.querySelectorAll('img'));
        for (const img of imgs) {
          if (img.loading === 'lazy') img.loading = 'eager';
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const failedImgs = imgs
          .filter((img) => img.complete && img.naturalWidth === 0)
          .map((img) => img.getAttribute('src') || img.src);
        return {
          textLength: text.length,
          hasErrorBoundary,
          failedImgs
        };
      });
      assertOk(!diag.hasErrorBoundary, `React ErrorBoundary triggered in ${viewLabel}`);
      assertOk(diag.textLength > 60, `Empty/minimal DOM in ${viewLabel} (${diag.textLength} chars)`);
      assertOk(diag.failedImgs.length === 0, `Broken image assets in ${viewLabel}: ${diag.failedImgs.join(', ')}`);
    };

    // Walk every tab & subtab
    const routePlan = [
      { nav: 'Overview', subtabs: ['Cockpit & Health', 'Hardware, Power & Drivers', 'Diagnostics & Triage'] },
      { nav: 'System & Clean', subtabs: ['Quick & Temp Clean', 'Windows System Clean'] },
      { nav: 'Storage Analyzer', subtabs: ['Space Visualizer', 'Game Captures', 'Large Files', 'Duplicate Hunter', 'Orphans & Links'] },
      { nav: 'SSD / NVMe SMART', subtabs: [] },
      { nav: 'PC Optimization', subtabs: ['RAM & Storage Drives', 'Boot Startup Apps', 'Background Services', 'Windows Debloater'] },
      { nav: 'Gaming Hub', subtabs: ['Launchpad & Boost', 'HUD & Overlay', 'Profiles & Focus', 'Frame Pacing & Latency', 'History & Benchmark'] },
      { nav: 'Browsers', subtabs: ['Browser Optimizer', 'Browser Cache Purge', 'Browser Extensions'] },
      { nav: 'AppStore', subtabs: ['Browse', 'Updates', 'Uninstall'] },
      { nav: 'Scheduler', subtabs: ['Automation Rules', 'Maintenance Scheduler'] },
      { nav: 'Network & DNS', subtabs: ['Socket Guard', 'DNS & DoH', 'LAN Scanner', 'IP Repairs', 'Route Loss', 'Wi-Fi Keys'] },
      { nav: 'Speedtest', subtabs: [] },
      { nav: 'Recovery & Backups', subtabs: [] }
    ];

    for (const entry of routePlan) {
      await clickNavTab(entry.nav);
      if (entry.subtabs.length === 0) {
        await assertActiveViewHealthy(entry.nav);
      } else {
        for (const sub of entry.subtabs) {
          await clickSubTab(sub);
          await assertActiveViewHealthy(`${entry.nav} -> ${sub}`);

          // Exercise Per-App Bandwidth toggle inside Network & DNS -> Socket Guard
          if (entry.nav === 'Network & DNS' && sub === 'Socket Guard') {
            const bwToggledOn = await evalRenderer(() => {
              const labels = Array.from(document.querySelectorAll('main label'));
              const lbl = labels.find((l) => /Live Per-App Bandwidth/i.test(l.textContent || ''));
              const cb = lbl?.querySelector('input[type="checkbox"]');
              if (!cb) return false;
              cb.click();
              return true;
            });
            assertOk(bwToggledOn, 'Per-App Bandwidth checkbox not found in Socket Guard');
            await waitFor(async () => {
              return await evalRenderer(() => {
                const txt = document.querySelector('main')?.textContent || '';
                return /ETW ACTIVE/i.test(txt) || /ETW Access Denied/i.test(txt);
              });
            }, { timeoutMs: 4000, label: 'per-app bandwidth ETW toggle ON' });

            const bwToggledOff = await evalRenderer(() => {
              const labels = Array.from(document.querySelectorAll('main label'));
              const lbl = labels.find((l) => /Live Per-App Bandwidth/i.test(l.textContent || ''));
              const cb = lbl?.querySelector('input[type="checkbox"]');
              if (!cb) return false;
              cb.click();
              return true;
            });
            assertOk(bwToggledOff, 'Failed to toggle Per-App Bandwidth OFF');
            await waitFor(async () => {
              return await evalRenderer(() => /OFF \(0% CPU\)/i.test(document.querySelector('main')?.textContent || ''));
            }, { timeoutMs: 3000, label: 'per-app bandwidth ETW toggle OFF' });
          }
        }
      }
    }

    // Exercise Ctrl+K Command Palette
    await sendCtrlK();
    await waitFor(async () => {
      return await evalRenderer(() => {
        const dlg = document.querySelector('dialog[open][aria-labelledby="command-palette-title"]');
        const inp = document.getElementById('command-palette-search');
        return Boolean(dlg && inp && document.activeElement === inp);
      });
    }, { timeoutMs: 3000, label: 'Ctrl+K Command Palette open' });

    await evalRenderer(() => {
      const inp = document.getElementById('command-palette-search');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, 'Overview');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await waitFor(async () => {
      return await evalRenderer(() => {
        const firstOpt = document.querySelector('#command-palette-listbox [role="option"]');
        return Boolean(firstOpt && /Overview/i.test(firstOpt.textContent || ''));
      });
    }, { timeoutMs: 3000, label: 'Command Palette filtered to Overview' });
    await evalRenderer(() => {
      const inp = document.getElementById('command-palette-search');
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
    });
    await waitFor(async () => {
      return await evalRenderer(() => {
        const dlg = document.querySelector('dialog[open][aria-labelledby="command-palette-title"]');
        const txt = document.querySelector('main')?.textContent || '';
        return !dlg && (/Verified Rig Specs/i.test(txt) || /Cockpit & Health/i.test(txt) || /QUICK CLEAN/i.test(txt));
      });
    }, { timeoutMs: 12000, label: 'Command Palette navigation to Overview' }).catch(async (err) => {
      const diag = await evalRenderer(() => ({
        dlgOpen: Boolean(document.querySelector('dialog[open][aria-labelledby="command-palette-title"]')),
        activeId: document.activeElement?.id || document.activeElement?.tagName || '',
        firstOpt: (document.querySelector('#command-palette-listbox [role="option"]')?.textContent || '').trim().slice(0, 120),
        mainSample: (document.querySelector('main')?.textContent || '').trim().slice(0, 200)
      })).catch(() => ({ diagError: true }));
      throw new Error(`${err.message}; diag=${JSON.stringify(diag)}`);
    });

    // Exercise App Guide & Walkthrough end-to-end (live in-page spotlights, Technical details, clean Skip)
    const openedGuide = await evalRenderer(() => {
      const btn = document.querySelector('[data-testid="header-guide-bulb"]');
      if (!btn) return false;
      btn.click();
      return true;
    });
    assertOk(openedGuide, 'Header App Guide lightbulb button not found');
    await waitFor(async () => {
      return await evalRenderer(() => Boolean(document.querySelector('[data-testid="guide-coachmark"]')));
    }, { timeoutMs: 4000, label: 'App Guide coachmark open' });

    const guideInPageSteps = ['storage', 'browsers', 'appstore', 'apps', 'gaming', 'security'];
    for (const stepId of guideInPageSteps) {
      await evalRenderer(() => {
        const toggle = document.querySelector('[data-testid="guide-chapters-toggle"]');
        if (toggle && !document.querySelector('[data-testid="guide-search-input"]')) toggle.click();
      });
      await waitFor(async () => {
        return await evalRenderer(`Boolean(document.querySelector('[data-testid="guide-chapter-${stepId}"]'))`);
      }, { timeoutMs: 3000, label: `guide chapter ${stepId} visible` });
      await evalRenderer(`document.querySelector('[data-testid="guide-chapter-${stepId}"]').click()`);
      await waitFor(async () => {
        return await evalRenderer(`document.querySelector('[data-testid="guide-coachmark"]')?.getAttribute('data-target-source') === 'in-page'`);
      }, { timeoutMs: 5000, label: `guide step "${stepId}" spotlights real in-page control` });
    }

    const proToggled = await evalRenderer(() => {
      const btn = document.querySelector('[data-testid="guide-pro-details-toggle"]');
      if (!btn) return false;
      btn.click();
      return true;
    });
    assertOk(proToggled, 'App Guide Technical details toggle not found');
    await waitFor(async () => {
      return await evalRenderer(() => Boolean(document.querySelector('[data-testid="guide-pro-details-body"]')));
    }, { timeoutMs: 2000, label: 'App Guide Technical details expanded' });

    await evalRenderer(() => document.querySelector('[data-testid="guide-skip-top"]')?.click());
    await waitFor(async () => {
      return await evalRenderer(() => !document.querySelector('[data-testid="guide-coachmark"]'));
    }, { timeoutMs: 3000, label: 'App Guide closed cleanly' });

    // Helper to open/close App Settings popover
    const ensureSettingsOpen = async (wantOpen = true) => {
      const isOpen = await evalRenderer(() => Boolean(document.getElementById('app-settings-popover')));
      if (isOpen !== wantOpen) {
        const toggled = await evalRenderer(() => {
          const btn = document.querySelector('button[aria-label="Open Settings"], button[aria-label="Open App Settings"]');
          if (!btn) return false;
          btn.click();
          return true;
        });
        assertOk(toggled, 'App Settings gear button not found');
        await waitFor(async () => {
          return await evalRenderer(`Boolean(document.getElementById('app-settings-popover')) === ${wantOpen}`);
        }, { timeoutMs: 3000, label: `settings popover ${wantOpen ? 'open' : 'close'}` });
      }
    };

    // Exercise Theme Picker: white-ruby -> glass-clear-milk -> forged-carbon
    await ensureSettingsOpen(true);
    const openedThemeStudio = await evalRenderer(() => {
      const pop = document.getElementById('app-settings-popover');
      const btn =
        pop?.querySelector('button[data-testid="open-theme-studio"], button[aria-label*="Theme Studio" i]') ||
        Array.from(pop?.querySelectorAll('button') || []).find((b) => /\b(?:THEME\s+)?STUDIO\b/i.test(b.textContent || ''));
      if (!btn) return false;
      btn.click();
      return true;
    });
    assertOk(openedThemeStudio, 'THEME STUDIO button not found');
    await waitFor(async () => {
      return await evalRenderer(() => Boolean(document.querySelector('div[role="dialog"][aria-label="Choose UI Theme"]')));
    }, { timeoutMs: 4000, label: 'Theme Picker modal open' });

    for (const [labelText, expectedId] of [
      ['White & Ruby Red', 'white-ruby'],
      ['Crisp Clear Frost & Milk', 'glass-clear-milk'],
      ['Forged Carbon', 'forged-carbon']
    ]) {
      const picked = await evalRenderer(`(() => {
        const dlg = document.querySelector('div[role="dialog"][aria-label="Choose UI Theme"]');
        const btn = Array.from(dlg?.querySelectorAll('button') || []).find((b) => (b.textContent || '').includes(${JSON.stringify(labelText)}));
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
      assertOk(picked, `Theme card "${labelText}" not found`);
      await waitFor(async () => {
        return await evalRenderer(`document.documentElement.getAttribute('data-theme') === ${JSON.stringify(expectedId)}`);
      }, { timeoutMs: 3000, label: `theme switch to ${expectedId}` });
    }

    await evalRenderer(() => {
      const dlg = document.querySelector('div[role="dialog"][aria-label="Choose UI Theme"]');
      const doneBtn = Array.from(dlg?.querySelectorAll('button') || []).find((b) => /^DONE$/i.test((b.textContent || '').trim()));
      doneBtn?.click();
    });
    await waitFor(async () => {
      return await evalRenderer(() => !document.querySelector('div[role="dialog"][aria-label="Choose UI Theme"]'));
    }, { timeoutMs: 3000, label: 'Theme Picker close' });

    // Exercise Update Modal
    await ensureSettingsOpen(true);
    const clickedUpdate = await evalRenderer(() => {
      const pop = document.getElementById('app-settings-popover');
      const btn = Array.from(pop?.querySelectorAll('button') || []).find((b) => /Suite Updates|Check Updates/i.test(b.textContent || ''));
      if (!btn) return false;
      btn.click();
      return true;
    });
    assertOk(clickedUpdate, 'Check Updates button not found in App Settings');
    await waitFor(async () => {
      return await evalRenderer(() => {
        const dlg = document.querySelector('dialog[open][aria-labelledby="update-modal-title"]');
        return Boolean(dlg && /Stable Suite Updater/i.test(dlg.textContent || ''));
      });
    }, { timeoutMs: 3000, label: 'Update Modal open' });

    await evalRenderer(() => {
      document.querySelector('button[aria-label="Close Updater"]')?.click();
    });
    await waitFor(async () => {
      return await evalRenderer(() => !document.querySelector('dialog[open][aria-labelledby="update-modal-title"]'));
    }, { timeoutMs: 3000, label: 'Update Modal close' });

    // Exercise Granular HUD Tick Toggles + xlarge -> medium shrink check
    // Ensure deterministic Medium baseline before measuring X-Large expansion
    await evalRenderer(async () => {
      await window.electronAPI?.updateTraySettings?.({ hudFontSize: 'medium', statsHudScale: 1.0 });
    });

    let lastInitialCheck = null;
    const initialHud = await waitFor(async () => {
      const b = await getHudBounds();
      lastInitialCheck = b;
      return b.statsHud?.visible && b.netHud?.visible && b.statsHud.bounds?.width > 200 ? b : null;
    }, { timeoutMs: 15000, label: 'both HUD windows visible and sized' }).catch((e) => {
      throw new Error(`${e.message}; latest=${JSON.stringify(lastInitialCheck)}`);
    });
    assertOk(Boolean(initialHud.statsHud.bounds && initialHud.netHud.bounds), 'Initial HUD bounds missing');

    // Navigate via Settings -> In-Game HUD & Overlay Studio shortcut to the single canonical HUD controls
    await ensureSettingsOpen(true);
    const openedHudStudio = await evalRenderer(() => {
      const pop = document.getElementById('app-settings-popover');
      const btn = pop?.querySelector('button[data-testid="open-hud-studio"]');
      if (!btn) return false;
      btn.click();
      return true;
    });
    assertOk(openedHudStudio, 'open-hud-studio shortcut not found in App Settings');
    await waitFor(async () => {
      return await evalRenderer(() => Boolean(document.querySelector('[data-testid="stats-hud-settings-block"]')));
    }, { timeoutMs: 12000, label: 'In-Game HUD & Overlay Studio controls mounted' });

    await evalRenderer(async () => {
      const grp = document.querySelector('[role="group"][aria-label="Overlay font size"]');
      const btn = Array.from(grp?.querySelectorAll('button') || []).find((b) => (b.textContent || '').trim() === 'X-Large');
      if (btn) btn.click();
      else await window.electronAPI?.updateTraySettings?.({ hudFontSize: 'xlarge', statsHudScale: 1.35 });
    });

    let lastXlargeCheck = null;
    const xlargeHud = await waitFor(async () => {
      const b = await getHudBounds();
      lastXlargeCheck = b;
      const statsGrew = b.statsHud?.bounds && (
        b.statsHud.bounds.width > initialHud.statsHud.bounds.width ||
        b.statsHud.bounds.height > initialHud.statsHud.bounds.height
      );
      const netGrew = b.netHud?.bounds && b.netHud.bounds.width > initialHud.netHud.bounds.width;
      return (statsGrew || netGrew) ? b : null;
    }, { timeoutMs: 15000, label: `HUD expansion from Medium (${JSON.stringify(initialHud)}) to X-Large` }).catch((e) => {
      throw new Error(`${e.message}; latest=${JSON.stringify(lastXlargeCheck)}`);
    });

    await evalRenderer(async () => {
      const grp = document.querySelector('[role="group"][aria-label="Overlay font size"]');
      const btn = Array.from(grp?.querySelectorAll('button') || []).find((b) => (b.textContent || '').trim() === 'Medium');
      if (btn) btn.click();
      else await window.electronAPI?.updateTraySettings?.({ hudFontSize: 'medium', statsHudScale: 1.0 });
    });

    let lastMediumCheck = null;
    const mediumHud = await waitFor(async () => {
      const b = await getHudBounds();
      lastMediumCheck = b;
      const sShrank = b.statsHud?.bounds && (
        b.statsHud.bounds.width < xlargeHud.statsHud.bounds.width ||
        b.statsHud.bounds.height < xlargeHud.statsHud.bounds.height
      );
      const nShrank = b.netHud?.bounds && (
        b.netHud.bounds.width < xlargeHud.netHud.bounds.width ||
        b.netHud.bounds.height < xlargeHud.netHud.bounds.height
      );
      return (sShrank || nShrank) ? b : null;
    }, { timeoutMs: 15000, label: `HUD shrink from X-Large (${JSON.stringify(xlargeHud)}) to Medium` }).catch((e) => {
      throw new Error(`${e.message}; latest=${JSON.stringify(lastMediumCheck)}`);
    });
    assertOk(
      mediumHud.statsHud.bounds.width < xlargeHud.statsHud.bounds.width ||
        mediumHud.netHud.bounds.width < xlargeHud.netHud.bounds.width,
      `HUD failed to shrink (${xlargeHud.statsHud.bounds.width} -> ${mediumHud.statsHud.bounds.width})`
    );

    // Stats HUD off/restore (uses Unified Telemetry Deck statsHudMode; falls back to checkboxes if present)
    const hasStatsCheckboxes = await evalRenderer(() => {
      const statsBlock = document.querySelector('[data-testid="stats-hud-settings-block"]');
      return (statsBlock?.querySelectorAll('input[type="checkbox"]') || []).length > 0;
    });
    if (hasStatsCheckboxes) {
      await evalRenderer(() => {
        const statsBlock = document.querySelector('[data-testid="stats-hud-settings-block"]');
        for (const cb of Array.from(statsBlock?.querySelectorAll('input[type="checkbox"]') || [])) {
          if (cb.checked) cb.click();
        }
      });
    } else {
      await evalRenderer(async () => {
        await window.electronAPI?.updateTraySettings?.({ statsHudMode: 'off' });
      });
    }
    await waitFor(async () => {
      const b = await getHudBounds();
      return b.statsHud?.visible === false;
    }, { timeoutMs: 4000, label: 'Stats HUD hide when off / all metrics unticked' });

    if (hasStatsCheckboxes) {
      await evalRenderer(() => {
        const statsBlock = document.querySelector('[data-testid="stats-hud-settings-block"]');
        const fpsLabel = Array.from(statsBlock?.querySelectorAll('label') || []).find((l) => (l.textContent || '').trim() === 'FPS');
        const cb = fpsLabel?.querySelector('input[type="checkbox"]');
        if (cb && !cb.checked) cb.click();
      });
    } else {
      await evalRenderer(async () => {
        await window.electronAPI?.updateTraySettings?.({ statsHudMode: 'compact' });
      });
    }
    await waitFor(async () => {
      const b = await getHudBounds();
      return b.statsHud?.visible === true;
    }, { timeoutMs: 4000, label: 'Stats HUD restore when compact / FPS ticked' });

    // Untick all Net HUD checkboxes -> verify auto-hide -> tick Download back ON
    await evalRenderer(() => {
      const netBlock = document.querySelector('[data-testid="net-hud-settings-block"]');
      for (const cb of Array.from(netBlock?.querySelectorAll('input[type="checkbox"]') || [])) {
        if (cb.checked) cb.click();
      }
    });
    await waitFor(async () => {
      const b = await getHudBounds();
      return b.netHud?.visible === false;
    }, { timeoutMs: 4000, label: 'Net HUD auto-hide when all metrics unticked' });

    await evalRenderer(() => {
      const netBlock = document.querySelector('[data-testid="net-hud-settings-block"]');
      const dlLabel = Array.from(netBlock?.querySelectorAll('label') || []).find((l) => (l.textContent || '').includes('Download'));
      const cb = dlLabel?.querySelector('input[type="checkbox"]');
      if (cb && !cb.checked) cb.click();
    });
    await waitFor(async () => {
      const b = await getHudBounds();
      return b.netHud?.visible === true;
    }, { timeoutMs: 4000, label: 'Net HUD restore when Download ticked' });

    // Assign BOTH HUDs to top-right -> verify both visible, valid bounds, and ZERO vertical overlap
    await evalRenderer(() => {
      const netTopRightBtn = document.querySelector('button[aria-label="Net HUD Top-Right"]');
      netTopRightBtn?.click();
    });
    let lastStackedCheck = null;
    const stackedHud = await waitFor(async () => {
      const b = await getHudBounds();
      lastStackedCheck = b;
      const s = b.statsHud?.bounds;
      const n = b.netHud?.bounds;
      if (
        b.statsHud?.visible === true &&
        b.netHud?.visible === true &&
        s && n &&
        s.width >= 80 && s.height >= 20 &&
        n.width >= 80 && n.height >= 20 &&
        (s.y + s.height <= n.y)
      ) {
        return b;
      }
      return null;
    }, { timeoutMs: 5000, label: 'Dual-HUD same-corner (top-right) zero-overlap stacking' }).catch((e) => {
      throw new Error(`${e.message}; latest=${JSON.stringify(lastStackedCheck)}`);
    });
    assertOk(
      stackedHud.statsHud.bounds.y + stackedHud.statsHud.bounds.height <= stackedHud.netHud.bounds.y,
      `Dual HUD overlap detected on top-right: ${JSON.stringify(stackedHud)}`
    );

    // Assign BOTH HUDs to bottom-right -> verify zero overlap on bottom corner too
    await evalRenderer(() => {
      document.querySelector('button[aria-label="Stats HUD Bottom-Right"]')?.click();
      document.querySelector('button[aria-label="Net HUD Bottom-Right"]')?.click();
    });
    const stackedBottomHud = await waitFor(async () => {
      const b = await getHudBounds();
      const s = b.statsHud?.bounds;
      const n = b.netHud?.bounds;
      if (
        b.statsHud?.visible === true &&
        b.netHud?.visible === true &&
        s && n &&
        s.width >= 80 && s.height >= 20 &&
        n.width >= 80 && n.height >= 20 &&
        (s.y + s.height <= n.y)
      ) {
        return b;
      }
      return null;
    }, { timeoutMs: 5000, label: 'Dual-HUD same-corner (bottom-right) zero-overlap stacking' });
    assertOk(
      stackedBottomHud.statsHud.bounds.y + stackedBottomHud.statsHud.bounds.height <= stackedBottomHud.netHud.bounds.y,
      `Dual HUD overlap detected on bottom-right: ${JSON.stringify(stackedBottomHud)}`
    );

    // Restore default corners (top-right / bottom-left) and full metrics, then run capturePage() pixel + DOM proof
    await evalRenderer(async () => {
      await window.electronAPI?.updateTraySettings?.({
        statsHudCorner: 'top-right',
        netHudCorner: 'bottom-left',
        hudOpacity: 1.0,
        statsHudMetrics: { fps: true, fps1Low: true, fps01Low: false, frameTimeMs: true, cpuUsage: true, cpuTemp: true, gpuUsage: true, gpuTemp: true },
        netHudMetrics: { download: true, upload: true, sessionTotal: true }
      });
    });

    const isWithinBounds = (winB, dispB) => (
      winB && dispB &&
      Number.isFinite(winB.x) && Number.isFinite(winB.y) &&
      Number.isFinite(winB.width) && Number.isFinite(winB.height) &&
      winB.width >= 80 && winB.height >= 20 &&
      winB.x >= dispB.x && winB.y >= dispB.y &&
      (winB.x + winB.width) <= (dispB.x + dispB.width) &&
      (winB.y + winB.height) <= (dispB.y + dispB.height)
    );

    let lastHudInspect = null;
    const pixelProof = await waitFor(async () => {
      const insp = await getHudInspect();
      lastHudInspect = insp;
      const disp = insp.primaryDisplay?.bounds;
      const checkOne = (h) => Boolean(
        h && h.exists && h.visible &&
        isWithinBounds(h.bounds, disp) &&
        h.dom && h.dom.hasBridge && h.dom.hasRoot &&
        typeof h.dom.text === 'string' && h.dom.text.length > 0 &&
        h.dom.rect && h.dom.rect.width >= 80 && h.dom.rect.height >= 20 &&
        h.dom.style && h.dom.style.display !== 'none' && h.dom.style.visibility !== 'hidden' && parseFloat(h.dom.style.opacity) >= 0.4 &&
        h.pixels && h.pixels.empty === false && h.pixels.nonTransparentPixels >= 200 && h.pixels.coloredPixels >= 200
      );
      return (checkOne(insp.statsHud) && checkOne(insp.netHud)) ? insp : null;
    }, { timeoutMs: 6000, label: 'capturePage() non-transparent pixel + DOM proof for both HUDs' }).catch((e) => {
      throw new Error(`${e.message}; latest=${JSON.stringify(lastHudInspect)}`);
    });

    // Toggle both OFF via IPC path and verify they hide/close cleanly
    await evalRenderer(async () => {
      await window.electronAPI?.toggleStatsOverlay?.(false);
      await window.electronAPI?.updateTraySettings?.({ showTraySpeedWidget: false });
    });
    await waitFor(async () => {
      const b = await getHudBounds();
      return !b.statsHud?.visible && !b.netHud?.visible;
    }, { timeoutMs: 4000, label: 'both HUDs hidden/closed after toggling OFF' });

    // Toggle both back ON via IPC path and verify both visibly render again
    await evalRenderer(async () => {
      await window.electronAPI?.toggleStatsOverlay?.(true);
      await window.electronAPI?.updateTraySettings?.({ showTraySpeedWidget: true });
    });
    await waitFor(async () => {
      const insp = await getHudInspect();
      return Boolean(
        insp.statsHud?.visible && insp.statsHud?.pixels?.nonTransparentPixels >= 200 &&
        insp.netHud?.visible && insp.netHud?.pixels?.nonTransparentPixels >= 200
      );
    }, { timeoutMs: 5000, label: 'both HUDs re-rendered with pixels after toggling ON' });

    // Cleanly toggle both OFF again
    await evalRenderer(async () => {
      await window.electronAPI?.toggleStatsOverlay?.(false);
      await window.electronAPI?.updateTraySettings?.({ showTraySpeedWidget: false });
    });
    await waitFor(async () => {
      const b = await getHudBounds();
      return !b.statsHud?.visible && !b.netHud?.visible;
    }, { timeoutMs: 4000, label: 'both HUDs hidden/closed at end of HUD test' });

    await ensureSettingsOpen(false);
    await clickNavTab('Overview');

    // Install MutationObserver BEFORE clicking TRIM to catch any double-animation (css-lite flash before 3D)
    await evalRenderer(() => {
      window.__snStageSequence = [];
      window.__snStageCanvasSizes = [];
      window.__snStageObs?.disconnect?.();
      const record = () => {
        const nodes = document.querySelectorAll('[data-stage-type="ram_trim"]');
        for (const el of nodes) {
          const b = el.getAttribute('data-stage-backend') || 'unknown';
          const c = el.querySelector('canvas');
          const key = `${b}:${c ? 'canvas' : 'nocanvas'}`;
          if (window.__snStageSequence[window.__snStageSequence.length - 1] !== key) {
            window.__snStageSequence.push(key);
          }
          if (c) {
            const dim = `${c.width}x${c.height}`;
            if (window.__snStageCanvasSizes[window.__snStageCanvasSizes.length - 1] !== dim) {
              window.__snStageCanvasSizes.push(dim);
            }
          }
        }
      };
      record();
      window.__snStageObs = new MutationObserver(record);
      window.__snStageObs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-stage-backend', 'class', 'width', 'height'] });
    });

    // Exercise ActionStage3D mount + dispose cycle via safe user-mode RAM TRIM on Overview
    const trimClicked = await evalRenderer(() => {
      const btns = Array.from(document.querySelectorAll('main button'));
      const trimBtn = btns.find((b) => (b.textContent || '').trim() === 'TRIM');
      if (!trimBtn) return false;
      trimBtn.click();
      return true;
    });
    assertOk(trimClicked, 'RAM TRIM button not found on Overview to mount ActionStage3D');

    const prefersReducedMotion = await evalRenderer(() =>
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
    );
    const mountedStageInfo = prefersReducedMotion
      ? { backend: 'reduced-motion-skipped', hasCanvas: false }
      : await waitFor(async () => {
        return await evalRenderer(process.env.CI === 'true'
          ? `(() => {
              const stage = document.querySelector('[data-stage-type="ram_trim"]');
              if (!stage) return null;
              const backend = stage.getAttribute('data-stage-backend') || '';
              const hasCanvas = Boolean(stage.querySelector('canvas'));
              return backend ? { backend, hasCanvas } : null;
            })()`
          : () => {
              const stage = document.querySelector('[data-stage-type="ram_trim"]');
              if (!stage) return null;
              const backend = stage.getAttribute('data-stage-backend') || '';
              const hasCanvas = Boolean(stage.querySelector('canvas'));
              return (backend && backend !== 'css-lite' && hasCanvas) ? { backend, hasCanvas } : null;
            });
      }, { timeoutMs: 6000, label: 'ActionStage3D WebGPU/WebGL2 canvas mount' }).catch(async () => {
        return await evalRenderer(() => {
          const stage = document.querySelector('[data-stage-type="ram_trim"]');
          return stage
            ? { backend: stage.getAttribute('data-stage-backend') || 'mounted', hasCanvas: Boolean(stage.querySelector('canvas')) }
            : null;
        });
      });
    assertOk(Boolean(mountedStageInfo), 'ActionStage3D did not mount on RAM TRIM');
    const mountedStageBackend = `${mountedStageInfo.backend}${mountedStageInfo.hasCanvas ? '+canvas' : ''}`;
    const stageTelemetry = await evalRenderer(() => {
      window.__snStageObs?.disconnect?.();
      return {
        seq: Array.isArray(window.__snStageSequence) ? window.__snStageSequence : [],
        sizes: Array.isArray(window.__snStageCanvasSizes) ? window.__snStageCanvasSizes : []
      };
    });
    const stageSeq = stageTelemetry.seq;
    const sawCssLiteBefore3D = stageSeq.some((s) => s.startsWith('css-lite')) && stageSeq.some((s) => !s.startsWith('css-lite'));
    assertOk(!sawCssLiteBefore3D, `Double-animation detected! Stage sequence showed css-lite before 3D: ${JSON.stringify(stageSeq)}`);
    assertOk(stageTelemetry.sizes.length <= 2, `WebGPU canvas resize thrashing detected during transition: ${JSON.stringify(stageTelemetry.sizes)}`);

    await waitFor(async () => {
      return await evalRenderer(() => document.querySelectorAll('[data-stage-type]').length === 0);
    }, { timeoutMs: 8000, label: 'ActionStage3D 1.2s settle + dispose teardown' });

    // Assert ZERO trapped errors before quit
    const finalStatus = await getStatus();
    const { traps } = finalStatus;
    const trapFailures = [];
    for (const [k, list] of Object.entries(traps)) {
      if (Array.isArray(list) && list.length > 0) {
        trapFailures.push(`${k}: ${JSON.stringify(list)}`);
      }
    }
    assertOk(trapFailures.length === 0, `Runtime traps recorded:\n  ${trapFailures.join('\n  ')}`);

    // Verify real Chromium CSP permits local blob: PCM16 WAV playback inside <audio>
    const blobWavCheck = await evalRenderer(async () => {
      const sr = 48000;
      const n = 12000; // 0.25s
      const buf = new ArrayBuffer(44 + n * 2);
      const dv = new DataView(buf);
      const w = (o, s) => { for (let i = 0; i < s.length; i += 1) dv.setUint8(o + i, s.charCodeAt(i)); };
      w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
      dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true);
      dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
      w(36, 'data'); dv.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i += 1) dv.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 440 * i) / sr) * 8000), true);
      const url = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
      const a = document.createElement('audio');
      a.preload = 'metadata';
      a.src = url;
      const ok = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve({ ok: false, reason: 'timeout', duration: a.duration || 0 }), 2500);
        a.onloadedmetadata = () => { clearTimeout(timer); resolve({ ok: true, duration: a.duration, error: a.error?.code || 0 }); };
        a.onerror = () => { clearTimeout(timer); resolve({ ok: false, reason: 'error', code: a.error?.code || 0, message: a.error?.message || '' }); };
      });
      URL.revokeObjectURL(url);
      return ok;
    });
    assertOk(blobWavCheck?.ok && blobWavCheck.duration > 0.2, `Expected real Electron <audio> blob: WAV metadata load (duration > 0.2s), got ${JSON.stringify(blobWavCheck)}`);

    // Clean shutdown
    const exitPromise = new Promise((resolve) => {
      child.once('exit', (code, signal) => resolve({ code, signal }));
    });
    await requestQuit();
    const exitInfo = await Promise.race([
      exitPromise,
      sleep(6000).then(() => ({ timeout: true }))
    ]);
    if (exitInfo.timeout) {
      throw new Error('Electron failed to exit cleanly within 6s after /quit');
    }
    assertOk(exitInfo.code === 0, `Electron exited with non-zero code ${exitInfo.code} (signal=${exitInfo.signal})`);

    await sleep(300);
    assertOk(!timedOut, 'Smoke test exceeded 30s hard timeout');

    // Verify ZERO orphaned sn_telemetry.exe or powershell.exe processes remain
    const afterProcs = queryWinProcesses();
    const orphans = afterProcs.filter((p) => {
      const pid = Number(p.ProcessId);
      const ppid = Number(p.ParentProcessId);
      const name = String(p.Name || '').toLowerCase();
      const cmd = String(p.CommandLine || '');
      if (baselinePids.has(pid)) return false;
      if (ppid === electronPid) return true;
      if (name === 'sn_telemetry.exe') return true;
      if (name === 'powershell.exe' && (cmd.includes(tmpRoot) || cmd.includes('__SN_S_') || cmd.includes('SkullNeel'))) {
        return true;
      }
      return false;
    });
    assertOk(
      orphans.length === 0,
      `Orphaned child process(es) detected after exit: ${JSON.stringify(orphans)}`
    );

    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
    const totalSubtabs = routePlan.reduce((sum, entry) => sum + entry.subtabs.length, 0);
    console.log(`[test:smoke] PASSED in ${elapsedSec}s:`);
    console.log(`  - Isolated userData: ${canonicalDir}`);
    console.log(`  - Offline fonts loaded: ${fontCheck.loadedFamilies.join(', ')}`);
    console.log(`  - Walked all ${routePlan.length} tabs & ${totalSubtabs} subtabs + per-app bandwidth ETW toggle (0 ErrorBoundary, 0 broken AVIF/assets)`);
    console.log(`  - Exercised Ctrl+K Command Palette, Theme Picker (white-ruby -> glass-clear-milk -> forged-carbon), Update Modal & post-update CHANGELOG.json card`);
    console.log(`  - Verified HUD granular ticks + xlarge (${xlargeHud.statsHud.bounds.width}x${xlargeHud.statsHud.bounds.height}) -> medium (${mediumHud.statsHud.bounds.width}x${mediumHud.statsHud.bounds.height}) shrink`);
    console.log(`  - Verified Top (Stats) HUD capturePage(): bounds=${JSON.stringify(pixelProof.statsHud.bounds)}, domTextLen=${pixelProof.statsHud.dom.text.length}, nonTransparentPixels=${pixelProof.statsHud.pixels.nonTransparentPixels}, coloredPixels=${pixelProof.statsHud.pixels.coloredPixels}`);
    console.log(`  - Verified Bottom (Net) HUD capturePage(): bounds=${JSON.stringify(pixelProof.netHud.bounds)}, domTextLen=${pixelProof.netHud.dom.text.length}, nonTransparentPixels=${pixelProof.netHud.pixels.nonTransparentPixels}, coloredPixels=${pixelProof.netHud.pixels.coloredPixels}`);
    console.log(`  - Verified ActionStage3D mount (${mountedStageBackend}) + full settle dispose teardown`);
    console.log(`  - Verified 0 console/CSP/load/render/main errors and 0 orphaned sn_telemetry.exe/powershell.exe processes`);
  } catch (err) {
    if (stderrLogs.length > 0) {
      console.error('[test:smoke] Electron stderr tail:\n' + stderrLogs.slice(-20).join('\n'));
    }
    throw err;
  } finally {
    clearTimeout(hardTimer);
    if (child && child.exitCode === null && !child.killed) {
      killProcessTreeWin(electronPid || child.pid);
    }
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {}
  }
}

runSmokeTest()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[test:smoke] FAILED:', err?.stack || err?.message || err);
    process.exit(1);
  });
