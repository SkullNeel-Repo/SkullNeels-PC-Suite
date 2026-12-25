const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const REPO_ROOT = path.resolve(__dirname, '..');
const updater = require(path.join(REPO_ROOT, 'electron', 'engines', 'updater.js'));

function createMockRequester(handlerFn) {
  return (reqOpts, onRes) => {
    const urlStr = `${reqOpts.protocol}//${reqOpts.hostname}${reqOpts.path}`;
    const req = new EventEmitter();
    req.destroyed = false;
    req.destroy = (err) => {
      req.destroyed = true;
      if (err) setImmediate(() => req.emit('error', err));
    };
    req.end = () => {
      setImmediate(() => {
        if (req.destroyed) return;
        const spec = handlerFn(urlStr, reqOpts);
        if (!spec) {
          const res = new PassThrough();
          res.statusCode = 404;
          res.headers = {};
          onRes(res);
          res.end('Not Found');
          return;
        }
        const res = new PassThrough();
        res.statusCode = spec.statusCode || 200;
        res.headers = spec.headers || {};
        onRes(res);
        if (spec.chunks) {
          for (const ch of spec.chunks) res.write(ch);
          res.end();
        } else {
          res.end(spec.body ?? '');
        }
      });
    };
    return req;
  };
}

test('v1.2.0 through v1.4.4 frozen self-updaters 100% accept and verify the v2.0.0 GitHub Release contract', async () => {
  const { formatReleaseNotesMarkdown, verifyReleaseArtifactsCompatibility } = await import(
    pathToFileURL(path.join(REPO_ROOT, 'scripts', 'sync-version.mjs')).href
  );

  // 1. Format actual v2.0.0 release notes from CHANGELOG.json
  const notesMd = formatReleaseNotesMarkdown({ rootDir: REPO_ROOT, version: '2.0.0' });
  assert.match(notesMd, /### What's New/);
  assert.match(notesMd, /### Fixes/);
  assert.match(notesMd, /\*\*Full Changelog\*\*: https:\/\/github\.com\/SkullNeel-Repo\/SkullNeels-PC-Suite\/compare\/v1\.4\.4\.\.\.v2\.0\.0/);

  // 2. Simulate built v2.0.0 release folder (Setup exe + SHA256SUMS.txt + RELEASE_NOTES.md)
  const tmpReleaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-v200-compat-'));
  try {
    const setupName = 'SkullNeels-PC-Suite-Setup-2.0.0-x64.exe';
    const setupBytes = Buffer.from('MZ-SKULLNEEL-V200-STABLE-NSIS-PAYLOAD');
    const setupSha = crypto.createHash('sha256').update(setupBytes).digest('hex');
    fs.writeFileSync(path.join(tmpReleaseDir, setupName), setupBytes);
    fs.writeFileSync(path.join(tmpReleaseDir, 'SHA256SUMS.txt'), `${setupSha}  ${setupName}\n`, 'utf8');
    fs.writeFileSync(path.join(tmpReleaseDir, 'RELEASE_NOTES.md'), notesMd, 'utf8');

    const report = verifyReleaseArtifactsCompatibility({
      rootDir: REPO_ROOT,
      releaseDir: tmpReleaseDir,
      version: '2.0.0',
      releaseTitle: "SkullNeel's PC Suite v2.0.0"
    });

    assert.equal(report.ok, true, `v2.0.0 compatibility check failed: ${report.errors.join('; ')}`);
    assert.equal(report.tagName, 'v2.0.0');
    assert.equal(report.expectedSetupName, setupName);
    assert.equal(report.actualFileSha256, setupSha);
    assert.equal(report.upgradeMatrix.length, updater.LEGACY_COMPATIBLE_VERSIONS.length);
    for (const row of report.upgradeMatrix) {
      assert.equal(row.accepted, true, `Legacy client v${row.from} failed to accept v2.0.0`);
    }

    // 3. Reject dangerous titles containing UNSTABLE_TAG_REGEX words (e.g. "Preview" or "Dev")
    const badTitleReport = verifyReleaseArtifactsCompatibility({
      rootDir: REPO_ROOT,
      releaseDir: tmpReleaseDir,
      version: '2.0.0',
      releaseTitle: "SkullNeel's PC Suite v2.0.0 - Preview"
    });
    assert.equal(badTitleReport.ok, false);
    assert.ok(badTitleReport.errors.some(e => /UNSTABLE_TAG_REGEX/i.test(e)));
  } finally {
    fs.rmSync(tmpReleaseDir, { recursive: true, force: true });
  }
});

test('updater.js ETag (If-None-Match / 304 Not Modified) preserves GitHub API quota on repeat checks', async () => {
  updater.resetUpdaterStateForTests();
  const seenIfNoneMatch = [];
  const releaseV2 = {
    tag_name: 'v2.0.0',
    name: "SkullNeel's PC Suite v2.0.0",
    draft: false,
    prerelease: false,
    html_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/tag/v2.0.0',
    published_at: '2026-12-09T12:00:00Z',
    body: "### What's New\n- Major v2.0.0 upgrade\n### Fixes\n- Telemetry freeze fix\n",
    assets: [
      {
        name: 'SkullNeels-PC-Suite-Setup-2.0.0-x64.exe',
        browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.0.0/SkullNeels-PC-Suite-Setup-2.0.0-x64.exe',
        size: 102400
      },
      {
        name: 'SHA256SUMS.txt',
        browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.0.0/SHA256SUMS.txt',
        size: 120
      }
    ]
  };

  let callNum = 0;
  const requester = createMockRequester((_url, reqOpts) => {
    callNum++;
    seenIfNoneMatch.push(reqOpts.headers?.['If-None-Match'] || '');
    if (callNum === 1) {
      return {
        statusCode: 200,
        headers: { etag: 'W/"v200-etag-abc"' },
        body: JSON.stringify(releaseV2)
      };
    }
    return {
      statusCode: 304,
      headers: { etag: 'W/"v200-etag-abc"' },
      body: ''
    };
  });

  const first = await updater.checkForStableUpdate({
    currentVersion: '1.4.4',
    requestImpl: requester
  });
  assert.equal(first.success, true);
  assert.equal(first.updateAvailable, true);
  assert.equal(first.latestVersion, '2.0.0');
  assert.equal(first.release.isMajorUpgrade, true);

  const second = await updater.checkForStableUpdate({
    currentVersion: '1.4.4',
    requestImpl: requester
  });
  assert.equal(second.success, true);
  assert.equal(second.updateAvailable, true);
  assert.equal(second.latestVersion, '2.0.0');
  assert.equal(seenIfNoneMatch[0], '');
  assert.equal(seenIfNoneMatch[1], 'W/"v200-etag-abc"');

  updater.resetUpdaterStateForTests();
});

test('updater.js falls back cleanly to allowlisted github.com/releases/latest redirect on HTTP 403/429 rate limit', async () => {
  updater.resetUpdaterStateForTests();
  const visitedUrls = [];

  const requester = createMockRequester((urlStr) => {
    visitedUrls.push(urlStr);
    if (urlStr === updater.RELEASES_LATEST_URL) {
      return {
        statusCode: 403,
        headers: { 'x-ratelimit-remaining': '0' },
        body: '{"message":"API rate limit exceeded"}'
      };
    }
    if (urlStr === updater.RELEASES_WEB_LATEST_URL) {
      return {
        statusCode: 302,
        headers: {
          location: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/tag/v2.0.0'
        },
        body: ''
      };
    }
    return null;
  });

  const res = await updater.checkForStableUpdate({
    currentVersion: '1.4.4',
    requestImpl: requester
  });
  assert.equal(res.success, true);
  assert.equal(res.updateAvailable, true);
  assert.equal(res.resolvedViaWebFallback, true);
  assert.equal(res.latestVersion, '2.0.0');
  assert.equal(res.release.installerAsset.name, 'SkullNeels-PC-Suite-Setup-2.0.0-x64.exe');
  assert.equal(res.release.sumsAsset.name, 'SHA256SUMS.txt');
  assert.deepEqual(visitedUrls, [updater.RELEASES_LATEST_URL, updater.RELEASES_WEB_LATEST_URL]);

  // Verify fallback still rejects unstable prerelease redirects
  updater.resetUpdaterStateForTests();
  const unstableRequester = createMockRequester((urlStr) => {
    if (urlStr === updater.RELEASES_LATEST_URL) {
      return { statusCode: 429, headers: {}, body: 'rate limited' };
    }
    if (urlStr === updater.RELEASES_WEB_LATEST_URL) {
      return {
        statusCode: 302,
        headers: {
          location: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/tag/v2.1.0-beta.1'
        },
        body: ''
      };
    }
    return null;
  });

  const blocked = await updater.checkForStableUpdate({
    currentVersion: '2.0.0',
    requestImpl: unstableRequester
  });
  assert.equal(blocked.success, false);
  assert.equal(blocked.updateAvailable, false);

  updater.resetUpdaterStateForTests();
});

test('updater.js selects arm64 setup on arm64 with x64 fallback, and reuses cached SHA-256 verified installer without re-downloading', async () => {
  updater.resetUpdaterStateForTests();
  const dualAssets = [
    {
      name: 'SkullNeels-PC-Suite-Setup-2.1.0-x64.exe',
      browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SkullNeels-PC-Suite-Setup-2.1.0-x64.exe',
      size: 500
    },
    {
      name: 'SkullNeels-PC-Suite-Setup-2.1.0-arm64.exe',
      browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SkullNeels-PC-Suite-Setup-2.1.0-arm64.exe',
      size: 480
    },
    {
      name: 'SHA256SUMS.txt',
      browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SHA256SUMS.txt',
      size: 150
    }
  ];

  const x64Pick = updater.selectReleaseAssets(dualAssets, { arch: 'x64' });
  assert.equal(x64Pick.installerAsset.name, 'SkullNeels-PC-Suite-Setup-2.1.0-x64.exe');

  const armPick = updater.selectReleaseAssets(dualAssets, { arch: 'arm64' });
  assert.equal(armPick.installerAsset.name, 'SkullNeels-PC-Suite-Setup-2.1.0-arm64.exe');

  const armFallback = updater.selectReleaseAssets([dualAssets[0], dualAssets[2]], { arch: 'arm64' });
  assert.equal(armFallback.installerAsset.name, 'SkullNeels-PC-Suite-Setup-2.1.0-x64.exe');

  // Cached verified file reuse test
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-cached-reuse-'));
  const stagingDir = updater.getUpdatesStagingDir(tmpDir);
  try {
    const setupName = 'SkullNeels-PC-Suite-Setup-2.0.0-x64.exe';
    const exeBytes = Buffer.from('MZ-ALREADY-DOWNLOADED-VERIFIED-V200');
    const exeSha = crypto.createHash('sha256').update(exeBytes).digest('hex');
    const existingPath = path.join(stagingDir, setupName);
    fs.writeFileSync(existingPath, exeBytes);

    let exeDownloadHits = 0;
    const sumsUrl = 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.0.0/SHA256SUMS.txt';
    const exeUrl = `https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.0.0/${setupName}`;
    const requester = createMockRequester((urlStr) => {
      if (urlStr === sumsUrl) return { body: `${exeSha}  ${setupName}\n` };
      if (urlStr === exeUrl) {
        exeDownloadHits++;
        return { chunks: [exeBytes] };
      }
      return null;
    });

    const release = {
      version: '2.0.0',
      draft: false,
      prerelease: false,
      installerAsset: { name: setupName, url: exeUrl, size: exeBytes.length },
      sumsAsset: { name: 'SHA256SUMS.txt', url: sumsUrl, size: 100 }
    };

    const res = await updater.downloadAndVerifyUpdate({
      release,
      currentVersion: '1.4.4',
      userDataPath: tmpDir,
      destDir: stagingDir,
      requestImpl: requester
    });
    assert.equal(res.success, true);
    assert.equal(res.cached, true);
    assert.equal(res.sha256, exeSha);
    assert.equal(exeDownloadHits, 0, 'Must skip re-downloading when on-disk installer already matches fresh SHA256SUMS.txt');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    updater.resetUpdaterStateForTests();
  }
});

test('buildDecoupledLaunchCommand handles UAC cancellation gracefully and checks Uninstall registry InstallLocation', () => {
  const cmd = updater.buildDecoupledLaunchCommand('C:\\Updates\\SkullNeels-PC-Suite-Setup-2.0.0-x64.exe', 9999);
  const encMatch = /-EncodedCommand\s+([A-Za-z0-9+/=]+)/.exec(cmd.args.join(' '));
  assert.ok(encMatch);
  const ps = Buffer.from(encMatch[1], 'base64').toString('utf16le');

  assert.match(ps, /Start-Process\s+@q/i, 'Must launch installer via guarded Start-Process helper');
  assert.match(ps, /ArgumentList=\$a/i);
  assert.match(ps, /'\/S'/);
  assert.match(ps, /Verb='RunAs'/i);
  assert.match(ps, /--show-window','--post-update'|else\{'--show-window'\}/i, 'Must relaunch existing Suite if user cancels UAC or installer exits non-zero');
  assert.match(ps, /Uninstall\\\*/i, 'Must inspect Uninstall registry InstallLocation as custom-dir relaunch fallback');
  assert.ok(cmd.args.join(' ').length < 7500, 'Must stay well under Windows cmd.exe 8191-char limit');
});

test('getPostUpdateChangelog handles multi-version major jumps from v1.2.0..v1.4.4 -> v2.0.0 cleanly with deduplication', () => {
  const changelog = updater.readBundledChangelog();
  for (const oldVer of updater.LEGACY_COMPATIBLE_VERSIONS) {
    const diff = updater.getPostUpdateChangelog({
      currentVersion: '2.0.0',
      lastSeenAppVersion: oldVer,
      changelogData: changelog
    });
    assert.equal(diff.shouldShow, true, `Expected post-update changelog for ${oldVer} -> 2.0.0`);
    assert.equal(diff.isMajorUpgrade, true, `Expected isMajorUpgrade === true for ${oldVer} -> 2.0.0`);
    assert.equal(diff.currentVersion, '2.0.0');
    assert.equal(diff.previousVersion, oldVer);
    assert.equal(diff.releases[0].version, '2.0.0');
    assert.ok(diff.changes.length >= 5);
    assert.ok(diff.fixes.length >= 4);
  }
});

test('GitHub Actions CI workflow enforces native prebuild before audit, Azure Trusted Signing, safe release title, and v1.2.0-v2.0.0+ compatibility gates', () => {
  const ci = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  const buildNativeIdx = ci.indexOf('npm run build:native');
  const auditAllIdx = ci.indexOf('npm run audit:all');
  assert.ok(buildNativeIdx > 0 && auditAllIdx > buildNativeIdx, 'ci.yml must run build:native BEFORE audit:all so sn_telemetry.src.sha256 is fresh');
  assert.match(ci, /AZURE_TRUSTED_SIGNING_ENDPOINT/);
  assert.match(ci, /--verify-build-compat/);
  assert.match(ci, /--verify-release-compat[^\r\n]*--tag\b/);
  assert.match(ci, /name:\s*SkullNeel's PC Suite \$\{\{ env\.RELEASE_TAG \|\| github\.ref_name \}\}/);
  assert.match(ci, /draft:\s*false/);
  assert.match(ci, /prerelease:\s*false/);
  assert.match(ci, /make_latest:\s*true/);
  assert.match(ci, /target_version:/);
});

test('verifyBuildUpdaterCompatibility passes on real repo for v1.4.4 & v2.0.0 and catches NSIS, artifactName, Winget, and CI regressions', async () => {
  const { verifyBuildUpdaterCompatibility, syncVersion } = await import(
    pathToFileURL(path.join(REPO_ROOT, 'scripts', 'sync-version.mjs')).href
  );

  // 1. Real repo passes for current version (1.4.4) and upcoming major (2.0.0)
  const curReport = verifyBuildUpdaterCompatibility({ rootDir: REPO_ROOT, strict: true });
  assert.equal(curReport.ok, true, `Current repo build compat failed: ${curReport.errors.join('; ')}`);
  assert.equal(curReport.checked.packageBuild, true);
  assert.equal(curReport.checked.installerNsh, true);
  assert.equal(curReport.checked.updaterEngine, true);
  assert.equal(curReport.checked.changelogContinuity, true);
  assert.equal(curReport.checked.wingetManifests, true);
  assert.equal(curReport.checked.ciWorkflow, true);
  assert.ok(curReport.upgradeContinuity.length >= 6);

  const v2Report = verifyBuildUpdaterCompatibility({
    rootDir: REPO_ROOT,
    targetVersion: '2.0.0',
    strict: true,
    checkWingetVersion: false
  });
  assert.equal(v2Report.ok, true, `v2.0.0 build compat failed: ${v2Report.errors.join('; ')}`);
  assert.equal(v2Report.expectedSetupName, 'SkullNeels-PC-Suite-Setup-2.0.0-x64.exe');
  assert.equal(v2Report.upgradeContinuity.length, updater.LEGACY_COMPATIBLE_VERSIONS.length);

  // 2. Synthetic broken fixture catches every critical upgrade-breaking misconfiguration
  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-build-compat-bad-'));
  try {
    fs.mkdirSync(path.join(tmpRepo, 'build'), { recursive: true });
    fs.mkdirSync(path.join(tmpRepo, 'packaging', 'winget'), { recursive: true });
    fs.mkdirSync(path.join(tmpRepo, '.github', 'workflows'), { recursive: true });
    fs.writeFileSync(path.join(tmpRepo, 'package.json'), JSON.stringify({
      name: 'skullneels-pc-suite',
      version: '2.0.0',
      scripts: { 'dist:arm64': 'electron-builder --win nsis --arm64' },
      build: {
        appId: 'com.wrong.appid',
        productName: 'Wrong Name',
        directories: { output: 'release' },
        files: ['dist/**/*'],
        asarUnpack: [],
        nsis: {
          oneClick: true,
          perMachine: false,
          deleteAppDataOnUninstall: true,
          include: 'build/installer.nsh',
          artifactName: 'SkullNeels-PC-Suite-Setup-${version}-x64.${ext}'
        }
      }
    }, null, 2), 'utf8');
    fs.writeFileSync(
      path.join(tmpRepo, 'build', 'installer.nsh'),
      '!macro customCheckAppRunning\n  nsExec::ExecToLog \'"$SYSDIR\\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}" /F /T\'\n!macroend\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRepo, 'packaging', 'winget', 'SkullNeel.PCSuite.installer.yaml'),
      'PackageVersion: 1.4.4\nInstallers:\n  - Architecture: x64\n    InstallerUrl: https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v1.4.4/SkullNeels-PC-Suite-Setup-1.4.4-x64.exe\n',
      'utf8'
    );
    fs.writeFileSync(path.join(tmpRepo, '.github', 'workflows', 'ci.yml'), 'name: Broken CI\n', 'utf8');

    const bad = verifyBuildUpdaterCompatibility({ rootDir: tmpRepo, strict: false });
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some(e => /build\.appId/i.test(e)));
    assert.ok(bad.errors.some(e => /build\.productName/i.test(e)));
    assert.ok(bad.errors.some(e => /oneClick/i.test(e)));
    assert.ok(bad.errors.some(e => /perMachine/i.test(e)));
    assert.ok(bad.errors.some(e => /deleteAppDataOnUninstall/i.test(e)));
    assert.ok(bad.errors.some(e => /arm64/i.test(e)));
    assert.ok(bad.errors.some(e => /taskkill \/T/i.test(e)));
    assert.ok(bad.errors.some(e => /winget/i.test(e)));
    assert.ok(bad.errors.some(e => /ci\.yml/i.test(e)));

    // Winget drift is also flagged by syncVersion({ check: true })
    const syncCheck = syncVersion({
      rootDir: tmpRepo,
      targetVersion: '2.0.0',
      check: true,
      logger: { log() {}, error() {} }
    });
    assert.equal(syncCheck.ok, false);
    assert.ok(syncCheck.violations.some(v => /packaging\/winget\/SkullNeel\.PCSuite\.installer\.yaml/.test(v)));
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test('verifyReleaseArtifactsCompatibility rejects stale/duplicate setups, tag mismatches, non-PE/empty exes, bad SHA256SUMS, and validates dual x64+arm64 + sn_telemetry + v2.1.0 matrix', async () => {
  const { formatReleaseNotesMarkdown, verifyReleaseArtifactsCompatibility } = await import(
    pathToFileURL(path.join(REPO_ROOT, 'scripts', 'sync-version.mjs')).href
  );
  const notesMd = formatReleaseNotesMarkdown({ rootDir: REPO_ROOT, version: '2.0.0' });
  const tmpReleaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-artifacts-hardened-'));

  try {
    const x64Name = 'SkullNeels-PC-Suite-Setup-2.0.0-x64.exe';
    const arm64Name = 'SkullNeels-PC-Suite-Setup-2.0.0-arm64.exe';
    const x64Bytes = Buffer.from('MZ-VALID-X64-INSTALLER-V200');
    const arm64Bytes = Buffer.from('MZ-VALID-ARM64-INSTALLER-V200');
    const telemetryBytes = Buffer.from('MZ-VALID-SN-TELEMETRY-V200');
    const x64Sha = crypto.createHash('sha256').update(x64Bytes).digest('hex');
    const arm64Sha = crypto.createHash('sha256').update(arm64Bytes).digest('hex');
    const telemetrySha = crypto.createHash('sha256').update(telemetryBytes).digest('hex');

    const telemetryDir = path.join(tmpReleaseDir, 'win-unpacked', 'resources', 'app.asar.unpacked', 'electron', 'native');
    fs.mkdirSync(telemetryDir, { recursive: true });
    fs.writeFileSync(path.join(telemetryDir, 'sn_telemetry.exe'), telemetryBytes);
    fs.writeFileSync(path.join(tmpReleaseDir, x64Name), x64Bytes);
    fs.writeFileSync(path.join(tmpReleaseDir, arm64Name), arm64Bytes);
    fs.writeFileSync(path.join(tmpReleaseDir, 'RELEASE_NOTES.md'), notesMd, 'utf8');
    fs.writeFileSync(
      path.join(tmpReleaseDir, 'SHA256SUMS.txt'),
      `${x64Sha}  ${x64Name}\n${arm64Sha}  ${arm64Name}\n${telemetrySha}  sn_telemetry.exe\n`,
      'utf8'
    );

    // 1. Clean dual-arch + sn_telemetry release passes completely
    const okDual = verifyReleaseArtifactsCompatibility({
      rootDir: REPO_ROOT,
      releaseDir: tmpReleaseDir,
      version: '2.0.0',
      tagName: 'v2.0.0',
      releaseTitle: "SkullNeel's PC Suite v2.0.0"
    });
    assert.equal(okDual.ok, true, `Dual-arch compat failed: ${okDual.errors.join('; ')}`);
    assert.equal(okDual.actualArm64Sha256, arm64Sha);

    // 2. Tag mismatch rejected
    const badTag = verifyReleaseArtifactsCompatibility({
      rootDir: REPO_ROOT,
      releaseDir: tmpReleaseDir,
      version: '2.0.0',
      tagName: 'v1.4.4',
      releaseTitle: "SkullNeel's PC Suite v2.0.0"
    });
    assert.equal(badTag.ok, false);
    assert.ok(badTag.errors.some(e => /does not match/i.test(e)));

    // 3. Stale v1.4.4 Setup exe left in releaseDir is rejected
    const staleName = 'SkullNeels-PC-Suite-Setup-1.4.4-x64.exe';
    fs.writeFileSync(path.join(tmpReleaseDir, staleName), Buffer.from('MZ-STALE-144'));
    const staleRes = verifyReleaseArtifactsCompatibility({
      rootDir: REPO_ROOT,
      releaseDir: tmpReleaseDir,
      version: '2.0.0',
      tagName: 'v2.0.0'
    });
    assert.equal(staleRes.ok, false);
    assert.ok(staleRes.errors.some(e => /multiple \*Setup\*x64\*\.exe|unexpected or stale/i.test(e)));
    fs.unlinkSync(path.join(tmpReleaseDir, staleName));

    // 4. Malformed SHA256SUMS.txt (path prefix / truncated / BOM / bad sn_telemetry digest) rejected
    fs.writeFileSync(
      path.join(tmpReleaseDir, 'SHA256SUMS.txt'),
      `\uFEFF${x64Sha}  ./${x64Name}\n${arm64Sha.slice(0, 16)}  ${arm64Name}\n${'0'.repeat(64)}  sn_telemetry.exe\n`,
      'utf8'
    );
    const badSums = verifyReleaseArtifactsCompatibility({
      rootDir: REPO_ROOT,
      releaseDir: tmpReleaseDir,
      version: '2.0.0',
      tagName: 'v2.0.0'
    });
    assert.equal(badSums.ok, false);
    assert.ok(badSums.errors.some(e => /BOM/i.test(e)));
    assert.ok(badSums.errors.some(e => /malformed/i.test(e)));
    assert.ok(badSums.errors.some(e => /sn_telemetry\.exe/i.test(e)));

    // 5. Non-PE (missing MZ header) installer rejected
    const nonPeBytes = Buffer.from('NOT-A-PE-BINARY');
    const nonPeSha = crypto.createHash('sha256').update(nonPeBytes).digest('hex');
    fs.writeFileSync(path.join(tmpReleaseDir, x64Name), nonPeBytes);
    fs.writeFileSync(
      path.join(tmpReleaseDir, 'SHA256SUMS.txt'),
      `${nonPeSha}  ${x64Name}\n${arm64Sha}  ${arm64Name}\n${telemetrySha}  sn_telemetry.exe\n`,
      'utf8'
    );
    const nonPeRes = verifyReleaseArtifactsCompatibility({
      rootDir: REPO_ROOT,
      releaseDir: tmpReleaseDir,
      version: '2.0.0',
      tagName: 'v2.0.0'
    });
    assert.equal(nonPeRes.ok, false);
    assert.ok(nonPeRes.errors.some(e => /PE 'MZ' header/i.test(e)));

    // 6. Future v2.1.0 release validates upgrade matrix from BOTH v1.2.0..v1.4.4 AND v2.0.0
    const v210Compat = updater.validateReleaseBackwardCompatibility({
      tag_name: 'v2.1.0',
      name: "SkullNeel's PC Suite v2.1.0",
      draft: false,
      prerelease: false,
      body: "### What's New\n- Future v2.1.0 feature\n### Fixes\n- Stability polish\n",
      assets: [
        {
          name: 'SkullNeels-PC-Suite-Setup-2.1.0-x64.exe',
          browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SkullNeels-PC-Suite-Setup-2.1.0-x64.exe',
          size: 4096
        },
        {
          name: 'SHA256SUMS.txt',
          browser_download_url: 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v2.1.0/SHA256SUMS.txt',
          size: 128
        }
      ]
    }, {
      expectedVersion: '2.1.0',
      requireNonZeroSize: true,
      sumsText: `${x64Sha}  SkullNeels-PC-Suite-Setup-2.1.0-x64.exe\n`,
      actualFileSha256: x64Sha
    });
    assert.equal(v210Compat.compatible, true, `v2.1.0 compat failed: ${v210Compat.errors.join('; ')}`);
    assert.equal(v210Compat.upgradeMatrix.length, updater.COMPATIBLE_UPGRADE_BASELINES.length);
    assert.ok(v210Compat.upgradeMatrix.some(row => row.from === '1.2.0' && row.to === '2.1.0' && row.accepted));
    assert.ok(v210Compat.upgradeMatrix.some(row => row.from === '2.0.0' && row.to === '2.1.0' && row.accepted));
  } finally {
    fs.rmSync(tmpReleaseDir, { recursive: true, force: true });
  }
});

test('release.mjs --dry-run and audit-suite.js enforce self-updater v1.2.0-v2.0.0+ compatibility gates', async () => {
  const { runRelease, bumpSemver } = await import(pathToFileURL(path.join(REPO_ROOT, 'scripts', 'release.mjs')).href);
  const { verifyBuildUpdaterCompatibility } = await import(pathToFileURL(path.join(REPO_ROOT, 'scripts', 'sync-version.mjs')).href);
  const auditSuite = require(path.join(REPO_ROOT, 'scripts', 'audit-suite.js'));

  // 1a. Verify v2.0.0 build/updater/CHANGELOG contract explicitly (works both pre- and post-v2.0.0)
  const v2Contract = verifyBuildUpdaterCompatibility({
    rootDir: REPO_ROOT,
    targetVersion: '2.0.0',
    releaseTitle: "SkullNeel's PC Suite v2.0.0",
    strict: false,
    checkWingetVersion: false,
    checkChangelogForTarget: true
  });
  assert.equal(v2Contract.ok, true, `v2.0.0 contract failed: ${v2Contract.errors.join('; ')}`);

  // 1b. release.mjs --dry-run succeeds from current repo version with updaterCompat.ok === true
  const pkgVersion = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')).version;
  const expectedNext = bumpSemver(pkgVersion, 'minor');
  const dryNext = runRelease({
    rootDir: REPO_ROOT,
    bumpType: 'minor',
    dryRun: true,
    runGitFn: (_dir, args) => (
      args[1] === '--list'
        ? { status: 0, stdout: `v${pkgVersion}\n`, stderr: '' }
        : { status: 0, stdout: '', stderr: '' }
    ),
    runGhReleasesFn: () => [],
    logger: { log() {}, error() {} }
  });
  assert.equal(dryNext.ok, true);
  assert.equal(dryNext.nextVersion, expectedNext);
  assert.equal(dryNext.tagName, `v${expectedNext}`);
  assert.equal(dryNext.updaterCompat.ok, true);
  assert.equal(dryNext.updaterCompat.expectedSetupName, `SkullNeels-PC-Suite-Setup-${expectedNext}-x64.exe`);

  // 2. audit-suite.js checkReleaseConsistency catches installer.nsh taskkill /T and Winget drift
  const tmpAudit = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-audit-compat-'));
  try {
    fs.mkdirSync(path.join(tmpAudit, 'build'), { recursive: true });
    fs.mkdirSync(path.join(tmpAudit, 'packaging', 'winget'), { recursive: true });
    fs.writeFileSync(path.join(tmpAudit, 'package.json'), JSON.stringify({
      name: 'skullneels-pc-suite',
      version: '2.0.0',
      build: {
        appId: 'com.skullneel.pcsuite',
        productName: "SkullNeel's PC Suite",
        files: ['CHANGELOG.json', 'package.json'],
        nsis: {
          oneClick: false,
          perMachine: true,
          deleteAppDataOnUninstall: false,
          include: 'build/installer.nsh',
          artifactName: 'SkullNeels-PC-Suite-Setup-${version}-${arch}.${ext}'
        }
      }
    }, null, 2), 'utf8');
    fs.writeFileSync(path.join(tmpAudit, 'CHANGELOG.json'), JSON.stringify({
      schemaVersion: 1,
      releases: [{ version: '2.0.0', date: '2026-12-09', title: 'v2.0.0', changes: ['Major'], fixes: ['Fix'] }]
    }, null, 2), 'utf8');
    fs.writeFileSync(
      path.join(tmpAudit, 'build', 'installer.nsh'),
      '!macro customCheckAppRunning\n  nsExec::ExecToLog \'"$SYSDIR\\taskkill.exe" /IM "sn_telemetry.exe" /F /T\'\n!macroend\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpAudit, 'packaging', 'winget', 'SkullNeel.PCSuite.yaml'),
      'PackageVersion: 1.4.4\n',
      'utf8'
    );

    const res = auditSuite.checkReleaseConsistency(tmpAudit);
    assert.equal(res.ok, false);
    assert.ok(res.violations.some(v => /taskkill \/T/i.test(v)));
    assert.ok(res.violations.some(v => /packaging\/winget\/SkullNeel\.PCSuite\.yaml/i.test(v)));

    // release.mjs also refuses a release when installer.nsh has taskkill /T
    assert.throws(() => runRelease({
      rootDir: tmpAudit,
      bumpType: 'patch',
      dryRun: true,
      runGitFn: () => ({ status: 0, stdout: '', stderr: '' }),
      runGhReleasesFn: () => [],
      logger: { log() {}, error() {} }
    }), /Self-updater build compatibility check failed/i);
  } finally {
    fs.rmSync(tmpAudit, { recursive: true, force: true });
  }
});
