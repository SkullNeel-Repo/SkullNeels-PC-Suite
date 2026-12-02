const { execFile } = require('child_process');
const {
  isProtectedProcessName,
  isProtectedPath,
  isProtectedService
} = require('./anticheat-guard');

const WINGET_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._+-]{1,127}$/;
const ANSI_REGEX = /\x1b\[[0-9;?]*[a-zA-Z]|\x1b\][^\x07]*\x07/g;
const SEPARATOR_LINE_REGEX = /^-{10,}\s*$/;
const SPINNER_OR_BAR_REGEX = /^(?:[\s\\|/=]{1,16}|[\s\-\\|/]{1,10}|[\s█▓▒░▄▀■]+(?:\d{1,3}%\s*)?)$/;

let activeUpdateAbort = null;

function isValidWingetId(id) {
  return typeof id === 'string' && WINGET_ID_REGEX.test(id);
}

function isProtectedWingetPackage(id, name = '') {
  const candidates = new Set();
  for (const raw of [id, name]) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    candidates.add(raw.trim());
    for (const tok of raw.split(/[\s._-]+/)) {
      if (tok && tok.length >= 2) candidates.add(tok);
    }
  }
  for (const token of candidates) {
    if (isProtectedProcessName(token) || isProtectedPath(token) || isProtectedService(token)) {
      return true;
    }
  }
  return false;
}

function normalizeWingetLine(rawLine) {
  const stripped = String(rawLine || '').replace(ANSI_REGEX, '');
  if (!stripped.includes('\r')) {
    const trimmedEnd = stripped.replace(/\s+$/, '');
    if (!trimmedEnd) return '';
    if (SEPARATOR_LINE_REGEX.test(trimmedEnd)) return trimmedEnd;
    if (SPINNER_OR_BAR_REGEX.test(trimmedEnd)) return '';
    return trimmedEnd;
  }
  const segments = stripped.split('\r');
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i].replace(/\s+$/, '');
    if (!seg) continue;
    if (SEPARATOR_LINE_REGEX.test(seg)) return seg;
    if (SPINNER_OR_BAR_REGEX.test(seg)) continue;
    return seg;
  }
  return '';
}

function extractColumnOffsets(headerLine) {
  const groupMatches = [...headerLine.matchAll(/\S+(?:\s\S+)*/g)];
  if (groupMatches.length >= 4) {
    return groupMatches.map(m => m.index);
  }
  const wordMatches = [...headerLine.matchAll(/\S+/g)];
  return wordMatches.map(m => m.index);
}

function snapTokenStart(line, expectedPos, allowForward = false) {
  if (expectedPos <= 0) return 0;
  if (expectedPos >= line.length) return line.length;
  let pos = expectedPos;

  // Walk backward if wide/truncated char shifted the line left so pos landed mid-word
  if (!/\s/.test(line[pos]) && !/\s/.test(line[pos - 1])) {
    let left = pos;
    let steps = 0;
    while (left > 0 && !/\s/.test(line[left - 1]) && steps < 8) {
      left--;
      steps++;
    }
    if (left === 0 || /\s/.test(line[left - 1])) {
      return left;
    }
  }

  // Optionally advance across spaces if surrogate/wide characters shifted right
  if (allowForward && /\s/.test(line[pos])) {
    let right = pos;
    let steps = 0;
    while (right < line.length && /\s/.test(line[right]) && steps < 6) {
      right++;
      steps++;
    }
    if (right < line.length && !/\s/.test(line[right])) {
      return right;
    }
  }

  return pos;
}

/**
 * Locale-independent column-offset parser for `winget.exe upgrade` table output.
 * Strips ANSI escapes, spinner/progress `\r` noise, separator bars, and localized footers.
 */
function parseWingetUpgradeOutput(rawStdout) {
  const raw = String(rawStdout || '').replace(/\r\n/g, '\n');
  const lines = raw.split('\n').map(normalizeWingetLine);
  const packages = [];
  const seenIds = new Set();

  let cols = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    if (SEPARATOR_LINE_REGEX.test(line)) {
      let hIdx = i - 1;
      while (hIdx >= 0 && !lines[hIdx]) hIdx--;
      const headerLine = hIdx >= 0 ? lines[hIdx] : '';
      if (headerLine) {
        const extracted = extractColumnOffsets(headerLine);
        if (extracted.length >= 4) {
          cols = extracted;
          continue;
        }
      }
      cols = null;
      continue;
    }

    if (!cols || cols.length < 4) continue;
    // Skip any repeated header right before a second table's separator
    let nextNonEmpty = i + 1;
    while (nextNonEmpty < lines.length && !lines[nextNonEmpty]) nextNonEmpty++;
    if (nextNonEmpty < lines.length && SEPARATOR_LINE_REGEX.test(lines[nextNonEmpty])) continue;
    if (line.length <= cols[1]) continue;

    const b1 = snapTokenStart(line, cols[1], true);
    const drift = Math.max(-4, Math.min(4, b1 - cols[1]));
    const b2 = snapTokenStart(line, cols[2] + drift, false);
    const b3 = snapTokenStart(line, cols[3] + drift, false);
    const b4 = cols.length >= 5 ? snapTokenStart(line, cols[4] + drift, false) : line.length;

    if (b1 <= 0 || b2 <= b1 || b3 <= b2) continue;

    const name = line.slice(0, b1).trim();
    const id = line.slice(b1, b2).trim();
    const version = line.slice(b2, b3).trim();
    const available = line.slice(b3, b4).trim();
    const source = cols.length >= 5 ? line.slice(b4).trim() : '';

    if (!name || !isValidWingetId(id) || !version || !available) continue;
    if (seenIds.has(id.toLowerCase())) continue;
    seenIds.add(id.toLowerCase());

    const isProtected = isProtectedWingetPackage(id, name);
    packages.push({
      name,
      id,
      version,
      available,
      source: source || 'winget',
      protected: isProtected
    });
  }

  return packages;
}

function defaultExecFile(file, args, options, callback) {
  return execFile(file, args, options, callback);
}

/**
 * Checks whether Windows Package Manager (`winget.exe`) is available on the host.
 */
async function checkWingetAvailable(options = {}) {
  const execFileFn = typeof options.execFileFn === 'function' ? options.execFileFn : defaultExecFile;
  return await new Promise((resolve) => {
    try {
      execFileFn(
        'winget.exe',
        ['--version'],
        { windowsHide: true, timeout: options.timeoutMs || 6000 },
        (err, stdout, stderr) => {
          const ver = String(stdout || '').trim();
          if (err || !ver) {
            return resolve({
              available: false,
              version: '',
              error: String(stderr || err?.message || 'winget.exe is not available on this system.').trim()
            });
          }
          resolve({ available: true, version: ver, error: null });
        }
      );
    } catch (err) {
      resolve({ available: false, version: '', error: err?.message || 'winget.exe not found.' });
    }
  });
}

/**
 * Scans outdated installed packages using `execFile('winget.exe', ['upgrade', '--accept-source-agreements'])`.
 */
async function scanOutdatedApps(options = {}) {
  const execFileFn = typeof options.execFileFn === 'function' ? options.execFileFn : defaultExecFile;
  const args = ['upgrade', '--accept-source-agreements'];

  return await new Promise((resolve) => {
    try {
      execFileFn(
        'winget.exe',
        args,
        {
          windowsHide: true,
          timeout: options.timeoutMs || 45000,
          maxBuffer: 8 * 1024 * 1024
        },
        (err, stdout, stderr) => {
          const rawOut = String(stdout || '');
          const rawErr = String(stderr || '');
          const apps = parseWingetUpgradeOutput(rawOut);

          // Winget returns 0 when upgrades found (or 0 upgrades message). Reject only on true execution errors without table output.
          if (err && apps.length === 0 && rawOut.trim().length === 0) {
            return resolve({
              success: false,
              apps: [],
              error: rawErr.trim() || err.message || 'Failed to scan outdated applications via winget.exe.'
            });
          }

          resolve({
            success: true,
            apps,
            error: null
          });
        }
      );
    } catch (err) {
      resolve({
        success: false,
        apps: [],
        error: err?.message || 'Failed to execute winget.exe.'
      });
    }
  });
}

function parseProgressChunk(chunkText) {
  const text = String(chunkText || '').replace(ANSI_REGEX, '');
  const parts = text.split(/[\r\n]+/);
  let latestLine = '';
  let percent = null;
  let stage = null;

  for (const part of parts) {
    const clean = part.trim();
    if (!clean || SPINNER_OR_BAR_REGEX.test(clean)) continue;
    latestLine = clean;

    const pctMatch = clean.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
    if (pctMatch) {
      const p = Math.round(Number(pctMatch[1]));
      if (p >= 0 && p <= 100) percent = p;
    } else {
      const mbMatch = clean.match(/(\d+(?:\.\d+)?)\s*(KB|MB|GB)\s*\/\s*(\d+(?:\.\d+)?)\s*(KB|MB|GB)/i);
      if (mbMatch) {
        const toMb = (val, unit) => {
          const n = Number(val);
          const u = unit.toUpperCase();
          if (u === 'GB') return n * 1024;
          if (u === 'KB') return n / 1024;
          return n;
        };
        const cur = toMb(mbMatch[1], mbMatch[2]);
        const tot = toMb(mbMatch[3], mbMatch[4]);
        if (tot > 0) {
          percent = Math.min(100, Math.max(0, Math.round((cur / tot) * 100)));
        }
      }
    }

    if (/download/i.test(clean)) stage = 'downloading';
    else if (/install|extract|verif/i.test(clean)) stage = 'installing';
    else if (/successfully installed/i.test(clean)) stage = 'completed';
  }

  return { line: latestLine, percent, stage };
}

/**
 * Aborts any active Winget package update process cleanly.
 */
function abortWingetUpdate() {
  if (activeUpdateAbort) {
    try {
      activeUpdateAbort.abort();
      return { aborted: true };
    } catch {
      return { aborted: false };
    }
  }
  return { aborted: false };
}

/**
 * Updates a single Winget package by strict exact ID, enforcing anti-cheat protection,
 * streaming progress callbacks, and supporting cooperative abort.
 */
async function updateWingetPackage(id, options = {}, onProgress) {
  if (!isValidWingetId(id)) {
    return {
      success: false,
      id: typeof id === 'string' ? id : '',
      error: 'Invalid Winget package ID format.'
    };
  }

  const pkgName = typeof options?.name === 'string' ? options.name : '';
  if (isProtectedWingetPackage(id, pkgName)) {
    return {
      success: false,
      protected: true,
      refused: true,
      id,
      error: `Refused: "${pkgName || id}" is protected by anti-cheat, game launcher, or security policy.`
    };
  }

  if (activeUpdateAbort) {
    return {
      success: false,
      id,
      error: 'Another Winget package update is already running.'
    };
  }

  const interactive = Boolean(options?.interactive);
  const execFileFn = typeof options?.execFileFn === 'function' ? options.execFileFn : defaultExecFile;
  const emitProgress = typeof onProgress === 'function' ? onProgress : () => {};

  const args = [
    'upgrade',
    '--id',
    id,
    '--exact',
    interactive ? '--interactive' : '--silent',
    '--accept-package-agreements',
    '--accept-source-agreements'
  ];

  const controller = new AbortController();
  activeUpdateAbort = controller;
  let extAbortListener = null;
  if (options?.signal) {
    if (options.signal.aborted) {
      activeUpdateAbort = null;
      return { success: false, aborted: true, id, error: 'Package update aborted before start.' };
    }
    extAbortListener = () => controller.abort();
    options.signal.addEventListener('abort', extAbortListener, { once: true });
  }

  emitProgress({
    id,
    stage: 'starting',
    percent: 0,
    line: `Launching winget ${interactive ? 'interactive' : 'silent'} upgrade for ${id}...`
  });

  return await new Promise((resolve) => {
    let settled = false;
    let child = null;

    const cleanup = () => {
      if (activeUpdateAbort === controller) activeUpdateAbort = null;
      if (options?.signal && extAbortListener) {
        try { options.signal.removeEventListener('abort', extAbortListener); } catch {}
      }
    };

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(payload);
    };

    const onAbort = () => {
      try { child?.kill?.(); } catch {}
      emitProgress({ id, stage: 'aborted', percent: null, line: `Aborted update for ${id}.` });
      finish({
        success: false,
        aborted: true,
        id,
        error: 'Package update aborted by user.'
      });
    };
    controller.signal.addEventListener('abort', onAbort, { once: true });

    try {
      child = execFileFn(
        'winget.exe',
        args,
        {
          windowsHide: true,
          timeout: options?.timeoutMs || 10 * 60 * 1000,
          maxBuffer: 10 * 1024 * 1024,
          signal: controller.signal
        },
        (err, stdout, stderr) => {
          const outText = String(stdout || '');
          const errText = String(stderr || '');
          if (controller.signal.aborted || err?.name === 'AbortError' || err?.killed) {
            emitProgress({ id, stage: 'aborted', percent: null, line: `Aborted update for ${id}.` });
            return finish({
              success: false,
              aborted: true,
              id,
              error: 'Package update aborted by user.'
            });
          }
          if (err) {
            const msg = errText.trim() || normalizeWingetLine(outText.split('\n').pop()) || err.message || `Winget upgrade failed for ${id}.`;
            emitProgress({ id, stage: 'failed', percent: null, line: msg });
            return finish({
              success: false,
              id,
              code: typeof err.code === 'number' ? err.code : 1,
              error: msg,
              stdout: outText,
              stderr: errText
            });
          }
          emitProgress({ id, stage: 'completed', percent: 100, line: `Successfully updated ${id}.` });
          finish({
            success: true,
            id,
            code: 0,
            interactive,
            stdout: outText
          });
        }
      );

      if (child && child.stdout && typeof child.stdout.on === 'function') {
        child.stdout.on('data', (chunk) => {
          if (controller.signal.aborted) return;
          const info = parseProgressChunk(chunk.toString('utf8'));
          if (info.line || info.percent !== null) {
            emitProgress({
              id,
              stage: info.stage || 'downloading',
              percent: info.percent,
              line: info.line
            });
          }
        });
      }
      if (child && child.stderr && typeof child.stderr.on === 'function') {
        child.stderr.on('data', (chunk) => {
          if (controller.signal.aborted) return;
          const info = parseProgressChunk(chunk.toString('utf8'));
          if (info.line) {
            emitProgress({
              id,
              stage: info.stage || 'installing',
              percent: info.percent,
              line: info.line
            });
          }
        });
      }
    } catch (err) {
      if (controller.signal.aborted) {
        return finish({ success: false, aborted: true, id, error: 'Package update aborted by user.' });
      }
      const msg = err?.message || 'Failed to launch winget.exe.';
      emitProgress({ id, stage: 'failed', percent: null, line: msg });
      finish({ success: false, id, error: msg });
    }
  });
}

module.exports = {
  WINGET_ID_REGEX,
  isValidWingetId,
  isProtectedWingetPackage,
  parseWingetUpgradeOutput,
  checkWingetAvailable,
  scanOutdatedApps,
  updateWingetPackage,
  abortWingetUpdate
};
