const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

async function loadMjs(rel) {
  return import(pathToFileURL(path.join(ROOT, rel)).href);
}

test('v2.9.2: normalizeHumDetectedHz fixes multi-tone array bug and EcoOptimizer reports honest idle label', async () => {
  const { normalizeHumDetectedHz } = await loadMjs('src/utils/voiceDspMath.mjs');
  const { computeEcoOptimizationPlan } = await loadMjs('src/utils/ecoOptimizer.mjs');

  assert.equal(normalizeHumDetectedHz([]), 0);
  assert.equal(normalizeHumDetectedHz([50]), 50);
  assert.equal(normalizeHumDetectedHz([50, 120]), 50);
  assert.equal(normalizeHumDetectedHz(60), 60);
  assert.equal(normalizeHumDetectedHz(0), 0);
  assert.equal(normalizeHumDetectedHz(null), 0);
  assert.equal(normalizeHumDetectedHz(undefined), 0);

  // Must NOT recommend pausing hum scanner when [50, 120] hum tones are actively detected!
  const planHum = computeEcoOptimizationPlan(
    { uiSpectrogramOpen: true, humAutoDetect: true, humFilterOn: false, latencyProfile: 'balanced' },
    { humDetectedHz: [50, 120], isActive: true, inTray: false }
  );
  assert.equal(planHum.recommendations.some((r) => r.key === 'humAutoDetect'), false);
  const specLive = planHum.recommendations.find((r) => r.key === 'uiSpectrogramOpen');
  assert.equal(specLive?.currentFormatted, 'On (15 Hz live)');

  // When idle or in tray, waterfall label must honestly report 0 Hz
  const planIdle = computeEcoOptimizationPlan(
    { uiSpectrogramOpen: true, humAutoDetect: true, humFilterOn: false, latencyProfile: 'balanced' },
    { humDetectedHz: [], isActive: false, inTray: false }
  );
  const specIdle = planIdle.recommendations.find((r) => r.key === 'uiSpectrogramOpen');
  assert.equal(specIdle?.currentFormatted, 'On (0 Hz while idle)');
});

test('v2.9.2: perMicProfiles persists and restores all 7 gate, HPF, and Zero-Leak settings', async () => {
  const { savePerMicProfileEntry, loadPerMicProfilesMap, MIC_PROFILES_STORAGE_KEY } = await loadMjs('src/utils/perMicProfiles.mjs');
  const saved = savePerMicProfileEntry({}, {
    key: 'lbl:hyperx cloud ii',
    label: 'HyperX Cloud II',
    inputGainDb: 4.5,
    engineMode: 'rnnoise_wasm',
    voiceFocusMode: 'balanced',
    gateThresholdDb: -45,
    gateFloorDb: -48,
    highPassHz: 110,
    dynamicDeEsserOn: true,
    dynamicDeEsserDb: -6,
    plosiveGuardOn: false,
    deReverbStrength: 0.3,
    loopbackAecOn: true,
    loopbackAecMode: 'aggressive',
    zeroLeakMode: true,
    zeroLeakFloorDb: -60,
    hfLeakSuppress: true,
    echoCancel: false
  });
  const mem = new Map([[MIC_PROFILES_STORAGE_KEY, JSON.stringify(saved)]]);
  const loaded = loadPerMicProfilesMap({ getItem: (k) => mem.get(k) ?? null });
  const rec = loaded['lbl:hyperx cloud ii'];
  assert.ok(rec);
  assert.equal(rec.gateThresholdDb, -45);
  assert.equal(rec.gateFloorDb, -48);
  assert.equal(rec.highPassHz, 110);
  assert.equal(rec.zeroLeakMode, true);
  assert.equal(rec.zeroLeakFloorDb, -60);
  assert.equal(rec.hfLeakSuppress, true);
  assert.equal(rec.echoCancel, false);
});

test('v2.9.2: rnnoise-worklet tunes Zero-Leak double-talk (0.58 / 180ms) and removes HF double-attenuation', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise-worklet.js'), 'utf8');
  assert.match(src, /const AEC_TAIL_HOLD_FRAMES = 18;/);
  assert.match(src, /const dtRatio = isZeroLeak \? 0\.58/);
  assert.match(src, /const totalHfGain = curHf < curRes \? curHf : curRes;/);
  assert.match(src, /let cleaned = hfLp \* curRes \+ hfScaled;/);
  assert.equal(/\(hfLp \+ hfScaled\) \* curRes/.test(src), false, 'Must not double-attenuate HF band');

  const procBody = src.match(/process\(inputs, outputs\)\s*\{[\s\S]*?\n  \}/);
  const aecBody = src.match(/_runLoopbackAec\(dryFrame, f32, inIdx\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(procBody && aecBody);
  assert.equal(/\bnew\s+/.test(procBody[0]), false);
  assert.equal(/\bnew\s+/.test(aecBody[0]), false);
});

test('v2.9.2: LeakFinderModal uses host lazy leak_probe worklet, StudioDialog, strict setSinkId guard & dual-capture diagnosis', async () => {
  const { evaluateLeakDiagnosis } = await loadMjs('src/utils/leakFinder.mjs');
  const diag = evaluateLeakDiagnosis({
    loopbackAecOn: true,
    loopbackDeviceId: '{console-id}',
    aecStatus: { active: true, dualCapture: false, deviceName: 'Speakers (USB Audio)' },
    renderDevices: [
      { id: '{console-id}', name: 'Speakers (USB Audio)', isDefault: true, isDefaultComm: false },
      { id: '{comm-id}', name: 'Speakers (Echo Dot)', isDefault: false, isDefaultComm: true }
    ]
  });
  assert.equal(diag.flags.some((f) => f.id === 'pinned_misses_comm'), true);

  const lfSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'LeakFinderModal.jsx'), 'utf8');
  assert.equal(/createScriptProcessor\s*\(/.test(lfSrc), false, 'Must not use deprecated ScriptProcessorNode');
  assert.equal(/getUserMedia\s*\(/.test(lfSrc), false, 'Must reuse single hidden audio host mic stream');
  assert.equal(/masterGain\.connect\(localCtx\.destination\)/.test(lfSrc), false, 'Must never fall back to ctx.destination');
  assert.match(lfSrc, /runLeakProbeCapture/);
  assert.match(lfSrc, /StudioDialog/);

  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  assert.match(ctxSrc, /ev\.type === 'leak_probe_pcm'/);
  assert.match(ctxSrc, /applyPrefsWithUndo/);
  assert.match(ctxSrc, /lastPrefUndo/);
});

test('v2.9.2: ProMode syncs Echo Shield, all 4 modals use StudioDialog, Step 1 has quick strip & explicit 4500ms timeouts', () => {
  const proSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'ProModeToneDrawer.jsx'), 'utf8');
  assert.match(proSrc, /loopbackAecMode:\s*opt\.aecMode/);

  for (const name of ['LeakFinderModal.jsx', 'AutoTuneWizardModal.jsx', 'SmartPresetModal.jsx', 'VoiceSetupWizardModal.jsx']) {
    const s = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', name), 'utf8');
    assert.match(s, /<StudioDialog\b/, `${name} must use native <dialog> via StudioDialog`);
  }

  for (const name of ['AutoTuneWizardModal.jsx', 'VoiceSetupWizardModal.jsx', 'RawVsCleanedPlayer.jsx']) {
    const s = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', name), 'utf8');
    assert.match(s, /4500/, `${name} must use 4500ms timeout`);
    assert.match(s, /Microphone did not start in time/, `${name} must show explicit timeout error`);
  }

  const panelSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  assert.match(panelSrc, /id="voice-unified-undo-banner"/);
  assert.match(panelSrc, /id="step1-quick-record-btn"/);
  assert.match(panelSrc, /normalizeHumDetectedHz\(humDetectedHz\)/);
});
