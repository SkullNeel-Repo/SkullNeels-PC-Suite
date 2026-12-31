/**
 * Minimal hidden audio-only engine host (zero UI, zero CSS, zero React, zero 3D).
 * Runs inside a dedicated sandboxed BrowserWindow so mainWindow can keep
 * `backgroundThrottling: true` and hibernate completely in the system tray.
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
  let hum120 = null;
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
  let humTicks = 0;
  let speakerTicks = 0;
  let speakerMatchPct = null;
  let speakerMatched = true;
  let ortWasmBinary = null;
  let dpdfnetWorker = null;
  let dpdfnetReady = false;
  let dpdfnetInFlight = 0;
  let dpdfnetInferMsAvg = 0;
  let dpdfnetLoading = false;
  let campplusWorker = null;
  let campplusReady = false;
  let campplusBusy = false;
  let campplusLoading = false;
  let campplusReqId = 0;
  let campplusPendingEnroll = null;
  let campplusLiveTicks = 0;
  let campplusRing = new Float32Array(48000); // ~1.0s rolling window for live CAM++ verification
  let campplusWritePos = 0;
  let campplusFilled = 0;
  let lastNeuralError = '';
  const humHits = { 50: 0, 60: 0, 120: 0 };
  const humMisses = { 50: 0, 60: 0, 120: 0 };
  const humActive = { 50: false, 60: false, 120: false };
  let activeHumHz = [];

  const bridgeAudio = document.getElementById('bridgeOut');
  const monitorAudio = document.getElementById('monitorOut');
  const VIRTUAL_BRIDGE_RE = /\b(cable input|vb-audio|vb cable|voicemeeter|virtual audio|aux input|hi-fi cable)\b/i;

  function emitNeuralStatus() {
    const hasNeuralVp = Array.isArray(currentCfg?.voiceprintNeuralVector) && currentCfg.voiceprintNeuralVector.length >= 32;
    send({
      type: 'neural_status',
      dpdfnetReady,
      dpdfnetActive: Boolean(dpdfnetReady && (currentCfg?.engineMode === 'auto' || currentCfg?.engineMode === 'dpdfnet2') && !currentCfg?.bypassAll && currentCfg?.rnnoiseEnabled !== false),
      dpdfnetInferMsAvg: Math.round(dpdfnetInferMsAvg * 100) / 100,
      campplusReady,
      campplusActive: Boolean(campplusReady && hasNeuralVp && (currentCfg?.tseStrictness || 'off') !== 'off' && !currentCfg?.bypassAll),
      neuralError: lastNeuralError
    });
  }

  async function ensureOrtWasmBinary() {
    if (ortWasmBinary) return ortWasmBinary;
    try {
      const resp = await fetch('./ort/ort-wasm-simd-threaded.wasm');
      if (resp.ok) ortWasmBinary = await resp.arrayBuffer();
    } catch {}
    return ortWasmBinary;
  }

  function disposeDpdfnetWorker() {
    if (dpdfnetWorker) {
      try { dpdfnetWorker.postMessage({ type: 'dispose' }); } catch {}
      try { dpdfnetWorker.terminate(); } catch {}
      dpdfnetWorker = null;
    }
    dpdfnetReady = false;
    dpdfnetInFlight = 0;
    dpdfnetInferMsAvg = 0;
    if (rnnoiseNode) {
      try { rnnoiseNode.port.postMessage({ type: 'config', useExternalNeural: false }); } catch {}
    }
  }

  function ensureCampplusRing(sr) {
    const safeSr = Math.max(8000, Math.min(192000, Math.round(Number(sr) || 48000)));
    if (campplusRing.length !== safeSr) {
      campplusRing = new Float32Array(safeSr); // Exact 1.0s rolling window at any native sample rate (8-192 kHz)
      campplusWritePos = 0;
      campplusFilled = 0;
    }
    return safeSr;
  }

  function disposeCampplusWorker() {
    if (campplusPendingEnroll) {
      const p = campplusPendingEnroll;
      campplusPendingEnroll = null;
      send({ type: 'capture_enroll_done', sampleRate: p.sampleRate, pcm: p.pcmBuf });
    }
    if (campplusWorker) {
      try { campplusWorker.postMessage({ type: 'dispose' }); } catch {}
      try { campplusWorker.terminate(); } catch {}
      campplusWorker = null;
    }
    campplusReady = false;
    campplusBusy = false;
    campplusFilled = 0;
    campplusWritePos = 0;
    campplusRing.fill(0);
  }

  function cosineSimilarity(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
    let dot = 0;
    let ea = 0;
    let eb = 0;
    for (let i = 0; i < a.length; i += 1) {
      const x = Number(a[i]) || 0;
      const y = Number(b[i]) || 0;
      dot += x * y;
      ea += x * x;
      eb += y * y;
    }
    return dot / Math.sqrt(Math.max(1e-12, ea * eb));
  }

  async function syncNeuralWorkers(forceReload = false) {
    if (forceReload) {
      disposeDpdfnetWorker();
      disposeCampplusWorker();
      lastNeuralError = '';
    }
    const wantDpdf = Boolean(
      ctx
      && currentCfg
      && (currentCfg.engineMode === 'auto' || currentCfg.engineMode === 'dpdfnet2')
      && !currentCfg.bypassAll
      && currentCfg.rnnoiseEnabled !== false
    );
    if (!wantDpdf) {
      if (dpdfnetWorker) disposeDpdfnetWorker();
    } else if (!dpdfnetWorker && !dpdfnetLoading && typeof api.readVerifiedModelBytes === 'function') {
      dpdfnetLoading = true;
      try {
        const res = await api.readVerifiedModelBytes('dpdfnet2_48khz_hr');
        if (res?.ok && res.bytes && ctx && wantDpdf) {
          const wasmBin = await ensureOrtWasmBinary();
          const worker = new Worker('./dpdfnet-worker.js', { type: 'module' });
          dpdfnetWorker = worker;
          worker.onmessage = (ev) => {
            const m = ev?.data;
            if (!m || worker !== dpdfnetWorker) return;
            if (m.type === 'ready') {
              dpdfnetReady = Boolean(m.ok);
              if (!m.ok) {
                lastNeuralError = m.error || 'DPDFNet2 worker init failed.';
                disposeDpdfnetWorker();
              } else {
                lastNeuralError = '';
                applyConfig({});
              }
              emitNeuralStatus();
            } else if (m.type === 'enhanced' && m.samples) {
              dpdfnetInFlight = Math.max(0, dpdfnetInFlight - 1);
              if (Number.isFinite(m.inferMs)) {
                dpdfnetInferMsAvg = dpdfnetInferMsAvg === 0 ? m.inferMs : (dpdfnetInferMsAvg * 0.85 + m.inferMs * 0.15);
              }
              if (rnnoiseNode) {
                try { rnnoiseNode.port.postMessage({ type: 'neural_enhanced', samples: m.samples }, [m.samples.buffer]); } catch {}
              }
            } else if (m.type === 'error') {
              dpdfnetInFlight = Math.max(0, dpdfnetInFlight - 1);
              lastNeuralError = m.error || 'DPDFNet2 inference error.';
            }
          };
          worker.onerror = () => {
            if (worker !== dpdfnetWorker) return;
            lastNeuralError = 'DPDFNet2 worker crashed — fell back to RNNoise WASM.';
            disposeDpdfnetWorker();
            emitNeuralStatus();
          };
          const modelCopy = res.bytes instanceof Uint8Array ? res.bytes.slice(0).buffer : res.bytes;
          const wasmCopy = wasmBin ? wasmBin.slice(0) : null;
          worker.postMessage({ type: 'init', modelBytes: modelCopy, wasmBinary: wasmCopy }, wasmCopy ? [modelCopy, wasmCopy] : [modelCopy]);
        }
      } catch (err) {
        lastNeuralError = err?.message || '';
      } finally {
        dpdfnetLoading = false;
      }
    }

    if (ctx && !campplusWorker && !campplusLoading && typeof api.readVerifiedModelBytes === 'function') {
      campplusLoading = true;
      try {
        const res = await api.readVerifiedModelBytes('campplus_voxceleb');
        if (res?.ok && res.bytes && ctx) {
          const wasmBin = await ensureOrtWasmBinary();
          const worker = new Worker('./campplus-worker.js', { type: 'module' });
          campplusWorker = worker;
          worker.onmessage = (ev) => {
            const m = ev?.data;
            if (!m || worker !== campplusWorker) return;
            if (m.type === 'ready') {
              campplusReady = Boolean(m.ok);
              if (!m.ok) {
                lastNeuralError = m.error || 'CAM++ worker init failed.';
                disposeCampplusWorker();
              } else {
                lastNeuralError = '';
              }
              emitNeuralStatus();
            } else if (m.type === 'embedding') {
              campplusBusy = false;
              if (campplusPendingEnroll && campplusPendingEnroll.requestId === m.requestId) {
                const p = campplusPendingEnroll;
                campplusPendingEnroll = null;
                send({
                  type: 'capture_enroll_done',
                  sampleRate: p.sampleRate,
                  pcm: p.pcmBuf,
                  neuralVector: m.ok ? m.vector : null,
                  neuralDim: m.ok ? m.dim : 0,
                  matcherKind: m.ok ? 'campplus_onnx' : 'acoustic_local'
                });
                return;
              }
              // Live CAM++ verification result
              if (m.ok && Array.isArray(m.vector) && Array.isArray(currentCfg?.voiceprintNeuralVector) && currentCfg.voiceprintNeuralVector.length === m.vector.length) {
                const cos = cosineSimilarity(currentCfg.voiceprintNeuralVector, m.vector);
                const strictness = currentCfg.tseStrictness || 'strict';
                const threshold = strictness === 'balanced' ? 0.42 : 0.56;
                const score = Math.max(0, Math.min(1, (cos + 0.1) / 0.95));
                const matched = cos >= threshold;
                speakerMatchPct = Math.round(score * 100);
                speakerMatched = matched;
                if (rnnoiseNode) {
                  try {
                    rnnoiseNode.port.postMessage({ type: 'speaker_match', enrolled: true, hasSpeech: true, matched, score });
                  } catch {}
                }
              }
            }
          };
          worker.onerror = () => {
            if (worker !== campplusWorker) return;
            lastNeuralError = 'CAM++ worker crashed — fell back to local acoustic voiceprint.';
            disposeCampplusWorker();
            emitNeuralStatus();
          };
          const modelCopy = res.bytes instanceof Uint8Array ? res.bytes.slice(0).buffer : res.bytes;
          const wasmCopy = wasmBin ? wasmBin.slice(0) : null;
          worker.postMessage({ type: 'init', modelBytes: modelCopy, wasmBinary: wasmCopy }, wasmCopy ? [modelCopy, wasmCopy] : [modelCopy]);
        }
      } catch (err) {
        lastNeuralError = err?.message || '';
      } finally {
        campplusLoading = false;
      }
    }
    emitNeuralStatus();
  }

  // Lightweight local 20-dim CMN mel + F0 acoustic voiceprint matcher (mirrors src/utils/voiceprintEngine.mjs)
  const VP_DIM = 20;
  const VP_MEL_BANDS = 16;
  const VP_MEL_CENTERS = (() => {
    const lo = 2595 * Math.log10(1 + 90 / 700);
    const hi = 2595 * Math.log10(1 + 6800 / 700);
    const arr = new Float32Array(VP_MEL_BANDS);
    for (let b = 0; b < VP_MEL_BANDS; b += 1) {
      arr[b] = 700 * (Math.pow(10, (lo + ((hi - lo) * b) / (VP_MEL_BANDS - 1)) / 2595) - 1);
    }
    return arr;
  })();

  function vpGoertzel(frame, n, sr, hz) {
    const w = (2 * Math.PI * hz) / sr;
    const coeff = 2 * Math.cos(w);
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < n; i += 1) {
      const s0 = frame[i] + coeff * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    return Math.max(1e-12, (s1 * s1 + s2 * s2 - coeff * s1 * s2) / (n * n));
  }

  function vpPitch(frame, n, sr) {
    const minLag = Math.max(16, Math.floor(sr / 360));
    const maxLag = Math.min(Math.floor(n * 0.6), Math.floor(sr / 70));
    if (maxLag <= minLag) return 0;
    let e0 = 0;
    for (let i = 0; i < n; i += 1) e0 += frame[i] * frame[i];
    if (e0 < 1e-6) return 0;
    let bestLag = 0;
    let bestCorr = 0;
    for (let lag = minLag; lag <= maxLag; lag += 2) {
      let dot = 0;
      let e1 = 0;
      let e2 = 0;
      const lim = n - lag;
      for (let i = 0; i < lim; i += 2) {
        const a = frame[i];
        const b = frame[i + lag];
        dot += a * b;
        e1 += a * a;
        e2 += b * b;
      }
      const norm = dot / Math.sqrt(Math.max(1e-12, e1 * e2));
      if (norm > bestCorr) { bestCorr = norm; bestLag = lag; }
    }
    return bestCorr >= 0.42 && bestLag > 0 ? sr / bestLag : 0;
  }

  function scoreVoiceprint(enrolledVec, samples, sr, strictness) {
    if (!Array.isArray(enrolledVec) || enrolledVec.length !== VP_DIM || !samples || samples.length < 1536) {
      return { hasSpeech: false, score: 1, matched: true };
    }
    const frameLen = Math.max(512, Math.round(sr * 0.025));
    const hop = Math.round(frameLen * 0.8);
    if (samples.length < frameLen * 3) return { hasSpeech: false, score: 0, matched: false };
    const bandSum = new Float64Array(VP_MEL_BANDS);
    const frame = new Float32Array(frameLen);
    const frameBands = new Float64Array(VP_MEL_BANDS);
    const pitches = [];
    let centroidSum = 0;
    let tiltSum = 0;
    let voiced = 0;
    for (let start = 0; start + frameLen <= samples.length; start += hop) {
      let sq = 0;
      let zcr = 0;
      for (let i = 0; i < frameLen; i += 1) {
        const s = samples[start + i];
        frame[i] = s * 0.5 * (1 - Math.cos((2 * Math.PI * i) / (frameLen - 1)));
        sq += s * s;
        if (i > 0 && ((samples[start + i - 1] >= 0) !== (s >= 0))) zcr += 1;
      }
      if (Math.sqrt(sq / frameLen) < 0.004 || (zcr / frameLen) > 0.28) continue;
      const pitch = vpPitch(frame, frameLen, sr);
      if (pitch <= 0) continue;
      let logSum = 0;
      let wFreq = 0;
      let totE = 1e-12;
      for (let b = 0; b < VP_MEL_BANDS; b += 1) {
        const e = vpGoertzel(frame, frameLen, sr, VP_MEL_CENTERS[b]);
        const lv = Math.log(e);
        frameBands[b] = lv;
        logSum += lv;
        wFreq += e * VP_MEL_CENTERS[b];
        totE += e;
      }
      const meanLog = logSum / VP_MEL_BANDS;
      for (let b = 0; b < VP_MEL_BANDS; b += 1) bandSum[b] += frameBands[b] - meanLog;
      pitches.push(pitch);
      centroidSum += (wFreq / totE) / 4000;
      tiltSum += (frameBands[VP_MEL_BANDS - 1] + frameBands[VP_MEL_BANDS - 2] - frameBands[0] - frameBands[1]) * 0.25;
      voiced += 1;
    }
    if (voiced < 3) return { hasSpeech: false, score: 0, matched: false };
    pitches.sort((a, b) => a - b);
    const medF0 = pitches[Math.floor(pitches.length * 0.5)];
    const spreadF0 = Math.min(2, (pitches[Math.floor(pitches.length * 0.75)] - pitches[Math.floor(pitches.length * 0.25)]) / 60);
    const raw = new Float64Array(VP_DIM);
    for (let b = 0; b < VP_MEL_BANDS; b += 1) raw[b] = bandSum[b] / voiced;
    raw[16] = ((medF0 - 175) / 100) * 2.2;
    raw[17] = spreadF0 * 0.8;
    raw[18] = (centroidSum / voiced) * 1.4;
    raw[19] = (tiltSum / voiced) * 0.5;
    let sqN = 0;
    for (let i = 0; i < VP_DIM; i += 1) sqN += raw[i] * raw[i];
    const invN = sqN > 1e-18 ? 1 / Math.sqrt(sqN) : 0;
    let dot = 0;
    let ea = 0;
    let eb = 0;
    for (let i = 0; i < VP_DIM; i += 1) {
      const a = Number(enrolledVec[i]) || 0;
      const b = raw[i] * invN;
      dot += a * b;
      ea += a * a;
      eb += b * b;
    }
    const cos = dot / Math.sqrt(Math.max(1e-12, ea * eb));
    const score = Math.max(0, Math.min(1, (cos + 0.15) / 1.05));
    const threshold = strictness === 'balanced' ? 0.58 : 0.72;
    return { hasSpeech: true, score: Math.round(score * 1000) / 1000, matched: score >= threshold };
  }

  function send(payload) {
    try { api.sendEvent(payload); } catch {}
  }

  function goertzelPower(samples, n, sr, hz) {
    const w = (2 * Math.PI * hz) / sr;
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
    const p = s1 * s1 + s2 * s2 - coeff * s1 * s2;
    return Math.max(0, p / Math.max(1, winSum * winSum * 0.25));
  }

  function detectHum(samples, sr) {
    const n = samples.length;
    if (n < 512) return [];
    let sq = 0;
    for (let i = 0; i < n; i += 1) sq += samples[i] * samples[i];
    const rms = Math.sqrt(sq / n);
    if (rms < 0.0001 || rms > 0.25) return [];
    const minP = Math.pow(10, -72 / 10);
    const probes = [
      { hz: 50, low: 26, high: 74 },
      { hz: 60, low: 34, high: 86 },
      { hz: 120, low: 92, high: 148 }
    ];
    const powers = {};
    const out = [];
    for (let i = 0; i < probes.length; i += 1) {
      const p = probes[i];
      const tp = goertzelPower(samples, n, sr, p.hz);
      powers[p.hz] = tp;
      if (tp < minP) continue;
      const nm = Math.max(1e-12, goertzelPower(samples, n, sr, p.low), goertzelPower(samples, n, sr, p.high));
      if (10 * Math.log10(Math.max(1e-12, tp) / nm) >= 9) out.push(p.hz);
    }
    if (out.includes(50) && out.includes(60)) {
      const drop = powers[50] >= powers[60] ? 60 : 50;
      out.splice(out.indexOf(drop), 1);
    }
    return out;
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

  function applyConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') return;
    currentCfg = { ...(currentCfg || {}), ...cfg };
    if (!ctx) return;
    const t = ctx.currentTime;
    const bypass = Boolean(currentCfg.bypassAll);
    const hasWorklet = Boolean(rnnoiseNode);

    if (hpNode) hpNode.frequency.setTargetAtTime(!bypass && currentCfg.highPassOn ? (currentCfg.highPassHz || 80) : 20, t, 0.025);
    setHumFilterState(hum50, !bypass && Boolean(currentCfg.humFilterOn || (currentCfg.humAutoDetect && activeHumHz.includes(50))), t, 10);
    setHumFilterState(hum60, !bypass && Boolean(currentCfg.humFilterOn || (currentCfg.humAutoDetect && activeHumHz.includes(60))), t, 10);
    setHumFilterState(hum120, !bypass && Boolean(currentCfg.humFilterOn || (currentCfg.humAutoDetect && activeHumHz.includes(120))), t, 10);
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
      rawMonitorGain.gain.setTargetAtTime(allowMon && mode === 'raw' ? 0.85 : 0, t, 0.02);
      cleanMonitorGain.gain.setTargetAtTime(allowMon && mode === 'clean' ? 0.85 : 0, t, 0.02);
    }

    if (rnnoiseNode) {
      const useDen = !bypass && Boolean(currentCfg.rnnoiseEnabled);
      const wantExternalNeural = Boolean(
        dpdfnetReady
        && (currentCfg.engineMode === 'auto' || currentCfg.engineMode === 'dpdfnet2')
        && !bypass
        && currentCfg.rnnoiseEnabled !== false
      );
      const hasVp = Array.isArray(currentCfg.voiceprintVector) && currentCfg.voiceprintVector.length === VP_DIM;
      const hasNeuralVp = Array.isArray(currentCfg.voiceprintNeuralVector) && currentCfg.voiceprintNeuralVector.length >= 32;
      rnnoiseNode.port.postMessage({
        type: 'config',
        enabled: useDen || wantExternalNeural,
        useExternalNeural: wantExternalNeural,
        bypassAll: bypass,
        autoLevelOn: Boolean(currentCfg.autoLevelOn && Math.abs(currentCfg.inputGainDb || 0) < 0.5),
        noiseGateOn: Boolean(currentCfg.noiseGateOn),
        gateThresholdDb: Number.isFinite(currentCfg.gateThresholdDb) ? currentCfg.gateThresholdDb : -60,
        dynamicDeEsserOn: Boolean(currentCfg.dynamicDeEsserOn),
        dynamicDeEsserDb: Number.isFinite(currentCfg.dynamicDeEsserDb) ? currentCfg.dynamicDeEsserDb : -4.5,
        plosiveGuardOn: currentCfg.plosiveGuardOn !== false,
        deReverbStrength: Number.isFinite(currentCfg.deReverbStrength) ? currentCfg.deReverbStrength : 0,
        clarityRestore: Number.isFinite(currentCfg.clarityRestore) ? currentCfg.clarityRestore : 0,
        tseStrictness: (hasVp || (campplusReady && hasNeuralVp)) ? (currentCfg.tseStrictness || 'off') : 'off',
        strength: (useDen || wantExternalNeural) ? (Number.isFinite(currentCfg.rnnoiseStrength) ? currentCfg.rnnoiseStrength : 0.85) : 0,
        toneGuardOn: currentCfg.toneGuardOn !== false,
        tonePreserve: Number.isFinite(currentCfg.tonePreserve) ? currentCfg.tonePreserve : 0.72,
        outputGain: DB_TO_GAIN(currentCfg.inputGainDb || 0),
        latencyProfile: currentCfg.latencyProfile || 'balanced'
      });
      if ((!hasVp && !(campplusReady && hasNeuralVp)) || currentCfg.tseStrictness === 'off' || bypass) {
        rnnoiseNode.port.postMessage({ type: 'speaker_match', enrolled: false, hasSpeech: false, matched: true, score: 1 });
        speakerMatchPct = null;
        speakerMatched = true;
      }
    }
    emitNeuralStatus();
  }

  async function applyBridgeOutput(enabled, sinkId, sinkLabel) {
    if (!bridgeAudio || !bridgeDest || !enabled || !sinkId) {
      if (bridgeAudio) {
        try { bridgeAudio.pause(); bridgeAudio.srcObject = null; } catch {}
      }
      activeBridgeSinkId = '';
      bridgeStatus = 'idle';
      bridgeNote = '';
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
      // Hard Feedback-Loop Guard: if monitor was somehow pointing at the same sink, cut monitor immediately.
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
    // Hard Feedback-Loop Guard: NEVER route Hear Raw / Hear Cleaned into a virtual cable or bridge sink!
    if (!nextSink || (activeBridgeSinkId && nextSink === activeBridgeSinkId) || VIRTUAL_BRIDGE_RE.test(nextLabel || '')) {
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
    const rawBins = new Uint8Array(binCount);
    const cleanBins = new Uint8Array(binCount);
    specTimer = setInterval(() => {
      if (!wantMeters || !wantSpectrogram || !ctx || !rawAnalyser || !cleanAnalyser) {
        stopSpectrogramFeed();
        return;
      }
      rawAnalyser.getByteFrequencyData(rawBins);
      cleanAnalyser.getByteFrequencyData(cleanBins);
      send({
        type: 'spectrogram',
        sampleRate: ctx.sampleRate,
        bypassAll: Boolean(currentCfg?.bypassAll),
        rawBins: rawBins.slice(0),
        cleanBins: cleanBins.slice(0)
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
      const needHum = Boolean(currentCfg && currentCfg.humAutoDetect && !currentCfg.humFilterOn && !currentCfg.bypassAll);
      const hasNeuralVp = Boolean(
        campplusReady
        && campplusWorker
        && currentCfg
        && Array.isArray(currentCfg.voiceprintNeuralVector)
        && currentCfg.voiceprintNeuralVector.length >= 32
        && (currentCfg.tseStrictness || 'off') !== 'off'
        && !currentCfg.bypassAll
        && rnnoiseNode
      );
      const hasVp = Boolean(
        currentCfg
        && Array.isArray(currentCfg.voiceprintVector)
        && currentCfg.voiceprintVector.length === VP_DIM
        && (currentCfg.tseStrictness || 'off') !== 'off'
        && !currentCfg.bypassAll
        && rnnoiseNode
      );
      // When mainWindow is hidden in tray and neither auto-hum nor voiceprint needs audio, skip FFT reads completely!
      if (!wantMeters && !needHum && !hasVp && !hasNeuralVp) return;

      let readHumBuf = false;
      humTicks += 1;
      if (needHum && humTicks >= 8) {
        humTicks = 0;
        if (rawHumAnalyser) rawHumAnalyser.getFloatTimeDomainData(rawHumBuf);
        else rawAnalyser.getFloatTimeDomainData(rawBuf);
        readHumBuf = true;
        const det = detectHum(rawHumAnalyser ? rawHumBuf : rawBuf, ctx.sampleRate);
        let changed = false;
        [50, 60, 120].forEach((hz) => {
          if (det.includes(hz)) {
            humHits[hz] = Math.min(5, humHits[hz] + 1);
            humMisses[hz] = 0;
            if (humHits[hz] >= 3 && !humActive[hz]) { humActive[hz] = true; changed = true; }
          } else {
            humHits[hz] = 0;
            humMisses[hz] = Math.min(5, humMisses[hz] + 1);
            if (humMisses[hz] >= 4 && humActive[hz]) { humActive[hz] = false; changed = true; }
          }
        });
        if (changed) {
          activeHumHz = [50, 60, 120].filter((hz) => humActive[hz]);
          applyConfig({});
          send({ type: 'hum_detected', hz: activeHumHz });
        }
      }

      speakerTicks += 1;
      campplusLiveTicks += 1;
      if (hasNeuralVp) {
        if (!readHumBuf) {
          if (rawHumAnalyser) rawHumAnalyser.getFloatTimeDomainData(rawHumBuf);
          else rawAnalyser.getFloatTimeDomainData(rawBuf);
          readHumBuf = true;
        }
        const sr = ensureCampplusRing(ctx.sampleRate);
        const chunk = rawHumAnalyser ? rawHumBuf : rawBuf;
        const stepLen = Math.min(chunk.length, Math.round(sr * 0.1));
        const minCampplusSamples = Math.round(sr * 0.5);
        const startOff = chunk.length - stepLen;
        let sqC = 0;
        for (let i = 0; i < stepLen; i += 1) {
          const s = chunk[startOff + i];
          sqC += s * s;
          campplusRing[campplusWritePos] = s;
          campplusWritePos = (campplusWritePos + 1) % campplusRing.length;
        }
        campplusFilled = Math.min(campplusRing.length, campplusFilled + stepLen);
        const rmsC = Math.sqrt(sqC / Math.max(1, stepLen));
        if (rmsC >= 0.004 && campplusFilled >= minCampplusSamples && campplusLiveTicks >= 5 && !campplusBusy) {
          campplusLiveTicks = 0;
          campplusBusy = true;
          const ordered = new Float32Array(campplusFilled);
          const readStart = (campplusWritePos - campplusFilled + campplusRing.length) % campplusRing.length;
          const firstPart = Math.min(campplusFilled, campplusRing.length - readStart);
          ordered.set(campplusRing.subarray(readStart, readStart + firstPart), 0);
          if (firstPart < campplusFilled) {
            ordered.set(campplusRing.subarray(0, campplusFilled - firstPart), firstPart);
          }
          campplusReqId += 1;
          try {
            campplusWorker.postMessage({ type: 'extract', requestId: campplusReqId, samples: ordered, sampleRate: ctx.sampleRate }, [ordered.buffer]);
          } catch {
            campplusBusy = false;
          }
        }
      } else if (hasVp && speakerTicks >= 3) {
        speakerTicks = 0;
        if (!readHumBuf) {
          if (rawHumAnalyser) rawHumAnalyser.getFloatTimeDomainData(rawHumBuf);
          else rawAnalyser.getFloatTimeDomainData(rawBuf);
        }
        const res = scoreVoiceprint(
          currentCfg.voiceprintVector,
          rawHumAnalyser ? rawHumBuf : rawBuf,
          ctx.sampleRate,
          currentCfg.tseStrictness || 'strict'
        );
        speakerMatchPct = res.hasSpeech ? Math.round(res.score * 100) : null;
        speakerMatched = res.hasSpeech ? res.matched : true;
        try {
          rnnoiseNode.port.postMessage({
            type: 'speaker_match',
            enrolled: true,
            hasSpeech: res.hasSpeech,
            matched: res.matched,
            score: res.score
          });
        } catch {}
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
        gateOpen: vadValue >= 0.45 || inputDb >= (currentCfg?.gateThresholdDb ?? -60),
        speakerMatchPct,
        speakerMatched,
        rawWavePreview,
        wavePreview,
        workletStats
      });
    }, 100);
  }

  async function stopSession() {
    stopMeters();
    stopSpectrogramFeed();
    disposeDpdfnetWorker();
    disposeCampplusWorker();
    activeCapture = null;
    if (bridgeAudio) {
      try { bridgeAudio.pause(); bridgeAudio.srcObject = null; } catch {}
    }
    if (monitorAudio) {
      try { monitorAudio.pause(); monitorAudio.srcObject = null; } catch {}
    }
    [rnnoiseNode, rawCap, cleanCap].forEach((n) => {
      if (n) {
        try { n.port.postMessage({ type: n === rnnoiseNode ? 'dispose' : 'stop' }); } catch {}
        try { n.disconnect(); } catch {}
      }
    });
    rnnoiseNode = null;
    rawCap = null;
    cleanCap = null;
    if (stream) {
      stream.getTracks().forEach((t) => { try { t.onended = null; t.stop(); } catch {} });
      stream = null;
    }
    if (ctx) {
      try { await ctx.close(); } catch {}
      ctx = null;
    }
    rawAnalyser = null;
    rawHumAnalyser = null;
    cleanAnalyser = null;
    rawMonitorGain = null;
    cleanMonitorGain = null;
    bridgeDest = null;
    monitorDest = null;
    rnnoiseReady = false;
    bridgeStatus = 'idle';
    bridgeNote = '';
    activeBridgeSinkId = '';
    activeMonitorSinkId = '';
    activeMonitorLabel = '';
    monitorStatus = 'idle';
    monitorNote = '';
    workletStats = null;
    speakerMatchPct = null;
    speakerMatched = true;
    humTicks = 0;
    speakerTicks = 0;
    [50, 60, 120].forEach((hz) => {
      humHits[hz] = 0;
      humMisses[hz] = 0;
      humActive[hz] = false;
    });
    activeHumHz = [];
    send({ type: 'stopped' });
  }

  async function startSession(cfg) {
    await stopSession();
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
      const trackLabel = track?.label || '';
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
      rawAnalyser = ctx.createAnalyser();
      rawAnalyser.fftSize = 2048;
      rawAnalyser.smoothingTimeConstant = 0.62;
      rawHumAnalyser = ctx.createAnalyser();
      rawHumAnalyser.fftSize = 8192;
      source.connect(rawAnalyser);
      source.connect(rawHumAnalyser);

      monitorDest = ctx.createMediaStreamDestination();
      monitorDest.channelCount = 2;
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
      hum120 = mkNotch(120);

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
      limiter.attack.value = 0.001;
      limiter.release.value = 0.08;
      muteGain = ctx.createGain();
      muteGain.gain.value = 1.0;

      cleanAnalyser = ctx.createAnalyser();
      cleanAnalyser.fftSize = 2048;
      cleanAnalyser.smoothingTimeConstant = 0.62;
      bridgeDest = ctx.createMediaStreamDestination();
      bridgeDest.channelCount = 2;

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
            outputChannelCount: [2]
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
            } else if (m.type === 'neural_hop' && m.samples && dpdfnetWorker && dpdfnetReady && dpdfnetInFlight < 3) {
              dpdfnetInFlight += 1;
              try {
                const copy = new Float32Array(m.samples);
                dpdfnetWorker.postMessage({ type: 'frame', samples: copy }, [copy.buffer]);
              } catch {
                dpdfnetInFlight = Math.max(0, dpdfnetInFlight - 1);
              }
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
      hum60.connect(hum120);
      if (rnnoiseNode) {
        hum120.connect(rnnoiseNode);
        rnnoiseNode.connect(mudCut);
      } else {
        hum120.connect(mudCut);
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

      try {
        await ctx.audioWorklet.addModule('./pcm-capture-worklet.js');
        const silent = ctx.createGain();
        silent.gain.value = 0;
        silent.connect(ctx.destination);
        const mkCap = (slot) => {
          const n = new AudioWorkletNode(ctx, 'pcm-capture-worklet', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
          n.port.onmessage = (ev) => {
            const m = ev?.data;
            if (!m || !activeCapture) return;
            if (m.type === 'chunk' && m.data) {
              activeCapture[slot].push(m.data);
            } else if (m.type === 'done') {
              activeCapture.done += 1;
              if (activeCapture.purpose === 'enroll' && slot === 'raw') {
                const rawPcm = concatChunks(activeCapture.raw);
                activeCapture = null;
                if (campplusReady && campplusWorker && !campplusBusy) {
                  campplusBusy = true;
                  campplusReqId += 1;
                  const pcmCopy = new Float32Array(rawPcm);
                  const rawBufAligned = rawPcm.buffer.slice(rawPcm.byteOffset, rawPcm.byteOffset + rawPcm.byteLength);
                  campplusPendingEnroll = { requestId: campplusReqId, sampleRate: ctx.sampleRate, pcmBuf: rawBufAligned };
                  try {
                    campplusWorker.postMessage({ type: 'extract', requestId: campplusReqId, samples: pcmCopy, sampleRate: ctx.sampleRate }, [pcmCopy.buffer]);
                  } catch {
                    campplusBusy = false;
                    campplusPendingEnroll = null;
                    send({ type: 'capture_enroll_done', sampleRate: ctx.sampleRate, pcm: rawBufAligned });
                  }
                } else {
                  const rawBufAligned = rawPcm.buffer.slice(rawPcm.byteOffset, rawPcm.byteOffset + rawPcm.byteLength);
                  send({ type: 'capture_enroll_done', sampleRate: ctx.sampleRate, pcm: rawBufAligned });
                }
              } else if (activeCapture.done >= 2) {
                const rawPcm = concatChunks(activeCapture.raw);
                const cleanPcm = concatChunks(activeCapture.clean);
                activeCapture = null;
                let rawPeak = 0;
                for (let i = 0; i < rawPcm.length; i += 1) {
                  const a = Math.abs(rawPcm[i]);
                  if (a > rawPeak) rawPeak = a;
                }
                const rawPeakDb = SCALE_TO_DB(rawPeak);
                const rawBufAligned = rawPcm.buffer.slice(rawPcm.byteOffset, rawPcm.byteOffset + rawPcm.byteLength);
                const cleanBufAligned = cleanPcm.buffer.slice(cleanPcm.byteOffset, cleanPcm.byteOffset + cleanPcm.byteLength);
                send({
                  type: 'capture_ab_done',
                  sampleRate: ctx.sampleRate,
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
        source.connect(rawCap);
        cleanAnalyser.connect(cleanCap);
      } catch (capErr) {
        rawCap = null;
        cleanCap = null;
        send({
          type: 'capture_failed',
          purpose: 'ab',
          message: capErr?.message || 'Lossless PCM capture worklet failed to load.'
        });
      }

      applyConfig(currentCfg);
      void syncNeuralWorkers(false);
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
        message: err?.message || 'Could not start hidden audio host.'
      });
      await stopSession();
    }
  }

  api.onCommand((cmd) => {
    if (!cmd || typeof cmd !== 'object') return;
    if (cmd.type === 'start') {
      void startSession(cmd.config);
    } else if (cmd.type === 'stop') {
      void stopSession();
    } else if (cmd.type === 'config') {
      applyConfig(cmd.config);
      if (ctx) void syncNeuralWorkers(false);
    } else if (cmd.type === 'reload_models') {
      if (ctx) void syncNeuralWorkers(true);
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
    } else if (cmd.type === 'speaker_match') {
      if (rnnoiseNode) rnnoiseNode.port.postMessage(cmd);
    } else if (cmd.type === 'start_capture') {
      if (!rawCap || !ctx) {
        send({ type: 'capture_failed', purpose: cmd.purpose || 'ab', message: 'Lossless PCM capture worklet is unavailable in this session.' });
        return;
      }
      if (cmd.purpose !== 'enroll' && !cleanCap) {
        send({ type: 'capture_failed', purpose: cmd.purpose || 'ab', message: 'Cleaned PCM capture tap is unavailable in this session.' });
        return;
      }
      const maxSamples = (ctx.sampleRate || 48000) * Math.max(1, Math.min(10, Number(cmd.seconds) || 5));
      activeCapture = { purpose: cmd.purpose || 'ab', raw: [], clean: [], done: 0 };
      rawCap.port.postMessage({ type: 'start', maxSamples });
      if (cmd.purpose !== 'enroll' && cleanCap) cleanCap.port.postMessage({ type: 'start', maxSamples });
    } else if (cmd.type === 'stop_capture') {
      try { rawCap?.port?.postMessage({ type: 'stop' }); } catch {}
      try { cleanCap?.port?.postMessage({ type: 'stop' }); } catch {}
    }
  });

  send({ type: 'host_ready' });
})();
