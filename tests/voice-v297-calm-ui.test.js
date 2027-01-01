const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

async function loadDsp() {
  return import(pathToFileURL(path.join(ROOT, 'src', 'utils', 'voiceDspMath.mjs')).href);
}

test('STUDIO_VOICE_PROFILES and getStudioVoicePatch return exact real DSP patches and transparent off state', async () => {
  const { STUDIO_VOICE_PROFILES, getStudioVoicePatch, sanitizeVoicePrefs } = await loadDsp();
  assert.deepEqual(STUDIO_VOICE_PROFILES.map((p) => p.id), ['default', 'bright', 'full', 'warm']);

  const off = getStudioVoicePatch(false, 'bright');
  assert.equal(off.studioVoiceOn, false);
  assert.equal(off.eqOn, false);
  assert.equal(off.eqLowDb, 0);
  assert.equal(off.eqMidDb, 0);
  assert.equal(off.eqHighDb, 0);
  assert.equal(off.deEsserOn, false);
  assert.equal(off.autoLevelOn, false);

  const bright = getStudioVoicePatch(true, 'bright');
  assert.equal(bright.studioVoiceOn, true);
  assert.equal(bright.studioVoiceProfile, 'bright');
  assert.equal(bright.eqOn, true);
  assert.equal(bright.eqHighDb, 2.5);
  assert.equal(bright.deEsserOn, true);
  assert.equal(bright.autoLevelOn, true);

  const warm = getStudioVoicePatch(true, 'warm');
  assert.equal(warm.eqLowDb, 2.5);
  assert.equal(warm.eqHighDb, -1.5);
  assert.equal(warm.autoLevelOn, false);

  const san = sanitizeVoicePrefs({ studioVoiceOn: true, studioVoiceProfile: 'invalid', uiSpectrogramOpen: false });
  assert.equal(san.studioVoiceOn, true);
  assert.equal(san.studioVoiceProfile, 'default');
  assert.equal(san.uiSpectrogramOpen, false);
});

test('VoiceInputStudioPanel implements calm NVIDIA Broadcast-style layout with lazy Spectrogram and honest CPU readout', () => {
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const playerSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'RawVsCleanedPlayer.jsx'), 'utf8');

  // Calm layout: no cluttered walkthrough banner or dead GPU Driver (N/A) toggle on the main screen
  assert.equal(/<VoiceStudioWalkthrough/.test(panelSrc), false, 'duplicate walkthrough bar must stay removed');
  assert.equal(/\(N\/A\)/.test(panelSrc), false, 'dead GPU Driver (N/A) toggle must stay hidden');

  // 3 clean effect cards + profile select + honest isolated audio host CPU metric
  assert.match(panelSrc, /Noise removal/);
  assert.match(panelSrc, /Echo &amp; leak shield/);
  assert.match(panelSrc, /Studio voice/);
  assert.match(panelSrc, /id="studio-voice-profile-select"/);
  assert.match(panelSrc, /resourceUsage\.audioHostCpuPct/);
  assert.match(panelSrc, /role="meter"/);
  assert.match(panelSrc, /aria-label="Detected bridge modes"/);

  // Power tools & Spectrogram gated cleanly behind collapsed drawers
  assert.match(panelSrc, /const \[testOpen, setTestOpen\] = useState\(false\);/);
  assert.match(panelSrc, /const \[advancedOpen, setAdvancedOpen\] = useState\(false\);/);
  assert.match(panelSrc, /const \[spectrogramOpen, setSpectrogramOpen\] = useState\(false\);/);
  assert.match(panelSrc, /\{spectrogramOpen && \([\s\S]*?<SpectrogramTestBench \/>/);

  // RawVsCleanedPlayer uses live sample rate instead of hardcoded 48 kHz
  assert.equal(/lossless 48 kHz WAV/.test(playerSrc), false);
  assert.match(playerSrc, /lossless \{khzText\} WAV/);
});
