const path = require('path');
const { isPrivateOrRestrictedHost } = require('./system-info');

const REPO_SLUG = 'SkullNeel-Repo/SkullNeels-PC-Suite';
const REPO_SLUG_LOWER = REPO_SLUG.toLowerCase();

const ALLOWED_RELEASE_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com'
]);

function parseSemver(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim().replace(/^v/i, '');
  const match = trimmed.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  const preRaw = match[4] ? match[4].split('.').filter(Boolean) : [];
  return {
    major,
    minor,
    patch,
    prerelease: preRaw,
    isPrerelease: preRaw.length > 0,
    canonical: `${major}.${minor}.${patch}${preRaw.length ? `-${preRaw.join('.')}` : ''}`
  };
}

function normalizeVersionString(input) {
  const parsed = parseSemver(String(input || ''));
  return parsed ? parsed.canonical : '';
}

function compareSemver(a, b) {
  const pa = parseSemver(String(a || ''));
  const pb = parseSemver(String(b || ''));
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  // Release > prerelease
  if (!pa.isPrerelease && !pb.isPrerelease) return 0;
  if (!pa.isPrerelease && pb.isPrerelease) return 1;
  if (pa.isPrerelease && !pb.isPrerelease) return -1;

  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i++) {
    const idA = pa.prerelease[i];
    const idB = pb.prerelease[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    const numA = /^\d+$/.test(idA) ? Number(idA) : null;
    const numB = /^\d+$/.test(idB) ? Number(idB) : null;
    if (numA !== null && numB !== null) {
      if (numA !== numB) return numA > numB ? 1 : -1;
    } else if (numA !== null) {
      return -1;
    } else if (numB !== null) {
      return 1;
    } else if (idA !== idB) {
      return idA > idB ? 1 : -1;
    }
  }
  return 0;
}

function isAllowedReleaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || isPrivateOrRestrictedHost(host)) return false;
    if (!ALLOWED_RELEASE_HOSTS.has(host)) return false;
    const pathnameLower = parsed.pathname.toLowerCase();
    if (host === 'api.github.com') {
      return pathnameLower.startsWith(`/repos/${REPO_SLUG_LOWER}/`);
    }
    if (host === 'github.com') {
      return pathnameLower.startsWith(`/${REPO_SLUG_LOWER}/`);
    }
    return true;
  } catch {
    return false;
  }
}

function parseSha256Sums(sumsText, expectedFilename) {
  const map = {};
  const seenLower = new Set();
  const duplicateLower = new Set();
  if (typeof sumsText === 'string' && sumsText.trim()) {
    for (const rawLine of sumsText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      // Strict standard format: 64-char hex digest followed by whitespace and optional '*' + filename
      const match = line.match(/^([0-9a-fA-F]{64})\s+\*?(.+?)$/);
      if (!match) continue;
      const digest = match[1].toLowerCase();
      const rawName = match[2].trim();
      const baseName = path.posix.basename(rawName.replace(/\\/g, '/').replace(/^\.\//, ''));
      if (baseName) {
        const lowerKey = baseName.toLowerCase();
        if (seenLower.has(lowerKey)) {
          duplicateLower.add(lowerKey);
          for (const existingKey of Object.keys(map)) {
            if (existingKey.toLowerCase() === lowerKey) {
              delete map[existingKey];
            }
          }
          continue;
        }
        seenLower.add(lowerKey);
        map[baseName] = digest;
      }
    }
  }

  if (expectedFilename !== undefined) {
    const target = path.posix.basename(String(expectedFilename || '').replace(/\\/g, '/').trim());
    if (!target) return null;
    const lowerTarget = target.toLowerCase();
    if (duplicateLower.has(lowerTarget)) return null;
    if (map[target]) return map[target];
    for (const [k, v] of Object.entries(map)) {
      if (k.toLowerCase() === lowerTarget) return v;
    }
    return null;
  }
  return map;
}

function cleanBulletText(line) {
  return String(line || '')
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+\(#\d+\)\s*$/g, '')
    .trim();
}

function extractCompareUrl(line) {
  const match = String(line || '').match(/^\s*(?:\*\*)?Full Changelog(?:\*\*)?\s*:\s*(https:\/\/[^\s)>\]]+)/i);
  if (!match) return '';
  const candidate = match[1].trim();
  return isAllowedReleaseUrl(candidate) ? candidate : '';
}

function isBareCompareLine(line) {
  return /^\s*(?:[-*•]\s*)?(?:\*\*)?Full Changelog(?:\*\*)?\s*:\s*https?:\/\/\S+\s*$/i.test(String(line || ''));
}

function parseReleaseNotes(markdownBody) {
  const changes = [];
  const fixes = [];
  const notes = [];
  let compareUrl = '';
  const raw = String(markdownBody || '').trim();
  if (!raw) {
    return { changes, fixes, notes, compareUrl };
  }

  let section = 'notes';
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const foundCompare = extractCompareUrl(line);
    if (foundCompare) {
      if (!compareUrl) compareUrl = foundCompare;
      continue;
    }
    if (isBareCompareLine(line)) {
      continue;
    }

    if (/^#{1,6}\s+/.test(line)) {
      const heading = line.replace(/^#{1,6}\s+/, '').toLowerCase();
      if (/(fix|bug|patch|hotfix|security|issue|resolved)/i.test(heading)) {
        section = 'fixes';
      } else if (/(change|feature|what's new|whats new|added|enhancement|update|highlight)/i.test(heading)) {
        section = 'changes';
      } else {
        section = 'notes';
      }
      continue;
    }

    if (/^(?:[-*•]|\d+[.)])\s+/.test(line)) {
      const cleaned = cleanBulletText(line);
      if (!cleaned || isBareCompareLine(cleaned)) continue;
      if (section === 'fixes' || /^(?:fix|fixed|bugfix|patch)\s*[:\-]/i.test(cleaned)) {
        fixes.push(cleaned);
      } else if (section === 'changes' || /^(?:feat|feature|add|added|update|updated|improve|improved)\s*[:\-]/i.test(cleaned)) {
        changes.push(cleaned);
      } else {
        notes.push(cleaned);
      }
    }
  }

  if (changes.length === 0 && fixes.length === 0 && notes.length === 0) {
    for (const para of raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
      if (isBareCompareLine(para) || /^#{1,6}\s+/.test(para)) continue;
      const cleaned = cleanBulletText(para);
      if (cleaned) notes.push(cleaned);
    }
  }

  return { changes, fixes, notes, compareUrl };
}

module.exports = {
  REPO_SLUG,
  ALLOWED_RELEASE_HOSTS,
  parseSemver,
  normalizeVersionString,
  compareSemver,
  isAllowedReleaseUrl,
  parseSha256Sums,
  cleanBulletText,
  extractCompareUrl,
  isBareCompareLine,
  parseReleaseNotes
};
