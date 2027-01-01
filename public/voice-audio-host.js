/**
 * Minimal hidden audio-only engine host (zero UI, zero CSS, zero React, zero 3D, zero ONNX).
 * Runs inside a dedicated sandboxed BrowserWindow so mainWindow can keep
 * `backgroundThrottling: true` and hibernate completely in the system tray (<= 1% CPU / ~0% GPU).
 */
(function initVoiceAudioHost() {
  const api = window.voiceAudioHostAPI;
  if (!api) return;

  const SCALE_TO_DB = (rms) => (rms > 0.0000316 ? Math.max(-90, Math.min(0, 20 * Math.log10(rms))) : -90);
  const DB_TO_GAIN = (db) => Math.pow(10, Math.max(-60, Math.min(24, Number(db) || 0)) / 20);
  const PROFILES = {
    ultra_low: { latencyHint: 0 },
    balanced: { latencyHint: 'interactive' },
    safe_burst: { latencyHint: 0.025 }
  };

  let ctx = null;
  let stream = null;
  let rnnoiseNode = null;
  let hpNode = null;
  let hum50 = null;
  let hum60 = null;
  let hum100 = null;
  let hum120 = null;
  let hum150 = null;
  let hum180 = null;
  let hum240 = null;
  const HUM_UPPER_50 = [300, 350, 400, 450, 500, 600];
  const HUM_UPPER_60 = [300, 360, 420, 480, 540, 600];
  const HUM_UPPER_ALL = [300, 350, 360, 400, 420, 450, 480, 500, 540, 600];
  let humUpperNotches = {};
  let mudCut = null;
  let eqLow = null;
  let eqMid = null;
  let eqHigh = null;
  let deEsser = null;
  let gateNode = null;
  let limiter = null;
  let muteGain = null;
  let rawMonitorGain = null;
  let cleanMonitorGain = null;
  let rawAnalyser = null;
  let rawHumAnalyser = null;
  let cleanAnalyser = null;
  let bridgeDest = null;
  let monitorDest = null;
  let rawCap = null;
  let cleanCap = null;
  let meterTimer = 0;
  let specTimer = 0;
  let wasmBytes = null;
  let currentCfg = null;
  let lastTrackRateHz = null;

  function formatUserMediaError(err) {
    const name = String(err?.name || '');
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Microphone is busy or locked by another app — close exclusive-mode apps (or reboot Voicemeeter) and try again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Selected microphone was unplugged or is unavailable — pick another microphone in Step 1.';
    }
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Microphone access is blocked by Windows Privacy settings — allow desktop apps under Settings → Privacy → Microphone.';
    }
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return 'Selected microphone does not support the requested audio format — switch to another mic or reset constraints.';
    }
    return err?.message || 'Could not start hidden audio host.';
  }
  let wantMeters = false;
  let wantSpectrogram = false;
  let activeCapture = null;
  let vadValue = 0;
  let workletStats = null;
  let rnnoiseReady = false;
  let bridgeStatus = 'idle';
  let bridgeNote = '';
  let activeBridgeSinkId = '';
  let monitorStatus = 'idle';
  let monitorNote = '';
  let activeMonitorSinkId = '';
  let activeMonitorLabel = '';
  let lastTrackConstraintsKey = '';
  let constraintRestartInFlight = false;
  const HUM_FREQS = [50, 60, 100, 120, 150, 180, 240];
  let humTicks = 0;
  const humHits = { 50: 0, 60: 0, 100: 0, 120: 0, 150: 0, 180: 0, 240: 0 };
  const humMisses = { 50: 0, 60: 0, 100: 0, 120: 0, 150: 0, 180: 0, 240: 0 };
  const humActive = { 50: false, 60: false, 100: false, 120: false, 150: false, 180: false, 240: false };
  let sourceNode = null;
  let silentSink = null;
  let graphPullSink = null;
  let captureModuleLoaded = false;
  let humAnalyserConnected = false;
  let specBufA = null;
  let specBufB = null;
  let specPing = false;
  let aecRefScratch = new Int16Array(2048);
  let activeHumHz = [];

  const bridgeAudio = document.getElementById('bridgeOut');
  const monitorAudio = document.getElementById('monitorOut');
  const VIRTUAL_BRIDGE_RE = /\b(cable\s+input|voicemeeter\s+(?:aux\s+|vaio3\s+)?input|hi-fi\s+cable\s+input)\b/i;
  const VOICEMEETER_ANY_RE = /\bvoicemeeter\b/i;
  const VOICEMEETER_HW_STRIP_RE = /\bvoicemeeter\s+in\s+\d+\b/i;
  const VENDOR_VIRTUAL_AUDIO_RE = /\b(nvidia broadcast|rtx voice|amd noise suppression|amd streaming audio)\b/i;

  function send(payload) {
    try { api.sendEvent(payload); } catch {}
  }

  function detectHum(samples, sr) {
    const n = samples.length;
    if (n < 1024) return [];
    const invNm1 = 1 / (n - 1);
    const goertzel = (hz) => {
      const w = (2 * Math.PI * hz) / sr;
      const coeff = 2 * Math.cos(w);
      let s1 = 0;
      let s2 = 0;
      let winSum = 0;
      for (let i = 0; i < n; i += 1) {
        const win = 0.5 * (1 - Math.cos(2 * Math.PI * i * invNm1));
        winSum += win;
        const s0 = samples[i] * win + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      const norm = Math.max(1, winSum * 0.5);
      return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2)) / norm;
    };
    const found = [];
    const energies = {};
    const ratios = {};
    for (const hz of HUM_FREQS) {
      const e = goertzel(hz);
      energies[hz] = e;
      const nLo = goertzel(hz - 8);
      const nHi = goertzel(hz + 8);
      const floor = Math.max(1e-6, (nLo + nHi) * 0.5);
      ratios[hz] = e / floor;
      if (e > 0.0003 && ratios[hz] >= 3.2) found.push(hz);
    }
    // Avoid adjacent 50/60 Hz mains spectral bleed triggering both fundamentals
    if (found.includes(50) && found.includes(60)) {
      const dropHz = energies[50] >= energies[60] ? 60 : 50;
      const idx = found.indexOf(dropHz);
      if (idx !== -1) found.splice(idx, 1);
    }
    // Harmonic follow-through for sawtooth/ground-loop wiring buzz: once the 50 or 60 Hz
    // fundamental is locked, catch its weaker harmonics sitting inside broadband jack hiss.
    if (found.includes(50)) {
      for (const h of [100, 150]) {
        if (!found.includes(h) && energies[h] > 0.00025 && ratios[h] >= 2.2) found.push(h);
      }
    }
    if (found.includes(60)) {
      for (const h of [120, 180, 240]) {
        if (!found.includes(h) && energies[h] > 0.00025 && ratios[h] >= 2.2) found.push(h);
      }
    }
    found.sort((a, b) => a - b);
    return found;
  }

  function concatChunks(chunks) {
    let total = 0;
    for (let i = 0; i < chunks.length; i += 1) total += chunks[i].length;
    const out = new Float32Array(total);
    let pos = 0;
    for (let i = 0; i < chunks.length; i += 1) {
      out.set(chunks[i], pos);
      pos += chunks[i].length;
    }
    return out;
  }

  function setHumFilterState(node, active, t, notchQ = 10) {
    if (!node) return;
    if (active) {
      node.gain.cancelScheduledValues?.(t);
      node.gain.setValueAtTime(0, t);
      node.Q.cancelScheduledValues?.(t);
      node.Q.setValueAtTime(notchQ, t);
      if (node.type !== 'notch') node.type = 'notch';
    } else {
      if (node.type !== 'peaking') node.type = 'peaking';
      node.gain.cancelScheduledValues?.(t);
      node.gain.setValueAtTime(0, t);
      node.Q.cancelScheduledValues?.(t);
      node.Q.setValueAtTime(1, t);
    }
  }

  async function syncLiveTrackConstraints() {
    if (!stream || constraintRestartInFlight) return;
    const track = stream.getAudioTracks()[0];
    if (!track || track.readyState !== 'live') return;
    const wantNs = Boolean(currentCfg?.webrtcNs);
    const wantEc = Boolean(currentCfg?.echoCancel);
    const wantAgc = Boolean(currentCfg?.autoGain);
    const nextKey = `${wantNs ? 1 : 0}:${wantEc ? 1 : 0}:${wantAgc ? 1 : 0}`;
    if (!lastTrackConstraintsKey || lastTrackConstraintsKey === nextKey) {
      lastTrackConstraintsKey = nextKey;
      return;
    }
    lastTrackConstraintsKey = nextKey;
    try {
      if (typeof track.applyConstraints === 'function') {
        await track.applyConstraints({
          noiseSuppression: wantNs,
          echoCancellation: wantEc,
          autoGainControl: wantAgc
        });
        const applied = typeof track.getSettings === 'function' ? track.getSettings() : null;
        const ecOk = !applied || typeof applied.echoCancellation !== 'boolean' || applied.echoCancellation === wantEc;
        const nsOk = !applied || typeof applied.noiseSuppression !== 'boolean' || applied.noiseSuppression === wantNs;
        const agcOk = !applied || typeof applied.autoGainControl !== 'boolean' || applied.autoGainControl === wantAgc;
        if (ecOk && nsOk && agcOk) return;
      }
    } catch {}
    // Fallback: driver rejected live applyConstraints — seamlessly re-open track with new constraints
    constraintRestartInFlight = true;
    try {
      await startSession({ ...currentCfg });
    } finally {
      constraintRestartInFlight = false;
    }
  }

  function applyConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') return;
    currentCfg = { ...(currentCfg || {}), ...cfg };
    if (!ctx) return;
    void syncLiveTrackConstraints();
    const t = ctx.currentTime;
    const bypass = Boolean(currentCfg.bypassAll);
    const hasWorklet = Boolean(rnnoiseNode);

    const manualHum = !bypass && Boolean(currentCfg.humFilterOn);
    const autoHum = !bypass && Boolean(currentCfg.humAutoDetect);
    const has50 = activeHumHz.includes(50);
    const has60 = activeHumHz.includes(60);
    if (hpNode) hpNode.frequency.setTargetAtTime(!bypass && currentCfg.highPassOn ? (currentCfg.highPassHz || 80) : 20, t, 0.025);
    setHumFilterState(hum50, manualHum || (autoHum && has50), t, 10);
    setHumFilterState(hum60, manualHum || (autoHum && has60), t, 10);
    setHumFilterState(hum100, manualHum || (autoHum && activeHumHz.includes(100)), t, 14);
    setHumFilterState(hum120, manualHum || (autoHum && activeHumHz.includes(120)), t, 10);
    setHumFilterState(hum150, manualHum || (autoHum && activeHumHz.includes(150)), t, 14);
    setHumFilterState(hum180, manualHum || (autoHum && activeHumHz.includes(180)), t, 14);
    setHumFilterState(hum240, manualHum || (autoHum && activeHumHz.includes(240)), t, 14);
    // Narrow Q=16 sawtooth wiring-buzz harmonics (300-600 Hz):
    // Auto mode follows the locked 50/60 Hz fundamental; manual mode guards both families until one locks.
    const useUpper50 = !bypass && ((autoHum && has50) || (manualHum && (has50 || !has60)));
    const useUpper60 = !bypass && ((autoHum && has60) || (manualHum && (has60 || !has50)));
    for (const hz of HUM_UPPER_ALL) {
      const node = humUpperNotches[hz];
      if (!node) continue;
      const on = (useUpper50 && HUM_UPPER_50.includes(hz)) || (useUpper60 && HUM_UPPER_60.includes(hz));
      setHumFilterState(node, on, t, 16);
    }
    if (mudCut) mudCut.gain.setTargetAtTime(!bypass && currentCfg.eqOn ? -1.5 : 0, t, 0.025);
    if (eqLow) eqLow.gain.setTargetAtTime(!bypass && currentCfg.eqOn ? (currentCfg.eqLowDb || 0) : 0, t, 0.025);
    if (eqMid) eqMid.gain.setTargetAtTime(!bypass && currentCfg.eqOn ? (currentCfg.eqMidDb || 0) : 0, t, 0.025);
    if (eqHigh) eqHigh.gain.setTargetAtTime(!bypass && currentCfg.eqOn ? (currentCfg.eqHighDb || 0) : 0, t, 0.025);
    if (deEsser) deEsser.gain.setTargetAtTime(!bypass && currentCfg.deEsserOn ? (currentCfg.deEsserDb || 0) : 0, t, 0.025);
    if (limiter) {
      const useLim = !bypass && !hasWorklet && currentCfg.limiterOn !== false;
      limiter.threshold.setTargetAtTime(useLim ? -1.0 : 0, t, 0.02);
      limiter.knee.setTargetAtTime(useLim ? 2 : 0, t, 0.02);
      limiter.ratio.setTargetAtTime(useLim ? 20 : 1, t, 0.02);
    }
    if (muteGain) muteGain.gain.setTargetAtTime(currentCfg.muted ? 0 : 1, t, 0.012);
    if (rawMonitorGain && cleanMonitorGain) {
      const mode = currentCfg.listenMode || 'off';
      const allowMon = monitorStatus === 'active' && !currentCfg.muted;
      rawMonitorGain.gain.setTargetAtTime(allowMon && mode === 'raw' ? 0.85 : 0, t, 0.015);
      cleanMonitorGain.gain.setTargetAtTime(allowMon && mode === 'clean' ? 0.85 : 0, t, 0.015);
    }
    if (rnnoiseNode) {
      const rnEnabled = !bypass && currentCfg.rnnoiseEnabled !== false;
      try {
        rnnoiseNode.port.postMessage({
          type: 'config',
          enabled: rnEnabled,
          bypassAll: bypass,
          autoLevelOn: Boolean(currentCfg.autoLevelOn && Math.abs(currentCfg.inputGainDb || 0) < 0.5),
          noiseGateOn: Boolean(currentCfg.noiseGateOn),
          gateThresholdDb: currentCfg.gateThresholdDb ?? -52,
          gateFloorDb: currentCfg.gateFloorDb ?? -16,
          dynamicDeEsserOn: Boolean(currentCfg.dynamicDeEsserOn),
          dynamicDeEsserDb: currentCfg.dynamicDeEsserDb ?? -4.5,
          plosiveGuardOn: currentCfg.plosiveGuardOn !== false,
          deReverbStrength: currentCfg.deReverbStrength ?? 0,
          clarityRestore: currentCfg.clarityRestore ?? 0,
          loopbackAecOn: currentCfg.loopbackAecOn !== false,
          loopbackAecMode: currentCfg.loopbackAecMode || 'balanced',
          zeroLeakMode: Boolean(currentCfg.zeroLeakMode),
          zeroLeakFloorDb: currentCfg.zeroLeakFloorDb ?? -60,
          hfLeakSuppress: currentCfg.hfLeakSuppress !== false,
          studioNsOn: currentCfg.studioNsOn !== false,
          transientSuppressOn: currentCfg.transientSuppressOn !== false,
          tonalCleanerOn: currentCfg.tonalCleanerOn !== false,
          comfortNoiseOn: currentCfg.comfortNoiseOn !== false,
          strength: currentCfg.rnnoiseStrength ?? 0.9,
          toneGuardOn: currentCfg.toneGuardOn !== false,
          tonePreserve: currentCfg.tonePreserve ?? 0.35,
          outputGain: DB_TO_GAIN(currentCfg.inputGainDb || 0),
          latencyProfile: currentCfg.latencyProfile || 'balanced'
        });
      } catch {}
    }
  }

  async function applyBridgeOutput(enabled, sinkId, sinkLabel) {
    if (!enabled || !sinkId || !bridgeAudio || !bridgeDest) {
      if (bridgeAudio) {
        try { bridgeAudio.pause(); bridgeAudio.srcObject = null; } catch {}
      }
      activeBridgeSinkId = '';
      bridgeStatus = 'idle';
      bridgeNote = '';
      send({ type: 'bridge_status', bridgeStatus, bridgeNote });
      return;
    }
    // Hard Feedback-Loop Guard: bridge output may ONLY stream to a real virtual cable (never speakers, Voicemeeter In 1..5, or NVIDIA Broadcast / AMD Streaming Audio).
    if (VOICEMEETER_HW_STRIP_RE.test(sinkLabel || '')) {
      if (bridgeAudio) {
        try { bridgeAudio.pause(); bridgeAudio.srcObject = null; } catch {}
      }
      activeBridgeSinkId = '';
      bridgeStatus = 'blocked';
      bridgeNote = 'Blocked bridge output to Voicemeeter hardware strip (In 1..5) — select Voicemeeter Input or CABLE Input instead.';
      send({ type: 'bridge_status', bridgeStatus, bridgeNote });
      return;
    }
    if (!VIRTUAL_BRIDGE_RE.test(sinkLabel || '') || VENDOR_VIRTUAL_AUDIO_RE.test(sinkLabel || '')) {
      if (bridgeAudio) {
        try { bridgeAudio.pause(); bridgeAudio.srcObject = null; } catch {}
      }
      activeBridgeSinkId = '';
      bridgeStatus = 'blocked';
      bridgeNote = 'Blocked bridge output to non-cable device (speakers or NVIDIA Broadcast / AMD) to prevent echo and feedback.';
      send({ type: 'bridge_status', bridgeStatus, bridgeNote });
      return;
    }
    try {
      if (typeof bridgeAudio.setSinkId === 'function') {
        await bridgeAudio.setSinkId(sinkId);
      }
      bridgeAudio.srcObject = bridgeDest.stream;
      bridgeAudio.muted = false;
      bridgeAudio.volume = 1.0;
      await bridgeAudio.play();
      activeBridgeSinkId = sinkId;
      bridgeStatus = 'active';
      bridgeNote = `Streaming ${ctx ? (ctx.sampleRate / 1000).toFixed(ctx.sampleRate % 1000 === 0 ? 0 : 1) : '48'} kHz dual-mono → "${sinkLabel || 'Virtual Bridge'}".`;
      if (activeMonitorSinkId && activeMonitorSinkId === sinkId) {
        await applyMonitorOutput('off', '', '');
      }
    } catch (err) {
      activeBridgeSinkId = '';
      bridgeStatus = 'error';
      bridgeNote = err?.message || 'Could not route audio to virtual bridge.';
    }
    send({ type: 'bridge_status', bridgeStatus, bridgeNote });
  }

  async function applyMonitorOutput(mode, sinkId, sinkLabel) {
    const cleanMode = mode === 'raw' || mode === 'clean' ? mode : 'off';
    const nextSink = typeof sinkId === 'string' ? sinkId : activeMonitorSinkId;
    const nextLabel = typeof sinkLabel === 'string' && sinkLabel ? sinkLabel : activeMonitorLabel;
    if (cleanMode === 'off') {
      if (rawMonitorGain && ctx) rawMonitorGain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      if (cleanMonitorGain && ctx) cleanMonitorGain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      if (monitorAudio) {
        try { monitorAudio.pause(); monitorAudio.srcObject = null; } catch {}
      }
      monitorStatus = 'idle';
      monitorNote = '';
      send({ type: 'monitor_status', monitorStatus, monitorNote });
      return;
    }
    // Hard Feedback-Loop Guard: NEVER route Hear Raw / Hear Cleaned into a virtual cable, bridge sink, Voicemeeter endpoint, or vendor virtual audio device!
    if (!nextSink || (activeBridgeSinkId && nextSink === activeBridgeSinkId) || VIRTUAL_BRIDGE_RE.test(nextLabel || '') || VOICEMEETER_ANY_RE.test(nextLabel || '') || VENDOR_VIRTUAL_AUDIO_RE.test(nextLabel || '')) {
      if (rawMonitorGain && ctx) rawMonitorGain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
      if (cleanMonitorGain && ctx) cleanMonitorGain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
      if (monitorAudio) {
        try { monitorAudio.pause(); monitorAudio.srcObject = null; } catch {}
      }
      monitorStatus = 'blocked';
      monitorNote = !nextSink
        ? 'Pick your real Headphones in Monitor Output to hear Raw / Cleaned (never a virtual cable).'
        : 'Blocked monitor routing into a virtual cable to prevent mic leak / feedback into Discord.';
      send({ type: 'monitor_status', monitorStatus, monitorNote });
      return;
    }
    if (!monitorAudio || !monitorDest || typeof monitorAudio.setSinkId !== 'function') {
      monitorStatus = 'error';
      monitorNote = 'Headphone output routing (setSinkId) unavailable in this session.';
      send({ type: 'monitor_status', monitorStatus, monitorNote });
      return;
    }
    try {
      const sameActiveSink = monitorStatus === 'active'
        && activeMonitorSinkId === nextSink
        && monitorAudio.srcObject === monitorDest.stream
        && !monitorAudio.paused;
      if (!sameActiveSink) {
        await monitorAudio.setSinkId(nextSink);
        monitorAudio.srcObject = monitorDest.stream;
        monitorAudio.muted = false;
        monitorAudio.volume = 1.0;
        await monitorAudio.play();
        activeMonitorSinkId = nextSink;
        activeMonitorLabel = nextLabel;
      }
      monitorStatus = 'active';
      monitorNote = `Monitoring ${cleanMode === 'raw' ? 'Raw' : 'Cleaned'} → "${nextLabel || 'Headphones'}".`;
      if (rawMonitorGain && cleanMonitorGain && ctx) {
        const allowMon = !currentCfg?.muted;
        rawMonitorGain.gain.setTargetAtTime(allowMon && cleanMode === 'raw' ? 0.85 : 0, ctx.currentTime, 0.015);
        cleanMonitorGain.gain.setTargetAtTime(allowMon && cleanMode === 'clean' ? 0.85 : 0, ctx.currentTime, 0.015);
      }
    } catch (err) {
      monitorStatus = 'error';
      monitorNote = err?.message || 'Could not play monitor audio to selected Headphones.';
    }
    send({ type: 'monitor_status', monitorStatus, monitorNote });
  }

  function stopSpectrogramFeed() {
    if (specTimer) {
      clearInterval(specTimer);
      specTimer = 0;
    }
  }

  function syncSpectrogramFeed() {
    if (!wantMeters || !wantSpectrogram || !ctx || !rawAnalyser || !cleanAnalyser) {
      stopSpectrogramFeed();
      return;
    }
    if (specTimer) return;
    const binCount = rawAnalyser.frequencyBinCount; // Full 1024 bins @ 2048 FFT (~23.4 Hz resolution @ 48 kHz)
    if (!specBufA || specBufA.raw.length !== binCount) {
      specBufA = { raw: new Float32Array(binCount), clean: new Float32Array(binCount) };
      specBufB = { raw: new Float32Array(binCount), clean: new Float32Array(binCount) };
    }
    specTimer = setInterval(() => {
      if (!wantMeters || !wantSpectrogram || !ctx || !rawAnalyser || !cleanAnalyser) {
        stopSpectrogramFeed();
        return;
      }
      const pair = specPing ? specBufA : specBufB;
      specPing = !specPing;
      rawAnalyser.getFloatFrequencyData(pair.raw);
      cleanAnalyser.getFloatFrequencyData(pair.clean);
      send({
        type: 'spectrogram',
        sampleRate: ctx.sampleRate,
        bypassAll: Boolean(currentCfg?.bypassAll),
        rawFloatBins: pair.raw,
        cleanFloatBins: pair.clean
      });
    }, 66); // ~15 Hz strictly while tab is visible & open (0% in tray!)
  }

  function stopMeters() {
    if (meterTimer) {
      clearInterval(meterTimer);
      meterTimer = 0;
    }
  }

  function startMeters() {
    stopMeters();
    if (!rawAnalyser || !cleanAnalyser || !ctx) return;
    const rawBuf = new Float32Array(rawAnalyser.fftSize);
    const rawHumBuf = rawHumAnalyser ? new Float32Array(rawHumAnalyser.fftSize) : rawBuf;
    const cleanBuf = new Float32Array(cleanAnalyser.fftSize);
    meterTimer = setInterval(() => {
      if (!ctx || !rawAnalyser || !cleanAnalyser) return;
      const needHum = Boolean(currentCfg && (currentCfg.humAutoDetect || currentCfg.humFilterOn) && !currentCfg.bypassAll);
      if (rawHumAnalyser && sourceNode) {
        if (needHum && !humAnalyserConnected) {
          try { sourceNode.connect(rawHumAnalyser); humAnalyserConnected = true; } catch {}
        } else if (!needHum && humAnalyserConnected) {
          try { sourceNode.disconnect(rawHumAnalyser); humAnalyserConnected = false; } catch {}
        }
      }
      if (!needHum) {
        if (activeHumHz.length > 0 || humTicks > 0) {
          humTicks = 0;
          HUM_FREQS.forEach((hz) => {
            humHits[hz] = 0;
            humMisses[hz] = 0;
            humActive[hz] = false;
          });
          if (activeHumHz.length > 0) {
            activeHumHz = [];
            applyConfig({});
            send({ type: 'hum_detected', hz: [] });
          }
        }
      }
      if (!wantMeters && !needHum) return;

      humTicks += 1;
      if (needHum && humTicks >= 5) {
        humTicks = 0;
        if (rawHumAnalyser && humAnalyserConnected) rawHumAnalyser.getFloatTimeDomainData(rawHumBuf);
        else rawAnalyser.getFloatTimeDomainData(rawBuf);
        const det = detectHum(rawHumAnalyser && humAnalyserConnected ? rawHumBuf : rawBuf, ctx.sampleRate);
        let changed = false;
        HUM_FREQS.forEach((hz) => {
          if (det.includes(hz)) {
            humHits[hz] = Math.min(5, humHits[hz] + 1);
            humMisses[hz] = 0;
            if (humHits[hz] >= 2 && !humActive[hz]) { humActive[hz] = true; changed = true; }
          } else {
            humHits[hz] = 0;
            humMisses[hz] = Math.min(5, humMisses[hz] + 1);
            if (humMisses[hz] >= 4 && humActive[hz]) { humActive[hz] = false; changed = true; }
          }
        });
        if (changed) {
          activeHumHz = HUM_FREQS.filter((hz) => humActive[hz]);
          applyConfig({});
          send({ type: 'hum_detected', hz: activeHumHz });
        }
      }

      if (!wantMeters) return;
      rawAnalyser.getFloatTimeDomainData(rawBuf);
      cleanAnalyser.getFloatTimeDomainData(cleanBuf);
      let sRaw = 0;
      for (let i = 0; i < rawBuf.length; i += 1) sRaw += rawBuf[i] * rawBuf[i];
      let sClean = 0;
      for (let i = 0; i < cleanBuf.length; i += 1) sClean += cleanBuf[i] * cleanBuf[i];
      const inputDb = SCALE_TO_DB(Math.sqrt(sRaw / rawBuf.length));
      const outputDb = SCALE_TO_DB(Math.sqrt(sClean / cleanBuf.length));
      const wavePreview = new Array(48);
      const rawWavePreview = new Array(48);
      const rawStep = rawBuf.length / 48;
      const cleanStep = cleanBuf.length / 48;
      for (let i = 0; i < 48; i += 1) {
        rawWavePreview[i] = Math.round(rawBuf[Math.floor(i * rawStep)] * 1000) / 1000;
        wavePreview[i] = Math.round(cleanBuf[Math.floor(i * cleanStep)] * 1000) / 1000;
      }
      send({
        type: 'meters',
        inputDb,
        outputDb,
        vadScore: vadValue,
        gateOpen: vadValue >= 0.45 || inputDb >= (currentCfg?.gateThresholdDb ?? -52),
        liveRateHz: ctx ? ctx.sampleRate : null,
        trackRateHz: lastTrackRateHz,
        rawWavePreview,
        wavePreview,
        workletStats
      });
    }, 100);
  }

  function teardownCaptureNodes() {
    [rawCap, cleanCap].forEach((n) => {
      if (n) {
        try { n.port.postMessage({ type: 'stop' }); } catch {}
        try { sourceNode?.disconnect(n); } catch {}
        try { cleanAnalyser?.disconnect(n); } catch {}
        try { n.disconnect(); } catch {}
      }
    });
    rawCap = null;
    cleanCap = null;
    if (silentSink) {
      try { silentSink.disconnect(); } catch {}
      silentSink = null;
    }
  }

  async function ensureLazyCaptureNodes(purpose = 'ab') {
    if (!ctx || !sourceNode || !cleanAnalyser) return false;
    teardownCaptureNodes();
    if (!captureModuleLoaded) {
      await ctx.audioWorklet.addModule('./pcm-capture-worklet.js');
      captureModuleLoaded = true;
    }
    const silent = ctx.createGain();
    silent.gain.value = 0;
    silent.connect(ctx.destination);
    silentSink = silent;
    const mkCap = (slot) => {
      const n = new AudioWorkletNode(ctx, 'pcm-capture-worklet', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      n.port.onmessage = (ev) => {
        const m = ev?.data;
        if (!m || !activeCapture) return;
        if (m.type === 'chunk' && m.data) {
          activeCapture[slot].push(m.data);
        } else if (m.type === 'done') {
          activeCapture.done += 1;
          if (activeCapture.done >= 2) {
            const cap = activeCapture;
            activeCapture = null;
            const rawPcm = concatChunks(cap.raw);
            const cleanPcm = concatChunks(cap.clean);
            teardownCaptureNodes(); // immediately prune idle worklets after take!
            let rawPeak = 0;
            for (let i = 0; i < rawPcm.length; i += 1) {
              const a = Math.abs(rawPcm[i]);
              if (a > rawPeak) rawPeak = a;
            }
            const rawPeakDb = SCALE_TO_DB(rawPeak);
            const rawBufAligned = rawPcm.buffer.slice(rawPcm.byteOffset, rawPcm.byteOffset + rawPcm.byteLength);
            const cleanBufAligned = cleanPcm.buffer.slice(cleanPcm.byteOffset, cleanPcm.byteOffset + cleanPcm.byteLength);
            send({
              type: cap.purpose === 'leak_probe' ? 'leak_probe_pcm' : 'capture_ab_done',
              sampleRate: ctx ? ctx.sampleRate : 48000,
              rawPcm: rawBufAligned,
              cleanPcm: cleanBufAligned,
              rawSampleCount: rawPcm.length,
              cleanSampleCount: cleanPcm.length,
              rawPeakDb
            });
          }
        }
      };
      n.connect(silent);
      return n;
    };
    rawCap = mkCap('raw');
    cleanCap = mkCap('clean');
    sourceNode.connect(rawCap);
    cleanAnalyser.connect(cleanCap);
    return true;
  }

  async function stopSession(emitStopped = true) {
    stopMeters();
    stopSpectrogramFeed();
    activeCapture = null;
    teardownCaptureNodes();
    if (bridgeAudio) {
      try { bridgeAudio.pause(); bridgeAudio.srcObject = null; } catch {}
    }
    if (monitorAudio) {
      try { monitorAudio.pause(); monitorAudio.srcObject = null; } catch {}
    }
    if (rnnoiseNode) {
      try { rnnoiseNode.port.postMessage({ type: 'dispose' }); } catch {}
      try { rnnoiseNode.disconnect(); } catch {}
      rnnoiseNode = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => { try { t.onended = null; t.stop(); } catch {} });
      stream = null;
    }
    if (graphPullSink) {
      try { cleanAnalyser?.disconnect(graphPullSink); } catch {}
      try { graphPullSink.disconnect(); } catch {}
      graphPullSink = null;
    }
    if (ctx) {
      try { await ctx.close(); } catch {}
      ctx = null;
    }
    sourceNode = null;
    rawAnalyser = null;
    rawHumAnalyser = null;
    humAnalyserConnected = false;
    captureModuleLoaded = false;
    cleanAnalyser = null;
    rawMonitorGain = null;
    cleanMonitorGain = null;
    bridgeDest = null;
    monitorDest = null;
    specBufA = null;
    specBufB = null;
    rnnoiseReady = false;
    bridgeStatus = 'idle';
    bridgeNote = '';
    activeBridgeSinkId = '';
    activeMonitorSinkId = '';
    activeMonitorLabel = '';
    lastTrackConstraintsKey = '';
    monitorStatus = 'idle';
    monitorNote = '';
    workletStats = null;
    humTicks = 0;
    HUM_FREQS.forEach((hz) => {
      humHits[hz] = 0;
      humMisses[hz] = 0;
      humActive[hz] = false;
    });
    activeHumHz = [];
    humUpperNotches = {};
    if (emitStopped) send({ type: 'stopped' });
  }

  async function startSession(cfg) {
    await stopSession(false);
    currentCfg = { ...(cfg || {}) };
    try {
      const constraints = {
        noiseSuppression: Boolean(currentCfg.webrtcNs),
        echoCancellation: Boolean(currentCfg.echoCancel),
        autoGainControl: Boolean(currentCfg.autoGain),
        channelCount: 1,
        latency: 0.01
      };
      if (currentCfg.deviceId) constraints.deviceId = { exact: currentCfg.deviceId };
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: constraints });
      } catch {
        const fb = {
          noiseSuppression: Boolean(currentCfg.webrtcNs),
          echoCancellation: Boolean(currentCfg.echoCancel),
          autoGainControl: Boolean(currentCfg.autoGain)
        };
        if (currentCfg.deviceId) fb.deviceId = { exact: currentCfg.deviceId };
        stream = await navigator.mediaDevices.getUserMedia({ audio: fb });
      }

      const track = stream.getAudioTracks()[0];
      const trackRateHz = Number(track?.getSettings?.()?.sampleRate) || null;
      lastTrackRateHz = trackRateHz;
      const trackLabel = track?.label || '';
      lastTrackConstraintsKey = `${currentCfg.webrtcNs ? 1 : 0}:${currentCfg.echoCancel ? 1 : 0}:${currentCfg.autoGain ? 1 : 0}`;
      if (track) {
        track.onended = () => {
          send({ type: 'disconnected', label: trackLabel });
        };
      }

      // Accept native sample rate (8 kHz BT to 192 kHz interfaces); rnnoise-worklet resamples internally to/from 48 kHz
      const prof = PROFILES[currentCfg.latencyProfile] || PROFILES.balanced;
      try {
        ctx = new AudioContext({ latencyHint: prof.latencyHint });
      } catch {
        ctx = new AudioContext({ latencyHint: 'interactive' });
      }
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      if (ctx.state !== 'running') {
        send({
          type: 'error',
          name: 'AudioContextSuspended',
          message: `Audio engine stayed ${ctx.state} in hidden host — click Start Auto Studio again.`
        });
      }

      const source = ctx.createMediaStreamSource(stream);
      sourceNode = source;
      rawAnalyser = ctx.createAnalyser();
      rawAnalyser.fftSize = 2048;
      rawAnalyser.smoothingTimeConstant = 0.62;
      rawHumAnalyser = ctx.createAnalyser();
      rawHumAnalyser.fftSize = 8192;
      source.connect(rawAnalyser);
      // Connect heavy 8192-pt hum analyser lazily ONLY when humAutoDetect is active
      if (currentCfg.humAutoDetect && !currentCfg.humFilterOn && !currentCfg.bypassAll) {
        source.connect(rawHumAnalyser);
        humAnalyserConnected = true;
      } else {
        humAnalyserConnected = false;
      }

      monitorDest = ctx.createMediaStreamDestination();
      rawMonitorGain = ctx.createGain();
      rawMonitorGain.gain.value = 0;
      rawAnalyser.connect(rawMonitorGain);
      rawMonitorGain.connect(monitorDest);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.Q.value = 0.707;
      hpNode = hp;

      const mkNotch = (f) => {
        const n = ctx.createBiquadFilter();
        // Flat unity no-op until this specific 50/60/120 Hz hum is enabled or detected (never Q=0.001 notch!)
        n.type = 'peaking';
        n.frequency.value = f;
        n.Q.value = 1;
        n.gain.value = 0;
        return n;
      };
      hum50 = mkNotch(50);
      hum60 = mkNotch(60);
      hum100 = mkNotch(100);
      hum120 = mkNotch(120);
      hum150 = mkNotch(150);
      hum180 = mkNotch(180);
      hum240 = mkNotch(240);
      humUpperNotches = {};
      for (const hz of HUM_UPPER_ALL) {
        humUpperNotches[hz] = mkNotch(hz);
      }

      mudCut = ctx.createBiquadFilter();
      mudCut.type = 'peaking';
      mudCut.frequency.value = 280;
      mudCut.Q.value = 1.2;

      eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = 180;
      eqMid = ctx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = 3200;
      eqMid.Q.value = 1.0;
      eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = 5000;
      deEsser = ctx.createBiquadFilter();
      deEsser.type = 'peaking';
      deEsser.frequency.value = 6500;
      deEsser.Q.value = 2.2;
      gateNode = ctx.createGain();
      gateNode.gain.value = 1.0;

      limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.0;
      limiter.knee.value = 2;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.001;
      limiter.release.value = 0.06;

      muteGain = ctx.createGain();
      muteGain.gain.value = 1.0;

      cleanAnalyser = ctx.createAnalyser();
      cleanAnalyser.fftSize = 2048;
      cleanAnalyser.smoothingTimeConstant = 0.62;
      bridgeDest = ctx.createMediaStreamDestination();

      try {
        await ctx.audioWorklet.addModule('./rnnoise-worklet.js');
        if (!wasmBytes) {
          const resp = await fetch('./rnnoise.wasm');
          if (resp.ok) wasmBytes = await resp.arrayBuffer();
        }
        if (wasmBytes) {
          rnnoiseNode = new AudioWorkletNode(ctx, 'rnnoise-worklet', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [2],
            processorOptions: {
              loopbackAecOn: currentCfg.loopbackAecOn !== false,
              loopbackAecMode: currentCfg.loopbackAecMode || 'aggressive',
              zeroLeakMode: Boolean(currentCfg.zeroLeakMode),
              zeroLeakFloorDb: currentCfg.zeroLeakFloorDb ?? -60,
              hfLeakSuppress: currentCfg.hfLeakSuppress !== false,
              studioNsOn: currentCfg.studioNsOn !== false,
              transientSuppressOn: currentCfg.transientSuppressOn !== false,
              tonalCleanerOn: currentCfg.tonalCleanerOn !== false,
              comfortNoiseOn: currentCfg.comfortNoiseOn !== false
            }
          });
          rnnoiseNode.port.onmessage = (ev) => {
            const m = ev?.data;
            if (!m) return;
            if (m.type === 'ready') {
              rnnoiseReady = Boolean(m.ok);
              send({ type: 'rnnoise_ready', ok: rnnoiseReady });
            } else if (m.type === 'vad') {
              vadValue = Number(m.value) || 0;
            } else if (m.type === 'stats') {
              workletStats = m;
            }
          };
          const copy = wasmBytes.slice(0);
          rnnoiseNode.port.postMessage({ type: 'init', wasmBytes: copy }, [copy]);
        }
      } catch (workletErr) {
        send({
          type: 'error',
          name: 'RnnoiseWorkletError',
          message: workletErr?.message || 'Could not load RNNoise AudioWorklet — running direct pass-through.'
        });
      }

      source.connect(hp);
      hp.connect(hum50);
      hum50.connect(hum60);
      hum60.connect(hum100);
      hum100.connect(hum120);
      hum120.connect(hum150);
      hum150.connect(hum180);
      hum180.connect(hum240);
      let chainTail = hum240;
      for (const hz of HUM_UPPER_ALL) {
        const uNode = humUpperNotches[hz];
        if (uNode) {
          chainTail.connect(uNode);
          chainTail = uNode;
        }
      }
      if (rnnoiseNode) {
        chainTail.connect(rnnoiseNode);
        rnnoiseNode.connect(mudCut);
      } else {
        chainTail.connect(mudCut);
      }
      mudCut.connect(eqLow);
      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      eqHigh.connect(deEsser);
      deEsser.connect(gateNode);
      gateNode.connect(limiter);
      limiter.connect(muteGain);
      muteGain.connect(cleanAnalyser);
      cleanMonitorGain = ctx.createGain();
      cleanMonitorGain.gain.value = 0;
      cleanAnalyser.connect(cleanMonitorGain);
      cleanMonitorGain.connect(monitorDest);
      cleanAnalyser.connect(bridgeDest);
      // Zero-gain graph pull keeps AudioWorklet stats/AEC telemetry alive even when no virtual bridge or monitor is playing.
      const pull = ctx.createGain();
      pull.gain.value = 0;
      cleanAnalyser.connect(pull);
      pull.connect(ctx.destination);
      graphPullSink = pull;
      // Note: A/B PCM capture worklets are now LAZY (connected only during an active take or leak probe)
      // to keep steady-state CPU/RAM strictly minimal during gaming and Discord calls.

      applyConfig(currentCfg);
      if (currentCfg.bridgeAutoOn && currentCfg.outputId) {
        await applyBridgeOutput(true, currentCfg.outputId, currentCfg.outputLabel);
      }
      if (currentCfg.listenMode && currentCfg.listenMode !== 'off') {
        await applyMonitorOutput(currentCfg.listenMode, currentCfg.monitorOutputId || '', currentCfg.monitorOutputLabel || '');
      }
      startMeters();
      syncSpectrogramFeed();
      send({
        type: 'started',
        liveRateHz: ctx.sampleRate,
        trackRateHz,
        trackLabel,
        liveLatencyMs: Math.round(((Number(ctx.baseLatency) || 0) + (Number(ctx.outputLatency) || 0)) * 1000 * 10) / 10,
        rnnoiseReady
      });
    } catch (err) {
      send({
        type: 'error',
        name: err?.name || 'Error',
        message: formatUserMediaError(err)
      });
      await stopSession();
    }
  }

  // Forward 16 kHz WASAPI loopback far-end PCM directly into RNNoise/AEC worklet (zero UI bounce, minimal copy)
  if (typeof api.onAecRef === 'function') {
    api.onAecRef((pcm) => {
      if (!rnnoiseNode || !pcm || !pcm.length) return;
      try {
        if (pcm instanceof Int16Array && pcm.byteOffset === 0 && pcm.byteLength === pcm.buffer.byteLength) {
          rnnoiseNode.port.postMessage({ type: 'aec_ref', samples: pcm }, [pcm.buffer]);
        } else {
          const len = pcm.length;
          if (aecRefScratch.length < len) aecRefScratch = new Int16Array(len);
          aecRefScratch.set(pcm, 0);
          rnnoiseNode.port.postMessage({ type: 'aec_ref', samples: aecRefScratch.subarray(0, len) });
        }
      } catch {}
    });
  }

  api.onCommand((cmd) => {
    if (!cmd || typeof cmd !== 'object') return;
    if (cmd.type === 'start') {
      void startSession(cmd.config);
    } else if (cmd.type === 'stop') {
      void stopSession();
    } else if (cmd.type === 'config') {
      applyConfig(cmd.config);
    } else if (cmd.type === 'loopback_aec') {
      if (currentCfg) {
        currentCfg.loopbackAecOn = Boolean(cmd.enabled);
        if (cmd.mode) currentCfg.loopbackAecMode = cmd.mode;
        if (typeof cmd.deviceId === 'string') currentCfg.loopbackDeviceId = cmd.deviceId;
      }
      applyConfig({});
    } else if (cmd.type === 'aec_reset_lag') {
      if (rnnoiseNode) {
        try { rnnoiseNode.port.postMessage({ type: 'aec_reset_lag' }); } catch {}
      }
      if (graphPullSink) {
      try { cleanAnalyser?.disconnect(graphPullSink); } catch {}
      try { graphPullSink.disconnect(); } catch {}
      graphPullSink = null;
    }
    if (ctx) {
        send({
          type: 'sample_rates',
          liveRateHz: ctx.sampleRate,
          trackRateHz: lastTrackRateHz
        });
      }
    } else if (cmd.type === 'bridge') {
      void applyBridgeOutput(Boolean(cmd.enabled), cmd.outputId || '', cmd.outputLabel || '');
    } else if (cmd.type === 'monitor') {
      if (currentCfg) {
        currentCfg.listenMode = cmd.mode || 'off';
        if (typeof cmd.outputId === 'string') currentCfg.monitorOutputId = cmd.outputId;
        if (typeof cmd.outputLabel === 'string') currentCfg.monitorOutputLabel = cmd.outputLabel;
      }
      void applyMonitorOutput(cmd.mode || 'off', cmd.outputId || '', cmd.outputLabel || '');
    } else if (cmd.type === 'want_meters') {
      wantMeters = Boolean(cmd.enabled);
      syncSpectrogramFeed();
    } else if (cmd.type === 'want_spectrogram') {
      wantSpectrogram = Boolean(cmd.enabled);
      syncSpectrogramFeed();
    } else if (cmd.type === 'start_capture') {
      if (!ctx || !sourceNode || !cleanAnalyser) {
        send({ type: 'capture_failed', purpose: cmd.purpose || 'ab', message: 'Start Voice Studio before capturing audio.' });
        return;
      }
      const purpose = cmd.purpose === 'leak_probe' ? 'leak_probe' : 'ab';
      if (activeCapture && activeCapture.purpose !== purpose) {
        send({ type: 'capture_failed', purpose: activeCapture.purpose, message: 'Interrupted by a new capture.' });
        activeCapture = null;
      }
      const maxSamples = (ctx.sampleRate || 48000) * Math.max(1, Math.min(30, Number(cmd.seconds) || 30));
      ensureLazyCaptureNodes(purpose).then((ok) => {
        if (!ok || !rawCap || !cleanCap) {
          send({ type: 'capture_failed', purpose, message: 'Could not attach temporary PCM capture worklet.' });
          return;
        }
        activeCapture = { purpose, raw: [], clean: [], done: 0 };
        rawCap.port.postMessage({ type: 'start', maxSamples });
        cleanCap.port.postMessage({ type: 'start', maxSamples });
      }).catch((err) => {
        send({ type: 'capture_failed', purpose, message: err?.message || 'Lossless PCM capture worklet failed to load.' });
      });
    } else if (cmd.type === 'stop_capture') {
      if (activeCapture) {
        send({ type: 'capture_failed', purpose: activeCapture.purpose, message: 'Capture cancelled.' });
        activeCapture = null;
      }
      teardownCaptureNodes();
    }
  });

  send({ type: 'host_ready' });
})();
