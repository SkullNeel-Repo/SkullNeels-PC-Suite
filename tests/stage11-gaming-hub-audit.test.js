'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const gameProfiles = require('../electron/engines/game-profiles');
const optimizer = require('../electron/engines/optimizer');

/**
 * Builds a spec-valid minimal PE32+ (Win64) executable buffer with chosen Subsystem:
 *   2 = IMAGE_SUBSYSTEM_WINDOWS_GUI
 *   3 = IMAGE_SUBSYSTEM_WINDOWS_CUI (Console / CLI tool)
 */
function buildSyntheticPeBuffer({ subsystem = 2, sizeBytes = 4096, is64Bit = true } = {}) {
  const buf = Buffer.alloc(Math.max(512, sizeBytes), 0);
  // DOS header: 'MZ' + e_lfanew = 0x80
  buf[0] = 0x4d; // M
  buf[1] = 0x5a; // Z
  const peOffset = 0x80;
  buf.writeUInt32LE(peOffset, 0x3c);

  // PE signature: 'PE\0\0'
  buf.write('PE\0\0', peOffset, 'ascii');
  // COFF FileHeader: Machine (AMD64 = 0x8664, i386 = 0x014c)
  buf.writeUInt16LE(is64Bit ? 0x8664 : 0x014c, peOffset + 4);
  // SizeOfOptionalHeader
  buf.writeUInt16LE(is64Bit ? 0xf0 : 0xe0, peOffset + 20);

  // OptionalHeader starts at peOffset + 24
  const optOffset = peOffset + 24;
  buf.writeUInt16LE(is64Bit ? 0x020b : 0x010b, optOffset); // Magic: PE32+ or PE32
  // Subsystem is at OptionalHeader + 68 for both PE32 and PE32+
  buf.writeUInt16LE(subsystem, optOffset + 68);
  return buf;
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFileEnsure(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

// =========================================================================
// 1. PE Header Inspector & Engine Signature Heuristics
// =========================================================================
test('inspectPeBinary distinguishes PE32+ GUI, PE32+ Console (CUI), and non-PE files', () => {
  const tmp = makeTempDir('sn-pe-');
  try {
    const guiPath = path.join(tmp, 'GameClient.exe');
    const cuiPath = path.join(tmp, 'CliTool.exe');
    const txtPath = path.join(tmp, 'NotABinary.exe');

    fs.writeFileSync(guiPath, buildSyntheticPeBuffer({ subsystem: 2, is64Bit: true }));
    fs.writeFileSync(cuiPath, buildSyntheticPeBuffer({ subsystem: 3, is64Bit: true }));
    fs.writeFileSync(txtPath, Buffer.from('plain text fake exe'));

    const gui = gameProfiles.inspectPeBinary(guiPath);
    assert.equal(gui.validPe, true);
    assert.equal(gui.isGui, true);
    assert.equal(gui.isConsole, false);
    assert.equal(gui.is64Bit, true);
    assert.equal(gui.subsystem, 'GUI');

    const cui = gameProfiles.inspectPeBinary(cuiPath);
    assert.equal(cui.validPe, true);
    assert.equal(cui.isGui, false);
    assert.equal(cui.isConsole, true);
    assert.equal(cui.subsystem, 'CUI');

    const txt = gameProfiles.inspectPeBinary(txtPath);
    assert.equal(txt.validPe, false);
    assert.equal(txt.isGui, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('findPrimaryGameExe rejects PE Console (CUI) tools and random non-game folders, selects PE GUI game binary', () => {
  const tmp = makeTempDir('sn-heur-');
  try {
    // 1. Folder containing ONLY a large Console/CUI utility -> MUST return null
    const cliDir = path.join(tmp, 'RandomCliTool');
    writeFileEnsure(
      path.join(cliDir, 'huge_cli_indexer.exe'),
      buildSyntheticPeBuffer({ subsystem: 3, sizeBytes: 16 * 1024 * 1024 })
    );
    const cliRes = gameProfiles.findPrimaryGameExe(cliDir, 3, 'RandomCliTool', {
      minBytes: 1024,
      requireValidPe: true
    });
    assert.equal(cliRes, null, 'Console/CUI executables must be hard-rejected');

    // 2. Folder containing a GUI utility with NO engine/game signals and mismatched name -> MUST return null
    const utilDir = path.join(tmp, 'OfficeHelperSuite');
    writeFileEnsure(
      path.join(utilDir, 'helper_tool.exe'),
      buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 4000 })
    );
    const utilRes = gameProfiles.findPrimaryGameExe(utilDir, 3, 'UnrelatedName', {
      minBytes: 1024,
      requireValidPe: true
    });
    assert.equal(utilRes, null, 'Random non-game GUI utilities without engine or title match must be rejected');

    // 3. Unreal Engine game directory with crash reporter, CUI shader compiler, and real Shipping GUI exe
    const ueDir = path.join(tmp, 'NeonStrike');
    writeFileEnsure(path.join(ueDir, 'Engine', 'Binaries', 'Win64', 'CrashReportClient.exe'), buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 6000 }));
    writeFileEnsure(path.join(ueDir, 'Engine', 'Binaries', 'Win64', 'ShaderCompileWorker.exe'), buildSyntheticPeBuffer({ subsystem: 3, sizeBytes: 9000 }));
    writeFileEnsure(path.join(ueDir, 'NeonStrike', 'Binaries', 'Win64', 'nvngx_dlss.dll'), Buffer.alloc(64));
    writeFileEnsure(
      path.join(ueDir, 'NeonStrike', 'Binaries', 'Win64', 'NeonStrike-Win64-Shipping.exe'),
      buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 8192 })
    );

    const sigs = gameProfiles.detectGameDirectorySignals(ueDir, 3);
    assert.equal(sigs.hasGameEngine, true);
    assert.ok(sigs.signals.includes('unreal-shipping'), 'Expected unreal-shipping signal');
    assert.ok(sigs.signals.includes('nvngx_dlss.dll'), 'Expected DLSS upscaler DLL signal');
    assert.match(sigs.engineHint, /Unreal Engine/i);

    const ueHit = gameProfiles.findPrimaryGameExe(ueDir, 4, 'Neon Strike', {
      minBytes: 1024,
      requireValidPe: true
    });
    assert.ok(ueHit, 'Expected Unreal Shipping GUI binary to be detected');
    assert.equal(ueHit.processName, 'NeonStrike-Win64-Shipping.exe');
    assert.equal(ueHit.subsystem, 'GUI');
    assert.match(ueHit.engineHint, /Unreal Engine/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// =========================================================================
// 2. End-to-End Multi-Storefront Manifest & Registry Scanner
// =========================================================================
test('detectInstalledGames scans Steam, Epic, Riot YAML, Xbox GDK, and Registry while filtering non-games', () => {
  const tmp = makeTempDir('sn-detect-');
  try {
    // --- Steam fixture ---
    const steamRoot = path.join(tmp, 'Steam');
    const steamapps = path.join(steamRoot, 'steamapps');
    writeFileEnsure(
      path.join(steamapps, 'libraryfolders.vdf'),
      `"libraryfolders"\n{\n  "0"\n  {\n    "path" "${steamRoot.replace(/\\/g, '\\\\')}"\n  }\n}\n`
    );
    // Non-game AppID in denylist: Wallpaper Engine (431960)
    writeFileEnsure(
      path.join(steamapps, 'appmanifest_431960.acf'),
      `"AppState"\n{\n  "appid" "431960"\n  "name" "Wallpaper Engine"\n  "StateFlags" "4"\n  "installdir" "wallpaper_engine"\n}\n`
    );
    writeFileEnsure(
      path.join(steamapps, 'common', 'wallpaper_engine', 'wallpaper64.exe'),
      buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 8192 })
    );
    // Uninstalled Steam manifest (StateFlags 0)
    writeFileEnsure(
      path.join(steamapps, 'appmanifest_999999.acf'),
      `"AppState"\n{\n  "appid" "999999"\n  "name" "Ghost Game"\n  "StateFlags" "0"\n  "installdir" "GhostGame"\n}\n`
    );
    writeFileEnsure(
      path.join(steamapps, 'common', 'GhostGame', 'GhostGame.exe'),
      buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 8192 })
    );
    // Valid Steam game: Counter-Strike 2 with Source 2 signal
    writeFileEnsure(
      path.join(steamapps, 'appmanifest_730.acf'),
      `"AppState"\n{\n  "appid" "730"\n  "name" "Counter-Strike 2"\n  "StateFlags" "4"\n  "installdir" "Counter-Strike Global Offensive"\n}\n`
    );
    writeFileEnsure(
      path.join(steamapps, 'common', 'Counter-Strike Global Offensive', 'game', 'bin', 'win64', 'tier0.dll'),
      Buffer.alloc(64)
    );
    writeFileEnsure(
      path.join(steamapps, 'common', 'Counter-Strike Global Offensive', 'game', 'bin', 'win64', 'cs2.exe'),
      buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 12000 })
    );

    // --- Epic Games fixture ---
    const epicManifestsDir = path.join(tmp, 'EpicManifests');
    const epicUeDir = path.join(tmp, 'Epic', 'UE_5.4');
    writeFileEnsure(path.join(epicUeDir, 'UnrealEditor.exe'), buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 8192 }));
    // Non-game Epic engine item -> must be rejected
    writeFileEnsure(
      path.join(epicManifestsDir, 'ue54.item'),
      JSON.stringify({
        DisplayName: 'Unreal Engine 5.4',
        InstallLocation: epicUeDir,
        LaunchExecutable: 'UnrealEditor.exe',
        AppCategories: ['engines'],
        bIsIncompleteInstall: false
      })
    );
    // Incomplete Epic install -> must be rejected
    const epicIncompleteDir = path.join(tmp, 'Epic', 'HalfDownloaded');
    writeFileEnsure(path.join(epicIncompleteDir, 'HalfDownloaded.exe'), buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 8192 }));
    writeFileEnsure(
      path.join(epicManifestsDir, 'incomplete.item'),
      JSON.stringify({
        DisplayName: 'Incomplete Game',
        InstallLocation: epicIncompleteDir,
        LaunchExecutable: 'HalfDownloaded.exe',
        AppCategories: ['games'],
        bIsIncompleteInstall: true
      })
    );
    // Valid Epic game: Fortnite
    const fortniteDir = path.join(tmp, 'Epic', 'Fortnite');
    writeFileEnsure(
      path.join(fortniteDir, 'FortniteGame', 'Binaries', 'Win64', 'FortniteClient-Win64-Shipping.exe'),
      buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 16384 })
    );
    writeFileEnsure(
      path.join(epicManifestsDir, 'fortnite.item'),
      JSON.stringify({
        DisplayName: 'Fortnite',
        InstallLocation: fortniteDir,
        LaunchExecutable: 'FortniteGame/Binaries/Win64/FortniteClient-Win64-Shipping.exe',
        AppCategories: ['games'],
        bIsIncompleteInstall: false
      })
    );

    // --- Riot Metadata YAML fixture ---
    const riotInstallDir = path.join(tmp, 'DDrive', 'Riot Games', 'VALORANT', 'live');
    writeFileEnsure(
      path.join(riotInstallDir, 'ShooterGame', 'Binaries', 'Win64', 'VALORANT-Win64-Shipping.exe'),
      buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 16384 })
    );
    const riotMetadataDir = path.join(tmp, 'ProgramDataRiotMeta');
    writeFileEnsure(
      path.join(riotMetadataDir, 'valorant.live', 'valorant.live.product_settings.yaml'),
      `product_install_full_path: "${riotInstallDir.replace(/\\/g, '\\\\')}"\n`
    );

    // --- Xbox / Game Pass fixture ---
    const xboxRoot = path.join(tmp, 'XboxGames');
    const forzaContent = path.join(xboxRoot, 'ForzaHorizon5', 'Content');
    writeFileEnsure(
      path.join(forzaContent, 'ForzaHorizon5.exe'),
      buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 16384 })
    );
    writeFileEnsure(
      path.join(forzaContent, 'MicrosoftGame.config'),
      `<Game><ShellVisuals DefaultDisplayName="Forza Horizon 5" /><ExecutableList><Executable Name="ForzaHorizon5.exe" /></ExecutableList></Game>`
    );

    // --- Registry (Battle.net / GOG) fixture ---
    const diabloDir = path.join(tmp, 'BattleNet', 'Diablo IV');
    const diabloExe = path.join(diabloDir, 'Diablo IV.exe');
    writeFileEnsure(path.join(diabloDir, 'nvngx_dlss.dll'), Buffer.alloc(64));
    writeFileEnsure(diabloExe, buildSyntheticPeBuffer({ subsystem: 2, sizeBytes: 16384 }));

    const bogusRegDir = path.join(tmp, 'BogusTool');
    const bogusCliExe = path.join(bogusRegDir, 'cli_helper.exe');
    writeFileEnsure(bogusCliExe, buildSyntheticPeBuffer({ subsystem: 3, sizeBytes: 16384 }));

    const detected = gameProfiles.detectInstalledGames({
      steamRoot,
      epicManifestsDir,
      riotRoot: path.join(tmp, 'NoDefaultRiot'),
      riotMetadataDir,
      xboxGamesRoots: [xboxRoot],
      skipRegistry: true,
      registryGames: [
        { name: 'Diablo IV', dir: diabloDir, exe: diabloExe, source: 'Battle.net' },
        { name: 'Bogus CLI Tool', dir: bogusRegDir, exe: bogusCliExe, source: 'Registry' }
      ],
      minBytes: 1024
    });

    const procNames = detected.map((g) => g.processName);
    assert.ok(procNames.includes('cs2.exe'), 'Expected Steam CS2 to be detected');
    assert.ok(procNames.includes('FortniteClient-Win64-Shipping.exe'), 'Expected Epic Fortnite to be detected');
    assert.ok(procNames.includes('VALORANT-Win64-Shipping.exe'), 'Expected Riot Valorant via Metadata YAML to be detected');
    assert.ok(procNames.includes('ForzaHorizon5.exe'), 'Expected Xbox Forza Horizon 5 to be detected');
    assert.ok(procNames.includes('Diablo IV.exe'), 'Expected Battle.net Diablo IV to be detected');

    // Filtered non-games MUST NOT appear
    assert.equal(procNames.includes('wallpaper64.exe'), false, 'Wallpaper Engine (Steam AppID 431960) must be filtered out');
    assert.equal(procNames.includes('GhostGame.exe'), false, 'Uninstalled Steam game (StateFlags 0) must be filtered out');
    assert.equal(procNames.includes('UnrealEditor.exe'), false, 'Unreal Engine editor category must be filtered out');
    assert.equal(procNames.includes('HalfDownloaded.exe'), false, 'Incomplete Epic install must be filtered out');
    assert.equal(procNames.includes('cli_helper.exe'), false, 'PE CUI console binary from Registry must be filtered out');

    const cs2 = detected.find((g) => g.processName === 'cs2.exe');
    assert.equal(cs2.subsystem, 'GUI');
    assert.match(cs2.engineHint, /Source 2/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// =========================================================================
// 3. Genuine OS-Level Gaming Ultra Mode & Scheduler Priority Integration
// =========================================================================
test('getGamingUltraModeStatus and setGamingUltraMode verify all 6 Windows OS subsystems including priority_control', async () => {
  const psCalls = [];
  let simulatedActive = false;

  const mockRunPs = async (script) => {
    psCalls.push(script);
    if (script.includes('Win32PrioritySeparation') && script.includes('-Value 38')) {
      simulatedActive = true;
      return {
        code: 0,
        stdout: JSON.stringify({
          Status: 'ACTIVATED',
          Errors: '',
          Notes: 'Win32PrioritySeparation set to 0x26 (38)',
          BeforeState: { powerSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e', prioritySeparation: 2 }
        }),
        stderr: ''
      };
    }
    if (script.includes('PrevPowerSchemeGuid') && script.includes('PrevPrioritySep')) {
      simulatedActive = false;
      return {
        code: 0,
        stdout: JSON.stringify({
          Status: 'RESTORED',
          Errors: '',
          Notes: '',
          BeforeState: { active: true }
        }),
        stderr: ''
      };
    }
    // Status read-back query (exact shape produced by getGamingUltraModeStatus PowerShell script)
    const checks = [
      { id: 'power_plan', label: 'Windows Power Plan & CPU Min State', verified: simulatedActive, current: simulatedActive ? 'Ultimate Performance' : 'Balanced', target: 'Ultimate / High Performance', location: 'powercfg /getactivescheme' },
      { id: 'priority_control', label: 'Foreground Process Scheduler Priority', verified: simulatedActive, current: simulatedActive ? 'Win32PrioritySeparation=0x26 (38)' : 'Win32PrioritySeparation=0x02 (2)', target: '0x26', location: 'HKLM\\...\\Control\\PriorityControl' },
      { id: 'mmcss_network', label: 'MMCSS Network Throttling & Responsiveness', verified: simulatedActive, current: simulatedActive ? 'Throttle=4294967295 · Resp=0%' : 'Throttle=10 · Resp=20%', target: '0xFFFFFFFF', location: 'HKLM\\...\\SystemProfile' },
      { id: 'mmcss_games', label: 'MMCSS Games GPU & Thread Priority', verified: simulatedActive, current: simulatedActive ? 'GPU=8 · Priority=6 · Sched=High' : 'GPU=2 · Priority=2 · Sched=Medium', target: 'GPU=8', location: 'HKLM\\...\\Tasks\\Games' },
      { id: 'game_dvr', label: 'Background Game DVR Capture & Game Mode', verified: simulatedActive, current: simulatedActive ? 'GameDVR=0 · AppCapture=0 · GameMode=1' : 'GameDVR=1 · AppCapture=1 · GameMode=0', target: 'GameDVR=0', location: 'HKCU\\System\\GameConfigStore' },
      { id: 'wsearch', label: 'Windows Search Disk Indexer (WSearch)', verified: simulatedActive, current: simulatedActive ? 'Service: Stopped' : 'Service: Running', target: 'Stopped while gaming', location: 'Service: WSearch' }
    ];
    return {
      code: 0,
      stdout: JSON.stringify({
        Active: simulatedActive,
        PowerScheme: simulatedActive ? 'Ultimate Performance' : 'Balanced',
        PowerSchemeGuid: simulatedActive ? 'e9a42b02-d5df-448d-aa00-03f14749eb61' : '381b4222-f694-41f0-9685-ff5bb260df2e',
        AcMinCpuPercent: simulatedActive ? 100 : 5,
        PrioritySeparation: simulatedActive ? 38 : 2,
        IsHighOrUltimatePlan: simulatedActive,
        VerifiedCount: simulatedActive ? 6 : 0,
        TotalChecks: 6,
        Checks: checks
      }),
      stderr: ''
    };
  };

  // Baseline inactive status -> 6 checks, 0 verified
  const before = await optimizer.getGamingUltraModeStatus({ runPowerShellFn: mockRunPs, rigProfile: null });
  assert.equal(before.totalChecks, 6);
  assert.equal(before.verifiedCount, 0);
  assert.equal(before.active, false);
  assert.equal(before.powerSchemeGuid, '381b4222-f694-41f0-9685-ff5bb260df2e');
  assert.equal(before.activeSchemeGuid, '381b4222-f694-41f0-9685-ff5bb260df2e');
  const priorityCheckBefore = before.checks.find((c) => c.id === 'priority_control');
  assert.ok(priorityCheckBefore, 'priority_control check must be present');
  assert.equal(priorityCheckBefore.verified, false);

  // Engage Gaming Ultra -> real PS write + OS read-back confirms 6/6
  const engaged = await optimizer.setGamingUltraMode(true, { runPowerShellFn: mockRunPs, rigProfile: null, skipLedger: true });
  assert.equal(engaged.success, true);
  assert.equal(engaged.active, true);
  assert.equal(engaged.verifiedCount, 6);
  assert.equal(engaged.totalChecks, 6);
  const priorityCheckAfter = engaged.checks.find((c) => c.id === 'priority_control');
  assert.equal(priorityCheckAfter.verified, true);
  assert.match(priorityCheckAfter.current, /0x26/i);

  // Restore Balanced -> OS read-back confirms reverted
  const restored = await optimizer.setGamingUltraMode(false, { runPowerShellFn: mockRunPs, rigProfile: null, skipLedger: true });
  assert.equal(restored.success, true);
  assert.equal(restored.active, false);
  assert.equal(restored.verifiedCount, 0);
  assert.equal(restored.totalChecks, 6);
  assert.ok(psCalls.length >= 4, 'Expected status + engage + readback + restore PowerShell executions');
});

test('applyGamingSchedulerPriority applies high_foreground (0x26 + MMCSS) and cleanly restores baseline', async () => {
  const executedScripts = [];
  const mockRunPs = async (script) => {
    executedScripts.push(script);
    if (script.includes('Win32PrioritySeparation') && script.includes('38')) {
      return {
        code: 0,
        stdout: JSON.stringify({
          Success: true,
          Verified: true,
          Baseline: {
            prioritySeparation: 2,
            gpuPriority: 2,
            gamesPriority: 2,
            schedulingCategory: 'Medium',
            sfioPriority: 'Normal',
            autoGameMode: 0
          },
          Current: {
            prioritySeparation: 38,
            gpuPriority: 8,
            gamesPriority: 6,
            schedulingCategory: 'High',
            sfioPriority: 'High',
            autoGameMode: 1
          },
          Errors: ''
        }),
        stderr: ''
      };
    }
    return {
      code: 0,
      stdout: JSON.stringify({
        Success: true,
        Restored: true,
        Errors: ''
      }),
      stderr: ''
    };
  };

  const applyRes = await optimizer.applyGamingSchedulerPriority('high_foreground', { runPowerShellFn: mockRunPs });
  assert.equal(applyRes.success, true);
  assert.equal(applyRes.verified, true);
  assert.equal(applyRes.baseline.prioritySeparation, 2);
  assert.equal(applyRes.current.prioritySeparation, 38);

  const restoreRes = await optimizer.applyGamingSchedulerPriority('restore', {
    baseline: applyRes.baseline,
    runPowerShellFn: mockRunPs
  });
  assert.equal(restoreRes.success, true);
  assert.equal(restoreRes.verified, true);
  assert.equal(executedScripts.length, 2);
});

// =========================================================================
// 4. Per-Game Auto-Switch Watcher Lifecycle (Apply -> Revert -> Digest)
// =========================================================================
test('createGameProfileWatcher defaults priorityMode=high_foreground, applies OS profile, reverts on exit, and records digest', async () => {
  const tmp = makeTempDir('sn-watcher-');
  const appliedProfiles = [];
  const revertedCalls = [];
  const digests = [];

  try {
    const profile = gameProfiles.normalizeGameProfile({
      id: 'gp-val',
      name: 'Valorant',
      processName: 'VALORANT-Win64-Shipping.exe',
      powerPlan: 'ultimate_performance',
      hudCorner: 'top-left',
      autoShowHud: true
    });
    assert.equal(profile.priorityMode, 'high_foreground');

    gameProfiles.saveGameProfiles([profile], tmp);

    const watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: tmp,
      pollIntervalMs: 60000,
      onApplyProfile: async (p) => {
        appliedProfiles.push(p);
        return {
          appliedActions: [
            'Power: Ultimate Performance (OS-verified)',
            'Priority: High Foreground (0x26) + MMCSS Games',
            'HUD: top-left'
          ],
          baseline: { previousSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e', priorityBaseline: { prioritySeparation: 2 } }
        };
      },
      onRevertProfile: async (p, baseline) => {
        revertedCalls.push({ profile: p, baseline });
        return { reverted: true };
      },
      onSessionDigest: (digest) => {
        digests.push(digest);
      }
    });

    const engaged = await watcher.engageProfileManually('gp-val');
    assert.equal(engaged.success, true);
    assert.equal(appliedProfiles.length, 1);
    assert.equal(watcher.getStatus().activeProfile.priorityMode, 'high_foreground');
    assert.ok(watcher.getStatus().activeProfile.appliedActions.some((a) => a.includes('0x26')));

    const disengaged = await watcher.disengageActiveProfile();
    assert.equal(disengaged.success, true);
    assert.equal(revertedCalls.length, 1);
    assert.equal(revertedCalls[0].baseline.previousSchemeGuid, '381b4222-f694-41f0-9685-ff5bb260df2e');
    assert.equal(watcher.getStatus().activeProfile, null);
    assert.equal(digests.length, 1);
    assert.equal(digests[0].gameName, 'Valorant');

    watcher.destroy();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
