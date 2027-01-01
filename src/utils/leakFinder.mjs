/**
 * Pure, dependency-free Headset / IEM Playback Leak Finder & Diagnosis engine.
 *
 * Detects the exact mechanisms behind earphone/IEM/headset playback leak:
 *  - Instant shared-ground / TRRS / USB-dongle electrical crosstalk (0–4 ms lag)
 *  - High-frequency bleed (6.8–20 kHz cymbals, sibilance, game transients)
 *  - Sub-6.8 kHz acoustic shell coupling & room reverb tails
 *  - Hardware-muted crosstalk (bleed present even with physical mic switch muted)
 *  - Digital leaks (Stereo Mix / Wave Out Mix, double-AEC pumping, Discord routing)
 */

import { computeGoertzelPower } from './voiceAudioDiagnostics.mjs';

export const LEAK_PROBE_SCHEDULE = Object.freeze({
  totalSeconds: 2.8,
  baselineStartSec: 0.05,
  baselineEndSec: 0.35,
  lfStartSec: 0.45,
  lfEndSec: 1.25,
  lfFreqHz: 550,
  hfStartSec: 1.45,
  hfEndSec: 2.25,
  hfFreqHz: 10500,
  tailStartSec: 2.30,
  tailEndSec: 2.65
});

function toDb(linPower) {
  if (!Number.isFinite(linPower) || linPower <= 1e-12) return -90;
  return Math.max(-90, Math.min(0, Math.round(10 * Math.log10(linPower) * 10) / 10));
}

function sliceWindow(pcm, sr, startSec, endSec) {
  const s = Math.max(0, Math.min(pcm.length, Math.floor(startSec * sr)));
  const e = Math.max(s, Math.min(pcm.length, Math.floor(endSec * sr)));
  return pcm.subarray(s, e);
}

function estimateRms(seg) {
  if (!seg || seg.length === 0) return 0;
  let sq = 0;
  for (let i = 0; i < seg.length; i += 1) {
    const v = Number.isFinite(seg[i]) ? seg[i] : 0;
    sq += v * v;
  }
  return Math.sqrt(sq / seg.length);
}

function estimateBurstLagMs(pcm, sr, burstStartSec, targetHz, baselineRms) {
  const searchStart = Math.max(0, Math.floor(burstStartSec * sr));
  const maxSearch = Math.min(pcm.length, searchStart + Math.floor(0.22 * sr));
  const blockLen = Math.max(48, Math.floor(sr * 0.002)); // 2 ms resolution
  const threshold = Math.max(0.0008, baselineRms * 3.0);

  for (let idx = searchStart; idx + blockLen <= maxSearch; idx += blockLen) {
    const block = pcm.subarray(idx, idx + blockLen);
    const rms = estimateRms(block);
    if (rms >= threshold) {
      const toneP = computeGoertzelPower(block, sr, targetHz);
      if (toneP >= threshold * threshold * 0.15) {
        return Math.round(((idx - searchStart) / sr) * 1000 * 10) / 10;
      }
    }
  }
  return null;
}

/**
 * Analyzes a raw microphone PCM capture recorded during the 2.8s dual-band Leak Finder sweep.
 */
export function analyzeLeakProbePcm(rawPcm, sampleRate = 48000, schedule = LEAK_PROBE_SCHEDULE) {
  const sr = Number.isFinite(sampleRate) && sampleRate >= 16000 ? sampleRate : 48000;
  if (!rawPcm || rawPcm.length < Math.floor(sr * 0.8)) {
    return {
      ok: false,
      error: 'Capture too short to analyze playback leak.',
      baselineDb: -90,
      lfBleedDb: 0,
      hfBleedDb: 0,
      tailBleedDb: 0,
      lfPeakDb: -90,
      hfPeakDb: -90,
      estimatedLagMs: null,
      electricalCrosstalk: false,
      hfLeakDetected: false,
      lfLeakDetected: false
    };
  }

  const baseSeg = sliceWindow(rawPcm, sr, schedule.baselineStartSec, schedule.baselineEndSec);
  const lfSeg = sliceWindow(rawPcm, sr, schedule.lfStartSec + 0.08, schedule.lfEndSec - 0.05);
  const hfSeg = sliceWindow(rawPcm, sr, schedule.hfStartSec + 0.08, schedule.hfEndSec - 0.05);
  const tailSeg = sliceWindow(rawPcm, sr, schedule.tailStartSec, schedule.tailEndSec);

  const baseRms = estimateRms(baseSeg);
  const baseLfP = Math.max(1e-11, computeGoertzelPower(baseSeg, sr, schedule.lfFreqHz));
  const baseHfP = Math.max(1e-11, computeGoertzelPower(baseSeg, sr, schedule.hfFreqHz));

  const lfToneP = computeGoertzelPower(lfSeg, sr, schedule.lfFreqHz);
  const lfSideP = Math.max(
    1e-11,
    computeGoertzelPower(lfSeg, sr, schedule.lfFreqHz - 140),
    computeGoertzelPower(lfSeg, sr, schedule.lfFreqHz + 140)
  );
  const hfToneP = computeGoertzelPower(hfSeg, sr, schedule.hfFreqHz);
  const hfSideP = Math.max(
    1e-11,
    computeGoertzelPower(hfSeg, sr, schedule.hfFreqHz - 650),
    computeGoertzelPower(hfSeg, sr, schedule.hfFreqHz + 650)
  );

  const tailRms = estimateRms(tailSeg);
  const lfBleedDb = Math.max(0, Math.round(10 * Math.log10(Math.max(1e-11, lfToneP) / Math.max(baseLfP, lfSideP * 0.5)) * 10) / 10);
  const hfBleedDb = Math.max(0, Math.round(10 * Math.log10(Math.max(1e-11, hfToneP) / Math.max(baseHfP, hfSideP * 0.5)) * 10) / 10);
  const tailBleedDb = Math.max(0, Math.round(20 * Math.log10(Math.max(1e-6, tailRms) / Math.max(1e-6, baseRms)) * 10) / 10);

  const lfLagMs = lfBleedDb >= 8 ? estimateBurstLagMs(rawPcm, sr, schedule.lfStartSec, schedule.lfFreqHz, baseRms) : null;
  const hfLagMs = hfBleedDb >= 8 ? estimateBurstLagMs(rawPcm, sr, schedule.hfStartSec, schedule.hfFreqHz, baseRms) : null;
  const validLags = [lfLagMs, hfLagMs].filter((v) => Number.isFinite(v));
  const estimatedLagMs = validLags.length > 0 ? Math.min(...validLags) : null;

  const lfLeakDetected = lfBleedDb >= 10 && toDb(lfToneP) > -72;
  const hfLeakDetected = hfBleedDb >= 9 && toDb(hfToneP) > -74;
  // Near-instant arrival (<= 4 ms) OR simultaneous wideband HF bleed strongly indicates shared-ground electrical crosstalk
  const electricalCrosstalk = (estimatedLagMs !== null && estimatedLagMs <= 4.0) && (lfLeakDetected || hfLeakDetected);

  return {
    ok: true,
    baselineDb: toDb(baseRms * baseRms),
    lfPeakDb: toDb(lfToneP),
    hfPeakDb: toDb(hfToneP),
    lfBleedDb,
    hfBleedDb,
    tailBleedDb,
    estimatedLagMs,
    electricalCrosstalk,
    lfLeakDetected,
    hfLeakDetected
  };
}

/**
 * Resolves the active Leak Shield preset ID ('off' | 'balanced' | 'zero_leak') from prefs.
 */
export function resolveLeakShieldId(prefs = {}) {
  if (prefs.loopbackAecOn === false || prefs.loopbackAecMode === 'off') return 'off';
  if (prefs.loopbackAecMode === 'aggressive' && prefs.zeroLeakMode !== false) return 'zero_leak';
  return 'balanced';
}

/**
 * Produces a plain-English diagnosis and ordered one-click fixes combining
 * instant digital/device audits with optional active dual-band probe results.
 */
export function evaluateLeakDiagnosis({
  probeMetrics = null,
  digitalLeakRisks = [],
  webrtcEchoCancelOn = false,
  webrtcNsOn = false,
  zeroLeakMode = false,
  loopbackAecOn = true,
  aecActive = false,
  aecStatus = null,
  loopbackDeviceId = '',
  renderDevices = [],
  discordReadiness = null,
  micHardwareMuted = false,
  micLabel = ''
} = {}) {
  const flags = [];
  const isHeadsetLike = /\b(headset|earphone|iem|earbud|buds|3\.5|realtek|combo|jack|hyperx|razer|logitech|corsair|steelseries|jbl|boat|sony|sennheiser)\b/i.test(String(micLabel || ''));

  // 1. Digital capture leak risks (Stereo Mix / Wave Out Mix / Voicemeeter B1 feedback)
  if (Array.isArray(digitalLeakRisks)) {
    for (const r of digitalLeakRisks) {
      if (!r) continue;
      flags.push({
        id: r.id || 'digital_leak',
        severity: r.severity === 'critical' ? 'critical' : 'high',
        title: r.title || 'Digital playback loopback risk',
        detail: r.detail || 'A capture device is looping desktop audio directly into your microphone.',
        fixAction: 'open_sound_settings',
        fixLabel: 'Open Windows Sound'
      });
    }
  }

  // 2. Active probe findings
  if (probeMetrics?.ok) {
    if (micHardwareMuted && (probeMetrics.lfLeakDetected || probeMetrics.hfLeakDetected)) {
      flags.push({
        id: 'hardware_muted_crosstalk',
        severity: 'critical',
        title: 'Electrical crosstalk persists while mic is muted',
        detail: 'Headphone playback bled directly inside the cable/jack into your mic signal (common-ground TRRS wiring). Zero-Leak Shield cuts this in silence; for zero crosstalk during loud speech, use a USB adapter or separate mic.',
        fixAction: zeroLeakMode ? 'separate_mic_tip' : 'enable_zero_leak',
        fixLabel: zeroLeakMode ? 'View Wiring Tip' : 'Enable Zero-Leak'
      });
    } else if (probeMetrics.electricalCrosstalk) {
      flags.push({
        id: 'instant_crosstalk',
        severity: 'high',
        title: `Shared-ground headset crosstalk detected (${probeMetrics.estimatedLagMs} ms)`,
        detail: `Instantaneous bleed jumped +${Math.max(probeMetrics.lfBleedDb, probeMetrics.hfBleedDb).toFixed(0)} dB across your earphone/headset wiring. Full-band Zero-Leak Shield suppresses both low and 6.8–24 kHz bleed.`,
        fixAction: zeroLeakMode ? 'separate_mic_tip' : 'enable_zero_leak',
        fixLabel: zeroLeakMode ? 'View Wiring Tip' : 'Enable Zero-Leak'
      });
    } else if (probeMetrics.hfLeakDetected) {
      flags.push({
        id: 'hf_bleed',
        severity: 'high',
        title: `High-frequency bleed detected (+${probeMetrics.hfBleedDb.toFixed(0)} dB @ 10.5 kHz)`,
        detail: 'Cymbals, sibilance, or game cracks above 6.8 kHz leaked past 16 kHz linear echo cancellation. Full-band HF suppression inside Zero-Leak mode blocks this band.',
        fixAction: 'enable_zero_leak',
        fixLabel: 'Enable Zero-Leak'
      });
    } else if (probeMetrics.lfLeakDetected) {
      flags.push({
        id: 'lf_acoustic_bleed',
        severity: 'mild',
        title: `Acoustic playback bleed detected (+${probeMetrics.lfBleedDb.toFixed(0)} dB @ 550 Hz)`,
        detail: 'Sound from your earcups/speakers reached the mic capsule. Zero-Leak Shield holds silence during pauses and cuts the echo tail.',
        fixAction: 'enable_zero_leak',
        fixLabel: 'Enable Zero-Leak'
      });
    }
  }

  // 3. Software configuration conflicts
  if (!loopbackAecOn) {
    flags.push({
      id: 'loopback_off',
      severity: 'high',
      title: 'Playback Leak Shield is turned off',
      detail: 'Windows WASAPI loopback echo cancellation is disabled, so playback bleed enters your mic untouched.',
      fixAction: 'enable_zero_leak',
      fixLabel: 'Turn On Zero-Leak'
    });
  } else if (!zeroLeakMode) {
    flags.push({
      id: 'not_zero_leak',
      severity: isHeadsetLike ? 'mild' : 'low',
      title: 'Zero-Leak Headset mode is not active',
      detail: 'Balanced mode leaves a −32 dB floor and softer double-talk ratio. Switch to Zero-Leak for full-band −60 dB silence.',
      fixAction: 'enable_zero_leak',
      fixLabel: 'Switch to Zero-Leak'
    });
  }

  if (loopbackAecOn && loopbackDeviceId && aecStatus?.dualCapture === false && Array.isArray(renderDevices)) {
    const commDev = renderDevices.find((d) => d && d.isDefaultComm && d.id !== loopbackDeviceId);
    if (commDev) {
      flags.push({
        id: 'pinned_misses_comm',
        severity: 'high',
        title: `Pinned output misses Discord comms device (${commDev.name})`,
        detail: 'Your manual Reference Output only tracks one device. Switch back to Auto-Track Windows Default Output so both eConsole (YouTube/games) and eCommunications (Discord) are cancelled simultaneously.',
        fixAction: 'reset_loopback_auto',
        fixLabel: 'Use Auto-Track'
      });
    }
  }

  if (loopbackAecOn && webrtcEchoCancelOn) {
    flags.push({
      id: 'double_aec',
      severity: 'high',
      title: 'Double Echo Cancellation active',
      detail: 'Browser AEC is fighting the WASAPI Loopback Shield, causing pumping and letting bursts of playback leak slip through.',
      fixAction: 'disable_browser_aec',
      fixLabel: 'Turn Off Browser AEC'
    });
  }

  if (webrtcNsOn) {
    flags.push({
      id: 'double_ns',
      severity: 'mild',
      title: 'Double Noise Suppression enabled',
      detail: 'WebRTC NS is stacked with RNNoise, which can smear consonants and trigger false double-talk openings.',
      fixAction: 'disable_webrtc_ns',
      fixLabel: 'Turn Off WebRTC NS'
    });
  }

  if (discordReadiness && discordReadiness.overallStatus === 'warn') {
    flags.push({
      id: 'discord_routing',
      severity: 'mild',
      title: 'Discord input is not bound to the clean bridge',
      detail: 'Discord may be reading your raw leaked microphone directly instead of the processed Voice Studio output.',
      fixAction: 'open_discord_guide',
      fixLabel: 'Open Discord Check'
    });
  }

  const hasCritical = flags.some((f) => f.severity === 'critical');
  const hasHigh = flags.some((f) => f.severity === 'high');
  const hasMild = flags.some((f) => f.severity === 'mild');

  const severity = hasCritical ? 'critical' : hasHigh ? 'high' : hasMild ? 'mild' : 'clean';

  let verdictTitle = 'No playback leak detected';
  const dualSuffix = aecStatus?.dualCapture && aecStatus?.commDeviceName
    ? ` (dual capture: ${aecStatus.deviceName || 'Default'} + ${aecStatus.commDeviceName})`
    : '';
  let verdictSummary = loopbackAecOn && aecActive
    ? `Full-band Loopback Leak Shield is live${dualSuffix} and no routing or crosstalk conflicts were found.`
    : 'No routing leaks or conflicting filters found. Start Voice Studio and run the 3-second active probe while playing audio to verify.';

  if (severity === 'critical') {
    verdictTitle = 'Critical playback leak source found';
    verdictSummary = flags.find((f) => f.severity === 'critical')?.detail || 'Direct playback bleed is entering your microphone path.';
  } else if (severity === 'high') {
    verdictTitle = probeMetrics?.ok ? 'Headset playback bleed confirmed' : 'High playback leak risk found';
    verdictSummary = flags.find((f) => f.severity === 'high')?.detail || 'Apply the recommended one-click fix below to lock down full-band leak.';
  } else if (severity === 'mild') {
    verdictTitle = 'Minor leak settings can be tightened';
    verdictSummary = flags.find((f) => f.severity === 'mild')?.detail || 'One quick adjustment will give cleaner silence between words.';
  }

  return {
    severity,
    verdictTitle,
    verdictSummary,
    flags,
    probeMetrics: probeMetrics || null
  };
}
