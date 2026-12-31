const net = require('net');
const { isAllowedMsSettingsUri, MS_SETTINGS_ALLOWLIST } = require('./engines/display-latency-audit');

const MAX_PID = 4194304;
const CLEAN_TARGET_CATEGORIES = new Set(['general', 'system', 'browser']);
const CLEAN_TARGET_TYPES = new Set([
  'directory',
  'pattern_directory',
  'multi_path',
  'special_recycle_bin',
  'special_windows_logs',
  'special_clipboard',
  'special_dns_cache',
  'special_panther_logs',
  'special_prefetch',
  'special_defender',
  'special_event_logs',
  'special_dism',
  'special_dism_reset_base'
]);
const BROWSER_ITEM_TYPES = new Set(['cache', 'history', 'cookies']);
const SERVICE_MODES = new Set(['Disabled', 'Manual', 'Automatic']);
const SCHEDULER_FREQS = new Set(['daily', 'weekly', 'onlogon']);
const TIME_24H_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const WINGET_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._+-]{1,127}$/;
const SERVICE_NAME_RE = /^[a-zA-Z0-9_.\- ]{1,128}$/;
const TWEAK_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const WIN_DRIVE_PATH_RE = /^[A-Za-z]:[\\/]/;
const WIN_UNC_PATH_RE = /^\\\\[^\\/:*?"<>|\x00-\x1f]+\\[^\\/:*?"<>|\x00-\x1f]+/;
const REGISTRY_RUN_PATH_RE = /^(?:HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run|HKLM:\\Software\\(?:WOW6432Node\\)?Microsoft\\Windows\\CurrentVersion\\Run)$/i;
const LEFTOVER_REG_PATH_RE = /^(?:HKLM|HKCU|HKCR|HKU|HKCC):\\[^\x00-\x1f]+$/i;
const TASK_SCHEDULER_PATH_RE = /^\\[^\x00-\x1f]*$/;

function ok(value) {
  return { valid: true, value };
}

function fail(error) {
  return { valid: false, error };
}

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_CLEAN_TARGET_PATTERNS = new Set([
  '/^thumbcache_.*\\.db$/i'
]);
const VALID_VISUAL_MODES = new Set(['full_3d', 'lite', 'reduced_motion']);
const VALID_HUD_MODES = new Set(['off', 'compact', 'important', 'detailed']);
const VALID_HUD_CORNERS = new Set([
  'top-left', 'top-center', 'top-right',
  'middle-left', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right'
]);
const VALID_PROFILE_POWER_PLANS = new Set(['unchanged', 'balanced', 'high_performance', 'ultimate_performance', 'power_saver']);
const VALID_PROFILE_PRIORITY_MODES = new Set(['unchanged', 'normal', 'high_foreground']);

let senderVerifier = null;

function setSenderVerifier(fn) {
  senderVerifier = typeof fn === 'function' ? fn : null;
}

function isPlainObject(val) {
  if (val === null || typeof val !== 'object' || Array.isArray(val)) return false;
  if (val instanceof RegExp || val instanceof Date) return false;
  const proto = Object.getPrototypeOf(val);
  if (proto !== Object.prototype && proto !== null) return false;
  for (const key of Object.getOwnPropertyNames(val)) {
    if (FORBIDDEN_PROTO_KEYS.has(key)) return false;
  }
  return true;
}

function validateString(val, opts = {}) {
  const {
    allowEmpty = false,
    minLength = allowEmpty ? 0 : 1,
    maxLength = 1024,
    trim = true,
    rejectControlChars = true,
    pattern = null,
    label = 'string'
  } = opts;

  if (typeof val !== 'string') {
    return fail(`${label} must be a string.`);
  }
  if (val.indexOf('\0') !== -1) {
    return fail(`${label} contains null byte.`);
  }
  if (rejectControlChars && CONTROL_CHAR_RE.test(val)) {
    return fail(`${label} contains invalid control characters.`);
  }
  if (val.length > maxLength) {
    return fail(`${label} exceeds maximum length (${maxLength}).`);
  }

  const normalized = trim ? val.trim() : val;
  if (!allowEmpty && normalized.length === 0) {
    return fail(`${label} cannot be empty.`);
  }
  if (normalized.length < minLength) {
    return fail(`${label} is shorter than minimum length (${minLength}).`);
  }
  if (pattern && !pattern.test(normalized)) {
    return fail(`${label} format is invalid.`);
  }
  return ok(normalized);
}

function validateBoolean(val, opts = {}) {
  const { required = true, label = 'boolean' } = opts;
  if (val === undefined) {
    return required ? fail(`${label} is required.`) : ok(undefined);
  }
  if (typeof val !== 'boolean') {
    return fail(`${label} must be a boolean.`);
  }
  return ok(val);
}

function validatePid(val, opts = {}) {
  const { allowZero = false, label = 'PID' } = opts;
  let num;

  if (typeof val === 'number') {
    if (!Number.isFinite(val) || !Number.isInteger(val)) {
      return fail(`${label} must be a finite integer.`);
    }
    num = val;
  } else if (typeof val === 'string') {
    if (val.indexOf('\0') !== -1 || !/^(?:0|[1-9]\d{0,6})$/.test(val)) {
      return fail(`${label} must be a clean integer without extra characters.`);
    }
    num = Number(val);
  } else {
    return fail(`${label} must be an integer.`);
  }

  if (allowZero && num === 0) {
    return ok(0);
  }
  if (num < 1 || num > MAX_PID || num === 4) {
    return fail(`${label} must be an integer between 1 and ${MAX_PID} (excluding 0 and 4).`);
  }
  return ok(num);
}

function validateIpAddress(val, version = 0, label = 'IP address') {
  const strRes = validateString(val, { maxLength: 64, label });
  if (!strRes.valid) return strRes;
  const detected = net.isIP(strRes.value);
  if (version === 4 && detected !== 4) {
    return fail(`${label} must be a valid IPv4 address.`);
  }
  if (version === 6 && detected !== 6) {
    return fail(`${label} must be a valid IPv6 address.`);
  }
  if (detected !== 4 && detected !== 6) {
    return fail(`${label} must be a valid IPv4 or IPv6 address.`);
  }
  return ok(strRes.value);
}

function validateWindowsPath(val, opts = {}) {
  const { maxLength = 4096, allowUnc = true, label = 'path' } = opts;
  const strRes = validateString(val, { maxLength, label });
  if (!strRes.valid) return strRes;

  const p = strRes.value;
  if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(p)) {
    return fail(`${label} must not contain parent directory traversal segments.`);
  }

  const isDrive = WIN_DRIVE_PATH_RE.test(p);
  const isUnc = WIN_UNC_PATH_RE.test(p);
  if (!isDrive && (!allowUnc || !isUnc)) {
    return fail(
      allowUnc
        ? `${label} must be an absolute Windows drive or UNC path.`
        : `${label} must be a local Windows drive path.`
    );
  }

  const body = p.slice(2);
  if (/[:*?"<>|]/.test(body)) {
    return fail(`${label} contains illegal Windows path characters.`);
  }

  return ok(p);
}

function validateArray(val, itemValidator, opts = {}) {
  const { minLength = 0, maxLength = 500, label = 'array' } = opts;
  if (!Array.isArray(val)) {
    return fail(`${label} must be an array.`);
  }
  if (val.length < minLength) {
    return fail(`${label} must contain at least ${minLength} item(s).`);
  }
  if (val.length > maxLength) {
    return fail(`${label} exceeds maximum length (${maxLength}).`);
  }
  const out = [];
  for (let i = 0; i < val.length; i++) {
    const res = itemValidator(val[i], i);
    if (!res.valid) {
      return fail(`${label}[${i}]: ${res.error}`);
    }
    out.push(res.value);
  }
  return ok(out);
}

function validateHttpsUrl(val, label = 'URL') {
  const strRes = validateString(val, { maxLength: 512, label });
  if (!strRes.valid) return strRes;
  if (/\s/.test(strRes.value)) {
    return fail(`${label} must not contain whitespace.`);
  }
  try {
    const parsed = new URL(strRes.value);
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      return fail(`${label} must be a valid HTTPS URL.`);
    }
    return ok(strRes.value);
  } catch {
    return fail(`${label} must be a valid HTTPS URL.`);
  }
}

function validateHttpOrHttpsUrl(val, label = 'URL') {
  const strRes = validateString(val, { maxLength: 2048, label });
  if (!strRes.valid) return strRes;
  if (/\s/.test(strRes.value)) {
    return fail(`${label} must not contain whitespace.`);
  }
  try {
    const parsed = new URL(strRes.value);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      return fail(`${label} must be a valid HTTP or HTTPS URL.`);
    }
    return ok(strRes.value);
  } catch {
    return fail(`${label} must be a valid HTTP or HTTPS URL.`);
  }
}

function validateCleanTarget(target) {
  if (!isPlainObject(target)) {
    return fail('target must be a plain object.');
  }
  const idRes = validateString(target.id, { maxLength: 128, label: 'target.id' });
  if (!idRes.valid) return idRes;

  if (target.name !== undefined) {
    const nameRes = validateString(target.name, { maxLength: 256, label: 'target.name' });
    if (!nameRes.valid) return nameRes;
  }
  if (target.category !== undefined) {
    if (typeof target.category !== 'string' || !CLEAN_TARGET_CATEGORIES.has(target.category)) {
      return fail('target.category is invalid.');
    }
  }
  if (target.type !== undefined) {
    if (typeof target.type !== 'string' || !CLEAN_TARGET_TYPES.has(target.type)) {
      return fail('target.type is invalid.');
    }
  } else if (target.browserMeta === undefined) {
    return fail('target must specify type or browserMeta.');
  }

  if (target.path !== undefined) {
    const pRes = validateWindowsPath(target.path, { label: 'target.path' });
    if (!pRes.valid) return pRes;
  }
  if (target.paths !== undefined) {
    const pathsRes = validateArray(
      target.paths,
      (p) => validateWindowsPath(p, { label: 'target.paths[]' }),
      { maxLength: 32, label: 'target.paths' }
    );
    if (!pathsRes.valid) return pathsRes;
  }
  if (target.pattern !== undefined) {
    if (!(target.pattern instanceof RegExp) || !ALLOWED_CLEAN_TARGET_PATTERNS.has(target.pattern.toString())) {
      return fail('target.pattern is not allowed (only built-in cleaner patterns are permitted).');
    }
  }
  if (target.requiresAdmin !== undefined && typeof target.requiresAdmin !== 'boolean') {
    return fail('target.requiresAdmin must be a boolean.');
  }
  if (target.enabledDefault !== undefined && typeof target.enabledDefault !== 'boolean') {
    return fail('target.enabledDefault must be a boolean.');
  }

  if (target.browserMeta !== undefined) {
    const b = target.browserMeta;
    if (!isPlainObject(b)) {
      return fail('target.browserMeta must be an object.');
    }
    if (typeof target.itemType !== 'string' || !BROWSER_ITEM_TYPES.has(target.itemType)) {
      return fail('target.itemType must be cache, history, or cookies.');
    }
    const bId = validateString(b.id, { maxLength: 64, label: 'browserMeta.id' });
    if (!bId.valid) return bId;
    const bName = validateString(b.name, { maxLength: 128, label: 'browserMeta.name' });
    if (!bName.valid) return bName;
    const bProc = validateString(b.processName, { maxLength: 128, label: 'browserMeta.processName' });
    if (!bProc.valid) return bProc;
    if (b.isFirefox !== undefined && typeof b.isFirefox !== 'boolean') {
      return fail('browserMeta.isFirefox must be a boolean.');
    }
    if (b.profilesDir !== undefined) {
      const pdRes = validateWindowsPath(b.profilesDir, { label: 'browserMeta.profilesDir' });
      if (!pdRes.valid) return pdRes;
    }
    if (b.profiles !== undefined) {
      const prRes = validateArray(b.profiles, (p) => validateWindowsPath(p, { label: 'browserMeta.profiles[]' }), { maxLength: 64, label: 'browserMeta.profiles' });
      if (!prRes.valid) return prRes;
    }
    if (b.executables !== undefined) {
      const exRes = validateArray(b.executables, (p) => validateWindowsPath(p, { label: 'browserMeta.executables[]' }), { maxLength: 32, label: 'browserMeta.executables' });
      if (!exRes.valid) return exRes;
    }
  }

  return ok(target);
}

function validateDeleteApplicationLeftovers(payload) {
  if (!isPlainObject(payload)) {
    return fail('payload must be a plain object.');
  }
  if (!isPlainObject(payload.app)) {
    return fail('payload.app must be a plain object.');
  }
  const appNameRes = validateString(payload.app.name, { maxLength: 512, label: 'app.name' });
  if (!appNameRes.valid) return appNameRes;

  if (payload.registryItems !== undefined) {
    const regRes = validateArray(
      payload.registryItems,
      (item) => {
        if (!isPlainObject(item)) return fail('registry item must be an object.');
        if (item.kind !== 'KEY' && item.kind !== 'VALUE' && item.kind !== 'TASK') {
          return fail('kind must be KEY, VALUE, or TASK.');
        }
        const psRes = validateString(item.psPath, {
          maxLength: 1024,
          pattern: item.kind === 'TASK' ? TASK_SCHEDULER_PATH_RE : LEFTOVER_REG_PATH_RE,
          label: 'psPath'
        });
        if (!psRes.valid) return psRes;
        if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(psRes.value)) {
          return fail('psPath must not contain parent traversal segments.');
        }
        if (item.kind === 'TASK') {
          if (/^\\Microsoft\\Windows(?:\\|$)/i.test(psRes.value)) {
            return fail('Protected Windows scheduled tasks cannot be deleted.');
          }
          const taskNameRes = validateString(item.valueName, {
            allowEmpty: false,
            trim: false,
            maxLength: 512,
            label: 'valueName'
          });
          if (!taskNameRes.valid) return taskNameRes;
        } else if (item.valueName !== undefined) {
          const vnRes = validateString(item.valueName, {
            allowEmpty: true,
            trim: false,
            maxLength: 512,
            label: 'valueName'
          });
          if (!vnRes.valid) return vnRes;
        }
        if (item.displayPath !== undefined) {
          const dpRes = validateString(item.displayPath, {
            allowEmpty: true,
            maxLength: 1024,
            label: 'displayPath'
          });
          if (!dpRes.valid) return dpRes;
        }
        return ok(item);
      },
      { maxLength: 1000, label: 'registryItems' }
    );
    if (!regRes.valid) return regRes;
  }

  if (payload.fileItems !== undefined) {
    const fileRes = validateArray(
      payload.fileItems,
      (item) => {
        if (!isPlainObject(item)) return fail('file item must be an object.');
        const pRes = validateWindowsPath(item.path, { allowUnc: false, label: 'fileItem.path' });
        if (!pRes.valid) return pRes;
        return ok({ ...item, path: pRes.value });
      },
      { maxLength: 2000, label: 'fileItems' }
    );
    if (!fileRes.valid) return fileRes;
  }

  return ok([payload]);
}

const CHANNEL_VALIDATORS = {
  'tools:deleteFilePermanently': (args) => {
    const pRes = validateWindowsPath(args[0], { allowUnc: false, label: 'filePath' });
    return pRes.valid ? ok([pRes.value]) : pRes;
  },

  'cleaner:cleanTarget': (args) => {
    const res = validateCleanTarget(args[0]);
    return res.valid ? ok([res.value]) : res;
  },

  'tools:uninstallApplication': (args) => {
    const nameRes = validateString(args[0], { maxLength: 512, label: 'appName' });
    if (!nameRes.valid) return nameRes;
    const cmdRes = validateString(args[1], { maxLength: 2048, label: 'uninstallString' });
    if (!cmdRes.valid) return cmdRes;
    return ok([nameRes.value, cmdRes.value]);
  },

  'tools:deleteApplicationLeftovers': (args) => {
    return validateDeleteApplicationLeftovers(args[0]);
  },

  'dns:setDns': (args) => {
    const [adapterName, ipv4, ipv6, options] = args;
    const adapterRes = validateString(adapterName, { maxLength: 128, label: 'adapterName' });
    if (!adapterRes.valid) return adapterRes;

    const v4Res = validateArray(
      ipv4,
      (ip) => validateIpAddress(ip, 4, 'ipv4'),
      { maxLength: 8, label: 'ipv4' }
    );
    if (!v4Res.valid) return v4Res;

    let v6List = [];
    if (ipv6 !== undefined) {
      const v6Res = validateArray(
        ipv6,
        (ip) => validateIpAddress(ip, 6, 'ipv6'),
        { maxLength: 8, label: 'ipv6' }
      );
      if (!v6Res.valid) return v6Res;
      v6List = v6Res.value;
    }

    if (v4Res.value.length === 0 && v6List.length === 0) {
      return fail('At least one IPv4 or IPv6 DNS server address is required.');
    }

    if (options !== undefined && options !== null) {
      if (!isPlainObject(options)) {
        return fail('options must be a plain object.');
      }
      if (options.dohTemplate !== undefined && options.dohTemplate !== null && options.dohTemplate !== '') {
        const dohRes = validateHttpsUrl(options.dohTemplate, 'options.dohTemplate');
        if (!dohRes.valid) return dohRes;
      }
    }
    return ok(args);
  },

  'network:killProcess': (args) => {
    const pidRes = validatePid(args[0], { allowZero: false, label: 'pid' });
    return pidRes.valid ? ok([pidRes.value]) : pidRes;
  },

  'network:blockProcess': (args) => {
    const target = args[0];
    if (!isPlainObject(target)) {
      return fail('target must be a plain object.');
    }
    const rawPid = target.pid !== undefined ? target.pid : target.PID;
    if (rawPid !== undefined && rawPid !== null) {
      const pidRes = validatePid(rawPid, { allowZero: true, label: 'target.pid' });
      if (!pidRes.valid) return pidRes;
    }

    const rawName = target.processName !== undefined ? target.processName : target.ProcessName;
    let hasName = false;
    if (rawName !== undefined && rawName !== null && rawName !== '') {
      const nameRes = validateString(rawName, { maxLength: 260, label: 'target.processName' });
      if (!nameRes.valid) return nameRes;
      hasName = true;
    }

    const rawPath = target.processPath !== undefined ? target.processPath : target.ProcessPath;
    let hasPath = false;
    if (rawPath !== undefined && rawPath !== null && rawPath !== '') {
      const pathRes = validateWindowsPath(rawPath, { label: 'target.processPath' });
      if (!pathRes.valid) return pathRes;
      hasPath = true;
    }

    if (!hasName && !hasPath) {
      return fail('target must include processName or processPath.');
    }

    const rawReason = target.reason !== undefined ? target.reason : target.classificationReason;
    if (rawReason !== undefined && rawReason !== null && rawReason !== '') {
      const reasonRes = validateString(rawReason, { maxLength: 1024, label: 'target.reason' });
      if (!reasonRes.valid) return reasonRes;
    }
    return ok([target]);
  },

  'network:unblockProcess': (args) => {
    const target = args[0];
    if (!isPlainObject(target)) {
      return fail('target must be a plain object.');
    }
    const rawId = target.id !== undefined ? target.id : target.blockId;
    let hasIdentity = false;
    if (rawId !== undefined && rawId !== null && rawId !== '') {
      const idRes = validateString(rawId, { maxLength: 128, label: 'target.id' });
      if (!idRes.valid) return idRes;
      hasIdentity = true;
    }

    const rawName = target.processName !== undefined ? target.processName : target.ProcessName;
    if (rawName !== undefined && rawName !== null && rawName !== '') {
      const nameRes = validateString(rawName, { maxLength: 260, label: 'target.processName' });
      if (!nameRes.valid) return nameRes;
      hasIdentity = true;
    }

    const rawPath = target.processPath !== undefined ? target.processPath : target.ProcessPath;
    if (rawPath !== undefined && rawPath !== null && rawPath !== '') {
      const pathRes = validateWindowsPath(rawPath, { label: 'target.processPath' });
      if (!pathRes.valid) return pathRes;
      hasIdentity = true;
    }

    if (!hasIdentity) {
      return fail('target must include id, processName, or processPath.');
    }
    if (target.markTrusted !== undefined && typeof target.markTrusted !== 'boolean') {
      return fail('target.markTrusted must be a boolean.');
    }
    return ok([target]);
  },

  'optimizer:removeStartupProgram': (args) => {
    const nameRes = validateString(args[0], { maxLength: 256, label: 'name' });
    if (!nameRes.valid) return nameRes;

    const locRes = validateString(args[1], { maxLength: 1024, label: 'location' });
    if (!locRes.valid) return locRes;

    if (/^(?:HKCU|HKLM|HKCR|HKU|HKCC):/i.test(locRes.value)) {
      if (!REGISTRY_RUN_PATH_RE.test(locRes.value) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(locRes.value)) {
        return fail('location registry path is invalid.');
      }
      return ok(args);
    }
    const pathRes = validateWindowsPath(locRes.value, { label: 'location' });
    if (!pathRes.valid) return pathRes;
    return ok(args);
  },

  'optimizer:setStartupProgramEnabled': (args) => {
    const nameRes = validateString(args[0], { maxLength: 256, label: 'name' });
    if (!nameRes.valid) return nameRes;

    const locRes = validateString(args[1], { maxLength: 1024, label: 'location' });
    if (!locRes.valid) return locRes;

    if (typeof args[2] !== 'boolean') {
      return fail('enabled must be a boolean.');
    }

    if (/^(?:HKCU|HKLM|HKCR|HKU|HKCC):/i.test(locRes.value)) {
      if (!REGISTRY_RUN_PATH_RE.test(locRes.value) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(locRes.value)) {
        return fail('location registry path is invalid.');
      }
      return ok(args);
    }
    const pathRes = validateWindowsPath(locRes.value, { label: 'location' });
    if (!pathRes.valid) return pathRes;
    return ok(args);
  },

  'optimizer:setServiceMode': (args) => {
    const nameRes = validateString(args[0], {
      maxLength: 128,
      trim: false,
      pattern: SERVICE_NAME_RE,
      label: 'serviceName'
    });
    if (!nameRes.valid) return nameRes;

    if (typeof args[1] !== 'string' || !SERVICE_MODES.has(args[1])) {
      return fail('mode must be Disabled, Manual, or Automatic.');
    }
    return ok(args);
  },

  'optimizer:setDebloaterTweak': (args) => {
    const idRes = validateString(args[0], {
      maxLength: 64,
      trim: false,
      pattern: TWEAK_ID_RE,
      label: 'tweakId'
    });
    if (!idRes.valid) return idRes;

    const enableRes = validateBoolean(args[1], { label: 'enable' });
    if (!enableRes.valid) return enableRes;
    return ok(args);
  },

  'scheduler:create': (args) => {
    const [freq, time] = args;
    if (typeof freq !== 'string' || !SCHEDULER_FREQS.has(freq)) {
      return fail('frequency must be daily, weekly, or onlogon.');
    }
    if (freq === 'onlogon') {
      if (time !== undefined && time !== null && time !== '') {
        const timeRes = validateString(time, { maxLength: 16, pattern: TIME_24H_RE, label: 'time' });
        if (!timeRes.valid) return timeRes;
      }
      return ok(args);
    }
    const timeRes = validateString(time, { maxLength: 16, pattern: TIME_24H_RE, label: 'time' });
    if (!timeRes.valid) return timeRes;
    return ok(args);
  },

  'ledger:revertLedgerEntry': (args) => {
    const res = validateString(args[0], { maxLength: 512, label: 'ledgerEntryId' });
    return res.valid ? ok([res.value]) : res;
  },

  'tools:updateWingetPackage': (args) => {
    const [id, options] = args;
    const idRes = validateString(id, {
      maxLength: 128,
      trim: false,
      pattern: WINGET_ID_RE,
      label: 'packageId'
    });
    if (!idRes.valid) return idRes;

    if (options !== undefined && options !== null) {
      if (!isPlainObject(options)) {
        return fail('options must be a plain object.');
      }
      if (options.interactive !== undefined && typeof options.interactive !== 'boolean') {
        return fail('options.interactive must be a boolean.');
      }
      if (options.isBatch !== undefined && typeof options.isBatch !== 'boolean') {
        return fail('options.isBatch must be a boolean.');
      }
      if (options.confirmHoldOff !== undefined && typeof options.confirmHoldOff !== 'boolean') {
        return fail('options.confirmHoldOff must be a boolean.');
      }
      if (options.name !== undefined && options.name !== '') {
        const pkgNameRes = validateString(options.name, { maxLength: 256, label: 'options.name' });
        if (!pkgNameRes.valid) return pkgNameRes;
      }
      if (options.source !== undefined && options.source !== '') {
        const srcRes = validateString(options.source, {
          maxLength: 32,
          pattern: /^[a-zA-Z0-9._-]{2,32}$/,
          label: 'options.source'
        });
        if (!srcRes.valid) return srcRes;
      }
      if (options.version !== undefined && options.version !== '') {
        const verRes = validateString(options.version, { maxLength: 128, label: 'options.version' });
        if (!verRes.valid) return verRes;
      }
      if (options.available !== undefined && options.available !== '') {
        const availRes = validateString(options.available, { maxLength: 128, label: 'options.available' });
        if (!availRes.valid) return availRes;
      }
    }
    return ok(args);
  },

  'tools:getPackageReleaseNotesUrl': (args) => {
    const res = validateString(args[0], {
      maxLength: 128,
      trim: false,
      pattern: WINGET_ID_RE,
      label: 'packageId'
    });
    return res.valid ? ok([res.value]) : res;
  },

  'tools:openExternalUrl': (args) => {
    const res = validateHttpOrHttpsUrl(args[0], 'url');
    return res.valid ? ok([res.value]) : res;
  },

  'tools:revealWifiKey': (args) => {
    const ssid = args[0];
    const strRes = validateString(ssid, {
      maxLength: 64,
      trim: false,
      rejectControlChars: true,
      label: 'ssid'
    });
    if (!strRes.valid) return strRes;
    if (!strRes.value.trim()) {
      return fail('ssid cannot be empty.');
    }
    if (Buffer.byteLength(strRes.value, 'utf8') > 64) {
      return fail('ssid exceeds maximum UTF-8 byte length (64).');
    }
    if (/["`$;|<>\\/*?%]/.test(strRes.value) || strRes.value.includes('..')) {
      return fail('ssid contains disallowed characters.');
    }
    return ok([strRes.value]);
  },

  'diagnostics:buildReport': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.format !== undefined && opts.format !== 'markdown' && opts.format !== 'json') {
        return fail('options.format must be "markdown" or "json".');
      }
      if (opts.includePublicIp !== undefined && typeof opts.includePublicIp !== 'boolean') {
        return fail('options.includePublicIp must be a boolean.');
      }
      if (opts.copyToClipboard !== undefined && typeof opts.copyToClipboard !== 'boolean') {
        return fail('options.copyToClipboard must be a boolean.');
      }
    }
    return ok(args);
  },

  'diagnostics:exportReport': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.format !== undefined && opts.format !== 'markdown' && opts.format !== 'json') {
        return fail('options.format must be "markdown" or "json".');
      }
      if (opts.includePublicIp !== undefined && typeof opts.includePublicIp !== 'boolean') {
        return fail('options.includePublicIp must be a boolean.');
      }
    }
    return ok(args);
  },

  'updater:check': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.manual !== undefined && typeof opts.manual !== 'boolean') {
        return fail('options.manual must be a boolean.');
      }
    }
    return ok(args);
  },

  'updater:download': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.version !== undefined && opts.version !== '') {
        const verRes = validateString(opts.version, { maxLength: 64, label: 'options.version' });
        if (!verRes.valid) return verRes;
      }
    }
    return ok(args);
  },

  'updater:launchVerifiedInstaller': (args) => {
    const pathRes = validateWindowsPath(args[0], { allowUnc: false, label: 'filePath' });
    if (!pathRes.valid) return pathRes;
    const opts = args[1];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.mode !== undefined && opts.mode !== 'silent' && opts.mode !== 'interactive') {
        return fail('options.mode must be "silent" or "interactive".');
      }
    }
    return ok([pathRes.value, opts]);
  },

  'updater:oneClickUpdate': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.mode !== undefined && opts.mode !== 'silent' && opts.mode !== 'interactive') {
        return fail('options.mode must be "silent" or "interactive".');
      }
    }
    return ok(args);
  },

  'cleaner:closeConflictingApps': (args) => {
    const res = validateArray(
      args[0],
      (name) => validateString(name, { maxLength: 128, label: 'processName' }),
      { maxLength: 64, label: 'processNames' }
    );
    return res.valid ? ok([res.value]) : res;
  },

  'network:restartAdapter': (args) => {
    const res = validateString(args[0], { maxLength: 128, label: 'adapterName' });
    return res.valid ? ok([res.value]) : res;
  },

  'dns:revertToDefaultDns': (args) => {
    const adapterRes = validateString(args[0], { maxLength: 128, label: 'adapterName' });
    if (!adapterRes.valid) return adapterRes;
    const options = args[1];
    if (options !== undefined && options !== null) {
      if (!isPlainObject(options)) {
        return fail('options must be a plain object.');
      }
      if (options.family !== undefined && !['all', 'ipv4', 'ipv6'].includes(options.family)) {
        return fail('options.family must be "all", "ipv4", or "ipv6".');
      }
    }
    return ok(args);
  },

  'system:createRestorePoint': (args) => {
    const desc = args[0];
    if (desc === undefined || desc === null) return ok(['']);
    const res = validateString(desc, { allowEmpty: true, maxLength: 256, label: 'description' });
    return res.valid ? ok([res.value]) : res;
  },

  'optimizer:setGamingUltraMode': (args) => {
    const res = validateBoolean(args[0], { label: 'enable' });
    return res.valid ? ok([res.value]) : res;
  },

  'tools:closeApplicationProcesses': (args) => {
    const res = validateArray(
      args[0],
      (pid) => validatePid(pid, { allowZero: false, label: 'pid' }),
      { maxLength: 128, label: 'pids' }
    );
    return res.valid ? ok([res.value]) : res;
  },

  'tools:runNativeUninstaller': (args) => {
    const [appObj, opts] = args;
    if (!isPlainObject(appObj)) {
      return fail('app must be a plain object.');
    }
    const nameRes = validateString(appObj.name, { maxLength: 512, label: 'app.name' });
    if (!nameRes.valid) return nameRes;

    for (const field of ['uninstallString', 'quietUninstallString']) {
      if (appObj[field] !== undefined && appObj[field] !== null) {
        const strRes = validateString(appObj[field], { allowEmpty: true, maxLength: 4096, label: `app.${field}` });
        if (!strRes.valid) return strRes;
      }
    }
    if (appObj.packageFullName !== undefined && appObj.packageFullName !== null && appObj.packageFullName !== '') {
      const pkgRes = validateString(appObj.packageFullName, {
        maxLength: 256,
        pattern: /^[A-Za-z0-9._~+-]{3,256}$/,
        label: 'app.packageFullName'
      });
      if (!pkgRes.valid) return pkgRes;
    }
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) {
        return fail('options must be a plain object.');
      }
      if (opts.silentMode !== undefined && typeof opts.silentMode !== 'boolean') {
        return fail('options.silentMode must be a boolean.');
      }
    }
    return ok(args);
  },

  'tools:cleanEmptyDirsAndBrokenShortcuts': (args) => {
    const res = validateArray(
      args[0],
      (p) => validateWindowsPath(p, { allowUnc: false, label: 'path' }),
      { maxLength: 2000, label: 'paths' }
    );
    return res.valid ? ok([res.value]) : res;
  },

  'tools:showItemInFolder': (args) => {
    const res = validateWindowsPath(args[0], { allowUnc: false, label: 'filePath' });
    return res.valid ? ok([res.value]) : res;
  },

  'overlay:toggle': (args) => {
    const [enabled] = args;
    if (enabled !== undefined && enabled !== null && typeof enabled !== 'boolean') {
      return fail('enabled must be a boolean when provided.');
    }
    return ok(args);
  },

  'tray:updateSettings': (args) => {
    const [partial] = args;
    if (!isPlainObject(partial)) {
      return fail('settings partial must be a plain object.');
    }
    if (Object.prototype.hasOwnProperty.call(partial, '_skipStartupSync')) {
      return fail('_skipStartupSync is internal only.');
    }
    const normalized = { ...partial };
    const boolKeys = [
      'showStatsOverlay', 'showTraySpeedWidget', 'closeToTray', 'runAtStartup',
      'startMinimized', 'enablePerAppBandwidth', 'hibernateWindowInTray',
      'autoCheckUpdatesWeekly', 'hudGameOnly', 'firstRunWizardDone'
    ];
    for (const k of boolKeys) {
      if (partial[k] !== undefined && typeof partial[k] !== 'boolean') {
        return fail(`${k} must be a boolean.`);
      }
    }
    for (const ck of ['statsHudCorner', 'netHudCorner']) {
      if (partial[ck] !== undefined) {
        if (typeof partial[ck] !== 'string' || !VALID_HUD_CORNERS.has(partial[ck])) {
          return fail(`${ck} must be a valid 8-zone HUD anchor.`);
        }
      }
    }
    for (const okKey of ['statsHudOffsetX', 'statsHudOffsetY', 'netHudOffsetX', 'netHudOffsetY']) {
      if (partial[okKey] !== undefined) {
        const off = Number(partial[okKey]);
        if (!Number.isFinite(off) || off < 0 || off > 480) {
          return fail(`${okKey} must be a finite number between 0 and 480.`);
        }
        normalized[okKey] = Math.round(off);
      }
    }
    if (partial.statsHudMode !== undefined) {
      if (typeof partial.statsHudMode !== 'string' || !VALID_HUD_MODES.has(partial.statsHudMode)) {
        return fail('statsHudMode must be off, compact, important, or detailed.');
      }
    }
    if (partial.statsHudScale !== undefined) {
      const sc = Number(partial.statsHudScale);
      if (!Number.isFinite(sc) || sc < 0.75 || sc > 1.5) {
        return fail('statsHudScale must be a finite number between 0.75 and 1.5.');
      }
      normalized.statsHudScale = sc;
    }
    if (partial.statsHudLayout !== undefined) {
      if (typeof partial.statsHudLayout !== 'string' || !['horizontal', 'vertical', 'side-stack'].includes(partial.statsHudLayout)) {
        return fail('statsHudLayout must be horizontal, vertical, or side-stack.');
      }
    }
    if (partial.themeMotionMode !== undefined) {
      if (typeof partial.themeMotionMode !== 'string' || !['animated', 'static'].includes(partial.themeMotionMode)) {
        return fail('themeMotionMode must be animated or static.');
      }
    }
    if (partial.visualMode !== undefined) {
      if (typeof partial.visualMode !== 'string' || !VALID_VISUAL_MODES.has(partial.visualMode)) {
        return fail('visualMode must be full_3d, lite, or reduced_motion.');
      }
    }
    if (partial.hudFontSize !== undefined) {
      if (typeof partial.hudFontSize !== 'string' || !['small', 'medium', 'large', 'xlarge'].includes(partial.hudFontSize)) {
        return fail('hudFontSize must be medium, large, or xlarge.');
      }
    }
    if (partial.hudOpacity !== undefined) {
      const op = Number(partial.hudOpacity);
      if (!Number.isFinite(op)) {
        return fail('hudOpacity must be a finite number.');
      }
      normalized.hudOpacity = Math.round(Math.min(1.0, Math.max(0.0, op)) * 100) / 100;
    }
    if (partial.hudToggleHotkey !== undefined) {
      const hkRes = validateString(partial.hudToggleHotkey, { allowEmpty: true, maxLength: 64, label: 'hudToggleHotkey' });
      if (!hkRes.valid) return hkRes;
      normalized.hudToggleHotkey = hkRes.value;
    }
    const strLimits = {
      theme: 64,
      hudPreset: 32,
      lastUpdateCheckAt: 64,
      lastNotifiedVersion: 32,
      lastSeenAppVersion: 32,
      pendingPostUpdateVersion: 32,
      lastNotifiedMaintenanceRunAt: 64
    };
    for (const [sk, maxLen] of Object.entries(strLimits)) {
      if (partial[sk] !== undefined) {
        const sRes = validateString(partial[sk], { allowEmpty: true, maxLength: maxLen, label: sk });
        if (!sRes.valid) return sRes;
        normalized[sk] = sRes.value;
      }
    }
    for (const mk of ['statsHudMetrics', 'netHudMetrics']) {
      if (partial[mk] !== undefined) {
        if (!isPlainObject(partial[mk])) {
          return fail(`${mk} must be a plain object.`);
        }
        for (const [mName, mVal] of Object.entries(partial[mk])) {
          if (typeof mVal !== 'boolean') {
            return fail(`${mk}.${mName} must be a boolean.`);
          }
        }
      }
    }
    if (partial.hudGraphTheme !== undefined) {
      if (!isPlainObject(partial.hudGraphTheme)) {
        return fail('hudGraphTheme must be a plain object.');
      }
      const hexRe = /^#[0-9a-f]{6}$/i;
      const gt = partial.hudGraphTheme;
      const normGt = {};
      if (gt.curveColor !== undefined) {
        if (typeof gt.curveColor !== 'string' || (gt.curveColor.trim() !== '' && !hexRe.test(gt.curveColor.trim()))) {
          return fail('hudGraphTheme.curveColor must be empty or a #rrggbb hex color.');
        }
        normGt.curveColor = gt.curveColor.trim().toLowerCase();
      }
      if (gt.pulseColor !== undefined) {
        if (typeof gt.pulseColor !== 'string' || !hexRe.test(gt.pulseColor.trim())) {
          return fail('hudGraphTheme.pulseColor must be a #rrggbb hex color.');
        }
        normGt.pulseColor = gt.pulseColor.trim().toLowerCase();
      }
      if (gt.gridColor !== undefined) {
        if (typeof gt.gridColor !== 'string' || !hexRe.test(gt.gridColor.trim())) {
          return fail('hudGraphTheme.gridColor must be a #rrggbb hex color.');
        }
        normGt.gridColor = gt.gridColor.trim().toLowerCase();
      }
      if (gt.gridOpacity !== undefined) {
        const go = Number(gt.gridOpacity);
        if (!Number.isFinite(go)) {
          return fail('hudGraphTheme.gridOpacity must be a finite number.');
        }
        normGt.gridOpacity = Math.round(Math.max(0.04, Math.min(0.65, go)) * 100) / 100;
      }
      normalized.hudGraphTheme = normGt;
    }
    return ok([normalized]);
  },

  'theme:set': (args) => {
    const res = validateString(args[0], { maxLength: 64, pattern: /^[a-z0-9-]+$/i, label: 'themeId' });
    return res.valid ? ok([res.value]) : res;
  },

  'system:getRigProfile': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.forceRefresh !== undefined && typeof opts.forceRefresh !== 'boolean') {
        return fail('options.forceRefresh must be a boolean.');
      }
    }
    return ok(args);
  },

  'cleaner:getTargets': (args) => {
    const cat = args[0];
    if (typeof cat !== 'string' || !CLEAN_TARGET_CATEGORIES.has(cat)) {
      return fail('category must be general, system, or browser.');
    }
    return ok(args);
  },

  'cleaner:analyzeTarget': (args) => {
    const res = validateCleanTarget(args[0]);
    return res.valid ? ok([res.value]) : res;
  },

  'cleaner:isProcessRunning': (args) => {
    const res = validateString(args[0], { maxLength: 128, label: 'processName' });
    return res.valid ? ok([res.value]) : res;
  },

  'network:runPing': (args) => {
    const hostRes = validateString(args[0], { maxLength: 253, label: 'host' });
    if (!hostRes.valid) return hostRes;
    if (hostRes.value.startsWith('-') || !/^[a-zA-Z0-9.:_-]{1,253}$/.test(hostRes.value)) {
      return fail('host contains invalid characters or starts with "-".');
    }
    let count = args[1];
    if (args[1] !== undefined && args[1] !== null) {
      const c = Number(args[1]);
      if (!Number.isInteger(c) || c < 1 || c > 10) {
        return fail('count must be an integer between 1 and 10.');
      }
      count = c;
    }
    return ok([hostRes.value, count]);
  },

  'network:getActiveConnections': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.includeAll !== undefined && typeof opts.includeAll !== 'boolean') {
        return fail('options.includeAll must be a boolean.');
      }
      if (opts.forceRefresh !== undefined && typeof opts.forceRefresh !== 'boolean') {
        return fail('options.forceRefresh must be a boolean.');
      }
    }
    return ok(args);
  },

  'network:markFalsePositive': (args) => {
    const target = args[0];
    if (!isPlainObject(target)) return fail('target must be a plain object.');
    const hasName = typeof (target.processName || target.ProcessName) === 'string' && Boolean(String(target.processName || target.ProcessName).trim());
    const hasPath = typeof (target.processPath || target.ProcessPath) === 'string' && Boolean(String(target.processPath || target.ProcessPath).trim());
    if (!hasName && !hasPath) return fail('target must include processName or processPath.');
    if (hasName) {
      const nRes = validateString(target.processName || target.ProcessName, { maxLength: 260, label: 'processName' });
      if (!nRes.valid) return nRes;
    }
    if (hasPath) {
      const pRes = validateWindowsPath(target.processPath || target.ProcessPath, { label: 'processPath' });
      if (!pRes.valid) return pRes;
    }
    return ok(args);
  },

  'network:revokeFalsePositive': (args) => {
    const val = args[0];
    if (typeof val === 'string') {
      const sRes = validateString(val, { maxLength: 512, label: 'idOrTarget' });
      return sRes.valid ? ok([sRes.value]) : sRes;
    }
    if (isPlainObject(val)) {
      let hasIdentity = false;
      const rawId = val.id !== undefined ? val.id : val.blockId;
      if (rawId !== undefined && rawId !== null && rawId !== '') {
        const idRes = validateString(rawId, { maxLength: 128, label: 'id' });
        if (!idRes.valid) return idRes;
        hasIdentity = true;
      }
      const rawName = val.processName !== undefined ? val.processName : val.ProcessName;
      if (rawName !== undefined && rawName !== null && rawName !== '') {
        const nRes = validateString(rawName, { maxLength: 260, label: 'processName' });
        if (!nRes.valid) return nRes;
        hasIdentity = true;
      }
      const rawPath = val.processPath !== undefined ? val.processPath : val.ProcessPath;
      if (rawPath !== undefined && rawPath !== null && rawPath !== '') {
        const pRes = validateWindowsPath(rawPath, { label: 'processPath' });
        if (!pRes.valid) return pRes;
        hasIdentity = true;
      }
      if (!hasIdentity) return fail('target must include id, processName, or processPath.');
      return ok([val]);
    }
    return fail('idOrTarget must be a string or plain object.');
  },

  'network:setAppBandwidthWatch': (args) => {
    const res = validateBoolean(args[0], { label: 'active' });
    return res.valid ? ok([res.value]) : res;
  },

  'speedtest:run': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.providerId !== undefined && opts.providerId !== '') {
        const pRes = validateString(opts.providerId, { maxLength: 64, label: 'options.providerId' });
        if (!pRes.valid) return pRes;
      }
      if (opts.endpointId !== undefined && opts.endpointId !== '') {
        const eRes = validateString(opts.endpointId, { maxLength: 128, label: 'options.endpointId' });
        if (!eRes.valid) return eRes;
      }
      if (opts.customEndpoint !== undefined && opts.customEndpoint !== '') {
        const uRes = validateHttpOrHttpsUrl(opts.customEndpoint, 'options.customEndpoint');
        if (!uRes.valid) return uRes;
      }
      if (opts.allowLocalLan !== undefined && typeof opts.allowLocalLan !== 'boolean') {
        return fail('options.allowLocalLan must be a boolean.');
      }
    }
    return ok(args);
  },

  'dns:saveCustomProfiles': (args) => {
    const res = validateArray(
      args[0],
      (p) => {
        if (!isPlainObject(p)) return fail('profile must be a plain object.');
        const nRes = validateString(p.name, { maxLength: 128, label: 'profile.name' });
        if (!nRes.valid) return nRes;
        if (p.ipv4 !== undefined) {
          const v4 = validateArray(p.ipv4, (ip) => validateIpAddress(ip, 4, 'profile.ipv4'), { maxLength: 8, label: 'profile.ipv4' });
          if (!v4.valid) return v4;
        }
        if (p.ipv6 !== undefined) {
          const v6 = validateArray(p.ipv6, (ip) => validateIpAddress(ip, 6, 'profile.ipv6'), { maxLength: 8, label: 'profile.ipv6' });
          if (!v6.valid) return v6;
        }
        if (p.doh !== undefined && p.doh !== null && p.doh !== '') {
          const dRes = validateHttpsUrl(p.doh, 'profile.doh');
          if (!dRes.valid) return dRes;
        }
        if (p.linkIpUrl !== undefined && p.linkIpUrl !== null && p.linkIpUrl !== '') {
          const lRes = validateHttpsUrl(p.linkIpUrl, 'profile.linkIpUrl');
          if (!lRes.valid) return lRes;
        }
        return ok(p);
      },
      { maxLength: 64, label: 'profiles' }
    );
    return res.valid ? ok([res.value]) : res;
  },

  'dns:syncNextDnsLinkedIp': (args) => {
    const res = validateHttpsUrl(args[0], 'linkedIpUrl');
    return res.valid ? ok([res.value]) : res;
  },

  'dns:getCurrentDns': (args) => {
    const adapter = args[0];
    if (adapter === undefined || adapter === null || adapter === '') return ok(args);
    return validateString(adapter, { maxLength: 128, label: 'adapterName' });
  },

  'dns:runLeakTest': (args) => {
    const adapter = args[0];
    if (adapter === undefined || adapter === null || adapter === '') return ok(args);
    return validateString(adapter, { maxLength: 128, label: 'adapterName' });
  },

  'system:recordActionCheckpoint': (args) => {
    const entry = args[0];
    if (!isPlainObject(entry)) return fail('entry must be a plain object.');
    for (const [k, maxLen] of [['action', 256], ['category', 64], ['title', 256], ['summary', 1024], ['details', 4096], ['timestamp', 64], ['status', 32]]) {
      if (entry[k] !== undefined && entry[k] !== null) {
        const sRes = validateString(entry[k], { allowEmpty: true, maxLength: maxLen, label: `entry.${k}` });
        if (!sRes.valid) return sRes;
      }
    }
    return ok([entry]);
  },

  'ledger:revertAllSuiteChanges': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.dryRun !== undefined && typeof opts.dryRun !== 'boolean') {
        return fail('options.dryRun must be a boolean.');
      }
    }
    return ok(args);
  },

  'tools:getInstalledApplications': (args) => {
    if (args[0] !== undefined && args[0] !== null && typeof args[0] !== 'boolean') {
      return fail('forceRefresh must be a boolean.');
    }
    return ok(args);
  },

  'tools:getApplicationIcons': (args) => {
    const res = validateArray(
      args[0],
      (item) => {
        if (!isPlainObject(item)) return fail('app item must be a plain object.');
        for (const [k, maxLen] of [['name', 512], ['displayIcon', 1024], ['installLocation', 1024], ['uninstallString', 2048]]) {
          if (item[k] !== undefined && item[k] !== null && item[k] !== '') {
            const sRes = validateString(item[k], { allowEmpty: true, maxLength: maxLen, label: `app.${k}` });
            if (!sRes.valid) return sRes;
          }
        }
        return ok(item);
      },
      { maxLength: 500, label: 'apps' }
    );
    return res.valid ? ok([res.value]) : res;
  },

  'tools:inspectApplicationPreUninstall': (args) => {
    if (!isPlainObject(args[0])) return fail('app must be a plain object.');
    const nRes = validateString(args[0].name, { maxLength: 512, label: 'app.name' });
    if (!nRes.valid) return nRes;
    return ok([args[0]]);
  },

  'tools:scanApplicationLeftovers': (args) => {
    if (!isPlainObject(args[0])) return fail('app must be a plain object.');
    const nRes = validateString(args[0].name, { maxLength: 512, label: 'app.name' });
    if (!nRes.valid) return nRes;
    if (args[1] !== undefined && args[1] !== null) {
      if (!['safe', 'moderate', 'advanced'].includes(String(args[1]).toLowerCase())) {
        return fail('mode must be safe, moderate, or advanced.');
      }
    }
    return ok([args[0], args[1]]);
  },

  'tools:verifyApplicationRemoved': (args) => {
    if (!isPlainObject(args[0])) return fail('app must be a plain object.');
    const nRes = validateString(args[0].name, { maxLength: 512, label: 'app.name' });
    if (!nRes.valid) return nRes;
    return ok([args[0]]);
  },

  'tools:getLargeFiles': (args) => {
    if (args[0] !== undefined && args[0] !== null) {
      const mb = Number(args[0]);
      if (!Number.isFinite(mb) || mb < 1 || mb > 1000000) {
        return fail('minSizeMB must be a finite number between 1 and 1000000.');
      }
    }
    if (args[1] !== undefined && args[1] !== null && args[1] !== '') {
      if (isPlainObject(args[1])) {
        if (args[1].rootPath) {
          const pRes = validateWindowsPath(args[1].rootPath, { allowUnc: false, label: 'options.rootPath' });
          if (!pRes.valid) return pRes;
        }
        if (args[1].maxDepth !== undefined) {
          const d = Number(args[1].maxDepth);
          if (!Number.isInteger(d) || d < 1 || d > 10) return fail('options.maxDepth must be 1..10.');
        }
      } else {
        const pRes = validateWindowsPath(args[1], { allowUnc: false, label: 'rootPath' });
        if (!pRes.valid) return pRes;
      }
    }
    return ok(args);
  },

  'tools:findDuplicateFiles': (args) => {
    const allowedNamedFolders = new Set(['Downloads', 'Documents', 'Pictures', 'Videos', 'Desktop']);
    const folder = args[0];
    if (folder !== undefined && folder !== null && folder !== '') {
      if (typeof folder !== 'string') return fail('folder must be a string.');
      if (!allowedNamedFolders.has(folder)) {
        const pRes = validateWindowsPath(folder, { allowUnc: false, label: 'folder' });
        if (!pRes.valid) return pRes;
      }
    }
    if (args[1] !== undefined && args[1] !== null) {
      if (!isPlainObject(args[1])) return fail('options must be a plain object.');
      if (args[1].rootPath) {
        const pRes = validateWindowsPath(args[1].rootPath, { allowUnc: false, label: 'options.rootPath' });
        if (!pRes.valid) return pRes;
      }
      if (args[1].maxDepth !== undefined) {
        const d = Number(args[1].maxDepth);
        if (!Number.isInteger(d) || d < 1 || d > 10) return fail('options.maxDepth must be 1..10.');
      }
      if (args[1].concurrency !== undefined) {
        const c = Number(args[1].concurrency);
        if (!Number.isInteger(c) || c < 1 || c > 8) return fail('options.concurrency must be 1..8.');
      }
    }
    return ok(args);
  },

  'tools:getWifiProfilesAndKey': (args) => {
    if (args[0] !== undefined && args[0] !== null && typeof args[0] !== 'boolean') {
      return fail('forceRefresh must be a boolean.');
    }
    return ok(args);
  },

  'system:getDiskSmartHealth': (args) => {
    if (args[0] !== undefined && args[0] !== null && typeof args[0] !== 'boolean') {
      return fail('forceRefresh must be a boolean.');
    }
    return ok(args);
  },

  'storage:analyzeDiskSpaceTree': (args) => {
    if (args[0] !== undefined && args[0] !== null && args[0] !== '') {
      const pRes = validateWindowsPath(args[0], { allowUnc: false, label: 'rootPath' });
      if (!pRes.valid) return pRes;
    }
    if (args[1] !== undefined && args[1] !== null) {
      if (!isPlainObject(args[1])) return fail('options must be a plain object.');
      if (args[1].maxDepth !== undefined) {
        const d = Number(args[1].maxDepth);
        if (!Number.isInteger(d) || d < 1 || d > 6) return fail('options.maxDepth must be 1..6.');
      }
    }
    return ok(args);
  },

  'system:getBatteryHealth': (args) => {
    if (args[0] !== undefined && args[0] !== null && typeof args[0] !== 'boolean') {
      return fail('forceRefresh must be a boolean.');
    }
    return ok(args);
  },

  'system:analyzeCrashes': (args) => {
    if (args[0] !== undefined && args[0] !== null) {
      if (!isPlainObject(args[0])) return fail('options must be a plain object.');
      if (args[0].lookbackDays !== undefined) {
        const days = Number(args[0].lookbackDays);
        if (!Number.isInteger(days) || days < 1 || days > 90) return fail('lookbackDays must be 1..90.');
      }
    }
    return ok(args);
  },

  'gaming:saveGameProfiles': (args) => {
    const res = validateArray(
      args[0],
      (p) => {
        if (!isPlainObject(p)) return fail('game profile must be a plain object.');
        for (const [k, maxLen] of [['id', 64], ['name', 128], ['processName', 260], ['exePath', 1024]]) {
          if (p[k] !== undefined && p[k] !== null && p[k] !== '') {
            const sRes = validateString(p[k], { maxLength: maxLen, label: `profile.${k}` });
            if (!sRes.valid) return sRes;
          }
        }
        if (p.hudMode !== undefined && p.hudMode !== 'default' && !VALID_HUD_MODES.has(p.hudMode)) {
          return fail('profile.hudMode is invalid.');
        }
        if (p.hudCorner !== undefined && p.hudCorner !== 'unchanged' && p.hudCorner !== 'hidden' && !VALID_HUD_CORNERS.has(p.hudCorner)) {
          return fail('profile.hudCorner is invalid.');
        }
        if (p.powerPlan !== undefined && !VALID_PROFILE_POWER_PLANS.has(p.powerPlan)) {
          return fail('profile.powerPlan is invalid.');
        }
        if (p.priorityMode !== undefined && !VALID_PROFILE_PRIORITY_MODES.has(p.priorityMode)) {
          return fail('profile.priorityMode is invalid.');
        }
        for (const bk of ['enabled', 'autoShowHud', 'gamingUltraMode', 'allowBackgroundRamTrim']) {
          if (p[bk] !== undefined && typeof p[bk] !== 'boolean') {
            return fail(`profile.${bk} must be a boolean.`);
          }
        }
        return ok(p);
      },
      { maxLength: 64, label: 'profiles' }
    );
    return res.valid ? ok([res.value]) : res;
  },

  'network:runRouteDiagnostics': (args) => {
    const host = validateString(args[0] || '1.1.1.1', { maxLength: 253, label: 'targetHost' });
    if (!host.valid) return host;
    if (!/^[a-zA-Z0-9.:_-]{1,253}$/.test(host.value) || host.value.startsWith('-')) {
      return fail('Invalid targetHost for route diagnostics.');
    }
    let maxHops = args[1];
    if (args[1] !== undefined && args[1] !== null) {
      const hops = Number(args[1]);
      if (!Number.isInteger(hops) || hops < 3 || hops > 20) return fail('maxHops must be 3..20.');
      maxHops = hops;
    }
    return ok([host.value, maxHops]);
  },

  'profile:exportSuiteProfile': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) {
        return fail('options must be a plain object.');
      }
      for (const bk of ['includeDns', 'includeGameProfiles', 'includeTraySettings', 'includeScheduler']) {
        if (opts[bk] !== undefined && typeof opts[bk] !== 'boolean') {
          return fail(`options.${bk} must be a boolean.`);
        }
      }
    }
    return ok([opts]);
  },

  'profile:importSuiteProfile': (args) => {
    const payload = args[0];
    if (typeof payload === 'string') {
      if (payload.length > 512 * 1024) return fail('Backup payload exceeds 512 KB limit.');
      let parsed;
      try {
        parsed = JSON.parse(payload);
      } catch {
        return fail('Backup payload is not valid JSON.');
      }
      if (!isPlainObject(parsed)) return fail('Backup JSON must represent a plain object.');
      return ok([payload]);
    }
    if (!isPlainObject(payload)) return fail('Backup payload must be a JSON string or plain object.');
    return ok([payload]);
  },

  'dns:setLinkedIpAutoRefresh': (args) => {
    const mins = Number(args[0]);
    if (!Number.isFinite(mins) || mins < 0 || mins > 1440) {
      return fail('intervalMinutes must be between 0 and 1440.');
    }
    return ok(args);
  },

  'tools:deleteFileSafely': (args) => {
    const pRes = validateWindowsPath(args[0], { allowUnc: false, label: 'filePath' });
    if (!pRes.valid) return pRes;
    if (args[1] !== undefined && args[1] !== null) {
      if (!isPlainObject(args[1])) return fail('options must be a plain object.');
      if (args[1].mode !== undefined && args[1].mode !== 'recycle' && args[1].mode !== 'permanent') {
        return fail('options.mode must be "recycle" or "permanent".');
      }
    }
    return ok(args);
  },

  'optimizer:scheduleDelayedStartup': (args) => {
    const nameRes = validateString(args[0], { maxLength: 256, label: 'name' });
    if (!nameRes.valid) return nameRes;
    const locRes = validateString(args[1], { maxLength: 1024, label: 'location' });
    if (!locRes.valid) return locRes;
    const cmdRes = validateString(args[2], { maxLength: 1024, label: 'command' });
    if (!cmdRes.valid) return cmdRes;
    if (args[3] !== undefined && args[3] !== null) {
      const sec = Number(args[3]);
      if (!Number.isFinite(sec) || sec < 15 || sec > 180) {
        return fail('delaySeconds must be between 15 and 180.');
      }
    }
    if (/^(?:HKCU|HKLM|HKCR|HKU|HKCC):/i.test(locRes.value)) {
      if (!REGISTRY_RUN_PATH_RE.test(locRes.value) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(locRes.value)) {
        return fail('location registry path is invalid.');
      }
      return ok(args);
    }
    const pathRes = validateWindowsPath(locRes.value, { label: 'location' });
    if (!pathRes.valid) return pathRes;
    return ok(args);
  },

  'optimizer:cancelDelayedStartup': (args) => {
    const nameRes = validateString(args[0], { maxLength: 256, label: 'name' });
    if (!nameRes.valid) return nameRes;
    const locRes = validateString(args[1], { maxLength: 1024, label: 'location' });
    if (!locRes.valid) return locRes;
    if (/^(?:HKCU|HKLM|HKCR|HKU|HKCC):/i.test(locRes.value)) {
      if (!REGISTRY_RUN_PATH_RE.test(locRes.value) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(locRes.value)) {
        return fail('location registry path is invalid.');
      }
      return ok(args);
    }
    const pathRes = validateWindowsPath(locRes.value, { label: 'location' });
    if (!pathRes.valid) return pathRes;
    return ok(args);
  },

  'system:inspectPowerAndWake': (args) => {
    if (args[0] !== undefined && args[0] !== null && typeof args[0] !== 'boolean') {
      return fail('forceRefresh must be a boolean.');
    }
    return ok(args);
  },

  'system:getUpdateAndDriverAdvisor': (args) => {
    if (args[0] !== undefined && args[0] !== null && typeof args[0] !== 'boolean') {
      return fail('forceRefresh must be a boolean.');
    }
    return ok(args);
  },

  'gaming:configureGameWatcher': (args) => {
    if (args[0] !== undefined && args[0] !== null) {
      if (!isPlainObject(args[0])) return fail('patch must be a plain object.');
      if (args[0].watcherEnabled !== undefined && typeof args[0].watcherEnabled !== 'boolean') {
        return fail('watcherEnabled must be a boolean.');
      }
      if (args[0].postGameDigestEnabled !== undefined && typeof args[0].postGameDigestEnabled !== 'boolean') {
        return fail('postGameDigestEnabled must be a boolean.');
      }
    }
    return ok(args);
  },

  'gaming:engageProfileNow': (args) => {
    const res = validateString(args[0], { maxLength: 64, label: 'profileId' });
    return res.valid ? ok([res.value]) : res;
  },

  'system:setActivePowerPlan': (args) => {
    const res = validateString(args[0], {
      maxLength: 64,
      pattern: /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/,
      label: 'powerPlanGuid'
    });
    return res.valid ? ok([res.value]) : res;
  },

  'benchmark:saveBaseline': (args) => {
    const run = args[0];
    if (!isPlainObject(run) || typeof run.overallScore !== 'number' || !Number.isFinite(run.overallScore) || run.overallScore < 0) {
      return fail('benchmark run must be a plain object with finite non-negative numeric overallScore.');
    }
    for (const nk of ['cpuScore', 'memoryScore', 'diskScore', 'gpuScore']) {
      if (run[nk] !== undefined && (typeof run[nk] !== 'number' || !Number.isFinite(run[nk]) || run[nk] < 0)) {
        return fail(`benchmark.${nk} must be a finite non-negative number.`);
      }
    }
    if (run.timestamp !== undefined) {
      const tRes = validateString(run.timestamp, { maxLength: 64, label: 'benchmark.timestamp' });
      if (!tRes.valid) return tRes;
    }
    return ok([run]);
  },

  'storage:deleteGameCaptures': (args) => {
    const arrRes = validateArray(
      args[0],
      (p) => validateWindowsPath(p, { allowUnc: false, label: 'capturePath' }),
      { maxLength: 200, label: 'capturePaths' }
    );
    if (!arrRes.valid) return arrRes;
    const opts = args[1];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) {
        return fail('options must be a plain object.');
      }
      if (opts.mode !== undefined && opts.mode !== 'recycle' && opts.mode !== 'permanent') {
        return fail('options.mode must be "recycle" or "permanent".');
      }
    }
    return ok([arrRes.value, opts]);
  },

  'system:applyHealthFix': (args) => {
    const allowed = new Set(['quick_clean', 'flush_dns', 'trim_ram', 'flush_ram', 'create_restore_point', 'delay_startups', 'enable_doh']);
    const kindRes = validateString(args[0], { maxLength: 64, label: 'actionKind' });
    if (!kindRes.valid) return kindRes;
    if (!allowed.has(kindRes.value)) {
      return fail(`Unsupported health fix actionKind "${kindRes.value}".`);
    }
    return ok(args);
  },

  'appstore:installApp': (args) => {
    const payload = args[0];
    if (!isPlainObject(payload)) {
      return fail('installApp payload must be a plain object.');
    }
    if (payload.appId !== undefined && payload.appId !== null && payload.appId !== '') {
      const idRes = validateString(payload.appId, { maxLength: 80, pattern: /^[a-zA-Z0-9._-]+$/, label: 'appId' });
      if (!idRes.valid) return idRes;
    }
    if (payload.wingetId !== undefined && payload.wingetId !== null && payload.wingetId !== '') {
      const wgRes = validateString(payload.wingetId, { maxLength: 128, pattern: WINGET_ID_RE, label: 'wingetId' });
      if (!wgRes.valid) return wgRes;
    }
    if (!payload.appId && !payload.wingetId) {
      return fail('Either appId or wingetId is required.');
    }
    if (payload.name !== undefined && payload.name !== null && payload.name !== '') {
      const nameRes = validateString(payload.name, { maxLength: 200, label: 'name' });
      if (!nameRes.valid) return nameRes;
    }
    if (payload.installPath !== undefined && payload.installPath !== null && payload.installPath !== '') {
      const pathRes = validateWindowsPath(payload.installPath, { allowUnc: false, label: 'installPath' });
      if (!pathRes.valid) return pathRes;
    }
    if (payload.interactive !== undefined && typeof payload.interactive !== 'boolean') {
      return fail('interactive must be a boolean.');
    }
    return ok(args);
  },

  'appstore:installRuntimesPack': (args) => {
    const allowed = new Set(['all', 'dotnet_all', 'vcredist_all', 'directx_all']);
    const packRes = validateString(args[0] || 'all', { maxLength: 32, label: 'packId' });
    if (!packRes.valid) return packRes;
    if (!allowed.has(packRes.value)) {
      return fail(`Unsupported runtime pack "${packRes.value}".`);
    }
    return ok(args);
  },

  // Milestone 3.5: Rig Bottleneck, Live Culprit Triage, Latency Stack, Health Confidence, Work Profiles, Trends & Opt-In Scans
  'system:runBottleneckAudit': () => ok([]),
  'system:getLiveCulpritSnapshot': () => ok([]),
  'system:stopCulpritTriage': () => ok([]),
  'system:getMaintenanceAlerts': () => ok([]),
  'system:runBackupAndDriverConfidenceCheck': () => ok([]),
  'system:runReadOnlyComponentHealthCheck': () => ok([]),
  'gaming:runDisplayLatencyAudit': () => ok([]),
  'discord:scan': () => ok([]),
  'discord:setSetting': (args) => {
    const payload = args[0];
    if (!isPlainObject(payload)) return fail('discord:setSetting payload must be a plain object.');
    const chRes = validateString(payload.channel, { maxLength: 16, pattern: /^(stable|ptb|canary)$/i, label: 'channel' });
    if (!chRes.valid) return chRes;
    const keyRes = validateString(payload.settingKey, { maxLength: 32, pattern: /^(hardware_accel|openh264_enabled|minimize_to_tray|startup)$/, label: 'settingKey' });
    if (!keyRes.valid) return keyRes;
    return ok([{ channel: chRes.value.toLowerCase(), settingKey: keyRes.value, value: Boolean(payload.value) }]);
  },
  'discord:revertSetting': (args) => {
    const payload = args[0];
    if (!isPlainObject(payload)) return fail('discord:revertSetting payload must be a plain object.');
    const chRes = validateString(payload.channel, { maxLength: 16, pattern: /^(stable|ptb|canary)$/i, label: 'channel' });
    if (!chRes.valid) return chRes;
    const keyRes = validateString(payload.settingKey, { maxLength: 32, pattern: /^(hardware_accel|openh264_enabled|minimize_to_tray|startup)$/, label: 'settingKey' });
    if (!keyRes.valid) return keyRes;
    return ok([{ channel: chRes.value.toLowerCase(), settingKey: keyRes.value }]);
  },
  'discord:revertAll': (args) => {
    if (args[0] === undefined || args[0] === null || args[0] === '') return ok(['']);
    const chRes = validateString(args[0], { maxLength: 16, pattern: /^(stable|ptb|canary)$/i, label: 'channel' });
    if (!chRes.valid) return chRes;
    return ok([chRes.value.toLowerCase()]);
  },
  'discord:cleanCache': (args) => {
    const chRes = validateString(args[0], { maxLength: 16, pattern: /^(stable|ptb|canary)$/i, label: 'channel' });
    if (!chRes.valid) return chRes;
    return ok([chRes.value.toLowerCase()]);
  },
  'discord:closeGracefully': (args) => {
    const chRes = validateString(args[0], { maxLength: 16, pattern: /^(stable|ptb|canary)$/i, label: 'channel' });
    if (!chRes.valid) return chRes;
    return ok([chRes.value.toLowerCase()]);
  },
  'discord:relaunch': (args) => {
    const chRes = validateString(args[0], { maxLength: 16, pattern: /^(stable|ptb|canary)$/i, label: 'channel' });
    if (!chRes.valid) return chRes;
    return ok([chRes.value.toLowerCase()]);
  },
  'audio:getStatus': () => ok([]),
  'audio:setDucking': (args) => {
    const v = Math.round(Number(args[0]));
    if (!Number.isFinite(v) || v < 0 || v > 3) return fail('audio:setDucking value must be 0, 1, 2, or 3.');
    return ok([v]);
  },
  'audio:revertDucking': () => ok([]),
  'audio:launchVoicemeeter': () => ok([]),
  'audio:setStudioActive': (args) => ok([Boolean(args[0])]),
  'audio:setHotkeys': (args) => ok([Boolean(args[0])]),
  'audio:getVoiceModelStatus': () => ok([]),
  'audio:downloadVoiceModel': (args) => {
    const idRes = validateString(args[0], { maxLength: 64, label: 'modelId' });
    if (!idRes.valid) return idRes;
    if (!/^[a-z0-9_]{3,64}$/.test(idRes.value)) return fail('Invalid voice model pack ID.');
    return ok([idRes.value]);
  },
  'audio:deleteVoiceModel': (args) => {
    const idRes = validateString(args[0], { maxLength: 64, label: 'modelId' });
    if (!idRes.valid) return idRes;
    if (!/^[a-z0-9_]{3,64}$/.test(idRes.value)) return fail('Invalid voice model pack ID.');
    return ok([idRes.value]);
  },
  'audio:hostCommand': (args) => {
    const cmd = args[0];
    if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd)) return fail('audio:hostCommand payload must be an object.');
    const allowed = new Set(['start', 'stop', 'config', 'bridge', 'monitor', 'want_meters', 'want_spectrogram', 'speaker_match', 'start_capture', 'stop_capture', 'reload_models']);
    if (!allowed.has(cmd.type)) return fail(`Invalid audio host command: ${String(cmd.type)}`);
    return ok([cmd]);
  },
  'audio:getResourceUsage': () => ok([]),
  'audio:saveWavFile': (args) => {
    const p = args[0];
    if (!p || typeof p !== 'object' || Array.isArray(p)) return fail('audio:saveWavFile payload must be an object.');
    const nameRes = validateString(p.filename || 'voice-studio.wav', { maxLength: 80, label: 'filename' });
    if (!nameRes.valid) return nameRes;
    const base64 = typeof p.base64 === 'string' ? p.base64.trim() : '';
    if (!base64 || base64.length > 35_000_000 || !/^[A-Za-z0-9+/=]+$/.test(base64)) {
      return fail('WAV payload empty, invalid base64, or exceeds 25 MB limit.');
    }
    const cleanName = nameRes.value.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_').replace(/^\.+/, '');
    return ok([{ filename: cleanName || 'voice-studio.wav', base64 }]);
  },
  'audio:saveVoiceReport': (args) => {
    const p = args[0];
    if (!p || typeof p !== 'object' || Array.isArray(p)) return fail('audio:saveVoiceReport payload must be an object.');
    let jsonText;
    try {
      jsonText = JSON.stringify(p);
    } catch {
      return fail('Voice report payload is not JSON-serializable.');
    }
    if (typeof jsonText !== 'string' || jsonText.length > 500_000) return fail('Voice report payload too large.');
    return ok([JSON.parse(jsonText)]);
  },
  'profiles:loadWorkProfiles': () => ok([]),
  'profiles:revertWorkProfile': () => ok([]),
  'system:getRigTrends': () => ok([]),
  'cleaner:scanDevCachesAndGuides': () => ok([]),

  'system:openWindowsSettings': (args) => {
    const uriRes = validateString(args[0], { maxLength: 128, label: 'settingsUri' });
    if (!uriRes.valid) return uriRes;
    const normalized = uriRes.value.toLowerCase();
    if (!isAllowedMsSettingsUri(normalized)) {
      return fail(`Disallowed Windows Settings URI "${uriRes.value}".`);
    }
    return ok([normalized]);
  },

  'system:openCulpritFileLocation': (args) => {
    const pathRes = validateWindowsPath(args[0], { allowUnc: false, label: 'targetPath' });
    if (!pathRes.valid) return pathRes;
    return ok([pathRes.value]);
  },

  'system:restartUserProcess': (args) => {
    const payload = args[0];
    if (!isPlainObject(payload)) {
      return fail('restartUserProcess payload must be a plain object.');
    }
    const pidRes = validatePid(payload.pid);
    if (!pidRes.valid) return pidRes;
    const nameRes = validateString(payload.name, { maxLength: 160, label: 'name' });
    if (!nameRes.valid) return nameRes;
    let executablePath = '';
    if (payload.executablePath !== undefined && payload.executablePath !== null && payload.executablePath !== '') {
      const pathRes = validateWindowsPath(payload.executablePath, { allowUnc: false, label: 'executablePath' });
      if (!pathRes.valid) return pathRes;
      executablePath = pathRes.value;
    }
    return ok([{ pid: pidRes.value, name: nameRes.value, executablePath }]);
  },

  'profiles:saveWorkProfiles': (args) => {
    const list = args[0];
    const arrRes = validateArray(list, (item) => ok(item), { maxLength: 20, label: 'profiles' });
    if (!arrRes.valid) return arrRes;
    const normalized = [];
    for (let i = 0; i < arrRes.value.length; i++) {
      const p = arrRes.value[i];
      if (!isPlainObject(p)) {
        return fail(`profiles[${i}] must be a plain object.`);
      }
      const idRes = validateString(p.id, { maxLength: 64, pattern: TWEAK_ID_RE, label: `profiles[${i}].id` });
      if (!idRes.valid) return idRes;
      const nameRes = validateString(p.name, { maxLength: 80, label: `profiles[${i}].name` });
      if (!nameRes.valid) return nameRes;
      normalized.push(p);
    }
    return ok([normalized]);
  },

  'profiles:applyWorkProfile': (args) => {
    const idRes = validateString(args[0], { maxLength: 64, pattern: TWEAK_ID_RE, label: 'profileId' });
    if (!idRes.valid) return idRes;
    return ok([idRes.value]);
  },

  'system:clearRigTrends': (args) => {
    const allowed = new Set(['all', 'smart', 'battery', 'benchmarks', 'networkScorecards', 'startupTimeline']);
    const section = args[0] === undefined || args[0] === null || args[0] === '' ? 'all' : args[0];
    const secRes = validateString(section, { maxLength: 32, label: 'section' });
    if (!secRes.valid) return secRes;
    if (!allowed.has(secRes.value)) {
      return fail(`Unsupported trends section "${secRes.value}".`);
    }
    return ok([secRes.value]);
  },

  'cleaner:scanOldInstallersInDownloads': (args) => {
    const raw = args[0];
    if (raw === undefined || raw === null) {
      return ok([{}]);
    }
    if (!isPlainObject(raw)) {
      return fail('scanOldInstallersInDownloads options must be a plain object.');
    }
    const clean = {};
    if (raw.minAgeDays !== undefined && raw.minAgeDays !== null) {
      const age = Number(raw.minAgeDays);
      if (!Number.isInteger(age) || age < 1 || age > 365) {
        return fail('minAgeDays must be an integer between 1 and 365.');
      }
      clean.minAgeDays = age;
    }
    if (raw.downloadsDir !== undefined && raw.downloadsDir !== null && raw.downloadsDir !== '') {
      const dirRes = validateWindowsPath(raw.downloadsDir, { allowUnc: false, label: 'downloadsDir' });
      if (!dirRes.valid) return dirRes;
      clean.downloadsDir = dirRes.value;
    }
    return ok([clean]);
  },

  'browsers:scanAll': () => ok([]),

  'browsers:getCatalog': () => ok([]),

  'browsers:applyPreset': (args) => {
    const allowedBrowsers = new Set(['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'arc', 'firefox', 'waterfox', 'librewolf', 'zen']);
    const browserId = String(args[0] || '').trim().toLowerCase();
    if (!allowedBrowsers.has(browserId)) {
      return fail(`Unsupported browserId: ${browserId}`);
    }
    const preset = String(args[1] || 'safe_balanced').trim().toLowerCase();
    if (!['default', 'safe_balanced', 'pro'].includes(preset)) {
      return fail('preset must be default, safe_balanced, or pro.');
    }
    const opts = args[2];
    const cleanOpts = {};
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.liveSafeOnly !== undefined) {
        if (typeof opts.liveSafeOnly !== 'boolean') return fail('options.liveSafeOnly must be a boolean.');
        cleanOpts.liveSafeOnly = opts.liveSafeOnly;
      }
    }
    return ok([browserId, preset, cleanOpts]);
  },

  'browsers:setToggle': (args) => {
    const allowedBrowsers = new Set(['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'arc', 'firefox', 'waterfox', 'librewolf', 'zen']);
    const browserId = String(args[0] || '').trim().toLowerCase();
    if (!allowedBrowsers.has(browserId)) return fail(`Unsupported browserId: ${browserId}`);
    const itemRes = validateString(args[1], { maxLength: 64, label: 'itemId' });
    if (!itemRes.valid || !/^[a-z0-9_]+$/.test(itemRes.value)) {
      return fail('itemId must be a safe alphanumeric identifier.');
    }
    const val = args[2];
    const validScalar = val === null || val === undefined || typeof val === 'boolean' || (typeof val === 'number' && Number.isFinite(val));
    if (!validScalar) return fail('value must be null, boolean, or finite number.');
    return ok([browserId, itemRes.value, val === undefined ? null : val]);
  },

  'browsers:fixFaults': (args) => {
    const allowedBrowsers = new Set(['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'arc', 'firefox', 'waterfox', 'librewolf', 'zen']);
    const browserId = String(args[0] || '').trim().toLowerCase();
    if (!allowedBrowsers.has(browserId)) return fail(`Unsupported browserId: ${browserId}`);
    const arrRes = validateArray(
      args[1],
      (fid) => {
        const sRes = validateString(fid, { maxLength: 160, label: 'faultId' });
        if (!sRes.valid) return sRes;
        if (sRes.value.includes('..') || sRes.value.includes('/') || sRes.value.includes('\\')) {
          return fail('faultId contains disallowed path characters.');
        }
        return ok(sRes.value);
      },
      { maxLength: 64, label: 'faultIds' }
    );
    return arrRes.valid ? ok([browserId, arrRes.value]) : arrRes;
  },

  'browsers:closeGracefully': (args) => {
    const allowedBrowsers = new Set(['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'arc', 'firefox', 'waterfox', 'librewolf', 'zen']);
    const browserId = String(args[0] || '').trim().toLowerCase();
    if (!allowedBrowsers.has(browserId)) return fail(`Unsupported browserId: ${browserId}`);
    const opts = args[1];
    const cleanOpts = {};
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.timeoutMs !== undefined) {
        const t = Number(opts.timeoutMs);
        if (!Number.isInteger(t) || t < 2000 || t > 20000) return fail('timeoutMs must be 2000..20000.');
        cleanOpts.timeoutMs = t;
      }
      if (opts.confirmForce !== undefined) {
        if (typeof opts.confirmForce !== 'boolean') return fail('confirmForce must be a boolean.');
        cleanOpts.confirmForce = opts.confirmForce;
      }
    }
    return ok([browserId, cleanOpts]);
  },

  'browsers:relaunch': (args) => {
    const allowedBrowsers = new Set(['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'arc', 'firefox', 'waterfox', 'librewolf', 'zen']);
    const browserId = String(args[0] || '').trim().toLowerCase();
    if (!allowedBrowsers.has(browserId)) return fail(`Unsupported browserId: ${browserId}`);
    return ok([browserId]);
  },

  'browsers:revertBrowser': (args) => {
    const allowedBrowsers = new Set(['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'arc', 'firefox', 'waterfox', 'librewolf', 'zen']);
    const browserId = String(args[0] || '').trim().toLowerCase();
    if (!allowedBrowsers.has(browserId)) return fail(`Unsupported browserId: ${browserId}`);
    return ok([browserId]);
  },

  'browsers:revertAll': () => ok([]),

  'browsers:freeMemory': (args) => {
    const allowedBrowsers = new Set(['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'arc', 'firefox', 'waterfox', 'librewolf', 'zen']);
    const arrRes = validateArray(
      args[0],
      (bid) => {
        const clean = String(bid || '').trim().toLowerCase();
        if (!allowedBrowsers.has(clean)) return fail(`Unsupported browserId: ${clean}`);
        return ok(clean);
      },
      { maxLength: 11, label: 'browserIds' }
    );
    if (!arrRes.valid) return arrRes;
    const uniqueIds = [...new Set(arrRes.value)];
    if (uniqueIds.length === 0) return fail('Select at least one supported browser.');
    const opts = args[1];
    const cleanOpts = {};
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
      if (opts.protectForeground !== undefined) {
        if (typeof opts.protectForeground !== 'boolean') return fail('protectForeground must be a boolean.');
        cleanOpts.protectForeground = opts.protectForeground;
      }
      if (opts.minWorkingSetMb !== undefined) {
        const n = Number(opts.minWorkingSetMb);
        if (!Number.isInteger(n) || n < 0 || n > 4096) return fail('minWorkingSetMb must be an integer 0..4096.');
        cleanOpts.minWorkingSetMb = n;
      }
    }
    return ok([uniqueIds, cleanOpts]);
  },

  // Phase 8: Gaming Session History, Offline Crash Log, Network Scorecard, Boot Impact, Dry-Run Preview & Unbuffered Disk Bench
  'gaming:getSessionHistory': (args) => {
    const opts = args[0];
    if (opts === undefined || opts === null) return ok([{}]);
    if (!isPlainObject(opts)) return fail('session history options must be a plain object.');
    const clean = {};
    if (opts.profileId !== undefined) {
      const r = validateString(opts.profileId, { allowEmpty: true, maxLength: 64, label: 'profileId' });
      if (!r.valid) return r;
      clean.profileId = r.value;
    }
    if (opts.gameName !== undefined) {
      const r = validateString(opts.gameName, { allowEmpty: true, maxLength: 120, label: 'gameName' });
      if (!r.valid) return r;
      clean.gameName = r.value;
    }
    if (opts.limit !== undefined) {
      const n = Number(opts.limit);
      if (!Number.isInteger(n) || n < 1 || n > 100) return fail('limit must be an integer between 1 and 100.');
      clean.limit = n;
    }
    return ok([clean]);
  },
  'gaming:setSessionHistoryEnabled': (args) => {
    const b = validateBoolean(args[0], 'enabled');
    return b.valid ? ok([b.value]) : b;
  },
  'gaming:compareSessions': (args) => {
    const a = validateString(args[0], { maxLength: 80, label: 'idA' });
    if (!a.valid) return a;
    const b = validateString(args[1], { maxLength: 80, label: 'idB' });
    if (!b.valid) return b;
    return ok([a.value, b.value]);
  },
  'gaming:clearSessionHistory': () => ok([]),
  'launchpad:getState': () => ok([]),
  'launchpad:configure': (args) => {
    const patch = args[0];
    if (patch === undefined || patch === null) return ok([{}]);
    if (!isPlainObject(patch)) return fail('launchpad patch must be a plain object.');
    const clean = {};
    if (patch.autoTriggerEnabled !== undefined) {
      const b = validateBoolean(patch.autoTriggerEnabled, 'autoTriggerEnabled');
      if (!b.valid) return b;
      clean.autoTriggerEnabled = b.value;
    }
    if (patch.autoRestoreOnExit !== undefined) {
      const b = validateBoolean(patch.autoRestoreOnExit, 'autoRestoreOnExit');
      if (!b.valid) return b;
      clean.autoRestoreOnExit = b.value;
    }
    if (patch.rideTransitionEnabled !== undefined) {
      const b = validateBoolean(patch.rideTransitionEnabled, 'rideTransitionEnabled');
      if (!b.valid) return b;
      clean.rideTransitionEnabled = b.value;
    }
    if (patch.enabledSteps !== undefined) {
      if (!isPlainObject(patch.enabledSteps)) return fail('enabledSteps must be a plain object.');
      const allowedSteps = new Set(['anti_cheat_guard', 'health_driver_check', 'ram_headroom', 'browser_trim', 'gaming_ultra', 'dns_preflight', 'focus_shield']);
      const cleanSteps = {};
      for (const [k, v] of Object.entries(patch.enabledSteps)) {
        if (!allowedSteps.has(k)) return fail(`Unsupported Launchpad step: ${k}`);
        if (typeof v !== 'boolean') return fail(`enabledSteps.${k} must be a boolean.`);
        cleanSteps[k] = v;
      }
      clean.enabledSteps = cleanSteps;
    }
    return ok([clean]);
  },
  'launchpad:run': (args) => {
    const opts = args[0];
    if (opts === undefined || opts === null) return ok([{}]);
    if (!isPlainObject(opts)) return fail('launchpad run options must be a plain object.');
    const clean = {};
    if (opts.triggerSource !== undefined) {
      if (opts.triggerSource !== 'manual' && opts.triggerSource !== 'auto-game-launch') {
        return fail('triggerSource must be manual or auto-game-launch.');
      }
      clean.triggerSource = opts.triggerSource;
    }
    if (opts.gameName !== undefined) {
      const r = validateString(opts.gameName, { allowEmpty: true, maxLength: 80, label: 'gameName' });
      if (!r.valid) return r;
      clean.gameName = r.value;
    }
    return ok([clean]);
  },
  'launchpad:revertStep': (args) => {
    const allowedSteps = new Set(['anti_cheat_guard', 'health_driver_check', 'ram_headroom', 'browser_trim', 'gaming_ultra', 'dns_preflight', 'focus_shield']);
    const r = validateString(args[0], { maxLength: 40, label: 'stepId' });
    if (!r.valid) return r;
    if (!allowedSteps.has(r.value)) return fail(`Unsupported Launchpad step: ${r.value}`);
    return ok([r.value]);
  },
  'launchpad:revertAll': (args) => {
    if (args[0] === undefined || args[0] === null) return ok(['manual-restore']);
    const r = validateString(args[0], { allowEmpty: true, maxLength: 60, label: 'reason' });
    return r.valid ? ok([r.value || 'manual-restore']) : r;
  },
  'ride:preview': (args) => {
    const r = validateString(args[0], { maxLength: 20, label: 'mode' });
    if (!r.valid) return r;
    if (r.value !== 'launch' && r.value !== 'exit') return fail('mode must be launch or exit.');
    return ok([r.value]);
  },
  'ride:getPending': () => ok([]),
  'ride:finished': () => ok([]),
  'automation:getState': () => ok([]),
  'automation:configure': (args) => {
    const patch = args[0];
    if (patch === undefined || patch === null) return ok([{}]);
    if (!isPlainObject(patch)) return fail('automation patch must be a plain object.');
    const clean = {};
    if (patch.paused !== undefined) {
      const b = validateBoolean(patch.paused, 'paused');
      if (!b.valid) return b;
      clean.paused = b.value;
    }
    return ok([clean]);
  },
  'automation:saveRule': (args) => {
    const raw = args[0];
    if (!isPlainObject(raw)) return fail('rule must be a plain object.');
    const clean = {};
    if (raw.id !== undefined) {
      const r = validateString(raw.id, { allowEmpty: true, maxLength: 64, label: 'id' });
      if (!r.valid) return r;
      if (r.value) clean.id = r.value;
    }
    const nameRes = validateString(raw.name, { maxLength: 80, label: 'name' });
    if (!nameRes.valid) return nameRes;
    clean.name = nameRes.value;
    if (raw.description !== undefined) {
      const d = validateString(raw.description, { allowEmpty: true, maxLength: 180, label: 'description' });
      if (!d.valid) return d;
      clean.description = d.value;
    }
    if (raw.enabled !== undefined) {
      const b = validateBoolean(raw.enabled, 'enabled');
      if (!b.valid) return b;
      clean.enabled = b.value;
    }
    if (raw.cooldownMinutes !== undefined) {
      const n = Number(raw.cooldownMinutes);
      if (!Number.isFinite(n) || n < 0 || n > 240) return fail('cooldownMinutes must be 0..240.');
      clean.cooldownMinutes = Math.round(n);
    }
    if (!isPlainObject(raw.trigger)) return fail('trigger must be a plain object.');
    const allowedTriggers = new Set(['game_launch', 'game_exit', 'idle_ac', 'ram_threshold', 'browser_ram_threshold', 'gpu_temp_threshold', 'vram_threshold']);
    if (!allowedTriggers.has(raw.trigger.type)) return fail(`Unsupported trigger type: ${raw.trigger.type}`);
    clean.trigger = { type: raw.trigger.type };
    if (raw.trigger.gameName !== undefined) {
      const g = validateString(raw.trigger.gameName, { allowEmpty: true, maxLength: 80, label: 'gameName' });
      if (!g.valid) return g;
      clean.trigger.gameName = g.value;
    }
    if (raw.trigger.idleMinutes !== undefined) {
      const n = Number(raw.trigger.idleMinutes);
      if (!Number.isFinite(n) || n < 5 || n > 240) return fail('idleMinutes must be 5..240.');
      clean.trigger.idleMinutes = Math.round(n);
    }
    if (raw.trigger.thresholdPct !== undefined) {
      const n = Number(raw.trigger.thresholdPct);
      const maxPct = raw.trigger.type === 'vram_threshold' ? 98 : 95;
      if (!Number.isFinite(n) || n < 50 || n > maxPct) return fail(`thresholdPct must be 50..${maxPct}.`);
      clean.trigger.thresholdPct = Math.round(n);
    }
    if (raw.trigger.thresholdMb !== undefined) {
      const n = Number(raw.trigger.thresholdMb);
      if (!Number.isFinite(n) || n < 1024 || n > 16384) return fail('thresholdMb must be 1024..16384.');
      clean.trigger.thresholdMb = Math.round(n);
    }
    if (raw.trigger.thresholdC !== undefined) {
      const n = Number(raw.trigger.thresholdC);
      if (!Number.isFinite(n) || n < 60 || n > 98) return fail('thresholdC must be 60..98.');
      clean.trigger.thresholdC = Math.round(n);
    }
    const allowedActions = new Set(['engage_gaming_ultra', 'restore_defaults', 'trim_idle_ram', 'trim_browsers', 'switch_dns', 'dns_latency_check', 'quick_clean_temp']);
    const allowedPresets = new Set(['cloudflare', 'quad9', 'adguard', 'dhcp']);
    const arrRes = validateArray(
      raw.actions,
      (act) => {
        if (!isPlainObject(act) || !allowedActions.has(act.type)) return fail(`Unsupported action type.`);
        const entry = { type: act.type };
        if (act.type === 'switch_dns') {
          const p = String(act.preset || 'cloudflare').toLowerCase();
          if (!allowedPresets.has(p)) return fail(`Unsupported DNS preset: ${p}`);
          entry.preset = p;
        }
        return ok(entry);
      },
      { maxLength: 6, label: 'actions' }
    );
    if (!arrRes.valid) return arrRes;
    if (arrRes.value.length === 0) return fail('Select at least one THEN action.');
    clean.actions = arrRes.value;
    return ok([clean]);
  },
  'automation:deleteRule': (args) => {
    const r = validateString(args[0], { maxLength: 64, label: 'ruleId' });
    return r.valid ? ok([r.value]) : r;
  },
  'automation:dryRun': (args) => {
    const target = args[0];
    if (typeof target === 'string') {
      const r = validateString(target, { maxLength: 64, label: 'ruleId' });
      if (!r.valid) return r;
      return ok([r.value, isPlainObject(args[1]) ? { ...(typeof args[1].gameActive === 'boolean' ? { gameActive: args[1].gameActive } : {}) } : {}]);
    }
    if (isPlainObject(target)) {
      return ok([target, isPlainObject(args[1]) ? { ...(typeof args[1].gameActive === 'boolean' ? { gameActive: args[1].gameActive } : {}) } : {}]);
    }
    return fail('dryRun target must be a ruleId string or plain object.');
  },
  'automation:runRule': (args) => {
    const r = validateString(args[0], { maxLength: 64, label: 'ruleId' });
    if (!r.valid) return r;
    const ctx = isPlainObject(args[1]) && typeof args[1].gameActive === 'boolean' ? { gameActive: args[1].gameActive } : {};
    return ok([r.value, ctx]);
  },
  'automation:undoExecution': (args) => {
    const r = validateString(args[0], { maxLength: 64, label: 'logId' });
    return r.valid ? ok([r.value]) : r;
  },
  'automation:clearLog': () => ok([]),
  'diagnostics:getCrashLog': (args) => {
    const opts = args[0];
    if (opts === undefined || opts === null) return ok([{}]);
    if (!isPlainObject(opts)) return fail('crash log options must be a plain object.');
    const clean = {};
    if (opts.limit !== undefined) {
      const n = Number(opts.limit);
      if (!Number.isInteger(n) || n < 1 || n > 50) return fail('limit must be an integer between 1 and 50.');
      clean.limit = n;
    }
    return ok([clean]);
  },
  'diagnostics:clearCrashLog': () => ok([]),
  'network:getScorecard': (args) => {
    const opts = args[0];
    if (opts === undefined || opts === null) return ok([{}]);
    if (!isPlainObject(opts)) return fail('scorecard options must be a plain object.');
    const clean = {};
    if (opts.adapter !== undefined) {
      const r = validateString(opts.adapter, { allowEmpty: true, maxLength: 160, label: 'adapter' });
      if (!r.valid) return r;
      clean.adapter = r.value;
    }
    if (opts.dnsPreset !== undefined) {
      const r = validateString(opts.dnsPreset, { allowEmpty: true, maxLength: 80, label: 'dnsPreset' });
      if (!r.valid) return r;
      clean.dnsPreset = r.value;
    }
    if (opts.limit !== undefined) {
      const n = Number(opts.limit);
      if (!Number.isInteger(n) || n < 1 || n > 60) return fail('limit must be an integer between 1 and 60.');
      clean.limit = n;
    }
    return ok([clean]);
  },
  'network:clearScorecard': () => ok([]),
  'optimizer:getBootStartupImpact': () => ok([]),
  'debloater:previewChanges': (args) => {
    const ids = args[0];
    if (ids === undefined || ids === null) return ok([null]);
    const arrRes = validateArray(ids, (item) => ok(item), { maxLength: 200, label: 'ids' });
    if (!arrRes.valid) return arrRes;
    const clean = [];
    for (let i = 0; i < arrRes.value.length; i++) {
      const r = validateString(arrRes.value[i], { maxLength: 80, pattern: TWEAK_ID_RE, label: `ids[${i}]` });
      if (!r.valid) return r;
      clean.push(r.value);
    }
    return ok([clean]);
  },
  'storage:benchDiskUnbuffered': (args) => {
    const opts = args[0];
    if (opts === undefined || opts === null) return ok([{}]);
    if (!isPlainObject(opts)) return fail('bench options must be a plain object.');
    const clean = {};
    if (opts.targetDir !== undefined && opts.targetDir !== null && opts.targetDir !== '') {
      const p = validateWindowsPath(opts.targetDir, { allowUnc: false, label: 'targetDir' });
      if (!p.valid) return p;
      clean.targetDir = p.value;
    }
    if (opts.sizeMb !== undefined && opts.sizeMb !== null) {
      const n = Number(opts.sizeMb);
      if (!Number.isInteger(n) || n < 16 || n > 256) return fail('sizeMb must be an integer between 16 and 256.');
      clean.sizeMb = n;
    }
    return ok([clean]);
  },

  'progressWidget:update': (args) => {
    const p = args[0];
    if (!isPlainObject(p)) return fail('progressWidget payload must be a plain object.');
    const titleRes = validateString(p.title ?? 'Action Running', { allowEmpty: true, maxLength: 160, label: 'title' });
    if (!titleRes.valid) return titleRes;
    const curRes = validateString(p.currentName ?? '', { allowEmpty: true, maxLength: 200, label: 'currentName' });
    if (!curRes.valid) return curRes;
    const nextItems = [];
    if (Array.isArray(p.nextItems)) {
      for (let i = 0; i < Math.min(p.nextItems.length, 5); i++) {
        const s = validateString(String(p.nextItems[i] ?? ''), { allowEmpty: true, maxLength: 160, label: `nextItems[${i}]` });
        if (s.valid && s.value) nextItems.push(s.value);
      }
    }
    const total = Math.max(0, Math.min(5000, Math.round(Number(p.total) || 0)));
    const completed = Math.max(0, Math.min(total || 5000, Math.round(Number(p.completed) || 0)));
    const failed = Math.max(0, Math.min(5000, Math.round(Number(p.failed) || 0)));
    const queuedCount = Math.max(0, Math.min(5000, Math.round(Number(p.queuedCount) || 0)));
    const progressPct = Math.max(0, Math.min(100, Math.round(Number(p.progressPct) || 0)));
    const payload = {
      active: Boolean(p.active),
      minimized: Boolean(p.minimized),
      title: titleRes.value,
      currentName: curRes.value,
      total,
      completed,
      failed,
      queuedCount,
      progressPct,
      nextItems
    };
    if (p.downloadPct !== undefined && p.downloadPct !== null) {
      payload.downloadPct = Math.max(0, Math.min(100, Math.round(Number(p.downloadPct) || 0)));
    }
    if (p.installPct !== undefined && p.installPct !== null) {
      payload.installPct = Math.max(0, Math.min(100, Math.round(Number(p.installPct) || 0)));
    }
    if (p.installIndeterminate !== undefined) {
      payload.installIndeterminate = Boolean(p.installIndeterminate);
    }
    return ok([payload]);
  }
};

function validateChannelArgs(channel, args = []) {
  const validator = CHANNEL_VALIDATORS[channel];
  if (typeof validator !== 'function') {
    return fail(`No IPC validator registered for channel "${channel}".`);
  }
  return validator(Array.isArray(args) ? args : [args]);
}

function sanitizeIpcError(err) {
  const raw = err && typeof err === 'object' && typeof err.message === 'string'
    ? err.message
    : String(err || 'Unexpected IPC error.');
  return raw
    .split(/\r?\n/)[0]
    .replace(/[A-Za-z]:\\Users\\[^\\/\s]+/gi, 'C:\\Users\\<redacted>')
    .slice(0, 300) || 'Unexpected IPC error.';
}

function safeHandler(channel, handler) {
  return async (event, ...args) => {
    try {
      return await handler(event, ...args);
    } catch (err) {
      console.error(`[IPC Error] ${channel}:`, sanitizeIpcError(err));
      return {
        success: false,
        error: sanitizeIpcError(err)
      };
    }
  };
}

function guard(channel, handler) {
  return async (event, ...args) => {
    if (senderVerifier) {
      let senderOk = false;
      try {
        senderOk = Boolean(senderVerifier(event));
      } catch {
        senderOk = false;
      }
      if (!senderOk) {
        return {
          success: false,
          error: 'Unauthorized IPC sender.'
        };
      }
    }
    const validation = validateChannelArgs(channel, args);
    if (!validation.valid) {
      return {
        success: false,
        error: `Invalid IPC arguments: ${validation.error}`
      };
    }
    const normalizedArgs = Array.isArray(validation.value)
      ? validation.value
      : (validation.value === undefined ? args : [validation.value]);
    try {
      return await handler(event, ...normalizedArgs);
    } catch (err) {
      console.error(`[IPC Error] ${channel}:`, sanitizeIpcError(err));
      return {
        success: false,
        error: sanitizeIpcError(err)
      };
    }
  };
}

module.exports = {
  MAX_PID,
  MS_SETTINGS_ALLOWLIST,
  CHANNEL_VALIDATORS,
  setSenderVerifier,
  isPlainObject,
  validateString,
  validateBoolean,
  validatePid,
  validateIpAddress,
  validateWindowsPath,
  validateArray,
  validateChannelArgs,
  sanitizeIpcError,
  safeHandler,
  guard
};
