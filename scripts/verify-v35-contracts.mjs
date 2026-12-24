#!/usr/bin/env node
/**
 * Milestone 3.5 Contract Verification Gate
 *
 * Verifies:
 * 1. All 10 Milestone 3.5 IDs exist in safety-metadata.js and strictly enforce
 *    defaultSelected === false when tier !== 'safe_recommended'.
 * 2. MS_SETTINGS_ALLOWLIST single-source parity between display-latency-audit.js
 *    and ipc-validator.js (no duplicated drift, all entries start with 'ms-settings:').
 * 3. Zero new runtime/dev dependencies added to package.json beyond the v3.5 baseline
 *    (no external chart libraries or bloat).
 * 4. All 18 Milestone 3.5 preload methods exist in electron/preload.js,
 *    src/utils/webElectronShim.mjs, electron/ipc-validator.js, and electron/ipc-extended-routes.js.
 * 5. Zero raw shell.openExternal('ms-settings:...') bypasses outside ipc-extended-routes.js.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const ROOT = path.resolve(__dirname, '..');
const failures = [];

function check(label, condition, detail = '') {
  if (!condition) {
    failures.push(`FAIL: ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    console.log(`PASS: ${label}`);
  }
}

// 1. Safety metadata checks
const safetyMetadata = require(path.join(ROOT, 'electron/engines/safety-metadata.js'));
const V35_SAFETY_IDS = [
  'old_installers_downloads',
  'dev_caches_npm_pip',
  'shader_cache_rebuild',
  'icon_thumb_rebuild',
  'bottleneck_audit',
  'live_culprit_triage',
  'display_latency_audit',
  'component_health_check',
  'backup_confidence_check',
  'work_profiles'
];

const allMetaEntries = safetyMetadata.SAFETY_METADATA || safetyMetadata.METADATA_REGISTRY || [];
const metaById = new Map();
if (Array.isArray(allMetaEntries)) {
  for (const e of allMetaEntries) {
    if (e && e.id) metaById.set(e.id, e);
  }
} else if (allMetaEntries && typeof allMetaEntries === 'object') {
  for (const [k, v] of Object.entries(allMetaEntries)) {
    metaById.set(v?.id || k, v);
  }
}

for (const id of V35_SAFETY_IDS) {
  const entry = metaById.get(id) || (typeof safetyMetadata.getSafetyMetadata === 'function' ? safetyMetadata.getSafetyMetadata(id) : null);
  check(`safety-metadata contains "${id}"`, Boolean(entry && entry.id === id));
  if (entry) {
    if (entry.tier !== 'safe_recommended') {
      check(
        `safety-metadata "${id}" (tier=${entry.tier}) enforces defaultSelected: false`,
        entry.defaultSelected === false,
        `got ${String(entry.defaultSelected)}`
      );
    } else {
      check(`safety-metadata "${id}" has valid boolean defaultSelected`, typeof entry.defaultSelected === 'boolean');
    }
  }
}

// 2. Single-source ms-settings allowlist parity
const latencyAudit = require(path.join(ROOT, 'electron/engines/display-latency-audit.js'));
const ipcValidator = require(path.join(ROOT, 'electron/ipc-validator.js'));

check(
  'MS_SETTINGS_ALLOWLIST exported from display-latency-audit.js',
  Array.isArray(latencyAudit.MS_SETTINGS_ALLOWLIST) && latencyAudit.MS_SETTINGS_ALLOWLIST.length >= 10
);
check(
  'All MS_SETTINGS_ALLOWLIST URIs begin with ms-settings:',
  latencyAudit.MS_SETTINGS_ALLOWLIST.every((u) => typeof u === 'string' && u.startsWith('ms-settings:') && !/\s/.test(u))
);
check(
  'ipc-validator.js re-exports exact same MS_SETTINGS_ALLOWLIST reference',
  ipcValidator.MS_SETTINGS_ALLOWLIST === latencyAudit.MS_SETTINGS_ALLOWLIST
);

// 3. Zero new dependencies beyond baseline
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const EXPECTED_DEPS = new Set([
  '@fontsource/jetbrains-mono',
  '@fontsource/plus-jakarta-sans',
  '@fontsource/space-grotesk',
  'lucide-react',
  'react',
  'react-dom',
  'three'
]);
const actualDeps = Object.keys(pkg.dependencies || {});
const extraDeps = actualDeps.filter((d) => !EXPECTED_DEPS.has(d));
check(
  'package.json dependencies unchanged (zero new chart/bloat packages)',
  extraDeps.length === 0,
  extraDeps.length ? `unexpected deps: ${extraDeps.join(', ')}` : ''
);
const BANNED_CHART_LIBS = ['chart.js', 'recharts', 'd3', 'echarts', 'victory', 'apexcharts', 'plotly.js'];
const allPkgDeps = [...actualDeps, ...Object.keys(pkg.devDependencies || {})];
const foundChartLibs = allPkgDeps.filter((d) => BANNED_CHART_LIBS.includes(d));
check(
  'No external charting libraries installed',
  foundChartLibs.length === 0,
  foundChartLibs.join(', ')
);

// 4. Preload <-> ipc-validator <-> ipc-extended-routes <-> webElectronShim parity
const V35_CONTRACT = [
  ['runBottleneckAudit', 'system:runBottleneckAudit'],
  ['getLiveCulpritSnapshot', 'system:getLiveCulpritSnapshot'],
  ['stopCulpritTriage', 'system:stopCulpritTriage'],
  ['openCulpritFileLocation', 'system:openCulpritFileLocation'],
  ['restartUserProcess', 'system:restartUserProcess'],
  ['getMaintenanceAlerts', 'system:getMaintenanceAlerts'],
  ['runBackupAndDriverConfidenceCheck', 'system:runBackupAndDriverConfidenceCheck'],
  ['runReadOnlyComponentHealthCheck', 'system:runReadOnlyComponentHealthCheck'],
  ['runDisplayLatencyAudit', 'gaming:runDisplayLatencyAudit'],
  ['openWindowsSettings', 'system:openWindowsSettings'],
  ['loadWorkProfiles', 'profiles:loadWorkProfiles'],
  ['saveWorkProfiles', 'profiles:saveWorkProfiles'],
  ['applyWorkProfile', 'profiles:applyWorkProfile'],
  ['revertWorkProfile', 'profiles:revertWorkProfile'],
  ['getRigTrends', 'system:getRigTrends'],
  ['clearRigTrends', 'system:clearRigTrends'],
  ['scanOldInstallersInDownloads', 'cleaner:scanOldInstallersInDownloads'],
  ['scanDevCachesAndGuides', 'cleaner:scanDevCachesAndGuides']
];

const preloadSrc = fs.readFileSync(path.join(ROOT, 'electron/preload.js'), 'utf8');
const routesSrc = fs.readFileSync(path.join(ROOT, 'electron/ipc-extended-routes.js'), 'utf8');
const shimSrc = fs.readFileSync(path.join(ROOT, 'src/utils/webElectronShim.mjs'), 'utf8');

for (const [method, channel] of V35_CONTRACT) {
  check(
    `preload.js exposes ${method} -> ${channel}`,
    preloadSrc.includes(`${method}:`) && preloadSrc.includes(`'${channel}'`)
  );
  check(
    `ipc-validator.js defines validator for ${channel}`,
    typeof ipcValidator.CHANNEL_VALIDATORS[channel] === 'function'
  );
  check(
    `ipc-extended-routes.js handles ${channel}`,
    routesSrc.includes(`ipcMain.handle('${channel}'`)
  );
  check(
    `webElectronShim.mjs mocks ${method}`,
    new RegExp(`\\b${method}\\s*:`).test(shimSrc)
  );
}

// 5. No raw ms-settings: shell.openExternal bypasses in src/
const uiDir = path.join(ROOT, 'src');
function walk(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(full));
    else if (/\.(js|jsx|mjs|ts|tsx)$/.test(ent.name)) out.push(full);
  }
  return out;
}
const rawOpenViolations = [];
for (const file of walk(uiDir)) {
  const txt = fs.readFileSync(file, 'utf8');
  if (/window\.open\s*\(\s*['"]ms-settings:/i.test(txt) || /shell\.openExternal\s*\(/i.test(txt)) {
    rawOpenViolations.push(path.relative(ROOT, file));
  }
}
check(
  'No raw window.open("ms-settings:...") or shell.openExternal() calls in src/',
  rawOpenViolations.length === 0,
  rawOpenViolations.join(', ')
);

// 6. PROJECT_MAP.md line budget (<= 100 lines)
const projectMapLines = fs.readFileSync(path.join(ROOT, '.agents/PROJECT_MAP.md'), 'utf8').trimEnd().split(/\r?\n/).length;
check(
  '.agents/PROJECT_MAP.md stays <= 100 lines',
  projectMapLines <= 100,
  `got ${projectMapLines} lines`
);

if (failures.length > 0) {
  console.error('\n' + failures.join('\n'));
  process.exit(1);
}
console.log(`\nAll Milestone 3.5 contract checks passed (${V35_CONTRACT.length} IPC channels, ${V35_SAFETY_IDS.length} safety entries).`);
