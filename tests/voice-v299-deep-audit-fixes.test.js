const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

test('v2.9.9 fix: voice-audio-host strictly blocks Voicemeeter In 1..5, pulls graph silently, clears stale hum, and engages manual 300-600 Hz notches', () => {
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  assert.match(hostSrc, /const VIRTUAL_BRIDGE_RE = \/\\b\(cable\\s\+input\|voicemeeter\\s\+\(\?:aux\\s\+\|vaio3\\s\+\)\?input\|hi-fi\\s\+cable\\s\+input\)\\b\/i;/);
  assert.match(hostSrc, /const VOICEMEETER_HW_STRIP_RE = \/\\bvoicemeeter\\s\+in\\s\+\\d\+\\b\/i;/);
  assert.match(hostSrc, /VOICEMEETER_ANY_RE\.test\(nextLabel \|\| ''\)/);
  assert.match(hostSrc, /if \(!needHum\) \{[\s\S]{0,360}activeHumHz = \[\];/);
  assert.match(hostSrc, /const useUpper50 = !bypass && \(\(autoHum && has50\) \|\| \(manualHum && \(has50 \|\| !has60\)\)\);/);
  assert.match(hostSrc, /const useUpper60 = !bypass && \(\(autoHum && has60\) \|\| \(manualHum && \(has60 \|\| !has50\)\)\);/);
  assert.match(hostSrc, /let graphPullSink = null;[\s\S]*pull\.gain\.value = 0;[\s\S]*cleanAnalyser\.connect\(pull\);[\s\S]*pull\.connect\(ctx\.destination\);/);
});

test('v2.9.9 fix: voice-audio-window serializes syncLoopbackAec with monotonic generation guard', () => {
  const winSrc = fs.readFileSync(path.join(ROOT, 'electron', 'voice-audio-window.js'), 'utf8');
  assert.match(winSrc, /let loopbackGen = 0;/);
  assert.match(winSrc, /loopbackGen \+= 1;/);
  assert.match(winSrc, /const myGen = loopbackGen;/);
  assert.match(winSrc, /if \(myGen !== loopbackGen \|\| !hostWin \|\| hostWin\.isDestroyed\(\)\) \{[\s\S]{0,60}res\?\.stop\?\.\(\);/);
});

test('v2.9.9 fix: VoiceStudioContext preserves mute on reconnect, resolves liveTrackLabel for leak risks, guards vendor double-processing, and recalls per-mic synchronously', () => {
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  assert.match(ctxSrc, /const \[liveTrackLabel, setLiveTrackLabel\] = useState\(''\);/);
  assert.match(ctxSrc, /if \(!preserveReconnect\) setMuted\(false\);/);
  assert.match(ctxSrc, /muted: Boolean\(opts\?\.isReconnect \? liveSettingsRef\.current\.muted : false\)/);
  assert.match(ctxSrc, /selectedMicLabel: prefs\.selectedDeviceLabel \|\| liveTrackLabel \|\| defaultMicLabel/);
  assert.match(ctxSrc, /const selectedIsVendorMic = activeVendor === 'nvidia_broadcast' \|\| activeVendor === 'amd_noise_suppression';/);
  assert.match(ctxSrc, /const mergedPatch = recalledPatch \? \{ \.\.\.basePatch, \.\.\.recalledPatch \} : basePatch;/);
  assert.doesNotMatch(ctxSrc, /if \(ev\.type === 'started'\) \{[\s\S]{0,220}setMuted\(false\);/);
});

test('v2.9.9 fix: VoiceInputStudioPanel exposes 1-click virtual bridge switch during GPU passthrough & RawVsCleanedPlayer cancels active capture on unmount', () => {
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  assert.match(panelSrc, /autoVoiceRoute\.availableBridgeModes\.filter\(\(m\) => m\.kind === 'virtual_bridge'\)/);
  assert.match(panelSrc, /Use \{m\.shortLabel \|\| m\.label\}/);

  const playerSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'RawVsCleanedPlayer.jsx'), 'utf8');
  assert.match(playerSrc, /useEffect\(\(\) => \(\) => \{\s*if \(recordingRef\.current\) stopSampleRecordingRef\.current\?\.\(\);\s*\}, \[\]\);/);
});
