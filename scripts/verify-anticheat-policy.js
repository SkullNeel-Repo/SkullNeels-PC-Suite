const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');
const TARGET_DIRS = ['electron', 'src', 'build', 'scripts'];
const ROOT_SCAN_EXTENSIONS = new Set(['.bat', '.cmd', '.ts']);
const DRIVER_SCAN_DIRS = ['electron', 'src', 'build', 'public'];

const TEXT_EXTENSIONS = new Set([
  '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.cs', '.ps1',
  '.nsh', '.html', '.css', '.json', '.bat', '.cmd', '.sh', '.txt', '.md'
]);

const EXCLUDED_PREFIXES = [
  'anti_cheat_policy.md',
  'scripts/verify-anticheat-policy.js',
  'scripts/audit-suite.js',
  'tests/',
  'node_modules/',
  'dist/',
  'release/'
];

const FORBIDDEN_RULES = [
  { id: 'winring0', label: 'WinRing0 kernel driver reference', regex: /\bWinRing0/i },
  { id: 'inpout', label: 'inpout kernel driver reference', regex: /\binpout/i },
  { id: 'pawnio', label: 'PawnIO kernel driver reference', regex: /\bPawnIO/i },
  { id: 'driver-service', label: 'CreateService / sc create driver registration', regex: /\bCreateService(?:A|W)?\b|\bsc(?:\.exe)?\s+create\b/i },
  { id: 'read-proc-mem', label: 'ReadProcessMemory / NtReadVirtualMemory', regex: /\b(?:ReadProcessMemory|NtReadVirtualMemory)\b/ },
  { id: 'write-proc-mem', label: 'WriteProcessMemory / NtWriteVirtualMemory', regex: /\b(?:WriteProcessMemory|NtWriteVirtualMemory)\b/ },
  { id: 'virtual-mem-ex', label: 'VirtualAllocEx / VirtualProtectEx', regex: /\bVirtual(?:Alloc|Protect)Ex\b/ },
  { id: 'remote-thread', label: 'CreateRemoteThread / NtCreateThreadEx', regex: /\b(?:CreateRemoteThread|NtCreateThreadEx)\b/ },
  { id: 'apc-context', label: 'QueueUserAPC / SetThreadContext', regex: /\b(?:QueueUserAPC|SetThreadContext)\b/ },
  { id: 'setwindowshookex', label: 'SetWindowsHookEx global hook', regex: /\bSetWindowsHookEx(?:A|W)?\b/ },
  { id: 'hooking-lib', label: 'Detours / MinHook injection library', regex: /\b(?:Detours|MinHook)\b/i },
  { id: 'process-all-access', label: 'PROCESS_ALL_ACCESS / 0x1F0FFF handle flag', regex: /\bPROCESS_ALL_ACCESS\b|\b0x1F0FFF\b/i },
  { id: 'process-vm-access', label: 'PROCESS_VM_* handle flag', regex: /\bPROCESS_VM_(?:READ|WRITE|OPERATION)\b/ },
  { id: 'bcdedit', label: 'bcdedit boot integrity modification', regex: /\bbcdedit(?:\.exe)?\b/i },
  { id: 'mp-preference', label: 'Windows Defender exclusion / preference tampering', regex: /\b(?:Add|Set)-MpPreference\b/i },
  {
    id: 'forward-mouse-hook',
    label: 'setIgnoreMouseEvents(..., { forward: true })',
    regex: /setIgnoreMouseEvents\s*\([^)]*forward\s*:\s*true/i,
    multiline: true
  }
];

function toRelPosix(rootDir, fullPath) {
  return path.relative(rootDir, fullPath).replace(/\\/g, '/');
}

function isExcludedRelPath(relPosix) {
  const lower = relPosix.toLowerCase();
  return EXCLUDED_PREFIXES.some(prefix => lower === prefix || lower.startsWith(prefix));
}

function walkFiles(dirPath, rootDir, out = []) {
  if (!fs.existsSync(dirPath)) return out;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const ent of entries) {
    const full = path.join(dirPath, ent.name);
    const rel = toRelPosix(rootDir, full);
    if (isExcludedRelPath(rel)) continue;
    if (ent.isDirectory()) {
      walkFiles(full, rootDir, out);
    } else if (ent.isFile()) {
      out.push({ full, rel });
    }
  }
  return out;
}

function scanContent(content, relPath = '<memory>') {
  const violations = [];
  const text = String(content || '');
  const lines = text.split(/\r?\n/);

  for (const rule of FORBIDDEN_RULES) {
    if (rule.multiline) {
      const m = rule.regex.exec(text);
      if (m) {
        const lineNum = text.slice(0, m.index).split(/\r?\n/).length;
        violations.push({
          file: relPath,
          line: lineNum,
          ruleId: rule.id,
          message: rule.label,
          snippet: m[0].replace(/\s+/g, ' ').trim().slice(0, 140)
        });
      }
      continue;
    }

    for (let i = 0; i < lines.length; i++) {
      if (rule.regex.test(lines[i])) {
        violations.push({
          file: relPath,
          line: i + 1,
          ruleId: rule.id,
          message: rule.label,
          snippet: lines[i].trim().slice(0, 140)
        });
      }
    }
  }

  return violations;
}

function verifyOverlayIsolation(rootDir, violations) {
  const overlayFiles = ['electron/overlay.js', 'electron/tray.js'];
  for (const rel of overlayFiles) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full, 'utf8');
    if (/sandbox\s*:\s*false/i.test(text) || /nodeIntegration\s*:\s*true/i.test(text) || /contextIsolation\s*:\s*false/i.test(text)) {
      violations.push({
        file: rel,
        line: 1,
        ruleId: 'overlay-isolation',
        message: 'Overlay BrowserWindow weakened sandbox/contextIsolation/nodeIntegration',
        snippet: rel
      });
    }
  }
}

function verifyGuardWiring(rootDir, violations) {
  const policyFile = path.join(rootDir, 'ANTI_CHEAT_POLICY.md');
  if (!fs.existsSync(policyFile)) {
    violations.push({
      file: 'ANTI_CHEAT_POLICY.md',
      line: 1,
      ruleId: 'missing-policy',
      message: 'ANTI_CHEAT_POLICY.md is missing at repository root',
      snippet: ''
    });
  }

  const guardFile = path.join(rootDir, 'electron/engines/anticheat-guard.js');
  if (!fs.existsSync(guardFile)) {
    violations.push({
      file: 'electron/engines/anticheat-guard.js',
      line: 1,
      ruleId: 'missing-guard',
      message: 'electron/engines/anticheat-guard.js is missing',
      snippet: ''
    });
  }

  const guardedEngines = [
    'electron/engines/optimizer.js',
    'electron/engines/scheduler.js',
    'electron/engines/cleaner.js',
    'electron/engines/network.js',
    'electron/engines/uninstaller.js'
  ];
  for (const rel of guardedEngines) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full, 'utf8');
    if (!text.includes('anticheat-guard')) {
      violations.push({
        file: rel,
        line: 1,
        ruleId: 'missing-guard-wiring',
        message: `${rel} must import and enforce electron/engines/anticheat-guard.js`,
        snippet: ''
      });
    }
  }
}

function extractCsRegexPattern(csText, fieldName) {
  const re = new RegExp(`\\b${fieldName}\\s*=\\s*new\\s+Regex\\(\\s*@"([^"]+)"`);
  const match = re.exec(csText);
  return match ? match[1] : null;
}

function verifyNativeRegexParity(rootDir, violations) {
  const csRel = 'electron/engines/telemetry_native.cs';
  const guardRel = 'electron/engines/anticheat-guard.js';
  const csFull = path.join(rootDir, csRel);
  const guardFull = path.join(rootDir, guardRel);
  if (!fs.existsSync(csFull) || !fs.existsSync(guardFull)) return;

  const csText = fs.readFileSync(csFull, 'utf8');
  let guard;
  try {
    delete require.cache[require.resolve(guardFull)];
    guard = require(guardFull);
  } catch (err) {
    violations.push({
      file: guardRel,
      line: 1,
      ruleId: 'native-regex-parity',
      message: `Unable to load anticheat-guard.js for regex parity check: ${err.message}`,
      snippet: ''
    });
    return;
  }

  const pairs = [
    { csField: 'ProtectedTrimProcessRegex', jsField: 'PS_PROTECTED_PROCESS_PATTERN', jsPattern: guard.PS_PROTECTED_PROCESS_PATTERN },
    { csField: 'ProtectedTrimPathRegex', jsField: 'PS_PROTECTED_PATH_PATTERN', jsPattern: guard.PS_PROTECTED_PATH_PATTERN }
  ];

  for (const pair of pairs) {
    const csPattern = extractCsRegexPattern(csText, pair.csField);
    if (!csPattern) {
      violations.push({
        file: csRel,
        line: 1,
        ruleId: 'native-regex-parity',
        message: `Missing C# regex definition "${pair.csField}" for parity verification with ${pair.jsField}`,
        snippet: pair.csField
      });
    } else if (csPattern !== pair.jsPattern) {
      violations.push({
        file: csRel,
        line: 1,
        ruleId: 'native-regex-parity',
        message: `C# ${pair.csField} drifted from JS ${pair.jsField} (must match 1:1)`,
        snippet: `cs.len=${csPattern.length} js.len=${String(pair.jsPattern || '').length}`
      });
    }
  }
}

function verifyAntiCheatPolicy(rootDir = REPO_ROOT) {
  const violations = [];
  let scannedFiles = 0;

  for (const dir of DRIVER_SCAN_DIRS) {
    const files = walkFiles(path.join(rootDir, dir), rootDir);
    for (const f of files) {
      if (f.rel.toLowerCase().endsWith('.sys')) {
        violations.push({
          file: f.rel,
          line: 1,
          ruleId: 'kernel-driver-binary',
          message: 'Kernel-mode driver (.sys) file is strictly forbidden',
          snippet: f.rel
        });
      }
    }
  }

  for (const dir of TARGET_DIRS) {
    const files = walkFiles(path.join(rootDir, dir), rootDir);
    for (const f of files) {
      const ext = path.extname(f.rel).toLowerCase();
      if (!TEXT_EXTENSIONS.has(ext)) continue;
      scannedFiles++;
      const text = fs.readFileSync(f.full, 'utf8');
      violations.push(...scanContent(text, f.rel));
    }
  }

  // Also scan root .bat/.cmd/.ts scripts (narrow allowlist via EXCLUDED_PREFIXES)
  for (const ent of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (!ent.isFile()) continue;
    const ext = path.extname(ent.name).toLowerCase();
    if (!ROOT_SCAN_EXTENSIONS.has(ext)) continue;
    const rel = ent.name;
    if (isExcludedRelPath(rel)) continue;
    scannedFiles++;
    const text = fs.readFileSync(path.join(rootDir, ent.name), 'utf8');
    violations.push(...scanContent(text, rel));
  }

  verifyOverlayIsolation(rootDir, violations);
  verifyGuardWiring(rootDir, violations);
  verifyNativeRegexParity(rootDir, violations);

  return {
    ok: violations.length === 0,
    scannedFiles,
    violations
  };
}

if (require.main === module) {
  const result = verifyAntiCheatPolicy(REPO_ROOT);
  if (!result.ok) {
    console.error(`[verify:ac] FAILED: ${result.violations.length} anti-cheat/integrity policy violation(s) found across ${result.scannedFiles} scanned files:`);
    for (const v of result.violations) {
      console.error(`  - ${v.file}:${v.line} [${v.ruleId}] ${v.message}${v.snippet ? ` -> ${v.snippet}` : ''}`);
    }
    process.exit(1);
  }
  console.log(`[verify:ac] PASSED: 0 policy violations across ${result.scannedFiles} scanned files in electron/, src/, build/, scripts/, and root .bat/.ts.`);
  process.exit(0);
}

module.exports = {
  FORBIDDEN_RULES,
  scanContent,
  verifyAntiCheatPolicy
};
