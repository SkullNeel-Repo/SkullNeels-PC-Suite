/**
 * Pure, dependency-free Stage A voice audio diagnostics & lossless A/B utilities.
 * - Narrowband Goertzel mains-hum prominence detector (50 / 60 / 120 Hz)
 * - Perceived-RMS loudness matching for fair Raw vs Enhanced A/B listening
 * - Standard RIFF/WAVE PCM16 mono encoder for zero-compression local WAV export
 * - Read-only Voicemeeter & virtual-bridge health audit (never mutates Voicemeeter)
 */

/**
 * Computes narrowband power at `targetHz` over `samples` using the Goertzel algorithm
 * with a Hann window (reduces spectral leakage from speech fundamentals).
 */
export function computeGoertzelPower(samples, sampleRate, targetHz) {
  const n = samples?.length || 0;
  const sr = Number(sampleRate) || 48000;
  const f = Number(targetHz);
  if (n < 64 || !Number.isFinite(f) || f <= 0 || f >= sr * 0.49) return 0;

  const w = (2 * Math.PI * f) / sr;
  const coeff = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  const invNm1 = 1 / (n - 1);
  let winSum = 0;

  for (let i = 0; i < n; i += 1) {
    const win = 0.5 * (1 - Math.cos(2 * Math.PI * i * invNm1));
    winSum += win;
    const s0 = samples[i] * win + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }

  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  const norm = Math.max(1, winSum * winSum * 0.25);
  return Math.max(0, power / norm);
}

/**
 * Detects persistent tonal electrical mains hum at 50 Hz, 60 Hz, and 120 Hz.
 * Returns { h50, h60, h120, detectedHz: number[], prominenceDb: Record<number, number> }.
 * Only flags a frequency when its tone exceeds BOTH neighboring sideband probes
 * by >= `minProminenceDb` (default 9 dB) and sits above `minLevelDbfs` (default -72 dBFS).
 */
export function detectMainsHumFrequencies(samples, sampleRate = 48000, opts = {}) {
  const minProminenceDb = Number.isFinite(opts.minProminenceDb) ? opts.minProminenceDb : 9;
  const minLevelDbfs = Number.isFinite(opts.minLevelDbfs) ? opts.minLevelDbfs : -72;
  const n = samples?.length || 0;
  const sr = Number(sampleRate) || 48000;
  const minPower = Math.pow(10, minLevelDbfs / 10);
  const empty = { h50: false, h60: false, h120: false, detectedHz: [], prominenceDb: { 50: 0, 60: 0, 120: 0 } };
  if (n < 512) return empty;

  // Reject loud broadband speech frames so voiced chest fundamentals don't false-trigger notches
  let sq = 0;
  for (let i = 0; i < n; i += 1) sq += samples[i] * samples[i];
  const rms = Math.sqrt(sq / n);
  if (rms < 0.0001 || rms > 0.25) return empty;

  const probes = [
    { hz: 50, low: 26, high: 74 },
    { hz: 60, low: 34, high: 86 },
    { hz: 120, low: 92, high: 148 }
  ];

  const prominenceDb = { 50: 0, 60: 0, 120: 0 };
  const tonePowers = { 50: 0, 60: 0, 120: 0 };
  const detectedHz = [];

  for (const p of probes) {
    const toneP = computeGoertzelPower(samples, sr, p.hz);
    tonePowers[p.hz] = toneP;
    if (toneP < minPower) continue;
    const neighborMax = Math.max(
      1e-12,
      computeGoertzelPower(samples, sr, p.low),
      computeGoertzelPower(samples, sr, p.high)
    );
    const prom = 10 * Math.log10(Math.max(1e-12, toneP) / neighborMax);
    prominenceDb[p.hz] = Math.round(prom * 10) / 10;
    if (prom >= minProminenceDb) {
      detectedHz.push(p.hz);
    }
  }

  // Prevent adjacent 50/60 Hz mains spectral bleed from engaging both notches simultaneously
  if (detectedHz.includes(50) && detectedHz.includes(60)) {
    const dropHz = tonePowers[50] >= tonePowers[60] ? 60 : 50;
    const idx = detectedHz.indexOf(dropHz);
    if (idx !== -1) detectedHz.splice(idx, 1);
  }

  return {
    h50: detectedHz.includes(50),
    h60: detectedHz.includes(60),
    h120: detectedHz.includes(120),
    detectedHz,
    prominenceDb
  };
}

/**
 * Computes active-signal RMS (dBFS) and true sample peak (dBFS) over a Float32 PCM buffer.
 * Uses a gated RMS window (frames above -60 dBFS) when speech is present so leading silence
 * does not skew loudness-matching comparisons.
 */
export function computeSampleLevels(samples, sampleRate = 48000) {
  const n = samples?.length || 0;
  if (n === 0) return { rmsDb: -90, peakDb: -90, activeRmsDb: -90 };

  let totalSq = 0;
  let peak = 0;
  const blockSize = Math.max(128, Math.round((Number(sampleRate) || 48000) * 0.02));
  let activeSqSum = 0;
  let activeCount = 0;

  for (let offset = 0; offset < n; offset += blockSize) {
    const end = Math.min(n, offset + blockSize);
    let blkSq = 0;
    for (let i = offset; i < end; i += 1) {
      const s = samples[i];
      if (!Number.isFinite(s)) continue;
      const a = s < 0 ? -s : s;
      if (a > peak) peak = a;
      blkSq += s * s;
    }
    totalSq += blkSq;
    const blkRms = Math.sqrt(blkSq / Math.max(1, end - offset));
    if (blkRms >= 0.001) { // >= -60 dBFS active block
      activeSqSum += blkSq;
      activeCount += (end - offset);
    }
  }

  const rms = Math.sqrt(totalSq / n);
  const activeRms = activeCount > 0 ? Math.sqrt(activeSqSum / activeCount) : rms;
  const toDb = (lin) => (lin > 0.0000316 ? Math.max(-90, Math.min(0, Math.round(20 * Math.log10(lin) * 10) / 10)) : -90);
  return {
    rmsDb: toDb(rms),
    activeRmsDb: toDb(activeRms),
    peakDb: toDb(peak)
  };
}

/**
 * Computes safe loudness-matching playback gains so Raw vs Enhanced tracks play at equal
 * perceived loudness (always trims down or lifts gently without clipping above -0.5 dBFS).
 */
export function computeLoudnessMatchGains(rawSamples, cleanSamples, sampleRate = 48000, maxShiftDb = 12) {
  const raw = computeSampleLevels(rawSamples, sampleRate);
  const clean = computeSampleLevels(cleanSamples, sampleRate);
  const cap = Math.max(0, Math.min(18, Number(maxShiftDb) || 12));

  if (raw.activeRmsDb <= -75 || clean.activeRmsDb <= -75) {
    return {
      matched: false,
      raw,
      clean,
      targetRmsDb: Math.min(raw.activeRmsDb, clean.activeRmsDb),
      rawGainDb: 0,
      cleanGainDb: 0,
      rawGainLin: 1,
      cleanGainLin: 1,
      deltaDb: 0
    };
  }

  // Match to the quieter track (or pull down any track whose boost would clip -0.5 dBFS)
  const targetRmsDb = Math.min(raw.activeRmsDb, clean.activeRmsDb);
  const clampShift = (desired, peakDb) => {
    const capped = Math.max(-cap, Math.min(cap, desired));
    const maxSafeBoost = Math.max(-cap, -0.5 - peakDb);
    return Math.round(Math.min(capped, maxSafeBoost) * 10) / 10;
  };

  const rawGainDb = clampShift(targetRmsDb - raw.activeRmsDb, raw.peakDb);
  const cleanGainDb = clampShift(targetRmsDb - clean.activeRmsDb, clean.peakDb);
  return {
    matched: true,
    raw,
    clean,
    targetRmsDb: Math.round(targetRmsDb * 10) / 10,
    rawGainDb,
    cleanGainDb,
    rawGainLin: Math.pow(10, rawGainDb / 20),
    cleanGainLin: Math.pow(10, cleanGainDb / 20),
    deltaDb: Math.round((clean.activeRmsDb - raw.activeRmsDb) * 10) / 10
  };
}

/**
 * Encodes mono Float32 PCM samples into a standards-compliant RIFF/WAVE PCM16 ArrayBuffer.
 */
export function encodeMonoWavPcm16(samples, sampleRate = 48000, linearGain = 1.0) {
  const n = samples?.length || 0;
  const sr = Math.max(8000, Math.min(192000, Math.round(Number(sampleRate) || 48000)));
  const gain = Number.isFinite(linearGain) ? Math.max(0, Math.min(8, linearGain)) : 1.0;
  const dataBytes = n * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM uncompressed
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 2, true); // Byte rate = sr * ch * bytesPerSample
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < n; i += 1) {
    const scaled = samples[i] * gain;
    const clamped = scaled < -1 ? -1 : (scaled > 1 ? 1 : scaled);
    view.setInt16(offset, clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767), true);
    offset += 2;
  }

  return buffer;
}

/**
 * Safely converts an ArrayBuffer, Float32Array, Uint8Array, or Node Buffer received
 * over Electron IPC into a contiguous Float32Array by reinterpreting 4-byte float32
 * samples (respecting byteOffset and byteLength — never turning raw bytes into floats).
 */
export function bytesToFloat32Array(input) {
  if (!input) return new Float32Array(0);
  if (input instanceof Float32Array) {
    return input;
  }
  if (input instanceof ArrayBuffer) {
    const usableBytes = input.byteLength - (input.byteLength % 4);
    if (usableBytes <= 0) return new Float32Array(0);
    return new Float32Array(input, 0, usableBytes / 4);
  }
  if (ArrayBuffer.isView(input)) {
    const usableBytes = input.byteLength - (input.byteLength % 4);
    if (usableBytes <= 0) return new Float32Array(0);
    const copied = new Uint8Array(usableBytes);
    const view = new Uint8Array(input.buffer, input.byteOffset, usableBytes);
    copied.set(view);
    return new Float32Array(copied.buffer);
  }
  return new Float32Array(0);
}

/**
 * Merges an array of Float32Array chunks into a single contiguous Float32Array.
 */
export function concatFloat32Chunks(chunks = []) {
  let total = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    total += chunks[i]?.length || 0;
  }
  const out = new Float32Array(total);
  let pos = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    const c = chunks[i];
    if (!c?.length) continue;
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

/**
 * Read-only Voicemeeter & virtual audio bridge diagnostic audit.
 * NEVER modifies Voicemeeter or Windows settings; surfaces concrete causes & fixes.
 */
export function diagnoseVoicemeeterAndBridge({
  outputDevices = [],
  inputDevices = [],
  selectedOutputId = '',
  liveRateHz = null,
  trackRateHz = null,
  voicemeeterRunning = null,
  workletStats = null,
  bridgeStatus = 'idle'
} = {}) {
  const outs = Array.isArray(outputDevices) ? outputDevices : [];
  const ins = Array.isArray(inputDevices) ? inputDevices : [];
  const selectedOut = outs.find((o) => o?.deviceId === selectedOutputId) || null;
  const outLabel = String(selectedOut?.label || '');
  const isVoicemeeter = /voicemeeter/i.test(outLabel);
  const isVbCable = /\bcable\s+input\b/i.test(outLabel) && !isVoicemeeter;

  const hasVbCable = outs.some((o) => /\bcable\s+input\b/i.test(String(o?.label || '')));
  const hasB1Mic = ins.some((d) => /\bvoicemeeter\s+out\s+b1\b/i.test(String(d?.label || '')));
  const hasAuxMic = ins.some((d) => /\bvoicemeeter\s+out\s+b2\b/i.test(String(d?.label || '')));
  const isAuxOut = /\bvoicemeeter\s+aux\s+input\b/i.test(outLabel);

  const underruns = Number(workletStats?.underruns) || 0;
  const overruns = Number(workletStats?.overruns) || 0;
  const totalGlitches = underruns + overruns;
  const driftPpm = Number.isFinite(Number(workletStats?.driftPpm)) ? Math.round(Number(workletStats.driftPpm)) : 0;

  const rateMismatch = Boolean(
    (Number(liveRateHz) > 0 && Math.abs(Number(liveRateHz) - 48000) > 50) ||
    (Number(trackRateHz) > 0 && Math.abs(Number(trackRateHz) - 48000) > 50)
  );

  const findings = [];
  if (isVoicemeeter && voicemeeterRunning === false) {
    findings.push({
      id: 'vm_stopped',
      severity: 'error',
      title: 'Voicemeeter is not running',
      detail: 'Voicemeeter virtual buses stay silent until Voicemeeter is open with B1 enabled on Virtual Input.'
    });
  }
  if (isVoicemeeter && !isAuxOut && !hasB1Mic && ins.length > 0) {
    findings.push({
      id: 'vm_missing_b1',
      severity: 'warn',
      title: 'Voicemeeter Out B1 not detected',
      detail: 'Check Windows Sound → Recording and ensure "Voicemeeter Out B1" is enabled.'
    });
  }
  if (isVoicemeeter && isAuxOut && !hasAuxMic && ins.length > 0) {
    findings.push({
      id: 'vm_missing_b2',
      severity: 'warn',
      title: 'Voicemeeter Out B2 (AUX) not detected',
      detail: 'Enable "Voicemeeter Out B2" in Windows Sound → Recording or route to standard Voicemeeter Input (B1).'
    });
  }
  if (rateMismatch) {
    const actualHz = Number(trackRateHz) > 0 && Math.abs(Number(trackRateHz) - 48000) > 50 ? trackRateHz : liveRateHz;
    findings.push({
      id: 'sample_rate_mismatch',
      severity: 'warn',
      title: `Sample-rate mismatch (${(actualHz / 1000).toFixed(1)} kHz vs 48.0 kHz)`,
      detail: 'Set your physical mic, Voicemeeter System Settings (Preferred Main SampleRate), and Voicemeeter VAIO devices to 48000 Hz to prevent resampling jitter and robotic shimmer.'
    });
  }
  if (totalGlitches >= 2) {
    findings.push({
      id: 'buffer_glitches',
      severity: 'warn',
      title: `${totalGlitches} audio buffer glitches detected (${underruns} under / ${overruns} over)`,
      detail: 'Untouched Voicemeeter often defaults to high-jitter MME buffers. In Voicemeeter → Menu → System Settings, check WDM buffering (256–512 samples) or switch to VB-CABLE direct wire.'
    });
  }
  if (Math.abs(driftPpm) >= 450) {
    findings.push({
      id: 'clock_drift',
      severity: 'info',
      title: `Active clock-drift compensation (${driftPpm > 0 ? '+' : ''}${driftPpm} ppm)`,
      detail: 'Your mic clock and virtual bridge clock are slightly offset. Drift compensation is keeping audio continuous without dropping words.'
    });
  }

  const recommendVbCable = Boolean(
    isVoicemeeter && !hasVbCable && (totalGlitches >= 2 || rateMismatch || voicemeeterRunning === false || Math.abs(driftPpm) >= 450)
  );

  const checklist = isVoicemeeter
    ? [
        'In Voicemeeter, ensure B1 (or B2 for AUX) is lit ON for the Virtual Input strip.',
        'In Voicemeeter → Menu → System Settings: set Preferred Main SampleRate to 48000 Hz (read-only advice; app never edits Voicemeeter).',
        'Prefer WDM (256–512 samples) over MME inside Voicemeeter A1 output to minimize buffer stutter.',
        'Match Windows Sound Input & Voicemeeter VAIO devices to 24-bit / 48000 Hz.',
        'In Discord → Voice & Video: select Voicemeeter Out B1 and keep Krisp / Echo Cancellation Off.'
      ]
    : [
        'Keep your physical microphone set to 24-bit / 48000 Hz in Windows Sound.',
        'Use VB-CABLE Input → CABLE Output for the lowest-jitter zero-config bridge to Discord.',
        'Keep Discord Krisp / Noise Suppression Off when Voice Studio or a GPU mic driver is active.'
      ];

  const status = findings.some((f) => f.severity === 'error')
    ? 'error'
    : findings.some((f) => f.severity === 'warn')
      ? 'warn'
      : bridgeStatus === 'active'
        ? 'healthy'
        : 'ready';

  return {
    bridgeType: isVoicemeeter ? 'voicemeeter' : isVbCable ? 'vb_cable' : (outLabel ? 'other' : 'none'),
    bridgeLabel: isVoicemeeter ? 'Voicemeeter' : isVbCable ? 'VB-CABLE (Direct Wire)' : (outLabel || 'No Bridge Selected'),
    status,
    driftPpm,
    totalGlitches,
    underruns,
    overruns,
    rateMismatch,
    recommendVbCable,
    findings,
    checklist,
    readOnlyNote: 'Read-only diagnostics — SkullNeel\'s PC Suite never modifies Voicemeeter settings.'
  };
}

/**
 * Strips Windows user paths, usernames, email addresses, tokens, MACs, and IPv4 addresses
 * from arbitrary diagnostic strings before sharing a support bundle.
 */
export function redactDiagnosticText(value) {
  let s = String(value ?? '');
  if (!s) return '';
  s = s.replace(/[A-Za-z]:\\Users\\[^\\/\s"'<>|]+/gi, '<USER_DIR>');
  s = s.replace(/\/(?:Users|home)\/[^/\s"'<>|]+/gi, '<USER_DIR>');
  s = s.replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{16,}\b/g, '<REDACTED_TOKEN>');
  s = s.replace(/\bBearer\s+[A-Za-z0-9._-]{12,}/gi, 'Bearer <REDACTED>');
  s = s.replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, '<REDACTED_TOKEN>');
  s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '<REDACTED_EMAIL>');
  s = s.replace(/\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g, '<REDACTED_MAC>');
  s = s.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<REDACTED_IP>');
  return s.slice(0, 400);
}

/**
 * Builds a strictly redacted, single-click Support Bundle JSON object for cross-rig
 * end-user bug reports (zero usernames, C:\Users\ paths, tokens, MACs, or public IPs).
 */
export function buildRedactedSupportBundle({
  appVersion = '',
  platform = 'win32',
  gpuName = '',
  gpuBackend = '',
  liveRateHz = null,
  trackRateHz = null,
  micLabel = '',
  bridgeLabel = '',
  monitorLabel = '',
  isActive = false,
  bridgeStatus = 'idle',
  listenMode = 'off',
  voicemeeterRunning = null,
  aecStatus = null,
  workletStats = null,
  lastError = '',
  leakRisks = [],
  prefs = null,
  renderDeviceCount = 0,
  inputDeviceCount = 0,
  outputDeviceCount = 0
} = {}) {
  const safePrefs = prefs && typeof prefs === 'object'
    ? {
        loopbackAecOn: Boolean(prefs.loopbackAecOn !== false),
        loopbackAecMode: String(prefs.loopbackAecMode || 'aggressive'),
        zeroLeakMode: Boolean(prefs.zeroLeakMode),
        zeroLeakFloorDb: Number.isFinite(Number(prefs.zeroLeakFloorDb)) ? Number(prefs.zeroLeakFloorDb) : -60,
        hfLeakSuppress: prefs.hfLeakSuppress !== false,
        studioNsOn: prefs.studioNsOn !== false,
        transientSuppressOn: prefs.transientSuppressOn !== false,
        tonalCleanerOn: prefs.tonalCleanerOn !== false,
        comfortNoiseOn: prefs.comfortNoiseOn !== false,
        echoCancel: Boolean(prefs.echoCancel),
        webrtcNs: Boolean(prefs.webrtcNs),
        autoGain: Boolean(prefs.autoGain),
        noiseGateOn: Boolean(prefs.noiseGateOn),
        gateThresholdDb: Number.isFinite(Number(prefs.gateThresholdDb)) ? Number(prefs.gateThresholdDb) : -52,
        gateFloorDb: Number.isFinite(Number(prefs.gateFloorDb)) ? Number(prefs.gateFloorDb) : -30,
        highPassHz: Number.isFinite(Number(prefs.highPassHz)) ? Number(prefs.highPassHz) : 80,
        latencyProfile: String(prefs.latencyProfile || 'balanced'),
        strength: Number.isFinite(Number(prefs.strength)) ? Number(prefs.strength) : 0.72
      }
    : null;

  return {
    schema: 'skullneel-voice-support-v1',
    redacted: true,
    generatedAt: new Date().toISOString(),
    appVersion: redactDiagnosticText(appVersion || 'unknown'),
    platform: redactDiagnosticText(platform || 'win32'),
    gpu: {
      name: redactDiagnosticText(gpuName || 'unknown'),
      backend: redactDiagnosticText(gpuBackend || 'unknown')
    },
    devices: {
      inputCount: Number(inputDeviceCount) || 0,
      outputCount: Number(outputDeviceCount) || 0,
      renderCount: Number(renderDeviceCount) || 0,
      mic: redactDiagnosticText(micLabel || 'none'),
      bridge: redactDiagnosticText(bridgeLabel || 'none'),
      monitor: redactDiagnosticText(monitorLabel || 'none')
    },
    session: {
      active: Boolean(isActive),
      bridgeStatus: redactDiagnosticText(bridgeStatus || 'idle'),
      listenMode: redactDiagnosticText(listenMode || 'off'),
      voicemeeterRunning: voicemeeterRunning === null ? null : Boolean(voicemeeterRunning),
      liveRateHz: Number(liveRateHz) > 0 ? Number(liveRateHz) : null,
      trackRateHz: Number(trackRateHz) > 0 ? Number(trackRateHz) : null
    },
    aec: {
      ok: Boolean(aecStatus?.ok),
      active: Boolean(aecStatus?.active),
      dualCapture: Boolean(aecStatus?.dualCapture),
      eventDriven: Boolean(aecStatus?.eventDriven),
      deviceName: redactDiagnosticText(aecStatus?.deviceName || ''),
      commDeviceName: redactDiagnosticText(aecStatus?.commDeviceName || ''),
      sampleRate: Number(aecStatus?.sampleRate) || 0,
      error: redactDiagnosticText(aecStatus?.error || ''),
      refDb: Number.isFinite(Number(workletStats?.aecRefDb)) ? Math.round(Number(workletStats.aecRefDb) * 10) / 10 : null,
      delayMs: Number.isFinite(Number(workletStats?.aecDelayMs)) ? Math.round(Number(workletStats.aecDelayMs)) : null,
      cutDb: Number.isFinite(Number(workletStats?.aecEchoCutDb)) ? Math.round(Number(workletStats.aecEchoCutDb) * 10) / 10 : null,
      hfCutDb: Number.isFinite(Number(workletStats?.hfLeakCutDb)) ? Math.round(Number(workletStats.hfLeakCutDb) * 10) / 10 : null,
      ns2CutDb: Number.isFinite(Number(workletStats?.nsStageCutDb)) ? Math.round(Number(workletStats.nsStageCutDb) * 10) / 10 : null,
      shadowSwitches: Number(workletStats?.aecShadowSwitches) || 0,
      transientCuts: Number(workletStats?.transientCutCount) || 0,
      tonalNotches: Number(workletStats?.tonalNotchCount) || 0,
      doubleTalk: Boolean(workletStats?.aecDoubleTalk),
      underruns: Number(workletStats?.underruns) || 0,
      overruns: Number(workletStats?.overruns) || 0,
      driftPpm: Number.isFinite(Number(workletStats?.driftPpm)) ? Math.round(Number(workletStats.driftPpm)) : 0
    },
    leakRisks: (Array.isArray(leakRisks) ? leakRisks : []).slice(0, 10).map((r) => redactDiagnosticText(
      typeof r === 'string' ? r : `${r?.severity || 'warn'}:${r?.title || r?.id || ''}`
    )),
    lastError: redactDiagnosticText(lastError || ''),
    prefs: safePrefs
  };
}
