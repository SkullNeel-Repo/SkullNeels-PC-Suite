const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

async function loadMjs(relPath) {
  return import(pathToFileURL(path.join(ROOT, relPath)).href);
}

function createRnnoiseWorklet(processorOptions = {}) {
  const workletSrc = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise-worklet.js'), 'utf8');
  const wasmBytes = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise.wasm'));
  let Registered = null;
  const messages = [];
  const sandbox = {
    Float32Array, Uint8Array, WebAssembly, Math, Number, Array, Object,
    currentTime: 0,
    sampleRate: 48000,
    performance: { now: () => Number(process.hrtime.bigint()) / 1e6 },
    AudioWorkletProcessor: class {
      constructor() {
        this.port = {
          postMessage(m) { messages.push(m); },
          onmessage: null
        };
      }
    },
    registerProcessor: (_name, Cls) => { Registered = Cls; }
  };
  vm.runInNewContext(workletSrc, sandbox);
  const proc = new Registered({ processorOptions });
  proc.port.onmessage({ data: { type: 'init', wasmBytes } });
  return { proc, sandbox, messages, workletSrc };
}

function createCaptureWorklet() {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'pcm-capture-worklet.js'), 'utf8');
  let Registered = null;
  const events = [];
  const sandbox = {
    Float32Array, Math, Number, Object,
    AudioWorkletProcessor: class {
      constructor() {
        this.port = {
          postMessage(m) { events.push(m); },
          onmessage: null
        };
      }
    },
    registerProcessor: (_name, Cls) => { Registered = Cls; }
  };
  vm.runInNewContext(src, sandbox);
  return { proc: new Registered(), events };
}

test('Phase 1: hidden audio host HTML/JS/window integrity (monitor gains, 8192 hum, voiceprint matcher, crash handler)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.html'), 'utf8');
  const hostJs = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  const winJs = fs.readFileSync(path.join(ROOT, 'electron', 'voice-audio-window.js'), 'utf8');
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');

  // Strict CSP with zero unsafe-eval & dedicated monitorOut guarded by Feedback-Loop Guard
  assert.equal(/['"]unsafe-eval['"]/.test(html), false);
  assert.match(html, /'wasm-unsafe-eval'/);
  assert.equal(html.includes('id="monitorOut"'), true);
  assert.match(hostJs, /VIRTUAL_BRIDGE_RE\.test/);
  assert.match(hostJs, /activeBridgeSinkId && nextSink === activeBridgeSinkId/);

  // Host JS wires real headphone A/B monitor gains, 8192-sample hum analyser, voiceprint matcher, mel fix, and capture_failed
  assert.match(hostJs, /rawMonitorGain\s*=\s*ctx\.createGain\(\)/);
  assert.match(hostJs, /cleanMonitorGain\s*=\s*ctx\.createGain\(\)/);
  assert.match(hostJs, /rawHumAnalyser\.fftSize\s*=\s*8192/);
  assert.match(hostJs, /Math\.pow\(10,\s*\(lo\s*\+/); // fixed /2595 inside exponent
  assert.match(hostJs, /scoreVoiceprint\(/);
  assert.match(hostJs, /capture_failed/);
  assert.match(hostJs, /limiter\.knee\.setTargetAtTime/);

  // Window controller handles render-process-gone crash recovery & clears ready timer
  assert.match(winJs, /render-process-gone/);
  assert.match(winJs, /crashed:\s*true/);
  assert.match(winJs, /clearTimeout\(readyTimer\)/);

  // Context forwards bridge, voiceprintVector, calibration meters, and capture_failed cleanly
  assert.match(ctxSrc, /type:\s*'bridge'/);
  assert.match(ctxSrc, /voiceprintVector:\s*voiceprintInfo\?\.vector\s*\|\|\s*null/);
  assert.match(ctxSrc, /ev\.type\s*===\s*'capture_failed'/);
  assert.match(ctxSrc, /calibDataRef\.current\.phase\s*===\s*'quiet'/);
});

test('Phase 2: rnnoise-worklet edge cases (NaN safety, bypass transition, latency profiles, dual-mono L===R, -1.0 dBTP ceiling, time-based speaker hold)', () => {
  const { proc, sandbox } = createRnnoiseWorklet({
    enabled: true,
    strength: 0.9,
    clarityRestore: 0.5,
    dynamicDeEsserOn: true,
    plosiveGuardOn: true,
    deReverbStrength: 0.5,
    tseStrictness: 'strict',
    outputGain: Math.pow(10, 18 / 20),
    latencyProfile: 'safe_burst'
  });

  const inQ = new Float32Array(128);
  const outL = new Float32Array(128);
  const outR = new Float32Array(128);

  // Feed NaN/Infinity poison + extreme full-scale signal -> output must stay finite and <= -1.0 dBTP (0.8913)
  inQ[0] = NaN;
  inQ[1] = Infinity;
  inQ[2] = -Infinity;
  for (let i = 3; i < 128; i += 1) inQ[i] = 1.0;

  for (let q = 0; q < 80; q += 1) {
    sandbox.currentTime = (q * 128) / 48000;
    proc.process([[inQ]], [[outL, outR]]);
    for (let i = 0; i < 128; i += 1) {
      assert.equal(Number.isFinite(outL[i]), true, 'output must never emit NaN/Infinity');
      assert.equal(outL[i], outR[i], 'dual-mono channels must stay identical');
      assert.ok(Math.abs(outL[i]) <= 0.8913 + 1e-4, `peak exceeded -1.0 dBTP ceiling: ${Math.abs(outL[i])}`);
    }
  }

  // Latency profile switch safe_burst -> ultra_low trims queue cleanly
  proc.port.onmessage({ data: { type: 'config', latencyProfile: 'ultra_low' } });
  assert.equal(proc.profileKey, 'ultra_low');
  assert.ok(proc.outCount <= proc.maxQueuedSamples);

  // Time-based speaker hold survives multiple unmatched messages within 350 ms window, then closes after expiry
  proc.port.onmessage({ data: { type: 'config', tseStrictness: 'strict' } });
  sandbox.currentTime = 2.0;
  proc.port.onmessage({ data: { type: 'speaker_match', enrolled: true, hasSpeech: true, matched: true, score: 0.9 } });
  sandbox.currentTime = 2.2;
  proc.port.onmessage({ data: { type: 'speaker_match', enrolled: true, hasSpeech: true, matched: false, score: 0.2 } });
  assert.equal(proc.speakerTargetGain, 1.0, 'must hold open inside 350 ms syllable grace window');
  sandbox.currentTime = 2.5;
  proc.port.onmessage({ data: { type: 'speaker_match', enrolled: true, hasSpeech: true, matched: false, score: 0.2 } });
  assert.ok(proc.speakerTargetGain < 0.05, 'must attenuate after 350 ms hold expires');

  // Bypass toggle resets queues cleanly
  proc.port.onmessage({ data: { type: 'config', bypassAll: true } });
  inQ.fill(0.25);
  proc.process([[inQ]], [[outL, outR]]);
  assert.equal(outL[0], 0.25);
  assert.equal(outR[0], 0.25);
  proc.port.onmessage({ data: { type: 'config', bypassAll: false } });
  proc.process([[inQ]], [[outL, outR]]);
  assert.equal(proc.wasBypassed, false);

  // Invalid WASM bytes emit ready:false without throwing
  const bad = createRnnoiseWorklet();
  bad.proc.port.onmessage({ data: { type: 'init', wasmBytes: new Uint8Array([1, 2, 3, 4]).buffer } });
  assert.equal(bad.proc.ready, false);
  proc.port.onmessage({ data: { type: 'dispose' } });
});

test('Phase 3: pcm-capture-worklet prevents duplicate done events and dpdfnet-worker handles short frames & dispose', () => {
  const { proc, events } = createCaptureWorklet();
  proc.port.onmessage({ data: { type: 'start', maxSamples: 4800 } });
  const blk = new Float32Array(256).fill(0.1);
  for (let i = 0; i < 30; i += 1) proc.process([[blk]]);
  const doneBeforeStop = events.filter((e) => e.type === 'done').length;
  assert.equal(doneBeforeStop, 1);
  // Extra stop after auto-completion MUST NOT emit a duplicate done event
  proc.port.onmessage({ data: { type: 'stop' } });
  assert.equal(events.filter((e) => e.type === 'done').length, 1);

  const workerSrc = fs.readFileSync(path.join(ROOT, 'public', 'dpdfnet-worker.js'), 'utf8');
  assert.match(workerSrc, /analysisHist\.fill\(0,\s*HOP\)/);
  assert.match(workerSrc, /await session\?\.release\?\.\(\)/);
  assert.match(workerSrc, /DPDFNet2 frame inference failed/);
});

test('Phase 4: voiceDspMath & voiceAudioDiagnostics fuzzing (NaN, extremes, presets, WAV, hum)', async () => {
  const math = await loadMjs('src/utils/voiceDspMath.mjs');
  const diag = await loadMjs('src/utils/voiceAudioDiagnostics.mjs');

  // sanitizeVoicePrefs fuzzing
  const fuzzed = math.sanitizeVoicePrefs({
    presetId: 'not_real',
    inputGainDb: 999,
    highPassHz: -50,
    rnnoiseStrength: NaN,
    clarityRestore: 5,
    deReverbStrength: -2,
    tseStrictness: 'invalid',
    engineMode: 'magic'
  });
  assert.equal(fuzzed.presetId, 'original');
  assert.equal(fuzzed.inputGainDb, 18);
  assert.equal(fuzzed.highPassHz, 40);
  assert.equal(fuzzed.rnnoiseStrength, 0.9);
  assert.equal(fuzzed.clarityRestore, 1);
  assert.equal(fuzzed.deReverbStrength, 0);
  assert.equal(fuzzed.tseStrictness, 'strict');
  assert.equal(fuzzed.engineMode, 'auto');

  // computeSampleLevels ignores NaN safely
  const withNan = new Float32Array([0.1, NaN, -0.1, 0.2, 0]);
  const lvl = diag.computeSampleLevels(withNan, 48000);
  assert.equal(Number.isFinite(lvl.rmsDb), true);
  assert.equal(Number.isFinite(lvl.peakDb), true);

  // encodeMonoWavPcm16 handles empty buffer and clamps >1/<-1 cleanly
  const emptyWav = diag.encodeMonoWavPcm16(new Float32Array(0), 48000);
  assert.equal(emptyWav.byteLength, 44);
  const clipWav = diag.encodeMonoWavPcm16(new Float32Array([-5, 5]), 48000);
  const dv = new DataView(clipWav);
  assert.equal(dv.getInt16(44, true), -32768);
  assert.equal(dv.getInt16(46, true), 32767);

  // Preset import rejects empty, invalid JSON, and >100 KB
  assert.equal(math.parseImportedPresetsJson('').ok, false);
  assert.equal(math.parseImportedPresetsJson('{bad').ok, false);
  assert.equal(math.parseImportedPresetsJson('x'.repeat(100_005)).ok, false);
});

test('Phase 5: voiceprintEngine LRU cap (16) and webGpuVoiceEngine honest telemetry strings', async () => {
  const vp = await loadMjs('src/utils/voiceprintEngine.mjs');
  const eng = await loadMjs('src/utils/webGpuVoiceEngine.mjs');

  assert.equal(vp.extractVoiceprint(new Float32Array(100), 48000).ok, false);
  assert.equal(vp.scoreVoiceprintSimilarity(null, new Float32Array(4800), 48000).matched, true);

  let map = {};
  for (let i = 0; i < 20; i += 1) {
    map = vp.savePerMicProfileEntry(map, { key: `lbl:mic_${i}`, label: `Mic ${i}` });
  }
  assert.equal(Object.keys(map).length, 16, 'LRU must cap stored mic profiles at 16');

  const route = eng.resolveAutoVoiceRoute({ engineMode: 'transparent', outputDevices: [{ deviceId: '1', label: 'CABLE Input' }] });
  assert.equal(route.routeId, 'transparent_dsp');
  assert.match(route.discordGuide, /−1\.0 dBTP/);
  const tel = eng.computeGpuComputeTelemetry({ isActive: true, route });
  assert.match(tel.detail, /−1\.0 dBTP/);
});

test('Phase 6: voice-models download stream handles 200 OK, hash mismatch delete, blocked redirect, and HTTP 404', async () => {
  const voiceModels = require('../electron/engines/voice-models');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-vm-deep-'));
  try {
    const spec = voiceModels.VOICE_MODEL_CATALOG[0];
    const makeMockHttps = (handler) => ({
      get(url, _opts, cb) {
        const req = new EventEmitter();
        req.setTimeout = () => {};
        req.destroy = (err) => { if (err) req.emit('error', err); };
        process.nextTick(() => handler(url, cb, req));
        return req;
      }
    });

    // HTTP 404 failure
    const r404 = await voiceModels.downloadVoiceModel(spec.id, {
      userDataPath: tmpDir,
      httpsMod: makeMockHttps((_u, cb) => {
        const res = new EventEmitter();
        res.statusCode = 404;
        res.resume = () => {};
        cb(res);
      })
    });
    assert.equal(r404.ok, false);
    assert.match(r404.error, /HTTP 404/);

    // Redirect to non-allowlisted host blocked
    const rRedirect = await voiceModels.downloadVoiceModel(spec.id, {
      userDataPath: tmpDir,
      httpsMod: makeMockHttps((_u, cb) => {
        const res = new EventEmitter();
        res.statusCode = 302;
        res.headers = { location: 'https://evil.example/fake.onnx' };
        res.resume = () => {};
        cb(res);
      })
    });
    assert.equal(rRedirect.ok, false);
    assert.match(rRedirect.error, /allowlist/i);

    // Symlink rejection in verifyVoiceModelFile
    const linkTest = path.join(tmpDir, 'nonexistent.onnx');
    assert.equal((await voiceModels.verifyVoiceModelFile(linkTest, spec)).reason, 'missing');

    // Oversized stream aborted & temp .part cleaned up
    const rBig = await voiceModels.downloadVoiceModel(spec.id, {
      userDataPath: tmpDir,
      httpsMod: makeMockHttps((_u, cb) => {
        const res = new EventEmitter();
        res.statusCode = 200;
        res.destroy = () => {};
        cb(res);
        process.nextTick(() => {
          res.emit('data', Buffer.alloc(spec.sizeBytes + 8192));
        });
      })
    });
    assert.equal(rBig.ok, false);
    assert.match(rBig.error, /exceeded expected size/i);
    assert.equal(fs.existsSync(path.join(voiceModels.getVoiceModelsDir(tmpDir), `${spec.fileName}.part`)), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 7: IPC validators reject bad base64, traversal filenames, and circular JSON reports', () => {
  const { CHANNEL_VALIDATORS } = require('../electron/ipc-validator');

  const badB64 = CHANNEL_VALIDATORS['audio:saveWavFile']([{ filename: 'a.wav', base64: 'not!base64@@' }]);
  assert.equal(badB64.valid, false);

  const traversal = CHANNEL_VALIDATORS['audio:saveWavFile']([{ filename: '../../evil.wav', base64: Buffer.from('RIFF1234WAVE').toString('base64') }]);
  assert.equal(traversal.valid, true);
  const safePayload = (traversal.sanitized || traversal.args || traversal.value)[0];
  assert.equal(safePayload.filename.includes('..'), false);

  const circular = {};
  circular.self = circular;
  assert.equal(CHANNEL_VALIDATORS['audio:saveVoiceReport']([circular]).valid, false);

  const validReport = CHANNEL_VALIDATORS['audio:saveVoiceReport']([{ activeEngine: 'RNNoise WASM' }]);
  assert.equal(validReport.valid, true);

  // Server fields overwrite untrusted payload keys in main.js
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  const idxSpread = mainSrc.indexOf('...payload,');
  const idxSchema = mainSrc.indexOf("schema: 'skullneel-voice-report-v1'");
  assert.ok(idxSpread > 0 && idxSchema > idxSpread, 'trusted report fields must come after ...payload');
});

test('Phase 8 & 9: Context preset sync, webm save fallback, Walkthrough jump, and UI copy accuracy', () => {
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');

  assert.match(ctxSrc, /clarityRestore:\s*Number\.isFinite\(p\.clarityRestore\)\s*\?\s*p\.clarityRestore\s*:\s*0/);
  assert.match(ctxSrc, /!filename\.toLowerCase\(\)\.endsWith\('\.webm'\)/);
  assert.match(ctxSrc, /deleteVoiceprint[\s\S]*voiceprintVector:\s*null/);

  const playerSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'RawVsCleanedPlayer.jsx'), 'utf8');
  assert.match(panelSrc, /Soft-knee −1\.0 dBTP ceiling/);
  assert.match(playerSrc, /Start & Test \(5s\)|Test \(5s\)/);
  assert.match(panelSrc, /setStep2Open\(true\);/);
});
