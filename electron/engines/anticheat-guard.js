/**
 * Centralized anti-cheat, game launcher, and OS core protection denylist.
 * Single source of truth enforced across optimizer, scheduler, cleaner, network, and uninstaller engines.
 */

const fs = require('fs');
const path = require('path');

const SHORT_83_SEGMENT_RE = /(?:^|[\\/])[^\\/]*~\d+(?:[\\/.]|$)/;

const PS_PROTECTED_PROCESS_PATTERN =
  '^(?:' +
  // OS Core, Security & Self
  'system|idle|registry|memory compression|ntoskrnl|smss|csrss|wininit|services|lsass|lsaiso|dwm|audiodg|svchost|winlogon|fontdrvhost|sihost|explorer|msmpeng|nissrv|securityhealth.*|smartscreen|skullneel.*|sn_telemetry.*|' +
  // Anti-Cheats (including EA Javelin, Nexon BlackCipher, Denuvo, ESEA, Roblox Hyperion/Byfron, and vendor-prefixed *anti-cheat*)
  'vgc|vgk|vgtray|vanguard.*|faceit.*|easyanticheat.*|eac.*|beservice.*|bedaisy.*|beclient.*|battleye.*|ricochet.*|randgrid.*|pnkbstr.*|punkbuster.*|nprotect.*|gameguard.*|npgg.*|gamemon.*|xhunter.*|wellbia.*|xigncode.*|hoyokprotect.*|mhyprot.*|sguard.*|tenprotect.*|ace-guard.*|anti-cheat-expert.*|equ8.*|neac.*|akros.*|esportal.*|challengermode.*|fairfight.*|eaanticheat.*|javelin.*|blackcipher.*|nexonguard.*|denuvo.*|esea.*|eseadriver.*|hyperion.*|byfron.*|robloxplayerbeta|.*anti[-_]?cheat.*|' +
  // Game Launchers & Libraries
  'steam.*|riot.*|leagueclient.*|league of legends.*|valorant.*|epicgames.*|epicwebhelper.*|battle\\.net.*|battlenet.*|blizzard.*|eadesktop.*|eabackgroundservice.*|ealauncher.*|origin.*|ubisoft.*|upc|uplay.*|gog.*|galaxyclient.*|galaxycommunication.*|xbox.*|gamingservices.*' +
  ')$';

const PS_PROTECTED_PATH_PATTERN =
  '(?:^|[\\\\/._\\-\\s])(?:' +
  // Anti-Cheat directories & temp/driver artifacts
  'riot[\\s._-]*vanguard|vanguard[^\\\\/]*|(?:vgc|vgk|vgtray)(?:[\\\\/._\\-\\s]|$)|vgk[a-z0-9._-]*|faceit[^\\\\/]*|easyanticheat[^\\\\/]*|eac(?:[\\\\/._\\-\\s]|$)|battleye[^\\\\/]*|(?:beservice|bedaisy|beclient)[^\\\\/]*|ricochet[^\\\\/]*|randgrid[^\\\\/]*|(?:punkbuster|pnkbstr)[^\\\\/]*|(?:nprotect|gameguard|npgg)[^\\\\/]*|(?:xigncode|wellbia|xhunter)[^\\\\/]*|(?:hoyokprotect|mhyprot)[^\\\\/]*|(?:sguard|tenprotect|anti[-_\\s]?cheat[-_\\s]?expert)[^\\\\/]*|(?:equ8|neac|akros|esportal|challengermode|fairfight)[^\\\\/]*|(?:eaanticheat|javelin|blackcipher|nexonguard|denuvo|esea|eseadriver|hyperion|byfron)[^\\\\/]*|[^\\\\/]*anti[\\s._-]*cheat[^\\\\/]*|' +
  // Game Launchers & Libraries
  'riot[\\s._-]*games|riotclient[^\\\\/]*|steam(?:apps|library|client|works|service)?(?:[\\\\/._\\-\\s]|$)|epic[\\s._-]*games|epicgameslauncher|epicwebhelper|battle\\.net|battlenet|blizzard|ea[\\s._-]*(?:desktop|games|app)|electronic[\\s._-]*arts|origin[\\s._-]*games|origin(?:[\\\\/]|$)|ubisoft(?:[\\s._-]*(?:connect|game[\\s._-]*launcher))?|uplay|gog[\\s._-]*galaxy|galaxyclient|gog\\.com|xboxgames|gamingservices|windowsapps|xbox(?:[\\\\/._\\-\\s]|$)|' +
  // Critical Windows Core & Security directories
  'windows[\\\\/](?:system32|syswow64)(?:[\\\\/]|$)|(?:windows[\\s._-]*defender(?![\\\\/]scans[\\\\/]history)|windefend|securityhealth|smartscreen)(?:[\\\\/._\\-\\s]|$)' +
  ')';

const PS_PROTECTED_SERVICE_PATTERN =
  '^(?:' +
  // Anti-Cheats
  'vgc|vgk|vanguard.*|faceit.*|easyanticheat.*|eac.*|beservice.*|bedaisy.*|beclient.*|battleye.*|ricochet.*|randgrid.*|pnkbstr.*|punkbuster.*|nprotect.*|gameguard.*|npgg.*|xhunter.*|wellbia.*|xigncode.*|hoyokprotect.*|mhyprot.*|sguard.*|tenprotect.*|ace-.*|anti-cheat-expert.*|equ8.*|neac.*|akros.*|esportal.*|challengermode.*|fairfight.*|eaanticheat.*|javelin.*|blackcipher.*|nexonguard.*|denuvo.*|esea.*|eseadriver.*|hyperion.*|byfron.*|.*anti[-_]?cheat.*|' +
  // Game Launchers
  'steam.*|riot.*|epic.*|battle\\.net.*|battlenet.*|blizzard.*|eabackgroundservice.*|eadesktop.*|origin.*|ubisoft.*|uplay.*|gog.*|galaxy.*|gamingservices.*|xbox(?!gipsvc$).*|' +
  // OS Core & Security
  'windefend|wdnissvc|sense|mpssvc|bfe|wscsvc|securityhealthservice|trustedinstaller|rpcss|dcomlaunch|lsass|samss|eventlog|plugplay|power|winmgmt|schedule|cryptsvc|dhcp|dnscache|netman|nlasvc|audiosrv|audioendpointbuilder|wininit|smss|csrss' +
  ')$';

const PS_PROTECTED_REGISTRY_PATTERN =
  '(?:^|[\\\\/])(?:' +
  // Anti-Cheats
  'riot[\\s._-]*vanguard|vgc|vgk|vgtray|vanguard[^\\\\/]*|faceit[^\\\\/]*|easyanticheat[^\\\\/]*|eac|battleye[^\\\\/]*|beservice[^\\\\/]*|bedaisy[^\\\\/]*|beclient[^\\\\/]*|ricochet[^\\\\/]*|randgrid[^\\\\/]*|punkbuster[^\\\\/]*|pnkbstr[^\\\\/]*|nprotect[^\\\\/]*|gameguard[^\\\\/]*|npgg[^\\\\/]*|xigncode[^\\\\/]*|xhunter[^\\\\/]*|wellbia[^\\\\/]*|hoyokprotect[^\\\\/]*|mhyprot[^\\\\/]*|sguard[^\\\\/]*|tenprotect[^\\\\/]*|equ8[^\\\\/]*|neac[^\\\\/]*|akros[^\\\\/]*|esportal[^\\\\/]*|challengermode[^\\\\/]*|fairfight[^\\\\/]*|eaanticheat[^\\\\/]*|javelin[^\\\\/]*|blackcipher[^\\\\/]*|nexonguard[^\\\\/]*|denuvo[^\\\\/]*|esea[^\\\\/]*|eseadriver[^\\\\/]*|hyperion[^\\\\/]*|byfron[^\\\\/]*|[^\\\\/]*anti[\\s._-]*cheat[^\\\\/]*|' +
  // Game Launchers & Libraries
  'riot[\\s._-]*games|valve[\\\\/]steam|steam|epic[\\s._-]*games|epicgames[^\\\\/]*|battle\\.net|battlenet|blizzard|ea[\\s._-]*(?:desktop|games)|electronic[\\s._-]*arts|origin|ubisoft|uplay|gog\\.com|gog[\\s._-]*galaxy|galaxyclient|gamingservices[^\\\\/]*|xbox(?:live|app|pcapp|netapisvc)?|' +
  // OS Security, Boot Integrity & Core Services
  'windows[\\s._-]*defender|windefend|wdnissvc|securityhealth[^\\\\/]*|smartscreen|deviceguard|secureboot|mppreference|control[\\\\/](?:lsa|session manager)|' +
  'services[\\\\/](?:sense|mpssvc|bfe|wscsvc|trustedinstaller|rpcss|dcomlaunch|lsass|samss|eventlog|plugplay|power|winmgmt|schedule|cryptsvc|dhcp|dnscache|netman|nlasvc|audiosrv|audioendpointbuilder|wininit|smss|csrss)' +
  ')(?:[\\\\/]|$)';

const PROTECTED_PROCESS_REGEX = new RegExp(PS_PROTECTED_PROCESS_PATTERN, 'i');
const PROTECTED_PATH_REGEX = new RegExp(PS_PROTECTED_PATH_PATTERN, 'i');
const PROTECTED_SERVICE_REGEX = new RegExp(PS_PROTECTED_SERVICE_PATTERN, 'i');
const PROTECTED_REGISTRY_REGEX = new RegExp(PS_PROTECTED_REGISTRY_PATTERN, 'i');

function normalizeProcessToken(name) {
  if (typeof name !== 'string') return '';
  const trimmed = name.trim();
  if (!trimmed) return '';
  const base = trimmed.split(/[\\/]/).pop() || '';
  return base.replace(/\.(exe|sys|aes)$/i, '').trim().toLowerCase();
}

function normalizePathInput(targetPath) {
  if (typeof targetPath !== 'string') return '';
  const stripped = targetPath.replace(/^"+|"+$/g, '').trim();
  if (!stripped) return '';
  const isWinStyle = /^[a-zA-Z]:[\\/]/.test(stripped) || stripped.startsWith('\\\\') || stripped.includes('\\');
  return isWinStyle
    ? path.win32.normalize(stripped.replace(/\//g, '\\'))
    : path.posix.normalize(stripped);
}

function normalizeRegistryPath(regPath) {
  if (typeof regPath !== 'string') return '';
  return regPath
    .trim()
    .replace(/^Microsoft\.PowerShell\.Core\\Registry::/i, '')
    .replace(/^HKEY_LOCAL_MACHINE\\/i, 'HKLM:\\')
    .replace(/^HKEY_CURRENT_USER\\/i, 'HKCU:\\')
    .replace(/^HKEY_CLASSES_ROOT\\/i, 'HKCR:\\')
    .replace(/^HKEY_USERS\\/i, 'HKU:\\')
    .replace(/^HKEY_CURRENT_CONFIG\\/i, 'HKCC:\\')
    .replace(/^HKLM\\/i, 'HKLM:\\')
    .replace(/^HKCU\\/i, 'HKCU:\\')
    .replace(/^HKCR\\/i, 'HKCR:\\')
    .replace(/\\+$/, '');
}

function isProtectedProcessName(name) {
  const token = normalizeProcessToken(name);
  if (!token) return false;
  return PROTECTED_PROCESS_REGEX.test(token);
}

function isProtectedPath(targetPath) {
  const normalized = normalizePathInput(targetPath);
  if (!normalized) return false;
  if (SHORT_83_SEGMENT_RE.test(normalized)) {
    try {
      const real = typeof fs.realpathSync.native === 'function'
        ? fs.realpathSync.native(normalized)
        : fs.realpathSync(normalized);
      if (!real || SHORT_83_SEGMENT_RE.test(real)) return true;
      return PROTECTED_PATH_REGEX.test(normalizePathInput(real));
    } catch {
      // Fail closed on unresolved Windows 8.3 short paths (e.g. PROGRA~1\RIOTVA~1)
      return true;
    }
  }
  return PROTECTED_PATH_REGEX.test(normalized);
}

function isProtectedService(serviceName) {
  if (typeof serviceName !== 'string') return false;
  const trimmed = serviceName.trim().replace(/\.(sys|exe)$/i, '');
  if (!trimmed) return false;
  return PROTECTED_SERVICE_REGEX.test(trimmed);
}

function isProtectedRegistryPath(regPath) {
  const norm = normalizeRegistryPath(regPath);
  if (!norm) return true;
  if (norm.split('\\').length < 3) return true;
  const svcMatch = norm.match(/\\(?:CurrentControlSet|ControlSet\d+)\\Services\\([^\\]+)/i);
  if (svcMatch && isProtectedService(svcMatch[1])) return true;
  return PROTECTED_REGISTRY_REGEX.test(norm);
}

module.exports = {
  PROTECTED_PROCESS_REGEX,
  PROTECTED_PATH_REGEX,
  PROTECTED_SERVICE_REGEX,
  PROTECTED_REGISTRY_REGEX,
  PS_PROTECTED_PROCESS_PATTERN,
  PS_PROTECTED_PATH_PATTERN,
  PS_PROTECTED_SERVICE_PATTERN,
  PS_PROTECTED_REGISTRY_PATTERN,
  isProtectedProcessName,
  isProtectedPath,
  isProtectedService,
  isProtectedRegistryPath
};
