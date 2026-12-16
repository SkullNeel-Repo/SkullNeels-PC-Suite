'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const optimizer = require(path.join(ROOT, 'electron', 'engines', 'optimizer.js'));
const healthWizard = require(path.join(ROOT, 'electron', 'engines', 'health-wizard.js'));
const ipcValidator = require(path.join(ROOT, 'electron', 'ipc-validator.js'));

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Stage 15: Single canonical place for every feature (zero UI duplicates)', () => {
  // 1. HUD customization consolidated exclusively in GamingHubTab -> HudStyleGallery
  const frameCard = readRepo('src/components/optimizer/FrameTimeAnalyticsCard.jsx');
  assert.equal(frameCard.includes('HudStyleGallery'), false, 'FrameTimeAnalyticsCard must not duplicate HudStyleGallery');

  const headerSrc = readRepo('src/components/Header.jsx');
  assert.equal(headerSrc.includes('stats-hud-settings-block'), false, 'Header must not duplicate Stats HUD settings');
  assert.equal(headerSrc.includes('net-hud-settings-block'), false, 'Header must not duplicate Net HUD settings');
  assert.equal(headerSrc.includes('Game HUD Safe-Zone Presets'), false, 'Header must not duplicate HUD Safe-Zone Presets');
  assert.equal(headerSrc.includes('Live Per-App Bandwidth'), false, 'Header must not duplicate Per-App Bandwidth toggle');
  assert.ok(headerSrc.includes('data-testid="open-hud-studio"'), 'Header must link directly to Gaming Hub HUD Studio');

  const hudGallery = readRepo('src/components/gaming/HudStyleGallery.jsx');
  assert.ok(hudGallery.includes('data-testid="stats-hud-settings-block"'), 'HudStyleGallery must host canonical Stats HUD controls');
  assert.ok(hudGallery.includes('data-testid="net-hud-settings-block"'), 'HudStyleGallery must host canonical Net HUD controls');

  // 2. Unused DesignPreviewStudioModal removed
  assert.equal(
    fs.existsSync(path.join(ROOT, 'src', 'components', 'DesignPreviewStudioModal.jsx')),
    false,
    'Dead DesignPreviewStudioModal.jsx duplicate must be removed'
  );

  // 3. Diagnostics & SMART panels must not be duplicated across CheckpointsTab and HardwareHealthCards
  const checkpointsSrc = readRepo('src/tabs/CheckpointsTab.jsx');
  assert.equal(checkpointsSrc.includes('CrashDoctorPanel'), false, 'CheckpointsTab must not duplicate CrashDoctorPanel');
  assert.equal(checkpointsSrc.includes('PowerWakeInspectorPanel'), false, 'CheckpointsTab must not duplicate PowerWakeInspectorPanel');
  assert.equal(checkpointsSrc.includes('UpdateDriverAdvisorPanel'), false, 'CheckpointsTab must not duplicate UpdateDriverAdvisorPanel');

  const hwCardsSrc = readRepo('src/components/overview/HardwareHealthCards.jsx');
  assert.equal(hwCardsSrc.includes('NVMe / SSD SMART Health'), false, 'HardwareHealthCards must not duplicate SMART Drive Monitor');
  assert.ok(hwCardsSrc.includes("onSelectTab('smart')"), 'HardwareHealthCards should jump to canonical SMART tab');

  // 4. AppStore owns Browse, Updates & Uninstall (Installed + Deep Uninstaller merged) without duplicating them in AdvancedToolsTab
  const advToolsSrc = readRepo('src/tabs/AdvancedToolsTab.jsx');
  assert.equal(advToolsSrc.includes('WingetUpdatesPanel'), false, 'AdvancedToolsTab must not duplicate WingetUpdatesPanel');
  assert.equal(advToolsSrc.includes('AppUninstallerPanel'), false, 'AdvancedToolsTab must not duplicate AppUninstallerPanel');
  assert.equal(
    fs.existsSync(path.join(ROOT, 'src', 'components', 'appstore', 'AppStoreInstalledPanel.jsx')),
    false,
    'Duplicate AppStoreInstalledPanel.jsx must be removed in favor of unified Uninstall & Installed section'
  );
  const appStoreSrc = readRepo('src/tabs/AppStoreTab.jsx');
  assert.ok(appStoreSrc.includes('AppStoreBrowsePanel') && appStoreSrc.includes('WingetUpdatesPanel') && appStoreSrc.includes('AppUninstallerPanel'), 'AppStoreTab must host Browse, Updates, and Uninstall sections canonically');
  assert.equal(appStoreSrc.includes('AppStoreInstalledPanel'), false, 'AppStoreTab must not reference removed AppStoreInstalledPanel');
});

test('Stage 15: Protected OS, driver, and anti-cheat/launcher startups are locked and excluded from PC Health errors', () => {
  const protectedSamples = [
    { Name: 'SecurityHealth', Command: 'C:\\WINDOWS\\system32\\SecurityHealthSystray.exe', Path: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active' },
    { Name: 'RtkAudUService', Command: '"C:\\WINDOWS\\System32\\DriverStore\\FileRepository\\realtek.inf\\RtkAudUService64.exe" -background', Path: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active' },
    { Name: 'Steam', Command: '"C:\\Program Files (x86)\\Steam\\steam.exe" -silent', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active' },
    { Name: 'RiotClient', Command: 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe --launch-background', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active' },
    { Name: 'Epic Games Launcher', Command: '"C:\\Users\\Test\\AppData\\Local\\Epic Games\\Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe"', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active' },
    { Name: 'VanguardTray', Command: 'C:\\Program Files\\Riot Vanguard\\vgtray.exe', Path: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active' }
  ];

  for (const item of protectedSamples) {
    const prot = optimizer.classifyStartupProtection(item);
    assert.equal(prot.protected, true, `Expected ${item.Name} to be classified Protected`);
    assert.equal(prot.canDelay, false, `Expected ${item.Name} to have canDelay=false`);
    assert.equal(healthWizard.isProtectedStartupEntry(item), true, `Expected Health Wizard to recognize ${item.Name} as protected`);
  }

  const modifiableSample = {
    Name: 'Discord',
    Command: '"C:\\Users\\Test\\AppData\\Local\\Discord\\Update.exe" --processStart Discord.exe',
    Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    Enabled: true,
    Status: 'active'
  };
  const modProt = optimizer.classifyStartupProtection(modifiableSample);
  assert.equal(modProt.protected, false);
  assert.equal(modProt.canDelay, true);

  // 6 protected active startups + 1 modifiable startup must NOT produce any Startup error in PC Health
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-prot-health-'));
  try {
    let state = healthWizard.recordMaintenanceCompletion('quick_clean', tmpDir);
    state = healthWizard.recordMaintenanceCompletion('flush_dns', tmpDir);
    state = healthWizard.recordMaintenanceCompletion('create_restore_point', tmpDir);

    const plan = healthWizard.computeSystemHealthScore({
      drives: [{ root: 'C:\\', usedPercent: 50 }],
      startups: [...protectedSamples, modifiableSample],
      memUsagePercent: 45,
      smartDrives: [],
      crashCounts: { bsodCount: 0, kernelPowerCount: 0 },
      dnsDohActive: true,
      hasRecentRestorePoint: true,
      maintenanceState: state
    });

    assert.equal(plan.score, 100, `Expected score 100 when only protected startups are active, got ${plan.score}`);
    assert.equal(plan.deductions.length, 0, 'Protected startups must not create PC Health deductions');
    assert.equal(plan.protectedStartupsCount, protectedSamples.length);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const optTabSrc = readRepo('src/tabs/OptimisationTab.jsx');
  assert.ok(optTabSrc.includes('item.Protected') && optTabSrc.includes('PROTECTED'), 'OptimisationTab must show PROTECTED state for protected startups');
});

test('Stage 15: PC Health Wizard provides 1-click fixes (delay_startups & enable_doh) and skips protected items', async () => {
  const modifiableStartups = Array.from({ length: 6 }, (_, i) => ({
    Name: `UserApp${i}`,
    Command: `"C:\\Program Files\\UserApp${i}\\app${i}.exe"`,
    Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    Enabled: true,
    Status: 'active',
    BootImpact: i < 2 ? 'High' : 'Medium'
  }));
  const protectedItem = {
    Name: 'SecurityHealth',
    Command: 'C:\\WINDOWS\\system32\\SecurityHealthSystray.exe',
    Path: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    Enabled: true,
    Status: 'active',
    Protected: true,
    CanDelay: false
  };

  // 1. Health Wizard emits 1-click executable actions (never navigate_tab) for startup queue & DoH
  const plan = healthWizard.computeSystemHealthScore({
    drives: [{ root: 'C:\\', usedPercent: 50 }],
    startups: [protectedItem, ...modifiableStartups],
    memUsagePercent: 45,
    dnsDohActive: false,
    hasRecentRestorePoint: true,
    maintenanceState: {}
  });

  const startupAct = plan.actions.find((a) => a.id === 'wizard_review_startup');
  const dohAct = plan.actions.find((a) => a.id === 'wizard_enable_doh');
  assert.ok(startupAct && startupAct.actionKind === 'delay_startups', 'Startup action must be 1-click delay_startups');
  assert.ok(dohAct && dohAct.actionKind === 'enable_doh', 'DoH action must be 1-click enable_doh');

  // 2. delayNonCriticalStartupApps delays only modifiable startups and never touches SecurityHealth
  const delayedCalls = [];
  const delayRes = await optimizer.delayNonCriticalStartupApps({
    keepImmediateCount: 2,
    delaySeconds: 45,
    getStartupProgramsFn: async () => [protectedItem, ...modifiableStartups],
    scheduleDelayedFn: async (name) => {
      delayedCalls.push(name);
      return { success: true, name };
    }
  });
  assert.equal(delayRes.success, true);
  assert.equal(delayRes.delayedCount, 4);
  assert.equal(delayedCalls.includes('SecurityHealth'), false, 'Protected item must never be delayed');

  // 3. IPC parity & real adapter lookup for DoH status in ipc-extended-routes.js
  const validatorRes = ipcValidator.CHANNEL_VALIDATORS['system:applyHealthFix'](['enable_doh']);
  assert.equal(validatorRes.valid, true);
  const badValidatorRes = ipcValidator.CHANNEL_VALIDATORS['system:applyHealthFix'](['bogus_fix']);
  assert.equal(badValidatorRes.valid, false);

  const routesSrc = readRepo('electron/ipc-extended-routes.js');
  assert.ok(routesSrc.includes("ipcMain.handle('system:applyHealthFix'"), 'system:applyHealthFix handler must exist');
  assert.ok(routesSrc.includes('network.getNetworkAdapters()'), 'system:getHealthWizardPlan must query active adapter for DoH status');
  assert.equal(routesSrc.includes('dns.getCurrentDns(null, userDataPath)'), false, 'Must not pass null adapter to dns.getCurrentDns');

  const wizardUiSrc = readRepo('src/components/overview/HealthWizardCard.jsx');
  assert.ok(wizardUiSrc.includes('FIX NOW'), 'HealthWizardCard must provide 1-click per-card FIX NOW button');
  assert.ok(wizardUiSrc.includes("'delay_startups'") && wizardUiSrc.includes("'enable_doh'"), 'HealthWizardCard must support delay_startups & enable_doh');
});
