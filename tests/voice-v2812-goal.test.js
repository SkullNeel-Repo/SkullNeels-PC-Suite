const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

async function loadMjs(rel) {
  return import(pathToFileURL(path.join(ROOT, rel)).href);
}

function createWorkletAtRate(sampleRate, processorOptions = {}) {
  const workletSrc = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise-worklet.js'), 'utf8');
  const wasmBytes = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise.wasm'));

  let Registered = null;
  const stats = [];
  const sandbox = {
    Float32Array,
    Uint8Array,
    WebAssembly,
    Math,
    Number,
    Array,
    Object,
    currentTime: 0,
    sampleRate,
    performance: { now: () => Number(process.hrtime.bigint()) / 1e6 },
    AudioWorkletProcessor: class {
      constructor() {
        this.port = {
          postMessage(m) {
            if (m && m.type === 'stats') stats.push(m);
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
  return { proc, sandbox, stats, workletSrc };
}

test('v2.8.12: rnnoise-worklet resamples 8-192 kHz with 0 underruns, 0 overruns, 0 NaNs, and accurate telemetry', () => {
  const rates = [8000, 16000, 24000, 32000, 44100, 48000, 88200, 96000, 192000];
  for (const profile of ['ultra_low', 'balanced']) {
    for (const sr of rates) {
      const { proc, sandbox, stats } = createWorkletAtRate(sr, {
        enabled: true,
        strength: 0.9,
        toneGuardOn: true,
        tonePreserve: 0.35,
        latencyProfile: profile
      });
      const totalSeconds = 1.2;
      const quanta = Math.ceil((sr * totalSeconds) / 128);
      const inQ = new Float32Array(128);
      const outL = new Float32Array(128);
      const outR = new Float32Array(128);
      let nonZero = 0;
      let sampleIdx = 0;
      for (let q = 0; q < quanta; q += 1) {
        for (let i = 0; i < 128; i += 1) {
          const t = sampleIdx / sr;
          inQ[i] = 0.22 * (Math.sin(2 * Math.PI * 190 * t) + 0.4 * Math.sin(2 * Math.PI * 380 * t));
          sampleIdx += 1;
        }
        sandbox.currentTime = sampleIdx / sr;
        proc.process([[inQ]], [[outL, outR]]);
        for (let i = 0; i < 128; i += 1) {
          assert.equal(Number.isFinite(outL[i]), true, `NaN/Inf at ${sr} Hz (${profile})`);
          assert.equal(outL[i], outR[i], `Dual-mono mismatch at ${sr} Hz (${profile})`);
          if (Math.abs(outL[i]) > 1e-4) nonZero += 1;
        }
      }
      proc.port.onmessage({ data: { type: 'dispose' } });
      assert.ok(nonZero > quanta * 64, `Expected continuous output at ${sr} Hz (${profile}), got ${nonZero}`);
      assert.ok(stats.length >= 1, `Expected telemetry stats at ${sr} Hz (${profile})`);
      const last = stats[stats.length - 1];
      assert.equal(last.underruns, 0, `Unexpected underruns at ${sr} Hz (${profile}): ${last.underruns}`);
      assert.equal(last.overruns, 0, `Unexpected overruns at ${sr} Hz (${profile}): ${last.overruns}`);
      assert.equal(last.internalSampleRate, 48000);
      assert.equal(last.nativeSampleRate, sr);
      assert.equal(last.resamplingActive, sr !== 48000);
      assert.equal(Number.isFinite(last.noiseCutDb), true);
    }
  }
});

test('v2.8.12: audible cleanup defaults suppress real stationary noise and preserve zero-alloc process()', async () => {
  const { DEFAULT_VOICE_PREFS, checkSampleRateMismatch } = await loadMjs('src/utils/voiceDspMath.mjs');
  assert.equal(DEFAULT_VOICE_PREFS.voiceFocusMode, 'strong');
  assert.equal(DEFAULT_VOICE_PREFS.rnnoiseStrength, 0.9);
  assert.equal(DEFAULT_VOICE_PREFS.tonePreserve, 0.35);
  assert.equal(DEFAULT_VOICE_PREFS.highPassOn, true);
  assert.equal(DEFAULT_VOICE_PREFS.highPassHz, 80);
  assert.equal(DEFAULT_VOICE_PREFS.noiseGateOn, true);
  assert.equal(DEFAULT_VOICE_PREFS.gateThresholdDb, -52);

  // Non-48 kHz rates report active auto-resampling instead of a scary failure warning
  const mismatch = checkSampleRateMismatch({ trackRateHz: 44100, contextRateHz: 48000 });
  assert.equal(mismatch.activeResample, true);
  assert.match(mismatch.title, /auto-resampled/i);
  assert.match(mismatch.fix, /Streaming resampler/i);

  // Feed 1.5s of realistic pink fan/AC noise through RNNoise WASM with default settings and verify strong attenuation
  const { proc, sandbox, workletSrc } = createWorkletAtRate(48000, {
    enabled: true,
    strength: DEFAULT_VOICE_PREFS.rnnoiseStrength,
    toneGuardOn: true,
    tonePreserve: DEFAULT_VOICE_PREFS.tonePreserve,
    noiseGateOn: DEFAULT_VOICE_PREFS.noiseGateOn,
    gateThresholdDb: DEFAULT_VOICE_PREFS.gateThresholdDb,
    latencyProfile: 'balanced'
  });

  let seed = 0x1234567;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  const inQ = new Float32Array(128);
  const outL = new Float32Array(128);
  let rawSq = 0;
  let cleanSq = 0;
  let measured = 0;
  for (let q = 0; q < 560; q += 1) {
    for (let i = 0; i < 128; i += 1) {
      const w = rand();
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.95 * b2 + w * 0.048;
      inQ[i] = (b0 + b1 + b2) * 3 * 0.05;
    }
    sandbox.currentTime = ((q + 1) * 128) / 48000;
    proc.process([[inQ]], [[outL]]);
    if (q >= 180) {
      for (let i = 0; i < 128; i += 1) {
        rawSq += inQ[i] * inQ[i];
        cleanSq += outL[i] * outL[i];
      }
      measured += 128;
    }
  }
  proc.port.onmessage({ data: { type: 'dispose' } });
  const rawDb = 20 * Math.log10(Math.sqrt(rawSq / measured));
  const cleanDb = 20 * Math.log10(Math.sqrt(cleanSq / measured));
  const cutDb = rawDb - cleanDb;
  assert.ok(cutDb >= 18, `Expected >= 18 dB fan/AC noise attenuation with default settings, got ${cutDb.toFixed(1)} dB`);

  // Ensure process() still has zero heap allocations
  const procBody = workletSrc.match(/process\(inputs, outputs\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(procBody, 'process() body must exist');
  assert.equal(/\bnew\s+(?:Float32Array|Uint8Array|Array|Object)\b/.test(procBody[0]), false, 'process() must stay allocation-free');
});

test('v2.8.12: Feedback-Loop Guard blocks virtual bridges from monitor routing and picks real headphones', async () => {
  const { isValidMonitorOutputLabel } = await loadMjs('src/utils/voiceDspMath.mjs');
  const { getCleanMonitorOutputs, pickPreferredMonitorOutput, computeAutoStudioStages } = await loadMjs('src/utils/webGpuVoiceEngine.mjs');

  for (const bad of [
    'CABLE Input (VB-Audio Virtual Cable)',
    'Voicemeeter Input (VB-Audio Voicemeeter VAIO)',
    'Voicemeeter AUX Input (VB-Audio Voicemeeter VAIO)',
    'Voicemeeter VAIO3 Input (VB-Audio Voicemeeter VAIO3)',
    'Hi-Fi Cable Input (VB-Audio Hi-Fi Cable)'
  ]) {
    assert.equal(isValidMonitorOutputLabel(bad), false, `Must reject virtual bridge: ${bad}`);
  }
  assert.equal(isValidMonitorOutputLabel('Headphones (Realtek(R) Audio)'), true);

  const outputs = [
    { deviceId: 'default', label: 'Default - Headphones (Realtek(R) Audio)' },
    { deviceId: 'communications', label: 'Communications - Headphones (Realtek(R) Audio)' },
    { deviceId: 'vb', label: 'CABLE Input (VB-Audio Virtual Cable)' },
    { deviceId: 'vm', label: 'Voicemeeter Input (VB-Audio Voicemeeter VAIO)' },
    { deviceId: 'spk', label: 'Speakers (Realtek(R) Audio)' },
    { deviceId: 'hp', label: 'Headphones (HyperX Cloud II)' }
  ];
  const clean = getCleanMonitorOutputs(outputs);
  assert.equal(clean.some((d) => /cable input|voicemeeter/i.test(d.label)), false);
  assert.equal(clean.some((d) => d.deviceId === 'default' || d.deviceId === 'communications'), false);
  const picked = pickPreferredMonitorOutput(outputs);
  assert.equal(picked?.deviceId, 'hp');

  // Stage pill displays active resampling cleanly when nativeSampleRate !== 48000
  const stages44 = computeAutoStudioStages({ isActive: true, nativeSampleRate: 44100, rnnoiseActive: true });
  assert.equal(stages44.some((s) => /Resample.*44\.1/.test(s.label)), true);
  const stages48 = computeAutoStudioStages({ isActive: true, nativeSampleRate: 48000, rnnoiseActive: true });
  assert.equal(stages48.some((s) => /Resample/i.test(s.label)), false);
});

test('v2.8.12: hidden audio host accepts native rates, gates 15 Hz spectrogram feed, and cleans up monitor on stop', () => {
  const hostJs = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  const validator = require('../electron/ipc-validator');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');

  assert.equal(validator.CHANNEL_VALIDATORS['audio:hostCommand']([{ type: 'monitor', mode: 'raw' }]).valid, true);
  assert.equal(validator.CHANNEL_VALIDATORS['audio:hostCommand']([{ type: 'want_spectrogram', enabled: true }]).valid, true);

  // Never force sampleRate: 48000 on getUserMedia or AudioContext
  assert.equal(/getUserMedia\([\s\S]{0,300}sampleRate\s*:\s*48000/.test(hostJs), false);
  assert.equal(/new AudioContext\([^)]*sampleRate\s*:\s*48000/.test(hostJs), false);

  // Spectrogram feed gated strictly by wantMeters && wantSpectrogram and stopped in stopSession()
  assert.match(hostJs, /if \(!wantMeters \|\| !wantSpectrogram \|\| !ctx \|\| !rawAnalyser \|\| !cleanAnalyser\)/);
  assert.match(hostJs, /type:\s*'spectrogram'/);
  assert.match(hostJs, /async function stopSession\(\) \{[\s\S]*stopSpectrogramFeed\(\);[\s\S]*monitorAudio\.pause\(\);/);

  // Main disables spectrogram immediately during tray/visual sleep
  assert.match(mainSrc, /type:\s*'want_spectrogram',\s*enabled:\s*false/);
});

test('v2.8.12: Step 1 promotes live SpectrogramTestBench and eliminates duplicate Raw vs Cleaned controls', () => {
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const specSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'SpectrogramTestBench.jsx'), 'utf8');
  const playerSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'RawVsCleanedPlayer.jsx'), 'utf8');
  const wtSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VoiceStudioWalkthrough.jsx'), 'utf8');
  const guideSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'AppGuideModal.jsx'), 'utf8');

  // Spectrogram promoted into Step 1 and consumes hostSpectrogramRef with zero stale placeholder text
  const specIdx = panelSrc.indexOf('<SpectrogramTestBench />');
  const step2Idx = panelSrc.indexOf('{step2Open && (');
  assert.ok(specIdx > 0 && step2Idx > 0 && specIdx < step2Idx);
  assert.match(specSrc, /hostSpectrogramRef/);
  assert.equal(specSrc.includes('Hidden audio host active for low CPU/GPU'), false);

  // Duplicate tiny canvas, rAF, and Test My Mic removed; Step 1 keeps a slim quick-action monitor strip wired to the single context state
  assert.equal(/requestAnimationFrame\(/.test(panelSrc), false);
  assert.equal(/Test My Mic \(5s\)/.test(panelSrc), false);
  assert.match(panelSrc, /id="step1-quick-record-btn"/);
  assert.equal(/setListenMode/.test(wtSrc), false);
  assert.equal(/Test Sound/.test(wtSrc), false);

  // Single monitor output dropdown + Feedback-Loop Guard status inside RawVsCleanedPlayer
  assert.match(playerSrc, /id="monitor-output-select"/);
  assert.match(playerSrc, /monitorStatus === 'blocked'/);
  assert.match(playerSrc, /setListenMode/);

  // AppGuideModal synced to Step 1 Live Split Spectrogram & Headphones Monitor Output
  assert.match(guideSrc, /Spectrogram/i);
  assert.match(guideSrc, /Feedback-Loop Guard|Headphones/i);
});
