const catalog = require('./appstore-catalog.json');
const wingetUpdater = require('./winget-updater');

function getCatalog() {
  return catalog;
}

function normalizeMatchText(str) {
  return String(str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchInstalledCatalogIds(installedApps = []) {
  const installedIds = new Set();
  const names = (Array.isArray(installedApps) ? installedApps : [])
    .map((app) => normalizeMatchText(app?.name))
    .filter(Boolean);

  if (names.length === 0) return [];

  for (const item of catalog.apps || []) {
    const patterns = Array.isArray(item.matchPatterns) && item.matchPatterns.length > 0
      ? item.matchPatterns
      : [item.name];
    const matched = patterns.some((pat) => {
      const p = normalizeMatchText(pat);
      if (!p || p.length < 3) return false;
      return names.some((n) => n === p || n.startsWith(p + ' ') || n.includes(p));
    });
    if (matched) installedIds.add(item.id);
  }
  return Array.from(installedIds);
}

function isSafeHttpsUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function findCatalogApp(appId, wingetId) {
  const apps = Array.isArray(catalog.apps) ? catalog.apps : [];
  if (appId) {
    const byId = apps.find((a) => a.id === appId);
    if (byId) return byId;
  }
  if (wingetId) {
    const byWinget = apps.find((a) => a.wingetId && a.wingetId.toLowerCase() === String(wingetId).trim().toLowerCase());
    if (byWinget) return byWinget;
  }
  return null;
}

async function installCatalogApp(payload = {}, onProgress, options = {}) {
  const {
    appId = '',
    wingetId = '',
    name = '',
    installPath = '',
    interactive = undefined
  } = payload && typeof payload === 'object' ? payload : {};

  const entry = findCatalogApp(appId, wingetId);
  if (!entry) {
    return {
      success: false,
      rejected: true,
      id: String(appId || ''),
      name: 'Application',
      officialUrl: null,
      error: 'Refused: application is not present in the curated catalog.'
    };
  }

  const resolvedName = entry.name || entry.id || 'Application';
  const resolvedWingetId = typeof entry.wingetId === 'string' ? entry.wingetId.trim() : '';
  const resolvedOfficialUrl = entry.officialUrl && isSafeHttpsUrl(entry.officialUrl) ? entry.officialUrl : null;

  if ((entry.vendorPortalOnly && !resolvedWingetId) || !resolvedWingetId) {
    return {
      success: false,
      useVendorPortal: true,
      id: entry.id || '',
      name: resolvedName,
      officialUrl: resolvedOfficialUrl,
      error: resolvedOfficialUrl
        ? `"${resolvedName}" requires the official vendor installer portal for your exact hardware model.`
        : `"${resolvedName}" does not publish a silent Winget package.`
    };
  }

  const effectiveInstallPath = entry?.supportsCustomPath === false ? '' : String(installPath || '').trim();
  if (effectiveInstallPath) {
    const pathCheck = wingetUpdater.validateCustomInstallPath(effectiveInstallPath);
    if (!pathCheck.valid) {
      return {
        success: false,
        id: resolvedWingetId,
        name: resolvedName,
        invalidPath: true,
        error: pathCheck.error
      };
    }
  }

  const useInteractive = typeof interactive === 'boolean'
    ? interactive
    : Boolean(entry?.interactiveInstall);

  const installFn = typeof options.installFn === 'function'
    ? options.installFn
    : wingetUpdater.installWingetPackage;

  const res = await installFn(
    resolvedWingetId,
    {
      name: resolvedName,
      installPath: effectiveInstallPath,
      interactive: useInteractive,
      fallbackToDefaultOnLocationUnsupported: true,
      execFileFn: options.execFileFn,
      freeDiskBytes: options.freeDiskBytes,
      ignoreLowDisk: options.ignoreLowDisk,
      signal: options.signal
    },
    onProgress
  );

  return {
    ...res,
    appId: entry?.id || appId || null,
    name: resolvedName,
    officialUrl: resolvedOfficialUrl
  };
}

async function installRuntimesPack(packIdOrAll = 'all', onProgress, options = {}) {
  const packs = Array.isArray(catalog.runtimePacks) ? catalog.runtimePacks : [];
  const selectedPacks = packIdOrAll === 'all'
    ? packs
    : packs.filter((p) => p.id === packIdOrAll);

  if (selectedPacks.length === 0) {
    return {
      success: false,
      error: `Unknown runtime pack "${String(packIdOrAll)}".`,
      results: []
    };
  }

  const queue = [];
  for (const pack of selectedPacks) {
    for (const pkg of pack.packages || []) {
      queue.push({
        packId: pack.id,
        packName: pack.name,
        name: pkg.name,
        wingetId: pkg.wingetId,
        fallbackUrl: pkg.fallbackUrl
      });
    }
  }

  const emit = typeof onProgress === 'function' ? onProgress : () => {};
  const installFn = typeof options.installFn === 'function'
    ? options.installFn
    : wingetUpdater.installWingetPackage;

  const results = [];
  let installedCount = 0;
  let alreadyInstalledCount = 0;
  let rebootRequired = false;
  let aborted = false;

  for (let i = 0; i < queue.length; i++) {
    if (options.signal?.aborted) {
      aborted = true;
      break;
    }

    const item = queue[i];
    const basePercent = Math.round((i / queue.length) * 100);
    emit({
      phase: 'runtimes',
      packId: packIdOrAll,
      id: item.wingetId,
      name: item.name,
      current: i + 1,
      total: queue.length,
      stage: 'installing',
      percent: basePercent,
      line: `[${i + 1}/${queue.length}] Installing ${item.name}...`
    });

    const res = await installFn(
      item.wingetId,
      {
        name: item.name,
        installPath: '',
        interactive: false,
        execFileFn: options.execFileFn,
        freeDiskBytes: options.freeDiskBytes,
        ignoreLowDisk: options.ignoreLowDisk,
        signal: options.signal
      },
      (subProg) => {
        const subPct = typeof subProg?.percent === 'number'
          ? Math.min(99, Math.round(((i + subProg.percent / 100) / queue.length) * 100))
          : basePercent;
        emit({
          phase: 'runtimes',
          packId: packIdOrAll,
          id: item.wingetId,
          name: item.name,
          current: i + 1,
          total: queue.length,
          stage: subProg?.stage || 'installing',
          percent: subPct,
          line: subProg?.line || `[${i + 1}/${queue.length}] ${item.name}`
        });
      }
    );

    if (res?.aborted) {
      aborted = true;
      results.push({ ...item, success: false, aborted: true, error: res.error || 'Aborted by user.' });
      break;
    }

    if (res?.success) {
      if (res.alreadyInstalled) alreadyInstalledCount += 1;
      else installedCount += 1;
      if (res.rebootRequired) rebootRequired = true;
      results.push({
        ...item,
        success: true,
        alreadyInstalled: Boolean(res.alreadyInstalled),
        rebootRequired: Boolean(res.rebootRequired),
        message: res.message || `Installed ${item.name}`
      });
    } else {
      results.push({
        ...item,
        success: false,
        requiresAdmin: Boolean(res?.requiresAdmin),
        error: res?.error || `Failed to install ${item.name}`,
        fallbackUrl: item.fallbackUrl
      });
    }
  }

  const failedItems = results.filter((r) => !r.success && !r.aborted);
  const completedCount = installedCount + alreadyInstalledCount;
  const success = !aborted && failedItems.length === 0;

  emit({
    phase: 'runtimes',
    packId: packIdOrAll,
    id: packIdOrAll,
    name: packIdOrAll === 'all' ? 'All Mandatory Runtimes' : selectedPacks[0].name,
    current: results.length,
    total: queue.length,
    stage: aborted ? 'aborted' : (success ? 'completed' : 'failed'),
    percent: success ? 100 : Math.round((results.length / Math.max(1, queue.length)) * 100),
    line: aborted
      ? 'Runtime pack installation aborted.'
      : success
      ? `Runtime setup complete (${installedCount} installed, ${alreadyInstalledCount} already up to date).`
      : `Completed with ${failedItems.length} issue(s) (${completedCount}/${queue.length} ready).`
  });

  return {
    success,
    aborted,
    packId: packIdOrAll,
    total: queue.length,
    installedCount,
    alreadyInstalledCount,
    failedCount: failedItems.length,
    rebootRequired,
    results,
    error: failedItems.length > 0 ? failedItems[0].error : null
  };
}

module.exports = {
  getCatalog,
  matchInstalledCatalogIds,
  installCatalogApp,
  installRuntimesPack,
  validateCustomInstallPath: wingetUpdater.validateCustomInstallPath,
  isSafeHttpsUrl
};
