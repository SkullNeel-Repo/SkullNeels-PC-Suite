import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const SEMVER_CORE_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;

export function parseSemverCore(input) {
  const match = String(input || '').trim().match(SEMVER_CORE_RE);
  if (!match) {
    throw new Error(`Invalid SemVer version "${input}". Expected X.Y.Z.`);
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    throw new Error(`SemVer component overflow in "${input}".`);
  }
  return { major, minor, patch, raw: `${major}.${minor}.${patch}` };
}

export function tryParseSemverCore(input) {
  try {
    return parseSemverCore(input);
  } catch {
    return null;
  }
}

export function compareSemverCore(a, b) {
  const pa = parseSemverCore(a);
  const pb = parseSemverCore(b);
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  return 0;
}

export function defaultRunGit(rootDir, args) {
  const res = spawnSync('git', args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });
  return {
    status: typeof res.status === 'number' ? res.status : 1,
    stdout: String(res.stdout || ''),
    stderr: String(res.stderr || '')
  };
}

export function defaultRunGhReleases(rootDir) {
  const res = spawnSync('gh', ['release', 'list', '--limit', '10', '--json', 'tagName'], {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });
  if (res.status !== 0) return [];
  try {
    const parsed = JSON.parse(res.stdout || '[]');
    return Array.isArray(parsed) ? parsed.map(r => r?.tagName).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function defaultRunNativeBuild(rootDir) {
  const res = spawnSync(process.execPath, [path.join(rootDir, 'electron', 'engines', 'telemetry-service.js'), '--precompile'], {
    cwd: rootDir,
    stdio: 'inherit'
  });
  return typeof res.status === 'number' ? res.status : 1;
}

export function detectHighestVersion({
  rootDir = REPO_ROOT,
  runGitFn = defaultRunGit,
  runGhReleasesFn = null,
  includeRemoteTags = false,
  includeChangelog = true
} = {}) {
  const candidates = [];
  const sources = {
    packageJson: '',
    changelog: '',
    gitTag: '',
    remoteTag: '',
    ghRelease: ''
  };

  const pkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const parsed = tryParseSemverCore(pkg?.version);
      if (parsed) {
        sources.packageJson = parsed.raw;
        candidates.push(parsed.raw);
      }
    } catch {}
  }

  const changelogPath = path.join(rootDir, 'CHANGELOG.json');
  if (includeChangelog && fs.existsSync(changelogPath)) {
    try {
      const cl = JSON.parse(fs.readFileSync(changelogPath, 'utf8'));
      const releases = Array.isArray(cl?.releases) ? cl.releases : [];
      let bestCl = '';
      for (const rel of releases) {
        const parsed = tryParseSemverCore(rel?.version);
        if (parsed && (!bestCl || compareSemverCore(parsed.raw, bestCl) > 0)) {
          bestCl = parsed.raw;
        }
      }
      if (bestCl) {
        sources.changelog = bestCl;
        candidates.push(bestCl);
      }
    } catch {}
  }

  const tagRes = runGitFn(rootDir, ['tag', '--list', 'v*']);
  if (tagRes && tagRes.status === 0 && tagRes.stdout) {
    let bestTag = '';
    for (const line of tagRes.stdout.split(/\r?\n/)) {
      const parsed = tryParseSemverCore(line.trim());
      if (parsed && (!bestTag || compareSemverCore(parsed.raw, bestTag) > 0)) {
        bestTag = parsed.raw;
      }
    }
    if (bestTag) {
      sources.gitTag = bestTag;
      candidates.push(bestTag);
    }
  }

  if (includeRemoteTags) {
    const remoteRes = runGitFn(rootDir, ['ls-remote', '--tags', 'origin', 'refs/tags/v*']);
    if (remoteRes && remoteRes.status === 0 && remoteRes.stdout) {
      let bestRemote = '';
      for (const line of remoteRes.stdout.split(/\r?\n/)) {
        const refPart = line.trim().split(/\s+/)[1] || '';
        const tag = refPart.replace(/^refs\/tags\//, '').replace(/\^\{\}$/, '');
        const parsed = tryParseSemverCore(tag);
        if (parsed && (!bestRemote || compareSemverCore(parsed.raw, bestRemote) > 0)) {
          bestRemote = parsed.raw;
        }
      }
      if (bestRemote) {
        sources.remoteTag = bestRemote;
        candidates.push(bestRemote);
      }
    }
  }

  if (typeof runGhReleasesFn === 'function') {
    const ghTags = runGhReleasesFn(rootDir) || [];
    let bestGh = '';
    for (const tag of ghTags) {
      const parsed = tryParseSemverCore(tag);
      if (parsed && (!bestGh || compareSemverCore(parsed.raw, bestGh) > 0)) {
        bestGh = parsed.raw;
      }
    }
    if (bestGh) {
      sources.ghRelease = bestGh;
      candidates.push(bestGh);
    }
  }

  let highestVersion = '';
  for (const v of candidates) {
    if (!highestVersion || compareSemverCore(v, highestVersion) > 0) {
      highestVersion = v;
    }
  }

  return { highestVersion, sources };
}

export function collectCommitsSincePreviousTag(rootDir, targetVersion, runGitFn = defaultRunGit) {
  const tagRes = runGitFn(rootDir, ['tag', '--list', 'v*']);
  let prevTag = '';
  if (tagRes && tagRes.status === 0 && tagRes.stdout) {
    const tags = tagRes.stdout
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean)
      .map(t => ({ tag: t, parsed: tryParseSemverCore(t) }))
      .filter(item => item.parsed && (!targetVersion || compareSemverCore(item.parsed.raw, targetVersion) < 0))
      .sort((a, b) => compareSemverCore(b.parsed.raw, a.parsed.raw));
    if (tags.length > 0) prevTag = tags[0].tag;
  }

  const logArgs = prevTag
    ? ['log', `${prevTag}..HEAD`, '--no-merges', '--pretty=format:%s']
    : ['log', '-n', '15', '--no-merges', '--pretty=format:%s'];
  const logRes = runGitFn(rootDir, logArgs);
  if (!logRes || logRes.status !== 0) return { prevTag, commits: [] };

  const commits = logRes.stdout
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(s => s && !/^chore\(release\):/i.test(s));
  return { prevTag, commits };
}

export function buildChangelogEntry({
  version,
  date = new Date().toISOString().slice(0, 10),
  notesText = '',
  commits = []
}) {
  const changes = [];
  const fixes = [];

  if (notesText && notesText.trim()) {
    for (const item of notesText.split(/\r?\n|;/).map(s => s.trim()).filter(Boolean)) {
      if (/^(?:fix|bugfix|hotfix)\b[:(\s]/i.test(item)) {
        const msg = item.replace(/^(?:fix|bugfix|hotfix)(?:\([^)]*\))?:\s*/i, '').trim() || item;
        if (msg && !fixes.includes(msg)) fixes.push(msg);
      } else {
        const msg = item.replace(/^(?:feat|chore|refactor|docs|perf)(?:\([^)]*\))?:\s*/i, '').trim() || item;
        if (msg && !changes.includes(msg)) changes.push(msg);
      }
    }
  }

  for (const subject of commits) {
    const clean = String(subject || '').trim();
    if (!clean) continue;
    if (/^(?:fix|bugfix|hotfix)(?:\([^)]*\))?:\s*/i.test(clean)) {
      const msg = clean.replace(/^(?:fix|bugfix|hotfix)(?:\([^)]*\))?:\s*/i, '').trim();
      if (msg && !fixes.includes(msg)) fixes.push(msg);
    } else {
      const msg = clean.replace(/^(?:feat|chore|refactor|docs|perf|test|ci)(?:\([^)]*\))?:\s*/i, '').trim();
      if (msg && !changes.includes(msg)) changes.push(msg);
    }
  }

  if (changes.length === 0 && fixes.length === 0) {
    changes.push(`Synchronized release metadata and verified build artifacts for v${version}.`);
  }

  return {
    version,
    date,
    title: `SkullNeel's PC Suite v${version} — Maintenance & Feature Release`,
    changes,
    fixes
  };
}

export function syncVersion({
  rootDir = REPO_ROOT,
  targetVersion = '',
  auto = false,
  check = false,
  ci = false,
  dryRun = false,
  notesText = '',
  runGitFn = defaultRunGit,
  runNativeBuildFn = defaultRunNativeBuild,
  logger = console
} = {}) {
  const pkgPath = path.join(rootDir, 'package.json');
  const lockPath = path.join(rootDir, 'package-lock.json');
  const csPath = path.join(rootDir, 'electron', 'engines', 'telemetry_native.cs');
  const changelogPath = path.join(rootDir, 'CHANGELOG.json');

  if (!fs.existsSync(pkgPath)) {
    throw new Error(`Missing package.json at ${pkgPath}`);
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

  let target = '';
  if (targetVersion) {
    target = parseSemverCore(targetVersion).raw;
  } else if (auto) {
    const detected = detectHighestVersion({ rootDir, runGitFn, includeRemoteTags: !ci });
    target = detected.highestVersion;
  } else {
    target = parseSemverCore(pkg.version).raw;
  }

  const violations = [];
  const updatedFiles = [];

  // 1. package.json
  if (pkg.version !== target) {
    violations.push(`package.json version "${pkg.version}" !== "${target}"`);
    if (!check && !dryRun) {
      pkg.version = target;
      fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
    }
    updatedFiles.push('package.json');
  }

  // 2. package-lock.json
  if (fs.existsSync(lockPath)) {
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    const lockMismatch = lock.version !== target || (lock.packages && lock.packages[''] && lock.packages[''].version !== target);
    if (lockMismatch) {
      violations.push(`package-lock.json version "${lock.version}" !== "${target}"`);
      if (!check && !dryRun) {
        lock.version = target;
        if (lock.packages && typeof lock.packages[''] === 'object' && lock.packages[''] !== null) {
          lock.packages[''].version = target;
        }
        fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
      }
      updatedFiles.push('package-lock.json');
    }
  }

  // 3. electron/engines/telemetry_native.cs
  let csChanged = false;
  if (fs.existsSync(csPath)) {
    const csText = fs.readFileSync(csPath, 'utf8');
    const expectedVer4 = `${target}.0`;
    const asmMatch = csText.match(/\[assembly:\s*AssemblyVersion\(\s*"([^"]*)"\s*\)\]/);
    const fileMatch = csText.match(/\[assembly:\s*AssemblyFileVersion\(\s*"([^"]*)"\s*\)\]/);
    if (!asmMatch || asmMatch[1] !== expectedVer4 || !fileMatch || fileMatch[1] !== expectedVer4) {
      violations.push(`telemetry_native.cs AssemblyVersion/AssemblyFileVersion !== "${expectedVer4}"`);
      csChanged = true;
      if (!check && !dryRun) {
        const nextCs = csText
          .replace(/\[assembly:\s*AssemblyVersion\(\s*"[^"]*"\s*\)\]/g, `[assembly: AssemblyVersion("${expectedVer4}")]`)
          .replace(/\[assembly:\s*AssemblyFileVersion\(\s*"[^"]*"\s*\)\]/g, `[assembly: AssemblyFileVersion("${expectedVer4}")]`)
          .replace(/\r\n/g, '\n');
        fs.writeFileSync(csPath, nextCs, 'utf8');
      }
      updatedFiles.push('electron/engines/telemetry_native.cs');
    }
  }

  // 4. CHANGELOG.json
  let changelogData = { schemaVersion: 1, releases: [] };
  if (fs.existsSync(changelogPath)) {
    changelogData = JSON.parse(fs.readFileSync(changelogPath, 'utf8'));
  }
  const releases = Array.isArray(changelogData.releases) ? changelogData.releases : [];
  const existingEntry = releases.find(r => r && r.version === target);
  const hasNotes = existingEntry && (
    (Array.isArray(existingEntry.changes) && existingEntry.changes.some(s => String(s || '').trim())) ||
    (Array.isArray(existingEntry.fixes) && existingEntry.fixes.some(s => String(s || '').trim()))
  );

  if (!existingEntry || !hasNotes) {
    violations.push(`CHANGELOG.json missing non-empty entry for "${target}"`);
    if (!check && !dryRun) {
      const { commits } = notesText ? { commits: [] } : collectCommitsSincePreviousTag(rootDir, target, runGitFn);
      const entry = buildChangelogEntry({ version: target, notesText, commits });
      const filteredReleases = releases.filter(r => r && r.version !== target);
      const nextChangelog = {
        schemaVersion: changelogData.schemaVersion || 1,
        releases: [entry, ...filteredReleases]
      };
      fs.writeFileSync(changelogPath, `${JSON.stringify(nextChangelog, null, 2)}\n`, 'utf8');
    }
    updatedFiles.push('CHANGELOG.json');
  }

  // 4b. packaging/winget/*.yaml (optional Winget manifests, synced when present)
  const wingetDir = path.join(rootDir, 'packaging', 'winget');
  if (fs.existsSync(wingetDir)) {
    const wingetFiles = [
      'SkullNeel.PCSuite.yaml',
      'SkullNeel.PCSuite.installer.yaml',
      'SkullNeel.PCSuite.locale.en-US.yaml'
    ];
    for (const fileName of wingetFiles) {
      const fullPath = path.join(wingetDir, fileName);
      if (!fs.existsSync(fullPath)) continue;
      const original = fs.readFileSync(fullPath, 'utf8');
      let updated = original.replace(/^(PackageVersion:\s*)([^\r\n]+)$/m, `$1${target}`);
      if (fileName === 'SkullNeel.PCSuite.installer.yaml') {
        updated = updated.replace(
          /^( {4}InstallerUrl:\s*https:\/\/github\.com\/)([^/\r\n]+\/[^/\r\n]+)(\/releases\/download\/v)[^/\r\n]+(\/SkullNeels-PC-Suite-Setup-)[^/\r\n]+(-x64\.exe)$/m,
          `$1SkullNeel-Repo/SkullNeels-PC-Suite$3${target}$4${target}$5`
        );
      }
      if (updated !== original) {
        violations.push(`packaging/winget/${fileName} version/URL out of sync with v${target}`);
        if (!check && !dryRun) {
          fs.writeFileSync(fullPath, updated, 'utf8');
        }
        updatedFiles.push(`packaging/winget/${fileName}`);
      }
    }
  }

  // 4c. src/utils/webElectronShim.mjs (keep preview APP_VERSION in sync)
  const shimPath = path.join(rootDir, 'src', 'utils', 'webElectronShim.mjs');
  if (fs.existsSync(shimPath)) {
    const original = fs.readFileSync(shimPath, 'utf8');
    const updated = original.replace(
      /^(const APP_VERSION = ')[^']+(';)/m,
      `$1${target}$2`
    );
    if (updated !== original) {
      violations.push(`src/utils/webElectronShim.mjs APP_VERSION out of sync with ${target}`);
      if (!check && !dryRun) {
        fs.writeFileSync(shimPath, updated, 'utf8');
      }
      updatedFiles.push('src/utils/webElectronShim.mjs');
    }
  }

  if (check) {
    const inSync = violations.length === 0;
    if (!inSync) {
      logger.error(`[version:sync --check] Out of sync for v${target}:\n - ${violations.join('\n - ')}`);
    } else {
      logger.log(`[version:sync --check] All version manifests & native metadata are in sync at v${target}.`);
    }
    return { ok: inSync, inSync, target, violations, updatedFiles };
  }

  // 5. Rebuild sn_telemetry.exe + refresh 64-char SHA-256 stamp if telemetry_native.cs changed
  let nativeRebuilt = false;
  if (csChanged && !dryRun && typeof runNativeBuildFn === 'function') {
    const rc = runNativeBuildFn(rootDir);
    if (rc !== 0) {
      throw new Error(`Native telemetry rebuild failed with exit code ${rc}.`);
    }
    nativeRebuilt = true;
    updatedFiles.push('electron/native/sn_telemetry.exe', 'electron/native/sn_telemetry.sha256', 'electron/native/sn_telemetry.src.sha256');
  }

  logger.log(`[version:sync] ${dryRun ? '(dry-run) ' : ''}Target v${target}: ${updatedFiles.length ? `updated ${updatedFiles.join(', ')}` : 'already in sync'}.`);
  return {
    ok: true,
    inSync: violations.length === 0,
    target,
    violations,
    updatedFiles,
    nativeRebuilt
  };
}

export function formatReleaseNotesMarkdown({
  rootDir = REPO_ROOT,
  version,
  repoUrl = 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite'
} = {}) {
  const target = parseSemverCore(version).raw;
  const changelogPath = path.join(rootDir, 'CHANGELOG.json');
  if (!fs.existsSync(changelogPath)) {
    throw new Error(`Missing CHANGELOG.json at ${changelogPath}`);
  }
  const changelogData = JSON.parse(fs.readFileSync(changelogPath, 'utf8'));
  const releases = Array.isArray(changelogData?.releases) ? changelogData.releases : [];
  const entry = releases.find(r => r && tryParseSemverCore(r.version)?.raw === target);
  if (!entry) {
    throw new Error(`CHANGELOG.json does not contain an entry for v${target}`);
  }

  const changes = Array.isArray(entry.changes) ? entry.changes.map(s => String(s || '').trim()).filter(Boolean) : [];
  const fixes = Array.isArray(entry.fixes) ? entry.fixes.map(s => String(s || '').trim()).filter(Boolean) : [];
  if (changes.length === 0 && fixes.length === 0) {
    throw new Error(`CHANGELOG.json entry for v${target} has no changes or fixes.`);
  }

  const prevVersions = releases
    .map(r => tryParseSemverCore(r?.version)?.raw)
    .filter(v => v && compareSemverCore(v, target) < 0)
    .sort((a, b) => compareSemverCore(b, a));
  const prevVersion = prevVersions[0] || '';

  const lines = [];
  const title = String(entry.title || `SkullNeel's PC Suite v${target}`).trim();
  lines.push(`## ${title}`);

  if (changes.length > 0) {
    lines.push('', "### What's New");
    for (const item of changes) {
      lines.push(`- ${item}`);
    }
  }

  if (fixes.length > 0) {
    lines.push('', '### Fixes');
    for (const item of fixes) {
      lines.push(`- ${item}`);
    }
  }

  const cleanRepoUrl = String(repoUrl || '').replace(/\/+$/, '');
  if (prevVersion) {
    lines.push('', `**Full Changelog**: ${cleanRepoUrl}/compare/v${prevVersion}...v${target}`);
  } else {
    lines.push('', `**Release**: ${cleanRepoUrl}/releases/tag/v${target}`);
  }

  return `${lines.join('\n')}\n`;
}

function hasPeMzHeader(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const header = Buffer.alloc(2);
      const bytesRead = fs.readSync(fd, header, 0, 2, 0);
      return bytesRead === 2 && header[0] === 0x4D && header[1] === 0x5A;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

export function expandArtifactNameTemplate(template, { version, arch = 'x64', ext = 'exe' }) {
  return String(template || '')
    .replace(/\$\{version\}/g, version)
    .replace(/\$\{arch\}/g, arch)
    .replace(/\$\{ext\}/g, ext);
}

/**
 * Validates the static pre-build self-updater & packaging compatibility contract
 * across package.json, build/installer.nsh, electron/engines/updater.js, CHANGELOG.json,
 * packaging/winget/*.yaml, and .github/workflows/ci.yml for seamless v1.2.0..v2.0.0+ transitions.
 */
export function verifyBuildUpdaterCompatibility({
  rootDir = REPO_ROOT,
  targetVersion = '',
  releaseTitle = '',
  strict = true,
  checkWingetVersion = true,
  checkChangelogForTarget = true
} = {}) {
  const errors = [];
  const checked = {
    packageBuild: false,
    installerNsh: false,
    updaterEngine: false,
    changelogContinuity: false,
    wingetManifests: false,
    ciWorkflow: false
  };

  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    return {
      ok: false,
      version: '',
      checked,
      upgradeContinuity: [],
      errors: [`Missing package.json at ${pkgPath}`]
    };
  }

  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      version: '',
      checked,
      upgradeContinuity: [],
      errors: [`package.json invalid JSON: ${err.message}`]
    };
  }

  const resolvedVersion = parseSemverCore(targetVersion || pkg.version).raw;
  const resolvedTag = `v${resolvedVersion}`;
  const resolvedTitle = releaseTitle || `SkullNeel's PC Suite ${resolvedTag}`;
  const expectedX64Name = `SkullNeels-PC-Suite-Setup-${resolvedVersion}-x64.exe`;
  const expectedArm64Name = `SkullNeels-PC-Suite-Setup-${resolvedVersion}-arm64.exe`;

  const updaterPath = path.join(rootDir, 'electron', 'engines', 'updater.js');
  let updater = null;
  if (fs.existsSync(updaterPath)) {
    checked.updaterEngine = true;
    updater = require(updaterPath);

    if (updater.REPO_SLUG !== 'SkullNeel-Repo/SkullNeels-PC-Suite') {
      errors.push(`updater.js REPO_SLUG "${updater.REPO_SLUG}" does not match canonical "SkullNeel-Repo/SkullNeels-PC-Suite".`);
    }
    for (const host of [
      'api.github.com',
      'github.com',
      'objects.githubusercontent.com',
      'release-assets.githubusercontent.com'
    ]) {
      if (!updater.ALLOWED_RELEASE_HOSTS?.has(host)) {
        errors.push(`updater.js ALLOWED_RELEASE_HOSTS missing required GitHub release host "${host}".`);
      }
    }
    if (!updater.SETUP_ASSET_REGEX?.test(expectedX64Name)) {
      errors.push(`updater.js SETUP_ASSET_REGEX does not match expected x64 setup filename "${expectedX64Name}".`);
    }
    if (!updater.SETUP_ASSET_ARM64_REGEX?.test(expectedArm64Name)) {
      errors.push(`updater.js SETUP_ASSET_ARM64_REGEX does not match expected arm64 setup filename "${expectedArm64Name}".`);
    }
    for (const reqVer of ['1.2.0', '1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4']) {
      if (!Array.isArray(updater.LEGACY_COMPATIBLE_VERSIONS) || !updater.LEGACY_COMPATIBLE_VERSIONS.includes(reqVer)) {
        errors.push(`updater.js LEGACY_COMPATIBLE_VERSIONS missing required legacy release "${reqVer}".`);
      }
    }
    if (updater.UNSTABLE_TAG_REGEX?.test(resolvedTag)) {
      errors.push(`Release tag "${resolvedTag}" matches UNSTABLE_TAG_REGEX and would be rejected by v1.2.0–v1.4.4 updaters.`);
    }
    if (
      resolvedTitle &&
      (updater.UNSTABLE_TAG_REGEX?.test(resolvedTitle) || updater.UNSTABLE_TITLE_REGEX?.test(resolvedTitle))
    ) {
      errors.push(`Release title "${resolvedTitle}" contains an unstable keyword matched by UNSTABLE_TAG_REGEX.`);
    }
    const sampleCmd = updater.buildDecoupledLaunchCommand(`C:\\Updates\\${expectedX64Name}`, 12345);
    if (!sampleCmd || !/\/S/.test(sampleCmd.psScript) || !/--post-update/.test(sampleCmd.psScript) || !/Uninstall\\\*/i.test(sampleCmd.psScript)) {
      errors.push('updater.js buildDecoupledLaunchCommand must invoke silent /S install, --post-update relaunch, and Uninstall registry fallback.');
    }
  } else if (strict) {
    errors.push(`Missing updater engine at ${updaterPath}`);
  }

  // 1. Validate package.json electron-builder NSIS & upgrade identity contract
  const buildCfg = pkg.build;
  if (buildCfg && typeof buildCfg === 'object') {
    checked.packageBuild = true;
    if (buildCfg.appId !== 'com.skullneel.pcsuite') {
      errors.push(`package.json build.appId "${buildCfg.appId || ''}" must remain "com.skullneel.pcsuite" for in-place v1.2.0–v2.0.0 upgrades.`);
    }
    if (buildCfg.productName !== "SkullNeel's PC Suite") {
      errors.push(`package.json build.productName "${buildCfg.productName || ''}" must remain "SkullNeel's PC Suite" so frozen v1.2.0–v1.4.4 relaunchers find the upgraded executable.`);
    }
    if (buildCfg.directories?.output !== 'release') {
      errors.push(`package.json build.directories.output "${buildCfg.directories?.output || ''}" must remain "release".`);
    }

    const filesList = Array.isArray(buildCfg.files) ? buildCfg.files : [];
    if (!filesList.includes('CHANGELOG.json')) {
      errors.push('package.json build.files must include "CHANGELOG.json" for offline post-update changelogs.');
    }
    if (!filesList.includes('package.json')) {
      errors.push('package.json build.files must include "package.json".');
    }
    const asarUnpack = Array.isArray(buildCfg.asarUnpack) ? buildCfg.asarUnpack : [];
    if (!asarUnpack.some(entry => String(entry).includes('electron/native'))) {
      errors.push('package.json build.asarUnpack must unpack electron/native/**/* for sn_telemetry.exe.');
    }

    const nsis = buildCfg.nsis || {};
    if (nsis.oneClick !== false) {
      errors.push('package.json build.nsis.oneClick must be false for consistent v1.2.0–v2.0.0 interactive & /S silent upgrades.');
    }
    if (nsis.perMachine !== true) {
      errors.push('package.json build.nsis.perMachine must be true so upgrades overwrite existing Program Files installs.');
    }
    if (nsis.deleteAppDataOnUninstall !== false) {
      errors.push('package.json build.nsis.deleteAppDataOnUninstall must be false to preserve user settings & profiles across upgrades.');
    }

    const artifactTemplate = String(nsis.artifactName || '');
    const expandedX64 = expandArtifactNameTemplate(artifactTemplate, { version: resolvedVersion, arch: 'x64', ext: 'exe' });
    if (expandedX64 !== expectedX64Name) {
      errors.push(`package.json build.nsis.artifactName "${artifactTemplate}" expands for x64 to "${expandedX64}", expected "${expectedX64Name}".`);
    }
    if (pkg.scripts && pkg.scripts['dist:arm64']) {
      const expandedArm64 = expandArtifactNameTemplate(artifactTemplate, { version: resolvedVersion, arch: 'arm64', ext: 'exe' });
      if (expandedArm64 !== expectedArm64Name) {
        errors.push(`package.json build.nsis.artifactName "${artifactTemplate}" expands for arm64 to "${expandedArm64}", expected "${expectedArm64Name}" (use \${arch} instead of hardcoded x64).`);
      }
    }

    const nshRel = String(nsis.include || '').trim();
    if (!nshRel) {
      errors.push('package.json build.nsis.include must reference "build/installer.nsh".');
    } else {
      const nshPath = path.resolve(rootDir, nshRel);
      if (!fs.existsSync(nshPath)) {
        errors.push(`package.json build.nsis.include points to missing file: ${nshRel}`);
      } else {
        checked.installerNsh = true;
        const nshText = fs.readFileSync(nshPath, 'utf8');
        if (!/!macro\s+customCheckAppRunning\b/.test(nshText)) {
          errors.push(`${nshRel} must define !macro customCheckAppRunning for clean silent upgrades.`);
        }
        if (!nshText.includes('${APP_EXECUTABLE_FILENAME}')) {
          errors.push(`${nshRel} must stop \${APP_EXECUTABLE_FILENAME} before overwriting binaries.`);
        }
        if (!nshText.includes('sn_telemetry.exe')) {
          errors.push(`${nshRel} must stop sn_telemetry.exe before overwriting native telemetry binaries.`);
        }
        // Strip NSIS comments (';' or '#') before scanning for dangerous commands
        const nshActiveLines = nshText
          .split(/\r?\n/)
          .map(line => line.replace(/[;#].*$/, '').trim())
          .filter(Boolean);
        for (const activeLine of nshActiveLines) {
          if (/taskkill/i.test(activeLine) && /(?:^|[\s'"])\/T(?:$|[\s'"])/i.test(activeLine)) {
            errors.push(`${nshRel} must NOT use taskkill /T (tree-kill terminates detached PowerShell updater handoffs from v1.4.0–v1.4.4).`);
          }
          if (/(?:RMDir|Delete)\b.*SkullNeelsPCSuite/i.test(activeLine)) {
            errors.push(`${nshRel} must NOT delete user profile data under SkullNeelsPCSuite during install/uninstall.`);
          }
        }
      }
    }
  } else if (strict) {
    errors.push('package.json is missing electron-builder "build" configuration.');
  }

  // 2. Validate CHANGELOG.json & multi-version post-update upgrade continuity (v1.2.0..v1.4.4..v2.0.0+)
  const upgradeContinuity = [];
  const changelogPath = path.join(rootDir, 'CHANGELOG.json');
  if (fs.existsSync(changelogPath)) {
    try {
      const cl = JSON.parse(fs.readFileSync(changelogPath, 'utf8'));
      const releases = Array.isArray(cl.releases) ? cl.releases : [];
      const hasTargetEntry = releases.some(r => r && tryParseSemverCore(r.version)?.raw === resolvedVersion);

      if (hasTargetEntry) {
        checked.changelogContinuity = true;
        const md = formatReleaseNotesMarkdown({ rootDir, version: resolvedVersion });
        if (updater) {
          const parsedNotes = updater.parseReleaseNotes(md);
          if (parsedNotes.changes.length === 0 && parsedNotes.fixes.length === 0) {
            errors.push(`Formatted release notes for v${resolvedVersion} parsed to empty changes[] and fixes[].`);
          }
          const baselines = (updater.COMPATIBLE_UPGRADE_BASELINES || updater.LEGACY_COMPATIBLE_VERSIONS || [])
            .filter(v => updater.compareSemver(resolvedVersion, v) > 0);
          for (const prevVer of baselines) {
            const diff = updater.getPostUpdateChangelog({
              currentVersion: resolvedVersion,
              lastSeenAppVersion: prevVer,
              changelogData: cl
            });
            const okJump = Boolean(
              diff.shouldShow &&
              diff.releases.length > 0 &&
              diff.releases[0].version === resolvedVersion &&
              (diff.changes.length > 0 || diff.fixes.length > 0)
            );
            upgradeContinuity.push({ from: prevVer, to: resolvedVersion, ok: okJump, releaseCount: diff.releases.length });
            if (!okJump) {
              errors.push(`Post-update changelog continuity failed for jump v${prevVer} -> v${resolvedVersion}.`);
            }
          }
        }
      } else if (checkChangelogForTarget) {
        errors.push(`CHANGELOG.json missing entry for target version v${resolvedVersion}.`);
      }
    } catch (err) {
      errors.push(`CHANGELOG.json validation error: ${err.message}`);
    }
  } else if (strict) {
    errors.push(`Missing CHANGELOG.json at ${changelogPath}`);
  }

  // 3. Validate packaging/winget/*.yaml version & GitHub download URL parity when present
  const wingetDir = path.join(rootDir, 'packaging', 'winget');
  if (checkWingetVersion && fs.existsSync(wingetDir)) {
    checked.wingetManifests = true;
    const expectedWingetVer = parseSemverCore(pkg.version).raw;
    const expectedUrl = `https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/download/v${expectedWingetVer}/SkullNeels-PC-Suite-Setup-${expectedWingetVer}-x64.exe`;
    for (const fileName of [
      'SkullNeel.PCSuite.yaml',
      'SkullNeel.PCSuite.installer.yaml',
      'SkullNeel.PCSuite.locale.en-US.yaml'
    ]) {
      const fullPath = path.join(wingetDir, fileName);
      if (!fs.existsSync(fullPath)) continue;
      const content = fs.readFileSync(fullPath, 'utf8');
      const verMatch = content.match(/^PackageVersion:\s*([^\r\n]+)$/m);
      if (!verMatch || verMatch[1].trim() !== expectedWingetVer) {
        errors.push(`packaging/winget/${fileName} PackageVersion "${verMatch ? verMatch[1].trim() : 'missing'}" does not match package.json "${expectedWingetVer}".`);
      }
      if (fileName === 'SkullNeel.PCSuite.installer.yaml') {
        const urlMatch = content.match(/^\s+InstallerUrl:\s*(\S+)\s*$/m);
        if (!urlMatch || urlMatch[1].trim() !== expectedUrl) {
          errors.push(`packaging/winget/${fileName} InstallerUrl "${urlMatch ? urlMatch[1].trim() : 'missing'}" does not match expected "${expectedUrl}".`);
        }
      }
    }
  }

  // 4. Validate .github/workflows/ci.yml release safety & compatibility gates when present
  const ciPath = path.join(rootDir, '.github', 'workflows', 'ci.yml');
  if (fs.existsSync(ciPath)) {
    checked.ciWorkflow = true;
    const ci = fs.readFileSync(ciPath, 'utf8');
    const buildNativeIdx = ci.indexOf('npm run build:native');
    const auditAllIdx = ci.indexOf('npm run audit:all');
    if (buildNativeIdx < 0 || auditAllIdx < 0 || auditAllIdx < buildNativeIdx) {
      errors.push('.github/workflows/ci.yml must run npm run build:native before npm run audit:all.');
    }
    for (const [label, pattern] of [
      ['--verify-build-compat gate', /--verify-build-compat/],
      ['--verify-release-compat gate', /--verify-release-compat/],
      ['explicit --tag passed to --verify-release-compat', /--verify-release-compat[^\r\n]*--tag\b/],
      ['draft: false', /draft:\s*false/],
      ['prerelease: false', /prerelease:\s*false/],
      ['make_latest: true', /make_latest:\s*true/],
      ['generate_release_notes: false', /generate_release_notes:\s*false/],
      ['safe release title', /name:\s*SkullNeel's PC Suite \$\{\{ env\.RELEASE_TAG \|\| github\.ref_name \}\}/],
      ['UTF-8 no-BOM SHA256SUMS.txt', /UTF8Encoding\]::new\(\$false\)/],
      ['SHA256SUMS.txt release upload', /release\/SHA256SUMS\.txt/]
    ]) {
      if (!pattern.test(ci)) {
        errors.push(`.github/workflows/ci.yml missing required self-updater safety gate: ${label}.`);
      }
    }
  } else if (strict) {
    errors.push(`Missing CI workflow at ${ciPath}`);
  }

  return {
    ok: errors.length === 0,
    version: resolvedVersion,
    tagName: resolvedTag,
    releaseTitle: resolvedTitle,
    expectedSetupName: expectedX64Name,
    checked,
    upgradeContinuity,
    errors
  };
}

export function verifyReleaseArtifactsCompatibility({
  rootDir = REPO_ROOT,
  releaseDir = path.join(REPO_ROOT, 'release'),
  version = '',
  tagName = '',
  releaseTitle = '',
  repoSlug = 'SkullNeel-Repo/SkullNeels-PC-Suite'
} = {}) {
  const updater = require(path.join(rootDir, 'electron', 'engines', 'updater.js'));
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const resolvedVersion = parseSemverCore(version || pkg.version).raw;
  const resolvedTag = String(tagName || `v${resolvedVersion}`).trim();
  const resolvedTitle = releaseTitle || `SkullNeel's PC Suite ${resolvedTag}`;
  const resolvedReleaseDir = path.resolve(rootDir, releaseDir);

  const expectedSetupName = `SkullNeels-PC-Suite-Setup-${resolvedVersion}-x64.exe`;
  const expectedArm64SetupName = `SkullNeels-PC-Suite-Setup-${resolvedVersion}-arm64.exe`;
  const setupPath = path.join(resolvedReleaseDir, expectedSetupName);
  const arm64SetupPath = path.join(resolvedReleaseDir, expectedArm64SetupName);
  const sumsPath = path.join(resolvedReleaseDir, 'SHA256SUMS.txt');
  const notesPath = path.join(resolvedReleaseDir, 'RELEASE_NOTES.md');
  const unpackedTelemetryPath = path.join(
    resolvedReleaseDir,
    'win-unpacked',
    'resources',
    'app.asar.unpacked',
    'electron',
    'native',
    'sn_telemetry.exe'
  );

  const errors = [];
  let actualFileSha256 = '';
  let actualArm64Sha256 = '';

  if (resolvedTag !== `v${resolvedVersion}`) {
    errors.push(`Release tag "${resolvedTag}" does not match target version "${resolvedVersion}" (expected "v${resolvedVersion}").`);
  }

  // Scan ALL *Setup*.exe files in releaseDir so stale/duplicate installers are caught before upload
  const foundSetupFiles = fs.existsSync(resolvedReleaseDir)
    ? fs.readdirSync(resolvedReleaseDir, { withFileTypes: true })
        .filter(ent => ent.isFile() && /Setup.*\.exe$/i.test(ent.name))
        .map(ent => ent.name)
        .sort()
    : [];

  if (!fs.existsSync(setupPath)) {
    errors.push(`Missing built x64 installer: ${setupPath}`);
  } else {
    const stat = fs.statSync(setupPath);
    if (stat.size <= 0) {
      errors.push(`Built x64 installer is empty (0 bytes): ${setupPath}`);
    } else if (!hasPeMzHeader(setupPath)) {
      errors.push(`Built x64 installer does not begin with a valid Windows PE 'MZ' header: ${setupPath}`);
    }
    actualFileSha256 = crypto.createHash('sha256').update(fs.readFileSync(setupPath)).digest('hex');
  }

  if (fs.existsSync(arm64SetupPath)) {
    const armStat = fs.statSync(arm64SetupPath);
    if (armStat.size <= 0) {
      errors.push(`Built arm64 installer is empty (0 bytes): ${arm64SetupPath}`);
    } else if (!hasPeMzHeader(arm64SetupPath)) {
      errors.push(`Built arm64 installer does not begin with a valid Windows PE 'MZ' header: ${arm64SetupPath}`);
    }
    actualArm64Sha256 = crypto.createHash('sha256').update(fs.readFileSync(arm64SetupPath)).digest('hex');
  }

  let sumsText = '';
  if (!fs.existsSync(sumsPath)) {
    errors.push(`Missing release checksum manifest: ${sumsPath}`);
  } else {
    sumsText = fs.readFileSync(sumsPath, 'utf8');
    if (sumsText.charCodeAt(0) === 0xFEFF) {
      errors.push('SHA256SUMS.txt must be UTF-8 without BOM.');
    }
  }

  // If win-unpacked sn_telemetry.exe is present, verify SHA256SUMS.txt matches it exactly
  if (fs.existsSync(unpackedTelemetryPath) && sumsText) {
    const telemetryActualSha = crypto.createHash('sha256').update(fs.readFileSync(unpackedTelemetryPath)).digest('hex');
    const telemetryRecordedSha = updater.parseSha256Sums(sumsText, 'sn_telemetry.exe');
    if (!telemetryRecordedSha || !/^[0-9a-f]{64}$/.test(telemetryRecordedSha)) {
      errors.push('SHA256SUMS.txt is missing a valid 64-char lowercase SHA-256 entry for sn_telemetry.exe.');
    } else if (telemetryRecordedSha !== telemetryActualSha) {
      errors.push(`SHA256SUMS.txt sn_telemetry.exe digest (${telemetryRecordedSha}) does not match unpacked binary (${telemetryActualSha}).`);
    }
  }

  let bodyText = '';
  if (fs.existsSync(notesPath)) {
    bodyText = fs.readFileSync(notesPath, 'utf8');
  } else {
    try {
      bodyText = formatReleaseNotesMarkdown({ rootDir, version: resolvedVersion });
    } catch (err) {
      errors.push(err.message);
    }
  }

  const downloadBase = `https://github.com/${repoSlug}/releases/download/${resolvedTag}`;
  const assets = [];
  for (const setupFileName of foundSetupFiles) {
    const fullPath = path.join(resolvedReleaseDir, setupFileName);
    const st = fs.statSync(fullPath);
    assets.push({
      name: setupFileName,
      browser_download_url: `${downloadBase}/${setupFileName}`,
      size: st.size
    });
  }
  if (fs.existsSync(sumsPath)) {
    assets.push({
      name: 'SHA256SUMS.txt',
      browser_download_url: `${downloadBase}/SHA256SUMS.txt`,
      size: Buffer.byteLength(sumsText, 'utf8')
    });
  }

  const releasePayload = {
    tag_name: resolvedTag,
    name: resolvedTitle,
    draft: false,
    prerelease: false,
    html_url: `https://github.com/${repoSlug}/releases/tag/${resolvedTag}`,
    published_at: new Date().toISOString(),
    body: bodyText,
    assets
  };

  const compat = updater.validateReleaseBackwardCompatibility(releasePayload, {
    expectedVersion: resolvedVersion,
    requireNonZeroSize: true,
    sumsText,
    actualFileSha256,
    actualArm64Sha256
  });

  const buildCompat = verifyBuildUpdaterCompatibility({
    rootDir,
    targetVersion: resolvedVersion,
    releaseTitle: resolvedTitle,
    strict: false,
    checkWingetVersion: false,
    checkChangelogForTarget: false
  });

  const dedupedErrors = Array.from(new Set([...errors, ...compat.errors, ...buildCompat.errors]));
  return {
    ok: dedupedErrors.length === 0,
    version: resolvedVersion,
    tagName: resolvedTag,
    releaseTitle: resolvedTitle,
    expectedSetupName,
    actualFileSha256,
    actualArm64Sha256,
    foundSetupFiles,
    upgradeMatrix: compat.upgradeMatrix,
    upgradeContinuity: buildCompat.upgradeContinuity,
    errors: dedupedErrors
  };
}

export function parseArgs(argv = []) {
  let targetVersion = '';
  let tagName = '';
  let releaseNotesVersion = '';
  let releaseDir = 'release';
  let releaseTitle = '';
  let verifyReleaseCompat = false;
  let verifyBuildCompat = false;
  let auto = false;
  let check = false;
  let ci = false;
  let dryRun = false;
  let notesText = '';
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i] || '').trim();
    if (!arg) continue;
    if (arg === '--auto') auto = true;
    else if (arg === '--check') check = true;
    else if (arg === '--ci') ci = true;
    else if (arg === '--dry-run' || arg === '-n') dryRun = true;
    else if (arg === '--verify-release-compat') verifyReleaseCompat = true;
    else if (arg === '--verify-build-compat') verifyBuildCompat = true;
    else if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--target' && argv[i + 1]) {
      targetVersion = String(argv[++i]).trim();
    } else if (arg.startsWith('--target=')) {
      targetVersion = arg.slice('--target='.length).trim();
    } else if (arg === '--tag' && argv[i + 1]) {
      tagName = String(argv[++i]).trim();
    } else if (arg.startsWith('--tag=')) {
      tagName = arg.slice('--tag='.length).trim();
    } else if (arg === '--release-dir' && argv[i + 1]) {
      releaseDir = String(argv[++i]).trim();
    } else if (arg.startsWith('--release-dir=')) {
      releaseDir = arg.slice('--release-dir='.length).trim();
    } else if (arg === '--release-title' && argv[i + 1]) {
      releaseTitle = String(argv[++i]).trim();
    } else if (arg.startsWith('--release-title=')) {
      releaseTitle = arg.slice('--release-title='.length).trim();
    } else if (arg === '--release-notes' && argv[i + 1]) {
      releaseNotesVersion = String(argv[++i]).trim();
    } else if (arg.startsWith('--release-notes=')) {
      releaseNotesVersion = arg.slice('--release-notes='.length).trim();
    } else if (arg === '--notes' && argv[i + 1]) {
      notesText = String(argv[++i]).trim();
    } else if (arg.startsWith('--notes=')) {
      notesText = arg.slice('--notes='.length).trim();
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return {
    targetVersion,
    tagName,
    releaseNotesVersion,
    releaseDir,
    releaseTitle,
    verifyReleaseCompat,
    verifyBuildCompat,
    auto,
    check,
    ci,
    dryRun,
    notesText,
    help
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      console.log('Usage: node scripts/sync-version.mjs [--target <X.Y.Z> | --auto | --release-notes <X.Y.Z> | --verify-build-compat | --verify-release-compat] [--tag <vX.Y.Z>] [--release-dir <dir>] [--check] [--ci] [--dry-run] [--notes="..."]');
      process.exit(0);
    }
    if (opts.verifyBuildCompat) {
      const report = verifyBuildUpdaterCompatibility({
        rootDir: REPO_ROOT,
        targetVersion: opts.targetVersion,
        releaseTitle: opts.releaseTitle,
        strict: true
      });
      if (!report.ok) {
        console.error(`[build:compat] FAILED for ${report.tagName}:\n - ${report.errors.join('\n - ')}`);
        process.exit(1);
      }
      console.log(`[build:compat] PASS: Build & packaging config for ${report.tagName} (${report.expectedSetupName}) verified compatible across v1.2.0–v2.0.0+ (${report.upgradeContinuity.length} changelog jump checks passed).`);
      process.exit(0);
    }
    if (opts.verifyReleaseCompat) {
      const report = verifyReleaseArtifactsCompatibility({
        rootDir: REPO_ROOT,
        releaseDir: opts.releaseDir,
        version: opts.targetVersion,
        tagName: opts.tagName,
        releaseTitle: opts.releaseTitle
      });
      if (!report.ok) {
        console.error(`[release:compat] FAILED for ${report.tagName}:\n - ${report.errors.join('\n - ')}`);
        process.exit(1);
      }
      console.log(`[release:compat] PASS: ${report.tagName} (${report.expectedSetupName}, sha256=${report.actualFileSha256.slice(0, 16)}...) verified compatible with all ${report.upgradeMatrix.length} baseline versions (v1.2.0–v2.0.0+).`);
      process.exit(0);
    }
    if (opts.releaseNotesVersion) {
      const md = formatReleaseNotesMarkdown({ rootDir: REPO_ROOT, version: opts.releaseNotesVersion });
      process.stdout.write(md);
      process.exit(0);
    }
    const res = syncVersion({ rootDir: REPO_ROOT, ...opts });
    if (!res.ok) process.exit(1);
  } catch (err) {
    console.error(`[version:sync] ERROR: ${err?.message || err}`);
    process.exit(1);
  }
}
