const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const NEW_COMPONENTS = [
  'src/components/overview/BottleneckAuditPanel.jsx',
  'src/components/overview/LiveCulpritPanel.jsx',
  'src/components/overview/MaintenanceAlertsBar.jsx',
  'src/components/overview/SystemHealthConfidenceCard.jsx',
  'src/components/gaming/LatencyStackChecklist.jsx',
  'src/components/gaming/SessionHistoryCard.jsx',
  'src/components/profiles/WorkProfilesPanel.jsx',
  'src/components/tools/DevCacheAndInstallersPanel.jsx',
  'src/components/tools/TrendHistoryCharts.jsx',
  'src/components/tools/StartupTimelineCard.jsx'
];

test('Track C: all 10 v3.5 UI components exist, use semantic theme tokens, and avoid !important / raw shell links', () => {
  for (const rel of NEW_COMPONENTS) {
    const abs = path.join(ROOT, rel);
    assert.equal(fs.existsSync(abs), true, `Missing component: ${rel}`);
    const src = fs.readFileSync(abs, 'utf8');
    assert.equal(/!important/.test(src), false, `${rel} must not use !important hacks`);
    assert.equal(/shell\.openExternal/.test(src), false, `${rel} must not call shell.openExternal directly`);
    assert.equal(/window\.open\(/.test(src), false, `${rel} must not call window.open`);
    assert.match(src, /chrono-plate|chrono-well/, `${rel} should use semantic chrono-* tokens`);
  }
});

test('Track C: LiveCulpritPanel enforces demand-only polling teardown on collapse and unmount', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/overview/LiveCulpritPanel.jsx'), 'utf8');
  assert.match(src, /clearInterval\(timerRef\.current\)/);
  assert.match(src, /stopCulpritTriage/);
  assert.match(src, /if \(!expanded\)/);
  assert.match(src, /return \(\) => \{/);
});

test('Track C: LatencyStackChecklist opens Windows Settings strictly via allowlisted openWindowsSettings IPC', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/gaming/LatencyStackChecklist.jsx'), 'utf8');
  assert.match(src, /openWindowsSettings/);
  assert.equal(/href="ms-settings:/.test(src), false);
});

test('Track C: tabs lazy-load all v3.5 panels and search/palette catalogs index them', () => {
  const overview = fs.readFileSync(path.join(ROOT, 'src/tabs/SystemOverviewTab.jsx'), 'utf8');
  assert.match(overview, /lazy\(\(\) => import\('\.\.\/components\/overview\/BottleneckAuditPanel'\)\)/);
  assert.match(overview, /lazy\(\(\) => import\('\.\.\/components\/overview\/LiveCulpritPanel'\)\)/);
  assert.match(overview, /lazy\(\(\) => import\('\.\.\/components\/overview\/MaintenanceAlertsBar'\)\)/);
  assert.match(overview, /lazy\(\(\) => import\('\.\.\/components\/overview\/SystemHealthConfidenceCard'\)\)/);

  const gaming = fs.readFileSync(path.join(ROOT, 'src/tabs/GamingHubTab.jsx'), 'utf8');
  assert.match(gaming, /lazy\(\(\) => import\('\.\.\/components\/gaming\/LatencyStackChecklist'\)\)/);
  assert.match(gaming, /lazy\(\(\) => import\('\.\.\/components\/gaming\/SessionHistoryCard'\)\)/);
  assert.match(gaming, /lazy\(\(\) => import\('\.\.\/components\/profiles\/WorkProfilesPanel'\)\)/);

  const smart = fs.readFileSync(path.join(ROOT, 'src/tabs/SmartHealthTab.jsx'), 'utf8');
  assert.match(smart, /lazy\(\(\) => import\('\.\.\/components\/tools\/TrendHistoryCharts'\)\)/);

  const search = fs.readFileSync(path.join(ROOT, 'src/utils/searchCatalog.js'), 'utf8');
  assert.match(search, /feat:bottleneck-audit/);
  assert.match(search, /feat:culprit-triage/);
  assert.match(search, /feat:latency-stack/);
  assert.match(search, /feat:session-history/);
  assert.match(search, /feat:work-profiles/);
  assert.match(search, /feat:dev-caches/);
  assert.match(search, /feat:trend-charts/);
  assert.match(search, /feat:startup-timeline/);

  const palette = fs.readFileSync(path.join(ROOT, 'src/utils/commandPalette.mjs'), 'utf8');
  assert.match(palette, /nav:bottleneck-audit/);
  assert.match(palette, /nav:culprit-triage/);
  assert.match(palette, /nav:gaming-latency/);
  assert.match(palette, /nav:gaming-history/);
  assert.match(palette, /nav:gaming-workprofiles/);
});
