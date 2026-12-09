const fs = require('fs');
const path = require('path');
const { buildCandidateBrowsers } = require('./cleaner-browsers');

const HIGH_RISK_PERMISSIONS = new Set([
  '<all_urls>',
  '*://*/*',
  'http://*/*',
  'https://*/*',
  'debugger',
  'proxy',
  'webRequestBlocking',
  'nativeMessaging',
  'cookies',
  'clipboardRead',
  'management',
  'privacy'
]);

/**
 * Pure risk classifier for a parsed browser extension manifest.json.
 */
function classifyExtensionManifest(manifest, meta = {}) {
  const perms = [
    ...(Array.isArray(manifest?.permissions) ? manifest.permissions : []),
    ...(Array.isArray(manifest?.host_permissions) ? manifest.host_permissions : []),
    ...(Array.isArray(manifest?.optional_permissions) ? manifest.optional_permissions : [])
  ].map(p => String(p || '').trim()).filter(Boolean);

  const flaggedPermissions = [...new Set(perms.filter(p => HIGH_RISK_PERMISSIONS.has(p)))];
  let riskLevel = 'low';
  if (flaggedPermissions.includes('debugger') || flaggedPermissions.includes('proxy') || flaggedPermissions.includes('nativeMessaging') || flaggedPermissions.length >= 3) {
    riskLevel = 'high';
  } else if (flaggedPermissions.length > 0) {
    riskLevel = 'medium';
  }

  const rawName = String(manifest?.name || meta.extensionId || 'Browser Extension').trim();
  const displayName = rawName.startsWith('__MSG_') ? `${meta.extensionId || 'Localized Extension'}` : rawName;

  return {
    id: `${meta.browserId || 'browser'}:${meta.extensionId || displayName}`,
    extensionId: String(meta.extensionId || ''),
    browserId: String(meta.browserId || ''),
    browserName: String(meta.browserName || ''),
    profileName: String(meta.profileName || 'Default'),
    name: displayName.slice(0, 120),
    version: String(manifest?.version || '0.0.0').slice(0, 32),
    manifestVersion: Number(manifest?.manifest_version) || 2,
    description: String(manifest?.description || '').startsWith('__MSG_') ? '' : String(manifest?.description || '').slice(0, 200),
    permissionsCount: perms.length,
    flaggedPermissions,
    riskLevel,
    path: String(meta.installPath || '')
  };
}

/**
 * Read-only scanner enumerating installed browser extensions across Chrome, Edge,
 * Brave, Vivaldi, Opera, and Firefox profiles, flagging overly broad permissions.
 */
function auditBrowserExtensions(env = process.env) {
  const browsers = buildCandidateBrowsers(env);
  const extensions = [];

  for (const b of browsers) {
    if (b.isFirefox) {
      if (!b.profilesDir || !fs.existsSync(b.profilesDir)) continue;
      try {
        const profiles = fs.readdirSync(b.profilesDir, { withFileTypes: true }).filter(d => d.isDirectory());
        for (const prof of profiles) {
          const extJson = path.join(b.profilesDir, prof.name, 'extensions.json');
          if (!fs.existsSync(extJson)) continue;
          try {
            const parsed = JSON.parse(fs.readFileSync(extJson, 'utf8'));
            const addons = Array.isArray(parsed?.addons) ? parsed.addons : [];
            for (const addon of addons) {
              if (!addon || addon.type !== 'extension' || addon.location === 'app-builtin') continue;
              const perms = [
                ...(Array.isArray(addon.userPermissions?.permissions) ? addon.userPermissions.permissions : []),
                ...(Array.isArray(addon.userPermissions?.origins) ? addon.userPermissions.origins : [])
              ];
              extensions.push(classifyExtensionManifest({
                name: addon.defaultLocale?.name || addon.id,
                version: addon.version,
                description: addon.defaultLocale?.description || '',
                manifest_version: 2,
                permissions: perms
              }, {
                extensionId: addon.id,
                browserId: b.id,
                browserName: b.name,
                profileName: prof.name,
                installPath: addon.path || extJson
              }));
            }
          } catch {}
        }
      } catch {}
      continue;
    }

    const profiles = Array.isArray(b.profiles) ? b.profiles : [];
    for (const profDir of profiles) {
      const extRoot = path.join(profDir, 'Extensions');
      if (!fs.existsSync(extRoot)) continue;
      const profileName = path.basename(profDir);
      try {
        const extDirs = fs.readdirSync(extRoot, { withFileTypes: true }).filter(d => d.isDirectory());
        for (const extEnt of extDirs) {
          if (extEnt.name === 'Temp') continue;
          const extPath = path.join(extRoot, extEnt.name);
          try {
            const versions = fs.readdirSync(extPath, { withFileTypes: true })
              .filter(v => v.isDirectory())
              .map(v => v.name)
              .sort()
              .reverse();
            if (versions.length === 0) continue;
            const latestVerDir = path.join(extPath, versions[0]);
            const manifestFile = path.join(latestVerDir, 'manifest.json');
            if (!fs.existsSync(manifestFile)) continue;
            const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
            extensions.push(classifyExtensionManifest(manifest, {
              extensionId: extEnt.name,
              browserId: b.id,
              browserName: b.name,
              profileName,
              installPath: latestVerDir
            }));
          } catch {}
        }
      } catch {}
    }
  }

  const order = { high: 0, medium: 1, low: 2 };
  extensions.sort((a, b) => (order[a.riskLevel] - order[b.riskLevel]) || a.name.localeCompare(b.name));

  return {
    totalCount: extensions.length,
    highRiskCount: extensions.filter(e => e.riskLevel === 'high').length,
    mediumRiskCount: extensions.filter(e => e.riskLevel === 'medium').length,
    extensions,
    scannedAt: new Date().toISOString()
  };
}

/**
 * Tags Windows Store / AppX packages with clear reinstallability & inbox-system safety metadata.
 */
function classifyAppxReinstallability(appObj = {}) {
  const isStore = Boolean(appObj.isStoreApp || appObj.appxPackageFullName || /WindowsApps/i.test(String(appObj.installLocation || '')));
  if (!isStore) {
    return {
      isStoreApp: false,
      reinstallableFromStore: false,
      badge: 'Win32 / Desktop'
    };
  }
  const name = String(appObj.name || appObj.displayName || '').toLowerCase();
  const isSystemCore = /(windows\.store|vclibs|ui\.xaml|net\.native|appinstaller|desktopappinstaller|secHealthui|shellexperiencehost)/i.test(name);
  return {
    isStoreApp: true,
    reinstallableFromStore: !isSystemCore,
    badge: isSystemCore ? 'Windows System AppX' : 'Microsoft Store (Reinstallable)'
  };
}

module.exports = {
  HIGH_RISK_PERMISSIONS,
  classifyExtensionManifest,
  auditBrowserExtensions,
  classifyAppxReinstallability
};
