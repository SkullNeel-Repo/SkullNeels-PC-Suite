import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  compareSemverCore,
  detectHighestVersion,
  defaultRunGhReleases,
  defaultRunNativeBuild,
  syncVersion,
  verifyBuildUpdaterCompatibility
} from './sync-version.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const VALID_BUMP_TYPES = new Set(['patch', 'minor', 'major']);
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

export function bumpSemver(currentVersion, bumpType) {
  const cur = parseSemverCore(currentVersion);
  const kind = String(bumpType || '').trim().toLowerCase();
  if (!VALID_BUMP_TYPES.has(kind)) {
    throw new Error(`Unsupported release bump type "${bumpType}". Use patch, minor, or major.`);
  }
  if (kind === 'major') return `${cur.major + 1}.0.0`;
  if (kind === 'minor') return `${cur.major}.${cur.minor + 1}.0`;
  return `${cur.major}.${cur.minor}.${cur.patch + 1}`;
}

export function parseArgs(argv = []) {
  let bumpType = '';
  let targetVersion = '';
  let dryRun = false;
  let notesProvided = false;
  let notesText = '';
  let explicitEmptyNotes = false;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i] || '').trim();
    if (!arg) continue;
    if (arg === '--dry-run' || arg === '-n') {
      dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else if ((arg === '--target' || arg === '--version') && argv[i + 1]) {
      targetVersion = String(argv[++i]).trim();
    } else if (arg.startsWith('--target=')) {
      targetVersion = arg.slice('--target='.length).trim();
    } else if (arg.startsWith('--version=')) {
      targetVersion = arg.slice('--version='.length).trim();
    } else if (arg === '--notes') {
      notesProvided = true;
      const next = argv[i + 1];
      if (next !== undefined && !String(next).startsWith('--')) {
        notesText = String(next);
        if (!notesText.trim()) explicitEmptyNotes = true;
        i++;
      }
    } else if (arg.startsWith('--notes=')) {
      notesProvided = true;
      notesText = arg.slice('--notes='.length);
      if (!notesText.trim()) explicitEmptyNotes = true;
    } else if (VALID_BUMP_TYPES.has(arg.toLowerCase()) && !bumpType) {
      bumpType = arg.toLowerCase();
    } else {
      throw new Error(`Unknown or duplicate argument: ${arg}`);
    }
  }

  return {
    bumpType: bumpType || 'patch',
    targetVersion,
    dryRun,
    notesProvided,
    notesText: notesText.trim(),
    explicitEmptyNotes,
    help
  };
}

export function validateChangelogEntry(entry, expectedVersion) {
  if (!entry || typeof entry !== 'object') {
    return { valid: false, error: `CHANGELOG.json missing entry for version ${expectedVersion}.` };
  }
  if (entry.version !== expectedVersion) {
    return { valid: false, error: `CHANGELOG.json entry version mismatch (${entry.version} !== ${expectedVersion}).` };
  }
  if (typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
    return { valid: false, error: `CHANGELOG.json entry ${expectedVersion} has invalid date (expected YYYY-MM-DD).` };
  }
  if (typeof entry.title !== 'string' || !entry.title.trim()) {
    return { valid: false, error: `CHANGELOG.json entry ${expectedVersion} is missing a title.` };
  }
  const changes = Array.isArray(entry.changes) ? entry.changes.map(s => String(s || '').trim()).filter(Boolean) : [];
  const fixes = Array.isArray(entry.fixes) ? entry.fixes.map(s => String(s || '').trim()).filter(Boolean) : [];
  if (changes.length === 0 && fixes.length === 0) {
    return { valid: false, error: `CHANGELOG.json entry ${expectedVersion} must include non-empty changes[] or fixes[] release notes.` };
  }
  return { valid: true, changes, fixes };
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

export function defaultRunNpm(rootDir, scriptName) {
  const isWin = process.platform === 'win32';
  const cmd = isWin ? 'cmd.exe' : 'npm';
  const args = isWin ? ['/d', '/s', '/c', 'npm', 'run', scriptName] : ['run', scriptName];
  const res = spawnSync(cmd, args, {
    cwd: rootDir,
    stdio: 'inherit'
  });
  return typeof res.status === 'number' ? res.status : 1;
}

export function collectRecentCommitsSinceLastTag(rootDir, runGitFn = defaultRunGit) {
  const tagRes = runGitFn(rootDir, ['describe', '--tags', '--abbrev=0', '--match', 'v*']);
  const lastTag = tagRes.status === 0 ? tagRes.stdout.trim() : '';
  const logRange = lastTag ? `${lastTag}..HEAD` : 'HEAD';
  const logArgs = lastTag
    ? ['log', logRange, '--no-merges', '--pretty=format:%s']
    : ['log', '-n', '15', '--no-merges', '--pretty=format:%s'];
  const logRes = runGitFn(rootDir, logArgs);
  if (logRes.status !== 0) return { lastTag, commits: [] };

  const commits = logRes.stdout
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(s => s && !/^chore\(release\):/i.test(s));
  return { lastTag, commits };
}

export function scaffoldChangelogEntry({
  version,
  date = new Date().toISOString().slice(0, 10),
  notesText = '',
  commits = []
}) {
  const changes = [];
  const fixes = [];

  if (notesText && notesText.trim()) {
    const items = notesText
      .split(/\r?\n|;/)
      .map(s => s.trim())
      .filter(Boolean);
    for (const item of items) {
      if (/^(?:fix|bugfix|hotfix)\b[:(\s]/i.test(item)) {
        fixes.push(item.replace(/^(?:fix|bugfix|hotfix)(?:\([^)]*\))?:\s*/i, '').trim() || item);
      } else {
        changes.push(item.replace(/^(?:feat|chore|refactor|docs|perf)(?:\([^)]*\))?:\s*/i, '').trim() || item);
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
    throw new Error(`Refusing to release v${version} with empty release notes.`);
  }

  return {
    version,
    date,
    title: `SkullNeel's PC Suite v${version} — Maintenance & Feature Release`,
    changes,
    fixes
  };
}

export function updateVersionManifests({ rootDir, nextVersion, dryRun = false }) {
  const pkgPath = path.join(rootDir, 'package.json');
  const lockPath = path.join(rootDir, 'package-lock.json');

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const previousVersion = pkg.version;
  pkg.version = nextVersion;

  let lockUpdated = false;
  let lockData = null;
  if (fs.existsSync(lockPath)) {
    lockData = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    lockData.version = nextVersion;
    if (lockData.packages && typeof lockData.packages[''] === 'object' && lockData.packages[''] !== null) {
      lockData.packages[''].version = nextVersion;
    }
    lockUpdated = true;
  }

  if (!dryRun) {
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
    if (lockUpdated && lockData) {
      fs.writeFileSync(lockPath, `${JSON.stringify(lockData, null, 2)}\n`, 'utf8');
    }
  }

  return { previousVersion, nextVersion, lockUpdated };
}

export function runRelease({
  rootDir = REPO_ROOT,
  bumpType = 'patch',
  targetVersion = '',
  dryRun = false,
  notesProvided = false,
  notesText = '',
  explicitEmptyNotes = false,
  runGitFn = defaultRunGit,
  runNpmFn = defaultRunNpm,
  runGhReleasesFn = defaultRunGhReleases,
  runNativeBuildFn = defaultRunNativeBuild,
  logger = console
} = {}) {
  if (explicitEmptyNotes) {
    throw new Error('Refusing to release with empty --notes value.');
  }

  const pkgPath = path.join(rootDir, 'package.json');
  const changelogPath = path.join(rootDir, 'CHANGELOG.json');
  if (!fs.existsSync(pkgPath)) {
    throw new Error(`Missing package.json at ${pkgPath}`);
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const pkgVersion = parseSemverCore(pkg.version).raw;

  // Self-correcting base version: max(package.json, local git tags, gh releases)
  // Exclude CHANGELOG.json because upcoming release notes are added there prior to bumping.
  const detected = detectHighestVersion({
    rootDir,
    runGitFn,
    runGhReleasesFn,
    includeRemoteTags: false,
    includeChangelog: false
  });
  const highestExistingVersion = detected.highestVersion || pkgVersion;
  const currentVersion = compareSemverCore(highestExistingVersion, pkgVersion) > 0
    ? highestExistingVersion
    : pkgVersion;
  const stalePackageCorrected = currentVersion !== pkgVersion;
  if (stalePackageCorrected) {
    logger.log(`[release] Auto-corrected stale package.json base version ${pkgVersion} -> ${currentVersion} (highest existing tag/release).`);
  }

  let nextVersion = '';
  if (targetVersion && String(targetVersion).trim()) {
    nextVersion = parseSemverCore(targetVersion).raw;
    if (compareSemverCore(nextVersion, currentVersion) <= 0) {
      throw new Error(`Explicit target version "${nextVersion}" must be strictly greater than current base version "${currentVersion}".`);
    }
  } else {
    nextVersion = bumpSemver(currentVersion, bumpType);
  }
  const tagName = `v${nextVersion}`;

  // Check git state in live mode
  if (!dryRun) {
    const statusRes = runGitFn(rootDir, ['status', '--porcelain']);
    if (statusRes.status !== 0) {
      throw new Error(`git status failed: ${statusRes.stderr.trim()}`);
    }
    const dirtyLines = statusRes.stdout
      .split(/\r?\n/)
      .map(l => l.trimEnd())
      .filter(Boolean)
      .filter(l => !/^\s*[MARC?]{1,2}\s+(?:CHANGELOG\.json|package-lock\.json)$/.test(l));
    if (dirtyLines.length > 0) {
      throw new Error(`Working tree has uncommitted changes outside CHANGELOG.json:\n${dirtyLines.join('\n')}`);
    }
  }

  const tagCheck = runGitFn(rootDir, ['tag', '-l', tagName]);
  if (tagCheck.status === 0 && tagCheck.stdout.trim() === tagName) {
    throw new Error(`Git tag "${tagName}" already exists.`);
  }

  // Validate or scaffold CHANGELOG.json entry
  let changelogData = { schemaVersion: 1, releases: [] };
  if (fs.existsSync(changelogPath)) {
    changelogData = JSON.parse(fs.readFileSync(changelogPath, 'utf8'));
  }
  const existingReleases = Array.isArray(changelogData.releases) ? changelogData.releases : [];
  const existingEntry = existingReleases.find(r => r && r.version === nextVersion);

  let changelogStatus = 'existing';
  let resolvedEntry = existingEntry || null;

  if (existingEntry) {
    const check = validateChangelogEntry(existingEntry, nextVersion);
    if (!check.valid) {
      throw new Error(check.error);
    }
  } else if (notesProvided) {
    const { commits } = notesText ? { commits: [] } : collectRecentCommitsSinceLastTag(rootDir, runGitFn);
    resolvedEntry = scaffoldChangelogEntry({
      version: nextVersion,
      notesText,
      commits
    });
    changelogStatus = 'scaffolded';
  } else if (dryRun) {
    changelogStatus = 'missing_needs_entry_or_notes';
  } else {
    throw new Error(
      `CHANGELOG.json does not contain an entry for ${nextVersion}. Add one manually or pass --notes to scaffold from commits.`
    );
  }

  const verificationScripts = ['build:native', 'verify:ac', 'test', 'audit:all'];
  const commitMessage = `chore(release): ${tagName}`;
  const releaseTitle = `SkullNeel's PC Suite ${tagName}`;

  const preReleaseCompat = verifyBuildUpdaterCompatibility({
    rootDir,
    targetVersion: nextVersion,
    releaseTitle,
    strict: false,
    checkWingetVersion: false,
    checkChangelogForTarget: false
  });
  if (!preReleaseCompat.ok) {
    throw new Error(`Self-updater build compatibility check failed for ${tagName}:\n - ${preReleaseCompat.errors.join('\n - ')}`);
  }

  if (dryRun) {
    updateVersionManifests({ rootDir, nextVersion, dryRun: true });
    logger.log(`[release:dry-run] Bump (${bumpType}): ${currentVersion} -> ${nextVersion} (tag: ${tagName})`);
    logger.log(`[release:dry-run] Would run sync-version.mjs --target ${nextVersion} (package.json, package-lock.json, telemetry_native.cs, sn_telemetry.exe, CHANGELOG.json, winget manifests)`);
    if (changelogStatus === 'scaffolded') {
      logger.log(`[release:dry-run] Would prepend CHANGELOG.json entry:\n${JSON.stringify(resolvedEntry, null, 2)}`);
    } else if (changelogStatus === 'missing_needs_entry_or_notes') {
      logger.log(`[release:dry-run] Note: CHANGELOG.json has no ${nextVersion} entry yet (live release requires adding one or passing --notes).`);
    } else {
      logger.log(`[release:dry-run] Verified existing CHANGELOG.json entry for ${nextVersion}.`);
    }
    logger.log(`[release:dry-run] Updater compatibility gate (v1.2.0–v2.0.0+): PASS (${preReleaseCompat.expectedSetupName})`);
    logger.log(`[release:dry-run] Verification gates: ${verificationScripts.map(s => `npm run ${s}`).join(' && ')}`);
    logger.log(`[release:dry-run] Git steps: git add -A && git commit -m "${commitMessage}" && git tag -a "${tagName}" -m "Release ${tagName}" && git push origin HEAD --follow-tags`);
    return {
      ok: true,
      dryRun: true,
      bumpType,
      pkgVersion,
      baseVersion: currentVersion,
      stalePackageCorrected,
      currentVersion,
      nextVersion,
      tagName,
      changelogStatus,
      changelogEntry: resolvedEntry,
      updaterCompat: preReleaseCompat,
      verificationScripts,
      commitMessage
    };
  }

  // Live release mutation + verification via sync-version.mjs
  if (changelogStatus === 'scaffolded' && resolvedEntry) {
    const nextChangelog = {
      schemaVersion: changelogData.schemaVersion || 1,
      releases: [resolvedEntry, ...existingReleases]
    };
    fs.writeFileSync(changelogPath, `${JSON.stringify(nextChangelog, null, 2)}\n`, 'utf8');
  }
  syncVersion({
    rootDir,
    targetVersion: nextVersion,
    dryRun: false,
    notesText,
    runGitFn,
    runNativeBuildFn,
    logger
  });

  const postSyncCheck = syncVersion({
    rootDir,
    targetVersion: nextVersion,
    check: true,
    runGitFn,
    logger
  });
  if (!postSyncCheck.ok) {
    throw new Error(`Post-sync version check failed for ${tagName}:\n - ${postSyncCheck.violations.join('\n - ')}`);
  }

  const postSyncCompat = verifyBuildUpdaterCompatibility({
    rootDir,
    targetVersion: nextVersion,
    releaseTitle,
    strict: false,
    checkWingetVersion: true,
    checkChangelogForTarget: true
  });
  if (!postSyncCompat.ok) {
    throw new Error(`Post-sync self-updater compatibility check failed for ${tagName}:\n - ${postSyncCompat.errors.join('\n - ')}`);
  }

  for (const scriptName of verificationScripts) {
    logger.log(`[release] Running npm run ${scriptName}...`);
    const exitCode = runNpmFn(rootDir, scriptName);
    if (exitCode !== 0) {
      throw new Error(`Verification step "npm run ${scriptName}" failed with exit code ${exitCode}. Release aborted before commit/tag/push.`);
    }
  }

  const gitSteps = [
    ['add', '-A'],
    ['commit', '-m', commitMessage],
    ['tag', '-a', tagName, '-m', `Release ${tagName}`],
    ['push', 'origin', 'HEAD', '--follow-tags']
  ];
  for (const gitArgs of gitSteps) {
    const gRes = runGitFn(rootDir, gitArgs);
    if (gRes.status !== 0) {
      throw new Error(`git ${gitArgs.join(' ')} failed: ${gRes.stderr.trim() || gRes.stdout.trim()}`);
    }
  }

  logger.log(`[release] Published ${tagName} cleanly!`);
  return {
    ok: true,
    dryRun: false,
    bumpType,
    currentVersion,
    nextVersion,
    tagName,
    changelogStatus,
    changelogEntry: resolvedEntry,
    updaterCompat: postSyncCompat,
    verificationScripts,
    commitMessage
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      console.log('Usage: node scripts/release.mjs <patch|minor|major> [--dry-run] [--notes[="text"]]');
      process.exit(0);
    }
    runRelease({
      rootDir: REPO_ROOT,
      ...opts
    });
  } catch (err) {
    console.error(`[release] ERROR: ${err?.message || err}`);
    process.exit(1);
  }
}
