const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const appPaths = require(path.join(ROOT, 'electron', 'engines', 'app-paths.js'));
const scheduler = require(path.join(ROOT, 'electron', 'engines', 'scheduler.js'));
const ipcValidator = require(path.join(ROOT, 'electron', 'ipc-validator.js'));

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function findMatchingFiles(dir, filename, ignoredDirs = new Set(['node_modules', 'dist', 'release', '.git'])) {
  const matches = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (ignoredDirs.has(entry.name)) continue;
      matches.push(...findMatchingFiles(path.join(dir, entry.name), filename, ignoredDirs));
    } else if (entry.isFile() && entry.name.toLowerCase() === filename.toLowerCase()) {
      matches.push(path.join(dir, entry.name));
    }
  }
  return matches;
}

test('Offline fonts & strict CSP in index.html, src/main.jsx, and package.json', () => {
  const html = readText('index.html');
  assert.doesNotMatch(html, /fonts\.googleapis\.com/i);
  assert.doesNotMatch(html, /fonts\.gstatic\.com/i);

  const cspMatch = html.match(/http-equiv=["']Content-Security-Policy["'][^>]*content="([^"]+)"/i);
  assert.ok(cspMatch, 'index.html must define a Content-Security-Policy meta tag');
  const csp = cspMatch[1];

  const getDirective = (name) => {
    const m = csp.match(new RegExp(`${name}\\s+([^;]+)`, 'i'));
    return m ? m[1] : '';
  };

  const scriptSrc = getDirective('script-src');
  const styleSrc = getDirective('style-src');
  const fontSrc = getDirective('font-src');

  assert.ok(scriptSrc, 'script-src directive must be present');
  assert.doesNotMatch(scriptSrc, /'unsafe-inline'/i, 'script-src must exclude unsafe-inline');
  assert.ok(styleSrc, 'style-src directive must be present');
  assert.doesNotMatch(styleSrc, /\bhttps:/i, 'style-src must drop external https:');
  assert.ok(fontSrc, 'font-src directive must be present');
  assert.doesNotMatch(fontSrc, /\bhttps:/i, 'font-src must drop external https:');

  const mainJsx = readText('src/main.jsx');
  for (const w of [400, 500, 600, 700, 800]) {
    assert.ok(mainJsx.includes(`@fontsource/jetbrains-mono/${w}.css`), `Missing jetbrains-mono ${w}`);
    assert.ok(mainJsx.includes(`@fontsource/plus-jakarta-sans/${w}.css`), `Missing plus-jakarta-sans ${w}`);
  }
  for (const w of [400, 500, 600, 700]) {
    assert.ok(mainJsx.includes(`@fontsource/space-grotesk/${w}.css`), `Missing space-grotesk ${w}`);
  }

  const pkg = JSON.parse(readText('package.json'));
  assert.ok(pkg.dependencies['@fontsource/jetbrains-mono']);
  assert.ok(pkg.dependencies['@fontsource/plus-jakarta-sans']);
  assert.ok(pkg.dependencies['@fontsource/space-grotesk']);
});

test('Asset cleanup & icon validity (single forged-carbon.png, valid logo.png and multi-res favicon.ico)', () => {
  const srcAsset = path.join(ROOT, 'src', 'assets', 'forged-carbon.png');
  const publicDuplicate = path.join(ROOT, 'public', 'forged-carbon.png');
  assert.equal(fs.existsSync(srcAsset), true, 'src/assets/forged-carbon.png must exist');
  assert.equal(fs.existsSync(publicDuplicate), false, 'public/forged-carbon.png duplicate must be deleted');

  const matches = findMatchingFiles(ROOT, 'forged-carbon.png');
  assert.deepEqual(matches, [srcAsset], 'Strictly one forged-carbon.png may exist in source repo');

  const logoBuf = fs.readFileSync(path.join(ROOT, 'public', 'logo.png'));
  assert.ok(logoBuf.length > 1000, 'public/logo.png must be non-empty');
  assert.equal(
    logoBuf.subarray(0, 8).toString('hex'),
    '89504e470d0a1a0a',
    'public/logo.png must have a valid PNG signature'
  );

  const icoBuf = fs.readFileSync(path.join(ROOT, 'public', 'favicon.ico'));
  assert.ok(icoBuf.length > 1000, 'public/favicon.ico must be non-empty');
  assert.equal(icoBuf.readUInt16LE(0), 0, 'ICO reserved header word must be 0');
  assert.equal(icoBuf.readUInt16LE(2), 1, 'ICO type header word must be 1');

  const imageCount = icoBuf.readUInt16LE(4);
  assert.ok(imageCount >= 4, `ICO must contain multiple resolutions, found ${imageCount}`);

  const resolutions = [];
  for (let i = 0; i < imageCount; i++) {
    const dirOff = 6 + i * 16;
    const width = icoBuf[dirOff] === 0 ? 256 : icoBuf[dirOff];
    const height = icoBuf[dirOff + 1] === 0 ? 256 : icoBuf[dirOff + 1];
    const bytesInRes = icoBuf.readUInt32LE(dirOff + 8);
    const imageOffset = icoBuf.readUInt32LE(dirOff + 12);
    assert.ok(bytesInRes > 0, `ICO entry ${i} size must be > 0`);
    assert.ok(imageOffset + bytesInRes <= icoBuf.length, `ICO entry ${i} must fit within file bounds`);
    resolutions.push(`${width}x${height}`);
  }
  assert.ok(resolutions.includes('256x256'), `ICO must include 256x256 entry; got ${resolutions.join(', ')}`);
  assert.ok(resolutions.includes('32x32') && resolutions.includes('16x16'), 'ICO must include 16x16 and 32x32');
});

test('Launch-As-Admin.bat safely quotes paths with spaces/apostrophes & App.jsx removes no-op/guards strict-mode init', () => {
  const bat = readText('Launch-As-Admin.bat');
  assert.doesNotMatch(bat, /'%~dp0'/, 'Launch-As-Admin.bat must not wrap %~dp0 in single quotes for PowerShell');
  assert.match(bat, /SUITE_DIR=%~dp0/i);
  assert.match(bat, /\$env:SUITE_DIR/i);

  const appJsx = readText('src/App.jsx');
  assert.doesNotMatch(appJsx, /setIsOverlayEnabled\(\s*\(\s*prev\s*\)\s*=>\s*prev\s*\)/);
  assert.match(appJsx, /useRef\(false\)/, 'src/App.jsx must guard startup init with a ref');
  assert.match(appJsx, /hasInitializedRef\.current/, 'src/App.jsx must check hasInitializedRef.current before initApp()');
});

test('app-paths.js migrateLegacyUserData is non-destructive, non-overwriting, idempotent & preserves elevated scripts dir', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-app-paths-'));
  try {
    const canonicalDir = path.join(tmpRoot, 'SkullNeelsPCSuite');
    const legacyDirA = path.join(tmpRoot, 'PCCleanerSuite');
    const legacyDirB = path.join(tmpRoot, '.pccleaner');

    fs.mkdirSync(canonicalDir, { recursive: true });
    fs.mkdirSync(legacyDirA, { recursive: true });
    fs.mkdirSync(legacyDirB, { recursive: true });

    const files = [
      'tray_settings.json',
      'dns_profiles.json',
      'speedtest_history.json',
      'action_checkpoints.json',
      'suite_config_ledger.json',
      'network_security_policy.json'
    ];

    // Pre-existing canonical file that MUST NOT be overwritten
    const canonicalExisting = JSON.stringify({ canonical: true, version: 99 });
    fs.writeFileSync(path.join(canonicalDir, 'tray_settings.json'), canonicalExisting, 'utf8');

    // Legacy files across two legacy candidate directories
    fs.writeFileSync(path.join(legacyDirA, 'tray_settings.json'), JSON.stringify({ legacy: true }), 'utf8');
    fs.writeFileSync(path.join(legacyDirA, 'dns_profiles.json'), JSON.stringify([{ name: 'LegacyDNS' }]), 'utf8');
    fs.writeFileSync(path.join(legacyDirA, 'speedtest_history.json'), JSON.stringify([{ dl: 500 }]), 'utf8');
    fs.writeFileSync(path.join(legacyDirB, 'action_checkpoints.json'), JSON.stringify([{ id: 'cp-1' }]), 'utf8');
    fs.writeFileSync(path.join(legacyDirB, 'suite_config_ledger.json'), JSON.stringify({ entries: [{ id: 'e1' }] }), 'utf8');
    fs.writeFileSync(path.join(legacyDirB, 'network_security_policy.json'), JSON.stringify({ blocked: [] }), 'utf8');

    const first = appPaths.migrateLegacyUserData({
      canonicalDir,
      legacyDirs: [legacyDirA, legacyDirB]
    });

    assert.equal(first.errors.length, 0);
    assert.equal(
      fs.readFileSync(path.join(canonicalDir, 'tray_settings.json'), 'utf8'),
      canonicalExisting,
      'Existing canonical file must not be overwritten'
    );

    for (const fileName of files) {
      assert.equal(fs.existsSync(path.join(canonicalDir, fileName)), true, `${fileName} must exist in canonicalDir`);
    }
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(canonicalDir, 'dns_profiles.json'), 'utf8'))[0].name,
      'LegacyDNS'
    );
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(canonicalDir, 'suite_config_ledger.json'), 'utf8')).entries[0].id,
      'e1'
    );

    // Non-destructive: source legacy files remain intact
    assert.equal(fs.existsSync(path.join(legacyDirA, 'dns_profiles.json')), true);
    assert.equal(fs.existsSync(path.join(legacyDirB, 'network_security_policy.json')), true);

    // Idempotent second run migrates 0 files and preserves all data
    const second = appPaths.migrateLegacyUserData({
      canonicalDir,
      legacyDirs: [legacyDirA, legacyDirB]
    });
    assert.equal(second.migrated.length, 0, 'Second migration run must be a no-op');
    assert.equal(second.errors.length, 0);

    // Verify scheduler elevated maintenance scripts dir remains ProgramData\SkullNeelsPCSuite\scripts
    const elevatedDir = scheduler.getElevatedMaintenanceScriptsDir();
    assert.match(elevatedDir, /ProgramData[\\/]SkullNeelsPCSuite[\\/]scripts$/i);
    assert.match(scheduler.getMaintenanceDir(), /SkullNeelsPCSuite$/i);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('ipc-validator.js and electron/main.js guard all 15 privileged IPC channels', async () => {
  const PRIVILEGED_CHANNELS = [
    'tools:deleteFilePermanently',
    'cleaner:cleanTarget',
    'tools:uninstallApplication',
    'tools:deleteApplicationLeftovers',
    'dns:setDns',
    'network:killProcess',
    'network:blockProcess',
    'network:unblockProcess',
    'optimizer:removeStartupProgram',
    'optimizer:setServiceMode',
    'optimizer:setDebloaterTweak',
    'scheduler:create',
    'ledger:revertLedgerEntry',
    'tools:updateWingetPackage',
    'tools:revealWifiKey'
  ];

  const mainJs = readText('electron/main.js');
  assert.match(mainJs, /require\(['"]\.\/ipc-validator['"]\)/);

  for (const channel of PRIVILEGED_CHANNELS) {
    assert.equal(typeof ipcValidator.CHANNEL_VALIDATORS[channel], 'function', `Missing validator for ${channel}`);
    const escaped = channel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wiredRegex = new RegExp(`ipcMain\\.handle\\(\\s*['"]${escaped}['"]\\s*,\\s*ipcValidator\\.guard\\(\\s*['"]${escaped}['"]`);
    assert.match(mainJs, wiredRegex, `Channel ${channel} must be wrapped with ipcValidator.guard in electron/main.js`);
  }

  const oversizedStr = 'A'.repeat(5000);
  const oversizedArray = (n) => Array.from({ length: n }, (_, i) => `C:\\Temp\\item_${i}.txt`);

  const cases = [
    {
      channel: 'tools:deleteFilePermanently',
      valid: ['C:\\Temp\\example.tmp'],
      invalid: [
        ['relative/path.txt'],
        ['C:\\Temp\\bad\0.txt'],
        ['C:\\Temp\\..\\Windows\\System32\\cmd.exe'],
        [`C:\\${oversizedStr}.txt`]
      ]
    },
    {
      channel: 'cleaner:cleanTarget',
      valid: [{ id: 'temp_files', category: 'general', type: 'directory', path: 'C:\\Temp\\Cache' }],
      invalid: [
        [null],
        [{ id: '', type: 'directory' }],
        [{ id: 'bad_paths', type: 'multi_path', paths: oversizedArray(40) }],
        [{ id: 'bad_path', type: 'directory', path: 'C:\\bad\0path' }]
      ]
    },
    {
      channel: 'tools:uninstallApplication',
      valid: ['Sample App', 'msiexec.exe /x {12345678-1234-1234-1234-123456789012} /qn'],
      invalid: [
        ['', 'msiexec /x {1}'],
        ['App\0Name', 'msiexec /x {1}'],
        ['Sample App', oversizedStr]
      ]
    },
    {
      channel: 'tools:deleteApplicationLeftovers',
      valid: [{
        app: { name: 'Sample App' },
        registryItems: [{ psPath: 'HKCU:\\Software\\SampleApp', kind: 'KEY', displayPath: 'HKCU\\Software\\SampleApp' }],
        fileItems: [{ path: 'C:\\Users\\Test\\AppData\\Local\\SampleApp' }]
      }],
      invalid: [
        [null],
        [{ app: { name: 'Bad\0App' } }],
        [{
          app: { name: 'Sample App' },
          fileItems: Array.from({ length: 2005 }, (_, i) => ({ path: `C:\\Temp\\f_${i}.tmp` }))
        }],
        [{
          app: { name: 'Sample App' },
          registryItems: [{ psPath: 'C:\\NotARegistryPath', kind: 'KEY' }]
        }]
      ]
    },
    {
      channel: 'dns:setDns',
      valid: ['Ethernet', ['1.1.1.1', '1.0.0.1'], ['2606:4700:4700::1111'], { dohTemplate: 'https://cloudflare-dns.com/dns-query' }],
      invalid: [
        ['Ethernet', ['999.999.999.999'], []],
        ['Ethernet', ['8.8.8.8;whoami'], []],
        ['Ethernet', [], []],
        ['Ethernet', Array.from({ length: 12 }, () => '1.1.1.1'), []],
        ['Ethernet', ['1.1.1.1'], [], { dohTemplate: 'http://insecure.example/dns-query' }]
      ]
    },
    {
      channel: 'network:killProcess',
      valid: [4321],
      invalid: [[0], [4], [-1], ['123;whoami'], [NaN], [1.5], [4194305], ['4321\0']]
    },
    {
      channel: 'network:blockProcess',
      valid: [{ pid: 4321, processName: 'badproc.exe', processPath: 'C:\\Temp\\badproc.exe', reason: 'Suspicious beacon' }],
      invalid: [
        [null],
        [{ pid: 4, processName: 'System' }],
        [{ pid: -1, processName: 'bad.exe' }],
        [{ pid: '123;whoami', processName: 'bad.exe' }],
        [{ pid: NaN, processName: 'bad.exe' }],
        [{ processName: 'bad\0.exe' }],
        [{ processPath: 'relative\\bad.exe' }]
      ]
    },
    {
      channel: 'network:unblockProcess',
      valid: [{ id: 'rule-123', processName: 'goodapp.exe', markTrusted: false }],
      invalid: [
        [{}],
        [{ id: 'bad\0id' }],
        [{ processPath: 'not-absolute.exe' }],
        [{ id: 'rule-1', markTrusted: 'yes' }]
      ]
    },
    {
      channel: 'optimizer:removeStartupProgram',
      valid: ['ExampleUpdater', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'],
      invalid: [
        ['', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'],
        ['Updater', 'HKLM:\\SYSTEM\\CurrentControlSet\\Services'],
        ['Updater', 'C:\\Users\\..\\evil.lnk'],
        ['Updater\0', 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\x.lnk']
      ]
    },
    {
      channel: 'optimizer:setServiceMode',
      valid: ['DiagTrack', 'Disabled'],
      invalid: [
        ['DiagTrack;whoami', 'Disabled'],
        ['DiagTrack', 'Deleted'],
        ['', 'Manual']
      ]
    },
    {
      channel: 'optimizer:setDebloaterTweak',
      valid: ['disable_telemetry', true],
      invalid: [
        ['bad tweak id!', true],
        ['disable_telemetry', 'true'],
        ['', false]
      ]
    },
    {
      channel: 'scheduler:create',
      valid: ['daily', '03:30'],
      invalid: [
        ['hourly', '03:30'],
        ['daily', '25:99'],
        ['weekly', '03:30;calc.exe']
      ]
    },
    {
      channel: 'ledger:revertLedgerEntry',
      valid: ['ledger-entry-2026-001'],
      invalid: [[''], ['bad\0id'], [oversizedStr], [123]]
    },
    {
      channel: 'tools:updateWingetPackage',
      valid: ['Git.Git', { interactive: false, name: 'Git' }],
      invalid: [
        ['Git.Git && whoami', {}],
        ['', {}],
        ['Git.Git', { interactive: 'no' }]
      ]
    },
    {
      channel: 'tools:revealWifiKey',
      valid: ['Home_WiFi-5G'],
      invalid: [
        [''],
        ['MyWifi;netsh'],
        ['MyWifi\0Key'],
        ['A'.repeat(65)]
      ]
    }
  ];

  for (const tc of cases) {
    let calls = 0;
    const wrapped = ipcValidator.guard(tc.channel, async () => {
      calls += 1;
      return { success: true };
    });

    const okRes = await wrapped({}, ...tc.valid);
    assert.equal(okRes.success, true, `Valid payload for ${tc.channel} must pass`);
    assert.equal(calls, 1, `Valid payload for ${tc.channel} must invoke handler`);

    for (const badArgs of tc.invalid) {
      const before = calls;
      const badRes = await wrapped({}, ...badArgs);
      assert.equal(badRes.success, false, `Invalid payload ${JSON.stringify(badArgs)} for ${tc.channel} must fail`);
      assert.match(
        badRes.error,
        /^Invalid IPC arguments:/,
        `Invalid payload for ${tc.channel} must return Invalid IPC arguments error`
      );
      assert.equal(calls, before, `Handler must NOT be called for invalid payload on ${tc.channel}`);
    }
  }
});

test('GitHub Actions CI workflow (.github/workflows/ci.yml) covers build, verify, test, and tag release', () => {
  const yml = readText('.github/workflows/ci.yml');
  assert.match(yml, /runs-on:\s*windows-latest/);
  assert.match(yml, /push:/);
  assert.match(yml, /pull_request:/);
  assert.match(yml, /'v\*'/);
  assert.match(yml, /npm ci/);
  assert.match(yml, /npm run verify:ac/);
  assert.match(yml, /npm test/);
  assert.match(yml, /npm run build:native/);
  assert.match(yml, /npx vite build|npm run build/);
  assert.match(yml, /startsWith\(github\.ref,\s*'refs\/tags\/v'\)/);
  assert.match(yml, /npx electron-builder --win nsis --x64 --publish never|npm run dist:installer/);
  assert.match(yml, /verify-signatures\.ps1/);
  assert.match(yml, /SHA256SUMS\.txt/);
  assert.match(yml, /action-gh-release/);
});

test('src/index.css defines semantic CSS custom properties and covers all 18 theme IDs', () => {
  const css = readText('src/index.css');
  for (const token of ['--surface-card', '--surface-well', '--text-primary', '--text-muted', '--border-subtle']) {
    assert.ok(css.includes(`${token}:`), `src/index.css must define ${token}`);
  }

  const themesSrc = readText('src/themes/themes.js');
  const themeIds = [...themesSrc.matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.equal(themeIds.length, 18, `Expected 18 theme IDs in src/themes/themes.js, found ${themeIds.length}`);

  for (const id of themeIds) {
    assert.ok(
      css.includes(`data-theme="${id}"`),
      `src/index.css must include selector coverage for theme "${id}"`
    );
  }
});
