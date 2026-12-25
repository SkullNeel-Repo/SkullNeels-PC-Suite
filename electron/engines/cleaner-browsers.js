const fs = require('fs');
const path = require('path');

/**
 * Discovers all Chromium profile folders inside a browser's User Data directory.
 */
function discoverChromiumProfiles(userDataDir, fallbackList = []) {
  const found = [];
  try {
    if (userDataDir && fs.existsSync(userDataDir)) {
      const entries = fs.readdirSync(userDataDir, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        if (ent.name === 'Default' || ent.name === 'Guest Profile' || /^Profile \d+$/i.test(ent.name)) {
          found.push(path.join(userDataDir, ent.name));
        }
      }
    }
  } catch {}
  return found.length > 0 ? found : fallbackList;
}

/**
 * Discovers Opera / Opera GX profiles including Default and custom sub-profiles.
 */
function discoverOperaProfiles(baseDir) {
  const found = [];
  try {
    if (baseDir && fs.existsSync(baseDir)) {
      found.push(baseDir);
      const entries = fs.readdirSync(baseDir, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        if (/^(?:Default|Profile \d+|_side_profiles)$/i.test(ent.name)) {
          const full = path.join(baseDir, ent.name);
          if (ent.name === '_side_profiles') {
            try {
              const subEntries = fs.readdirSync(full, { withFileTypes: true });
              for (const sub of subEntries) {
                if (sub.isDirectory()) found.push(path.join(full, sub.name));
              }
            } catch {}
          } else {
            found.push(full);
          }
        }
      }
    }
  } catch {}
  return found.length > 0 ? found : [baseDir];
}

const KNOWN_CONFLICTING_APPS = [
  { id: 'edge', name: 'Microsoft Edge', processName: 'msedge.exe', category: 'browser' },
  { id: 'brave', name: 'Brave Browser', processName: 'brave.exe', category: 'browser' },
  { id: 'chrome', name: 'Google Chrome', processName: 'chrome.exe', category: 'browser' },
  { id: 'firefox', name: 'Mozilla Firefox', processName: 'firefox.exe', category: 'browser' },
  { id: 'waterfox', name: 'Waterfox', processName: 'waterfox.exe', category: 'browser' },
  { id: 'librewolf', name: 'LibreWolf', processName: 'librewolf.exe', category: 'browser' },
  { id: 'zen', name: 'Zen Browser', processName: 'zen.exe', category: 'browser' },
  { id: 'vivaldi', name: 'Vivaldi', processName: 'vivaldi.exe', category: 'browser' },
  { id: 'arc', name: 'Arc Browser', processName: 'Arc.exe', category: 'browser' },
  { id: 'opera', name: 'Opera', processName: 'opera.exe', category: 'browser' },
  { id: 'discord', name: 'Discord', processName: 'Discord.exe', category: 'app' },
  { id: 'spotify', name: 'Spotify', processName: 'Spotify.exe', category: 'app' },
  { id: 'slack', name: 'Slack', processName: 'slack.exe', category: 'app' },
  { id: 'teams', name: 'Microsoft Teams', processName: 'ms-teams.exe', category: 'app' },
  { id: 'code', name: 'Visual Studio Code', processName: 'code.exe', category: 'app' }
];

/**
 * Builds candidate browser definitions covering Chromium-based (Edge, Brave, Chrome,
 * Vivaldi, Arc, Opera, Opera GX) and Gecko-based (Firefox, Waterfox, LibreWolf, Zen Browser)
 * with accurate %LOCALAPPDATA% cache2 discovery for Gecko browsers.
 */
function buildCandidateBrowsers(env = process.env) {
  const localAppData = env.LOCALAPPDATA || '';
  const appData = env.APPDATA || '';
  const progFiles = env['ProgramFiles'] || 'C:\\Program Files';
  const progFilesX86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

  return [
    {
      id: 'edge',
      name: 'Microsoft Edge',
      family: 'chromium',
      tier: 'major',
      processName: 'msedge.exe',
      executables: [
        path.join(progFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(progFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
      ],
      profiles: discoverChromiumProfiles(path.join(localAppData, 'Microsoft', 'Edge', 'User Data'), [
        path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'Default'),
        path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'Profile 1')
      ])
    },
    {
      id: 'brave',
      name: 'Brave Browser',
      family: 'chromium',
      tier: 'major',
      processName: 'brave.exe',
      executables: [
        path.join(progFiles, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
        path.join(progFilesX86, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')
      ],
      profiles: discoverChromiumProfiles(path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data'), [
        path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default')
      ])
    },
    {
      id: 'chrome',
      name: 'Google Chrome',
      family: 'chromium',
      tier: 'major',
      processName: 'chrome.exe',
      executables: [
        path.join(progFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(progFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe')
      ],
      profiles: discoverChromiumProfiles(path.join(localAppData, 'Google', 'Chrome', 'User Data'), [
        path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Default'),
        path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Profile 1')
      ])
    },
    {
      id: 'vivaldi',
      name: 'Vivaldi',
      family: 'chromium',
      tier: 'power',
      processName: 'vivaldi.exe',
      executables: [
        path.join(localAppData, 'Vivaldi', 'Application', 'vivaldi.exe'),
        path.join(progFiles, 'Vivaldi', 'Application', 'vivaldi.exe')
      ],
      profiles: discoverChromiumProfiles(path.join(localAppData, 'Vivaldi', 'User Data'), [
        path.join(localAppData, 'Vivaldi', 'User Data', 'Default')
      ])
    },
    {
      id: 'arc',
      name: 'Arc Browser',
      family: 'chromium',
      tier: 'power',
      processName: 'Arc.exe',
      executables: [
        path.join(localAppData, 'Programs', 'Arc', 'Arc.exe')
      ],
      profiles: discoverChromiumProfiles(path.join(localAppData, 'Packages', 'TheBrowserCompany.Arc_ttt1ap7aakyb4', 'LocalCache', 'Local', 'Arc', 'User Data'), [
        path.join(localAppData, 'Arc', 'User Data', 'Default')
      ])
    },
    {
      id: 'firefox',
      name: 'Mozilla Firefox',
      family: 'gecko',
      tier: 'gecko',
      processName: 'firefox.exe',
      executables: [
        path.join(progFiles, 'Mozilla Firefox', 'firefox.exe'),
        path.join(progFilesX86, 'Mozilla Firefox', 'firefox.exe')
      ],
      isFirefox: true,
      profilesDir: path.join(appData, 'Mozilla', 'Firefox', 'Profiles'),
      localProfilesDir: path.join(localAppData, 'Mozilla', 'Firefox', 'Profiles')
    },
    {
      id: 'waterfox',
      name: 'Waterfox',
      family: 'gecko',
      tier: 'gecko',
      processName: 'waterfox.exe',
      executables: [
        path.join(progFiles, 'Waterfox', 'waterfox.exe'),
        path.join(progFilesX86, 'Waterfox', 'waterfox.exe'),
        path.join(localAppData, 'Waterfox', 'waterfox.exe')
      ],
      isFirefox: true,
      profilesDir: path.join(appData, 'Waterfox', 'Profiles'),
      localProfilesDir: path.join(localAppData, 'Waterfox', 'Profiles')
    },
    {
      id: 'zen',
      name: 'Zen Browser',
      family: 'gecko',
      tier: 'gecko',
      processName: 'zen.exe',
      executables: [
        path.join(progFiles, 'Zen Browser', 'zen.exe'),
        path.join(localAppData, 'Programs', 'Zen Browser', 'zen.exe')
      ],
      isFirefox: true,
      profilesDir: path.join(appData, 'zen', 'Profiles'),
      localProfilesDir: path.join(localAppData, 'zen', 'Profiles')
    },
    {
      id: 'librewolf',
      name: 'LibreWolf',
      family: 'gecko',
      tier: 'gecko',
      processName: 'librewolf.exe',
      executables: [
        path.join(progFiles, 'LibreWolf', 'librewolf.exe'),
        path.join(progFilesX86, 'LibreWolf', 'librewolf.exe')
      ],
      isFirefox: true,
      profilesDir: path.join(appData, 'librewolf', 'Profiles'),
      localProfilesDir: path.join(localAppData, 'librewolf', 'Profiles')
    },
    {
      id: 'opera',
      name: 'Opera',
      family: 'chromium',
      tier: 'power',
      processName: 'opera.exe',
      executables: [
        path.join(localAppData, 'Programs', 'Opera', 'launcher.exe'),
        path.join(progFiles, 'Opera', 'launcher.exe')
      ],
      profiles: discoverOperaProfiles(path.join(appData, 'Opera Software', 'Opera Stable'))
    },
    {
      id: 'operagx',
      name: 'Opera GX',
      family: 'chromium',
      tier: 'power',
      processName: 'opera.exe',
      executables: [
        path.join(localAppData, 'Programs', 'Opera GX', 'launcher.exe')
      ],
      profiles: discoverOperaProfiles(path.join(appData, 'Opera Software', 'Opera GX Stable'))
    }
  ];
}

/**
 * Returns all Gecko/Firefox cache2 directories across both Roaming (%APPDATA%)
 * and Local (%LOCALAPPDATA%) profile roots.
 */
function getGeckoCacheDirs(browserMeta) {
  const dirs = [];
  const roots = [browserMeta?.localProfilesDir, browserMeta?.profilesDir].filter(Boolean);
  const seen = new Set();
  for (const root of roots) {
    try {
      if (!fs.existsSync(root)) continue;
      const entries = fs.readdirSync(root, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const cPath = path.join(root, ent.name, 'cache2');
        const key = cPath.toLowerCase();
        if (!seen.has(key) && fs.existsSync(cPath)) {
          seen.add(key);
          dirs.push(cPath);
        }
      }
    } catch {}
  }
  return dirs;
}

module.exports = {
  KNOWN_CONFLICTING_APPS,
  discoverChromiumProfiles,
  discoverOperaProfiles,
  buildCandidateBrowsers,
  getGeckoCacheDirs
};
