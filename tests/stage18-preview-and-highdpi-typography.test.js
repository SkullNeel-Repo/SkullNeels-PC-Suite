const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('server.ts safely falls back to Vite when dist is missing and guards nested/extension asset routes', () => {
  const serverSrc = readRepoFile('server.ts');

  assert.match(
    serverSrc,
    /if\s*\(\s*!IS_PROD\s*\|\|\s*!fs\.existsSync\(distDir\)\s*\)/,
    'server.ts must fall back to Vite middleware if distDir does not exist in NODE_ENV=production'
  );
  assert.match(
    serverSrc,
    /req\.path\.indexOf\(['"]\/assets\/['"]\)/,
    'server.ts static fallback must resolve nested */assets/* relative requests from dist/assets'
  );
  assert.match(
    serverSrc,
    /if\s*\(\s*path\.extname\(req\.path\)\s*\)/,
    'server.ts static fallback must not serve index.html for missing JS/CSS/image asset extensions'
  );
});

test('Web preview surface uses opaque dark canvas while scoping frameless transparency strictly to native Electron', () => {
  const indexHtml = readRepoFile('index.html');
  const mainJsx = readRepoFile('src/main.jsx');
  const indexCss = readRepoFile('src/index.css');
  const shimSrc = readRepoFile('src/utils/webElectronShim.mjs');

  assert.ok(!indexHtml.includes('bg-transparent'), 'index.html body must not default to bg-transparent in web preview');
  assert.ok(indexHtml.includes('bg-[#07090d]'), 'index.html body should initialize dark canvas background #07090d');
  assert.match(indexHtml, /script-src\s+'self'/, 'index.html must retain strict script-src self CSP');

  assert.ok(shimSrc.includes('__isWebPreviewShim: true'), 'webElectronShim must mark itself with __isWebPreviewShim: true');
  assert.ok(
    mainJsx.includes('__isWebPreviewShim !== true'),
    'src/main.jsx must exclude __isWebPreviewShim from native Electron frameless detection'
  );
  assert.ok(
    mainJsx.includes("document.documentElement.dataset.electronFrameless = 'true'"),
    'src/main.jsx must opt-in native Electron windows via data-electron-frameless'
  );

  assert.match(
    indexCss,
    /html,\s*body,\s*#root\s*\{\s*background-color:\s*#07090d;/,
    'src/index.css must default html, body, #root to #07090d for web/iframe previews'
  );
  assert.match(
    indexCss,
    /html\[data-electron-frameless="true"\][\s\S]*?\{[\s\S]*?background-color:\s*transparent\s*!important;/,
    'src/index.css must scope background transparency strictly to html[data-electron-frameless="true"]'
  );
});

test('src/App.jsx guards ThemeProvider and ActionModalProvider inside top-level ErrorBoundary', () => {
  const appSrc = readRepoFile('src/App.jsx');
  assert.match(
    appSrc,
    /<ErrorBoundary\s+tabName="application shell">\s*<ThemeProvider>\s*<ActionModalProvider/,
    'App root must wrap ThemeProvider and ActionModalProvider in an ErrorBoundary to avoid blank screen crashes'
  );
});

test('High-DPI root fluid scale is bounded and micro-text floors remain strictly monotonic below text-xs (0.75rem)', () => {
  const indexCss = readRepoFile('src/index.css');

  const clampMatch = indexCss.match(/font-size:\s*clamp\(\s*([\d.]+)px\s*,[\s\S]*?,\s*([\d.]+)px\s*\)/);
  assert.ok(clampMatch, 'src/index.css should define root fluid clamp() font-size');
  const minPx = Number(clampMatch[1]);
  const maxPx = Number(clampMatch[2]);
  assert.ok(minPx >= 14 && minPx <= 16, `Root clamp minimum should stay around 14-16px (got ${minPx}px)`);
  assert.ok(maxPx >= 18 && maxPx <= 20, `Root clamp maximum must be bounded <= 20px for high-DPI OS scaling (got ${maxPx}px)`);

  assert.match(indexCss, /line-height:\s*1\.5;/, 'body base rule should enforce comfortable 1.5 line-height');

  const expectedSelectors = [
    '.text-\\[8px\\]',
    '.text-\\[8\\.5px\\]',
    '.text-\\[9px\\]',
    '.text-\\[9\\.5px\\]',
    '.text-\\[10px\\]',
    '.text-\\[10\\.5px\\]',
    '.text-\\[11px\\]'
  ];
  let prev = 0;
  for (const selector of expectedSelectors) {
    const idx = indexCss.indexOf(selector);
    assert.ok(idx !== -1, `Missing micro-text class ${selector}`);
    const slice = indexCss.slice(idx, idx + 80);
    const match = slice.match(/font-size:\s*([\d.]+)rem;/);
    assert.ok(match, `Missing rem font-size for ${selector}`);
    const rem = Number(match[1]);
    assert.ok(rem > prev, `Micro-text class ${selector} (${rem}rem) must be strictly larger than previous step (${prev}rem)`);
    assert.ok(rem < 0.75, `Micro-text class ${selector} (${rem}rem) must remain strictly below Tailwind text-xs (0.75rem)`);
    prev = rem;
  }
});

test('Overview dashboard components use balanced high-DPI spacing and clean sublabel geometry', () => {
  const chronoCard = readRepoFile('src/components/ChronoGaugeCard.jsx');
  const overviewTab = readRepoFile('src/tabs/SystemOverviewTab.jsx');
  const wizardCard = readRepoFile('src/components/overview/HealthWizardCard.jsx');
  const hwCards = readRepoFile('src/components/overview/HardwareHealthCards.jsx');
  const triagePanel = readRepoFile('src/components/overview/DecisionsTriagePanel.jsx');
  const semanticPanel = readRepoFile('src/components/overview/SemanticMatchPanel.jsx');
  const subTabBar = readRepoFile('src/components/SubTabBar.jsx');

  assert.ok(chronoCard.includes('inset-[16%]'), 'ChronoGaugeCard center dial should allow sufficient width for sublabels');
  assert.ok(chronoCard.includes('whitespace-nowrap'), 'ChronoGaugeCard subLabel should keep single-line legibility without ellipsis cutoff');
  assert.ok(overviewTab.includes('space-y-6'), 'SystemOverviewTab should use generous space-y-6 section rhythm');
  assert.ok(wizardCard.includes('p-5 sm:p-6 space-y-5'), 'HealthWizardCard should use p-5 sm:p-6 padding and space-y-5 rhythm');
  assert.ok(hwCards.includes('p-5 sm:p-6'), 'HardwareHealthCards should use p-5 sm:p-6 container padding');
  assert.ok(triagePanel.includes('p-5 sm:p-6 space-y-5'), 'DecisionsTriagePanel should use p-5 sm:p-6 padding and space-y-5 rhythm');
  assert.ok(semanticPanel.includes('p-5 sm:p-6 space-y-5'), 'SemanticMatchPanel should use p-5 sm:p-6 padding and space-y-5 rhythm');
  assert.ok(subTabBar.includes('text-xs font-sans font-semibold'), 'SubTabBar tabs should render at crisp text-xs font scale');
});
