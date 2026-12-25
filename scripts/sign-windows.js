const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const DEFAULT_CERTUM_TIMESTAMP_URL = 'https://time.certum.pl';
const DEFAULT_DIGICERT_TIMESTAMP_URL = 'https://timestamp.digicert.com';
const DEFAULT_AZURE_TIMESTAMP_URL = 'https://timestamp.acs.microsoft.com';
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const signedInThisRun = new Set();

function computeSha256Hex(filePath) {
  const buf = fs.readFileSync(path.resolve(filePath));
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function resolveSigningConfig(env = process.env, configuration = null) {
  const azureEndpoint = String(env.AZURE_TRUSTED_SIGNING_ENDPOINT || '').trim();
  const azureAccount = String(env.AZURE_TRUSTED_SIGNING_ACCOUNT || '').trim();
  const azureProfile = String(env.AZURE_TRUSTED_SIGNING_CERT_PROFILE || '').trim();
  const azureDlib = String(env.AZURE_TRUSTED_SIGNING_DLIB || '').trim();
  const sha1 = String(env.WIN_CERT_SHA1 || '').trim().replace(/^0x/i, '').replace(/\s+/g, '');
  const cscLinkFromConfig = configuration?.cscInfo?.file ? String(configuration.cscInfo.file).trim() : '';
  const cscLink = cscLinkFromConfig || String(env.WIN_CSC_LINK || env.CSC_LINK || '').trim();
  const cscPassword = String(
    configuration?.cscInfo?.password ??
    env.WIN_CSC_KEY_PASSWORD ??
    env.CSC_KEY_PASSWORD ??
    ''
  );
  const customTimestamp = String(env.WIN_TIMESTAMP_URL || env.RFC3161_TIMESTAMP || '').trim();

  if (azureEndpoint && azureAccount && azureProfile) {
    return {
      enabled: true,
      mode: 'azure-trusted-signing',
      azureEndpoint,
      azureAccount,
      azureProfile,
      azureDlib: azureDlib || 'Azure.CodeSigning.Dlib.dll',
      timestampUrl: customTimestamp || DEFAULT_AZURE_TIMESTAMP_URL
    };
  }

  if (sha1) {
    return {
      enabled: true,
      mode: 'sha1',
      sha1,
      timestampUrl: customTimestamp || DEFAULT_CERTUM_TIMESTAMP_URL,
      machineStore: env.WIN_CERT_MACHINE_STORE === 'true'
    };
  }

  if (cscLink) {
    return {
      enabled: true,
      mode: 'pfx',
      cscLink,
      cscPassword,
      timestampUrl: customTimestamp || DEFAULT_DIGICERT_TIMESTAMP_URL
    };
  }

  return {
    enabled: false,
    mode: 'unsigned',
    timestampUrl: customTimestamp || DEFAULT_DIGICERT_TIMESTAMP_URL
  };
}

function findSignTool(env = process.env) {
  const explicit = String(env.SIGNTOOL_PATH || '').trim();
  if (explicit && fs.existsSync(explicit)) {
    return path.resolve(explicit);
  }

  const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const kitsBinRoot = path.join(pf86, 'Windows Kits', '10', 'bin');
  if (fs.existsSync(kitsBinRoot)) {
    try {
      const versions = fs
        .readdirSync(kitsBinRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const ver of versions) {
        for (const archDir of ['x64', 'x86']) {
          const cand = path.join(kitsBinRoot, ver, archDir, 'signtool.exe');
          if (fs.existsSync(cand)) return cand;
        }
      }
    } catch {}
  }

  const staticCandidates = [
    path.join(pf86, 'Windows Kits', '10', 'App Certification Kit', 'signtool.exe'),
    path.join(pf86, 'Windows Kits', '8.1', 'bin', 'x64', 'signtool.exe')
  ];
  for (const cand of staticCandidates) {
    if (fs.existsSync(cand)) return cand;
  }

  const localCacheRoot = path.join(
    env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'electron-builder',
    'Cache',
    'winCodeSign'
  );
  if (fs.existsSync(localCacheRoot)) {
    try {
      for (const entry of fs.readdirSync(localCacheRoot)) {
        const cand = path.join(localCacheRoot, entry, 'windows-10', 'x64', 'signtool.exe');
        if (fs.existsSync(cand)) return cand;
      }
    } catch {}
  }

  return null;
}

function resolvePfxInput(cscLink) {
  const raw = String(cscLink || '').trim();
  if (!raw) return { pfxPath: '', cleanupDir: null };

  if (/^file:\/\//i.test(raw)) {
    try {
      const { fileURLToPath } = require('url');
      return { pfxPath: fileURLToPath(raw), cleanupDir: null };
    } catch {}
  }

  if (fs.existsSync(raw)) {
    return { pfxPath: path.resolve(raw), cleanupDir: null };
  }

  // Treat non-path CSC_LINK values (e.g. CI secret) as base64-encoded PFX payload
  const base64Clean = raw.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(base64Clean) || base64Clean.length < 32) {
    throw new Error('CSC_LINK does not point to an existing .pfx file and is not a valid base64 certificate.');
  }

  const cleanupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-csc-'));
  const pfxPath = path.join(cleanupDir, 'cert.pfx');
  fs.writeFileSync(pfxPath, Buffer.from(base64Clean, 'base64'), { mode: 0o600 });
  return { pfxPath, cleanupDir };
}

function buildSignToolArgs(filePath, signingConfig, options = {}) {
  const args = [
    'sign',
    '/fd', 'SHA256',
    '/tr', signingConfig.timestampUrl,
    '/td', 'SHA256'
  ];

  const desc = options.name || "SkullNeel's PC Suite";
  if (desc) args.push('/d', String(desc));
  if (options.site) args.push('/du', String(options.site));

  if (signingConfig.mode === 'azure-trusted-signing') {
    args.push('/dlib', signingConfig.azureDlib);
    args.push('/dmdf', options.azureMetadataPath || 'metadata.json');
  } else if (signingConfig.mode === 'sha1') {
    if (signingConfig.machineStore) args.push('/sm');
    args.push('/sha1', signingConfig.sha1);
  } else if (signingConfig.mode === 'pfx') {
    const pfxPath = options.pfxPath || signingConfig.cscLink;
    args.push('/f', pfxPath);
    if (signingConfig.cscPassword) {
      args.push('/p', signingConfig.cscPassword);
    }
  } else {
    throw new Error(`Unsupported signing mode: ${signingConfig.mode}`);
  }

  args.push(path.resolve(filePath));
  return args;
}

function defaultExecFile(bin, args) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { windowsHide: true, timeout: 120000 }, (err, stdout, stderr) => {
      if (err) {
        const msg = [stderr, stdout, err.message].filter(Boolean).join(' | ').trim();
        return reject(new Error(`signtool failed (${err.code ?? 1}): ${msg}`));
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

async function signBinary(filePath, signingConfig, deps = {}) {
  const resolvedTarget = path.resolve(filePath);
  if (!fs.existsSync(resolvedTarget)) {
    throw new Error(`Cannot sign missing binary: ${resolvedTarget}`);
  }

  const execFileFn = typeof deps.execFileFn === 'function' ? deps.execFileFn : defaultExecFile;
  const signtoolPath = deps.signtoolPath || findSignTool(deps.env || process.env);
  if (!signtoolPath) {
    throw new Error('signtool.exe not found. Install Windows SDK Signing Tools or set SIGNTOOL_PATH.');
  }

  let cleanupDir = null;
  try {
    let pfxPath = '';
    let azureMetadataPath = '';
    if (signingConfig.mode === 'pfx') {
      const resolved = resolvePfxInput(signingConfig.cscLink);
      pfxPath = resolved.pfxPath;
      cleanupDir = resolved.cleanupDir;
    } else if (signingConfig.mode === 'azure-trusted-signing') {
      cleanupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-ats-'));
      azureMetadataPath = path.join(cleanupDir, 'metadata.json');
      fs.writeFileSync(azureMetadataPath, JSON.stringify({
        Endpoint: signingConfig.azureEndpoint,
        CodeSigningAccountName: signingConfig.azureAccount,
        CertificateProfileName: signingConfig.azureProfile
      }, null, 2), { mode: 0o600 });
    }

    const args = buildSignToolArgs(resolvedTarget, signingConfig, {
      name: deps.name,
      site: deps.site,
      pfxPath,
      azureMetadataPath
    });

    await execFileFn(signtoolPath, args);
    signedInThisRun.add(resolvedTarget);
    return { signed: true, filePath: resolvedTarget, args };
  } finally {
    if (cleanupDir) {
      try {
        fs.rmSync(cleanupDir, { recursive: true, force: true });
      } catch {}
    }
  }
}

function syncTelemetrySha256(exePath, shaPath) {
  const resolvedExe = path.resolve(exePath);
  const resolvedSha = path.resolve(shaPath);
  const digest = computeSha256Hex(resolvedExe);
  if (!SHA256_HEX_RE.test(digest)) {
    throw new Error(`Computed invalid SHA-256 digest: ${digest}`);
  }
  fs.writeFileSync(resolvedSha, digest, 'utf8');
  return digest;
}

exports.afterPack = async function afterPack(context, deps = {}) {
  if (!context || !context.appOutDir) {
    return { signed: false, skipped: true, reason: 'missing-appOutDir' };
  }
  if (context.electronPlatformName && context.electronPlatformName !== 'win32') {
    return { signed: false, skipped: true, reason: 'non-win32' };
  }

  const nativeDir = path.join(context.appOutDir, 'resources', 'app.asar.unpacked', 'electron', 'native');
  const telemetryExe = path.join(nativeDir, 'sn_telemetry.exe');
  const telemetrySha = path.join(nativeDir, 'sn_telemetry.sha256');

  if (!fs.existsSync(telemetryExe)) {
    throw new Error(`afterPack expected unpacked sn_telemetry.exe at: ${telemetryExe}`);
  }

  const env = deps.env || process.env;
  const cfg = resolveSigningConfig(env, null);
  if (!cfg.enabled) {
    console.log('[sign-windows] afterPack: unsigned build (no WIN_CERT_SHA1 or CSC_LINK); skipping sn_telemetry.exe signing.');
    return { signed: false, skipped: true, exePath: telemetryExe, shaPath: telemetrySha };
  }

  if (typeof deps.signBinaryFn === 'function') {
    await deps.signBinaryFn(telemetryExe, cfg);
    signedInThisRun.add(path.resolve(telemetryExe));
  } else {
    await signBinary(telemetryExe, cfg, { ...deps, name: "SkullNeel's PC Suite Telemetry Helper" });
  }

  const postSignSha = syncTelemetrySha256(telemetryExe, telemetrySha);
  console.log(`[sign-windows] afterPack: signed sn_telemetry.exe and synced post-sign SHA-256 (${postSignSha}).`);

  return {
    signed: true,
    skipped: false,
    exePath: telemetryExe,
    shaPath: telemetrySha,
    sha256: postSignSha
  };
};

exports.sign = async function sign(configuration, _packager, deps = {}) {
  const targetPath = configuration && configuration.path ? path.resolve(configuration.path) : '';
  if (!targetPath) {
    return { signed: false, skipped: true, reason: 'missing-path' };
  }

  const env = deps.env || process.env;
  const cfg = resolveSigningConfig(env, configuration);
  if (!cfg.enabled) {
    console.log(`[sign-windows] Unsigned build; skipping signing for ${path.basename(targetPath)}.`);
    return { signed: false, skipped: true, filePath: targetPath };
  }

  const isTelemetryHelper = path.basename(targetPath).toLowerCase() === 'sn_telemetry.exe';
  if (isTelemetryHelper && signedInThisRun.has(targetPath)) {
    const siblingSha = path.join(path.dirname(targetPath), 'sn_telemetry.sha256');
    if (fs.existsSync(siblingSha)) {
      syncTelemetrySha256(targetPath, siblingSha);
    }
    console.log(`[sign-windows] sn_telemetry.exe already signed in afterPack; preserving post-sign signature.`);
    return { signed: true, skipped: false, alreadySigned: true, filePath: targetPath };
  }

  await signBinary(targetPath, cfg, {
    ...deps,
    name: configuration.name || "SkullNeel's PC Suite",
    site: configuration.site
  });

  if (isTelemetryHelper) {
    const siblingSha = path.join(path.dirname(targetPath), 'sn_telemetry.sha256');
    const postSignSha = syncTelemetrySha256(targetPath, siblingSha);
    return { signed: true, skipped: false, filePath: targetPath, sha256: postSignSha };
  }

  return { signed: true, skipped: false, filePath: targetPath };
};

exports.resolveSigningConfig = resolveSigningConfig;
exports.findSignTool = findSignTool;
exports.buildSignToolArgs = buildSignToolArgs;
exports.computeSha256Hex = computeSha256Hex;
exports.syncTelemetrySha256 = syncTelemetrySha256;
exports.signBinary = signBinary;
exports._signedInThisRun = signedInThisRun;
