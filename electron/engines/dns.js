const fs = require('fs');
const path = require('path');
const https = require('https');
const dns = require('dns');
const net = require('net');
const { runPowerShell, safeStr, safeStrArray, escapePsSingle, isPrivateOrRestrictedHost } = require('./system-info');
const {
  parseLastJsonPayload,
  writeJsonAtomicSync,
  readJsonResilientSync,
  encryptSecretValue,
  decryptSecretValue
} = require('./engine-utils');
const configLedger = require('./config-ledger');
const appPaths = require('./app-paths');

// Top-ranking public and privacy DNS presets
const PRESETS = {
  cloudflare: {
    id: 'cloudflare',
    name: 'Cloudflare (1.1.1.1)',
    description: 'Fastest privacy-first DNS with zero logging.',
    ipv4: ['1.1.1.1', '1.0.0.1'],
    ipv6: ['2606:4700:4700::1111', '2606:4700:4700::1001'],
    doh: 'https://cloudflare-dns.com/dns-query'
  },
  cloudflare_security: {
    id: 'cloudflare_security',
    name: 'Cloudflare (Malware Blocking)',
    description: 'Blocks malware and phishing domains automatically.',
    ipv4: ['1.1.1.2', '1.0.0.2'],
    ipv6: ['2606:4700:4700::1112', '2606:4700:4700::1002'],
    doh: 'https://security.cloudflare-dns.com/dns-query'
  },
  google: {
    id: 'google',
    name: 'Google Public DNS',
    description: 'Global, reliable DNS resolution by Google.',
    ipv4: ['8.8.8.8', '8.8.4.4'],
    ipv6: ['2001:4860:4860::8888', '2001:4860:4860::8844'],
    doh: 'https://dns.google/dns-query'
  },
  quad9: {
    id: 'quad9',
    name: 'Quad9 (Threat Blocking)',
    description: 'High-security DNS with automated cyber threat protection.',
    ipv4: ['9.9.9.9', '149.112.112.112'],
    ipv6: ['2620:fe::fe', '2620:fe::9'],
    doh: 'https://dns.quad9.net/dns-query'
  },
  adguard: {
    id: 'adguard',
    name: 'AdGuard Default',
    description: 'Blocks ads, tracking, and phishing.',
    ipv4: ['94.140.14.14', '94.140.15.15'],
    ipv6: ['2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff'],
    doh: 'https://dns.adguard-dns.com/dns-query'
  },
  opendns: {
    id: 'opendns',
    name: 'OpenDNS Home',
    description: 'Reliable cloud DNS with phishing and fraud protection.',
    ipv4: ['208.67.222.222', '208.67.220.220'],
    ipv6: ['2620:119:35::35', '2620:119:53::53'],
    doh: 'https://doh.opendns.com/dns-query'
  },
  controld: {
    id: 'controld',
    name: 'Control D',
    description: 'Modern anycast DNS service.',
    ipv4: ['76.76.2.0', '76.76.10.0'],
    ipv6: ['2606:1a40::', '2606:1a40:1::'],
    doh: 'https://freedns.controld.com/p0'
  }
};

// Benchmark list containing top public DNS resolvers
const BENCHMARK_DNS_SERVERS = [
  { id: 'nextdns', name: 'NextDNS Anycast', host: '45.90.28.0', ipv4: ['45.90.28.0', '45.90.30.0'], ipv6: ['2a07:a8c0::', '2a07:a8c1::'], doh: 'https://dns.nextdns.io/dns-query', provider: 'NextDNS', desc: 'Customizable Cloud DoH DNS' },
  { id: 'cloudflare', name: 'Cloudflare (1.1.1.1)', host: '1.1.1.1', ipv4: ['1.1.1.1', '1.0.0.1'], ipv6: ['2606:4700:4700::1111', '2606:4700:4700::1001'], doh: 'https://cloudflare-dns.com/dns-query', provider: 'Cloudflare', desc: 'Fastest Privacy DNS' },
  { id: 'cloudflare_sec', name: 'Cloudflare Security', host: '1.1.1.2', ipv4: ['1.1.1.2', '1.0.0.2'], ipv6: ['2606:4700:4700::1112', '2606:4700:4700::1002'], doh: 'https://security.cloudflare-dns.com/dns-query', provider: 'Cloudflare', desc: 'Malware & Phishing Block' },
  { id: 'google', name: 'Google Public DNS', host: '8.8.8.8', ipv4: ['8.8.8.8', '8.8.4.4'], ipv6: ['2001:4860:4860::8888', '2001:4860:4860::8844'], doh: 'https://dns.google/dns-query', provider: 'Google', desc: 'Global Anycast Resiliency' },
  { id: 'quad9', name: 'Quad9 Threat Block', host: '9.9.9.9', ipv4: ['9.9.9.9', '149.112.112.112'], ipv6: ['2620:fe::fe', '2620:fe::9'], doh: 'https://dns.quad9.net/dns-query', provider: 'Quad9', desc: 'Threat Intelligence Security' },
  { id: 'adguard', name: 'AdGuard Default', host: '94.140.14.14', ipv4: ['94.140.14.14', '94.140.15.15'], ipv6: ['2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff'], doh: 'https://dns.adguard-dns.com/dns-query', provider: 'AdGuard', desc: 'Ad & Tracker Filtering' },
  { id: 'opendns', name: 'OpenDNS Home', host: '208.67.222.222', ipv4: ['208.67.222.222', '208.67.220.220'], ipv6: ['2620:119:35::35', '2620:119:53::53'], doh: 'https://doh.opendns.com/dns-query', provider: 'Cisco', desc: 'Content Filtering & Reliability' },
  { id: 'controld', name: 'Control D', host: '76.76.2.0', ipv4: ['76.76.2.0', '76.76.10.0'], ipv6: ['2606:1a40::', '2606:1a40:1::'], doh: 'https://freedns.controld.com/p0', provider: 'Control D', desc: 'Fast Modern Anycast' }
];

function sanitizeIpList(list, expectedVersion) {
  return (Array.isArray(list) ? list : [])
    .map(s => String(s ?? '').trim())
    .filter(s => net.isIP(s) === expectedVersion);
}

function isValidDohUrl(url, options = {}) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return false;
    if (parsed.username || parsed.password) return false;
    if (isPrivateOrRestrictedHost(parsed.hostname, options)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Gets path to the user's custom DNS profiles JSON file inside userDataPath.
 */
function getProfilesFilePath(userDataPath) {
  return appPaths.getCanonicalFilePath('dns_profiles.json', userDataPath);
}

/**
 * Loads user custom DNS profiles from persistent userDataPath (empty array by default).
 * Uses resilient atomic .bak fallback and transparently decrypts DPAPI-protected linkIpUrl fields.
 */
function loadCustomProfiles(userDataPath) {
  try {
    const file = getProfilesFilePath(userDataPath);
    const data = readJsonResilientSync(file, []);
    if (Array.isArray(data)) {
      return data
        .filter(p => p && typeof p === 'object')
        .map(p => {
          const clone = { ...p };
          if (clone.linkIpUrlEnc) {
            clone.linkIpUrl = decryptSecretValue(clone.linkIpUrlEnc);
            delete clone.linkIpUrlEnc;
          } else if (typeof clone.linkIpUrl === 'string' && clone.linkIpUrl.startsWith('dpapi:')) {
            clone.linkIpUrl = decryptSecretValue(clone.linkIpUrl);
          }
          return clone;
        });
    }
  } catch (e) {
    console.error('Error loading custom DNS profiles:', e);
  }
  return [];
}

/**
 * Saves custom DNS profiles atomically, encrypting sensitive NextDNS Linked-IP URLs with DPAPI when available.
 * Refuses silent plaintext fallback for linkIpUrl unless explicitly opted in.
 */
function saveCustomProfiles(profiles, userDataPath, options = {}) {
  try {
    const file = getProfilesFilePath(userDataPath);
    const list = [];
    for (const p of (Array.isArray(profiles) ? profiles : [])) {
      if (!p || typeof p !== 'object') continue;
      const out = { ...p };
      if (typeof out.linkIpUrl === 'string' && out.linkIpUrl.trim()) {
        const enc = encryptSecretValue(out.linkIpUrl.trim());
        if (enc.startsWith('dpapi:')) {
          out.linkIpUrlEnc = enc;
          delete out.linkIpUrl;
        } else if (!options.allowPlaintextFallback) {
          return {
            success: false,
            error: 'Secure OS credential storage (DPAPI) is unavailable; refusing to save Linked-IP URL in plaintext.'
          };
        }
      }
      list.push(out);
    }
    writeJsonAtomicSync(file, list);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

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
 * Syncs a user-configured NextDNS / Dynamic DNS HTTPS Linked IP URL.
 */
function syncNextDnsLinkedIp(url, options = {}) {
  const MAX_RESPONSE_BYTES = 16 * 1024;
  return new Promise((resolve) => {
    const targetUrl = String(url ?? '').trim();
    if (!isValidDohUrl(targetUrl)) {
      return resolve({
        success: false,
        error: 'Missing, non-HTTPS, or restricted/private Linked IP URL. Provide a valid public HTTPS Linked IP URL.'
      });
    }
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 6000;
    let settled = false;
    const done = (payload) => {
      if (!settled) {
        settled = true;
        resolve(payload);
      }
    };
    const req = https.get(targetUrl, { timeout: timeoutMs, lookup: safeDnsLookup }, (res) => {
      let data = '';
      let bytes = 0;
      res.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > MAX_RESPONSE_BYTES) {
          req.destroy(new Error('Response body exceeded safety cap'));
          return done({ success: false, error: 'Response body exceeded safety cap (16 KB)' });
        }
        data += chunk;
      });
      res.on('end', () => {
        const text = data.trim();
        done({
          success: res.statusCode >= 200 && res.statusCode < 300,
          statusCode: res.statusCode,
          linkedIp: text,
          message: res.statusCode >= 200 && res.statusCode < 300 ? `Linked IP updated to ${text}` : `Failed: HTTP ${res.statusCode}`
        });
      });
      res.on('error', (err) => {
        done({ success: false, error: err.message });
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error('Request timed out (6s)'));
      done({ success: false, error: 'Request timed out (6s)' });
    });
    req.on('error', (err) => {
      done({ success: false, error: err.message });
    });
  });
}

function buildSetDnsScript(adapterName, validIpv4 = [], validIpv6 = [], dohTemplate = '') {
  const safeAdapter = escapePsSingle(adapterName);
  const allServers = [...validIpv4, ...validIpv6];
  const formattedServers = allServers.map(s => `'${s}'`).join(',');
  const safeDoh = escapePsSingle(dohTemplate);

  return `
    $ErrorActionPreference = 'Stop'
    try {
      $adapterName = '${safeAdapter}'
      $targetGuids = @()
      $adapter = Get-NetAdapter -Name $adapterName -ErrorAction SilentlyContinue
      if ($adapter -and $adapter.InterfaceGuid) {
        $targetGuids += $adapter.InterfaceGuid
      }

      $appliedPrimary = $false
      try {
        Set-DnsClientServerAddress -InterfaceAlias $adapterName -ServerAddresses @(${formattedServers}) -ErrorAction Stop
        $appliedPrimary = $true
      } catch {
        try {
          $primary4 = ${validIpv4.length > 0 ? `'${validIpv4[0]}'` : '$null'}
          $secondary4 = ${validIpv4.length > 1 ? `'${validIpv4[1]}'` : '$null'}
          if ($primary4) {
            & netsh.exe interface ipv4 set dns ("name=" + $adapterName) static $primary4 primary 2>$null | Out-Null
            if ($secondary4) {
              & netsh.exe interface ipv4 add dns ("name=" + $adapterName) $secondary4 index=2 2>$null | Out-Null
            }
            $appliedPrimary = $true
          }
          $primary6 = ${validIpv6.length > 0 ? `'${validIpv6[0]}'` : '$null'}
          $secondary6 = ${validIpv6.length > 1 ? `'${validIpv6[1]}'` : '$null'}
          if ($primary6) {
            & netsh.exe interface ipv6 set dns ("name=" + $adapterName) static $primary6 primary 2>$null | Out-Null
            if ($secondary6) {
              & netsh.exe interface ipv6 add dns ("name=" + $adapterName) $secondary6 index=2 2>$null | Out-Null
            }
            $appliedPrimary = $true
          }
        } catch {}
      }

      if (-not $appliedPrimary) {
        throw "Failed to configure DNS addresses on '$adapterName'. Administrator privileges are required."
      }

      ${dohTemplate ? `
        $dohTemplate = '${safeDoh}'
        $serversToRegister = @(${formattedServers})
        $ipv4Servers = @(${validIpv4.map(s => `'${s}'`).join(',')})
        $ipv6Servers = @(${validIpv6.map(s => `'${s}'`).join(',')})

        foreach ($srv in $serversToRegister) {
          try {
            $existing = Get-DnsClientDohServerAddress -ServerAddress $srv -ErrorAction SilentlyContinue
            if ($existing) {
              Set-DnsClientDohServerAddress -ServerAddress $srv -DohTemplate $dohTemplate -AllowFallbackToUdp $true -AutoUpgrade $true -ErrorAction SilentlyContinue
            } else {
              Add-DnsClientDohServerAddress -ServerAddress $srv -DohTemplate $dohTemplate -AllowFallbackToUdp $true -AutoUpgrade $true -ErrorAction SilentlyContinue
            }
          } catch {}

          try {
            & netsh.exe dns add encryption ("server=" + $srv) ("dohtemplate=" + $dohTemplate) autoupgrade=yes udpfallback=yes 2>$null | Out-Null
          } catch {}
          try {
            & netsh.exe dns set encryption ("server=" + $srv) ("dohtemplate=" + $dohTemplate) autoupgrade=yes udpfallback=yes 2>$null | Out-Null
          } catch {}

          try {
            $regKey = "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Dnscache\\Parameters\\DohWellKnownServers\\$srv"
            $dwkExisted = Test-Path -LiteralPath $regKey
            if (-not $dwkExisted) {
              New-Item -Path $regKey -Force | Out-Null
              Write-Output "DWK_CREATED:$srv"
            }
            Set-ItemProperty -LiteralPath $regKey -Name "Template" -Value $dohTemplate -Force -ErrorAction SilentlyContinue
            Set-ItemProperty -LiteralPath $regKey -Name "Flags" -Value 12 -Type DWord -Force -ErrorAction SilentlyContinue
          } catch {}
        }

        foreach ($guid in $targetGuids) {
          $basePath = "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Dnscache\\InterfaceSpecificParameters\\$guid\\DohInterfaceSettings"
          if (!(Test-Path -LiteralPath $basePath)) {
            New-Item -Path $basePath -Force -ErrorAction SilentlyContinue | Out-Null
          }

          if ($ipv4Servers.Count -gt 0) {
            $dohPath = "$basePath\\Doh"
            if (!(Test-Path -LiteralPath $dohPath)) {
              New-Item -Path $dohPath -Force -ErrorAction SilentlyContinue | Out-Null
            }
            foreach ($ip in $ipv4Servers) {
              $srvKey = "$dohPath\\$ip"
              if (!(Test-Path -LiteralPath $srvKey)) {
                New-Item -Path $srvKey -Force -ErrorAction SilentlyContinue | Out-Null
              }
              New-ItemProperty -LiteralPath $srvKey -Name "DohFlags" -Value 1 -PropertyType QWord -Force -ErrorAction SilentlyContinue | Out-Null
              Set-ItemProperty -LiteralPath $srvKey -Name "DohFlags" -Value 1 -ErrorAction SilentlyContinue
              New-ItemProperty -LiteralPath $srvKey -Name "DohTemplate" -Value $dohTemplate -PropertyType String -Force -ErrorAction SilentlyContinue | Out-Null
              Set-ItemProperty -LiteralPath $srvKey -Name "DohTemplate" -Value $dohTemplate -ErrorAction SilentlyContinue
              New-ItemProperty -LiteralPath $srvKey -Name "DohAutoUpgrade" -Value 1 -PropertyType DWord -Force -ErrorAction SilentlyContinue | Out-Null
              Set-ItemProperty -LiteralPath $srvKey -Name "DohAutoUpgrade" -Value 1 -ErrorAction SilentlyContinue
            }
          }

          if ($ipv6Servers.Count -gt 0) {
            $doh6Path = "$basePath\\Doh6"
            if (!(Test-Path -LiteralPath $doh6Path)) {
              New-Item -Path $doh6Path -Force -ErrorAction SilentlyContinue | Out-Null
            }
            foreach ($ip in $ipv6Servers) {
              $srvKey = "$doh6Path\\$ip"
              if (!(Test-Path -LiteralPath $srvKey)) {
                New-Item -Path $srvKey -Force -ErrorAction SilentlyContinue | Out-Null
              }
              New-ItemProperty -LiteralPath $srvKey -Name "DohFlags" -Value 1 -PropertyType QWord -Force -ErrorAction SilentlyContinue | Out-Null
              Set-ItemProperty -LiteralPath $srvKey -Name "DohFlags" -Value 1 -ErrorAction SilentlyContinue
              New-ItemProperty -LiteralPath $srvKey -Name "DohTemplate" -Value $dohTemplate -PropertyType String -Force -ErrorAction SilentlyContinue | Out-Null
              Set-ItemProperty -LiteralPath $srvKey -Name "DohTemplate" -Value $dohTemplate -ErrorAction SilentlyContinue
              New-ItemProperty -LiteralPath $srvKey -Name "DohAutoUpgrade" -Value 1 -PropertyType DWord -Force -ErrorAction SilentlyContinue | Out-Null
              Set-ItemProperty -LiteralPath $srvKey -Name "DohAutoUpgrade" -Value 1 -ErrorAction SilentlyContinue
            }
          }
        }
      ` : ''}

      Clear-DnsClientCache -ErrorAction SilentlyContinue
      & ipconfig.exe /flushdns | Out-Null
      "SUCCESS"
    } catch {
      Write-Error $_.Exception.Message
    }
  `;
}

function normalizeDnsLedgerState(state) {
  if (!state || typeof state !== 'object' || state.isDhcp) {
    return {
      isDhcp: true,
      ipv4: [],
      ipv6: [],
      dohActive: false,
      dohTemplate: null,
      interfaceGuid: state?.interfaceGuid || null
    };
  }
  return {
    isDhcp: false,
    ipv4: Array.isArray(state.ipv4) ? [...state.ipv4] : [],
    ipv6: Array.isArray(state.ipv6) ? [...state.ipv6] : [],
    dohActive: Boolean(state.dohActive),
    dohTemplate: state.dohTemplate || null,
    interfaceGuid: state.interfaceGuid || null
  };
}

/**
 * Applies DNS servers to the target adapter (IPv4, IPv6) and configures Windows 11 Native DoH strictly on that adapter.
 */
async function setDnsServers(adapterName, ipv4Servers = [], ipv6Servers = [], options = {}) {
  if (!adapterName) {
    return { success: false, error: 'No adapter specified.' };
  }

  const validIpv4 = sanitizeIpList(ipv4Servers, 4);
  const validIpv6 = sanitizeIpList(ipv6Servers, 6);
  const allServers = [...validIpv4, ...validIpv6];
  if (allServers.length === 0) {
    return { success: false, error: 'No valid IPv4 or IPv6 DNS server addresses provided.' };
  }

  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const getCurrentDnsFn = typeof options.getCurrentDnsFn === 'function' ? options.getCurrentDnsFn : getCurrentDns;
  const ledgerId = `dns_adapter:${adapterName}`;
  let preState = null;
  if (!options.skipLedger && !configLedger.hasLedgerEntry(ledgerId, options.userDataPath)) {
    try {
      preState = await getCurrentDnsFn(adapterName, options.userDataPath);
    } catch {}
  }

  const dohTemplate = isValidDohUrl(options.dohTemplate) ? options.dohTemplate.trim() : '';
  const script = buildSetDnsScript(adapterName, validIpv4, validIpv6, dohTemplate);

  const result = await runPs(script);
  const stdoutText = typeof result?.stdout === 'string' ? result.stdout : '';
  const success = Boolean(result && stdoutText.includes('SUCCESS'));
  const createdWellKnownServers = [];
  for (const m of stdoutText.matchAll(/^DWK_CREATED:([^\r\n]+)$/gm)) {
    const srvIp = m[1].trim();
    if (net.isIP(srvIp)) createdWellKnownServers.push(srvIp);
  }
  const ipv6DhcpWarning = (validIpv4.length > 0 && validIpv6.length === 0)
    ? 'IPv4-only DNS applied; IPv6 DNS servers were left unchanged and DHCPv6/router IPv6 DNS may still handle IPv6 queries.'
    : null;
  try { require('./network').invalidateAdaptersCache?.(); } catch {}

  if (success && !options.skipLedger) {
    await configLedger.recordSuiteChange({
      id: ledgerId,
      kind: 'dns_adapter',
      target: adapterName,
      label: `DNS Profile (${adapterName})`,
      category: 'Network & DNS',
      originalState: normalizeDnsLedgerState(preState),
      currentState: {
        ...normalizeDnsLedgerState({
          isDhcp: false,
          ipv4: validIpv4,
          ipv6: validIpv6,
          dohActive: Boolean(dohTemplate),
          dohTemplate: dohTemplate || null
        }),
        createdWellKnownServers
      },
      reversible: true
    }, options.userDataPath).catch(() => {});
  }

  return {
    success,
    command: `Set-DnsClientServerAddress on "${adapterName}" with DoH`,
    stdout: stdoutText,
    stderr: result?.stderr || '',
    dohConfigured: Boolean(dohTemplate && success),
    dohTemplate: dohTemplate || null,
    createdWellKnownServers,
    warning: ipv6DhcpWarning,
    error: success ? null : (result?.stderr || 'Failed to set DNS. Please run as Administrator.')
  };
}

function buildRevertDnsScript(adapterName, family = 'all', interfaceGuid = '', createdWellKnownServers = []) {
  const safeAdapter = escapePsSingle(adapterName);
  const safeGuid = escapePsSingle(interfaceGuid || '');
  const targetFamily = family === 'ipv4' || family === 'ipv6' ? family : 'all';
  const safeWellKnown = (Array.isArray(createdWellKnownServers) ? createdWellKnownServers : [])
    .map(s => String(s || '').trim())
    .filter(s => net.isIP(s) > 0);
  const wellKnownCleanup = (targetFamily === 'all' && safeWellKnown.length > 0)
    ? safeWellKnown.map(ip => `
        try {
          Remove-DnsClientDohServerAddress -ServerAddress '${ip}' -ErrorAction SilentlyContinue
        } catch {}
        try {
          $dwkKey = "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Dnscache\\Parameters\\DohWellKnownServers\\${ip}"
          if (Test-Path -LiteralPath $dwkKey) { Remove-Item -LiteralPath $dwkKey -Recurse -Force -ErrorAction SilentlyContinue }
        } catch {}`).join('\n')
    : '';

  const resetCommands = targetFamily === 'ipv4'
    ? `& netsh.exe interface ip set dns ("name=" + $adapterName) dhcp 2>$null | Out-Null`
    : targetFamily === 'ipv6'
    ? `& netsh.exe interface ipv6 set dns ("name=" + $adapterName) dhcp 2>$null | Out-Null`
    : `Set-DnsClientServerAddress -InterfaceAlias $adapterName -ResetServerAddresses
      & netsh.exe interface ip set dns ("name=" + $adapterName) dhcp 2>$null | Out-Null
      & netsh.exe interface ipv6 set dns ("name=" + $adapterName) dhcp 2>$null | Out-Null`;

  const dohCleanup = targetFamily === 'ipv4'
    ? `if (Test-Path -LiteralPath "$basePath\\Doh") {
            Get-ChildItem -LiteralPath "$basePath\\Doh" -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
          }`
    : targetFamily === 'ipv6'
    ? `if (Test-Path -LiteralPath "$basePath\\Doh6") {
            Get-ChildItem -LiteralPath "$basePath\\Doh6" -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
          }`
    : `if (Test-Path -LiteralPath "$basePath\\Doh") {
            Get-ChildItem -LiteralPath "$basePath\\Doh" -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
          }
          if (Test-Path -LiteralPath "$basePath\\Doh6") {
            Get-ChildItem -LiteralPath "$basePath\\Doh6" -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
          }`;

  return `
    $ErrorActionPreference = 'Stop'
    try {
      $adapterName = '${safeAdapter}'
      $hintGuid = '${safeGuid}'
      $adapter = Get-NetAdapter -Name $adapterName -ErrorAction SilentlyContinue
      if (-not $adapter -and $hintGuid) {
        $adapter = Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceGuid -ieq $hintGuid } | Select-Object -First 1
        if ($adapter -and $adapter.Name) { $adapterName = $adapter.Name }
      }
      ${resetCommands}

      if ($adapter -and $adapter.InterfaceGuid) {
        $guid = $adapter.InterfaceGuid
        try {
          $basePath = "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Dnscache\\InterfaceSpecificParameters\\$guid\\DohInterfaceSettings"
          ${dohCleanup}
        } catch {}
      }
      ${wellKnownCleanup}

      Clear-DnsClientCache -ErrorAction SilentlyContinue
      & ipconfig.exe /flushdns | Out-Null
      "SUCCESS"
    } catch {
      Write-Error $_.Exception.Message
    }
  `;
}

/**
 * Turns off custom DNS profiles on the selected adapter and reverts it to DHCP Automatic.
 * Supports options.family: 'all' (default), 'ipv4', or 'ipv6'.
 */
async function revertToDefaultDns(adapterName, options = {}) {
  if (!adapterName) {
    return { success: false, error: 'No adapter specified.' };
  }

  const family = options.family === 'ipv4' || options.family === 'ipv6' ? options.family : 'all';
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const getCurrentDnsFn = typeof options.getCurrentDnsFn === 'function' ? options.getCurrentDnsFn : getCurrentDns;
  const ledgerId = `dns_adapter:${adapterName}`;
  let preState = null;
  if (!options.skipLedger && !configLedger.hasLedgerEntry(ledgerId, options.userDataPath)) {
    try {
      preState = await getCurrentDnsFn(adapterName, options.userDataPath);
    } catch {}
  }

  let createdWellKnownServers = Array.isArray(options.createdWellKnownServers) ? options.createdWellKnownServers : [];
  if (createdWellKnownServers.length === 0 && typeof configLedger.getSuiteConfigLedger === 'function') {
    try {
      const ledger = configLedger.getSuiteConfigLedger(options.userDataPath);
      const entry = (ledger?.entries || []).find(e => e && e.id === ledgerId);
      if (Array.isArray(entry?.currentState?.createdWellKnownServers)) {
        createdWellKnownServers = entry.currentState.createdWellKnownServers;
      }
    } catch {}
  }

  const script = buildRevertDnsScript(adapterName, family, options.interfaceGuid || preState?.interfaceGuid || '', createdWellKnownServers);
  const result = await runPs(script);
  const success = Boolean(result && typeof result.stdout === 'string' && result.stdout.includes('SUCCESS'));
  try { require('./network').invalidateAdaptersCache?.(); } catch {}

  if (success && !options.skipLedger) {
    let postState = { isDhcp: true };
    if (family !== 'all') {
      try {
        postState = await getCurrentDnsFn(adapterName, options.userDataPath);
      } catch {}
    }
    await configLedger.recordSuiteChange({
      id: ledgerId,
      kind: 'dns_adapter',
      target: adapterName,
      label: `DNS Profile (${adapterName})`,
      category: 'Network & DNS',
      originalState: normalizeDnsLedgerState(preState),
      currentState: normalizeDnsLedgerState(postState),
      reversible: true
    }, options.userDataPath).catch(() => {});
  }

  const familyLabel = family === 'ipv4' ? 'IPv4 DNS' : family === 'ipv6' ? 'IPv6 DNS' : 'DNS';
  return {
    success,
    family,
    command: `Revert ${familyLabel} to DHCP on "${adapterName}"`,
    stdout: result?.stdout || '',
    stderr: result?.stderr || '',
    error: success ? null : (result?.stderr || 'Failed to revert DNS. Please run as Administrator.')
  };
}

/**
 * Gets real-time active DNS addresses and DoH status configured on an adapter.
 */
async function getCurrentDns(adapterName, userDataPath) {
  if (!adapterName) {
    return {
      ipv4: [],
      ipv6: [],
      isDhcp: true,
      ipv4IsDhcp: true,
      ipv6IsDhcp: true,
      currentPreset: 'dhcp',
      presetName: 'Automatic (DHCP / Router Default)',
      dohActive: false,
      doh4Active: false,
      doh6Active: false,
      dohTemplate: null
    };
  }

  const safeAdapter = escapePsSingle(adapterName);
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $adapterName = '${safeAdapter}'

    $netshOut = (& netsh.exe interface ip show dns ("name=" + $adapterName) 2>$null | Out-String)
    $isStatic = $netshOut -match "Statically Configured DNS Servers"
    $isDhcpByNetsh = $netshOut -match "DNS servers configured through DHCP"

    $netsh6Out = (& netsh.exe interface ipv6 show dns ("name=" + $adapterName) 2>$null | Out-String)
    $isStatic6 = $netsh6Out -match "Statically Configured DNS Servers"
    $isDhcp6ByNetsh = $netsh6Out -match "DNS servers configured through DHCP"

    $dns = Get-DnsClientServerAddress -InterfaceAlias $adapterName -ErrorAction SilentlyContinue
    $ipv4 = @()
    $ipv6 = @()
    foreach ($d in $dns) {
      if ($d.AddressFamily -eq 2 -and $d.ServerAddresses) { $ipv4 += $d.ServerAddresses }
      if ($d.AddressFamily -eq 23 -and $d.ServerAddresses) { $ipv6 += $d.ServerAddresses }
    }

    $ipConfig = Get-NetIPConfiguration -InterfaceAlias $adapterName -ErrorAction SilentlyContinue
    $gateway = if ($ipConfig.IPv4DefaultGateway) { $ipConfig.IPv4DefaultGateway.NextHop } else { "" }

    $dohEntries = Get-DnsClientDohServerAddress -ErrorAction SilentlyContinue
    $activeDohTemplate = ""
    foreach ($ip in ($ipv4 + $ipv6)) {
      $match = $dohEntries | Where-Object { $_.ServerAddress -eq $ip }
      if ($match -and $match.DohTemplate) {
        $activeDohTemplate = $match.DohTemplate
        break
      }
    }

    $adapter = Get-NetAdapter -Name $adapterName -ErrorAction SilentlyContinue
    $guid = if ($adapter) { $adapter.InterfaceGuid } else { "" }
    $doh4Active = $false
    $doh6Active = $false
    if ($guid) {
      $doh4Items = Get-ChildItem -LiteralPath "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Dnscache\\InterfaceSpecificParameters\\$guid\\DohInterfaceSettings\\Doh" -ErrorAction SilentlyContinue
      $doh6Items = Get-ChildItem -LiteralPath "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Dnscache\\InterfaceSpecificParameters\\$guid\\DohInterfaceSettings\\Doh6" -ErrorAction SilentlyContinue
      if ($doh4Items) { $doh4Active = $true }
      if ($doh6Items) { $doh6Active = $true }
    }
    $interfaceDohActive = $doh4Active -or $doh6Active

    [PSCustomObject]@{
      IPv4 = $ipv4
      IPv6 = $ipv6
      InterfaceGuid = $guid
      IsStatic = $isStatic
      IsDhcpByNetsh = $isDhcpByNetsh
      IsStatic6 = $isStatic6
      IsDhcp6ByNetsh = $isDhcp6ByNetsh
      DefaultGateway = $gateway
      ActiveDohTemplate = $activeDohTemplate
      InterfaceDohActive = $interfaceDohActive
      Doh4Active = $doh4Active
      Doh6Active = $doh6Active
    } | ConvertTo-Json
  `;

  const result = await runPowerShell(script);
  if (!result.stdout) {
    return {
      ipv4: [],
      ipv6: [],
      interfaceGuid: null,
      isDhcp: true,
      ipv4IsDhcp: true,
      ipv6IsDhcp: true,
      currentPreset: 'dhcp',
      presetName: 'Automatic (DHCP / Router Default)',
      dohActive: false,
      doh4Active: false,
      doh6Active: false,
      dohTemplate: null
    };
  }

  try {
    const data = parseLastJsonPayload(result.stdout, {});
    const ipv4 = safeStrArray(data.IPv4);
    const ipv6 = safeStrArray(data.IPv6);
    const interfaceGuid = safeStr(data.InterfaceGuid) || null;
    const gateway = safeStr(data.DefaultGateway);
    const isStatic = Boolean(data.IsStatic);
    const isDhcpByNetsh = Boolean(data.IsDhcpByNetsh);
    const isStatic6 = Boolean(data.IsStatic6);
    const isDhcp6ByNetsh = Boolean(data.IsDhcp6ByNetsh);
    const activeDohTemplate = safeStr(data.ActiveDohTemplate) || null;
    const doh4Active = Boolean(data.Doh4Active);
    const doh6Active = Boolean(data.Doh6Active);

    const isNextDns4 = ipv4.some(ip => ip.startsWith('45.90.28.') || ip.startsWith('45.90.30.'));
    const isNextDns6 = ipv6.some(ip => ip.toLowerCase().startsWith('2a07:a8c'));
    const isNextDns = isNextDns4 || isNextDns6;

    const isCloudflare4 = ipv4.includes('1.1.1.1') || ipv4.includes('1.0.0.1');
    const isCloudflare6 = ipv6.includes('2606:4700:4700::1111') || ipv6.includes('2606:4700:4700::1001');
    const isCloudflare = isCloudflare4 || isCloudflare6;

    const isCloudflareSec4 = ipv4.includes('1.1.1.2') || ipv4.includes('1.0.0.2');
    const isCloudflareSec6 = ipv6.includes('2606:4700:4700::1112') || ipv6.includes('2606:4700:4700::1002');
    const isCloudflareSec = isCloudflareSec4 || isCloudflareSec6;

    const isGoogle4 = ipv4.includes('8.8.8.8') || ipv4.includes('8.8.4.4');
    const isGoogle6 = ipv6.includes('2001:4860:4860::8888') || ipv6.includes('2001:4860:4860::8844');
    const isGoogle = isGoogle4 || isGoogle6;

    const isQuad94 = ipv4.includes('9.9.9.9') || ipv4.includes('149.112.112.112');
    const isQuad96 = ipv6.includes('2620:fe::fe') || ipv6.includes('2620:fe::9');
    const isQuad9 = isQuad94 || isQuad96;

    const isAdGuard4 = ipv4.includes('94.140.14.14') || ipv4.includes('94.140.15.15');
    const isAdGuard6 = ipv6.includes('2a10:50c0::ad1:ff') || ipv6.includes('2a10:50c0::ad2:ff');
    const isAdGuard = isAdGuard4 || isAdGuard6;

    const isOpenDns4 = ipv4.includes('208.67.222.222') || ipv4.includes('208.67.220.220');
    const isOpenDns6 = ipv6.includes('2620:119:35::35') || ipv6.includes('2620:119:53::53');
    const isOpenDns = isOpenDns4 || isOpenDns6;

    const isControlD4 = ipv4.includes('76.76.2.0') || ipv4.includes('76.76.10.0');
    const isControlD6 = ipv6.includes('2606:1a40::') || ipv6.includes('2606:1a40:1::');
    const isControlD = isControlD4 || isControlD6;

    const isRouterIp = ipv4.some(ip => ip === gateway || ip.startsWith('192.168.') || ip.startsWith('10.') || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip));
    const isRouterIp6 = ipv6.some(ip => /^fe80:/i.test(ip) || /^f[cd][0-9a-f]{2}:/i.test(ip));

    let currentPreset = 'custom';
    let presetName = 'Custom DNS Override';
    let matchedProfile = null;
    let matchedProfileIpv4 = false;
    let matchedProfileIpv6 = false;

    const customProfiles = loadCustomProfiles(userDataPath);
    for (const cp of customProfiles) {
      const matchIpv4 = Array.isArray(cp.ipv4) && cp.ipv4.length > 0 && cp.ipv4.some(ip => ipv4.includes(ip));
      const matchIpv6 = Array.isArray(cp.ipv6) && cp.ipv6.length > 0 && cp.ipv6.some(ip => ipv6.includes(ip));
      const matchDoh = cp.doh && activeDohTemplate && activeDohTemplate.toLowerCase().includes((cp.profileId || cp.doh).toLowerCase());
      if (matchIpv4 || matchIpv6 || matchDoh) {
        currentPreset = cp.id || cp.profileId;
        presetName = cp.name;
        matchedProfile = cp;
        matchedProfileIpv4 = matchIpv4;
        matchedProfileIpv6 = matchIpv6;
        break;
      }
    }

    const isKnownPublic4 = isNextDns4 || isCloudflare4 || isCloudflareSec4 || isGoogle4 || isQuad94 || isAdGuard4 || isOpenDns4 || isControlD4 || matchedProfileIpv4;
    const isKnownPublic6 = isNextDns6 || isCloudflare6 || isCloudflareSec6 || isGoogle6 || isQuad96 || isAdGuard6 || isOpenDns6 || isControlD6 || matchedProfileIpv6;

    const ipv4IsDhcp = (!isStatic || isDhcpByNetsh || isRouterIp) && !isKnownPublic4;
    const ipv6IsDhcp = (!isStatic6 || isDhcp6ByNetsh || (isRouterIp6 && !isStatic6)) && !isKnownPublic6;
    const isDhcp = ipv4IsDhcp && ipv6IsDhcp;

    if (!matchedProfile) {
      if (isNextDns) {
        currentPreset = 'nextdns';
        presetName = 'NextDNS Private Profile';
      } else if (isCloudflare) {
        currentPreset = 'cloudflare';
        presetName = 'Cloudflare (1.1.1.1)';
      } else if (isCloudflareSec) {
        currentPreset = 'cloudflare_security';
        presetName = 'Cloudflare Malware Block';
      } else if (isGoogle) {
        currentPreset = 'google';
        presetName = 'Google Public DNS (8.8.8.8)';
      } else if (isQuad9) {
        currentPreset = 'quad9';
        presetName = 'Quad9 Threat Block (9.9.9.9)';
      } else if (isAdGuard) {
        currentPreset = 'adguard';
        presetName = 'AdGuard Default';
      } else if (isOpenDns) {
        currentPreset = 'opendns';
        presetName = 'OpenDNS Home';
      } else if (isControlD) {
        currentPreset = 'controld';
        presetName = 'Control D';
      } else if (isDhcp) {
        currentPreset = 'dhcp';
        presetName = `Default (Router DHCP - ${gateway || (ipv4[0] || 'Auto')})`;
      }
    }

    const dohActive = Boolean(data.InterfaceDohActive) || Boolean(activeDohTemplate) || (matchedProfile && Boolean(matchedProfile.doh));

    return {
      ipv4,
      ipv6,
      interfaceGuid,
      isDhcp,
      ipv4IsDhcp,
      ipv6IsDhcp,
      currentPreset,
      presetName,
      matchedProfileId: matchedProfile ? matchedProfile.id : null,
      defaultGateway: gateway,
      dohActive,
      doh4Active,
      doh6Active,
      dohTemplate: activeDohTemplate || (matchedProfile ? matchedProfile.doh : null)
    };
  } catch {
    return {
      ipv4: [],
      ipv6: [],
      interfaceGuid: null,
      isDhcp: true,
      ipv4IsDhcp: true,
      ipv6IsDhcp: true,
      currentPreset: 'dhcp',
      presetName: 'Automatic (DHCP / Router Default)',
      dohActive: false,
      doh4Active: false,
      doh6Active: false,
      dohTemplate: null
    };
  }
}

/**
 * Periodic scheduler for NextDNS / Dynamic DNS Linked-IP auto-refresh.
 * Never logs or exposes the Linked-IP token URL.
 */
function createLinkedIpAutoRefresher({ userDataPath = undefined, syncFn = syncNextDnsLinkedIp, onSyncResult = null } = {}) {
  let timer = null;
  let intervalMinutes = 0;
  let lastSyncAt = null;
  let lastResult = null;
  let inFlight = false;

  async function runNow() {
    if (inFlight) {
      return { skipped: true, reason: 'in_flight', lastSyncAt, lastResult };
    }
    inFlight = true;
    try {
      const profiles = loadCustomProfiles(userDataPath);
      const urls = [...new Set(profiles.map(p => String(p?.linkIpUrl || '').trim()).filter(u => isValidDohUrl(u)))];
      if (urls.length === 0) {
        lastResult = { syncedCount: 0, totalUrls: 0, skipped: true };
        return lastResult;
      }
      let syncedCount = 0;
      for (const url of urls) {
        const res = await syncFn(url).catch(() => ({ success: false }));
        if (res && res.success) syncedCount++;
      }
      lastSyncAt = new Date().toISOString();
      lastResult = { syncedCount, totalUrls: urls.length, lastSyncAt };
      if (typeof onSyncResult === 'function') {
        try { onSyncResult(lastResult); } catch {}
      }
      return lastResult;
    } finally {
      inFlight = false;
    }
  }

  function configure(minutes) {
    const mins = Math.max(0, Math.min(1440, Math.round(Number(minutes) || 0)));
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    intervalMinutes = mins;
    if (mins > 0) {
      timer = setInterval(() => { runNow().catch(() => {}); }, mins * 60 * 1000);
      if (typeof timer.unref === 'function') timer.unref();
    }
    return getStatus();
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    intervalMinutes = 0;
  }

  function getStatus() {
    return { enabled: intervalMinutes > 0, intervalMinutes, lastSyncAt, lastResult };
  }

  return { configure, runNow, stop, getStatus };
}

module.exports = {
  PRESETS,
  BENCHMARK_DNS_SERVERS,
  isValidDohUrl,
  buildSetDnsScript,
  buildRevertDnsScript,
  loadCustomProfiles,
  saveCustomProfiles,
  syncNextDnsLinkedIp,
  setDnsServers,
  revertToDefaultDns,
  getCurrentDns,
  createLinkedIpAutoRefresher
};
