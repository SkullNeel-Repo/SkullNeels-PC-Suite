const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const universalSuite = require('../electron/engines/universal-suite');

let triageMod;
let semanticMod;

test.before(async () => {
  triageMod = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'utils', 'decisionsTriage.mjs')).href);
  semanticMod = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'utils', 'semanticMatch.mjs')).href);
});

test('evaluateLocalTriage scores GPU TDR BSOD, startup bloat, and risky browser extensions offline with zero API key', () => {
  const gpuCrash = triageMod.evaluateLocalTriage({
    targetType: 'crash',
    itemTitle: 'VIDEO_TDR_FAILURE (0x00000116)',
    diagnosticText: 'BugCheck 0x00000116 in nvlddmkm.sys after 42 minutes of 3D gameplay. Event ID 4101 Display driver stopped responding. GPU hotspot reached 94C.'
  });
  assert.equal(gpuCrash.ok, true);
  assert.equal(gpuCrash.model, 'local-offline-triage-v2');
  assert.equal(gpuCrash.answers.requires_immediate_action.verdict, 'yes');
  assert.equal(gpuCrash.answers.hardware_or_driver_fault.verdict, 'yes');
  assert.equal(gpuCrash.answers.recommended_route.routedChoice, 'driver_reinstall');
  assert.ok(gpuCrash.answers.severity_rubric.score >= 2.0);
  assert.ok(Array.isArray(gpuCrash.findings) && gpuCrash.findings.length >= 1);

  const startupApp = triageMod.evaluateLocalTriage({
    targetType: 'startup',
    itemTitle: 'DiscordUpdate',
    diagnosticText: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\DiscordUpdate launches updater.exe in background at every login.'
  });
  assert.equal(startupApp.ok, true);
  assert.equal(startupApp.answers.safe_to_disable_or_defer.verdict, 'yes');
  assert.ok(['disable_startup', 'delay_or_keep'].includes(startupApp.answers.recommended_route.routedChoice));

  const riskyExt = triageMod.evaluateLocalTriage({
    targetType: 'extension',
    itemTitle: 'CouponHelper Pro',
    diagnosticText: 'Requests <all_urls>, cookies, webRequest, clipboardRead, and nativeMessaging host permissions.'
  });
  assert.equal(riskyExt.ok, true);
  assert.equal(riskyExt.answers.requires_immediate_action.verdict, 'yes');
  assert.equal(riskyExt.answers.recommended_route.routedChoice, 'remove_extension');
});

test('rankLocalSemanticMatches maps natural-language issues to the exact PC Suite modules including 5 new universal features', () => {
  const gpuMatch = semanticMod.rankLocalSemanticMatches({ query: 'Games stutter and GPU driver keeps resetting', topK: 4 });
  assert.equal(gpuMatch.ok, true);
  assert.equal(gpuMatch.mode, 'local-semantic');
  assert.equal(gpuMatch.matches.length, 4);
  assert.ok(gpuMatch.matches[0].similarity > 0.2);

  const lanMatch = semanticMod.rankLocalSemanticMatches({ query: 'who is connected to my home wifi router unknown devices', topK: 3 });
  assert.equal(lanMatch.matches[0].id, 'lan-device-scanner');

  const clipsMatch = semanticMod.rankLocalSemanticMatches({ query: 'huge shadowplay xbox game bar obs clips filling my drive', topK: 3 });
  assert.equal(clipsMatch.matches[0].id, 'game-clips-manager');

  const benchMatch = semanticMod.rankLocalSemanticMatches({ query: 'benchmark cpu ram ssd before and after optimizer gains', topK: 3 });
  assert.equal(benchMatch.matches[0].id, 'quick-rig-benchmark');

  const smartMatch = semanticMod.rankLocalSemanticMatches({ query: 'ssd nvme smart wear health temperature tbw failure', topK: 3 });
  assert.equal(smartMatch.matches[0].id, 'disk-smart-health');
});

test('LAN ARP parser filters multicast/broadcast and resolves OUI hardware vendors', () => {
  const sampleArp = `
Interface: 192.168.1.42 --- 0x8
  Internet Address      Physical Address      Type
  192.168.1.1           ac-9e-17-11-22-33     dynamic
  192.168.1.50          a4-83-e7-44-55-66     dynamic
  192.168.1.255         ff-ff-ff-ff-ff-ff     static
  224.0.0.22            01-00-5e-00-00-16     static
  `;
  const devices = universalSuite.parseArpOutput(sampleArp, {
    localIps: ['192.168.1.42'],
    gatewayIp: '192.168.1.1'
  });
  assert.equal(devices.length, 2);
  assert.equal(devices[0].ip, '192.168.1.1');
  assert.equal(devices[0].isGateway, true);
  assert.equal(devices[0].vendor, 'ASUS Router');
  assert.equal(devices[1].ip, '192.168.1.50');
  assert.equal(devices[1].vendor, 'Apple');
  assert.equal(universalSuite.lookupMacVendor('00-1B-21-AA-BB-CC'), 'Intel');
});

test('Startup Watchdog diffStartupSnapshot accurately detects newly added and removed boot persistence entries', () => {
  const baseline = [
    { name: 'Discord', location: 'HKCU\\Run', command: 'C:\\Discord\\Update.exe' },
    { name: 'Steam', location: 'HKCU\\Run', command: 'C:\\Steam\\steam.exe -silent' }
  ];
  const current = [
    { name: 'Discord', location: 'HKCU\\Run', command: 'C:\\Discord\\Update.exe' },
    { name: 'NewUpdater', location: 'HKLM\\Run', command: 'C:\\Program Files\\NewApp\\updater.exe' }
  ];
  const diff = universalSuite.diffStartupSnapshot(current, baseline);
  assert.equal(diff.newEntries.length, 1);
  assert.equal(diff.newEntries[0].name, 'NewUpdater');
  assert.equal(diff.removedEntries.length, 1);
  assert.equal(diff.removedEntries[0].name, 'Steam');
});

test('Power Plan parser extracts Windows powercfg GUIDs and active plan flag', () => {
  const sample = `
Existing Power Schemes (* Active)
-----------------------------------
Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced) *
Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
Power Scheme GUID: a1841308-3541-4fab-bc81-f71556f20b4a  (Power saver)
`;
  const plans = universalSuite.parsePowerPlans(sample);
  assert.equal(plans.length, 3);
  assert.equal(plans[0].active, true);
  assert.equal(plans[0].name, 'Balanced');
  assert.equal(plans[1].active, false);
  assert.equal(plans[1].guid, '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c');
});

test('SMART early failure warning evaluator catches critical temperature, wear, and read/write errors', () => {
  const healthyWarnings = universalSuite.evaluateSmartWarnings({
    name: 'Samsung 990 PRO',
    healthStatus: 'Healthy',
    wearPercent: 4,
    temperatureC: 42,
    readErrorsTotal: 0,
    writeErrorsTotal: 0
  });
  assert.equal(healthyWarnings.length, 0);

  const failingWarnings = universalSuite.evaluateSmartWarnings({
    name: 'Old NVMe',
    healthStatus: 'Unhealthy',
    wearPercent: 93,
    temperatureC: 76,
    readErrorsTotal: 5,
    writeErrorsTotal: 1
  });
  assert.ok(failingWarnings.length >= 3);
  assert.ok(failingWarnings.every((w) => w.severity === 'critical'));
});

test('Benchmark delta math calculates before vs after optimizer improvements cleanly', () => {
  const baseline = {
    overallScore: 1200,
    cpu: { score: 1000 },
    ram: { bandwidthMBs: 20000 },
    ssd: { seqReadMBs: 4000, seqWriteMBs: 3000 }
  };
  const current = {
    overallScore: 1320,
    cpu: { score: 1120 },
    ram: { bandwidthMBs: 22000 },
    ssd: { seqReadMBs: 4400, seqWriteMBs: 3300 }
  };
  const delta = universalSuite.computeBenchmarkDelta(current, baseline);
  assert.equal(delta.cpuPct, 12);
  assert.equal(delta.ramPct, 10);
  assert.equal(delta.ssdSeqPct, 10);
  assert.equal(delta.ssdWritePct, 10);
  assert.equal(delta.overallPct, 10);
});

test('Game Captures classifier identifies Xbox Game Bar, NVIDIA ShadowPlay, OBS, Steam, and Medal paths', () => {
  assert.equal(universalSuite.classifyCaptureSource('C:\\Users\\Me\\Videos\\Captures\\clip.mp4'), 'Xbox Game Bar');
  assert.equal(universalSuite.classifyCaptureSource('C:\\Users\\Me\\Videos\\NVIDIA\\Valorant\\ace.mp4'), 'NVIDIA ShadowPlay');
  assert.equal(universalSuite.classifyCaptureSource('C:\\Users\\Me\\Videos\\OBS\\2026-12-14.mkv'), 'OBS Studio');
  assert.equal(universalSuite.classifyCaptureSource('C:\\Users\\Me\\Videos\\Medal\\Clips\\clutch.mp4'), 'Medal.tv');
});

test('Zero GEMINI_API_KEY errors remain in UI/server triage panels and all 6 preview images exist', () => {
  const triageUi = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'overview', 'DecisionsTriagePanel.jsx'), 'utf8');
  const semanticUi = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'overview', 'SemanticMatchPanel.jsx'), 'utf8');
  const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.ts'), 'utf8');

  assert.equal(triageUi.includes('GEMINI_API_KEY'), false);
  assert.equal(semanticUi.includes('GEMINI_API_KEY'), false);
  assert.equal(serverSrc.includes('API_KEY_MISSING'), false);

  const previewFiles = [
    'preview_hud_modes_1797245631844.jpg',
    'preview_theme_ironman_static_1797245632098.avif',
    'preview_theme_spiderverse_animated_1797245633410.avif',
    'preview_theme_matrix_animated_1797245636414.avif',
    'preview_theme_doom_static_1797245635993.avif',
    'preview_theme_goldbronze_static_1797245635412.avif'
  ];
  for (const file of previewFiles) {
    assert.equal(
      fs.existsSync(path.join(__dirname, '..', 'src', 'assets', 'images', file)),
      true,
      `Missing generated preview image: ${file}`
    );
  }
});
