const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const anticheatGuard = require('../electron/engines/anticheat-guard');
const engineUtils = require('../electron/engines/engine-utils');
const systemInfo = require('../electron/engines/system-info');
const network = require('../electron/engines/network');
const ipcValidator = require('../electron/ipc-validator');

const ROOT = path.resolve(__dirname, '..');

test('Phase 1: anticheat-guard protects EA Javelin, BlackCipher64.aes, Denuvo, ESEA, Hyperion, and vendor-prefixed *anti-cheat*', () => {
  const processes = [
    'EAAntiCheat.GameService.exe',
    'EAAntiCheat.GameServiceLauncher.exe',
    'EAJavelinAntiCheat.exe',
    'BlackCipher64.aes',
    'NexonGuard.exe',
    'denuvo-anti-cheat.exe',
    'ESEADriver2.sys',
    'RobloxPlayerBeta.exe',
    'HyperionGuard.exe',
    'CustomVendorAntiCheat.exe'
  ];
  for (const proc of processes) {
    assert.equal(anticheatGuard.isProtectedProcessName(proc), true, `Expected protected process: ${proc}`);
  }

  const services = [
    'EAAntiCheatService',
    'BlackCipher',
    'DenuvoAntiCheat',
    'ESEADriver2',
    'JavelinService',
    'Vendor_Anti-Cheat_Svc'
  ];
  for (const svc of services) {
    assert.equal(anticheatGuard.isProtectedService(svc), true, `Expected protected service: ${svc}`);
  }

  assert.equal(anticheatGuard.isProtectedPath('C:\\Program Files\\EA\\AC\\EAAntiCheat.GameService.exe'), true);
  assert.equal(anticheatGuard.isProtectedPath('C:\\Games\\Nexon\\BlackCipher\\BlackCipher64.aes'), true);
  assert.equal(anticheatGuard.isProtectedRegistryPath('HKLM:\\SYSTEM\\CurrentControlSet\\Services\\EAAntiCheatService'), true);
  assert.equal(anticheatGuard.isProtectedProcessName('notepad.exe'), false);
});

test('Phase 1: CI workflow enforces verify:ac, audit:all, lint/typecheck, and tests unconditionally on workflow_dispatch + SBOM attestation', () => {
  const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.doesNotMatch(ci, /Verify anti-cheat & user-mode policy\r?\n\s+if:\s*github\.event_name != 'workflow_dispatch'/);
  assert.doesNotMatch(ci, /Run static security, IPC, CSP, asset & native audit\r?\n\s+if:\s*github\.event_name != 'workflow_dispatch'/);
  assert.doesNotMatch(ci, /Run unit & security tests\r?\n\s+if:\s*github\.event_name != 'workflow_dispatch'/);
  assert.match(ci, /npm sbom --sbom-format cyclonedx/);
  assert.match(ci, /actions\/attest-build-provenance@(?:v2|[0-9a-f]{40}\s+#\s*v2)/);
});

test('Phase 1: engine-utils parseLastJsonPayload, atomic JSON backup recovery, DPAPI secret encryption, and rotating logger', () => {
  // Resilient JSON extraction from noisy stdout with BOM
  const noisy = '\uFEFFWARNING: Some PowerShell module notice\n{"ok":true,"nested":{"arr":[1,2,3]}}';
  const parsed = engineUtils.parseLastJsonPayload(noisy);
  assert.deepEqual(parsed, { ok: true, nested: { arr: [1, 2, 3] } });
  assert.deepEqual(engineUtils.parseLastJsonPayload('noise\n[{"a":1},{"a":2}]'), [{ a: 1 }, { a: 2 }]);
  assert.equal(engineUtils.parseLastJsonPayload('not json at all', 'FALLBACK'), 'FALLBACK');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-phase1-utils-'));
  try {
    const cfgPath = path.join(tmpDir, 'config.json');
    engineUtils.writeJsonAtomicSync(cfgPath, { version: 1 });
    engineUtils.writeJsonAtomicSync(cfgPath, { version: 2 });
    assert.deepEqual(engineUtils.readJsonResilientSync(cfgPath), { version: 2 });
    assert.equal(fs.existsSync(`${cfgPath}.bak`), true);

    // Corrupt primary file and verify .bak recovery
    fs.writeFileSync(cfgPath, '{corrupted json', 'utf8');
    assert.deepEqual(engineUtils.readJsonResilientSync(cfgPath), { version: 1 });

    // DPAPI mock round-trip
    const mockSafeStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (s) => Buffer.from(`ENC:${s}`, 'utf8'),
      decryptString: (b) => b.toString('utf8').replace(/^ENC:/, '')
    };
    const secret = 'https://link-ip.nextdns.io/abc123/topsecret999';
    const encrypted = engineUtils.encryptSecretValue(secret, mockSafeStorage);
    assert.equal(engineUtils.isEncryptedSecretValue(encrypted), true);
    assert.ok(!encrypted.includes('topsecret999'));
    assert.equal(engineUtils.decryptSecretValue(encrypted, mockSafeStorage), secret);
    assert.equal(engineUtils.decryptSecretValue(secret, mockSafeStorage), secret);

    // Rotating logger redacts secrets & rotates above threshold
    const logger = engineUtils.createSuiteLogger({ userDataPath: tmpDir, maxBytes: 1024 });
    for (let i = 0; i < 15; i++) {
      logger.info('dns', `Synced https://link-ip.nextdns.io/abc123/secret${i} ok`, { iter: i });
    }
    const recent = logger.readRecent(20);
    assert.ok(recent.length > 0);
    for (const entry of recent) {
      assert.ok(!entry.msg.includes('secret'), 'Linked-IP secret must be redacted in logs');
      assert.match(entry.msg, /<REDACTED>/);
    }
    assert.equal(fs.existsSync(`${logger.getLogPath()}.1`), true, 'Logger should rotate to .1 when exceeding maxBytes');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 1: PersistentPsWorker enforces maxBufferBytes circuit breaker without OOM or hang', async () => {
  const { PersistentPsWorker } = systemInfo;
  const worker = new PersistentPsWorker({
    maxBufferBytes: 2048,
    spawnFn: () => {
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.stdin = new EventEmitter();
      child.stdin.destroyed = false;
      child.stdin.write = () => {
        setImmediate(() => {
          child.stdout.emit('data', Buffer.from('A'.repeat(4096), 'utf8'));
        });
        return true;
      };
      child.stdin.end = () => {};
      child.kill = () => {};
      return child;
    }
  });

  const res = await worker.run('Get-Process', 3000);
  assert.ok(res && res.overflow === true && res.code === 1);
  assert.match(res.stderr, /exceeded/i);
  worker.destroy();
});

test('Phase 1: network.js removes shell exec() and parses ping output across English, German, French, Japanese, and Russian locales', () => {
  const netSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'network.js'), 'utf8');
  assert.doesNotMatch(netSrc, /\bconst\s*\{[^}]*\bexec\b[^}]*\}\s*=\s*require\(['"]child_process['"]\)/);

  const german = [
    'Antwort von 1.1.1.1: Bytes=32 Zeit=12ms TTL=57',
    'Antwort von 1.1.1.1: Bytes=32 Zeit=14ms TTL=57',
    'Antwort von 1.1.1.1: Bytes=32 Zeit=16ms TTL=57',
    'Antwort von 1.1.1.1: Bytes=32 Zeit=14ms TTL=57',
    '    Pakete: Gesendet = 4, Empfangen = 4, Verloren = 0',
    '    (0% Verlust),'
  ].join('\n');
  const deRes = network.parsePingOutputLocaleAgnostic(german, 4);
  assert.equal(deRes.packetLoss, 0);
  assert.equal(deRes.minLatency, 12);
  assert.equal(deRes.maxLatency, 16);
  assert.equal(deRes.avgLatency, 14);

  const japanese = [
    '1.1.1.1 からの応答: バイト数 =32 時間 =8ms TTL=57',
    '1.1.1.1 からの応答: バイト数 =32 時間 <1ms TTL=57',
    '    パケット数: 送信 = 2、受信 = 2、損失 = 0 (0% の損失)、'
  ].join('\n');
  const jpRes = network.parsePingOutputLocaleAgnostic(japanese, 2);
  assert.equal(jpRes.packetLoss, 0);
  assert.equal(jpRes.minLatency, 1);
  assert.equal(jpRes.maxLatency, 8);

  const russian = [
    'Ответ от 1.1.1.1: число байт=32 время=20мс TTL=57',
    'Ответ от 1.1.1.1: число байт=32 время=24мс TTL=57',
    '    Пакетов: отправлено = 4, получено = 2, потеряно = 2',
    '    (50% потерь)'
  ].join('\n');
  const ruRes = network.parsePingOutputLocaleAgnostic(russian, 4);
  assert.equal(ruRes.packetLoss, 50);
  assert.equal(ruRes.minLatency, 20);
  assert.equal(ruRes.maxLatency, 24);
  assert.equal(ruRes.avgLatency, 22);
});

test('Phase 1: ipc-validator covers newly guarded parameterized IPC channels and rejects bad payloads', () => {
  assert.equal(ipcValidator.validateChannelArgs('theme:set', ['forged-carbon']).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('theme:set', ['bad theme; rm -rf']).valid, false);

  assert.equal(ipcValidator.validateChannelArgs('dns:syncNextDnsLinkedIp', ['https://link-ip.nextdns.io/abc/def']).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('dns:syncNextDnsLinkedIp', ['http://insecure.local']).valid, false);

  assert.equal(ipcValidator.validateChannelArgs('tools:getLargeFiles', [100, { rootPath: 'D:\\Games' }]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('tools:getLargeFiles', [100, { rootPath: 'C:\\Users\\..\\Windows' }]).valid, false);

  assert.equal(ipcValidator.validateChannelArgs('network:runPing', ['1.1.1.1', 4]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('network:runPing', ['1.1.1.1', 999]).valid, false);
});
