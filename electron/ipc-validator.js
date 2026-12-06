const net = require('net');

const MAX_PID = 4194304;
const CLEAN_TARGET_CATEGORIES = new Set(['general', 'system', 'browser']);
const CLEAN_TARGET_TYPES = new Set([
  'directory',
  'pattern_directory',
  'multi_path',
  'special_recycle_bin',
  'special_windows_logs',
  'special_clipboard',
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

function ok(value) {
  return { valid: true, value };
}

function fail(error) {
  return { valid: false, error };
}

function isPlainObject(val) {
  if (val === null || typeof val !== 'object' || Array.isArray(val)) return false;
  if (val instanceof RegExp || val instanceof Date) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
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
  if (target.pattern !== undefined && !(target.pattern instanceof RegExp)) {
    return fail('target.pattern must be a RegExp.');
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
        const psRes = validateString(item.psPath, {
          maxLength: 1024,
          pattern: LEFTOVER_REG_PATH_RE,
          label: 'psPath'
        });
        if (!psRes.valid) return psRes;
        if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(psRes.value)) {
          return fail('psPath must not contain parent traversal segments.');
        }
        if (item.kind !== 'KEY' && item.kind !== 'VALUE') {
          return fail('kind must be KEY or VALUE.');
        }
        if (item.valueName !== undefined) {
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
        const pRes = validateWindowsPath(item.path, { label: 'fileItem.path' });
        if (!pRes.valid) return pRes;
        return ok(item);
      },
      { maxLength: 2000, label: 'fileItems' }
    );
    if (!fileRes.valid) return fileRes;
  }

  return ok(payload);
}

const CHANNEL_VALIDATORS = {
  'tools:deleteFilePermanently': (args) => {
    return validateWindowsPath(args[0], { label: 'filePath' });
  },

  'cleaner:cleanTarget': (args) => {
    return validateCleanTarget(args[0]);
  },

  'tools:uninstallApplication': (args) => {
    const nameRes = validateString(args[0], { maxLength: 512, label: 'appName' });
    if (!nameRes.valid) return nameRes;
    const cmdRes = validateString(args[1], { maxLength: 2048, label: 'uninstallString' });
    if (!cmdRes.valid) return cmdRes;
    return ok(args);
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
    return validatePid(args[0], { allowZero: false, label: 'pid' });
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
    return ok(target);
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
    return ok(target);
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
    return validateString(args[0], { maxLength: 512, label: 'ledgerEntryId' });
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
    return validateString(args[0], {
      maxLength: 128,
      trim: false,
      pattern: WINGET_ID_RE,
      label: 'packageId'
    });
  },

  'tools:openExternalUrl': (args) => {
    return validateHttpOrHttpsUrl(args[0], 'url');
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
    return ok(strRes.value);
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
    return validateWindowsPath(args[0], { label: 'filePath' });
  },

  'updater:oneClickUpdate': (args) => {
    const opts = args[0];
    if (opts !== undefined && opts !== null) {
      if (!isPlainObject(opts)) return fail('options must be a plain object.');
    }
    return ok(args);
  },

  'cleaner:closeConflictingApps': (args) => {
    return validateArray(
      args[0],
      (name) => validateString(name, { maxLength: 128, label: 'processName' }),
      { maxLength: 64, label: 'processNames' }
    );
  },

  'network:restartAdapter': (args) => {
    return validateString(args[0], { maxLength: 128, label: 'adapterName' });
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
    if (desc === undefined || desc === null) return ok('');
    return validateString(desc, { allowEmpty: true, maxLength: 256, label: 'description' });
  },

  'optimizer:setGamingUltraMode': (args) => {
    return validateBoolean(args[0], { label: 'enable' });
  },

  'tools:closeApplicationProcesses': (args) => {
    return validateArray(
      args[0],
      (pid) => validatePid(pid, { allowZero: false, label: 'pid' }),
      { maxLength: 128, label: 'pids' }
    );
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
    return validateArray(
      args[0],
      (p) => validateWindowsPath(p, { label: 'path' }),
      { maxLength: 2000, label: 'paths' }
    );
  },

  'tools:showItemInFolder': (args) => {
    return validateWindowsPath(args[0], { allowUnc: false, label: 'filePath' });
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
    const boolKeys = [
      'showStatsOverlay', 'showTraySpeedWidget', 'closeToTray', 'runAtStartup',
      'startMinimized', 'enablePerAppBandwidth', 'hibernateWindowInTray',
      'autoCheckUpdatesWeekly', '_skipStartupSync'
    ];
    for (const k of boolKeys) {
      if (partial[k] !== undefined && typeof partial[k] !== 'boolean') {
        return fail(`${k} must be a boolean.`);
      }
    }
    const validCorners = new Set(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
    for (const ck of ['statsHudCorner', 'netHudCorner']) {
      if (partial[ck] !== undefined) {
        if (typeof partial[ck] !== 'string' || !validCorners.has(partial[ck])) {
          return fail(`${ck} must be one of top-left, top-right, bottom-left, bottom-right.`);
        }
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
    }
    if (partial.hudToggleHotkey !== undefined && typeof partial.hudToggleHotkey !== 'string') {
      return fail('hudToggleHotkey must be a string.');
    }
    for (const sk of ['theme', 'visualMode', 'lastUpdateCheckAt', 'lastNotifiedVersion', 'lastSeenAppVersion']) {
      if (partial[sk] !== undefined && typeof partial[sk] !== 'string') {
        return fail(`${sk} must be a string.`);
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
    return ok(args);
  }
};

function validateChannelArgs(channel, args = []) {
  const validator = CHANNEL_VALIDATORS[channel];
  if (typeof validator !== 'function') {
    return fail(`No IPC validator registered for channel "${channel}".`);
  }
  return validator(Array.isArray(args) ? args : [args]);
}

function guard(channel, handler) {
  return async (event, ...args) => {
    const validation = validateChannelArgs(channel, args);
    if (!validation.valid) {
      return {
        success: false,
        error: `Invalid IPC arguments: ${validation.error}`
      };
    }
    return await handler(event, ...args);
  };
}

module.exports = {
  MAX_PID,
  CHANNEL_VALIDATORS,
  isPlainObject,
  validateString,
  validateBoolean,
  validatePid,
  validateIpAddress,
  validateWindowsPath,
  validateArray,
  validateChannelArgs,
  guard
};
