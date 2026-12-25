const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawnSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const telemetryService = require(path.join(REPO_ROOT, 'electron', 'engines', 'telemetry-service.js'));

const IGNORED_DIRS = new Set(['node_modules', 'dist', 'release', '.git', '.playwright-cli', '.aistudio']);
const BINARY_EXTS = new Set([
  '.png', '.ico', '.avif', '.exe', '.dll', '.pdb', '.woff', '.woff2', '.ttf', '.eot', '.zip', '.7z', '.bin'
]);

const EXPECTED_42_ICONS = [
  'overview',
  'cleaner',
  'general',
  'system',
  'browser',
  'storage',
  'largefiles',
  'duplicates',
  'shortcuts',
  'optimizer',
  'ram',
  'startup',
  'services',
  'debloaters',
  'gaming',
  'apps',
  'uninstaller',
  'winget',
  'scheduler',
  'network',
  'sockets',
  'repair',
  'wifi',
  'speedtest',
  'security',
  'dns',
  'checkpoints',
  'ledger_rollback',
  'diag_export',
  'suite_update',
  'cpu_chip',
  'gpu_card',
  'motherboard',
  'chassis_power',
  'health_score',
  'rig_studio_3d',
  'smart_drive',
  'triage_scorer',
  'semantic_match',
  'extensions',
  'crash_doctor',
  'settings'
];
const EXPECTED_30_ICONS = EXPECTED_42_ICONS;
const EXPECTED_17_ICONS = EXPECTED_42_ICONS;

const REQUIRED_PRIVILEGED_VALIDATED_CHANNELS = [
  'tools:deleteFilePermanently',
  'cleaner:cleanTarget',
  'cleaner:closeConflictingApps',
  'tools:uninstallApplication',
  'tools:closeApplicationProcesses',
  'tools:runNativeUninstaller',
  'tools:deleteApplicationLeftovers',
  'tools:cleanEmptyDirsAndBrokenShortcuts',
  'dns:setDns',
  'dns:revertToDefaultDns',
  'network:killProcess',
  'network:blockProcess',
  'network:unblockProcess',
  'network:restartAdapter',
  'system:createRestorePoint',
  'optimizer:removeStartupProgram',
  'optimizer:setServiceMode',
  'optimizer:setDebloaterTweak',
  'optimizer:setGamingUltraMode',
  'scheduler:create',
  'ledger:revertLedgerEntry',
  'tools:updateWingetPackage',
  'tools:getPackageReleaseNotesUrl',
  'tools:openExternalUrl',
  'tools:revealWifiKey',
  'diagnostics:buildReport',
  'diagnostics:exportReport',
  'updater:check',
  'updater:download',
  'updater:launchVerifiedInstaller',
  'updater:oneClickUpdate',
  'tools:showItemInFolder'
];

const PRIVILEGED_CHANNEL_NAME_RE = /(delete|cleanTarget|closeConflicting|uninstallApplication|runNativeUninstaller|closeApplication|killProcess|blockProcess|unblockProcess|restartAdapter|setDns|revertToDefaultDns|createRestorePoint|removeStartup|setServiceMode|setDebloater|setGamingUltraMode|scheduler:create|revertLedgerEntry|updateWingetPackage|revealWifiKey|showItemInFolder|openExternalUrl|getPackageReleaseNotesUrl|launchVerifiedInstaller|diagnostics:|updater:(?:check|download|oneClickUpdate))/i;

const SECRET_RULES = [
  { id: 'github-classic-pat', regex: new RegExp('gh' + '[pousr]_[A-Za-z0-9]{20,}') },
  { id: 'github-fine-pat', regex: new RegExp('github' + '_pat_[A-Za-z0-9_]{20,}') },
  { id: 'aws-access-key', regex: new RegExp('AK' + 'IA[0-9A-Z]{16}') },
  { id: 'google-api-key', regex: new RegExp('AI' + 'za[0-9A-Za-z\\-_]{35}') },
  { id: 'slack-token', regex: new RegExp('xo' + 'x[baprs]-[A-Za-z0-9-]{10,}') },
  { id: 'stripe-openai-key', regex: new RegExp('(?:sk' + '_live_|sk' + '-proj-)[A-Za-z0-9_-]{16,}') },
  { id: 'npm-token', regex: new RegExp('np' + 'm_[A-Za-z0-9]{20,}') },
  { id: 'private-key-pem', regex: new RegExp('-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE ' + 'KEY-----') }
];

function toPosixRel(rootDir, fullPath) {
  return path.relative(rootDir, fullPath).replace(/\\/g, '/');
}

function walkRepoFiles(startDir, rootDir, filterFn = null, out = []) {
  if (!fs.existsSync(startDir)) return out;
  for (const ent of fs.readdirSync(startDir, { withFileTypes: true })) {
    if (ent.isDirectory()) {
      if (IGNORED_DIRS.has(ent.name)) continue;
      walkRepoFiles(path.join(startDir, ent.name), rootDir, filterFn, out);
    } else if (ent.isFile()) {
      const full = path.join(startDir, ent.name);
      const rel = toPosixRel(rootDir, full);
      if (!filterFn || filterFn(full, rel, ent.name)) {
        out.push({ full, rel, name: ent.name });
      }
    }
  }
  return out;
}

function checkJsSyntax(rootDir = REPO_ROOT) {
  const dirsToCheck = ['electron', 'scripts', 'tests'];
  const targets = [];
  for (const dirName of dirsToCheck) {
    walkRepoFiles(
      path.join(rootDir, dirName),
      rootDir,
      (_full, _rel, name) => name.endsWith('.js') || name.endsWith('.mjs'),
      targets
    );
  }
  const srcTargets = walkRepoFiles(
    path.join(rootDir, 'src'),
    rootDir,
    (_full, _rel, name) => name.endsWith('.js') || name.endsWith('.mjs')
  ).map(t => ({ ...t, isEsmJs: t.name.endsWith('.js') }));

  // Also include root .js/.mjs files such as vite.config.mjs
  for (const ent of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (ent.isFile() && (ent.name.endsWith('.js') || ent.name.endsWith('.mjs'))) {
      targets.push({ full: path.join(rootDir, ent.name), rel: ent.name, name: ent.name });
    }
  }

  const allTargets = [...targets, ...srcTargets];
  const failures = [];
  for (const file of allTargets) {
    try {
      if (file.isEsmJs) {
        execFileSync(process.execPath, ['--input-type=module', '--check'], {
          input: fs.readFileSync(file.full, 'utf8'),
          stdio: ['pipe', 'pipe', 'pipe'],
          timeout: 15000
        });
      } else {
        execFileSync(process.execPath, ['--check', file.full], {
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 15000
        });
      }
    } catch (err) {
      failures.push({
        file: file.rel,
        error: (err.stderr ? err.stderr.toString('utf8') : err.message).trim()
      });
    }
  }

  return {
    ok: failures.length === 0 && allTargets.length > 0,
    checkedCount: allTargets.length,
    failures
  };
}

function checkPowerShellAst(rootDir = REPO_ROOT) {
  const psFiles = walkRepoFiles(
    rootDir,
    rootDir,
    (_full, _rel, name) => name.toLowerCase().endsWith('.ps1')
  );

  if (psFiles.length === 0) {
    return { ok: true, checkedCount: 0, failures: [] };
  }

  const pathsB64 = Buffer.from(JSON.stringify(psFiles.map(f => f.full)), 'utf8').toString('base64');
  const script = [
    "$ErrorActionPreference = 'Stop'",
    `$paths = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${pathsB64}')) | ConvertFrom-Json`,
    '$results = @()',
    'foreach ($p in $paths) {',
    '  $errs = $null',
    '  [void][System.Management.Automation.Language.Parser]::ParseFile($p, [ref]$null, [ref]$errs)',
    '  $errMsgs = @()',
    '  if ($errs -and $errs.Count -gt 0) {',
    '    foreach ($e in $errs) { $errMsgs += "$($e.Extent.StartLineNumber): $($e.Message)" }',
    '  }',
    '  $results += [PSCustomObject]@{ Path = $p; Errors = $errMsgs }',
    '}',
    '$results | ConvertTo-Json -Depth 4 -Compress'
  ].join('\n');

  const candidates = process.platform === 'win32' ? ['powershell.exe', 'pwsh'] : ['pwsh', 'powershell.exe'];
  let raw = null;
  let lastErr = null;
  for (const bin of candidates) {
    try {
      raw = execFileSync(
        bin,
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000 }
      );
      lastErr = null;
      break;
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        lastErr = err;
        continue;
      }
      throw err;
    }
  }

  if (raw === null && lastErr) {
    return { ok: true, checkedCount: 0, skipped: true, skipReason: 'PowerShell not available on this host', failures: [] };
  }

  let parsed = JSON.parse((raw || '').trim() || '[]');
  if (!Array.isArray(parsed)) parsed = [parsed];

  const failures = [];
  for (const item of parsed) {
    if (Array.isArray(item.Errors) && item.Errors.length > 0) {
      failures.push({
        file: toPosixRel(rootDir, item.Path),
        errors: item.Errors
      });
    }
  }

  return {
    ok: failures.length === 0,
    checkedCount: psFiles.length,
    failures
  };
}

function extractBalancedParenBlock(source, openParenIdx) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let i = openParenIdx; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1] || '';

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inSingle || inDouble || inTemplate) {
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (inSingle && ch === "'") inSingle = false;
      else if (inDouble && ch === '"') inDouble = false;
      else if (inTemplate && ch === '`') inTemplate = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === "'") { inSingle = true; continue; }
    if (ch === '"') { inDouble = true; continue; }
    if (ch === '`') { inTemplate = true; continue; }

    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) {
        return source.slice(openParenIdx, i + 1);
      }
    }
  }
  return source.slice(openParenIdx);
}

function checkBrowserWindowSecurity(rootDir = REPO_ROOT) {
  const electronFiles = walkRepoFiles(
    path.join(rootDir, 'electron'),
    rootDir,
    (_full, _rel, name) => name.endsWith('.js') || name.endsWith('.mjs')
  );

  const violations = [];
  let windowCount = 0;

  for (const file of electronFiles) {
    const text = fs.readFileSync(file.full, 'utf8');

    // Global anti-weakening scan across electron/
    const forbidden = [
      { label: 'contextIsolation: false', re: /contextIsolation\s*:\s*false/i },
      { label: 'nodeIntegration: true', re: /nodeIntegration\s*:\s*true/i },
      { label: 'sandbox: false', re: /sandbox\s*:\s*false/i },
      { label: 'webSecurity: false', re: /webSecurity\s*:\s*false/i },
      { label: 'allowRunningInsecureContent: true', re: /allowRunningInsecureContent\s*:\s*true/i }
    ];
    for (const rule of forbidden) {
      if (rule.re.test(text)) {
        violations.push(`${file.rel}: forbidden webPreferences setting (${rule.label})`);
      }
    }

    const ctorRe = /new\s+(?:BrowserWindow|WinCtor)\s*\(/g;
    let m;
    while ((m = ctorRe.exec(text)) !== null) {
      windowCount++;
      const openIdx = text.indexOf('(', m.index);
      const block = extractBalancedParenBlock(text, openIdx);
      const lineNum = text.slice(0, m.index).split(/\r?\n/).length;

      if (!/webPreferences\s*:/.test(block)) {
        violations.push(`${file.rel}:${lineNum} BrowserWindow missing webPreferences`);
        continue;
      }
      if (!/contextIsolation\s*:\s*true/.test(block)) {
        violations.push(`${file.rel}:${lineNum} BrowserWindow missing contextIsolation: true`);
      }
      if (!/nodeIntegration\s*:\s*false/.test(block)) {
        violations.push(`${file.rel}:${lineNum} BrowserWindow missing nodeIntegration: false`);
      }
      if (!/sandbox\s*:\s*true/.test(block)) {
        violations.push(`${file.rel}:${lineNum} BrowserWindow missing sandbox: true`);
      }
    }
  }

  if (windowCount === 0) {
    violations.push('No BrowserWindow instantiations found in electron/');
  }

  for (const rel of ['electron/main.js', 'electron/hud-layout.js']) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full, 'utf8');
    if (!/setWindowOpenHandler\s*\(/.test(text)) {
      violations.push(`${rel} must enforce webContents.setWindowOpenHandler deny policy`);
    }
    if (!/will-navigate/.test(text)) {
      violations.push(`${rel} must enforce webContents will-navigate origin containment`);
    }
  }

  return {
    ok: violations.length === 0,
    windowCount,
    violations
  };
}

function extractChannels(text, regex) {
  const out = [];
  let m;
  while ((m = regex.exec(text)) !== null) {
    out.push(m[1]);
  }
  return out;
}

function findDuplicates(arr) {
  const seen = new Set();
  const dupes = [];
  for (const item of arr) {
    if (seen.has(item)) dupes.push(item);
    seen.add(item);
  }
  return dupes;
}

function checkIpcParityAndValidators(rootDir = REPO_ROOT) {
  const mainJs = fs.readFileSync(path.join(rootDir, 'electron', 'main.js'), 'utf8');
  const extendedRoutesPath = path.join(rootDir, 'electron', 'ipc-extended-routes.js');
  const extendedRoutesJs = fs.existsSync(extendedRoutesPath) ? fs.readFileSync(extendedRoutesPath, 'utf8') : '';
  const allMainIpcJs = extendedRoutesJs ? `${mainJs}\n${extendedRoutesJs}` : mainJs;
  const preloadJs = fs.readFileSync(path.join(rootDir, 'electron', 'preload.js'), 'utf8');
  const hudPreloadJs = fs.readFileSync(path.join(rootDir, 'electron', 'hud-preload.js'), 'utf8');
  const hudLayoutJs = fs.readFileSync(path.join(rootDir, 'electron', 'hud-layout.js'), 'utf8');
  const overlayJs = fs.readFileSync(path.join(rootDir, 'electron', 'overlay.js'), 'utf8');
  const trayJs = fs.readFileSync(path.join(rootDir, 'electron', 'tray.js'), 'utf8');
  const ipcValidator = require(path.join(rootDir, 'electron', 'ipc-validator.js'));

  const violations = [];

  const mainHandles = extractChannels(allMainIpcJs, /ipcMain\.handle\(\s*['"]([^'"]+)['"]/g);
  const mainOns = extractChannels(allMainIpcJs, /ipcMain\.on\(\s*['"]([^'"]+)['"]/g);
  const hudOns = extractChannels(hudLayoutJs, /ipc\.on\(\s*['"]([^'"]+)['"]/g);

  const preloadInvokes = extractChannels(preloadJs, /ipcRenderer\.invoke\(\s*['"]([^'"]+)['"]/g);
  const preloadSends = extractChannels(preloadJs, /ipcRenderer\.send\(\s*['"]([^'"]+)['"]/g);
  const preloadListeners = extractChannels(preloadJs, /ipcRenderer\.on\(\s*['"]([^'"]+)['"]/g);

  const hudSends = extractChannels(hudPreloadJs, /ipcRenderer\.send\(\s*['"]([^'"]+)['"]/g);
  const hudListeners = extractChannels(hudPreloadJs, /ipcRenderer\.on\(\s*['"]([^'"]+)['"]/g);

  for (const [label, list] of [
    ['ipcMain.handle', mainHandles],
    ['ipcMain.on', mainOns],
    ['preload invoke', preloadInvokes],
    ['preload send', preloadSends],
    ['preload on', preloadListeners]
  ]) {
    const dupes = findDuplicates(list);
    if (dupes.length > 0) {
      violations.push(`Duplicate ${label} registrations: ${dupes.join(', ')}`);
    }
  }

  const mainHandleSet = new Set(mainHandles);
  const preloadInvokeSet = new Set(preloadInvokes);
  const mainOnSet = new Set(mainOns);
  const preloadSendSet = new Set(preloadSends);
  const hudOnSet = new Set(hudOns);

  for (const ch of preloadInvokes) {
    if (!mainHandleSet.has(ch)) violations.push(`preload.js invoke "${ch}" missing ipcMain.handle in main.js`);
  }
  for (const ch of mainHandles) {
    if (!preloadInvokeSet.has(ch)) violations.push(`main.js ipcMain.handle "${ch}" unused in preload.js`);
  }
  for (const ch of preloadSends) {
    if (!mainOnSet.has(ch)) violations.push(`preload.js send "${ch}" missing ipcMain.on in main.js`);
  }
  for (const ch of mainOns) {
    if (!preloadSendSet.has(ch)) violations.push(`main.js ipcMain.on "${ch}" unused in preload.js`);
  }
  for (const ch of hudSends) {
    if (!hudOnSet.has(ch) && !mainOnSet.has(ch)) {
      violations.push(`hud-preload.js send "${ch}" missing ipc listener in hud-layout.js/main.js`);
    }
  }

  const electronCombined = [allMainIpcJs, hudLayoutJs, overlayJs, trayJs].join('\n');
  for (const ch of preloadListeners) {
    if (!electronCombined.includes(`'${ch}'`) && !electronCombined.includes(`"${ch}"`)) {
      violations.push(`preload.js listener "${ch}" has no matching webContents.send in electron/`);
    }
  }
  for (const ch of hudListeners) {
    if (!electronCombined.includes(`'${ch}'`) && !electronCombined.includes(`"${ch}"`)) {
      violations.push(`hud-preload.js listener "${ch}" has no matching sender in electron/`);
    }
  }

  // Verify ipc-validator.js coverage on every destructive/privileged handler
  const validatorKeys = Object.keys(ipcValidator.CHANNEL_VALIDATORS || {});
  for (const ch of REQUIRED_PRIVILEGED_VALIDATED_CHANNELS) {
    if (typeof ipcValidator.CHANNEL_VALIDATORS?.[ch] !== 'function') {
      violations.push(`Missing ipc-validator.js CHANNEL_VALIDATORS entry for "${ch}"`);
    }
    const escaped = ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const guardRe = new RegExp(`ipcMain\\.handle\\(\\s*['"]${escaped}['"]\\s*,\\s*ipcValidator\\.guard\\(\\s*['"]${escaped}['"]`);
    if (!guardRe.test(allMainIpcJs)) {
      violations.push(`Channel "${ch}" must be wrapped in ipcValidator.guard('${ch}', ...) in electron/main.js`);
    }
  }

  for (const ch of validatorKeys) {
    const escaped = ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const guardRe = new RegExp(`ipcMain\\.handle\\(\\s*['"]${escaped}['"]\\s*,\\s*ipcValidator\\.guard\\(\\s*['"]${escaped}['"]`);
    if (!guardRe.test(allMainIpcJs)) {
      violations.push(`Registered validator "${ch}" is not wired via ipcValidator.guard in electron/main.js`);
    }
  }

  // Also check any handler whose name implies destructive/privileged input is either parameterless or guarded
  for (const ch of mainHandles) {
    if (!PRIVILEGED_CHANNEL_NAME_RE.test(ch)) continue;
    if (validatorKeys.includes(ch)) continue;
    const escaped = ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const handlerMatch = allMainIpcJs.match(new RegExp(`ipcMain\\.handle\\(\\s*['"]${escaped}['"]\\s*,\\s*(?:async\\s*)?\\(([^)]*)\\)`));
    if (handlerMatch) {
      const params = handlerMatch[1].split(',').map(s => s.trim()).filter(Boolean);
      if (params.length > 1) {
        violations.push(`Privileged IPC handler "${ch}" accepts arguments (${params.join(', ')}) without ipcValidator.guard`);
      }
    }
  }

  return {
    ok: violations.length === 0,
    invokeCount: preloadInvokes.length,
    sendCount: preloadSends.length + hudSends.length,
    eventCount: preloadListeners.length + hudListeners.length,
    guardedCount: validatorKeys.length,
    violations
  };
}

function validateHtmlSurfaceCsp(filePath, relName, violations) {
  if (!fs.existsSync(filePath)) {
    violations.push(`Missing HTML surface: ${relName}`);
    return;
  }
  const html = fs.readFileSync(filePath, 'utf8');

  if (/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(html)) {
    violations.push(`${relName} references external Google Fonts CDN`);
  }

  const cspMatch = html.match(/http-equiv=["']Content-Security-Policy["'][^>]*content="([^"]+)"/i);
  if (!cspMatch) {
    violations.push(`${relName} is missing Content-Security-Policy meta tag`);
  } else {
    const csp = cspMatch[1];
    const getDir = (name) => {
      const m = csp.match(new RegExp(`${name}\\s+([^;]+)`, 'i'));
      return m ? m[1] : '';
    };
    const scriptSrc = getDir('script-src');
    const styleSrc = getDir('style-src');
    const fontSrc = getDir('font-src');

    if (!scriptSrc) violations.push(`${relName} CSP missing script-src directive`);
    if (/'unsafe-inline'/i.test(scriptSrc)) violations.push(`${relName} CSP script-src must not contain 'unsafe-inline'`);
    if (/'unsafe-eval'/i.test(scriptSrc)) violations.push(`${relName} CSP script-src must not contain 'unsafe-eval'`);
    if (/\bhttps?:/i.test(scriptSrc)) violations.push(`${relName} CSP script-src must not allow http:/https:`);
    if (!styleSrc) violations.push(`${relName} CSP missing style-src directive`);
    if (/\bhttps?:/i.test(styleSrc)) violations.push(`${relName} CSP style-src must not allow external http:/https:`);
    if (!fontSrc) violations.push(`${relName} CSP missing font-src directive`);
    if (/\bhttps?:/i.test(fontSrc)) violations.push(`${relName} CSP font-src must not allow external http:/https:`);
  }

  const scriptTagRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let sm;
  while ((sm = scriptTagRe.exec(html)) !== null) {
    const attrs = sm[1] || '';
    const body = (sm[2] || '').trim();
    if (!/\bsrc\s*=/i.test(attrs) && body.length > 0) {
      violations.push(`${relName} contains inline <script> block (must use external script under strict CSP)`);
    }
  }

  if (/<[a-z][a-z0-9-]*\b[^>]*\s+on[a-z]+\s*=\s*["']/i.test(html)) {
    violations.push(`${relName} contains inline DOM event handler attribute`);
  }
}

function checkCspAndAssets(rootDir = REPO_ROOT) {
  const violations = [];
  validateHtmlSurfaceCsp(path.join(rootDir, 'index.html'), 'index.html', violations);
  validateHtmlSurfaceCsp(path.join(rootDir, 'electron', 'overlay.html'), 'electron/overlay.html', violations);
  validateHtmlSurfaceCsp(path.join(rootDir, 'electron', 'tray-widget.html'), 'electron/tray-widget.html', violations);

  // Verify offline @fontsource imports in src/main.jsx
  const mainJsx = fs.readFileSync(path.join(rootDir, 'src', 'main.jsx'), 'utf8');
  for (const pkg of ['@fontsource/jetbrains-mono', '@fontsource/plus-jakarta-sans', '@fontsource/space-grotesk']) {
    if (!mainJsx.includes(pkg)) {
      violations.push(`src/main.jsx missing offline font bundle import: ${pkg}`);
    }
  }

  // Single forged-carbon.png check
  const carbonFiles = walkRepoFiles(
    rootDir,
    rootDir,
    (_full, _rel, name) => name.toLowerCase() === 'forged-carbon.png'
  );
  if (carbonFiles.length !== 1 || carbonFiles[0].rel !== 'src/assets/forged-carbon.png') {
    violations.push(`Expected strictly one forged-carbon.png at src/assets/forged-carbon.png, found: ${carbonFiles.map(f => f.rel).join(', ') || 'none'}`);
  }

  // public/logo.png & public/favicon.ico
  const logoPath = path.join(rootDir, 'public', 'logo.png');
  if (!fs.existsSync(logoPath)) {
    violations.push('Missing public/logo.png');
  } else {
    const logoBuf = fs.readFileSync(logoPath);
    if (logoBuf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
      violations.push('public/logo.png does not have a valid PNG signature');
    }
  }

  const icoPath = path.join(rootDir, 'public', 'favicon.ico');
  if (!fs.existsSync(icoPath)) {
    violations.push('Missing public/favicon.ico');
  } else {
    const icoBuf = fs.readFileSync(icoPath);
    if (icoBuf.length < 100 || icoBuf.readUInt16LE(0) !== 0 || icoBuf.readUInt16LE(2) !== 1 || icoBuf.readUInt16LE(4) < 4) {
      violations.push('public/favicon.ico is invalid or lacks multi-resolution entries');
    }
  }

  // All 42 x 2-layer (chassis + core) 512x512 .avif 3D icons (84 files total)
  const iconsDir = path.join(rootDir, 'src', 'assets', 'icons-3d');
  let iconBytes = 0;
  let presentIcons = 0;
  for (const name of EXPECTED_42_ICONS) {
    let layersOk = true;
    for (const layer of ['chassis', 'core']) {
      const fileName = `${name}-${layer}.avif`;
      const iconPath = path.join(iconsDir, fileName);
      if (!fs.existsSync(iconPath)) {
        violations.push(`Missing 3D AVIF icon layer: src/assets/icons-3d/${fileName}`);
        layersOk = false;
        continue;
      }
      const buf = fs.readFileSync(iconPath);
      if (buf.length < 256 || buf.subarray(4, 8).toString('ascii') !== 'ftyp') {
        violations.push(`Invalid AVIF header in src/assets/icons-3d/${fileName}`);
        layersOk = false;
        continue;
      }
      const brandHeader = buf.subarray(8, Math.min(32, buf.length)).toString('ascii');
      if (!brandHeader.includes('avif') && !brandHeader.includes('avis')) {
        violations.push(`Missing avif/avis brand in src/assets/icons-3d/${fileName}`);
        layersOk = false;
        continue;
      }
      iconBytes += buf.length;
    }
    if (layersOk) presentIcons++;
  }
  if (iconBytes >= 3 * 1024 * 1024) {
    violations.push(`Total 3D AVIF icon size (${iconBytes} bytes) exceeds 3 MB cap`);
  }

  return {
    ok: violations.length === 0,
    presentIcons,
    iconBytes,
    violations
  };
}

function checkJsonSchemasAndNative(rootDir = REPO_ROOT) {
  const violations = [];
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

  // advisories/update-advisories.json
  const advPath = path.join(rootDir, 'advisories', 'update-advisories.json');
  let advisoryCount = 0;
  if (!fs.existsSync(advPath)) {
    violations.push('Missing advisories/update-advisories.json');
  } else {
    try {
      const adv = JSON.parse(fs.readFileSync(advPath, 'utf8'));
      if (adv.schemaVersion !== 1) violations.push('update-advisories.json schemaVersion must equal 1');
      if (typeof adv.updatedAt !== 'string' || Number.isNaN(Date.parse(adv.updatedAt))) {
        violations.push('update-advisories.json updatedAt must be a valid ISO timestamp');
      }
      if (!Array.isArray(adv.advisories) || adv.advisories.length === 0) {
        violations.push('update-advisories.json advisories must be a non-empty array');
      } else {
        advisoryCount = adv.advisories.length;
        adv.advisories.forEach((entry, idx) => {
          if (!entry || typeof entry.packageId !== 'string' || !entry.packageId.trim()) {
            violations.push(`update-advisories.json advisories[${idx}] missing packageId`);
          }
          if (typeof entry.affectedVersionPattern !== 'string' || !entry.affectedVersionPattern) {
            violations.push(`update-advisories.json advisories[${idx}] missing affectedVersionPattern`);
          } else {
            try { new RegExp(entry.affectedVersionPattern); } catch {
              violations.push(`update-advisories.json advisories[${idx}] invalid regex pattern`);
            }
          }
          if (entry.severity !== 'hold_off' && entry.severity !== 'caution') {
            violations.push(`update-advisories.json advisories[${idx}] invalid severity "${entry.severity}"`);
          }
          for (const field of ['issueType', 'summary', 'recommendation']) {
            if (typeof entry[field] !== 'string' || !entry[field].trim()) {
              violations.push(`update-advisories.json advisories[${idx}] missing ${field}`);
            }
          }
        });
      }
    } catch (err) {
      violations.push(`update-advisories.json invalid JSON: ${err.message}`);
    }
  }

  // CHANGELOG.json
  const changelogPath = path.join(rootDir, 'CHANGELOG.json');
  let releaseCount = 0;
  if (!fs.existsSync(changelogPath)) {
    violations.push('Missing CHANGELOG.json');
  } else {
    try {
      const cl = JSON.parse(fs.readFileSync(changelogPath, 'utf8'));
      if (cl.schemaVersion !== 1) violations.push('CHANGELOG.json schemaVersion must equal 1');
      if (!Array.isArray(cl.releases) || cl.releases.length === 0) {
        violations.push('CHANGELOG.json releases must be a non-empty array');
      } else {
        releaseCount = cl.releases.length;
        const hasCurrent = cl.releases.some(r => r && r.version === pkg.version);
        if (!hasCurrent) {
          violations.push(`CHANGELOG.json missing entry for current package.json version ${pkg.version}`);
        }
        cl.releases.forEach((rel, idx) => {
          if (!rel || typeof rel.version !== 'string' || !/^\d+\.\d+\.\d+/.test(rel.version)) {
            violations.push(`CHANGELOG.json releases[${idx}] invalid version`);
          }
          if (typeof rel.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rel.date)) {
            violations.push(`CHANGELOG.json releases[${idx}] date must be YYYY-MM-DD`);
          }
          if (typeof rel.title !== 'string' || !rel.title.trim()) {
            violations.push(`CHANGELOG.json releases[${idx}] missing title`);
          }
          if (!Array.isArray(rel.changes) || !Array.isArray(rel.fixes)) {
            violations.push(`CHANGELOG.json releases[${idx}] must define changes[] and fixes[] arrays`);
          }
        });
      }
    } catch (err) {
      violations.push(`CHANGELOG.json invalid JSON: ${err.message}`);
    }
  }

  // sn_telemetry.exe + 64-char SHA-256 + source SHA-256 + PE Assembly metadata
  const exePath = path.join(rootDir, 'electron', 'native', 'sn_telemetry.exe');
  const shaPath = path.join(rootDir, 'electron', 'native', 'sn_telemetry.sha256');
  const srcShaPath = path.join(rootDir, 'electron', 'native', 'sn_telemetry.src.sha256');
  const csPath = path.join(rootDir, 'electron', 'engines', 'telemetry_native.cs');

  let binarySha256 = '';
  if (!fs.existsSync(exePath)) {
    violations.push('Missing electron/native/sn_telemetry.exe');
  } else {
    binarySha256 = crypto.createHash('sha256').update(fs.readFileSync(exePath)).digest('hex');
  }

  if (!fs.existsSync(shaPath)) {
    violations.push('Missing electron/native/sn_telemetry.sha256');
  } else {
    const recorded = fs.readFileSync(shaPath, 'utf8').trim();
    if (!/^[0-9a-f]{64}$/.test(recorded)) {
      violations.push(`sn_telemetry.sha256 must be full 64-char lowercase hex, got "${recorded}"`);
    } else if (binarySha256 && recorded !== binarySha256) {
      violations.push(`sn_telemetry.sha256 mismatch: recorded=${recorded} actual=${binarySha256}`);
    }
  }

  if (!fs.existsSync(csPath)) {
    violations.push('Missing electron/engines/telemetry_native.cs');
  } else {
    const csText = fs.readFileSync(csPath, 'utf8');
    const icoFile = path.join(rootDir, 'public', 'favicon.ico');
    const actualSrcSha = telemetryService.computeSourceSha256(csText, icoFile, process.arch);
    if (fs.existsSync(srcShaPath)) {
      const recordedSrc = fs.readFileSync(srcShaPath, 'utf8').trim();
      if (!/^[0-9a-f]{64}$/.test(recordedSrc) || recordedSrc !== actualSrcSha) {
        violations.push(`sn_telemetry.src.sha256 mismatch with telemetry_native.cs source+icon hash`);
      }
    } else {
      violations.push('Missing electron/native/sn_telemetry.src.sha256');
    }

    for (const attr of [
      'AssemblyTitle',
      'AssemblyDescription',
      'AssemblyCompany',
      'AssemblyProduct',
      'AssemblyVersion',
      'AssemblyFileVersion'
    ]) {
      const attrRe = new RegExp(`\\[assembly:\\s*${attr}\\(\\s*"[^"]+"\\s*\\)\\]`);
      if (!attrRe.test(csText)) {
        violations.push(`telemetry_native.cs missing PE metadata attribute: [assembly: ${attr}(...)]`);
      }
    }
  }

  // Single-source contract check (anticheat-guard C# regexes + appStoreCatalog.mjs)
  const genScriptPath = path.join(rootDir, 'scripts', 'gen-shared-contracts.mjs');
  if (fs.existsSync(genScriptPath)) {
    const genRes = spawnSync(process.execPath, [genScriptPath, '--check'], {
      cwd: rootDir,
      encoding: 'utf8',
      windowsHide: true
    });
    if (genRes.status !== 0) {
      violations.push(`Shared contracts out of sync (run node scripts/gen-shared-contracts.mjs --write): ${(genRes.stderr || genRes.stdout || '').trim()}`);
    }
  }

  return {
    ok: violations.length === 0,
    advisoryCount,
    releaseCount,
    binarySha256,
    violations
  };
}

function checkSecretsAndPersonalPaths(rootDir = REPO_ROOT) {
  const files = walkRepoFiles(rootDir, rootDir, (_full, _rel, name) => {
    const ext = path.extname(name).toLowerCase();
    return !BINARY_EXTS.has(ext);
  });

  const violations = [];
  const SAFE_WIN_PROFILES = new Set(['default', 'public', 'default user', 'all users']);
  let currentUsername = '';
  try {
    currentUsername = String(os.userInfo().username || '').trim().toLowerCase();
  } catch {}

  const userPathRe = /(?:[A-Za-z]:\\+Users\\+([A-Za-z0-9._][A-Za-z0-9._ -]*)|\/Users\/([A-Za-z0-9._][A-Za-z0-9._-]*))/gi;

  for (const file of files) {
    const text = fs.readFileSync(file.full, 'utf8');
    const lines = text.split(/\r?\n/);
    const isTestFile = file.rel.startsWith('tests/');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      for (const rule of SECRET_RULES) {
        if (rule.regex.test(line)) {
          violations.push(`${file.rel}:${i + 1} [${rule.id}] potential secret/token leaked`);
        }
      }

      userPathRe.lastIndex = 0;
      let m;
      while ((m = userPathRe.exec(line)) !== null) {
        const rawUser = (m[1] || m[2] || '').trim();
        const lowerUser = rawUser.toLowerCase();
        if (!lowerUser || SAFE_WIN_PROFILES.has(lowerUser) || lowerUser === '..') continue;
        if (lowerUser.startsWith('<') || lowerUser.startsWith('$')) continue;

        if (currentUsername && currentUsername.length >= 3 && lowerUser === currentUsername) {
          violations.push(`${file.rel}:${i + 1} leaks local OS username path (${m[0]})`);
        } else if (!isTestFile) {
          violations.push(`${file.rel}:${i + 1} hardcoded personal user profile path (${m[0]})`);
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    scannedFiles: files.length,
    violations
  };
}

function checkReleaseConsistency(rootDir = REPO_ROOT, options = {}) {
  const violations = [];
  const pkgPath = path.join(rootDir, 'package.json');
  const lockPath = path.join(rootDir, 'package-lock.json');
  const changelogPath = path.join(rootDir, 'CHANGELOG.json');
  const csPath = path.join(rootDir, 'electron', 'engines', 'telemetry_native.cs');
  const updaterPath = path.join(rootDir, 'electron', 'engines', 'updater.js');
  const ciPath = path.join(rootDir, '.github', 'workflows', 'ci.yml');
  const wingetDir = path.join(rootDir, 'packaging', 'winget');

  let pkg = null;
  let pkgVersion = '';
  if (!fs.existsSync(pkgPath)) {
    violations.push('Missing package.json');
  } else {
    try {
      pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      pkgVersion = typeof pkg.version === 'string' ? pkg.version.trim() : '';
      if (!/^\d+\.\d+\.\d+$/.test(pkgVersion)) {
        violations.push(`package.json version "${pkgVersion}" must be strict SemVer X.Y.Z`);
      }
    } catch (err) {
      violations.push(`package.json invalid JSON: ${err.message}`);
    }
  }

  if (pkgVersion && fs.existsSync(lockPath)) {
    try {
      const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      if (lock.version !== pkgVersion) {
        violations.push(`package-lock.json version "${lock.version}" does not match package.json "${pkgVersion}"`);
      }
      if (lock.packages && lock.packages[''] && lock.packages[''].version !== pkgVersion) {
        violations.push(`package-lock.json packages[""].version "${lock.packages[''].version}" does not match package.json "${pkgVersion}"`);
      }
    } catch (err) {
      violations.push(`package-lock.json invalid JSON: ${err.message}`);
    }
  }

  let changelogData = null;
  let changelogReleases = [];
  if (!fs.existsSync(changelogPath)) {
    violations.push('Missing CHANGELOG.json');
  } else {
    try {
      changelogData = JSON.parse(fs.readFileSync(changelogPath, 'utf8'));
      changelogReleases = Array.isArray(changelogData.releases) ? changelogData.releases : [];
      if (pkgVersion) {
        const pkgEntry = changelogReleases.find(r => r && r.version === pkgVersion);
        if (!pkgEntry) {
          violations.push(`CHANGELOG.json missing entry for package.json version "${pkgVersion}"`);
        } else {
          const hasNotes = (Array.isArray(pkgEntry.changes) && pkgEntry.changes.some(s => String(s || '').trim())) ||
            (Array.isArray(pkgEntry.fixes) && pkgEntry.fixes.some(s => String(s || '').trim()));
          if (!hasNotes) {
            violations.push(`CHANGELOG.json entry for "${pkgVersion}" has empty changes[] and fixes[]`);
          }
        }
      }
    } catch (err) {
      violations.push(`CHANGELOG.json invalid JSON: ${err.message}`);
    }
  }

  if (pkgVersion && /^\d+\.\d+\.\d+$/.test(pkgVersion) && fs.existsSync(csPath)) {
    const csText = fs.readFileSync(csPath, 'utf8');
    const expectedCsVer = `${pkgVersion}.0`;
    const asmVerMatch = csText.match(/\[assembly:\s*AssemblyVersion\(\s*"([^"]*)"\s*\)\]/);
    const fileVerMatch = csText.match(/\[assembly:\s*AssemblyFileVersion\(\s*"([^"]*)"\s*\)\]/);
    if (!asmVerMatch || asmVerMatch[1] !== expectedCsVer) {
      violations.push(`telemetry_native.cs AssemblyVersion "${asmVerMatch ? asmVerMatch[1] : 'missing'}" does not match package.json "${expectedCsVer}"`);
    }
    if (!fileVerMatch || fileVerMatch[1] !== expectedCsVer) {
      violations.push(`telemetry_native.cs AssemblyFileVersion "${fileVerMatch ? fileVerMatch[1] : 'missing'}" does not match package.json "${expectedCsVer}"`);
    }
  }

  // Self-updater v1.2.0–v2.0.0+ build & NSIS compatibility checks (when build config/files exist in rootDir)
  if (pkg && pkg.build && typeof pkg.build === 'object' && pkgVersion && /^\d+\.\d+\.\d+$/.test(pkgVersion)) {
    const buildCfg = pkg.build;
    const nsis = buildCfg.nsis || {};
    if (buildCfg.appId !== 'com.skullneel.pcsuite') {
      violations.push(`package.json build.appId "${buildCfg.appId || ''}" must remain "com.skullneel.pcsuite" for in-place upgrades`);
    }
    if (buildCfg.productName !== "SkullNeel's PC Suite") {
      violations.push(`package.json build.productName "${buildCfg.productName || ''}" must remain "SkullNeel's PC Suite" for legacy relaunch compatibility`);
    }
    if (nsis.oneClick !== false || nsis.perMachine !== true || nsis.deleteAppDataOnUninstall !== false) {
      violations.push('package.json build.nsis must keep oneClick: false, perMachine: true, deleteAppDataOnUninstall: false');
    }
    const artifactTemplate = String(nsis.artifactName || '');
    const expectedX64 = `SkullNeels-PC-Suite-Setup-${pkgVersion}-x64.exe`;
    const expandedX64 = artifactTemplate
      .replace(/\$\{version\}/g, pkgVersion)
      .replace(/\$\{arch\}/g, 'x64')
      .replace(/\$\{ext\}/g, 'exe');
    if (expandedX64 !== expectedX64) {
      violations.push(`package.json build.nsis.artifactName "${artifactTemplate}" expands to "${expandedX64}", expected "${expectedX64}"`);
    }
    if (pkg.scripts && pkg.scripts['dist:arm64']) {
      const expectedArm64 = `SkullNeels-PC-Suite-Setup-${pkgVersion}-arm64.exe`;
      const expandedArm64 = artifactTemplate
        .replace(/\$\{version\}/g, pkgVersion)
        .replace(/\$\{arch\}/g, 'arm64')
        .replace(/\$\{ext\}/g, 'exe');
      if (expandedArm64 !== expectedArm64) {
        violations.push(`package.json build.nsis.artifactName "${artifactTemplate}" must expand arm64 to "${expectedArm64}"`);
      }
    }
    const buildFiles = Array.isArray(buildCfg.files) ? buildCfg.files : [];
    if (!buildFiles.includes('CHANGELOG.json') || !buildFiles.includes('package.json')) {
      violations.push('package.json build.files must include CHANGELOG.json and package.json');
    }
    const nshRel = String(nsis.include || '').trim();
    const nshPath = nshRel ? path.resolve(rootDir, nshRel) : '';
    if (!nshRel || !fs.existsSync(nshPath)) {
      violations.push(`package.json build.nsis.include missing or points to nonexistent file "${nshRel}"`);
    } else {
      const nshText = fs.readFileSync(nshPath, 'utf8');
      if (!/!macro\s+customCheckAppRunning\b/.test(nshText) || !nshText.includes('sn_telemetry.exe')) {
        violations.push(`${nshRel} must define customCheckAppRunning and stop sn_telemetry.exe`);
      }
      const nshActive = nshText.split(/\r?\n/).map(l => l.replace(/[;#].*$/, '').trim()).filter(Boolean);
      if (nshActive.some(l => /taskkill/i.test(l) && /(?:^|[\s'"])\/T(?:$|[\s'"])/i.test(l))) {
        violations.push(`${nshRel} must not use taskkill /T (aborts detached PowerShell updater handoffs)`);
      }
    }
  }

  if (fs.existsSync(updaterPath) && pkgVersion && /^\d+\.\d+\.\d+$/.test(pkgVersion)) {
    const updater = require(updaterPath);
    const expectedX64 = `SkullNeels-PC-Suite-Setup-${pkgVersion}-x64.exe`;
    if (!updater.SETUP_ASSET_REGEX?.test(expectedX64)) {
      violations.push(`updater.js SETUP_ASSET_REGEX does not match "${expectedX64}"`);
    }
    for (const host of ['api.github.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com']) {
      if (!updater.ALLOWED_RELEASE_HOSTS?.has(host)) {
        violations.push(`updater.js ALLOWED_RELEASE_HOSTS missing "${host}"`);
      }
    }
    if (changelogData && changelogReleases.some(r => r && r.version === pkgVersion)) {
      const baselines = (updater.COMPATIBLE_UPGRADE_BASELINES || updater.LEGACY_COMPATIBLE_VERSIONS || [])
        .filter(v => updater.compareSemver(pkgVersion, v) > 0);
      for (const prevVer of baselines) {
        const diff = updater.getPostUpdateChangelog({
          currentVersion: pkgVersion,
          lastSeenAppVersion: prevVer,
          changelogData
        });
        if (!diff.shouldShow || (diff.changes.length === 0 && diff.fixes.length === 0)) {
          violations.push(`Post-update changelog continuity broken for v${prevVer} -> v${pkgVersion}`);
        }
      }
    }
  }

  if (pkgVersion && /^\d+\.\d+\.\d+$/.test(pkgVersion) && fs.existsSync(wingetDir)) {
    const expectedWingetUrl = `https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v${pkgVersion}/SkullNeels-PC-Suite-Setup-${pkgVersion}-x64.exe`;
    for (const fileName of [
      'SkullNeel.PCSuite.yaml',
      'SkullNeel.PCSuite.installer.yaml',
      'SkullNeel.PCSuite.locale.en-US.yaml'
    ]) {
      const fullPath = path.join(wingetDir, fileName);
      if (!fs.existsSync(fullPath)) continue;
      const text = fs.readFileSync(fullPath, 'utf8');
      const verMatch = text.match(/^PackageVersion:\s*([^\r\n]+)$/m);
      if (!verMatch || verMatch[1].trim() !== pkgVersion) {
        violations.push(`packaging/winget/${fileName} PackageVersion "${verMatch ? verMatch[1].trim() : 'missing'}" does not match package.json "${pkgVersion}"`);
      }
      if (fileName === 'SkullNeel.PCSuite.installer.yaml') {
        const urlMatch = text.match(/^\s+InstallerUrl:\s*(\S+)\s*$/m);
        if (!urlMatch || urlMatch[1].trim() !== expectedWingetUrl) {
          violations.push(`packaging/winget/${fileName} InstallerUrl out of sync with v${pkgVersion}`);
        }
      }
    }
  }

  if (fs.existsSync(ciPath)) {
    const ci = fs.readFileSync(ciPath, 'utf8');
    for (const [label, pattern] of [
      ['--verify-build-compat', /--verify-build-compat/],
      ['--verify-release-compat', /--verify-release-compat/],
      ['draft: false', /draft:\s*false/],
      ['prerelease: false', /prerelease:\s*false/],
      ['make_latest: true', /make_latest:\s*true/]
    ]) {
      if (!pattern.test(ci)) {
        violations.push(`.github/workflows/ci.yml missing required release compatibility gate: ${label}`);
      }
    }
  }

  const rawRef = String(options.ref !== undefined ? options.ref : (process.env.GITHUB_REF || '')).trim();
  const rawRefType = String(options.refType !== undefined ? options.refType : (process.env.GITHUB_REF_TYPE || '')).trim();
  const rawRefName = String(
    options.refName !== undefined
      ? options.refName
      : (process.env.GITHUB_REF_NAME || (rawRef.startsWith('refs/tags/') ? rawRef.slice('refs/tags/'.length) : ''))
  ).trim();

  const isTagRun = Boolean(
    rawRef.startsWith('refs/tags/') ||
    rawRefType === 'tag' ||
    (rawRefName && /^v\d+/i.test(rawRefName)) ||
    options.enforceTag === true
  );

  let tagName = '';
  if (isTagRun && rawRefName) {
    tagName = rawRefName;
    if (pkgVersion) {
      const expectedTag = `v${pkgVersion}`;
      if (tagName !== expectedTag) {
        violations.push(`Release tag mismatch: GITHUB_REF_NAME "${tagName}" does not match package.json version "${pkgVersion}" (expected "${expectedTag}")`);
      }
    }
    const tagVer = tagName.replace(/^v/i, '');
    if (changelogReleases.length > 0 && !changelogReleases.some(r => r && r.version === tagVer)) {
      violations.push(`CHANGELOG.json missing release entry for tag "${tagName}" (version "${tagVer}")`);
    }
  }

  return {
    ok: violations.length === 0,
    pkgVersion,
    tagName,
    isTagRun,
    violations
  };
}

function runAllAudits(rootDir = REPO_ROOT, options = {}) {
  const jsSyntax = checkJsSyntax(rootDir);
  const psAst = checkPowerShellAst(rootDir);
  const browserSecurity = checkBrowserWindowSecurity(rootDir);
  const ipcParity = checkIpcParityAndValidators(rootDir);
  const cspAssets = checkCspAndAssets(rootDir);
  const schemasNative = checkJsonSchemasAndNative(rootDir);
  const privacySecrets = checkSecretsAndPersonalPaths(rootDir);
  const releaseConsistency = checkReleaseConsistency(rootDir, options);

  const sections = {
    jsSyntax,
    psAst,
    browserSecurity,
    ipcParity,
    cspAssets,
    schemasNative,
    privacySecrets,
    releaseConsistency
  };

  const allViolations = [
    ...jsSyntax.failures.map(f => `[jsSyntax] ${f.file}: ${f.error}`),
    ...psAst.failures.map(f => `[psAst] ${f.file}: ${f.errors.join('; ')}`),
    ...browserSecurity.violations.map(v => `[browserSecurity] ${v}`),
    ...ipcParity.violations.map(v => `[ipcParity] ${v}`),
    ...cspAssets.violations.map(v => `[cspAssets] ${v}`),
    ...schemasNative.violations.map(v => `[schemasNative] ${v}`),
    ...privacySecrets.violations.map(v => `[privacySecrets] ${v}`),
    ...releaseConsistency.violations.map(v => `[releaseConsistency] ${v}`)
  ];

  return {
    ok: Object.values(sections).every(s => s.ok),
    sections,
    violations: allViolations
  };
}

if (require.main === module) {
  const report = runAllAudits(REPO_ROOT);
  const { sections } = report;
  console.log(`[audit:all] JS/MJS Syntax: ${sections.jsSyntax.checkedCount} files checked -> ${sections.jsSyntax.ok ? 'PASS' : 'FAIL'}`);
  console.log(`[audit:all] PowerShell AST: ${sections.psAst.checkedCount} files parsed -> ${sections.psAst.ok ? 'PASS' : 'FAIL'}`);
  console.log(`[audit:all] BrowserWindow Posture: ${sections.browserSecurity.windowCount} windows (contextIsolation/!nodeIntegration/sandbox) -> ${sections.browserSecurity.ok ? 'PASS' : 'FAIL'}`);
  console.log(`[audit:all] IPC Parity & Validators: ${sections.ipcParity.invokeCount} invoke, ${sections.ipcParity.sendCount} send, ${sections.ipcParity.eventCount} events, ${sections.ipcParity.guardedCount} guarded -> ${sections.ipcParity.ok ? 'PASS' : 'FAIL'}`);
  console.log(`[audit:all] Offline CSP & Assets: ${sections.cspAssets.presentIcons}/${EXPECTED_42_ICONS.length} 2-layer AVIF icons (${(sections.cspAssets.iconBytes / 1024).toFixed(1)} KB) -> ${sections.cspAssets.ok ? 'PASS' : 'FAIL'}`);
  console.log(`[audit:all] Schemas & Native PE/SHA-256: ${sections.schemasNative.advisoryCount} advisories, ${sections.schemasNative.releaseCount} releases, sha256=${sections.schemasNative.binarySha256.slice(0, 16)}... -> ${sections.schemasNative.ok ? 'PASS' : 'FAIL'}`);
  console.log(`[audit:all] Secrets & Personal Path Scan: ${sections.privacySecrets.scannedFiles} text files scanned -> ${sections.privacySecrets.ok ? 'PASS' : 'FAIL'}`);
  console.log(`[audit:all] Release Consistency: v${sections.releaseConsistency.pkgVersion} (tag=${sections.releaseConsistency.tagName || 'branch'}) -> ${sections.releaseConsistency.ok ? 'PASS' : 'FAIL'}`);

  if (!report.ok) {
    console.error(`\n[audit:all] FAILED with ${report.violations.length} violation(s):`);
    for (const v of report.violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }

  console.log('\n[audit:all] PASSED: All static, AST, sandbox, IPC, CSP, asset, schema, native, privacy, and release consistency checks passed.');
  process.exit(0);
}

module.exports = {
  EXPECTED_42_ICONS,
  EXPECTED_30_ICONS,
  EXPECTED_17_ICONS,
  REQUIRED_PRIVILEGED_VALIDATED_CHANNELS,
  checkJsSyntax,
  checkPowerShellAst,
  checkBrowserWindowSecurity,
  checkIpcParityAndValidators,
  checkCspAndAssets,
  checkJsonSchemasAndNative,
  checkSecretsAndPersonalPaths,
  checkReleaseConsistency,
  runAllAudits
};
