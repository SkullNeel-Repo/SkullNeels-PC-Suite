const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const systemInfo = require(path.join(ROOT, 'electron', 'engines', 'system-info.js'));
const dnsEngine = require(path.join(ROOT, 'electron', 'engines', 'dns.js'));
const dnsVerifier = require(path.join(ROOT, 'electron', 'engines', 'dns-verifier.js'));
const bandwidth = require(path.join(ROOT, 'electron', 'engines', 'bandwidth.js'));
const speedtest = require(path.join(ROOT, 'electron', 'engines', 'speedtest.js'));

test('PersistentPsWorker recovers from worker crash while 3 jobs are queued without dropping or deadlocking any job', async () => {
  const { PersistentPsWorker } = systemInfo;
  assert.equal(typeof PersistentPsWorker, 'function');

  let spawnCount = 0;
  const worker = new PersistentPsWorker({
    spawnFn: () => {
      spawnCount++;
      const currentSpawn = spawnCount;
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.stdin = new EventEmitter();
      child.stdin.destroyed = false;
      child.stdin.end = () => { child.stdin.destroyed = true; };
      child.kill = () => {};
      child.unref = () => {};
      child.ref = () => {};
      child.stdin.unref = () => {};
      child.stdin.ref = () => {};
      child.stdout.unref = () => {};
      child.stdout.ref = () => {};
      child.stderr.unref = () => {};
      child.stderr.ref = () => {};

      child.stdin.write = (line) => {
        const parts = String(line).trim().split('|');
        const id = parts[0];
        const hasStartTag = parts.length >= 4;
        const startTag = hasStartTag ? parts[1] : `__SN_S_${id}__`;
        const endTag = hasStartTag ? parts[2] : parts[1];
        const cmd = Buffer.from((hasStartTag ? parts[3] : parts[2]) || '', 'base64').toString('utf8');

        setImmediate(() => {
          if (currentSpawn === 1) {
            // Simulate hard worker crash during job 1 while jobs 2 & 3 sit in worker.queue
            child.emit('exit', 1);
            return;
          }
          const outputText = `OK:${cmd}`;
          child.stdout.emit('data', Buffer.from(`${startTag}\n${outputText}\n${endTag}:0\n`, 'utf8'));
        });
        return true;
      };

      return child;
    }
  });

  const p1 = worker.run('JOB1', 4000);
  const p2 = worker.run('JOB2', 4000);
  const p3 = worker.run('JOB3', 4000);

  const results = await Promise.all([p1, p2, p3]);
  worker.destroy();

  assert.equal(spawnCount, 2, 'Should respawn once after initial worker crash');
  assert.equal(results[0], null, 'Crashed active job must resolve null for isolated fallback');
  assert.equal(results[1]?.stdout, 'OK:JOB2', 'Second queued job must execute after crash without being dropped');
  assert.equal(results[2]?.stdout, 'OK:JOB3', 'Third queued job must execute after crash without hanging');
});

test('dns-verifier maps all known DNS provider ASNs and enforces all 5 OS-resolver leak verdicts', async () => {
  const asnExpectations = [
    ['AS13335', 'cloudflare'],
    ['AS15169', 'google'],
    ['AS19281', 'quad9'],
    ['AS34939', 'nextdns'],
    ['AS205157', 'adguard'],
    ['AS212904', 'adguard'],
    ['AS36692', 'opendns'],
    ['AS398324', 'controld']
  ];
  for (const [asn, expectedId] of asnExpectations) {
    const mapped = dnsVerifier.mapAsnToProvider(asn);
    assert.equal(mapped.providerId, expectedId, `${asn} must map to ${expectedId}`);
  }

  // Ensure verifier never treats Node direct HTTPS DoH or c-ares UDP probes as OS proof
  const verifierSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'dns-verifier.js'), 'utf8');
  const verifierCodeOnly = verifierSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(verifierCodeOnly, /\bnslookup\b/i);
  assert.doesNotMatch(verifierCodeOnly, /dns\.resolve(?:Txt|4|6|Any)?\s*\(/);
  assert.doesNotMatch(verifierCodeOnly, /dohProbeSuccess/);

  const baseDeps = {
    loadCustomProfiles: () => [],
    fetchCfTrace: async () => ({ success: true, data: 'ip=203.0.113.9\nloc=IN\ncolo=BLR\ndoh=off\n' }),
    lookupIpAsn: async () => ({ ip: '203.0.113.9', asn: 'AS24560', org: 'Airtel ISP', country: 'IN' })
  };

  // 1. SECURE_DOH_VERIFIED: matching OS egress ASN + win11DohActive === true (explicitly reporting AllowFallbackToUdp)
  const vSecure = await dnsVerifier.runDnsLeakTest('Ethernet', '', {
    ...baseDeps,
    getLocalDnsState: async () => ({
      IPv4: ['1.1.1.1', '1.0.0.1'],
      IPv6: [],
      DohFlags: 1,
      DohTemplate: 'https://cloudflare-dns.com/dns-query',
      AllowFallbackToUdp: true,
      AutoUpgrade: true
    }),
    probeBashWs: async () => ({
      ok: true,
      clientIp: '203.0.113.9',
      clientIspAsn: 'AS24560',
      clientIspOrg: 'Airtel ISP',
      resolvers: [{ ip: '172.68.239.28', asn: 'AS13335', org: 'Cloudflare', source: 'bash.ws' }]
    }),
    probeNextDnsEcho: async () => ({
      ok: true,
      resolvers: [{ ip: '172.68.79.104', source: 'test.nextdns.io', nextdnsStatus: 'unconfigured' }]
    }),
    probeAkahelp: async () => ({ ok: false, resolvers: [] }),
    lookupIpAsn: async (ip) => (
      ip === '172.68.79.104'
        ? { ip, asn: 'AS13335', org: 'Cloudflare, Inc.', country: 'IN' }
        : { ip, asn: 'AS24560', org: 'Airtel ISP', country: 'IN' }
    )
  });
  assert.equal(vSecure.leakVerdict, 'SECURE_DOH_VERIFIED');
  assert.equal(vSecure.isEncrypted, true);
  assert.equal(vSecure.isLeakDetected, false);
  assert.equal(vSecure.isZeroLeak, true);
  assert.equal(vSecure.allowFallbackToUdp, true);
  assert.match(vSecure.message, /AllowFallbackToUdp/i);

  // 2. CUSTOM_PLAINTEXT_NO_LEAK: matching OS egress ASN, but win11DohActive === false (even if HTTPS trace claims doh=on)
  const vPlain = await dnsVerifier.runDnsLeakTest('Ethernet', '', {
    ...baseDeps,
    fetchCfTrace: async () => ({ success: true, data: 'ip=203.0.113.9\nloc=IN\ncolo=BLR\ndoh=on\n' }),
    getLocalDnsState: async () => ({
      IPv4: ['8.8.8.8', '8.8.4.4'],
      IPv6: [],
      DohFlags: 0,
      DohTemplate: '',
      AllowFallbackToUdp: null
    }),
    probeBashWs: async () => ({
      ok: true,
      clientIp: '203.0.113.9',
      clientIspAsn: 'AS24560',
      clientIspOrg: 'Airtel ISP',
      resolvers: [{ ip: '172.253.11.1', asn: 'AS15169', org: 'Google LLC', source: 'bash.ws' }]
    }),
    probeNextDnsEcho: async () => ({ ok: false, resolvers: [] }),
    probeAkahelp: async () => ({ ok: false, resolvers: [] })
  });
  assert.equal(vPlain.leakVerdict, 'CUSTOM_PLAINTEXT_NO_LEAK');
  assert.equal(vPlain.isEncrypted, false);
  assert.equal(vPlain.isLeakDetected, false);
  assert.equal(vPlain.isZeroLeak, true);

  // 3. LEAK_ISP_DETECTED: Cloudflare configured, but OS queries actually egress via ISP
  const vLeak = await dnsVerifier.runDnsLeakTest('Ethernet', '', {
    ...baseDeps,
    getLocalDnsState: async () => ({
      IPv4: ['1.1.1.1'],
      IPv6: [],
      DohFlags: 1,
      DohTemplate: 'https://cloudflare-dns.com/dns-query',
      AllowFallbackToUdp: true
    }),
    probeBashWs: async () => ({
      ok: true,
      clientIp: '203.0.113.9',
      clientIspAsn: 'AS24560',
      clientIspOrg: 'Airtel ISP',
      resolvers: [{ ip: '202.56.215.5', asn: 'AS24560', org: 'Airtel ISP', source: 'bash.ws' }]
    }),
    probeNextDnsEcho: async () => ({ ok: false, resolvers: [] }),
    probeAkahelp: async () => ({ ok: false, resolvers: [] })
  });
  assert.equal(vLeak.leakVerdict, 'LEAK_ISP_DETECTED');
  assert.equal(vLeak.isEncrypted, false);
  assert.equal(vLeak.isLeakDetected, true);
  assert.equal(vLeak.isZeroLeak, false);

  // 4. MIXED_RESOLVER_LEAK: Split egress (Cloudflare IPv4 + ISP IPv6 leak)
  const vMixed = await dnsVerifier.runDnsLeakTest('Ethernet', '', {
    ...baseDeps,
    getLocalDnsState: async () => ({
      IPv4: ['1.1.1.1'],
      IPv6: [],
      DohFlags: 1,
      DohTemplate: 'https://cloudflare-dns.com/dns-query',
      AllowFallbackToUdp: true
    }),
    probeBashWs: async () => ({
      ok: true,
      clientIp: '203.0.113.9',
      clientIspAsn: 'AS24560',
      clientIspOrg: 'Airtel ISP',
      resolvers: [
        { ip: '172.68.239.28', asn: 'AS13335', org: 'Cloudflare', source: 'bash.ws' },
        { ip: '202.56.215.5', asn: 'AS24560', org: 'Airtel ISP', source: 'bash.ws' }
      ]
    }),
    probeNextDnsEcho: async () => ({ ok: false, resolvers: [] }),
    probeAkahelp: async () => ({ ok: false, resolvers: [] })
  });
  assert.equal(vMixed.leakVerdict, 'MIXED_RESOLVER_LEAK');
  assert.equal(vMixed.isEncrypted, false);
  assert.equal(vMixed.isLeakDetected, true);
  assert.equal(vMixed.isZeroLeak, false);

  // 5. OFFLINE_OR_INCONCLUSIVE: All OS probes fail/empty
  const vOffline = await dnsVerifier.runDnsLeakTest('Ethernet', '', {
    ...baseDeps,
    getLocalDnsState: async () => ({
      IPv4: ['1.1.1.1'],
      IPv6: [],
      DohFlags: 1,
      DohTemplate: 'https://cloudflare-dns.com/dns-query',
      AllowFallbackToUdp: false
    }),
    probeBashWs: async () => ({ ok: false, resolvers: [] }),
    probeNextDnsEcho: async () => ({ ok: false, resolvers: [] }),
    probeAkahelp: async () => ({ ok: false, resolvers: [] }),
    fetchCfTrace: async () => ({ success: false, data: '' })
  });
  assert.equal(vOffline.leakVerdict, 'OFFLINE_OR_INCONCLUSIVE');
  assert.equal(vOffline.isEncrypted, false);
  assert.equal(vOffline.isLeakDetected, false);
  assert.equal(vOffline.isZeroLeak, false);
});

test('dns.js rejects SSRF/loopback/link-local/RFC1918/ULA hosts, aborts on timeout, and sets secondary IPv6 netsh index=2', async () => {
  const blockedUrls = [
    'http://dns.nextdns.io/abc',
    'https://localhost/dns-query',
    'https://sub.localhost/dns-query',
    'https://127.0.0.1/dns-query',
    'https://127.0.1.5/dns-query',
    'https://[::1]/dns-query',
    'https://[::ffff:127.0.0.1]/dns-query',
    'https://169.254.169.254/latest/meta-data',
    'https://[fe80::1]/dns-query',
    'https://10.0.0.1/dns-query',
    'https://172.16.0.1/dns-query',
    'https://192.168.1.1/dns-query',
    'https://[fc00::1]/dns-query',
    'https://[fd12:3456:789a::1]/dns-query',
    'https://user:pass@cloudflare-dns.com/dns-query'
  ];

  for (const url of blockedUrls) {
    assert.equal(dnsEngine.isValidDohUrl(url), false, `Must reject restricted/SSRF URL: ${url}`);
    const syncRes = await dnsEngine.syncNextDnsLinkedIp(url);
    assert.equal(syncRes.success, false, `syncNextDnsLinkedIp must reject ${url}`);
  }

  assert.equal(dnsEngine.isValidDohUrl('https://dns.nextdns.io/abc123'), true);
  assert.equal(dnsEngine.isValidDohUrl('https://cloudflare-dns.com/dns-query'), true);

  // Timeout abort verification in syncNextDnsLinkedIp()
  const origHttpsGet = https.get;
  let destroyedErr = null;
  https.get = () => {
    const fakeReq = new EventEmitter();
    fakeReq.destroy = (err) => {
      destroyedErr = err;
      if (err) fakeReq.emit('error', err);
    };
    setImmediate(() => fakeReq.emit('timeout'));
    return fakeReq;
  };
  try {
    const timedRes = await dnsEngine.syncNextDnsLinkedIp('https://link-ip.nextdns.io/test/secret');
    assert.equal(timedRes.success, false);
    assert.match(timedRes.error, /timed out/i);
    assert.match(destroyedErr?.message || '', /Request timed out \(6s\)/);
  } finally {
    https.get = origHttpsGet;
  }

  // Secondary IPv6 netsh index=2 in setDnsServers() script
  const script = dnsEngine.buildSetDnsScript(
    'Ethernet',
    ['1.1.1.1', '1.0.0.1'],
    ['2606:4700:4700::1111', '2606:4700:4700::1001'],
    'https://cloudflare-dns.com/dns-query'
  );
  assert.match(script, /netsh\.exe interface ipv4 add dns \("name=" \+ \$adapterName\) \$secondary4 index=2/);
  assert.match(script, /netsh\.exe interface ipv6 add dns \("name=" \+ \$adapterName\) \$secondary6 index=2/);
});

test('dns.js supports selective IPv4/IPv6 DHCP revert scripts and IPC validator family options', async () => {
  const ipcValidator = require('../electron/ipc-validator');

  const ipv6Script = dnsEngine.buildRevertDnsScript('Ethernet', 'ipv6');
  assert.match(ipv6Script, /netsh\.exe interface ipv6 set dns \("name=" \+ \$adapterName\) dhcp/);
  assert.doesNotMatch(ipv6Script, /netsh\.exe interface ip set dns/);
  assert.doesNotMatch(ipv6Script, /-ResetServerAddresses/);
  assert.match(ipv6Script, /DohInterfaceSettings[\s\S]*\\Doh6/);
  assert.doesNotMatch(ipv6Script, /\\Doh"/);

  const ipv4Script = dnsEngine.buildRevertDnsScript('Ethernet', 'ipv4');
  assert.match(ipv4Script, /netsh\.exe interface ip set dns \("name=" \+ \$adapterName\) dhcp/);
  assert.doesNotMatch(ipv4Script, /netsh\.exe interface ipv6 set dns/);
  assert.doesNotMatch(ipv4Script, /-ResetServerAddresses/);
  assert.match(ipv4Script, /\\Doh"/);
  assert.doesNotMatch(ipv4Script, /\\Doh6/);

  const allScript = dnsEngine.buildRevertDnsScript('Ethernet', 'all');
  assert.match(allScript, /-ResetServerAddresses/);
  assert.match(allScript, /netsh\.exe interface ip set dns/);
  assert.match(allScript, /netsh\.exe interface ipv6 set dns/);

  const validAll = ipcValidator.validateChannelArgs('dns:revertToDefaultDns', ['Ethernet']);
  const validV6 = ipcValidator.validateChannelArgs('dns:revertToDefaultDns', ['Ethernet', { family: 'ipv6' }]);
  const validV4 = ipcValidator.validateChannelArgs('dns:revertToDefaultDns', ['Ethernet', { family: 'ipv4' }]);
  const invalidFamily = ipcValidator.validateChannelArgs('dns:revertToDefaultDns', ['Ethernet', { family: 'ipx' }]);
  assert.equal(validAll.valid, true);
  assert.equal(validV6.valid, true);
  assert.equal(validV4.valid, true);
  assert.equal(invalidFamily.valid, false);
});

test('LiveBandwidthMonitor tracks adapterLabel and resets baseline cleanly on NIC switch without spike or session inflation', () => {
  const { LiveBandwidthMonitor } = bandwidth;
  const mon = new LiveBandwidthMonitor({ subscribeTelemetry: false });
  mon.demandActive = true;

  const emitted = [];
  mon.on('traffic', (ev) => emitted.push(ev));

  // Baseline on Ethernet
  mon.handleBwLine('BW|10000|5000|Ethernet');
  assert.equal(mon.lastSample.adapterLabel, 'Ethernet');
  assert.equal(emitted.length, 0);

  // 1s later on Ethernet (+5000 rx, +2500 tx)
  mon.lastSample.ts -= 1000;
  mon.handleBwLine('BW|15000|7500|Ethernet');
  assert.equal(mon.sessionRxBytes, 5000);
  assert.equal(mon.sessionTxBytes, 2500);
  assert.equal(emitted.length, 1);
  assert.ok(emitted[0].downBytesPerSec > 4000 && emitted[0].downBytesPerSec < 6000);

  // 1s later NIC switches to Wi-Fi with huge cumulative OS counter
  mon.lastSample.ts -= 1000;
  mon.handleBwLine('BW|9500000000|4200000000|Wi-Fi');
  assert.equal(mon.lastSample.adapterLabel, 'Wi-Fi');
  assert.equal(mon.sessionRxBytes, 5000, 'NIC switch must NOT inflate sessionRxBytes');
  assert.equal(mon.sessionTxBytes, 2500, 'NIC switch must NOT inflate sessionTxBytes');
  assert.equal(mon.getLatest().adapterLabel, 'Wi-Fi');
  assert.equal(mon.getLatest().downBytesPerSec, 0, 'NIC switch must NOT emit a counter spike');
  assert.equal(mon.getLatest().upBytesPerSec, 0, 'NIC switch must NOT emit an upload spike');

  // 1s later steady sample on Wi-Fi (+8000 rx, +2000 tx)
  mon.lastSample.ts -= 1000;
  mon.handleBwLine('BW|9500008000|4200002000|Wi-Fi');
  assert.equal(mon.sessionRxBytes, 13000);
  assert.equal(mon.sessionTxBytes, 4500);
  const lastEv = emitted[emitted.length - 1];
  assert.equal(lastEv.adapterLabel, 'Wi-Fi');
  assert.ok(lastEv.downBytesPerSec > 7000 && lastEv.downBytesPerSec < 9500);
  assert.ok(lastEv.upBytesPerSec > 1500 && lastEv.upBytesPerSec < 2500);
});

test('speedtest validates custom HTTPS endpoints, executes primary->secondary failover + upload hard-stop, aborts cleanly, and keeps convertBpsUnits consistent', async () => {
  // 1. convertBpsUnits() mathematical consistency
  for (const raw of [0, 1234, 12500000, 125000000]) {
    const u = speedtest.convertBpsUnits(raw);
    assert.equal(u.mbps, Number(((u.bps * 8) / 1e6).toFixed(2)));
    assert.equal(u.MBps, Number((u.bps / 1e6).toFixed(2)));
    assert.equal(u.GBps, Number((u.bps / 1e9).toFixed(5)));
  }

  // 2. validateCustomSpeedtestEndpoint() private/loopback vs LAN opt-in
  assert.equal(speedtest.validateCustomSpeedtestEndpoint('http://speed.example.com').valid, false);
  assert.equal(speedtest.validateCustomSpeedtestEndpoint('https://localhost/backend').valid, false);
  assert.equal(speedtest.validateCustomSpeedtestEndpoint('https://127.0.0.1/backend').valid, false);
  assert.equal(speedtest.validateCustomSpeedtestEndpoint('https://[::1]/backend').valid, false);
  assert.equal(speedtest.validateCustomSpeedtestEndpoint('https://192.168.1.50/backend').valid, false);
  assert.equal(speedtest.validateCustomSpeedtestEndpoint('https://169.254.169.254/backend').valid, false);
  assert.equal(speedtest.validateCustomSpeedtestEndpoint('https://192.168.1.50/backend', { allowLocalLan: true }).valid, true);
  assert.equal(speedtest.validateCustomSpeedtestEndpoint('https://127.0.0.1/backend', { allowLocalLan: true }).valid, true);
  assert.equal(speedtest.validateCustomSpeedtestEndpoint('https://169.254.169.254/backend', { allowLocalLan: true }).valid, false);
  assert.equal(speedtest.validateCustomSpeedtestEndpoint('https://speed.example.com/backend').valid, true);

  // 3. Spin up Primary (429 rate-limited) + Secondary LibreSpeed-compatible server (with lingering upload socket test)
  const dlChunk = Buffer.alloc(128 * 1024, 0x41);
  let uploadPostCount = 0;
  const openUploadSockets = new Set();

  const primarySrv = http.createServer((req, res) => {
    res.writeHead(429, { 'Content-Type': 'text/plain' });
    res.end('Rate limited');
  });

  const secondarySrv = http.createServer((req, res) => {
    if (req.url.startsWith('/backend/getIP.php')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        processedString: '203.0.113.5',
        rawIspInfo: { ip: '203.0.113.5', isp: 'Mock ISP', city: 'Bengaluru', country: 'IN' }
      }));
      return;
    }
    if (req.url.startsWith('/backend/empty.php') && req.method === 'GET') {
      res.writeHead(200);
      res.end();
      return;
    }
    if (req.url.startsWith('/backend/garbage.php')) {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      let sent = 0;
      const pushNext = () => {
        if (res.destroyed || res.writableEnded || sent >= 20) {
          res.end();
          return;
        }
        sent++;
        res.write(dlChunk, () => setTimeout(pushNext, 15));
      };
      pushNext();
      return;
    }
    if (req.url.startsWith('/backend/empty.php') && req.method === 'POST') {
      uploadPostCount++;
      const idx = uploadPostCount;
      req.on('data', () => {});
      req.on('end', () => {
        if (idx <= 4) {
          res.writeHead(200);
          res.end('OK');
        } else {
          // Intentionally stall response without ending to verify ulHardStop destroys lingering sockets cleanly
          openUploadSockets.add(res);
          res.on('close', () => openUploadSockets.delete(res));
        }
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise(r => primarySrv.listen(0, '127.0.0.1', r));
  await new Promise(r => secondarySrv.listen(0, '127.0.0.1', r));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage3-spd-'));
  try {
    const pPort = primarySrv.address().port;
    const sPort = secondarySrv.address().port;

    const testProviders = [
      {
        kind: 'endpoint',
        endpoint: {
          id: 'cloudflare',
          providerId: 'cloudflare',
          name: 'Mock Cloudflare',
          host: 'mock-cf.local',
          metaUrl: `http://127.0.0.1:${pPort}/meta`,
          pingUrl: `http://127.0.0.1:${pPort}/__down?bytes=0`,
          downloadUrl: `http://127.0.0.1:${pPort}/__down?bytes=1000000`,
          uploadUrl: `http://127.0.0.1:${pPort}/__up`
        }
      },
      {
        kind: 'librespeed_pool',
        pool: [
          {
            id: 'ls-mock-1',
            providerId: 'librespeed',
            name: 'Mock LibreSpeed Node',
            city: 'MockCity',
            country: 'IN',
            host: '127.0.0.1',
            pingUrl: `http://127.0.0.1:${sPort}/backend/empty.php`,
            downloadUrl: `http://127.0.0.1:${sPort}/backend/garbage.php?ckSize=4`,
            uploadUrl: `http://127.0.0.1:${sPort}/backend/empty.php`,
            getIpUrl: `http://127.0.0.1:${sPort}/backend/getIP.php`
          }
        ]
      }
    ];

    const res = await speedtest.runSpeedtest(tmpDir, () => {}, {
      _testHttpModule: http,
      _testProviders: testProviders,
      pingCount: 3,
      dlDurationMs: 450,
      ulDurationMs: 400,
      ulHardStopGraceMs: 250,
      settlePauseMs: 40,
      dlWorkerCount: 2,
      ulWorkerCount: 2,
      ulInitialChunkBytes: 32 * 1024,
      ulMaxChunkBytes: 64 * 1024
    });

    assert.equal(res.success, true, `Expected failover speedtest to succeed, got: ${res.error}`);
    assert.equal(res.providerId, 'librespeed');
    assert.equal(res.endpointHost, '127.0.0.1');
    assert.equal(res.failoverFrom, 'mock-cf.local');
    assert.match(res.failoverReason, /429/);
    assert.ok(res.download.bps > 0, 'Download bps must be positive');
    assert.ok(res.upload.bps > 0, 'Previously ACKed upload slices must be preserved after hard-stop');
    assert.equal(res.ulHardStopped, true, 'Upload hard-stop timer must fire on stalled upload sockets');

    const hist = speedtest.getSpeedtestHistory(tmpDir);
    assert.equal(hist.length, 1);
    assert.equal(hist[0].providerId, 'librespeed');
    assert.equal(hist[0].endpointHost, '127.0.0.1');

    // 4. Mid-run abort verification
    const slowProviders = [
      {
        kind: 'endpoint',
        endpoint: {
          id: 'librespeed',
          providerId: 'librespeed',
          name: 'Slow Mock',
          host: '127.0.0.1',
          pingUrl: `http://127.0.0.1:${sPort}/backend/empty.php`,
          downloadUrl: `http://127.0.0.1:${sPort}/backend/garbage.php?ckSize=25`,
          uploadUrl: `http://127.0.0.1:${sPort}/backend/empty.php`
        }
      }
    ];

    const abortPromise = speedtest.runSpeedtest(tmpDir, (p) => {
      if (p.stage === 'download') {
        speedtest.abortSpeedtest();
      }
    }, {
      _testHttpModule: http,
      _testProviders: slowProviders,
      pingCount: 2,
      dlDurationMs: 5000,
      ulDurationMs: 5000,
      settlePauseMs: 20,
      dlWorkerCount: 2
    });
    const abortRes = await abortPromise;
    assert.equal(abortRes.success, false);
    assert.equal(abortRes.aborted, true);
  } finally {
    for (const sock of openUploadSockets) {
      try { sock.destroy(); } catch {}
    }
    await new Promise(r => primarySrv.close(r));
    await new Promise(r => secondarySrv.close(r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
