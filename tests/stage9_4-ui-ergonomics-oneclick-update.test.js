const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');

const REPO_ROOT = path.resolve(__dirname, '..');
const updater = require('../electron/engines/updater');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('Stage 9.4: updater.js builds detached silent /S -Verb RunAs -Wait handoff with --show-window --post-update relaunch and zero .ps1 files', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage94-updater-'));
  try {
    const stagingDir = updater.getUpdatesStagingDir(tmpRoot);
    const installerPath = path.join(stagingDir, 'SkullNeels-PC-Suite-Setup-1.4.0-x64.exe');
    const payload = Buffer.from('MZ-verified-setup-1.4.0');
    fs.writeFileSync(installerPath, payload);
    const sha256 = crypto.createHash('sha256').update(payload).digest('hex');

    const cmd = updater.buildDecoupledLaunchCommand(installerPath, 51515, {
      relaunchExePath: 'C:\\Program Files\\SkullNeel\'s PC Suite\\SkullNeel\'s PC Suite.exe'
    });
    assert.equal(cmd.spawnOptions.detached, true);
    assert.equal(cmd.spawnOptions.stdio, 'ignore');
    assert.equal(cmd.spawnOptions.windowsHide, true);
    const encMatch = /-EncodedCommand\s+([A-Za-z0-9+/=]+)/.exec(cmd.args.join(' '));
    assert.ok(encMatch, 'Command must pass -EncodedCommand to PowerShell');
    const decodedScript = Buffer.from(encMatch[1], 'base64').toString('utf16le');
    assert.match(decodedScript, /Wait-Process -Id 51515 -Timeout 12/i);
    assert.match(decodedScript, /Start-Sleep -Milliseconds 600/i);
    assert.match(decodedScript, /'\/S'/);
    assert.match(decodedScript, /Verb='RunAs'/i);
    assert.match(decodedScript, /Start-Process\s+@q/i);
    assert.match(decodedScript, /\$p-and\$p\.ExitCode-eq 0/i);
    assert.match(decodedScript, /--show-window.*--post-update/i);
    assert.equal(/\.ps1/i.test(decodedScript), false, 'Must never write or execute .ps1 scripts on disk');

    // Refuses unverified / tampered installer
    const badPath = path.join(stagingDir, 'SkullNeels-PC-Suite-Setup-9.9.9-x64.exe');
    fs.writeFileSync(badPath, Buffer.from('tampered-binary'));
    const refused = await updater.launchVerifiedInstaller(badPath, {
      expectedPath: badPath,
      expectedSha256: sha256
    });
    assert.equal(refused.success, false);
    assert.equal(refused.tampered, true);
    assert.equal(fs.existsSync(badPath), false, 'Tampered installer must be deleted immediately');

    // Valid launch via mock spawnFn
    let spawned = null;
    const fakeSpawn = (exe, args, opts) => {
      spawned = { exe, args, opts };
      const child = new EventEmitter();
      child.pid = 77777;
      child.unref = () => {};
      return child;
    };
    const okRes = await updater.launchVerifiedInstaller(installerPath, {
      expectedPath: installerPath,
      expectedSha256: sha256,
      pid: 51515,
      spawnFn: fakeSpawn
    });
    assert.equal(okRes.success, true);
    assert.equal(okRes.pid, 77777);
    assert.ok(spawned);
    assert.equal(typeof updater.performOneClickUpdate, 'function');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Stage 9.4: main.js forces windowed launch on --show-window / --post-update and passes forcePostUpdate', () => {
  const mainJs = readRepoFile('electron/main.js');
  assert.match(mainJs, /--show-window/);
  assert.match(mainJs, /--post-update/);
  assert.match(mainJs, /forcePostUpdate:\s*process\.argv\.includes\('--post-update'\)/);
  assert.match(mainJs, /ipcMain\.handle\('updater:oneClickUpdate',\s*ipcValidator\.guard\('updater:oneClickUpdate'/);

  const postUpdate = updater.getPostUpdateChangelog({
    currentVersion: '1.4.0',
    lastSeenAppVersion: '',
    settingsExisted: false,
    forcePostUpdate: true,
    changelogData: {
      schemaVersion: 1,
      releases: [
        {
          version: '1.4.0',
          changes: ['1-click silent self-update'],
          fixes: ['Fixed header icons']
        }
      ]
    }
  });
  assert.equal(postUpdate.shouldShow, true);
  assert.deepEqual(postUpdate.changes, ['1-click silent self-update']);
});

test('Stage 9.4: Header.jsx removes Hide to Tray button, deduplicates RAM icon, and places Update pill next to version badge', () => {
  const headerJsx = readRepoFile('src/components/Header.jsx');
  assert.equal(/Hide to Windows System Tray/i.test(headerJsx), false, 'Hide to Tray button must be removed');
  const winControlsMatch = headerJsx.match(/Minimal Glass Window Controls[\s\S]*?<\/header>/);
  assert.ok(winControlsMatch, 'Window controls section should exist');
  assert.equal(/onHideToTray/.test(winControlsMatch[0]), false, 'Window controls must not contain Hide to Tray');

  // Verify legacy duplicate <Cpu> icon inside any RAM top-bar display stays removed
  const ramBlockMatch = headerJsx.match(/<Icon3D name="ram"[\s\S]{0,400}?RAM<\/span>/);
  if (ramBlockMatch) {
    assert.equal(/<Cpu\b/.test(ramBlockMatch[0]), false, 'Duplicate <Cpu> icon inside RAM display must be removed');
  } else {
    assert.equal(/<Cpu\b/.test(headerJsx), false, 'Header must not reintroduce legacy <Cpu> icon');
  }

  // Verify Update pill is right after versionBadgeText in top-left header
  const topLeftMatch = headerJsx.match(/\{versionBadgeText && \([\s\S]{0,1200}?onOneClickUpdate/);
  assert.ok(topLeftMatch, 'Update pill wired to onOneClickUpdate should sit immediately after versionBadgeText');
});

test('Stage 9.4: CommandPaletteModal is blank when empty and searchCatalog resolves deep tab + subtab + focusTargetId', async () => {
  const paletteJsx = readRepoFile('src/components/CommandPaletteModal.jsx');
  assert.match(paletteJsx, /const hasQuery = query\.trim\(\)\.length > 0/);
  assert.match(paletteJsx, /if \(!hasQuery\) return \[\]/);
  assert.match(paletteJsx, /\{hasQuery && \(/);

  const catalogSrc = readRepoFile('src/utils/searchCatalog.js');
  const { SEARCH_CATALOG, searchCatalog } = await import(
    `data:text/javascript;base64,${Buffer.from(catalogSrc, 'utf8').toString('base64')}`
  );

  assert.ok(SEARCH_CATALOG.length >= 20);
  assert.deepEqual(searchCatalog(''), [], 'Empty query must return 0 results');
  assert.deepEqual(searchCatalog('   '), [], 'Whitespace query must return 0 results');

  const cases = [
    { q: 'dism', tab: 'cleaner', subTab: 'system', focusTargetId: 'cleaner-system-dism' },
    { q: 'winget', tab: 'appstore', subTab: 'updates', focusTargetId: 'apps-winget' },
    { q: 'dns leak', tab: 'network', subTab: 'dns', focusTargetId: 'security-dns-leak' },
    { q: 'hibernation', tab: 'optimizer', subTab: 'debloaters', focusTargetId: 'debloater-hibernation' },
    { q: 'revert all', tab: 'security', subTab: 'checkpoints', focusTargetId: 'security-config-ledger' }
  ];

  for (const c of cases) {
    const results = searchCatalog(c.q);
    assert.ok(results.length > 0, `Expected searchCatalog("${c.q}") to return matches`);
    assert.equal(results[0].tab, c.tab, `Query "${c.q}" tab mismatch`);
    assert.equal(results[0].subTab, c.subTab, `Query "${c.q}" subTab mismatch`);
    assert.equal(results[0].focusTargetId, c.focusTargetId, `Query "${c.q}" focusTargetId mismatch`);
  }
});

test('Stage 9.4: StickyActionBar.jsx exists and is wired across all multi-select views', () => {
  const stickyBar = readRepoFile('src/components/StickyActionBar.jsx');
  assert.match(stickyBar, /sticky bottom-0/);

  const wiredFiles = [
    'src/tabs/GeneralCleanTab.jsx',
    'src/tabs/SystemCleanTab.jsx',
    'src/tabs/BrowserCleanTab.jsx',
    'src/components/tools/LargeFilesPanel.jsx',
    'src/components/tools/DuplicateHunterPanel.jsx',
    'src/components/tools/OrphanShortcutsPanel.jsx',
    'src/tabs/OptimisationTab.jsx',
    'src/tabs/WindowsDebloaterTab.jsx',
    'src/components/tools/WingetUpdatesPanel.jsx',
    'src/components/tools/AppUninstallerPanel.jsx'
  ];

  for (const rel of wiredFiles) {
    const src = readRepoFile(rel);
    assert.match(src, /StickyActionBar/, `${rel} must import and render StickyActionBar`);
  }
});
