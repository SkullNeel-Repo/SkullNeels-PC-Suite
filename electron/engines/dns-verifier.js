const fs = require('fs');
const path = require('path');
const https = require('https');
const dns = require('dns');
const crypto = require('crypto');
const net = require('net');
const { runPowerShell, escapePsSingle, classifyIpScope, isPrivateOrRestrictedHost, safeStr, safeStrArray } = require('./system-info');
const { parseLastJsonPayload, writeJsonAtomicSync, readJsonResilientSync, readPackageVersionSafe } = require('./engine-utils');
const { loadCustomProfiles } = require('./dns');
const appPaths = require('./app-paths');

const KNOWN_DNS_ASNS = {
  AS13335: { providerId: 'cloudflare', providerName: 'Cloudflare' },
  AS15169: { providerId: 'google', providerName: 'Google Public DNS' },
  AS19281: { providerId: 'quad9', providerName: 'Quad9' },
  AS34939: { providerId: 'nextdns', providerName: 'NextDNS' },
  AS205157: { providerId: 'adguard', providerName: 'AdGuard DNS' },
  AS212904: { providerId: 'adguard', providerName: 'AdGuard DNS' },
  AS36692: { providerId: 'opendns', providerName: 'OpenDNS' },
  AS398324: { providerId: 'controld', providerName: 'Control D' }
};

const PROVIDER_LABELS = {
  cloudflare: 'Cloudflare',
  google: 'Google Public DNS',
  quad9: 'Quad9',
  nextdns: 'NextDNS',
  adguard: 'AdGuard DNS',
  opendns: 'OpenDNS',
  controld: 'Control D',
  custom: 'Custom DNS',
  isp_dhcp: 'Router / ISP Default'
};

function safeDnsLookup(hostname, opts, callback) {
  const cb = typeof opts === 'function' ? opts : callback;
  const lookupOpts = typeof opts === 'object' && opts ? opts : {};
  dns.lookup(hostname, lookupOpts, (err, address, family) => {
    if (err) return cb(err);
    const addrs = Array.isArray(address) ? address.map(a => (a && typeof a === 'object' ? a.address : a)) : [address];
    for (const addr of addrs) {
      if (!addr || isPrivateOrRestrictedHost(String(addr))) {
        return cb(new Error(`Blocked DNS rebinding to restricted/private address: ${addr}`));
      }
    }
    cb(null, address, family);
  });
}

/**
 * Performs an HTTPS GET request with strict socket timeout, DNS-rebinding guard, body cap, and clean abort.
 */
function httpsGet(url, options = {}) {
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 4500;
  const maxBytes = Number(options.maxBytes) > 0 ? Number(options.maxBytes) : 256 * 1024;
  return new Promise((resolve) => {
    let settled = false;
    const done = (payload) => {
      if (!settled) {
        settled = true;
        resolve(payload);
      }
    };

    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || isPrivateOrRestrictedHost(parsed.hostname)) {
        return done({ success: false, error: 'Blocked non-HTTPS or restricted/private URL', data: '' });
      }
    } catch {
      return done({ success: false, error: 'Invalid URL', data: '' });
    }

    const req = https.get(url, {
      timeout: timeoutMs,
      lookup: safeDnsLookup,
      headers: {
        'User-Agent': `SkullNeelsPCSuite/${readPackageVersionSafe()} (Windows NT 10.0; Win64; x64)`,
        ...(options.headers || {})
      }
    }, (res) => {
      let data = '';
      let bytes = 0;
      res.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > maxBytes) {
          req.destroy(new Error('Response body exceeded safety cap'));
          return done({ success: false, error: 'Response body exceeded safety cap', data: '' });
        }
        data += chunk;
      });
      res.on('end', () => {
        done({ success: res.statusCode >= 200 && res.statusCode < 300, statusCode: res.statusCode, data });
      });
      res.on('error', (err) => {
        done({ success: false, error: err.message, data: '' });
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out (${Math.round(timeoutMs / 1000)}s)`));
      done({ success: false, error: `Request timed out (${Math.round(timeoutMs / 1000)}s)`, data: '' });
    });
    req.on('error', (err) => {
      done({ success: false, error: err.message, data: '' });
    });
  });
}

/**
 * Resolves a hostname through the Windows OS stub resolver (getaddrinfo / Dnscache / Win11 DoH),
 * never Node's c-ares dns.resolve* UDP client.
 */
function osStubLookup(hostname, timeoutMs = 3500) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ success: false, error: 'OS lookup timed out' });
      }
    }, timeoutMs);

    dns.lookup(hostname, { all: true }, (err, addresses) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (err) {
        return resolve({ success: false, error: err.message, addresses: [] });
      }
      resolve({ success: true, addresses: Array.isArray(addresses) ? addresses : [] });
    });
  });
}

function normalizeAsn(raw) {
  if (raw === null || raw === undefined) return '';
  const m = /(?:AS)?(\d+)/i.exec(String(raw).trim());
  return m ? `AS${m[1]}` : '';
}

function stripAsnPrefixFromOrg(rawOrg, asn) {
  const s = String(rawOrg ?? '').trim();
  if (!s) return '';
  if (asn) {
    return s.replace(new RegExp(`^${asn}\\b[\\s:-]*`, 'i'), '').trim() || s;
  }
  return s.replace(/^AS\d+\b[\s:-]*/i, '').trim() || s;
}

function mapAsnToProvider(rawAsn, org = '', ip = '', extra = {}) {
  const asn = normalizeAsn(rawAsn);
  if (asn && KNOWN_DNS_ASNS[asn]) {
    const known = KNOWN_DNS_ASNS[asn];
    return {
      asn,
      providerId: known.providerId,
      providerName: known.providerName
    };
  }

  const orgText = String(org ?? '').trim();
  const ipStr = String(ip ?? '').trim().toLowerCase();
  if (
    extra.nextdnsStatus === 'ok' ||
    ipStr.startsWith('45.90.28.') ||
    ipStr.startsWith('45.90.30.') ||
    ipStr.startsWith('2a07:a8c') ||
    /\bnextdns\b/i.test(orgText)
  ) {
    return { asn, providerId: 'nextdns', providerName: 'NextDNS' };
  }
  if (/\bcloudflare\b/i.test(orgText)) {
    return { asn, providerId: 'cloudflare', providerName: 'Cloudflare' };
  }
  if (/\bgoogle\b/i.test(orgText) && /\bdns\b|15169/i.test(`${asn} ${orgText}`)) {
    return { asn, providerId: 'google', providerName: 'Google Public DNS' };
  }
  if (/\bquad9\b/i.test(orgText)) {
    return { asn, providerId: 'quad9', providerName: 'Quad9' };
  }
  if (/\badguard\b/i.test(orgText)) {
    return { asn, providerId: 'adguard', providerName: 'AdGuard DNS' };
  }
  if (/\bopendns\b|\bcisco\s+opendns\b/i.test(orgText)) {
    return { asn, providerId: 'opendns', providerName: 'OpenDNS' };
  }
  if (/\bcontrol\s*d\b/i.test(orgText)) {
    return { asn, providerId: 'controld', providerName: 'Control D' };
  }

  return {
    asn,
    providerId: 'unknown',
    providerName: stripAsnPrefixFromOrg(orgText, asn) || asn || 'Unknown Provider'
  };
}

function detectExpectedProvider({ activeIpv4 = [], activeIpv6 = [], dohTemplate = '', matchedProfile = null }) {
  const tpl = String(dohTemplate || matchedProfile?.doh || '').toLowerCase();
  const profileProv = String(matchedProfile?.provider || '').toLowerCase();
  const v4 = Array.isArray(activeIpv4) ? activeIpv4 : [];
  const v6 = Array.isArray(activeIpv6) ? activeIpv6.map(s => String(s).toLowerCase()) : [];

  if (
    profileProv.includes('nextdns') ||
    tpl.includes('nextdns.io') ||
    v4.some(ip => ip.startsWith('45.90.28.') || ip.startsWith('45.90.30.')) ||
    v6.some(ip => ip.startsWith('2a07:a8c'))
  ) {
    return 'nextdns';
  }
  if (
    profileProv.includes('cloudflare') ||
    tpl.includes('cloudflare-dns.com') ||
    v4.some(ip => ['1.1.1.1', '1.0.0.1', '1.1.1.2', '1.0.0.2', '1.1.1.3', '1.0.0.3'].includes(ip)) ||
    v6.some(ip => ip.startsWith('2606:4700:4700::'))
  ) {
    return 'cloudflare';
  }
  if (
    profileProv.includes('google') ||
    tpl.includes('dns.google') ||
    v4.some(ip => ['8.8.8.8', '8.8.4.4'].includes(ip)) ||
    v6.some(ip => ip.startsWith('2001:4860:4860::'))
  ) {
    return 'google';
  }
  if (
    profileProv.includes('quad9') ||
    tpl.includes('quad9.net') ||
    v4.some(ip => ['9.9.9.9', '149.112.112.112', '9.9.9.10', '9.9.9.11'].includes(ip)) ||
    v6.some(ip => ip.startsWith('2620:fe::'))
  ) {
    return 'quad9';
  }
  if (
    profileProv.includes('adguard') ||
    tpl.includes('adguard-dns.com') ||
    v4.some(ip => ip.startsWith('94.140.14.') || ip.startsWith('94.140.15.')) ||
    v6.some(ip => ip.startsWith('2a10:50c0::'))
  ) {
    return 'adguard';
  }
  if (
    profileProv.includes('opendns') ||
    tpl.includes('opendns.com') ||
    v4.some(ip => ['208.67.222.222', '208.67.220.220', '208.67.222.123', '208.67.220.123'].includes(ip)) ||
    v6.some(ip => ip.startsWith('2620:119:'))
  ) {
    return 'opendns';
  }
  if (
    profileProv.includes('control') ||
    tpl.includes('controld.com') ||
    v4.some(ip => ip.startsWith('76.76.2.') || ip.startsWith('76.76.10.')) ||
    v6.some(ip => ip.startsWith('2606:1a40:'))
  ) {
    return 'controld';
  }

  const allIps = [...v4, ...v6];
  const hasPublicConfiguredIp = allIps.some((ip) => {
    const scope = classifyIpScope(ip);
    return scope.isValid && scope.isPublic;
  });

  if (matchedProfile || tpl || hasPublicConfiguredIp) {
    return 'custom';
  }
  return 'isp_dhcp';
}

function parseAkahelpTxtRecords(records) {
  const items = Array.isArray(records) ? records : (records ? [records] : []);
  const resolvers = [];
  let clientIp = null;
  let ecs = null;

  for (const rec of items) {
    const tokens = Array.isArray(rec?.Strings)
      ? rec.Strings
      : (Array.isArray(rec?.Text) ? rec.Text : (Array.isArray(rec) ? rec : []));
    if (tokens.length >= 2) {
      const key = String(tokens[0] || '').toLowerCase().trim();
      const val = String(tokens[1] || '').trim();
      if (key === 'ns' && net.isIP(val.split('%')[0])) {
        resolvers.push(val);
      } else if (key === 'ip' && net.isIP(val.split('%')[0])) {
        clientIp = val;
      } else if (key === 'ecs') {
        ecs = val;
      }
    }
  }
  return { resolvers, clientIp, ecs };
}

async function lookupIpAsn(ip, httpGetFn = httpsGet) {
  const cleanIp = String(ip ?? '').trim().split('%')[0];
  const scope = classifyIpScope(cleanIp);
  if (!scope.isValid || !scope.isPublic) return null;

  // 1. ipinfo.io
  const r1 = await httpGetFn(`https://ipinfo.io/${encodeURIComponent(cleanIp)}/json`, { timeoutMs: 3000 });
  if (r1.success && r1.data) {
    try {
      const d = JSON.parse(r1.data);
      const asn = normalizeAsn(d.org);
      const org = stripAsnPrefixFromOrg(d.org, asn);
      if (asn || org) {
        return { ip: cleanIp, asn, org, country: d.country || '' };
      }
    } catch {}
  }

  // 2. ipwho.is fallback
  const r2 = await httpGetFn(`https://ipwho.is/${encodeURIComponent(cleanIp)}`, { timeoutMs: 3000 });
  if (r2.success && r2.data) {
    try {
      const d = JSON.parse(r2.data);
      const asn = normalizeAsn(d?.connection?.asn);
      const org = safeStr(d?.connection?.org || d?.connection?.isp);
      if (asn || org) {
        return { ip: cleanIp, asn, org, country: d.country_code || d.country || '' };
      }
    } catch {}
  }

  // 3. RIPEstat prefix-overview fallback
  const r3 = await httpGetFn(`https://stat.ripe.net/data/prefix-overview/data.json?resource=${encodeURIComponent(cleanIp)}`, { timeoutMs: 3000 });
  if (r3.success && r3.data) {
    try {
      const d = JSON.parse(r3.data);
      const first = d?.data?.asns?.[0];
      if (first) {
        const asn = normalizeAsn(first.asn);
        const org = safeStr(first.holder);
        if (asn || org) {
          return { ip: cleanIp, asn, org, country: '' };
        }
      }
    } catch {}
  }

  return null;
}

async function probeBashWs(nonce, deps = {}) {
  const lookupFn = deps.osStubLookup || osStubLookup;
  const httpGetFn = deps.httpGet || httpsGet;

  // Trigger multiple randomized-nonce OS-stub lookups to catch split IPv4/IPv6 or secondary DNS leaks
  await Promise.all([
    lookupFn(`1.${nonce}.bash.ws`, 3500),
    lookupFn(`2.${nonce}.bash.ws`, 3500),
    lookupFn(`3.${nonce}.bash.ws`, 3500)
  ]);

  const res = await httpGetFn(`https://bash.ws/dnsleak/test/${encodeURIComponent(nonce)}?json`, { timeoutMs: 4500 });
  if (!res.success || !res.data) {
    return { ok: false, resolvers: [], clientIp: null, clientIspAsn: '', clientIspOrg: '' };
  }

  try {
    const arr = JSON.parse(res.data);
    if (!Array.isArray(arr)) {
      return { ok: false, resolvers: [], clientIp: null, clientIspAsn: '', clientIspOrg: '' };
    }
    const resolvers = [];
    let clientIp = null;
    let clientIspAsn = '';
    let clientIspOrg = '';
    let clientCountry = '';

    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'ip' && net.isIP(String(item.ip || ''))) {
        clientIp = item.ip;
        clientIspAsn = normalizeAsn(item.asn);
        clientIspOrg = stripAsnPrefixFromOrg(item.org, clientIspAsn);
        clientCountry = safeStr(item.country_name || item.country);
      } else if (item.type === 'dns' && net.isIP(String(item.ip || ''))) {
        const asn = normalizeAsn(item.asn);
        resolvers.push({
          ip: item.ip,
          asn,
          org: stripAsnPrefixFromOrg(item.org, asn),
          country: safeStr(item.country_name || item.country),
          source: 'bash.ws'
        });
      }
    }
    return { ok: resolvers.length > 0, resolvers, clientIp, clientIspAsn, clientIspOrg, clientCountry };
  } catch {
    return { ok: false, resolvers: [], clientIp: null, clientIspAsn: '', clientIspOrg: '' };
  }
}

async function probeNextDnsEcho(nonce, deps = {}) {
  const httpGetFn = deps.httpGet || httpsGet;
  const res = await httpGetFn(`https://${nonce}.test.nextdns.io/`, { timeoutMs: 4500 });
  if (!res.success || !res.data) {
    return { ok: false, resolvers: [] };
  }
  try {
    const d = JSON.parse(res.data);
    const resolverIp = safeStr(d.resolver).split('%')[0];
    const resolvers = net.isIP(resolverIp)
      ? [{
          ip: resolverIp,
          source: 'test.nextdns.io',
          nextdnsStatus: safeStr(d.status),
          nextdnsProtocol: safeStr(d.protocol),
          nextdnsServer: safeStr(d.server),
          nextdnsProfile: safeStr(d.profile)
        }]
      : [];
    return {
      ok: resolvers.length > 0,
      resolvers,
      clientIp: net.isIP(safeStr(d.srcIP || d.client)) ? safeStr(d.srcIP || d.client) : null,
      status: safeStr(d.status),
      protocol: safeStr(d.protocol),
      server: safeStr(d.server),
      profile: safeStr(d.profile)
    };
  } catch {
    return { ok: false, resolvers: [] };
  }
}

async function probeAkahelpOsResolver(deps = {}) {
  const psRunner = deps.runPowerShell || runPowerShell;
  // Query through the Windows OS stub resolver (no -Server flag, never raw UDP c-ares or nslookup)
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $r1 = Resolve-DnsName -Name 'whoami.ds.akahelp.net' -Type TXT -ErrorAction SilentlyContinue
    if (-not $r1) {
      $r1 = Resolve-DnsName -Name 'whoami.ipv4.akahelp.net' -Type TXT -ErrorAction SilentlyContinue
    }
    if ($r1) {
      @($r1 | Select-Object Name, Strings) | ConvertTo-Json -Compress
    }
  `;
  try {
    const psRes = await psRunner(script, { timeoutMs: 4500 });
    if (!psRes?.stdout) return { ok: false, resolvers: [], clientIp: null };
    const parsed = parseLastJsonPayload(psRes.stdout, null);
    if (!parsed) return { ok: false, resolvers: [], clientIp: null };
    const { resolvers, clientIp } = parseAkahelpTxtRecords(parsed);
    return {
      ok: resolvers.length > 0,
      resolvers: resolvers.map(ip => ({ ip, source: 'whoami.ds.akahelp.net' })),
      clientIp
    };
  } catch {
    return { ok: false, resolvers: [], clientIp: null };
  }
}

async function getLocalDnsState(adapterName, deps = {}) {
  const psRunner = deps.runPowerShell || runPowerShell;
  const safeAdapter = escapePsSingle(adapterName || '');
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $adapterName = '${safeAdapter}'
    $adapter = if ($adapterName) { Get-NetAdapter -Name $adapterName -ErrorAction SilentlyContinue } else { $null }
    if (!$adapter) {
      $defaultRoute = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric, InterfaceMetric | Select-Object -First 1
      if ($defaultRoute) {
        $adapter = Get-NetAdapter -InterfaceIndex $defaultRoute.InterfaceIndex -ErrorAction SilentlyContinue
      }
    }
    if (!$adapter) {
      $adapter = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1
    }
    $guid = if ($adapter) { $adapter.InterfaceGuid } else { "" }
    $alias = if ($adapter) { $adapter.Name } else { $adapterName }

    $dns = if ($alias) { Get-DnsClientServerAddress -InterfaceAlias $alias -ErrorAction SilentlyContinue } else { @() }
    $ipv4 = @()
    $ipv6 = @()
    foreach ($d in $dns) {
      if ($d.AddressFamily -eq 2 -and $d.ServerAddresses) { $ipv4 += $d.ServerAddresses }
      if ($d.AddressFamily -eq 23 -and $d.ServerAddresses) { $ipv6 += $d.ServerAddresses }
    }
    $allIps = @($ipv4 + $ipv6)

    $dohFlags = [int64]0
    $doh4Active = $false
    $doh6Active = $false
    $dohTemplate = ""
    if ($guid) {
      $baseDohPath = "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Dnscache\\InterfaceSpecificParameters\\$guid\\DohInterfaceSettings"
      $doh4Count = 0
      foreach ($ip in $ipv4) {
        $k4 = "$baseDohPath\\Doh\\$ip"
        if (Test-Path -LiteralPath $k4) {
          $prop = Get-ItemProperty -LiteralPath $k4 -ErrorAction SilentlyContinue
          $flagVal = if ($null -ne $prop.DohFlags) { [int64]$prop.DohFlags } else { [int64]0 }
          if ($flagVal -gt 0) {
            $doh4Count++
            if ($flagVal -gt $dohFlags) { $dohFlags = $flagVal }
          }
          if (-not $dohTemplate -and $prop.DohTemplate) { $dohTemplate = [string]$prop.DohTemplate }
        }
      }
      if ($ipv4.Count -gt 0 -and $doh4Count -eq $ipv4.Count) { $doh4Active = $true }

      $doh6Count = 0
      foreach ($ip in $ipv6) {
        $k6 = "$baseDohPath\\Doh6\\$ip"
        if (Test-Path -LiteralPath $k6) {
          $prop = Get-ItemProperty -LiteralPath $k6 -ErrorAction SilentlyContinue
          $flagVal = if ($null -ne $prop.DohFlags) { [int64]$prop.DohFlags } else { [int64]0 }
          if ($flagVal -gt 0) {
            $doh6Count++
            if ($flagVal -gt $dohFlags) { $dohFlags = $flagVal }
          }
          if (-not $dohTemplate -and $prop.DohTemplate) { $dohTemplate = [string]$prop.DohTemplate }
        }
      }
      if ($ipv6.Count -gt 0 -and $doh6Count -eq $ipv6.Count) { $doh6Active = $true }
    }

    $allowFallback = $null
    $autoUpgrade = $null
    if ($allIps.Count -gt 0) {
      $dohEntries = Get-DnsClientDohServerAddress -ErrorAction SilentlyContinue | Where-Object { $allIps -contains $_.ServerAddress }
      if ($dohEntries) {
        $allowFallback = $false
        $autoUpgrade = $false
        foreach ($entry in $dohEntries) {
          if ($entry.AllowFallbackToUdp -eq $true) { $allowFallback = $true }
          if ($entry.AutoUpgrade -eq $true) { $autoUpgrade = $true }
          if (-not $dohTemplate -and $entry.DohTemplate) { $dohTemplate = [string]$entry.DohTemplate }
        }
      }
    }

    [PSCustomObject]@{
      IPv4 = $ipv4
      IPv6 = $ipv6
      DohFlags = [int64]$dohFlags
      Doh4Active = $doh4Active
      Doh6Active = $doh6Active
      DohTemplate = $dohTemplate
      AllowFallbackToUdp = $allowFallback
      AutoUpgrade = $autoUpgrade
      InterfaceGuid = $guid
      AdapterAlias = $alias
    } | ConvertTo-Json -Compress
  `;

  try {
    const psRes = await psRunner(script, { timeoutMs: 6000 });
    if (psRes?.stdout) {
      const parsed = parseLastJsonPayload(psRes.stdout, null);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          IPv4: safeStrArray(parsed.IPv4),
          IPv6: safeStrArray(parsed.IPv6),
          DohFlags: Number(parsed.DohFlags) || 0,
          Doh4Active: typeof parsed.Doh4Active === 'boolean' ? parsed.Doh4Active : undefined,
          Doh6Active: typeof parsed.Doh6Active === 'boolean' ? parsed.Doh6Active : undefined,
          DohTemplate: safeStr(parsed.DohTemplate),
          AllowFallbackToUdp: typeof parsed.AllowFallbackToUdp === 'boolean' ? parsed.AllowFallbackToUdp : null,
          AutoUpgrade: typeof parsed.AutoUpgrade === 'boolean' ? parsed.AutoUpgrade : null,
          InterfaceGuid: safeStr(parsed.InterfaceGuid),
          AdapterAlias: safeStr(parsed.AdapterAlias)
        };
      }
    }
  } catch {}

  return {
    IPv4: [],
    IPv6: [],
    DohFlags: 0,
    DohTemplate: '',
    AllowFallbackToUdp: null,
    AutoUpgrade: null,
    InterfaceGuid: '',
    AdapterAlias: adapterName || ''
  };
}

/**
 * Classifies DNS leak audit state purely from OS-observed egress resolvers, ASN mappings,
 * local Windows 11 DoH interface settings, and AllowFallbackToUdp state.
 */
function classifyLeakVerdict({
  activeIpv4 = [],
  activeIpv6 = [],
  win11DohActive = false,
  doh4Active = undefined,
  doh6Active = undefined,
  allowFallbackToUdp = null,
  dohTemplate = '',
  matchedProfile = null,
  observedResolvers = [],
  clientIspAsn = '',
  clientIspOrg = ''
}) {
  const expectedProvider = detectExpectedProvider({ activeIpv4, activeIpv6, dohTemplate, matchedProfile });
  const expectedLabel = matchedProfile?.name || PROVIDER_LABELS[expectedProvider] || 'Configured DNS';
  const resolvers = Array.isArray(observedResolvers) ? observedResolvers : [];

  if (resolvers.length === 0) {
    return {
      expectedProvider,
      expectedLabel,
      leakVerdict: 'OFFLINE_OR_INCONCLUSIVE',
      isEncrypted: false,
      isLeakDetected: false,
      isZeroLeak: false,
      protocolName: 'Inconclusive (No OS Resolver Egress Observed)',
      observedResolvers: [],
      message: 'Could not observe any egress DNS resolver from the Windows OS stub resolver (offline, blocked, or probe timed out).'
    };
  }

  const normalizedClientIspAsn = normalizeAsn(clientIspAsn);

  if (expectedProvider === 'custom' && !normalizedClientIspAsn) {
    return {
      expectedProvider,
      expectedLabel,
      leakVerdict: 'OFFLINE_OR_INCONCLUSIVE',
      isEncrypted: false,
      isLeakDetected: false,
      isZeroLeak: false,
      protocolName: 'Inconclusive (Client ISP ASN Unknown)',
      observedResolvers: resolvers.map(r => {
        const mapped = mapAsnToProvider(r.asn, r.org, r.ip, r);
        return {
          ip: r.ip,
          asn: mapped.asn || normalizeAsn(r.asn) || 'Unknown',
          org: r.org || mapped.providerName || 'Unknown',
          country: r.country || '',
          providerId: mapped.providerId,
          providerName: mapped.providerName,
          sources: Array.isArray(r.sources) ? r.sources : (r.source ? [r.source] : []),
          matchesExpected: false,
          isClientIsp: false,
          status: 'inconclusive'
        };
      }),
      message: `Could not determine your ISP ASN to verify custom DNS provider (${expectedLabel}) against ISP leakage.`
    };
  }

  const annotated = resolvers.map((r) => {
    const mapped = mapAsnToProvider(r.asn, r.org, r.ip, r);
    const asn = mapped.asn || normalizeAsn(r.asn);
    const providerId = mapped.providerId;
    const providerName = mapped.providerName;
    const isClientIsp = Boolean(normalizedClientIspAsn && asn && asn === normalizedClientIspAsn && !KNOWN_DNS_ASNS[asn]);

    let matchesExpected = false;
    if (expectedProvider === 'isp_dhcp') {
      matchesExpected = false;
    } else if (expectedProvider === 'custom') {
      matchesExpected = Boolean(normalizedClientIspAsn) && !isClientIsp;
    } else {
      matchesExpected = providerId === expectedProvider;
    }

    return {
      ip: r.ip,
      asn: asn || 'Unknown',
      org: r.org || providerName || 'Unknown',
      country: r.country || '',
      providerId,
      providerName,
      sources: Array.isArray(r.sources) ? r.sources : (r.source ? [r.source] : []),
      matchesExpected,
      isClientIsp,
      status: matchesExpected ? 'matched' : (isClientIsp || expectedProvider === 'isp_dhcp' ? 'isp_leak' : 'unexpected')
    };
  });

  const matched = annotated.filter(r => r.matchesExpected);
  const mismatched = annotated.filter(r => !r.matchesExpected);

  if (expectedProvider === 'isp_dhcp') {
    const anyPrivacyMatch = annotated.some(r => r.providerId !== 'unknown' && !r.isClientIsp);
    const anyIsp = annotated.some(r => r.isClientIsp || r.providerId === 'unknown');
    if (anyPrivacyMatch && anyIsp) {
      return {
        expectedProvider,
        expectedLabel,
        leakVerdict: 'MIXED_RESOLVER_LEAK',
        isEncrypted: false,
        isLeakDetected: true,
        isZeroLeak: false,
        protocolName: 'Plaintext / Mixed Resolver Routing (UDP Port 53)',
        observedResolvers: annotated,
        message: 'Mixed DNS egress detected across ISP and third-party resolvers while adapter is set to Router/DHCP.'
      };
    }
    return {
      expectedProvider,
      expectedLabel,
      leakVerdict: 'LEAK_ISP_DETECTED',
      isEncrypted: false,
      isLeakDetected: true,
      isZeroLeak: false,
      protocolName: 'Plaintext DNS (UDP Port 53)',
      observedResolvers: annotated,
      message: `DNS queries are unencrypted over Router/ISP default${clientIspOrg ? ` (${clientIspOrg})` : ''}. Your ISP can view and log queried domains.`
    };
  }

  if (matched.length > 0 && mismatched.length > 0) {
    const leakedNames = [...new Set(mismatched.map(r => `${r.providerName}${r.asn && r.asn !== 'Unknown' ? ` (${r.asn})` : ''}`))].join(', ');
    return {
      expectedProvider,
      expectedLabel,
      leakVerdict: 'MIXED_RESOLVER_LEAK',
      isEncrypted: false,
      isLeakDetected: true,
      isZeroLeak: false,
      protocolName: win11DohActive ? 'Mixed DoH / Plaintext Split Leak' : 'Mixed Plaintext Resolvers (UDP Port 53)',
      observedResolvers: annotated,
      message: `Mixed resolver leak detected: expected ${expectedLabel}, but some OS queries also egressed via ${leakedNames}. Check IPv6 or secondary DNS servers.`
    };
  }

  if (matched.length === 0 && mismatched.length > 0) {
    const observedNames = [...new Set(mismatched.map(r => `${r.providerName}${r.asn && r.asn !== 'Unknown' ? ` (${r.asn})` : ''}`))].join(', ');
    return {
      expectedProvider,
      expectedLabel,
      leakVerdict: 'LEAK_ISP_DETECTED',
      isEncrypted: false,
      isLeakDetected: true,
      isZeroLeak: false,
      protocolName: 'Plaintext / Hijacked DNS (UDP Port 53)',
      observedResolvers: annotated,
      message: `DNS leak detected! Expected ${expectedLabel}, but Windows OS queries egressed through ${observedNames}.`
    };
  }

  // matched.length > 0 && mismatched.length === 0
  const hasIpv4 = Array.isArray(activeIpv4) && activeIpv4.length > 0;
  const hasIpv6 = Array.isArray(activeIpv6) && activeIpv6.length > 0;
  const effDoh4 = typeof doh4Active === 'boolean' ? doh4Active : (hasIpv4 && win11DohActive);
  const effDoh6 = typeof doh6Active === 'boolean' ? doh6Active : (hasIpv6 && win11DohActive);
  const allFamiliesDohActive = (hasIpv4 || hasIpv6)
    ? ((!hasIpv4 || effDoh4) && (!hasIpv6 || effDoh6))
    : win11DohActive;

  if (win11DohActive === true && allFamiliesDohActive) {
    const fallbackNote = allowFallbackToUdp === true
      ? 'AllowFallbackToUdp is Enabled (Windows may fall back to plaintext UDP 53 if the DoH server is unreachable).'
      : allowFallbackToUdp === false
        ? 'AllowFallbackToUdp is Disabled (strict encrypted DoH enforced).'
        : 'Windows 11 DoH interface flag active.';
    return {
      expectedProvider,
      expectedLabel,
      leakVerdict: 'SECURE_DOH_VERIFIED',
      isEncrypted: true,
      isLeakDetected: false,
      isZeroLeak: true,
      protocolName: allowFallbackToUdp === false
        ? 'DNS-over-HTTPS (Strict Win11 DoH • No UDP Fallback)'
        : 'DNS-over-HTTPS (Win11 Native DoH • UDP Fallback Allowed)',
      observedResolvers: annotated,
      message: `Verified via Windows OS resolver: all egress resolvers match ${expectedLabel} with Win11 DoH active. ${fallbackNote}`
    };
  }

  return {
    expectedProvider,
    expectedLabel,
    leakVerdict: 'CUSTOM_PLAINTEXT_NO_LEAK',
    isEncrypted: false,
    isLeakDetected: false,
    isZeroLeak: true,
    protocolName: 'Plaintext DNS (UDP Port 53)',
    observedResolvers: annotated,
    message: `Egress resolvers match ${expectedLabel} with no ISP leak detected, but Windows 11 Native DoH is disabled — queries travel in plaintext over UDP 53.`
  };
}

/**
 * Runs a genuine Windows OS-stub-resolver DNS Leak & DoH Verification Audit.
 */
async function runDnsLeakTest(adapterName, userDataPath, deps = {}) {
  const startTime = Date.now();
  const nonce = deps.nonce || crypto.randomBytes(6).toString('hex');
  const httpGetFn = deps.httpGet || httpsGet;
  const loadProfilesFn = deps.loadCustomProfiles || loadCustomProfiles;

  const localInfo = deps.getLocalDnsState
    ? await deps.getLocalDnsState(adapterName)
    : await getLocalDnsState(adapterName, deps);

  const activeIpv4 = safeStrArray(localInfo.IPv4);
  const activeIpv6 = safeStrArray(localInfo.IPv6);
  const allDns = [...activeIpv4, ...activeIpv6];
  const win11DohActive = (Number(localInfo.DohFlags) || 0) > 0;
  const allowFallbackToUdp = typeof localInfo.AllowFallbackToUdp === 'boolean' ? localInfo.AllowFallbackToUdp : null;
  const autoUpgrade = typeof localInfo.AutoUpgrade === 'boolean' ? localInfo.AutoUpgrade : null;

  const customProfiles = loadProfilesFn(userDataPath);
  const matchedProfile = (Array.isArray(customProfiles) ? customProfiles : []).find((cp) => {
    if (!cp || typeof cp !== 'object') return false;
    const m4 = Array.isArray(cp.ipv4) && cp.ipv4.some(ip => activeIpv4.includes(ip));
    const m6 = Array.isArray(cp.ipv6) && cp.ipv6.some(ip => activeIpv6.includes(ip));
    const mDoh = cp.doh && localInfo.DohTemplate && cp.doh.toLowerCase() === String(localInfo.DohTemplate).toLowerCase();
    return m4 || m6 || mDoh;
  }) || null;

  // Run genuine OS-stub DNS-echo probes + auxiliary public IP trace concurrently (never treating HTTPS trace as OS DoH proof)
  const [bashRes, nextRes, akaRes, traceRes] = await Promise.all([
    deps.probeBashWs ? deps.probeBashWs(nonce) : probeBashWs(nonce, deps),
    deps.probeNextDnsEcho ? deps.probeNextDnsEcho(nonce) : probeNextDnsEcho(nonce, deps),
    deps.probeAkahelp ? deps.probeAkahelp() : probeAkahelpOsResolver(deps),
    deps.fetchCfTrace
      ? deps.fetchCfTrace()
      : httpGetFn('https://1.1.1.1/cdn-cgi/trace', { timeoutMs: 3500 })
  ]);

  const cfData = {};
  let publicIp = 'Unknown';
  let loc = 'Unknown';
  let colo = 'Unknown';
  if (traceRes?.success && traceRes.data) {
    for (const line of String(traceRes.data).split('\n')) {
      const idx = line.indexOf('=');
      if (idx > 0) {
        const k = line.substring(0, idx).trim();
        const v = line.substring(idx + 1).trim();
        cfData[k] = v;
        if (k === 'ip') publicIp = v;
        if (k === 'loc') loc = v;
        if (k === 'colo') colo = v;
      }
    }
  }
  if (publicIp === 'Unknown') {
    publicIp = bashRes?.clientIp || nextRes?.clientIp || akaRes?.clientIp || 'Unknown';
  }
  if (loc === 'Unknown' && bashRes?.clientCountry) {
    loc = bashRes.clientCountry;
  }

  // Merge unique observed egress resolver IPs across all OS-stub probes
  const resolverMap = new Map();
  const addObserved = (entry) => {
    if (!entry || !entry.ip) return;
    const ip = String(entry.ip).trim().split('%')[0];
    if (!net.isIP(ip)) return;
    const existing = resolverMap.get(ip) || {
      ip,
      asn: '',
      org: '',
      country: '',
      sources: [],
      nextdnsStatus: '',
      nextdnsProtocol: '',
      nextdnsServer: '',
      nextdnsProfile: ''
    };
    if (entry.asn && !existing.asn) existing.asn = normalizeAsn(entry.asn);
    if (entry.org && !existing.org) existing.org = entry.org;
    if (entry.country && !existing.country) existing.country = entry.country;
    if (entry.source && !existing.sources.includes(entry.source)) existing.sources.push(entry.source);
    if (entry.nextdnsStatus) existing.nextdnsStatus = entry.nextdnsStatus;
    if (entry.nextdnsProtocol) existing.nextdnsProtocol = entry.nextdnsProtocol;
    if (entry.nextdnsServer) existing.nextdnsServer = entry.nextdnsServer;
    if (entry.nextdnsProfile) existing.nextdnsProfile = entry.nextdnsProfile;
    resolverMap.set(ip, existing);
  };

  for (const r of (bashRes?.resolvers || [])) addObserved(r);
  for (const r of (nextRes?.resolvers || [])) addObserved(r);
  for (const r of (akaRes?.resolvers || [])) addObserved(r);

  const asnLookupFn = deps.lookupIpAsn || ((ip) => lookupIpAsn(ip, httpGetFn));

  let clientIspAsn = bashRes?.clientIspAsn || '';
  let clientIspOrg = bashRes?.clientIspOrg || '';
  if ((!clientIspAsn || !clientIspOrg) && net.isIP(publicIp)) {
    const clientMeta = await asnLookupFn(publicIp).catch(() => null);
    if (clientMeta) {
      if (!clientIspAsn) clientIspAsn = clientMeta.asn || '';
      if (!clientIspOrg) clientIspOrg = clientMeta.org || '';
    }
  }

  const rawResolvers = [...resolverMap.values()];
  await Promise.all(rawResolvers.map(async (entry) => {
    if (!entry.asn || !entry.org) {
      const info = await asnLookupFn(entry.ip).catch(() => null);
      if (info) {
        if (!entry.asn && info.asn) entry.asn = info.asn;
        if (!entry.org && info.org) entry.org = info.org;
        if (!entry.country && info.country) entry.country = info.country;
      }
    }
  }));

  const classification = classifyLeakVerdict({
    activeIpv4,
    activeIpv6,
    win11DohActive,
    doh4Active: typeof localInfo.Doh4Active === 'boolean' ? localInfo.Doh4Active : undefined,
    doh6Active: typeof localInfo.Doh6Active === 'boolean' ? localInfo.Doh6Active : undefined,
    allowFallbackToUdp,
    dohTemplate: localInfo.DohTemplate || matchedProfile?.doh || '',
    matchedProfile,
    observedResolvers: rawResolvers,
    clientIspAsn,
    clientIspOrg
  });

  const durationMs = Date.now() - startTime;
  const isNextDnsConfigured = classification.expectedProvider === 'nextdns';

  const result = {
    success: true,
    isEncrypted: classification.isEncrypted,
    isLeakDetected: classification.isLeakDetected,
    isZeroLeak: classification.isZeroLeak,
    verdict: classification.message,
    leakVerdict: classification.leakVerdict,
    protocolName: classification.protocolName,
    message: classification.message,
    expectedProvider: classification.expectedProvider,
    expectedProviderLabel: classification.expectedLabel,
    publicIp,
    location: loc,
    datacenter: colo,
    clientIspAsn: clientIspAsn || null,
    clientIspOrg: clientIspOrg || null,
    cloudflareTrace: cfData,
    observedResolvers: classification.observedResolvers,
    probeSummary: {
      nonce,
      bashWsOk: Boolean(bashRes?.ok),
      nextDnsEchoOk: Boolean(nextRes?.ok),
      akahelpOk: Boolean(akaRes?.ok)
    },
    nextDnsInfo: {
      status: nextRes?.status || (matchedProfile ? 'profile' : (isNextDnsConfigured ? 'anycast' : 'direct')),
      profile: nextRes?.profile || matchedProfile?.profileId || matchedProfile?.name || null,
      protocol: nextRes?.protocol || (classification.isEncrypted ? 'DoH' : 'UDP 53'),
      location: nextRes?.server || null,
      pop: nextRes?.server || null
    },
    matchedProfileName: matchedProfile?.name || null,
    isNextDnsMatched: Boolean(matchedProfile || isNextDnsConfigured || nextRes?.status === 'ok'),
    configuredDns: allDns,
    win11DohActive,
    allowFallbackToUdp,
    autoUpgrade,
    dohFlags: Number(localInfo.DohFlags) || 0,
    dohTemplate: localInfo.DohTemplate || matchedProfile?.doh || null,
    nextDnsPop: nextRes?.server || null,
    nextDnsLocation: nextRes?.server || null,
    latencyMs: durationMs,
    timestamp: new Date().toISOString(),
    testedAt: new Date().toLocaleTimeString()
  };

  persistLastLeakAuditSummary(adapterName, result, userDataPath);
  return result;
}

const LAST_LEAK_AUDIT_FILENAME = 'last_dns_leak_audit.json';

function persistLastLeakAuditSummary(adapterName, result, userDataPath) {
  if (typeof userDataPath !== 'string' || !userDataPath.trim() || !result || typeof result !== 'object') {
    return;
  }
  try {
    const filePath = appPaths.getCanonicalFilePath(LAST_LEAK_AUDIT_FILENAME, userDataPath);
    const summary = {
      adapterName: safeStr(adapterName, ''),
      leakVerdict: safeStr(result.leakVerdict, ''),
      protocolName: safeStr(result.protocolName, ''),
      isEncrypted: Boolean(result.isEncrypted),
      isLeakDetected: Boolean(result.isLeakDetected),
      isZeroLeak: Boolean(result.isZeroLeak),
      expectedProvider: safeStr(result.expectedProvider, ''),
      expectedProviderLabel: safeStr(result.expectedProviderLabel, ''),
      win11DohActive: Boolean(result.win11DohActive),
      allowFallbackToUdp: Boolean(result.allowFallbackToUdp),
      autoUpgrade: Boolean(result.autoUpgrade),
      observedResolversCount: Array.isArray(result.observedResolvers) ? result.observedResolvers.length : 0,
      observedProviders: Array.isArray(result.observedResolvers)
        ? [...new Set(result.observedResolvers.map(r => safeStr(r.providerName || r.asn, '')).filter(Boolean))]
        : [],
      latencyMs: Number(result.latencyMs) || 0,
      timestamp: safeStr(result.timestamp, new Date().toISOString())
    };
    writeJsonAtomicSync(filePath, summary);
  } catch {}
}

function getLastDnsLeakAudit(userDataPath) {
  if (typeof userDataPath !== 'string' || !userDataPath.trim()) return null;
  try {
    const filePath = appPaths.getCanonicalFilePath(LAST_LEAK_AUDIT_FILENAME, userDataPath);
    const parsed = readJsonResilientSync(filePath, null);
    return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : null;
  } catch {
    return null;
  }
}

const NETWORK_SCORECARD_FILENAME = 'network_scorecard.json';
const MAX_NETWORK_SCORECARD_ENTRIES = 60;

function toFiniteOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function normalizeScorecardEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = raw.id && typeof raw.id === 'string' && raw.id.trim()
    ? safeStr(raw.id, '').slice(0, 80)
    : `ns-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const timestamp = typeof raw.timestamp === 'string' && !Number.isNaN(Date.parse(raw.timestamp))
    ? raw.timestamp
    : new Date().toISOString();
  const adapter = safeStr(raw.adapter || raw.adapterName || raw.adapterLabel || 'Default Adapter', 'Default Adapter').slice(0, 120);
  const dnsPreset = safeStr(raw.dnsPreset || raw.dnsProvider || raw.presetName || 'Unknown', 'Unknown').slice(0, 120);
  return {
    id,
    timestamp,
    adapter,
    dnsPreset,
    latencyMs: toFiniteOrNull(raw.latencyMs ?? raw.pingMs),
    jitterMs: toFiniteOrNull(raw.jitterMs),
    bufferbloatGrade: raw.bufferbloatGrade ? safeStr(raw.bufferbloatGrade, '').slice(0, 16) : null,
    bufferbloatMs: toFiniteOrNull(raw.bufferbloatMs ?? raw.worstDeltaMs),
    downloadMbps: toFiniteOrNull(raw.downloadMbps),
    uploadMbps: toFiniteOrNull(raw.uploadMbps),
    leakVerdict: raw.leakVerdict ? safeStr(raw.leakVerdict, '').slice(0, 64) : null
  };
}

function resolveScorecardPath(userDataPath) {
  return appPaths.getCanonicalFilePath(NETWORK_SCORECARD_FILENAME, userDataPath);
}

function getNetworkScorecard(userDataPath, opts = {}) {
  try {
    const filePath = resolveScorecardPath(userDataPath);
    const data = readJsonResilientSync(filePath, []);
    let entries = (Array.isArray(data) ? data : []).map(normalizeScorecardEntry).filter(Boolean);
    if (opts?.adapter) {
      const target = String(opts.adapter).trim().toLowerCase();
      entries = entries.filter(e => e.adapter.toLowerCase() === target);
    }
    if (opts?.dnsPreset) {
      const target = String(opts.dnsPreset).trim().toLowerCase();
      entries = entries.filter(e => e.dnsPreset.toLowerCase() === target);
    }
    const limit = Number.isInteger(opts?.limit) && opts.limit > 0
      ? Math.min(opts.limit, MAX_NETWORK_SCORECARD_ENTRIES)
      : MAX_NETWORK_SCORECARD_ENTRIES;
    return entries.slice(0, limit);
  } catch {
    return [];
  }
}

function recordNetworkScorecardEntry(entry, userDataPath) {
  const normalized = normalizeScorecardEntry(entry);
  if (!normalized) return { recorded: false, reason: 'invalid_entry' };
  try {
    const existing = getNetworkScorecard(userDataPath);
    const deduped = existing.filter(e => e.id !== normalized.id);
    const next = [normalized, ...deduped].slice(0, MAX_NETWORK_SCORECARD_ENTRIES);
    writeJsonAtomicSync(resolveScorecardPath(userDataPath), next);
    return { recorded: true, entry: normalized, totalCount: next.length };
  } catch (err) {
    return { recorded: false, reason: err?.message || 'write_failed' };
  }
}

function compareNetworkScorecardEntries(idA, idB, userDataPath) {
  if (!idA || !idB || typeof idA !== 'string' || typeof idB !== 'string') {
    return { ok: false, error: 'Two valid scorecard entry IDs are required.' };
  }
  const entries = getNetworkScorecard(userDataPath);
  const entryA = entries.find(e => e.id === idA.trim());
  const entryB = entries.find(e => e.id === idB.trim());
  if (!entryA || !entryB) {
    return { ok: false, error: 'One or both scorecard entries were not found.' };
  }
  const diff = (a, b) => (typeof a === 'number' && Number.isFinite(a) && typeof b === 'number' && Number.isFinite(b))
    ? Number((b - a).toFixed(2))
    : null;
  return {
    ok: true,
    entryA,
    entryB,
    deltas: {
      latencyMs: diff(entryA.latencyMs, entryB.latencyMs),
      jitterMs: diff(entryA.jitterMs, entryB.jitterMs),
      bufferbloatMs: diff(entryA.bufferbloatMs, entryB.bufferbloatMs),
      downloadMbps: diff(entryA.downloadMbps, entryB.downloadMbps),
      uploadMbps: diff(entryA.uploadMbps, entryB.uploadMbps)
    }
  };
}

function clearNetworkScorecard(userDataPath) {
  try {
    writeJsonAtomicSync(resolveScorecardPath(userDataPath), []);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  KNOWN_DNS_ASNS,
  MAX_NETWORK_SCORECARD_ENTRIES,
  normalizeAsn,
  mapAsnToProvider,
  detectExpectedProvider,
  parseAkahelpTxtRecords,
  classifyLeakVerdict,
  runDnsLeakTest,
  getLastDnsLeakAudit,
  recordNetworkScorecardEntry,
  getNetworkScorecard,
  compareNetworkScorecardEntries,
  clearNetworkScorecard
};
