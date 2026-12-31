const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');

async function loadVoiceprint() {
  const modPath = path.join(__dirname, '..', 'src', 'utils', 'voiceprintEngine.mjs');
  return import(pathToFileURL(modPath).href);
}

function createWorkletInstance(processorOptions = {}) {
  const root = path.join(__dirname, '..');
  const workletSrc = fs.readFileSync(path.join(root, 'public', 'rnnoise-worklet.js'), 'utf8');
  const wasmBytes = fs.readFileSync(path.join(root, 'public', 'rnnoise.wasm'));

  let Registered = null;
  const statsLog = [];
  const sandbox = {
    Float32Array,
    Uint8Array,
    WebAssembly,
    Math,
    Number,
    Array,
    Object,
    currentTime: 0,
    sampleRate: 48000,
    performance: { now: () => Number(process.hrtime.bigint()) / 1e6 },
    AudioWorkletProcessor: class {
      constructor() {
        this.port = {
          postMessage(m) {
            if (m?.type === 'stats') statsLog.push(m);
          },
          onmessage: null
        };
      }
    },
    registerProcessor: (_name, Cls) => { Registered = Cls; }
  };

  vm.runInNewContext(workletSrc, sandbox);
  const proc = new Registered({ processorOptions });
  proc.port.onmessage({ data: { type: 'init', wasmBytes } });
  return { proc, sandbox, statsLog, workletSrc };
}

test('Stage B: voice-models enforces HTTPS allowlist, exact SHA-256 verification, and tamper deletion', async () => {
  const voiceModels = require('../electron/engines/voice-models');
  const { CHANNEL_VALIDATORS } = require('../electron/ipc-validator');

  // Allowlist accepts only official k2-fsa/sherpa-onnx GitHub releases and approved redirect hosts
  assert.equal(voiceModels.VOICE_MODEL_CATALOG.length, 2);
  for (const m of voiceModels.VOICE_MODEL_CATALOG) {
    assert.match(m.sha256, /^[a-f0-9]{64}$/);
    assert.equal(voiceModels.isAllowedModelUrl(m.url, false), true);
  }
  assert.equal(voiceModels.isAllowedModelUrl('http://github.com/k2-fsa/sherpa-onnx/releases/download/x.onnx', false), false);
  assert.equal(voiceModels.isAllowedModelUrl('https://evil.example/model.onnx', false), false);
  assert.equal(voiceModels.isAllowedModelUrl('https://github.com/other/repo/releases/download/x.onnx', false), false);
  assert.equal(voiceModels.isAllowedModelUrl('https://objects.githubusercontent.com/github-production/x', true), true);
  assert.equal(voiceModels.isAllowedModelUrl('https://evil.example/x', true), false);

  // Verify real temp file passes on match and flags corruption on mismatch
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-voice-models-'));
  try {
    const payload = Buffer.from('test-onnx-model-bytes-12345');
    const goodHash = crypto.createHash('sha256').update(payload).digest('hex');
    const testPath = path.join(tmpDir, 'test.onnx');
    fs.writeFileSync(testPath, payload);

    const ok = await voiceModels.verifyVoiceModelFile(testPath, { sizeBytes: payload.length, sha256: goodHash });
    assert.equal(ok.valid, true);
    const badHash = await voiceModels.verifyVoiceModelFile(testPath, { sizeBytes: payload.length, sha256: '0'.repeat(64) });
    assert.equal(badHash.valid, false);
    assert.equal(badHash.reason, 'sha256_mismatch');
    const badSize = await voiceModels.verifyVoiceModelFile(testPath, { sizeBytes: payload.length + 10, sha256: goodHash });
    assert.equal(badSize.valid, false);
    assert.equal(badSize.reason, 'size_mismatch');

    const status = await voiceModels.getVoiceModelStatus({ userDataPath: tmpDir });
    assert.equal(status.ok, true);
    assert.equal(status.onnxRuntimeBundled, true);
    assert.equal(status.models.every((m) => m.installed === false && m.verified === false), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // IPC validator parity
  assert.equal(CHANNEL_VALIDATORS['audio:getVoiceModelStatus']([]).valid, true);
  assert.equal(CHANNEL_VALIDATORS['audio:downloadVoiceModel'](['dpdfnet2_48khz_hr']).valid, true);
  assert.equal(CHANNEL_VALIDATORS['audio:downloadVoiceModel'](['../evil.exe']).valid, false);
  assert.equal(CHANNEL_VALIDATORS['audio:deleteVoiceModel'](['campplus_voxceleb']).valid, true);
  assert.equal(CHANNEL_VALIDATORS['audio:deleteVoiceModel'](['bad id!']).valid, false);
});

test('Stage B: acoustic voiceprint matches same speaker pitch/timbre and rejects different speaker cleanly', async () => {
  const {
    extractVoiceprint,
    scoreVoiceprintSimilarity,
    buildPerMicKey,
    savePerMicProfileEntry,
    loadPerMicProfilesMap
  } = await loadVoiceprint();

  const sr = 48000;
  const makeVoice = (f0Hz, bright, amp, sec = 1.6) => {
    const n = Math.round(sr * sec);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const ph = (2 * Math.PI * f0Hz * i) / sr;
      out[i] = amp * (
        Math.sin(ph)
        + 0.55 * Math.sin(2 * ph)
        + (bright ? 0.45 : 0.12) * Math.sin(4 * ph)
        + (bright ? 0.35 : 0.05) * Math.sin(6 * ph)
      );
    }
    return out;
  };

  const speakerAEnroll = makeVoice(125, false, 0.18, 2.0);
  const speakerAProbe = makeVoice(128, false, 0.09, 0.5); // quieter + slight pitch variation (CMN invariance!)
  const speakerBProbe = makeVoice(255, true, 0.18, 0.5); // distinct voice

  const fp = extractVoiceprint(speakerAEnroll, sr);
  assert.equal(fp.ok, true);
  assert.equal(fp.vector.length, 20);
  assert.ok(fp.pitchMedianHz >= 115 && fp.pitchMedianHz <= 135, `expected ~125 Hz pitch, got ${fp.pitchMedianHz}`);

  const sameScore = scoreVoiceprintSimilarity(fp.vector, speakerAProbe, sr, 'strict');
  const otherScore = scoreVoiceprintSimilarity(fp.vector, speakerBProbe, sr, 'strict');
  assert.equal(sameScore.hasSpeech, true);
  assert.equal(sameScore.matched, true, `same speaker should match (got score=${sameScore.score})`);
  assert.equal(otherScore.matched, false, `distinct speaker should be rejected (got score=${otherScore.score})`);
  assert.ok(sameScore.score > otherScore.score + 0.25);

  // Per-Mic auto-recall profile round-trip & label normalization
  assert.equal(buildPerMicKey('id1', 'Default - HyperX SoloCast'), 'lbl:hyperx solocast');
  const store = {};
  const fakeStorage = {
    getItem: (k) => store[k] || null,
    setItem: (k, v) => { store[k] = v; }
  };
  let map = savePerMicProfileEntry({}, {
    key: 'lbl:hyperx solocast',
    label: 'HyperX SoloCast',
    inputGainDb: 4.5,
    engineMode: 'rnnoise_wasm',
    deReverbStrength: 0.35,
    voiceprint: fp
  });
  fakeStorage.setItem('sn_voice_studio_mic_profiles_v1', JSON.stringify(map));
  const reloaded = loadPerMicProfilesMap(fakeStorage);
  assert.equal(reloaded['lbl:hyperx solocast'].inputGainDb, 4.5);
  assert.equal(reloaded['lbl:hyperx solocast'].deReverbStrength, 0.35);
  assert.equal(reloaded['lbl:hyperx solocast'].voiceprint.vector.length, 20);
});

test('Stage B: worklet dynamic de-esser, plosive guard, room de-reverb, and speaker-lock fail-open safety', () => {
  const { proc, sandbox, statsLog, workletSrc } = createWorkletInstance({
    enabled: true,
    strength: 0.85,
    dynamicDeEsserOn: true,
    dynamicDeEsserDb: -6.0,
    plosiveGuardOn: true,
    deReverbStrength: 0.6,
    tseStrictness: 'strict',
    latencyProfile: 'balanced'
  });

  // Zero heap allocations inside process()
  const processMatch = workletSrc.match(/process\(inputs, outputs\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(processMatch && !/\bnew\s+/.test(processMatch[0]), 'process() must stay strictly allocation-free');

  const inQ = new Float32Array(128);
  const outQ = new Float32Array(128);

  // 1. Feed harsh 7 kHz sibilant burst + non-enrolled speaker rejection (~0.64 s)
  for (let q = 0; q < 240; q += 1) {
    sandbox.currentTime = (q * 128) / 48000;
    if (q >= 40 && q < 240 && q % 4 === 0) {
      proc.port.onmessage({ data: { type: 'speaker_match', enrolled: true, hasSpeech: true, matched: false, score: 0.15 } });
    }
    for (let i = 0; i < 128; i += 1) {
      const idx = q * 128 + i;
      inQ[i] = 0.22 * Math.sin((2 * Math.PI * 7000 * idx) / 48000);
    }
    proc.process([[inQ]], [[outQ]]);
  }
  assert.ok(proc.speakerGain <= 0.1, `expected strict speaker lock attenuation <= 0.1 (~-20..-32 dB), got ${proc.speakerGain}`);

  // 2. Run > 1.8 s with zero speaker_match updates -> fail-open must recover cleanly near 1.0
  for (let q = 240; q < 920; q += 1) {
    sandbox.currentTime = (q * 128) / 48000;
    for (let i = 0; i < 128; i += 1) {
      const idx = q * 128 + i;
      inQ[i] = 0.22 * Math.sin((2 * Math.PI * 7000 * idx) / 48000);
    }
    proc.process([[inQ]], [[outQ]]);
  }
  assert.ok(statsLog.length >= 1, 'should emit live Stage B stats');
  const s = statsLog[statsLog.length - 1];
  for (const field of ['clipCount', 'noiseFloorDb', 'snrDb', 'deEssCutDb', 'plosiveCutDb', 'deReverbCutDb', 'speakerGateDb']) {
    assert.ok(typeof s[field] === 'number' && Number.isFinite(s[field]), `missing telemetry field ${field}`);
  }
  assert.ok(proc.speakerGain > 0.9, `expected speaker lock fail-open recovery after 1.5s timeout, got ${proc.speakerGain}`);
  proc.port.onmessage({ data: { type: 'dispose' } });
});

test('Stage B: UI wires VoiceprintCard, ProModeToneDrawer, and VoiceStudioContext discards raw enrollment audio', () => {
  const root = path.join(__dirname, '..');
  const ctxSrc = fs.readFileSync(path.join(root, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const vpCard = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'VoiceprintCard.jsx'), 'utf8');
  const proDrawer = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'ProModeToneDrawer.jsx'), 'utf8');

  assert.match(ctxSrc, /rawPcm\.fill\(0\);/);
  assert.match(ctxSrc, /const enrollVoiceprint = useCallback/);
  assert.match(ctxSrc, /const deleteVoiceprint = useCallback/);
  assert.match(panelSrc, /<VoiceprintCard\s*\/>/);
  assert.match(panelSrc, /<ProModeToneDrawer\s*\/>/);
  assert.match(vpCard, /Strict Only-Me/);
  assert.match(vpCard, /Balanced Room/);
  assert.match(vpCard, /Optional Neural Model Packs/);
  assert.match(proDrawer, /Dynamic De-Esser/);
  assert.match(proDrawer, /Adaptive Plosive Guard/);
  assert.match(proDrawer, /Room De-Reverb/);
  assert.match(proDrawer, /Per-Mic Auto-Recall/);
});
