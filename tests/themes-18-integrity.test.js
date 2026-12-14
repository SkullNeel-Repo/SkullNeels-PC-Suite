const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const extensionsAudit = require('../electron/engines/extensions-audit');
const gameProfiles = require('../electron/engines/game-profiles');

const ROOT = process.cwd();

async function loadThemeModules() {
  const themesSrc = fs.readFileSync(path.join(ROOT, 'src/themes/themes.js'), 'utf8');
  const themesDataUrl = `data:text/javascript;base64,${Buffer.from(themesSrc, 'utf8').toString('base64')}`;
  const [themesMod, profilesMod, signaturesMod] = await Promise.all([
    import(themesDataUrl),
    import(pathToFileURL(path.join(ROOT, 'src/themes/theme3dProfiles.mjs')).href),
    import(pathToFileURL(path.join(ROOT, 'src/themes/themeSignatures.mjs')).href)
  ]);
  return {
    APP_THEMES: themesMod.APP_THEMES,
    THEME_3D_PROFILES: profilesMod.THEME_3D_PROFILES,
    THEME_SIGNATURES: signaturesMod.THEME_SIGNATURES,
    THEME_SIGNATURE_ORDER: signaturesMod.THEME_SIGNATURE_ORDER,
    contrastRatio: signaturesMod.contrastRatio
  };
}

test('All 18 themes have exact 1:1 parity across APP_THEMES, 3D profiles, signatures, emblems, and backdrops', async () => {
  const { APP_THEMES, THEME_3D_PROFILES, THEME_SIGNATURES, THEME_SIGNATURE_ORDER } = await loadThemeModules();
  assert.equal(APP_THEMES.length, 18, 'Expected 18 APP_THEMES');
  assert.equal(THEME_SIGNATURE_ORDER.length, 18, 'Expected 18 THEME_SIGNATURES');

  const emblemSrc = fs.readFileSync(path.join(ROOT, 'src/components/ThemeSignatureEmblem.jsx'), 'utf8');
  const backdropSrc = fs.readFileSync(path.join(ROOT, 'src/components/ThemeSignatureBackdrop.jsx'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

  for (const theme of APP_THEMES) {
    assert.ok(THEME_3D_PROFILES[theme.id], `Missing 3D profile for ${theme.id}`);
    assert.ok(THEME_SIGNATURES[theme.id], `Missing signature metadata for ${theme.id}`);
    assert.ok(emblemSrc.includes(`'${theme.id}':`), `Missing SVG emblem renderer for ${theme.id}`);
    assert.ok(backdropSrc.includes(`'${theme.id}':`), `Missing architectural backdrop renderer for ${theme.id}`);

    if (theme.id !== 'forged-carbon') {
      const selector = `:root[data-theme="${theme.id}"] {`;
      const startIdx = cssSrc.indexOf(selector);
      assert.ok(startIdx >= 0, `Missing CSS token block for ${theme.id}`);
      const endIdx = cssSrc.indexOf('}', startIdx);
      const block = cssSrc.slice(startIdx, endIdx);
      assert.ok(
        block.includes('--accent-text:'),
        `Theme "${theme.id}" must declare --accent-text in src/index.css to prevent Forged Carbon orange accent leak`
      );
    }
  }
});

test('All 18 themes meet strict WCAG contrast for primary text, accent text, and primary CTA buttons', async () => {
  const { APP_THEMES, THEME_SIGNATURES, contrastRatio } = await loadThemeModules();

  for (const theme of APP_THEMES) {
    const sig = THEME_SIGNATURES[theme.id];
    const primaryContrast = contrastRatio(sig.primaryTextHex, sig.cardSampleBg);
    const accentContrast = contrastRatio(sig.accentTextHex, sig.cardSampleBg);
    const buttonContrast = contrastRatio(theme.btnText, theme.accentHex);

    assert.ok(
      primaryContrast >= 7.0,
      `Theme ${theme.id} primary text contrast ${primaryContrast}:1 is below 7.0:1 (${sig.primaryTextHex} on ${sig.cardSampleBg})`
    );
    assert.ok(
      accentContrast >= 4.5,
      `Theme ${theme.id} accent text contrast ${accentContrast}:1 is below 4.5:1 (${sig.accentTextHex} on ${sig.cardSampleBg})`
    );
    assert.ok(
      buttonContrast >= 4.5,
      `Theme ${theme.id} CTA button contrast ${buttonContrast}:1 is below 4.5:1 (${theme.btnText} on ${theme.accentHex})`
    );
  }
});

test('Ambient & interactive theme backdrop animations respect prefers-reduced-motion and visual sleep mode', () => {
  const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  for (const cls of [
    'theme-spin-slow',
    'theme-spin-reverse',
    'theme-arc-pulse',
    'theme-ruby-shimmer',
    'theme-matrix-fall',
    'theme-float-ambient',
    'theme-symbiote-pulse',
    'theme-glitch-shift'
  ]) {
    assert.ok(
      cssSrc.includes(`:root:not([data-visual-mode="reduced_motion"]):not([data-visual-sleep="true"]) .${cls}`),
      `Expected reduced-motion & visual-sleep gate for .${cls}`
    );
    assert.ok(
      cssSrc.slice(cssSrc.lastIndexOf('data-visual-sleep="true"')).includes(`.${cls}`),
      `Expected visual-sleep pause rule for .${cls}`
    );
  }
  assert.ok(
    cssSrc.includes('.theme-parallax-layer') && cssSrc.includes('.theme-interactive-aura'),
    'Expected interactive parallax and aura styles in src/index.css'
  );
});

test('Browser extension audit resolves _locales __MSG_*__, Preferences hints, and known IDs from user report', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-ext-test-'));
  try {
    // 1) Locale __MSG_*__ case-insensitive resolution with UTF-8 BOM
    const localeDir = path.join(tmpDir, 'ext_locale', '_locales', 'en_US');
    fs.mkdirSync(localeDir, { recursive: true });
    fs.writeFileSync(
      path.join(localeDir, 'messages.json'),
      '\uFEFF' + JSON.stringify({
        extName: { message: 'uBlock Origin' },
        extShortDesc: { message: 'Finally, an efficient wide-spectrum content blocker.' }
      }),
      'utf8'
    );

    const localeRes = extensionsAudit.resolveExtensionIdentity(
      { name: '__MSG_EXTNAME__', description: '__MSG_extShortDesc__', default_locale: 'en_US' },
      { extensionId: 'cjpalhdlnbpafiamejdnhcphjbkeiagm', installPath: path.join(tmpDir, 'ext_locale') }
    );
    assert.equal(localeRes.name, 'uBlock Origin');
    assert.equal(localeRes.resolutionSource, 'locales');
    assert.equal(localeRes.isUnresolvedId, false);

    // 2) All 4 user-reported raw Chromium IDs resolve to real verified names even if _locales are missing
    const expectedIds = {
      ahmpjcflkgiildlgicmcieglgoilbfdp: 'IDM Integration Module',
      nimlmejbmnecnaghgmbahmbaddhjbecg: 'Malwarebytes Browser Guard',
      ohahllgiabjaoigichmmfljhkcfikeof: 'AdBlocker Ultimate',
      ghbmnnjooekpmoecnnnilnnbdlolhkhi: 'Google Docs Offline'
    };
    for (const [extId, expectedName] of Object.entries(expectedIds)) {
      const res = extensionsAudit.resolveExtensionIdentity(
        { name: '__MSG_appName__', description: '' },
        { extensionId: extId, installPath: path.join(tmpDir, 'missing_dir') }
      );
      assert.equal(res.name, expectedName, `Expected ${extId} to resolve to ${expectedName}`);
      assert.equal(res.resolutionSource, 'catalog');
      assert.equal(res.isUnresolvedId, false);
    }

    // 3) Profile Preferences cache resolves unknown IDs when manifest uses missing __MSG_
    const prefRes = extensionsAudit.resolveExtensionIdentity(
      { name: '__MSG_missing_key__' },
      {
        extensionId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        installPath: path.join(tmpDir, 'missing_dir'),
        preferenceHint: { name: 'Custom Enterprise Helper', description: 'Internal policy extension' }
      }
    );
    assert.equal(prefRes.name, 'Custom Enterprise Helper');
    assert.equal(prefRes.resolutionSource, 'preferences');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Game executable discovery parses Steam/Epic manifests, formats titles, and rejects protected processes', () => {
  assert.equal(gameProfiles.suggestGameNameFromExe('VALORANT-Win64-Shipping.exe'), 'Valorant');
  assert.equal(gameProfiles.suggestGameNameFromExe('Cyberpunk2077.exe'), 'Cyberpunk 2077');

  const makePeStub = (bytes = 256) => {
    const buf = Buffer.alloc(Math.max(256, bytes), 0);
    buf.write('MZ', 0, 'ascii');
    buf.writeUInt32LE(0x80, 0x3C);
    buf.write('PE\0\0', 0x80, 'ascii');
    buf.writeUInt16LE(0x8664, 0x84);
    buf.writeUInt16LE(0x00F0, 0x94);
    buf.writeUInt16LE(0x020B, 0x98);
    buf.writeUInt16LE(2, 0xDC);
    return buf;
  };

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-game-test-'));
  try {
    const steamApps = path.join(tmpDir, 'Steam', 'steamapps');
    const gameDir = path.join(steamApps, 'common', 'Counter-Strike Global Offensive', 'game', 'bin', 'win64');
    fs.mkdirSync(gameDir, { recursive: true });
    fs.writeFileSync(path.join(gameDir, 'cs2.exe'), makePeStub(256));
    // Protected anti-cheat binary placed inside game folder must never be chosen
    fs.writeFileSync(path.join(gameDir, 'EasyAntiCheat.exe'), makePeStub(10 * 1024));
    fs.writeFileSync(
      path.join(steamApps, 'libraryfolders.vdf'),
      `"libraryfolders"\n{\n  "0"\n  {\n    "path" "${path.join(tmpDir, 'Steam').replace(/\\/g, '\\\\')}"\n  }\n}`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(steamApps, 'appmanifest_730.acf'),
      `"AppState"\n{\n  "appid" "730"\n  "name" "Counter-Strike 2"\n  "installdir" "Counter-Strike Global Offensive"\n}`,
      'utf8'
    );

    const epicManifests = path.join(tmpDir, 'EpicManifests');
    const epicGameDir = path.join(tmpDir, 'EpicGames', 'RocketLeague', 'Binaries', 'Win64');
    fs.mkdirSync(epicManifests, { recursive: true });
    fs.mkdirSync(epicGameDir, { recursive: true });
    fs.writeFileSync(path.join(epicGameDir, 'RocketLeague.exe'), makePeStub(256));
    fs.writeFileSync(
      path.join(epicManifests, 'rocket.item'),
      JSON.stringify({
        DisplayName: 'Rocket League',
        InstallLocation: path.join(tmpDir, 'EpicGames', 'RocketLeague'),
        LaunchExecutable: 'Binaries/Win64/RocketLeague.exe'
      }),
      'utf8'
    );
    // Protected Riot Vanguard entry must be ignored
    fs.writeFileSync(
      path.join(epicManifests, 'vanguard.item'),
      JSON.stringify({
        DisplayName: 'Vanguard',
        InstallLocation: path.join(tmpDir, 'EpicGames'),
        LaunchExecutable: 'vgc.exe'
      }),
      'utf8'
    );

    const detected = gameProfiles.detectInstalledGames({
      steamRoot: path.join(tmpDir, 'Steam'),
      epicManifestsDir: epicManifests,
      riotRoot: path.join(tmpDir, 'NoRiot')
    });

    const cs2 = detected.find((g) => g.processName.toLowerCase() === 'cs2.exe');
    const rl = detected.find((g) => g.processName.toLowerCase() === 'rocketleague.exe');
    const vgc = detected.find((g) => g.processName.toLowerCase() === 'vgc.exe');
    assert.ok(cs2, 'Expected Steam cs2.exe to be auto-detected');
    assert.equal(cs2.name, 'Counter-Strike 2');
    assert.equal(cs2.source, 'Steam');
    assert.ok(rl, 'Expected Epic RocketLeague.exe to be auto-detected');
    assert.equal(rl.name, 'Rocket League');
    assert.equal(rl.source, 'Epic Games');
    assert.equal(vgc, undefined, 'Protected anti-cheat process vgc.exe must never be offered');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
