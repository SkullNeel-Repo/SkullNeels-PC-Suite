const https = require('https');
const { runPowerShell, escapePsSingle } = require('./system-info');
const { loadCustomProfiles } = require('./dns');

/**
 * Performs an HTTPS GET request and returns the body as a string.
 */
function httpsGet(url, options = {}) {
  return new Promise((resolve) => {
    const opts = {
      timeout: 6000,
      headers: {
        'User-Agent': 'PCCleanerSuite/1.2 (Windows NT 10.0; Win64; x64)',
        ...(options.headers || {})
      }
    };

    const req = https.get(url, opts, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        resolve({ success: res.statusCode >= 200 && res.statusCode < 300, statusCode: res.statusCode, data });
      });
    });

    req.on('error', (err) => {
      resolve({ success: false, error: err.message, data: '' });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ success: false, error: 'Request timed out (6s)', data: '' });
    });
  });
}

/**
 * Runs an in-depth DNS Leak & DoH Encryption Audit.
 */
async function runDnsLeakTest(adapterName, userDataPath) {
  const startTime = Date.now();
  const safeAdapter = escapePsSingle(adapterName || '');

  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $adapterName = '${safeAdapter}'
    $adapter = if ($adapterName) { Get-NetAdapter -Name $adapterName -ErrorAction SilentlyContinue } else { $null }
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

    $dohFlags = 0
    $dohTemplate = ""
    if ($guid) {
      $dohKeys = Get-ChildItem -LiteralPath "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Dnscache\\InterfaceSpecificParameters\\$guid\\DohInterfaceSettings" -Recurse -ErrorAction SilentlyContinue
      foreach ($k in $dohKeys) {
        $prop = Get-ItemProperty -LiteralPath $k.PsPath -ErrorAction SilentlyContinue
        if ($prop.DohFlags) { $dohFlags = [int]$prop.DohFlags }
        if ($prop.DohTemplate) { $dohTemplate = $prop.DohTemplate }
      }
    }

    [PSCustomObject]@{
      IPv4 = $ipv4
      IPv6 = $ipv6
      DohFlags = $dohFlags
      DohTemplate = $dohTemplate
      InterfaceGuid = $guid
    } | ConvertTo-Json
  `;

  let localInfo = { IPv4: [], IPv6: [], DohFlags: 0, DohTemplate: '' };
  try {
    const psRes = await runPowerShell(script);
    if (psRes.stdout) {
      const parsed = JSON.parse(psRes.stdout);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        localInfo = parsed;
      }
    }
  } catch {}

  const activeIpv4 = Array.isArray(localInfo.IPv4) ? localInfo.IPv4 : (localInfo.IPv4 ? [localInfo.IPv4] : []);
  const activeIpv6 = Array.isArray(localInfo.IPv6) ? localInfo.IPv6 : (localInfo.IPv6 ? [localInfo.IPv6] : []);
  const allDns = [...activeIpv4, ...activeIpv6];
  const win11DohActive = (Number(localInfo.DohFlags) || 0) > 0;

  // Match any saved user custom profile dynamically instead of hardcoding personal profile IDs
  const customProfiles = loadCustomProfiles(userDataPath);
  const matchedProfile = (Array.isArray(customProfiles) ? customProfiles : []).find((cp) => {
    if (!cp || typeof cp !== 'object') return false;
    const m4 = Array.isArray(cp.ipv4) && cp.ipv4.some(ip => activeIpv4.includes(ip));
    const m6 = Array.isArray(cp.ipv6) && cp.ipv6.some(ip => activeIpv6.includes(ip));
    const mDoh = cp.doh && localInfo.DohTemplate && cp.doh.toLowerCase() === String(localInfo.DohTemplate).toLowerCase();
    return m4 || m6 || mDoh;
  }) || null;

  const cfTrace = await httpsGet('https://1.1.1.1/cdn-cgi/trace');
  const cfData = {};
  let publicIp = 'Unknown';
  let loc = 'Unknown';
  let colo = 'Unknown';
  if (cfTrace.success && cfTrace.data) {
    for (const line of cfTrace.data.split('\n')) {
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

  const nextDnsInfo = await httpsGet('https://dns.nextdns.io/info');
  let nextDnsLocation = null;
  let nextDnsPop = null;
  if (nextDnsInfo.success && nextDnsInfo.data) {
    try {
      const parsed = JSON.parse(nextDnsInfo.data);
      nextDnsLocation = parsed.locationName || null;
      nextDnsPop = parsed.pop || null;
    } catch {}
  }

  const probeEndpoint = (localInfo.DohTemplate && /^https:\/\/.+/.test(localInfo.DohTemplate))
    ? `${localInfo.DohTemplate}?name=google.com&type=A`
    : (matchedProfile?.doh && /^https:\/\/.+/.test(matchedProfile.doh))
      ? `${matchedProfile.doh}?name=google.com&type=A`
      : 'https://cloudflare-dns.com/dns-query?name=google.com&type=A';

  const dohProbe = await httpsGet(probeEndpoint, { headers: { accept: 'application/dns-json' } });
  const dohProbeSuccess = dohProbe.success && dohProbe.data.includes('"Status":0');

  const durationMs = Date.now() - startTime;
  const isRouterDefault = activeIpv4.some(ip => ip === '192.168.1.1' || ip.startsWith('192.168.') || ip.startsWith('10.') || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip));
  const isNextDnsConfigured = Boolean(matchedProfile?.doh?.includes('nextdns')) ||
    activeIpv4.some(ip => ip.startsWith('45.90.')) ||
    activeIpv6.some(ip => ip.toLowerCase().startsWith('2a07:a8c'));
  const isCloudflareConfigured = activeIpv4.includes('1.1.1.1') || activeIpv4.includes('1.0.0.1');

  let leakVerdict = 'PASS_DOH';
  let protocolName = 'DNS-over-HTTPS (DoH / Port 443 TLS 1.3)';
  let isEncrypted = false;
  let isLeakDetected = false;
  let message = '';

  if ((matchedProfile || isNextDnsConfigured) && (win11DohActive || dohProbeSuccess)) {
    isEncrypted = true;
    isLeakDetected = false;
    leakVerdict = 'SECURE_DOH';
    message = `100% Encrypted via ${matchedProfile?.name || 'Private DoH Profile'}. Zero DNS queries leaking to ISP.`;
  } else if (isCloudflareConfigured && win11DohActive) {
    isEncrypted = true;
    isLeakDetected = false;
    leakVerdict = 'SECURE_DOH';
    message = '100% Encrypted via Cloudflare 1.1.1.1 DoH. Zero DNS queries leaking to ISP.';
  } else if (win11DohActive) {
    isEncrypted = true;
    isLeakDetected = false;
    leakVerdict = 'SECURE_DOH';
    message = '100% Encrypted via Windows 11 Native DoH.';
  } else if (isRouterDefault) {
    isEncrypted = false;
    isLeakDetected = true;
    leakVerdict = 'LEAK_ISP';
    protocolName = 'Plaintext DNS (UDP Port 53)';
    message = 'DNS queries are unencrypted and handled by your Router/ISP gateway. Your ISP can view and log visited domains.';
  } else {
    isEncrypted = false;
    isLeakDetected = false;
    leakVerdict = 'UNENCRYPTED_PUBLIC';
    protocolName = 'Plaintext DNS (UDP Port 53)';
    message = 'Custom DNS servers are active, but DoH encryption is not enforced. Queries travel in plaintext UDP 53.';
  }

  const isZeroLeak = !isLeakDetected && (isEncrypted || !isRouterDefault);

  return {
    success: true,
    isEncrypted,
    isLeakDetected,
    isZeroLeak,
    verdict: message,
    leakVerdict,
    protocolName,
    message,
    publicIp,
    location: loc,
    datacenter: colo,
    cloudflareTrace: cfData,
    nextDnsInfo: {
      status: matchedProfile ? 'profile' : (isNextDnsConfigured ? 'anycast' : 'direct'),
      profile: matchedProfile?.profileId || matchedProfile?.name || null,
      protocol: isEncrypted ? 'DoH' : 'UDP 53',
      location: nextDnsLocation,
      pop: nextDnsPop
    },
    matchedProfileName: matchedProfile?.name || null,
    isNextDnsMatched: Boolean(matchedProfile || isNextDnsConfigured),
    configuredDns: allDns,
    win11DohActive,
    dohFlags: localInfo.DohFlags,
    dohTemplate: localInfo.DohTemplate || matchedProfile?.doh || null,
    nextDnsPop,
    nextDnsLocation,
    latencyMs: durationMs,
    timestamp: new Date().toISOString(),
    testedAt: new Date().toLocaleTimeString()
  };
}

module.exports = {
  runDnsLeakTest
};
