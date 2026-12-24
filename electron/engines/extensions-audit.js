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

const CHROMIUM_ID_RE = /^[a-p]{32}$/i;
const MSG_TOKEN_RE = /__MSG_([A-Za-z0-9_@.-]+)__/g;

/**
 * Verified offline catalog of common Chrome / Edge / Brave / Chromium extension IDs
 * used as a high-precision fallback when a browser package omits or obfuscates _locales.
 */
const KNOWN_EXTENSION_CATALOG = {
  // User-verified & high-frequency Windows extensions
  ahmpjcflkgiildlgicmcieglgoilbfdp: { name: 'IDM Integration Module', description: 'Download files with Internet Download Manager.' },
  nimlmejbmnecnaghgmbahmbaddhjbecg: { name: 'Malwarebytes Browser Guard', description: 'Blocks malicious websites, trackers, scams, and ads.' },
  ohahllgiabjaoigichmmfljhkcfikeof: { name: 'AdBlocker Ultimate', description: 'Removes ads, pop-ups, and online tracking domains.' },
  ghbmnnjooekpmoecnnnilnnbdlolhkhi: { name: 'Google Docs Offline', description: 'Create and edit Google Docs, Sheets, and Slides offline.' },

  // Adblockers & Privacy
  cjpalhdlnbpafiamejdnhcphjbkeiagm: { name: 'uBlock Origin', description: 'Efficient wide-spectrum content and tracker blocker.' },
  ddkjiahejlhfcafbddmgiahcphecmpfh: { name: 'uBlock Origin Lite', description: 'Manifest V3 permission-less content blocker.' },
  gighmmpiobklfepjocnamgkkbiglidom: { name: 'AdBlock', description: 'Blocks pop-ups and intrusive ads across websites.' },
  cfhdojbkjhnklbpkdaibdccddilifddb: { name: 'Adblock Plus', description: 'Free ad and tracker blocker for Chromium browsers.' },
  mlomiejdfkolichcflejclcbmpeaniij: { name: 'Ghostery Tracker & Ad Blocker', description: 'Privacy suite blocking trackers, ads, and cookie pop-ups.' },
  pkehgijcmpdhfbdbbnkijodmdjhbjlgp: { name: 'Privacy Badger', description: 'EFF extension that learns to block invisible trackers.' },
  lckanjgmijmafbedllaakclkaicjfmnk: { name: 'ClearURLs', description: 'Strips tracking parameters from URLs automatically.' },
  ldpochfccmkkmhdbclfhpagapcfdljkj: { name: 'Decentraleyes', description: 'Protects against CDN tracking via local emulation.' },
  fhcgjolkccmbidfldomjliifgaodjagh: { name: 'Cookie AutoDelete', description: 'Automatically deletes unused cookies when tabs close.' },

  // Password Managers & Security
  nngceckbapebfimnlniiiahkandclblb: { name: 'Bitwarden Password Manager', description: 'Open-source password manager and passkey vault.' },
  aeblfdkhhhdcdjpifhhbdiojplfjncoa: { name: '1Password – Password Manager', description: 'Password manager and autofill companion.' },
  hdokiejnpimakedhajhdlcegeplioahd: { name: 'LastPass Password Manager', description: 'Password storage and automatic form fill.' },
  fdjamakpfbbddfjaooikfcpapjohcfmg: { name: 'Dashlane Password Manager', description: 'Password vault and identity autofill.' },
  ghmbeldphafepmbegfdlkpapadhbakde: { name: 'Proton Pass', description: 'End-to-end encrypted password manager and email aliases.' },
  fheoggkfdfchfphceeifdbepaooicaho: { name: 'McAfee WebAdvisor', description: 'Website safety ratings and phishing protection.' },
  gomekmidlodglbbmalcneegieacbdmki: { name: 'Avast Online Security & Privacy', description: 'Browser safety checks and anti-tracking protection.' },
  ahkjpbeeocnddjkakilopmfdlnjdpcdm: { name: 'Kaspersky Protection', description: 'Phishing, tracker, and banking protection helper.' },
  fnpbeacklnhmkkilekogeiekaglbmmka: { name: 'Norton Safe Web', description: 'Site reputation and malicious URL guard.' },

  // Productivity, Reading & Media
  eimadpbcbfnmbkopoojfekhnkhdbieeh: { name: 'Dark Reader', description: 'Dynamic dark theme for every website.' },
  kbfnbcaeplbcioakkpcpgfkobkghlhen: { name: 'Grammarly: AI Writing Assistant', description: 'Grammar, clarity, and spelling suggestions across the web.' },
  efaidnbmnnnibpcajpcglclefindmkaj: { name: 'Adobe Acrobat: PDF edit, convert, sign tools', description: 'View, annotate, and convert web pages to PDF.' },
  aapbdbdomjkkjkaonfhkkikfgjllcleb: { name: 'Google Translate', description: 'Translate highlighted text or entire web pages.' },
  ndjpnladcallmjemlbaebfadecfhkepb: { name: 'Microsoft 365', description: 'Quick access to Word, Excel, PowerPoint, and OneDrive.' },
  ppnbnpeolgkicgegkbkbjmhlideopiji: { name: 'Microsoft Single Sign On', description: 'Windows account single sign-on integration.' },
  bmnlcjabgnpnenekpadlanbbkooimhnj: { name: 'PayPal Honey', description: 'Automatic coupon code finder and price tracking.' },
  mnjggcdmjocbbbhaepdhchncahnbgone: { name: 'SponsorBlock for YouTube', description: 'Skips sponsor segments and intros on YouTube.' },
  gebbhagfogifgggkldgodflihgfeippi: { name: 'Return YouTube Dislike', description: 'Restores dislike counts on YouTube videos.' },
  ponfpcnoihfmfllpaingbgckeeldkhle: { name: 'Enhancer for YouTube', description: 'Playback controls, cinema mode, and custom shortcuts.' },
  fdpohaocaechififmbbbbbknoalclacl: { name: 'GoFullPage – Full Page Screen Capture', description: 'Captures complete scrolling webpage screenshots.' },
  chphlpgkkbolifaimnlloiipkdnihall: { name: 'OneTab', description: 'Collapses open tabs into a single memory-saving list.' },
  laookkfknpbbblfpciffpaejjkokdgca: { name: 'Momentum', description: 'Personal new-tab dashboard with focus tools.' },
  knheggckgoiihginacbkhaalnibhilkk: { name: 'Notion Web Clipper', description: 'Save web pages directly into Notion workspaces.' },
  liecbddmkiiihnedobmlmillhodjkdmb: { name: 'Loom – Screen Recorder', description: 'Record browser tabs and camera walkthroughs.' },
  neebplgakaahbhdphmkckjjcegoiijjo: { name: 'Keepa – Amazon Price Tracker', description: 'Price history graphs and deal alerts on Amazon.' },
  cmeakgjggjdlcpncigglobpjbkabhmjl: { name: 'Steam Inventory Helper', description: 'Market pricing and inventory tools for Steam.' },
  dnhpnfgdlenaccegplpojghhmaamnnfp: { name: 'Augmented Steam', description: 'Enhanced store info and price history for Steam.' },

  // Developer, Userscripts & VPNs
  dhdgffkkebhmkfjojejmpbldmpobfkfo: { name: 'Tampermonkey', description: 'Popular userscript manager for Chromium browsers.' },
  jinjaccalgkegednnccohejagnlnfdag: { name: 'Violentmonkey', description: 'Open-source userscript manager.' },
  clngdbkpkpeebahjckkjfobafhncgmne: { name: 'Stylus', description: 'Userstyles manager to customize website appearance.' },
  fmkadmapgofadopljbjfkapdkoienihi: { name: 'React Developer Tools', description: 'Inspect React component hierarchies in DevTools.' },
  lmhkpmbekcpmknklioeibfkpmmfibljd: { name: 'Redux DevTools', description: 'Inspect and time-travel debug Redux state changes.' },
  nhdogjmejiglipccpnnnanhbledajbpd: { name: 'Vue.js devtools', description: 'Browser DevTools extension for debugging Vue apps.' },
  gppongmhjkpfnbhagpmjfkannfbllamg: { name: 'Wappalyzer – Technology profiler', description: 'Identifies frameworks, servers, and tools on websites.' },
  gbmdgpbipfallnflgajpaliibnhdgobh: { name: 'JSON Viewer', description: 'Syntax-highlighted formatter for JSON responses.' },
  fjoaledfpmneenckfbmbhkmimnjnocai: { name: 'NordVPN', description: 'Encrypted VPN proxy extension for browser traffic.' },
  fgddmllnllkalaagkghckoinaemmogpe: { name: 'ExpressVPN', description: 'Browser proxy control for ExpressVPN.' },
  ailoabdmgclmfmhdagmlohpjlbpffblp: { name: 'Surfshark VPN Extension', description: 'Browser VPN proxy and tracker blocker.' },
  nkbihfbeogaeaoehlefnkodbefgpgknn: { name: 'MetaMask', description: 'Ethereum and Web3 browser wallet.' },
  bfnaelmomeimhlpmgjnjophhpkkoljpa: { name: 'Phantom', description: 'Multi-chain crypto wallet extension.' }
};

const MAX_EXT_JSON_BYTES = 5 * 1024 * 1024;
const localeCache = new Map();
const MAX_LOCALE_CACHE = 128;

function safeReadJson(filePath) {
  try {
    if (!filePath || typeof filePath !== 'string') return null;
    const st = fs.lstatSync(filePath);
    if (st.isSymbolicLink() || !st.isFile() || st.size > MAX_EXT_JSON_BYTES) return null;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function compareVersionsDesc(a, b) {
  const pa = String(a || '').split(/[.-]/).map((s) => (/^\d+$/.test(s) ? Number(s) : s));
  const pb = String(b || '').split(/[.-]/).map((s) => (/^\d+$/.test(s) ? Number(s) : s));
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (typeof va === 'number' && typeof vb === 'number') {
      if (va !== vb) return vb - va;
    } else {
      const sa = String(va);
      const sb = String(vb);
      if (sa !== sb) return sb.localeCompare(sa);
    }
  }
  return 0;
}

/**
 * Loads a case-insensitive lookup map of Chromium _locales/<locale>/messages.json strings.
 * Reads only default_locale + en* locales (cached) instead of scanning every locale folder.
 */
function loadExtensionLocaleMessages(installPath, defaultLocale = '') {
  if (!installPath) return {};
  const cacheKey = `${installPath}|${String(defaultLocale || '').toLowerCase()}`;
  if (localeCache.has(cacheKey)) return localeCache.get(cacheKey);

  const localesDir = path.join(installPath, '_locales');
  if (!fs.existsSync(localesDir)) return {};

  let availableDirs = [];
  try {
    availableDirs = fs.readdirSync(localesDir, { withFileTypes: true })
      .filter(d => !d.isSymbolicLink() && d.isDirectory())
      .map(d => d.name);
  } catch {
    return {};
  }
  if (availableDirs.length === 0) return {};

  const dirByLower = new Map(availableDirs.map(name => [name.toLowerCase(), name]));
  const enFallbackDirs = availableDirs.filter(d => /^en(?:[_-]|$)/i.test(d));
  const preferred = [
    String(defaultLocale || '').trim(),
    'en',
    'en_us',
    'en-us',
    'en_gb',
    'en-gb',
    ...enFallbackDirs
  ].filter(Boolean);

  const merged = {};
  const visited = new Set();

  // Read in reverse priority so highest-priority locale wins on key collisions
  const orderedDirs = [];
  for (const cand of preferred) {
    const exact = dirByLower.get(cand.toLowerCase()) || dirByLower.get(cand.toLowerCase().replace('-', '_'));
    if (exact && !visited.has(exact)) {
      visited.add(exact);
      orderedDirs.push(exact);
    }
  }

  for (let i = orderedDirs.length - 1; i >= 0; i -= 1) {
    const msgJson = safeReadJson(path.join(localesDir, orderedDirs[i], 'messages.json'));
    if (!msgJson || typeof msgJson !== 'object') continue;
    for (const [key, entry] of Object.entries(msgJson)) {
      const val = typeof entry === 'string' ? entry : entry?.message;
      if (typeof val === 'string' && val.trim()) {
        merged[key.toLowerCase()] = val.trim();
      }
    }
  }

  if (localeCache.size >= MAX_LOCALE_CACHE) {
    const oldestKey = localeCache.keys().next().value;
    if (oldestKey !== undefined) localeCache.delete(oldestKey);
  }
  localeCache.set(cacheKey, merged);
  return merged;
}

/**
 * Expands Chromium __MSG_<key>__ i18n tokens using case-insensitive messages.json entries.
 */
function expandManifestMessages(rawText, messages = {}) {
  const input = String(rawText || '').trim();
  if (!input) return '';
  if (!input.includes('__MSG_')) return input;

  let unresolved = false;
  const expanded = input.replace(MSG_TOKEN_RE, (_full, key) => {
    const hit = messages[String(key || '').toLowerCase()];
    if (hit) return hit;
    unresolved = true;
    return '';
  }).replace(/\s{2,}/g, ' ').trim();

  if (unresolved && !expanded) return '';
  return expanded;
}

function isUsableHumanName(candidate, extensionId = '') {
  const clean = String(candidate || '').trim();
  if (!clean) return false;
  if (clean.includes('__MSG_')) return false;
  if (CHROMIUM_ID_RE.test(clean)) return false;
  if (extensionId && clean.toLowerCase() === String(extensionId).toLowerCase() && CHROMIUM_ID_RE.test(extensionId)) {
    return false;
  }
  return true;
}

/**
 * Extracts cached extension display names from Chromium profile Preferences / Secure Preferences.
 */
function loadProfilePreferenceHints(profileDir) {
  const hints = {};
  if (!profileDir) return hints;
  for (const fileName of ['Preferences', 'Secure Preferences']) {
    const parsed = safeReadJson(path.join(profileDir, fileName));
    const settings = parsed?.extensions?.settings;
    if (!settings || typeof settings !== 'object') continue;
    for (const [extId, info] of Object.entries(settings)) {
      if (!info || typeof info !== 'object') continue;
      const m = info.manifest || {};
      const candName = m.name || m.short_name || m.action?.default_title || m.browser_action?.default_title || '';
      const candDesc = m.description || '';
      if (isUsableHumanName(candName, extId)) {
        hints[extId.toLowerCase()] = {
          name: String(candName).trim(),
          description: isUsableHumanName(candDesc, extId) ? String(candDesc).trim() : ''
        };
      }
    }
  }
  return hints;
}

/**
 * Resolves the exact human-readable name & description for an extension manifest,
 * combining _locales expansion, short_name/action title fallbacks, profile Preferences cache,
 * and verified offline catalog lookup so raw 32-char IDs are auto-corrected cleanly.
 */
function resolveExtensionIdentity(manifest = {}, meta = {}) {
  const extId = String(meta.extensionId || '').trim();
  const extIdLower = extId.toLowerCase();
  const messages = meta.localeMessages && typeof meta.localeMessages === 'object'
    ? meta.localeMessages
    : loadExtensionLocaleMessages(meta.installPath, manifest?.default_locale);
  const catalogHit = KNOWN_EXTENSION_CATALOG[extIdLower] || null;
  const prefHit = meta.preferenceHint || null;

  const rawName = String(manifest?.name || '').trim();
  const expandedName = expandManifestMessages(rawName, messages);
  const expandedShort = expandManifestMessages(manifest?.short_name, messages);
  const expandedActionTitle = expandManifestMessages(
    manifest?.action?.default_title || manifest?.browser_action?.default_title || manifest?.page_action?.default_title,
    messages
  );

  let name = '';
  let resolutionSource = 'fallback';

  if (isUsableHumanName(expandedName, extId)) {
    name = expandedName;
    resolutionSource = rawName.includes('__MSG_') ? 'locales' : 'manifest';
  } else if (isUsableHumanName(expandedShort, extId)) {
    name = expandedShort;
    resolutionSource = 'short_name';
  } else if (isUsableHumanName(expandedActionTitle, extId)) {
    name = expandedActionTitle;
    resolutionSource = 'action_title';
  } else if (prefHit && isUsableHumanName(prefHit.name, extId)) {
    name = prefHit.name;
    resolutionSource = 'preferences';
  } else if (catalogHit?.name) {
    name = catalogHit.name;
    resolutionSource = 'catalog';
  } else if (extId && CHROMIUM_ID_RE.test(extId)) {
    name = `Unidentified Extension (${extId.slice(0, 8)}…)`;
    resolutionSource = 'fallback';
  } else {
    name = extId || 'Browser Extension';
    resolutionSource = extId ? 'manifest' : 'fallback';
  }

  const rawDesc = String(manifest?.description || '').trim();
  const expandedDesc = expandManifestMessages(rawDesc, messages);
  const description = (isUsableHumanName(expandedDesc, extId) ? expandedDesc : '')
    || prefHit?.description
    || catalogHit?.description
    || '';

  return {
    name: name.slice(0, 120),
    description: description.slice(0, 220),
    resolutionSource,
    isUnresolvedId: resolutionSource === 'fallback' && CHROMIUM_ID_RE.test(extId)
  };
}

/**
 * Pure risk classifier for a parsed browser extension manifest.json.
 */
function classifyExtensionManifest(manifest, meta = {}) {
  const contentScriptMatches = [];
  if (Array.isArray(manifest?.content_scripts)) {
    for (const cs of manifest.content_scripts) {
      if (Array.isArray(cs?.matches)) {
        for (const m of cs.matches) {
          if (m) contentScriptMatches.push(String(m).trim());
        }
      }
    }
  }

  const requiredPerms = [
    ...(Array.isArray(manifest?.permissions) ? manifest.permissions : []),
    ...(Array.isArray(manifest?.host_permissions) ? manifest.host_permissions : []),
    ...contentScriptMatches
  ].map(p => String(p || '').trim()).filter(Boolean);

  const optionalPermissions = [
    ...(Array.isArray(manifest?.optional_permissions) ? manifest.optional_permissions : []),
    ...(Array.isArray(manifest?.optional_host_permissions) ? manifest.optional_host_permissions : [])
  ].map(p => String(p || '').trim()).filter(Boolean);

  const flaggedPermissions = [...new Set(requiredPerms.filter(p => HIGH_RISK_PERMISSIONS.has(p)))];
  const flaggedOptionalPermissions = [...new Set(optionalPermissions.filter(p => HIGH_RISK_PERMISSIONS.has(p)))];
  let riskLevel = 'low';
  if (flaggedPermissions.includes('debugger') || flaggedPermissions.includes('proxy') || flaggedPermissions.includes('nativeMessaging') || flaggedPermissions.length >= 3) {
    riskLevel = 'high';
  } else if (flaggedPermissions.length > 0) {
    riskLevel = 'medium';
  }

  const identity = resolveExtensionIdentity(manifest, meta);

  return {
    id: `${meta.browserId || 'browser'}:${meta.extensionId || identity.name}`,
    extensionId: String(meta.extensionId || ''),
    browserId: String(meta.browserId || ''),
    browserName: String(meta.browserName || ''),
    profileName: String(meta.profileName || 'Default'),
    name: identity.name,
    version: String(manifest?.version || '0.0.0').slice(0, 32),
    manifestVersion: Number(manifest?.manifest_version) || 2,
    description: identity.description,
    resolutionSource: identity.resolutionSource,
    isUnresolvedId: identity.isUnresolvedId,
    permissionsCount: requiredPerms.length,
    optionalPermissions,
    flaggedOptionalPermissions,
    flaggedPermissions,
    riskLevel,
    path: String(meta.installPath || '')
  };
}

/**
 * Read-only scanner enumerating installed browser extensions across Chrome, Edge,
 * Brave, Vivaldi, Opera, and Firefox profiles, resolving localized names & flagging broad permissions.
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
            const parsed = safeReadJson(extJson);
            const addons = Array.isArray(parsed?.addons) ? parsed.addons : [];
            for (const addon of addons) {
              if (!addon || addon.type !== 'extension' || addon.location === 'app-builtin') continue;
              const perms = [
                ...(Array.isArray(addon.userPermissions?.permissions) ? addon.userPermissions.permissions : []),
                ...(Array.isArray(addon.userPermissions?.origins) ? addon.userPermissions.origins : [])
              ];
              extensions.push(classifyExtensionManifest({
                name: addon.defaultLocale?.name || addon.name || addon.id,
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
      const preferenceHints = loadProfilePreferenceHints(profDir);
      try {
        const extDirs = fs.readdirSync(extRoot, { withFileTypes: true }).filter(d => !d.isSymbolicLink() && d.isDirectory());
        for (const extEnt of extDirs) {
          if (extEnt.name === 'Temp') continue;
          const extPath = path.join(extRoot, extEnt.name);
          try {
            const versions = fs.readdirSync(extPath, { withFileTypes: true })
              .filter(v => !v.isSymbolicLink() && v.isDirectory())
              .map(v => v.name)
              .sort(compareVersionsDesc);
            if (versions.length === 0) continue;
            const latestVerDir = path.join(extPath, versions[0]);
            const manifestFile = path.join(latestVerDir, 'manifest.json');
            const manifest = safeReadJson(manifestFile);
            if (!manifest) continue;
            extensions.push(classifyExtensionManifest(manifest, {
              extensionId: extEnt.name,
              browserId: b.id,
              browserName: b.name,
              profileName,
              installPath: latestVerDir,
              preferenceHint: preferenceHints[extEnt.name.toLowerCase()] || null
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
  KNOWN_EXTENSION_CATALOG,
  loadExtensionLocaleMessages,
  expandManifestMessages,
  loadProfilePreferenceHints,
  resolveExtensionIdentity,
  classifyExtensionManifest,
  compareVersionsDesc,
  auditBrowserExtensions,
  classifyAppxReinstallability
};
