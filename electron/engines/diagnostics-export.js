const fs = require('fs');
const os = require('os');
const path = require('path');
const appPaths = require('./app-paths');
const systemInfo = require('./system-info');
const rigProfile = require('./rig-profile');
const network = require('./network');
const dns = require('./dns');
const dnsVerifier = require('./dns-verifier');
const speedtest = require('./speedtest');
const optimizer = require('./optimizer');
const scheduler = require('./scheduler');
const configLedger = require('./config-ledger');
const crashLog = require('./crash-log');
const hardware = require('./hardware');
const engineUtils = require('./engine-utils');

const PKG_JSON_PATH = path.join(__dirname, '..', '..', 'package.json');
const TELEMETRY_SHA_PATH = path.join(__dirname, '..', 'native', 'sn_telemetry.sha256');

function readPackageVersion() {
  return engineUtils.readPackageVersionSafe(PKG_JSON_PATH);
}

function readTelemetryShaStatus() {
  try {
    if (!fs.existsSync(TELEMETRY_SHA_PATH)) return { present: false, valid64Hex: false };
    const digest = fs.readFileSync(TELEMETRY_SHA_PATH, 'utf8').trim();
    return {
      present: true,
      valid64Hex: /^[0-9a-f]{64}$/.test(digest)
    };
  } catch {
    return { present: false, valid64Hex: false };
  }
}

function redactMacAddress(value) {
  if (typeof value !== 'string') return value;
  return value.replace(
    /\b([0-9A-Fa-f]{2})([:-])([0-9A-Fa-f]{2})\2([0-9A-Fa-f]{2})\2([0-9A-Fa-f]{2})\2([0-9A-Fa-f]{2})\2([0-9A-Fa-f]{2})\b/g,
    (_m, o1, sep, o2, o3) => `${o1}${sep}${o2}${sep}${o3}${sep}XX${sep}XX${sep}XX`
  );
}

function redactNextDnsSecrets(text) {
  if (typeof text !== 'string') return text;
  let out = text;
  // Linked-IP secret update URLs (e.g. https://link-ip.nextdns.io/abc123/secretToken999)
  out = out.replace(/https?:\/\/link-ip\.nextdns\.io\/[^\s"'`<>)]+/gi, 'https://link-ip.nextdns.io/<REDACTED>');
  // Profile DoH URLs (e.g. https://dns.nextdns.io/abc123 or https://abc123.dns.nextdns.io)
  out = out.replace(
    /https?:\/\/(?:[a-z0-9-]+\.)?dns\.nextdns\.io\/(?!dns-query(?:[/?#\s"'`<>)]|$))[^\s"'`<>)]+/gi,
    'https://dns.nextdns.io/<REDACTED>'
  );
  out = out.replace(/\b([a-z0-9]{4,24})\.dns\.nextdns\.io\b/gi, '<REDACTED>.dns.nextdns.io');
  // IPv6 NextDNS profile-tagged addresses (2a07:a8c0::<profileId>)
  out = out.replace(/\b(2a07:a8c[01]::)[a-z0-9:]+\b/gi, '$1<REDACTED>');
  return out;
}

function redactWifiKeys(text) {
  if (typeof text !== 'string') return text;
  let out = text;
  out = out.replace(/<keyMaterial>[\s\S]*?<\/keyMaterial>/gi, '<keyMaterial><REDACTED_WIFI_KEY></keyMaterial>');
  out = out.replace(
    /((?:\b(?:Key\s*Content|Schlüsselinhalt|Contenu\s+de\s+la\s+clé|Contenido\s+de\s+la\s+clave|Conteúdo\s+da\s+chave|Contenuto\s+chiave|Содержимое\s+ключа|Zawartość\s+klucza|Sleutelinhoud|Anahtar\s+İçeriği))\s*[:=]\s*)([^\r\n"]+)/gi,
    '$1<REDACTED_WIFI_KEY>'
  );
  return out;
}

const WELL_KNOWN_DOH_HOSTS = new Set([
  'cloudflare-dns.com',
  'security.cloudflare-dns.com',
  'family.cloudflare-dns.com',
  'dns.google',
  'dns.quad9.net',
  'dns.adguard-dns.com',
  'doh.opendns.com',
  'freedns.controld.com',
  'dns.nextdns.io'
]);

function redactPrivateDohTokens(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/https?:\/\/([a-z0-9.-]+)(\/[^\s"'`<>)]+)/gi, (match, host, rest) => {
    const h = String(host || '').toLowerCase();
    if (WELL_KNOWN_DOH_HOSTS.has(h) || h === 'link-ip.nextdns.io') return match;
    if (/dns|doh|dns-query/i.test(h) || /\/dns-query\//i.test(rest)) {
      return match.replace(rest, '/<REDACTED_DOH_TOKEN>');
    }
    return match;
  });
}

function redactCredentialsAndTokens(text) {
  if (typeof text !== 'string') return text;
  let out = text;
  // URL userinfo (scheme://user:pass@host)
  out = out.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^@\s/"'<>:]+:[^@\s/"'<>]+)@/g, '$1<REDACTED>@');
  // Bearer tokens
  out = out.replace(/(\bBearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1<REDACTED>');
  // CLI flags (--token=, --api-key=, --password=, --secret=)
  out = out.replace(/(--(?:token|api[-_]?key|auth[-_]?token|password|secret)\s*[=:]\s*["']?)([^\s"'`<>]+)/gi, '$1<REDACTED>');
  // Key-value credentials (apiKey=, password=, access_token=, etc.)
  out = out.replace(
    /(\b(?:api[-_]?key|auth[-_]?token|access[-_]?token|refresh[-_]?token|client[-_]?secret|password|passphrase|pwd|secret)\s*[:=]\s*["']?)([^\s"'`,;&<>)]+)/gi,
    '$1<REDACTED>'
  );
  return out;
}

function redactEmails(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '<REDACTED_EMAIL>');
}

function redactHostname(text, extraHostnames = []) {
  if (typeof text !== 'string') return text;
  let out = text;
  const hosts = new Set();
  try {
    const h = os.hostname();
    if (h) hosts.add(h);
  } catch {}
  for (const raw of extraHostnames) {
    if (typeof raw === 'string' && raw.trim()) hosts.add(raw.trim());
  }
  for (const h of hosts) {
    if (h.length < 2 || h.toLowerCase() === 'localhost') continue;
    const escaped = h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`, 'gi'), '<REDACTED_HOST>');
  }
  return out;
}

function redactWindowsUsernames(text, extraUsernames = []) {
  if (typeof text !== 'string') return text;
  let out = text;
  // Windows drive Users paths: C:\Users\<name>\... or C:/Users/<name>/...
  out = out.replace(/([A-Za-z]:[\\/]+Users[\\/]+)([^\\/\r\n"']+)/gi, '$1<REDACTED>');
  // UNC Users paths: \\Host\Users\<name>\...
  out = out.replace(/(\\\\[^\\/\r\n"']+[\\/]+Users[\\/]+)([^\\/\r\n"']+)/gi, '$1<REDACTED>');
  // Unix-like /Users/<name>
  out = out.replace(/(\/Users\/)([^/\r\n"']+)/gi, '$1<REDACTED>');

  for (const rawName of extraUsernames) {
    const u = typeof rawName === 'string' ? rawName.trim() : '';
    if (u.length < 2) continue;
    const escaped = u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(\\\\Users\\\\)${escaped}\\b`, 'gi'), '$1<REDACTED>');
    out = out.replace(new RegExp(`(/Users/)${escaped}\\b`, 'gi'), '$1<REDACTED>');
    out = out.replace(new RegExp(`((?:USERNAME|USERPROFILE|User)\\s*[:=]\\s*["']?)${escaped}\\b`, 'gi'), '$1<REDACTED>');
  }
  return out;
}

function redactKnownPublicIps(text, knownPublicIps = []) {
  if (typeof text !== 'string') return text;
  let out = text;
  for (const rawIp of knownPublicIps) {
    const ip = typeof rawIp === 'string' ? rawIp.trim() : '';
    if (!ip || ip === 'Unknown' || ip === 'Unavailable' || ip === 'Offline / Unreachable') continue;
    const escaped = ip.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![0-9A-Za-z:.])${escaped}(?![0-9A-Za-z:.])`, 'g'), '<REDACTED>');
  }
  out = out.replace(/(\bip\s*=\s*)([^\s\r\n"'\\]+)/gi, '$1<REDACTED>');
  return out;
}

function sanitizeDiagnosticText(rawText, options = {}) {
  if (typeof rawText !== 'string') return '';
  const extraUsers = [];
  try {
    const u = os.userInfo()?.username;
    if (u) extraUsers.push(u);
  } catch {}
  if (Array.isArray(options.extraUsernames)) {
    extraUsers.push(...options.extraUsernames);
  }

  let out = rawText;
  out = redactWifiKeys(out);
  out = redactNextDnsSecrets(out);
  out = redactPrivateDohTokens(out);
  out = redactCredentialsAndTokens(out);
  out = redactEmails(out);
  out = redactWindowsUsernames(out, extraUsers);
  out = redactHostname(out, options.extraHostnames || []);
  out = redactMacAddress(out);
  if (!options.includePublicIp) {
    out = redactKnownPublicIps(out, options.knownPublicIps || []);
  }
  return out;
}

function sanitizeValue(value, options = {}, keyName = '') {
  if (value === null || value === undefined) return value;

  if (keyName) {
    if (/^(?:keyMaterial|wifiKey|password|passphrase|psk|preSharedKey|keyContent|secret|clientSecret|apiKey|api_key|accessToken|refreshToken|authToken|bearerToken|token|authorization|cookie|setCookie|privateKey|sessionId|pwd)$/i.test(keyName)) {
      return '<REDACTED_WIFI_KEY>';
    }
    if (/^(?:linkIpUrl|linkedIpUrl|nextdnsSecret|nextdnsLinkedIpUrl)$/i.test(keyName)) {
      return '<REDACTED_NEXTDNS_SECRET>';
    }
    if (/^(?:profileId|nextdnsProfile|nextdnsProfileId)$/i.test(keyName)) {
      return value ? '<REDACTED_NEXTDNS_ID>' : value;
    }
    if (/^(?:publicIp|clientIp|externalIp|srcIp|srcIP)$/i.test(keyName) && !options.includePublicIp) {
      return '<REDACTED>';
    }
    if (/^(?:username|userName|accountName)$/i.test(keyName)) {
      return '<REDACTED>';
    }
    if (/^(?:hostname|hostName|computerName|machineName)$/i.test(keyName)) {
      return '<REDACTED_HOST>';
    }
    if (/^(?:email|userEmail|emailAddress)$/i.test(keyName)) {
      return '<REDACTED_EMAIL>';
    }
    if (/^(?:mac|macAddress|bssid|physicalAddress)$/i.test(keyName) && typeof value === 'string') {
      return redactMacAddress(value);
    }
  }

  if (typeof value === 'string') {
    return sanitizeDiagnosticText(value, options);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, options));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      // Never include cooler or fan RPM fields
      if (/(?:cooler|fan|fanrpm|\brpm\b)/i.test(k)) continue;
      out[k] = sanitizeValue(v, options, k);
    }
    return out;
  }
  return value;
}

function collectKnownPublicIps({ adapters, publicIpData, lastLeakResult, speedtestHistory, extraPublicIps }) {
  const ips = new Set(Array.isArray(extraPublicIps) ? extraPublicIps : []);
  if (publicIpData?.ip) ips.add(String(publicIpData.ip));
  if (lastLeakResult?.publicIp) ips.add(String(lastLeakResult.publicIp));
  if (lastLeakResult?.cloudflareTrace?.ip) ips.add(String(lastLeakResult.cloudflareTrace.ip));
  if (Array.isArray(speedtestHistory)) {
    for (const st of speedtestHistory) {
      if (st?.publicIp) ips.add(String(st.publicIp));
      if (st?.ip) ips.add(String(st.ip));
    }
  }
  return [...ips].filter(Boolean);
}

function formatReportAsMarkdown(report) {
  const lines = [];
  lines.push(`# ${report.app.name} — Diagnostic Report`);
  lines.push('');
  lines.push(`- **Generated:** ${report.generatedAt}`);
  lines.push(`- **App Version:** v${report.app.version}`);
  lines.push(`- **Privilege Mode:** ${report.app.elevated ? 'Administrator (Elevated)' : 'Standard User'}`);
  lines.push(`- **OS:** ${report.app.platform} ${report.app.arch} (Release ${report.app.osRelease}, ${report.app.uptimeHours}h uptime)`);
  lines.push(`- **Public IP Included:** ${report.privacy.includePublicIp ? 'Yes (User Opt-In)' : 'No (Redacted)'}`);
  lines.push('');

  lines.push('## Anti-Cheat & Integrity Policy Compliance');
  lines.push(`- **100% User-Mode Only:** ${report.antiCheatPolicy.userModeOnly ? 'Verified' : 'Unknown'}`);
  lines.push(`- **Zero Kernel Drivers:** ${report.antiCheatPolicy.zeroKernelDrivers ? 'Yes' : 'No'}`);
  lines.push(`- **Zero Injection / Global Hooks:** ${report.antiCheatPolicy.zeroInjectionOrHooks ? 'Yes' : 'No'}`);
  lines.push(`- **Overlay Sandbox Isolation:** ${report.antiCheatPolicy.overlayIsolation ? 'Yes' : 'No'}`);
  lines.push(`- **Anti-Cheat Guard Enforced:** ${report.antiCheatPolicy.antiCheatGuardActive ? 'Yes' : 'No'}`);
  lines.push(`- **Telemetry Helper SHA-256 Stamp (64-char):** ${report.antiCheatPolicy.sha256VerifiedHelper ? 'Valid' : 'Missing/Invalid'}`);
  lines.push('');

  lines.push('## Hardware Rig Profile');
  const hw = report.hardware;
  lines.push(`- **Form Factor:** ${hw.chassis?.formFactor || 'Unknown'}${hw.power?.hasBattery ? ` (Battery: ${hw.power.onBattery ? 'Discharging' : 'Plugged In'}${hw.power.estimatedChargeRemaining !== null ? `, ${hw.power.estimatedChargeRemaining}%` : ''})` : ''}`);
  lines.push(`- **CPU:** ${hw.cpu?.name || 'Unknown'} (${hw.cpu?.cores || 0}C / ${hw.cpu?.logicalProcessors || 0}T, ${hw.cpu?.architecture || 'x64'})`);
  const gpus = Array.isArray(hw.gpus) && hw.gpus.length > 0
    ? hw.gpus.map(g => `${g.name} [${g.vendor}${g.isDiscrete ? ', Discrete' : g.isIntegrated ? ', Integrated' : ''}${g.driverVersion ? `, Driver ${g.driverVersion}` : ''}]`).join('; ')
    : 'Unknown';
  lines.push(`- **GPU(s):** ${gpus}`);
  lines.push(`- **Memory:** ${hw.ram?.totalGB || 0} GB ${hw.ram?.memoryType || ''} ${hw.ram?.speedMHz ? `@ ${hw.ram.speedMHz} MHz` : '(Speed N/A)'} (${hw.ram?.moduleCount || 0} DIMM(s))`);
  const storageSummary = Array.isArray(hw.storage) && hw.storage.length > 0
    ? hw.storage.map(d => `${d.friendlyName} (${d.mediaType}, ${d.busType}, ${d.sizeGB} GB)`).join('; ')
    : 'No physical disks reported';
  lines.push(`- **Storage:** ${storageSummary}`);
  lines.push(`- **Motherboard & BIOS:** ${hw.motherboard?.vendor || 'Unknown'} ${hw.motherboard?.product || ''} (BIOS ${hw.bios?.version || 'Unknown'}${hw.bios?.releaseDate ? `, ${hw.bios.releaseDate}` : ''})`);
  lines.push('');

  lines.push('## Network, DNS & Leak Audit');
  lines.push(`- **Public IP:** ${report.network.publicIp}`);
  if (Array.isArray(report.network.adapters) && report.network.adapters.length > 0) {
    for (const adp of report.network.adapters) {
      lines.push(`- **Active NIC (${adp.name}):** ${adp.interfaceDescription || 'Adapter'} | Link: ${adp.linkSpeed || 'Unknown'} | MAC: ${adp.macAddress || 'N/A'} | DNS IPv4: ${(adp.dnsIpv4 || []).join(', ') || 'Auto'}`);
    }
  } else {
    lines.push('- **Active NIC:** None detected');
  }
  const cd = report.network.currentDns || {};
  lines.push(`- **Active DNS Profile:** ${cd.presetName || 'Unknown'} (${cd.isDhcp ? 'DHCP' : 'Static'})${cd.dohActive ? ` | DoH Active (${cd.dohTemplate || 'Configured'})` : ' | DoH Inactive'}`);
  if (report.network.lastLeakAudit) {
    const lk = report.network.lastLeakAudit;
    lines.push(`- **Last DNS Leak Verdict:** ${lk.leakVerdict || 'Unknown'} (${lk.protocolName || 'N/A'}) at ${lk.timestamp || 'Unknown'}`);
  } else {
    lines.push('- **Last DNS Leak Verdict:** Not run yet');
  }
  lines.push('');

  lines.push('## Recent Speedtests (Last 5)');
  if (Array.isArray(report.speedtests) && report.speedtests.length > 0) {
    for (const st of report.speedtests) {
      lines.push(`- **${st.timestamp || st.date || 'Run'}:** ${st.providerName || st.provider || 'Endpoint'} — ↓ ${st.downloadMbps ?? st.downMbps ?? 0} Mbps | ↑ ${st.uploadMbps ?? st.upMbps ?? 0} Mbps | Ping ${st.pingMs ?? 0} ms`);
    }
  } else {
    lines.push('- No speedtests recorded yet.');
  }
  lines.push('');

  lines.push('## Applied Tweaks & Gaming Ultra Mode');
  lines.push(`- **Gaming Ultra Mode:** ${report.optimizations.gamingUltra.active ? 'ENGAGED' : 'Standby'} (${report.optimizations.gamingUltra.powerScheme || 'Balanced'})`);
  lines.push(`- **Applied Debloater Tweaks (${report.optimizations.appliedTweaksCount}/${report.optimizations.totalTweaksCount}):** ${report.optimizations.appliedTweaks.length > 0 ? report.optimizations.appliedTweaks.map(t => t.name || t.id).join(', ') : 'None'}`);
  lines.push('');

  lines.push('## Startup, Scheduler & Config Ledger');
  lines.push(`- **Startup Programs Count:** ${report.maintenance.startupCount}`);
  lines.push(`- **Maintenance Scheduler:** ${report.maintenance.scheduler.exists ? `${report.maintenance.scheduler.state || 'Registered'} (${report.maintenance.scheduler.frequency || 'daily'}${report.maintenance.scheduler.time ? ` @ ${report.maintenance.scheduler.time}` : ''}, RunLevel ${report.maintenance.scheduler.runLevel || 'Limited'})` : 'Not Scheduled'}`);
  lines.push(`- **Config Ledger Counts:** ${report.maintenance.ledger.activeCount} active / ${report.maintenance.ledger.totalCount} total (${report.maintenance.ledger.reversibleActiveCount} reversible, ${report.maintenance.ledger.revertedCount} reverted)`);
  if (report.crashLog) {
    lines.push('');
    lines.push('## Offline Crash Log Summary');
    lines.push(`- **Recorded Events:** ${report.crashLog.totalCount}`);
    lines.push(`- **Last Crash Event:** ${report.crashLog.lastCrashAt || 'None'}`);
    if (Array.isArray(report.crashLog.recentEvents) && report.crashLog.recentEvents.length > 0) {
      for (const ev of report.crashLog.recentEvents.slice(0, 5)) {
        lines.push(`- **${ev.timestamp} [${ev.source}]:** ${ev.message || ev.reason || 'Recorded event'}${ev.exitCode !== null ? ` (exit ${ev.exitCode})` : ''}`);
      }
    }
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Generates a rig-enriched, privacy-redacted diagnostic report in Markdown or JSON format.
 */
async function generateDiagnosticReport(options = {}) {
  const format = options.format === 'json' ? 'json' : 'markdown';
  const includePublicIp = Boolean(options.includePublicIp);
  const userDataPath = typeof options.userDataPath === 'string' && options.userDataPath.trim()
    ? options.userDataPath.trim()
    : appPaths.getCanonicalUserDataDir();

  const [
    elevated,
    sysStats,
    rig,
    adapters,
    publicIpRes,
    tweaks,
    gamingUltra,
    startupPrograms,
    schedulerStatus
  ] = await Promise.all([
    options.isAdmin !== undefined ? Promise.resolve(Boolean(options.isAdmin)) : systemInfo.checkIsAdmin().catch(() => false),
    options.sysStatsData ? Promise.resolve(options.sysStatsData) : systemInfo.getSystemStats().catch(() => ({})),
    options.rigProfileData ? Promise.resolve(options.rigProfileData) : rigProfile.getRigProfile().catch(() => null),
    options.adaptersData ? Promise.resolve(options.adaptersData) : network.getNetworkAdapters().catch(() => []),
    includePublicIp
      ? (options.publicIpData ? Promise.resolve(options.publicIpData) : network.getPublicIp().catch(() => ({ ip: 'Unavailable' })))
      : Promise.resolve(options.publicIpData || null),
    options.tweaksData ? Promise.resolve(options.tweaksData) : optimizer.getDebloaterTweaks().catch(() => []),
    options.gamingStatusData ? Promise.resolve(options.gamingStatusData) : optimizer.getGamingUltraModeStatus().catch(() => ({ active: false })),
    options.startupItemsData ? Promise.resolve(options.startupItemsData) : optimizer.getStartupPrograms().catch(() => []),
    options.schedulerStatusData ? Promise.resolve(options.schedulerStatusData) : scheduler.getScheduledTaskStatus().catch(() => ({ exists: false }))
  ]);

  const primaryAdapterName = Array.isArray(adapters) && adapters[0]?.Name ? adapters[0].Name : '';
  const currentDns = options.currentDnsData
    ? options.currentDnsData
    : (primaryAdapterName ? await dns.getCurrentDns(primaryAdapterName, userDataPath).catch(() => null) : null);

  const lastLeakAudit = options.lastLeakResult !== undefined
    ? options.lastLeakResult
    : dnsVerifier.getLastDnsLeakAudit(userDataPath);

  const customProfiles = Array.isArray(options.customProfiles)
    ? options.customProfiles
    : dns.loadCustomProfiles(userDataPath);

  const speedtestHistory = Array.isArray(options.speedtestHistory)
    ? options.speedtestHistory.slice(0, 5)
    : speedtest.getSpeedtestHistory(userDataPath).slice(0, 5);

  const ledger = options.ledgerData
    ? options.ledgerData
    : configLedger.getSuiteConfigLedger(userDataPath);

  const crashLogData = options.crashLogData
    ? options.crashLogData
    : crashLog.getCrashLog({ userDataPath, limit: 10 });

  const knownPublicIps = collectKnownPublicIps({
    adapters,
    publicIpData: publicIpRes,
    lastLeakResult: lastLeakAudit,
    speedtestHistory,
    extraPublicIps: options.extraPublicIps
  });

  const sanitizeOpts = {
    includePublicIp,
    knownPublicIps,
    extraUsernames: Array.isArray(options.extraUsernames) ? options.extraUsernames : []
  };

  const shaStatus = readTelemetryShaStatus();
  const hwLatest = options.hardwareLatest || hardware.getLatest();
  const safeAdapters = (Array.isArray(adapters) ? adapters : []).map(a => ({
    name: a.Name || a.name || 'Adapter',
    interfaceDescription: a.InterfaceDescription || a.interfaceDescription || '',
    status: a.Status || a.status || 'Up',
    macAddress: redactMacAddress(a.MacAddress || a.macAddress || ''),
    linkSpeed: a.LinkSpeed || a.linkSpeed || '',
    dnsIpv4: Array.isArray(a.DnsIPv4) ? a.DnsIPv4 : (Array.isArray(a.dnsIpv4) ? a.dnsIpv4 : []),
    dnsIpv6: Array.isArray(a.DnsIPv6) ? a.DnsIPv6 : (Array.isArray(a.dnsIpv6) ? a.dnsIpv6 : [])
  }));

  const safeTweaks = (Array.isArray(tweaks) ? tweaks : []);
  const appliedTweaks = safeTweaks.filter(t => Boolean(t?.isApplied)).map(t => ({
    id: t.id,
    name: t.name,
    category: t.category || 'System'
  }));

  const rawReport = {
    generatedAt: options.generatedAt || new Date().toISOString(),
    privacy: {
      sanitized: true,
      includePublicIp,
      redactionsApplied: [
        'wifiKeys',
        'nextdnsSecrets',
        'windowsUsernames',
        'macLast3Octets',
        ...(includePublicIp ? [] : ['publicIp'])
      ]
    },
    app: {
      name: "SkullNeel's PC Suite",
      version: options.appVersion || readPackageVersion(),
      elevated: Boolean(elevated),
      platform: sysStats?.platform || os.platform(),
      arch: sysStats?.arch || os.arch(),
      osRelease: sysStats?.osRelease || os.release(),
      uptimeHours: sysStats?.uptimeHours || (os.uptime() / 3600).toFixed(1)
    },
    antiCheatPolicy: (() => {
      const policyDocPath = path.join(__dirname, '..', '..', 'ANTI_CHEAT_POLICY.md');
      const policyDocPresent = fs.existsSync(policyDocPath);
      let guardActive = false;
      try {
        const acg = require('./anticheat-guard');
        guardActive = typeof acg.isProtectedProcessName === 'function' && typeof acg.isProtectedPath === 'function';
      } catch {}
      const driverFree = hwLatest ? hwLatest.driverFree !== false : null;
      return {
        policyDocument: policyDocPresent ? 'ANTI_CHEAT_POLICY.md' : null,
        userModeOnly: Boolean(driverFree !== false && guardActive),
        zeroKernelDrivers: driverFree !== false,
        zeroInjectionOrHooks: Boolean(policyDocPresent && guardActive),
        overlayIsolation: Boolean(policyDocPresent),
        antiCheatGuardActive: guardActive,
        driverFreeTelemetry: driverFree !== false,
        sha256VerifiedHelper: shaStatus.valid64Hex,
        etwStatus: hwLatest?.etwStatus ?? -1
      };
    })(),
    hardware: rig || {
      cpu: { name: sysStats?.cpuModel || 'Unknown CPU', cores: 0, logicalProcessors: sysStats?.cpuCores || 0, architecture: os.arch() },
      ram: { totalGB: Number(sysStats?.totalMemGB) || 0, speedMHz: null, memoryType: 'Unknown', moduleCount: 0 },
      gpus: [],
      storage: [],
      chassis: { isLaptop: false, formFactor: 'Unknown' },
      power: { hasBattery: false, onBattery: false, estimatedChargeRemaining: null },
      motherboard: { manufacturer: 'Unknown', product: 'Unknown', vendor: 'Unknown' },
      bios: { version: 'Unknown', releaseDate: null }
    },
    network: {
      publicIp: includePublicIp ? (publicIpRes?.ip || 'Unavailable') : '<REDACTED>',
      adapters: safeAdapters,
      currentDns: currentDns ? {
        presetName: currentDns.presetName || 'Unknown',
        currentPreset: currentDns.currentPreset || 'unknown',
        isDhcp: Boolean(currentDns.isDhcp),
        dohActive: Boolean(currentDns.dohActive),
        dohTemplate: currentDns.dohTemplate || null,
        ipv4: Array.isArray(currentDns.ipv4) ? currentDns.ipv4 : [],
        ipv6: Array.isArray(currentDns.ipv6) ? currentDns.ipv6 : []
      } : null,
      customProfilesCount: Array.isArray(customProfiles) ? customProfiles.length : 0,
      customProfilesSummary: (Array.isArray(customProfiles) ? customProfiles : []).map(cp => ({
        name: cp.name || 'Custom Profile',
        provider: cp.provider || 'Custom',
        doh: cp.doh || '',
        hasLinkedIpUrl: Boolean(cp.linkIpUrl)
      })),
      lastLeakAudit: lastLeakAudit || null
    },
    speedtests: speedtestHistory.map(st => ({
      timestamp: st.timestamp || st.testedAt || st.date || '',
      providerName: st.providerName || st.provider || st.serverName || 'Endpoint',
      downloadMbps: st.downloadMbps ?? st.downMbps ?? 0,
      uploadMbps: st.uploadMbps ?? st.upMbps ?? 0,
      pingMs: st.pingMs ?? 0,
      jitterMs: st.jitterMs ?? null,
      packetLoss: st.packetLoss ?? null,
      ...(includePublicIp && st.publicIp ? { publicIp: st.publicIp } : {})
    })),
    optimizations: {
      gamingUltra: {
        active: Boolean(gamingUltra?.active),
        powerScheme: gamingUltra?.powerScheme || 'Balanced'
      },
      appliedTweaksCount: appliedTweaks.length,
      totalTweaksCount: safeTweaks.length,
      appliedTweaks
    },
    maintenance: {
      startupCount: Array.isArray(startupPrograms) ? startupPrograms.length : 0,
      startupSamplePaths: (Array.isArray(startupPrograms) ? startupPrograms : []).slice(0, 10).map(s => ({
        name: s.Name || s.name || '',
        location: s.Location || s.location || '',
        command: s.Command || s.command || ''
      })),
      scheduler: {
        exists: Boolean(schedulerStatus?.exists),
        state: schedulerStatus?.state || 'Not Configured',
        frequency: schedulerStatus?.frequency || null,
        time: schedulerStatus?.time || null,
        runLevel: schedulerStatus?.runLevel || null,
        actionExecute: schedulerStatus?.actionExecute || '',
        actionArguments: schedulerStatus?.actionArguments || ''
      },
      ledger: {
        totalCount: Number(ledger?.totalCount) || 0,
        activeCount: Number(ledger?.activeCount) || 0,
        reversibleActiveCount: Number(ledger?.reversibleActiveCount) || 0,
        revertedCount: Number(ledger?.revertedCount) || 0
      },
      recentDiagnosticLogs: engineUtils.createSuiteLogger({ userDataPath }).readRecent(40)
    },
    crashLog: {
      totalCount: Number(crashLogData?.summary?.totalCount ?? crashLogData?.totalCount) || 0,
      bySource: (crashLogData?.summary?.bySource && typeof crashLogData.summary.bySource === 'object') ? crashLogData.summary.bySource : {},
      lastCrashAt: crashLogData?.summary?.lastCrashAt || null,
      recentEvents: Array.isArray(crashLogData?.entries) ? crashLogData.entries.slice(0, 10) : []
    },
    // Optional diagnostic extra text (e.g. from test fixtures) is also sanitized if supplied
    ...(options.extraDiagnosticContext ? { notes: options.extraDiagnosticContext } : {})
  };

  const sanitizedReport = sanitizeValue(rawReport, sanitizeOpts);
  const content = format === 'json'
    ? JSON.stringify(sanitizedReport, null, 2)
    : sanitizeDiagnosticText(formatReportAsMarkdown(sanitizedReport), sanitizeOpts);

  return {
    success: true,
    format,
    includePublicIp,
    generatedAt: sanitizedReport.generatedAt,
    report: sanitizedReport,
    content
  };
}

/**
 * Filters a cleaner dry-run preview list to items at or above `thresholdBytes` (default 50 MB),
 * sorted largest-first so users can inspect large deletions before confirming.
 */
function filterLargeCleanerDryRunItems(items, thresholdBytes = 50 * 1024 * 1024) {
  const threshold = Number.isFinite(Number(thresholdBytes)) && Number(thresholdBytes) >= 0
    ? Number(thresholdBytes)
    : 50 * 1024 * 1024;
  const list = Array.isArray(items) ? items : [];
  const matched = list
    .filter(item => item && typeof item === 'object')
    .map(item => ({
      path: String(item.path || ''),
      sizeBytes: Math.max(0, Number(item.sizeBytes ?? item.size ?? 0) || 0),
      category: String(item.category || item.targetId || 'cleanup'),
      isSymlink: Boolean(item.isSymlink)
    }))
    .filter(item => item.sizeBytes >= threshold)
    .sort((a, b) => b.sizeBytes - a.sizeBytes);
  const totalBytes = matched.reduce((sum, item) => sum + item.sizeBytes, 0);
  return {
    thresholdBytes: threshold,
    totalCount: matched.length,
    totalBytes,
    items: matched
  };
}

/**
 * Formats an exportable, privacy-redacted uninstaller leftover preview report before deletion.
 */
function formatUninstallerLeftoverReport(appName, leftovers = [], options = {}) {
  const format = options.format === 'json' ? 'json' : 'markdown';
  const sanitizeOpts = {
    includePublicIp: false,
    extraUsernames: Array.isArray(options.extraUsernames) ? options.extraUsernames : []
  };
  const safeAppName = sanitizeDiagnosticText(String(appName || 'Application'), sanitizeOpts);
  const items = (Array.isArray(leftovers) ? leftovers : [])
    .filter(x => x && typeof x === 'object')
    .map(x => ({
      type: String(x.type || x.kind || 'file').toUpperCase(),
      path: sanitizeDiagnosticText(String(x.path || x.target || ''), sanitizeOpts),
      risk: String(x.risk || x.confidence || 'normal'),
      sizeBytes: Math.max(0, Number(x.sizeBytes ?? x.size ?? 0) || 0)
    }));

  const payload = {
    generatedAt: options.generatedAt || new Date().toISOString(),
    appName: safeAppName,
    totalCount: items.length,
    totalBytes: items.reduce((sum, i) => sum + i.sizeBytes, 0),
    items
  };

  if (format === 'json') {
    return {
      success: true,
      format: 'json',
      report: payload,
      content: JSON.stringify(payload, null, 2)
    };
  }

  const lines = [
    `# Uninstaller Leftover Preview — ${safeAppName}`,
    '',
    `- **Generated:** ${payload.generatedAt}`,
    `- **Items Found:** ${payload.totalCount}`,
    `- **Estimated Size:** ${(payload.totalBytes / (1024 * 1024)).toFixed(2)} MB`,
    ''
  ];
  if (items.length === 0) {
    lines.push('No leftover files, registry keys, or tasks detected.');
  } else {
    for (const item of items) {
      const sizeStr = item.sizeBytes > 0 ? ` (${(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB)` : '';
      lines.push(`- **[${item.type}]** \`${item.path}\`${sizeStr} — risk: ${item.risk}`);
    }
  }
  return {
    success: true,
    format: 'markdown',
    report: payload,
    content: `${lines.join('\n')}\n`
  };
}

module.exports = {
  redactMacAddress,
  redactNextDnsSecrets,
  redactWifiKeys,
  redactWindowsUsernames,
  sanitizeDiagnosticText,
  sanitizeValue,
  formatReportAsMarkdown,
  generateDiagnosticReport,
  filterLargeCleanerDryRunItems,
  formatUninstallerLeftoverReport
};
