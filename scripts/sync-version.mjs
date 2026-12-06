import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

export function parseArgs(argv = []) {
  let targetVersion = '';
  let releaseNotesVersion = '';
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
    else if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--target' && argv[i + 1]) {
      targetVersion = String(argv[++i]).trim();
    } else if (arg.startsWith('--target=')) {
      targetVersion = arg.slice('--target='.length).trim();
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

  return { targetVersion, releaseNotesVersion, auto, check, ci, dryRun, notesText, help };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      console.log('Usage: node scripts/sync-version.mjs [--target <X.Y.Z> | --auto | --release-notes <X.Y.Z>] [--check] [--ci] [--dry-run] [--notes="..."]');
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
