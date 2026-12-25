'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');

const appstore = require(path.join(ROOT, 'electron', 'engines', 'appstore.js'));
const wingetUpdater = require(path.join(ROOT, 'electron', 'engines', 'winget-updater.js'));
const ipcValidator = require(path.join(ROOT, 'electron', 'ipc-validator.js'));

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Stage 17: AppStore backend JSON catalog matches frontend ESM catalog with all required categories, apps, drivers & runtimes', async () => {
  const jsonCatalog = appstore.getCatalog();
  const esmMod = await import(pathToFileURL(path.join(ROOT, 'src', 'data', 'appStoreCatalog.mjs')).href);
  const esmCatalog = esmMod.APPSTORE_CATALOG;

  assert.deepEqual(esmCatalog, jsonCatalog, 'src/data/appStoreCatalog.mjs must stay in 100% parity with electron/engines/appstore-catalog.json');

  const categoryIds = (jsonCatalog.categories || []).map((c) => c.id);
  for (const reqCat of [
    'all',
    'browsers',
    'office_business',
    'communication',
    'streaming_creator',
    'media_players',
    'creative_design',
    'developer_tools',
    'gaming_tools',
    'tools',
    'gpu_drivers',
    'mobo_drivers',
    'peripheral_drivers'
  ]) {
    assert.ok(categoryIds.includes(reqCat), `Missing AppStore category "${reqCat}"`);
  }

  // Personas / User-field Store filters covering every PC user type
  const personaIds = (jsonCatalog.personas || []).map((p) => p.id);
  for (const reqPersona of ['all', 'everyday', 'office_business', 'gamer', 'streamer', 'editor_designer', 'developer']) {
    assert.ok(personaIds.includes(reqPersona), `Missing Store persona "${reqPersona}"`);
  }
  assert.ok((jsonCatalog.apps || []).every((a) => Array.isArray(a.roles) && a.roles.length > 0), 'Every AppStore entry must declare user roles/fields');

  // Runtime packs (.NET, VC++ AIO 2005-2022, DirectX 11 & 12)
  const runtimePacks = jsonCatalog.runtimePacks || [];
  assert.ok(runtimePacks.length >= 3, 'Expected at least 3 runtime packs (.NET, VC++ AIO, DirectX)');
  const packBlob = JSON.stringify(runtimePacks).toLowerCase();
  assert.ok(packBlob.includes('dotnet') && packBlob.includes('4.8'), 'Missing .NET Desktop & Framework runtimes');
  assert.ok(packBlob.includes('vcredist') && packBlob.includes('2005') && packBlob.includes('2022'), 'Missing VC++ 2005-2022 All-in-One runtimes');
  assert.ok(packBlob.includes('directx'), 'Missing DirectX 11 & 12 runtime pack');

  // Curated catalog completeness across everyday, business, creator, dev, gaming, streaming & drivers
  const appIds = new Set((jsonCatalog.apps || []).map((a) => a.id));
  const appBlob = JSON.stringify(jsonCatalog.apps || []).toLowerCase();
  for (const requiredId of [
    'google-chrome',
    'mozilla-firefox',
    'libreoffice',
    'notion',
    'microsoft-teams',
    'zoom-workplace',
    'fluxer',
    'streamlabs-desktop',
    'meld-studio',
    'elgato-stream-deck',
    'elgato-wave-link',
    'streamer-bot',
    'chatterino',
    'voicemeeter-potato',
    'nvidia-broadcast',
    'vlc-media-player',
    'davinci-resolve',
    'blender',
    'vs-code',
    'git-scm',
    'docker-desktop',
    'valorant',
    'epic-games',
    'steam',
    'gog-galaxy',
    'winrar',
    '7zip',
    'wiztree',
    'nvidia-app',
    'amd-adrenalin',
    'amd-chipset',
    'intel-chipset',
    'corsair-icue',
    'thermaltake-tt-rgb-plus',
    'nzxt-cam',
    'signalrgb',
    'fancontrol',
    'lianli-lconnect3',
    'openrgb',
    'gigabyte-gcc'
  ]) {
    assert.ok(appIds.has(requiredId), `Expected curated AppStore catalog entry "${requiredId}"`);
  }
  assert.ok(appBlob.includes('lian li l-connect 3'), 'Lian Li L-Connect 3 must be listed');
  assert.ok(appBlob.includes('openrgb'), 'OpenRGB must be listed');
  assert.ok(appBlob.includes('gigabyte control center'), 'Gigabyte Control Center (GCC) must be listed');
  assert.ok(appBlob.includes('thermaltake tt rgb plus'), 'Thermaltake TT RGB Plus must be listed');
});

test('Stage 17: validateCustomInstallPath & buildWingetInstallArgs enforce safety rules and update-in-place semantics', () => {
  assert.deepEqual(wingetUpdater.validateCustomInstallPath(''), { valid: true, normalized: '' });
  assert.equal(wingetUpdater.validateCustomInstallPath('D:\\Apps\\Steam').valid, true);
  assert.equal(wingetUpdater.validateCustomInstallPath('E:\\Games\\VLC\\').normalized, 'E:\\Games\\VLC');

  for (const bad of [
    '\\\\server\\share\\apps',
    'C:\\',
    'D:\\',
    'C:\\Windows',
    'C:\\Windows\\System32\\Custom',
    'C:\\Program Files',
    'D:\\Apps\\Riot Vanguard',
    'D:\\Apps\\..\\Windows',
    'relative\\path',
    'D:\\Apps\\bad*dir'
  ]) {
    const res = wingetUpdater.validateCustomInstallPath(bad);
    assert.equal(res.valid, false, `Expected "${bad}" to be rejected`);
  }

  const customArgs = wingetUpdater.buildWingetInstallArgs('Valve.Steam', { installPath: 'D:\\Games\\Steam', interactive: false });
  assert.equal(customArgs[0], 'install');
  assert.ok(customArgs.includes('--location') && customArgs.includes('D:\\Games\\Steam'), 'Custom install path must pass --location');

  const defaultArgs = wingetUpdater.buildWingetInstallArgs('Valve.Steam', { interactive: false });
  assert.equal(defaultArgs.includes('--location'), false, 'Default install path must omit --location');
});

test('Stage 17: installWingetPackage auto-falls back to default path when installer rejects --location, and installRuntimesPack runs sequentially', async () => {
  const execCalls = [];
  const fakeExecFallback = (file, args, opts, cb) => {
    execCalls.push([...args]);
    if (args.includes('--location')) {
      const err = new Error('Exit code 0x8A150010');
      err.code = 0x8A150010;
      return cb(err, 'Installer does not support custom location', '');
    }
    return cb(null, 'Successfully installed', '');
  };

  const installRes = await appstore.installCatalogApp(
    { appId: '7zip', installPath: 'D:\\Apps\\7Zip', interactive: false },
    () => {},
    { execFileFn: fakeExecFallback, freeDiskBytes: 25 * 1024 ** 3 }
  );
  assert.equal(installRes.success, true);
  assert.equal(installRes.usedFallbackDefaultPath, true);
  assert.equal(execCalls.length, 2);
  assert.ok(execCalls[0].includes('--location'));
  assert.equal(execCalls[1].includes('--location'), false);

  // Refuses standalone kernel anti-cheat installs
  const acBlocked = await wingetUpdater.installWingetPackage('Riot.Vanguard', { freeDiskBytes: 25 * 1024 ** 3 });
  assert.equal(acBlocked.success, false);
  assert.equal(acBlocked.protected, true);

  // Runtime pack installs all packages sequentially with progress and alreadyInstalled accounting
  const progressEvents = [];
  let idx = 0;
  const runtimeRes = await appstore.installRuntimesPack(
    'all',
    (ev) => progressEvents.push(ev),
    {
      freeDiskBytes: 25 * 1024 ** 3,
      installFn: async (wingetId) => {
        idx += 1;
        return idx % 2 === 0
          ? { success: true, alreadyInstalled: true, id: wingetId }
          : { success: true, alreadyInstalled: false, id: wingetId };
      }
    }
  );
  assert.equal(runtimeRes.success, true);
  assert.ok(runtimeRes.total >= 6);
  assert.ok(runtimeRes.installedCount > 0 && runtimeRes.alreadyInstalledCount > 0);
  assert.equal(progressEvents[progressEvents.length - 1]?.percent, 100);
});

test('Stage 17: Zero duplicate sections, unified AppStore global search, Revo leftovers, and CCleaner parity', async () => {
  // 1. IPC validators exist for AppStore
  assert.equal(ipcValidator.CHANNEL_VALIDATORS['appstore:installApp']([{ appId: 'steam', installPath: 'D:\\Apps\\Steam', interactive: false }]).valid, true);
  assert.equal(ipcValidator.CHANNEL_VALIDATORS['appstore:installApp']([{ installPath: '..\\bad' }]).valid, false);
  assert.equal(ipcValidator.CHANNEL_VALIDATORS['appstore:installRuntimesPack'](['all']).valid, true);
  assert.equal(ipcValidator.CHANNEL_VALIDATORS['appstore:installRuntimesPack'](['invalid-pack']).valid, false);

  // 2. Navigation, AdvancedToolsTab, App.jsx, Search & Command Palette routes (no Installed duplicate)
  const navSrc = readRepo('src/components/Navigation.jsx');
  const advSrc = readRepo('src/tabs/AdvancedToolsTab.jsx');
  const appSrc = readRepo('src/App.jsx');
  const appStoreSrc = readRepo('src/tabs/AppStoreTab.jsx');
  const uninstallerUiSrc = readRepo('src/components/tools/AppUninstallerPanel.jsx');
  assert.ok(navSrc.includes("id: 'appstore'"), 'Navigation must list dedicated AppStore tab');
  assert.equal(advSrc.includes('WingetUpdatesPanel'), false, 'AdvancedToolsTab must not duplicate WingetUpdatesPanel');
  assert.equal(advSrc.includes('AppUninstallerPanel'), false, 'AdvancedToolsTab must not duplicate AppUninstallerPanel');
  assert.ok(appSrc.includes("activeTab === 'appstore'"), 'App.jsx must mount AppStoreTab for appstore tab');
  assert.equal(fs.existsSync(path.join(ROOT, 'src', 'components', 'appstore', 'AppStoreInstalledPanel.jsx')), false, 'Duplicate AppStoreInstalledPanel must not exist');
  assert.ok(appStoreSrc.includes('data-testid="appstore-global-search"'), 'AppStoreTab must provide unified real-time global search');
  assert.ok(uninstallerUiSrc.includes('Desktop (EXE)') && uninstallerUiSrc.includes('Microsoft Store'), 'Merged AppUninstallerPanel must provide source filters');

  const { PALETTE_STATIC_ENTRIES } = await import(pathToFileURL(path.join(ROOT, 'src', 'utils', 'commandPalette.mjs')).href);
  const searchSrc = readRepo('src/utils/searchCatalog.js');
  assert.match(searchSrc, /id:\s*'feat:winget-updates'[\s\S]{0,220}tab:\s*'appstore'[\s\S]{0,120}subTab:\s*'updates'/);
  assert.match(searchSrc, /id:\s*'feat:revo-uninstaller'[\s\S]{0,220}tab:\s*'appstore'[\s\S]{0,120}subTab:\s*'uninstall'/);
  assert.equal(searchSrc.includes('feat:appstore-installed'), false, 'Duplicate search entry feat:appstore-installed must be removed');
  assert.equal(PALETTE_STATIC_ENTRIES.some((e) => e.id === 'nav:appstore-installed'), false, 'Duplicate palette entry nav:appstore-installed must be removed');
  assert.ok(PALETTE_STATIC_ENTRIES.some((e) => e.tab === 'appstore' && e.subTab === 'browse'));

  // 3. Revo-grade Uninstaller leftover detection (LocalLow, Documents, Dotdir, Context-Menu shell handlers, Scheduled Tasks + PS 5.1 safety)
  const uninstSrc = readRepo('electron/engines/uninstaller.js');
  assert.ok(uninstSrc.includes("'LOCALLOW'") && uninstSrc.includes("'DOCUMENTS'") && uninstSrc.includes("'USER_DOTDIR'"), 'Revo uninstaller must scan LocalLow, Documents, and user dotfiles');
  assert.ok(uninstSrc.includes('Explorer Context-Menu Handler') && uninstSrc.includes('Get-ScheduledTask'), 'Revo uninstaller must audit Explorer shell context-menu handlers and orphan Scheduled Tasks');
  assert.equal(uninstSrc.includes('$t.PSPath ?'), false, 'Uninstaller PowerShell scripts must stay PS 5.1 compatible (no ? : ternary)');

  // 4. CCleaner-grade Cleaner targets & safety metadata parity
  const cleaner = require(path.join(ROOT, 'electron', 'engines', 'cleaner.js'));
  const safetyMetadata = require(path.join(ROOT, 'electron', 'engines', 'safety-metadata.js'));
  const generalIds = new Set(cleaner.getGeneralTargets().map((t) => t.id));
  const systemIds = new Set(cleaner.getSystemTargets().map((t) => t.id));
  for (const id of ['webview2_cache', 'directx_shader_cache', 'gpu_driver_packages', 'wininet_cache']) {
    assert.ok(generalIds.has(id), `Missing CCleaner-grade general target "${id}"`);
    assert.ok(safetyMetadata.getSafetyMetadata(id), `Missing safety metadata for "${id}"`);
  }
  for (const id of ['dns_resolver_cache', 'windows_panther_logs']) {
    assert.ok(systemIds.has(id), `Missing CCleaner-grade system target "${id}"`);
    assert.ok(safetyMetadata.getSafetyMetadata(id), `Missing safety metadata for "${id}"`);
  }

  // 5. Whole-app performance optimizations check
  const canvasSrc = readRepo('src/components/ThemeKineticCanvas.jsx');
  const optSrc = readRepo('src/tabs/OptimisationTab.jsx');
  const browseSrc = readRepo('src/components/appstore/AppStoreBrowsePanel.jsx');
  const generalCleanSrc = readRepo('src/tabs/GeneralCleanTab.jsx');
  const systemCleanSrc = readRepo('src/tabs/SystemCleanTab.jsx');
  assert.ok(canvasSrc.includes('data-visual-sleep') && canvasSrc.includes('document.hasFocus'), 'ThemeKineticCanvas must respect visual-sleep & unfocused throttling');
  assert.ok(optSrc.includes('useMemo') && optSrc.includes('startupCounts'), 'OptimisationTab must memoize startup counts & filtered lists');
  assert.ok(browseSrc.includes('chrono-list-row') && browseSrc.includes('React.memo'), 'AppStoreBrowsePanel must use React.memo and CSS containment');
  assert.ok(generalCleanSrc.includes('chrono-list-row') && generalCleanSrc.includes('useMemo'), 'GeneralCleanTab must use CSS containment and memoized byte totals');
  assert.ok(systemCleanSrc.includes('chrono-list-row') && systemCleanSrc.includes('useMemo'), 'SystemCleanTab must use CSS containment and memoized byte totals');
});

test('Stage 17+ regressions: IPC validator parity for cleaner/TASK leftovers, junction safety, UI & telemetry perf', async () => {
  const os = require('node:os');
  const cleaner = require(path.join(ROOT, 'electron', 'engines', 'cleaner.js'));
  const uninstaller = require(path.join(ROOT, 'electron', 'engines', 'uninstaller.js'));

  // 1. Every cleaner target (including special_dns_cache & special_panther_logs) passes IPC validation
  const allTargets = [
    ...cleaner.getGeneralTargets(),
    ...cleaner.getSystemTargets(),
    ...cleaner.getBrowserTargets()
  ];
  for (const target of allTargets) {
    const aRes = ipcValidator.CHANNEL_VALIDATORS['cleaner:analyzeTarget']([target]);
    assert.equal(aRes.valid, true, `cleaner:analyzeTarget rejected "${target.id}" (${target.type}): ${aRes.error}`);
    const cRes = ipcValidator.CHANNEL_VALIDATORS['cleaner:cleanTarget']([target]);
    assert.equal(cRes.valid, true, `cleaner:cleanTarget rejected "${target.id}" (${target.type}): ${cRes.error}`);
  }

  // 2. Orphan Scheduled Tasks (kind: 'TASK') pass IPC validation while Windows core tasks & empty names fail
  assert.equal(
    ipcValidator.CHANNEL_VALIDATORS['tools:deleteApplicationLeftovers']([{
      app: { name: 'ExampleApp' },
      registryItems: [{ psPath: '\\ExampleVendor\\', valueName: 'ExampleUpdater', kind: 'TASK' }]
    }]).valid,
    true
  );
  assert.equal(
    ipcValidator.CHANNEL_VALIDATORS['tools:deleteApplicationLeftovers']([{
      app: { name: 'ExampleApp' },
      registryItems: [{ psPath: '\\Microsoft\\Windows\\Maintenance\\', valueName: 'WinSAT', kind: 'TASK' }]
    }]).valid,
    false
  );
  assert.equal(
    ipcValidator.CHANNEL_VALIDATORS['tools:deleteApplicationLeftovers']([{
      app: { name: 'ExampleApp' },
      registryItems: [{ psPath: '\\', valueName: '', kind: 'TASK' }]
    }]).valid,
    false
  );

  // 3. validateCustomInstallPath rejects any subpath under X:\Windows
  assert.equal(wingetUpdater.validateCustomInstallPath('C:\\Windows\\MyApp').valid, false);
  assert.equal(wingetUpdater.validateCustomInstallPath('C:\\Windows\\Temp\\App').valid, false);

  // 4. multi_path cleaner targets emit clean target-specific empty messages (not crash-dumps text)
  // Resolve os.tmpdir() to its canonical long path so GitHub Actions RUNNER~1 short paths
  // do not trigger fail-closed 8.3 protection on a nonexistent leaf segment.
  const canonicalTmpDir = typeof fs.realpathSync.native === 'function'
    ? fs.realpathSync.native(os.tmpdir())
    : fs.realpathSync(os.tmpdir());
  const missingDir = path.join(canonicalTmpDir, `sn-nonexistent-${Date.now()}`);
  const emptyMultiRes = await cleaner.cleanTarget({
    id: 'webview2_cache',
    name: 'Microsoft Edge WebView2 App Caches',
    type: 'multi_path',
    paths: [missingDir]
  });
  assert.equal(emptyMultiRes.status, 'skipped');
  assert.doesNotMatch(emptyMultiRes.message, /crash dumps/i);

  // 5. Uninstaller leftover purge removes symlink/junction itself without deleting target folder contents
  const tmpSandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-uninst-junc-'));
  try {
    const realTargetDir = path.join(tmpSandbox, 'RealUserData');
    const keepFile = path.join(realTargetDir, 'precious.txt');
    const junctionPath = path.join(tmpSandbox, 'AppLeftoverLink');
    fs.mkdirSync(realTargetDir, { recursive: true });
    fs.writeFileSync(keepFile, 'keep-me', 'utf8');
    fs.symlinkSync(realTargetDir, junctionPath, process.platform === 'win32' ? 'junction' : 'dir');

    await uninstaller.deleteApplicationLeftovers({
      app: { name: 'SandboxTestApp' },
      registryItems: [],
      fileItems: [{ path: junctionPath, sizeBytes: 0, sizeMB: 0 }]
    });
    assert.equal(fs.existsSync(junctionPath), false, 'Junction/symlink leftover should be unlinked');
    assert.equal(fs.existsSync(keepFile), true, 'Target directory contents must NEVER be deleted via junction');
  } finally {
    fs.rmSync(tmpSandbox, { recursive: true, force: true });
  }

  // 6. UI & telemetry performance / correctness checks
  const optSrc = readRepo('src/tabs/OptimisationTab.jsx');
  const logoSrc = readRepo('src/components/appstore/AppBrandLogo.jsx');
  const appStoreSrc = readRepo('src/tabs/AppStoreTab.jsx');
  const nativeSrc = readRepo('electron/engines/telemetry_native.cs');
  const smokeSrc = readRepo('scripts/smoke-test.js');
  assert.doesNotMatch(optSrc, /showToast\?\.\(\s*['"]/);
  assert.ok(logoSrc.includes('useId') && logoSrc.includes('onError'), 'AppBrandLogo must use unique SVG gradient IDs and image error fallback');
  assert.ok(appStoreSrc.includes('mountedRef'), 'AppStoreTab must guard async icon batches against unmount');
  assert.ok(nativeSrc.includes('_thermPollIntervalMs') && nativeSrc.includes('[ThreadStatic]'), 'telemetry_native.cs must apply ACPI backoff and ThreadStatic buffer reuse');
  assert.ok(smokeSrc.includes("subtabs: ['Browse', 'Updates', 'Uninstall']"), 'smoke-test.js AppStore subtabs must match AppStoreTab');
});

test('AppStore logo parity & verified VPN category with pricing tiers', () => {
  const catalog = appstore.getCatalog();
  const logoSrc = readRepo('src/components/appstore/AppBrandLogo.jsx');
  const browseSrc = readRepo('src/components/appstore/AppStoreBrowsePanel.jsx');

  const svgCases = new Set([...logoSrc.matchAll(/case\s+'([^']+)'/g)].map((m) => m[1]));
  const matchersBlock = logoSrc.split('const BRAND_MATCHERS = [')[1].split('];')[0];
  const matcherKeys = new Set([...matchersBlock.matchAll(/key:\s*'([^']+)'/g)].map((m) => m[1]));

  const missingSvg = (catalog.apps || []).filter((a) => !a.iconKey || !svgCases.has(a.iconKey));
  assert.deepEqual(
    missingSvg.map((a) => `${a.id}:${a.iconKey}`),
    [],
    'Every catalog app must have a dedicated SVG logo in AppBrandLogo.jsx'
  );

  const missingPacks = (catalog.runtimePacks || []).filter((p) => !p.iconKey || !svgCases.has(p.iconKey));
  assert.deepEqual(
    missingPacks.map((p) => `${p.id}:${p.iconKey}`),
    [],
    'Every runtime pack must have a dedicated SVG logo in AppBrandLogo.jsx'
  );

  const missingMatchers = [...svgCases].filter((k) => k !== 'amd_chipset' && !matcherKeys.has(k));
  assert.deepEqual(missingMatchers, [], 'Every SVG logo case must have a BRAND_MATCHERS entry for Updates/Uninstall/Browsers');

  const categoryIds = (catalog.categories || []).map((c) => c.id);
  assert.ok(categoryIds.includes('vpn'), 'AppStore catalog must include a vpn category');

  const vpnApps = (catalog.apps || []).filter((a) => a.category === 'vpn');
  assert.equal(vpnApps.length, 21, 'VPN category must contain all 21 verified VPN listings');

  const validTiers = new Set(['free', 'free_account', 'trial', 'paid']);
  for (const vpn of vpnApps) {
    assert.ok(validTiers.has(vpn.pricingTier), `VPN "${vpn.id}" must declare valid pricingTier`);
    assert.ok(vpn.pricingLabel, `VPN "${vpn.id}" must declare pricingLabel`);
  }

  const tunnelBear = vpnApps.find((a) => a.id === 'tunnelbear');
  assert.equal(tunnelBear?.wingetId, 'TunnelBear.TunnelBear', 'TunnelBear must use verified winget ID');

  const psiphon = vpnApps.find((a) => a.id === 'psiphon');
  assert.equal(psiphon?.wingetId, null, 'Psiphon is absent from Winget and must use official portal download');
  assert.equal(psiphon?.vendorPortalOnly, true, 'Psiphon must set vendorPortalOnly: true');

  assert.ok(browseSrc.includes('appstore-vpn-tier-'), 'AppStoreBrowsePanel must render VPN pricing tier filters');
  assert.ok(browseSrc.includes('appstore-tier-badge-'), 'AppStoreBrowsePanel must render pricing tier badges');
});
