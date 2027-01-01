import { useState, useEffect, useRef, useCallback } from 'react';
import {
  AudioLines,
  Play,
  Square,
  Pause,
  Trash2,
  Volume2,
  VolumeX,
  Filter
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import {
  SPECTROGRAM_BANDS,
  SPECTROGRAM_MODES,
  SPECTROGRAM_SCALES,
  computeBandIsolationMetrics,
  computeSpectrogramTicks,
  findBandForFrequency,
  formatDbReadout,
  formatFrequency,
  mapEnergyToRgba,
  rowToFrequency,
  sampleFloatSpectrumAtFrequency,
  sampleSpectrumAtFrequency
} from '../../utils/spectrogramMath.mjs';

const BENCH_PROFILES = [
  { id: 'fan_hum', label: 'Fan + 60 Hz Hum', humGain: 0.14, hissGain: 0.12, voiceGain: 0.24 },
  { id: 'heavy_desk', label: 'Heavy Rumble', humGain: 0.24, hissGain: 0.18, voiceGain: 0.22 },
  { id: 'studio_voice', label: 'Clean Speech', humGain: 0.02, hissGain: 0.025, voiceGain: 0.28 }
];

const INITIAL_METRICS = computeBandIsolationMetrics(null, null, 48000);

function bandStatusBadge(status, isLight) {
  if (status === 'suppressed' || status === 'preserved' || status === 'tamed') {
    return isLight
      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
      : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300';
  }
  if (status === 'trimmed') {
    return isLight
      ? 'bg-amber-50 border-amber-300 text-amber-800'
      : 'bg-amber-500/15 border-amber-400/35 text-amber-300';
  }
  return isLight
    ? 'bg-slate-100 border-slate-300 text-slate-600'
    : 'bg-white/[0.05] border-white/10 text-slate-400';
}

function bandStatusLabel(status) {
  if (status === 'suppressed') return 'Suppressed';
  if (status === 'preserved') return 'Preserved';
  if (status === 'tamed') return 'Tamed';
  if (status === 'trimmed') return 'Trimmed';
  if (status === 'balanced') return 'Balanced';
  if (status === 'monitoring') return 'Active';
  return 'Idle';
}

/**
 * Live Audio Spectrogram Test Bench inside Voice Input Studio.
 * - Live Mic Mode: taps rawAnalyserRef vs cleanAnalyserRef with zero latency impact.
 * - Local Signal Bench Mode: generates an isolated deterministic local test signal
 *   (60 Hz hum + broadband fan hiss + speech formants) routed through real Web Audio
 *   filtering nodes so users can verify band isolation & suppression visually anytime.
 */
export default function SpectrogramTestBench() {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const cardCls = isLight ? 'chrono-plate bg-white border-slate-200' : 'chrono-plate border-white/[0.08]';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.08]';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.12] text-slate-100 hover:border-white/25 hover:bg-white/[0.08]';

  const {
    isActive,
    bypassAll,
    liveRateHz,
    useDedicatedHost,
    hostSpectrogramRef,
    setSpectrogramVisible,
    rawAnalyserRef,
    cleanAnalyserRef,
    gpuComputeTelemetry,
    workletStats
  } = useVoiceStudio();

  const [mode, setMode] = useState('split'); // 'split' | 'delta' | 'raw' | 'clean'
  const [scale, setScale] = useState('log'); // 'log' | 'linear'
  const [isolatedBand, setIsolatedBand] = useState('all'); // 'all' | 'rumble' | 'vocal' | 'presence' | 'air'
  const [frozen, setFrozen] = useState(false);
  const [benchRunning, setBenchRunning] = useState(false);
  const [benchProfileId, setBenchProfileId] = useState('fan_hum');
  const [benchMonitor, setBenchMonitor] = useState(false);
  const [bandMetrics, setBandMetrics] = useState(INITIAL_METRICS);
  const [hoverInfo, setHoverInfo] = useState(null);

  // Canvas & offscreen waterfall scroll buffer + smoothed peak-hold telemetry
  const canvasRef = useRef(null);
  const scrollCanvasRef = useRef(null);
  const clearFlagRef = useRef(true);
  const peakHoldRef = useRef({ updatedAt: 0, overallDb: 0, noiseDb: 0, bands: {} });

  // Local Signal Bench Web Audio refs (completely isolated from Discord bridge)
  const benchCtxRef = useRef(null);
  const benchRawAnRef = useRef(null);
  const benchCleanAnRef = useRef(null);
  const benchGainsRef = useRef(null);
  const benchMonitorGainRef = useRef(null);
  const benchBandFilterRef = useRef(null);
  const benchTimerRef = useRef(0);

  // Dynamic settings refs for the RAF loop (prevents tearing down canvas on state change)
  const liveRefs = useRef({ mode, scale, isolatedBand, frozen, bypassAll, isLight, isActive, benchRunning });
  useEffect(() => {
    liveRefs.current = { mode, scale, isolatedBand, frozen, bypassAll, isLight, isActive, benchRunning };
  }, [mode, scale, isolatedBand, frozen, bypassAll, isLight, isActive, benchRunning]);

  const activeSource = isActive ? 'mic' : benchRunning ? 'bench' : 'idle';
  const effectiveSampleRate = isActive
    ? (liveRateHz || 48000)
    : (benchCtxRef.current?.sampleRate || 48000);

  const stopBench = useCallback(() => {
    if (benchTimerRef.current) {
      window.clearInterval(benchTimerRef.current);
      benchTimerRef.current = 0;
    }
    if (benchCtxRef.current) {
      try { benchCtxRef.current.close().catch(() => {}); } catch {}
      benchCtxRef.current = null;
    }
    benchRawAnRef.current = null;
    benchCleanAnRef.current = null;
    benchGainsRef.current = null;
    benchMonitorGainRef.current = null;
    benchBandFilterRef.current = null;
    setBenchRunning(false);
    setBenchMonitor(false);
  }, []);

  // Automatically shut down the local Signal Bench when live mic studio starts
  useEffect(() => {
    if (isActive && benchRunning) {
      stopBench();
    }
  }, [isActive, benchRunning, stopBench]);

  // Clean up on unmount
  useEffect(() => () => stopBench(), [stopBench]);

  // Start isolated local Web Audio Signal Bench (zero network, zero mic, zero bridge)
  const startBench = useCallback(async () => {
    if (isActive || benchRunning) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const profile = BENCH_PROFILES.find((p) => p.id === benchProfileId) || BENCH_PROFILES[0];
    let ctx;
    try {
      ctx = new AudioCtx({ sampleRate: 48000 });
    } catch {
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    // 1. 60 Hz AC hum + 120 Hz harmonic
    const humOsc1 = ctx.createOscillator();
    humOsc1.type = 'sine';
    humOsc1.frequency.value = 60;
    const humOsc2 = ctx.createOscillator();
    humOsc2.type = 'triangle';
    humOsc2.frequency.value = 120;
    const humGain = ctx.createGain();
    humGain.gain.value = profile.humGain;
    const humHarmGain = ctx.createGain();
    humHarmGain.gain.value = 0.45;
    humOsc1.connect(humGain);
    humOsc2.connect(humHarmGain);
    humHarmGain.connect(humGain);

    // 2. Broadband fan hiss / static (looping noise buffer)
    const noiseLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < noiseLen; i += 1) {
      const white = Math.random() * 2 - 1;
      // Blend white + pink-ish floor for realistic fan + coil whine spectrum
      lastOut = (lastOut + 0.04 * white) / 1.04;
      ch[i] = white * 0.45 + lastOut * 2.1;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;
    const hissHp = ctx.createBiquadFilter();
    hissHp.type = 'highpass';
    hissHp.frequency.value = 1200;
    const hissGain = ctx.createGain();
    hissGain.gain.value = profile.hissGain;
    noiseSrc.connect(hissHp);
    hissHp.connect(hissGain);

    // 3. Simulated human vocal formant energy (pulsing speech cadences)
    const voiceOsc = ctx.createOscillator();
    voiceOsc.type = 'sawtooth';
    voiceOsc.frequency.value = 165;
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.value = 540;
    f1.Q.value = 3.2;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = 1520;
    f2.Q.value = 4.0;
    const f3 = ctx.createBiquadFilter();
    f3.type = 'bandpass';
    f3.frequency.value = 2850;
    f3.Q.value = 4.2;
    const voiceBus = ctx.createGain();
    voiceBus.gain.value = profile.voiceGain;
    voiceOsc.connect(f1);
    voiceOsc.connect(f2);
    voiceOsc.connect(f3);
    f1.connect(voiceBus);
    f2.connect(voiceBus);
    f3.connect(voiceBus);

    // Summed Raw Bench bus
    const rawBus = ctx.createGain();
    rawBus.gain.value = 0.85;
    humGain.connect(rawBus);
    hissGain.connect(rawBus);
    voiceBus.connect(rawBus);

    const rawAnalyser = ctx.createAnalyser();
    rawAnalyser.fftSize = 2048;
    rawAnalyser.smoothingTimeConstant = 0.62;
    rawBus.connect(rawAnalyser);

    // Cleaned Bench DSP chain (real Web Audio filters mirroring GPU Auto Studio stages)
    const hpCut = ctx.createBiquadFilter();
    hpCut.type = 'highpass';
    hpCut.frequency.value = 105;
    hpCut.Q.value = 0.85;

    const humNotch = ctx.createBiquadFilter();
    humNotch.type = 'notch';
    humNotch.frequency.value = 60;
    humNotch.Q.value = 6;

    const deEsser = ctx.createBiquadFilter();
    deEsser.type = 'peaking';
    deEsser.frequency.value = 6200;
    deEsser.Q.value = 2.0;
    deEsser.gain.value = -5.5;

    const hissShelf = ctx.createBiquadFilter();
    hissShelf.type = 'highshelf';
    hissShelf.frequency.value = 7200;
    hissShelf.gain.value = -22;

    const cleanBus = ctx.createGain();
    cleanBus.gain.value = 0.92;

    rawBus.connect(hpCut);
    hpCut.connect(humNotch);
    humNotch.connect(deEsser);
    deEsser.connect(hissShelf);
    hissShelf.connect(cleanBus);

    const cleanAnalyser = ctx.createAnalyser();
    cleanAnalyser.fftSize = 2048;
    cleanAnalyser.smoothingTimeConstant = 0.62;
    cleanBus.connect(cleanAnalyser);

    // Optional muted-by-default monitor tap with live band isolation filter
    const bandFilter = ctx.createBiquadFilter();
    bandFilter.type = 'allpass';
    const monitorGain = ctx.createGain();
    monitorGain.gain.value = 0;
    cleanAnalyser.connect(bandFilter);
    bandFilter.connect(monitorGain);
    monitorGain.connect(ctx.destination);

    humOsc1.start();
    humOsc2.start();
    noiseSrc.start();
    voiceOsc.start();

    // Gently modulate pitch & speech cadence so waterfall shows realistic voice bursts vs floor
    let phase = 0;
    benchTimerRef.current = window.setInterval(() => {
      if (!benchCtxRef.current) return;
      phase += 0.14;
      const t = benchCtxRef.current.currentTime;
      const activeSpeech = Math.sin(phase * 0.85) > -0.18;
      const curProfile = benchGainsRef.current?.profile || profile;
      const pitch = 152 + Math.sin(phase * 1.1) * 28 + Math.sin(phase * 2.3) * 14;
      voiceOsc.frequency.setTargetAtTime(pitch, t, 0.04);
      f1.frequency.setTargetAtTime(480 + Math.sin(phase * 0.7) * 190, t, 0.05);
      f2.frequency.setTargetAtTime(1400 + Math.cos(phase * 0.9) * 380, t, 0.05);
      voiceBus.gain.setTargetAtTime(activeSpeech ? curProfile.voiceGain : curProfile.voiceGain * 0.04, t, 0.03);
    }, 90);

    benchCtxRef.current = ctx;
    benchRawAnRef.current = rawAnalyser;
    benchCleanAnRef.current = cleanAnalyser;
    benchMonitorGainRef.current = monitorGain;
    benchBandFilterRef.current = bandFilter;
    benchGainsRef.current = { humGain, hissGain, voiceBus, profile };
    clearFlagRef.current = false;
    setFrozen(false);
    setBenchRunning(true);
  }, [isActive, benchRunning, benchProfileId]);

  // Update Signal Bench profile gains dynamically
  useEffect(() => {
    const profile = BENCH_PROFILES.find((p) => p.id === benchProfileId) || BENCH_PROFILES[0];
    const g = benchGainsRef.current;
    const ctx = benchCtxRef.current;
    if (!g || !ctx) return;
    g.profile = profile;
    const t = ctx.currentTime;
    g.humGain.gain.setTargetAtTime(profile.humGain, t, 0.04);
    g.hissGain.gain.setTargetAtTime(profile.hissGain, t, 0.04);
    g.voiceBus.gain.setTargetAtTime(profile.voiceGain, t, 0.04);
  }, [benchProfileId]);

  // Update optional Signal Bench monitor gain & band isolation filter
  useEffect(() => {
    const ctx = benchCtxRef.current;
    const mon = benchMonitorGainRef.current;
    const filt = benchBandFilterRef.current;
    if (!ctx || !mon || !filt) return;
    const t = ctx.currentTime;
    mon.gain.setTargetAtTime(benchMonitor ? 0.25 : 0, t, 0.03);
    if (isolatedBand === 'all') {
      filt.type = 'allpass';
    } else if (isolatedBand === 'rumble') {
      filt.type = 'lowpass';
      filt.frequency.setTargetAtTime(110, t, 0.03);
      filt.Q.setTargetAtTime(0.9, t, 0.03);
    } else if (isolatedBand === 'vocal') {
      filt.type = 'bandpass';
      filt.frequency.setTargetAtTime(750, t, 0.03);
      filt.Q.setTargetAtTime(0.45, t, 0.03);
    } else if (isolatedBand === 'presence') {
      filt.type = 'bandpass';
      filt.frequency.setTargetAtTime(5300, t, 0.03);
      filt.Q.setTargetAtTime(1.1, t, 0.03);
    } else if (isolatedBand === 'air') {
      filt.type = 'highpass';
      filt.frequency.setTargetAtTime(8000, t, 0.03);
      filt.Q.setTargetAtTime(0.8, t, 0.03);
    }
  }, [benchMonitor, isolatedBand, benchRunning]);

  const handleClear = useCallback(() => {
    clearFlagRef.current = true;
    const sc = scrollCanvasRef.current;
    if (sc) {
      const sctx = sc.getContext('2d');
      if (sctx) {
        sctx.fillStyle = isLight ? '#f4f6fa' : '#0a0e16';
        sctx.fillRect(0, 0, sc.width, sc.height);
      }
    }
    setBandMetrics(INITIAL_METRICS);
  }, [isLight]);

  // Tell hidden audio host to stream lightweight ~15 Hz spectrogram bins strictly while mounted & visible (0% in tray)
  useEffect(() => {
    if (!useDedicatedHost || !isActive || typeof setSpectrogramVisible !== 'function') return undefined;
    const syncVis = () => {
      const vis = document.visibilityState === 'visible' && document.documentElement.getAttribute('data-visual-sleep') !== 'true';
      setSpectrogramVisible(vis);
    };
    syncVis();
    document.addEventListener('visibilitychange', syncVis);
    const mo = new MutationObserver(syncVis);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-visual-sleep'] });
    return () => {
      document.removeEventListener('visibilitychange', syncVis);
      mo.disconnect();
      setSpectrogramVisible(false);
    };
  }, [useDedicatedHost, isActive, setSpectrogramVisible]);

  // Clear waterfall buffer when switching mode/scale so columns stay aligned accurately
  useEffect(() => {
    clearFlagRef.current = true;
  }, [mode, scale, isLight]);

  // Main throttled ~24 FPS spectrogram waterfall + overlay renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    if (!scrollCanvasRef.current && typeof document !== 'undefined') {
      scrollCanvasRef.current = document.createElement('canvas');
    }
    const scrollCanvas = scrollCanvasRef.current;
    if (!scrollCanvas) return undefined;

    let rafId = 0;
    let lastDrawMs = 0;
    let lastMetricMs = 0;
    let rawBins = null;
    let cleanBins = null;
    let colImage = null;

    const ensureSizes = () => {
      const cssW = Math.max(240, Math.round(canvas.clientWidth || 640));
      const cssH = Math.max(160, Math.round(canvas.clientHeight || 224));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const devW = Math.round(cssW * dpr);
      const devH = Math.round(cssH * dpr);
      if (canvas.width !== devW || canvas.height !== devH) {
        canvas.width = devW;
        canvas.height = devH;
      }
      if (scrollCanvas.width !== cssW || scrollCanvas.height !== cssH || clearFlagRef.current) {
        const bg = liveRefs.current.isLight ? '#f4f6fa' : '#0a0e16';
        scrollCanvas.width = cssW;
        scrollCanvas.height = cssH;
        const sctx = scrollCanvas.getContext('2d', { willReadFrequently: false });
        if (sctx) {
          sctx.fillStyle = bg;
          sctx.fillRect(0, 0, cssW, cssH);
        }
        colImage = null;
        clearFlagRef.current = false;
      }
      return { cssW, cssH, dpr };
    };

    const drawOverlay = (g, cssW, cssH, sampleRate, curMode, curScale, curBand, light, sourceType) => {
      const ticks = computeSpectrogramTicks(sampleRate, curScale);
      const activeBandObj = SPECTROGRAM_BANDS.find((b) => b.id === curBand) || null;
      const nyquist = Math.max(1000, sampleRate / 2);
      const axisW = 50;
      const plotW = Math.max(100, cssW - axisW);

      g.save();
      g.lineWidth = 1;
      g.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.textBaseline = 'middle';

      // Solid subtle axis gutter on the right so labels stay razor-legible over bright energy
      g.fillStyle = light ? 'rgba(244, 246, 250, 0.92)' : 'rgba(10, 14, 22, 0.92)';
      g.fillRect(plotW, 0, axisW, cssH);
      g.strokeStyle = light ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.12)';
      g.beginPath();
      g.moveTo(plotW, 0);
      g.lineTo(plotW, cssH);
      g.stroke();

      const drawTickSet = (topOffset, subHeight) => {
        const minGapPx = 15;
        const drawnYs = [];
        g.textAlign = 'right';
        for (let i = ticks.length - 1; i >= 0; i -= 1) {
          const tick = ticks[i];
          const y = topOffset + tick.yNorm * (subHeight - 1);
          if (y < topOffset + 9 || y > topOffset + subHeight - 9) continue;
          if (drawnYs.some((prev) => Math.abs(prev - y) < minGapPx)) continue;
          drawnYs.push(y);

          g.strokeStyle = light ? 'rgba(15, 23, 42, 0.10)' : 'rgba(226, 232, 240, 0.10)';
          g.beginPath();
          g.moveTo(0, y);
          g.lineTo(plotW, y);
          g.stroke();

          g.fillStyle = light ? 'rgba(15, 23, 42, 0.72)' : 'rgba(226, 232, 240, 0.72)';
          g.fillText(tick.label, cssW - 6, y);
        }
        g.textAlign = 'left';

        // Highlight isolated frequency band boundary lines
        if (activeBandObj) {
          const maxB = Math.min(activeBandObj.maxHz, nyquist);
          const normY = (hz) => {
            if (curScale === 'linear') return 1 - (hz - 20) / (nyquist - 20);
            return 1 - (Math.log(Math.max(20, hz)) - Math.log(20)) / (Math.log(nyquist) - Math.log(20));
          };
          const yTop = topOffset + Math.max(0, normY(maxB)) * (subHeight - 1);
          const yBot = topOffset + Math.min(1, normY(activeBandObj.minHz)) * (subHeight - 1);
          g.strokeStyle = light ? 'rgba(234, 88, 12, 0.85)' : 'rgba(249, 115, 22, 0.85)';
          g.setLineDash([4, 3]);
          g.beginPath();
          g.moveTo(0, yTop);
          g.lineTo(plotW, yTop);
          g.moveTo(0, yBot);
          g.lineTo(plotW, yBot);
          g.stroke();
          g.setLineDash([]);
        }
      };

      if (curMode === 'split') {
        const mid = Math.floor(cssH / 2);
        drawTickSet(0, mid);
        drawTickSet(mid + 1, cssH - mid - 1);

        // Razor divider between Raw (top) and Cleaned (bottom)
        g.strokeStyle = light ? 'rgba(15, 23, 42, 0.25)' : 'rgba(255, 255, 255, 0.24)';
        g.beginPath();
        g.moveTo(0, mid);
        g.lineTo(cssW, mid);
        g.stroke();

        // Inline lane tags
        g.font = 'bold 10px ui-sans-serif, system-ui, sans-serif';
        g.fillStyle = light ? 'rgba(255,255,255,0.85)' : 'rgba(10,14,22,0.78)';
        g.fillRect(6, 6, 72, 16);
        g.fillRect(6, mid + 7, 88, 16);
        g.fillStyle = light ? '#334155' : '#cbd5e1';
        g.fillText('RAW INPUT', 11, 14);
        g.fillStyle = light ? '#c2410c' : '#fb923c';
        g.fillText('CLEANED OUT', 11, mid + 15);
      } else {
        drawTickSet(0, cssH);
      }

      if (sourceType === 'idle') {
        g.font = '600 12px ui-sans-serif, system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillStyle = light ? 'rgba(15, 23, 42, 0.55)' : 'rgba(226, 232, 240, 0.52)';
        g.fillText('Click "Run Signal Bench" or "Start Auto Studio" to stream real-time spectrogram', plotW / 2, cssH / 2);
      }
      g.restore();
    };

    const renderFrame = (now) => {
      if (document.visibilityState !== 'visible' || document.documentElement.getAttribute('data-visual-sleep') === 'true') {
        rafId = 0;
        return;
      }
      if (now - lastDrawMs < 40) { // ~25 FPS smooth low-overhead waterfall
        rafId = requestAnimationFrame(renderFrame);
        return;
      }
      lastDrawMs = now;

      const { mode: curMode, scale: curScale, isolatedBand: curBand, frozen: isFrozen, bypassAll: isBypass, isLight: light, isActive: micLive, benchRunning: benchLive } = liveRefs.current;
      const { cssW, cssH, dpr } = ensureSizes();
      const sctx = scrollCanvas.getContext('2d');
      const g = canvas.getContext('2d');
      if (!sctx || !g) return;

      const hostSpec = micLive && useDedicatedHost ? hostSpectrogramRef?.current : null;
      const rawAn = micLive && !useDedicatedHost ? rawAnalyserRef.current : (benchLive ? benchRawAnRef.current : null);
      const cleanAn = micLive && !useDedicatedHost ? cleanAnalyserRef.current : (benchLive ? benchCleanAnRef.current : null);
      const hasHostFloat = Boolean(hostSpec?.rawFloatBins?.length && hostSpec?.cleanFloatBins?.length);
      const hasHostBytes = Boolean(hostSpec?.rawBins?.length && hostSpec?.cleanBins?.length);
      const hasHostBins = hasHostFloat || hasHostBytes;
      const sourceType = micLive ? 'mic' : benchLive ? 'bench' : 'idle';
      const sampleRate = hasHostBins
        ? (hostSpec.sampleRate || 48000)
        : micLive
          ? (rawAn?.context?.sampleRate || 48000)
          : (benchCtxRef.current?.sampleRate || 48000);

      if ((hasHostBins || (rawAn && cleanAn)) && !isFrozen) {
        let isFloatMode = false;
        if (hasHostFloat) {
          isFloatMode = true;
          const binCount = hostSpec.rawFloatBins.length;
          if (!(rawBins instanceof Float32Array) || rawBins.length !== binCount) rawBins = new Float32Array(binCount);
          if (!(cleanBins instanceof Float32Array) || cleanBins.length !== binCount) cleanBins = new Float32Array(binCount);
          rawBins.set(hostSpec.rawFloatBins);
          if (isBypass || hostSpec.bypassAll) cleanBins.set(rawBins);
          else cleanBins.set(hostSpec.cleanFloatBins);
        } else if (hasHostBytes) {
          const binCount = hostSpec.rawBins.length;
          if (!(rawBins instanceof Uint8Array) || rawBins.length !== binCount) rawBins = new Uint8Array(binCount);
          if (!(cleanBins instanceof Uint8Array) || cleanBins.length !== binCount) cleanBins = new Uint8Array(binCount);
          rawBins.set(hostSpec.rawBins);
          if (isBypass || hostSpec.bypassAll) cleanBins.set(rawBins);
          else cleanBins.set(hostSpec.cleanBins);
        } else {
          isFloatMode = typeof rawAn.getFloatFrequencyData === 'function';
          const binCount = rawAn.frequencyBinCount;
          if (isFloatMode) {
            if (!(rawBins instanceof Float32Array) || rawBins.length !== binCount) rawBins = new Float32Array(binCount);
            if (!(cleanBins instanceof Float32Array) || cleanBins.length !== binCount) cleanBins = new Float32Array(binCount);
            rawAn.getFloatFrequencyData(rawBins);
            if (isBypass) cleanBins.set(rawBins);
            else cleanAn.getFloatFrequencyData(cleanBins);
          } else {
            if (!(rawBins instanceof Uint8Array) || rawBins.length !== binCount) rawBins = new Uint8Array(binCount);
            if (!(cleanBins instanceof Uint8Array) || cleanBins.length !== binCount) cleanBins = new Uint8Array(binCount);
            rawAn.getByteFrequencyData(rawBins);
            if (isBypass) cleanBins.set(rawBins);
            else cleanAn.getByteFrequencyData(cleanBins);
          }
        }
        const sampleBin = isFloatMode ? sampleFloatSpectrumAtFrequency : sampleSpectrumAtFrequency;

        const axisW = 50;
        const plotW = Math.max(100, cssW - axisW);
        const step = 4;
        sctx.drawImage(scrollCanvas, -step, 0);

        if (!colImage || colImage.width !== step || colImage.height !== cssH) {
          colImage = sctx.createImageData(step, cssH);
        }
        const data = colImage.data;
        const activeBandObj = SPECTROGRAM_BANDS.find((b) => b.id === curBand) || null;
        const nyquist = Math.max(1000, sampleRate / 2);

        const paintPixelRow = (y, energy, colorMode, muted) => {
          const [r, gr, bl, al] = mapEnergyToRgba(energy, colorMode, muted, light);
          const rowBase = y * step * 4;
          for (let px = 0; px < step; px += 1) {
            const idx = rowBase + px * 4;
            data[idx] = r;
            data[idx + 1] = gr;
            data[idx + 2] = bl;
            data[idx + 3] = al;
          }
        };

        if (curMode === 'split') {
          const mid = Math.floor(cssH / 2);
          for (let y = 0; y < mid; y += 1) {
            const f = rowToFrequency(y, mid, curScale, 20, nyquist);
            const muted = Boolean(activeBandObj && (f < activeBandObj.minHz || f > activeBandObj.maxHz));
            const rawVal = sampleBin(rawBins, f, sampleRate);
            paintPixelRow(y, rawVal, 'raw', muted);
          }
          const lowerH = cssH - mid;
          for (let dy = 0; dy < lowerH; dy += 1) {
            const f = rowToFrequency(dy, lowerH, curScale, 20, nyquist);
            const muted = Boolean(activeBandObj && (f < activeBandObj.minHz || f > activeBandObj.maxHz));
            const cleanVal = sampleBin(cleanBins, f, sampleRate);
            paintPixelRow(mid + dy, cleanVal, 'clean', muted);
          }
        } else {
          for (let y = 0; y < cssH; y += 1) {
            const f = rowToFrequency(y, cssH, curScale, 20, nyquist);
            const muted = Boolean(activeBandObj && (f < activeBandObj.minHz || f > activeBandObj.maxHz));
            const rawVal = sampleBin(rawBins, f, sampleRate);
            const cleanVal = sampleBin(cleanBins, f, sampleRate);
            let energy = cleanVal;
            if (curMode === 'raw') energy = rawVal;
            else if (curMode === 'delta') energy = Math.max(0, Math.min(1, (rawVal - cleanVal) * 2.1));
            paintPixelRow(y, energy, curMode, muted);
          }
        }

        sctx.putImageData(colImage, plotW - step, 0);

        if (now - lastMetricMs >= 160) {
          lastMetricMs = now;
          const next = computeBandIsolationMetrics(rawBins, cleanBins, sampleRate);
          // Smooth peak-hold (~2.2s decay) so pausing between sentences doesn't flash 0.0 dB
          const ph = peakHoldRef.current;
          const decayDb = (now - ph.updatedAt > 2200) ? 1.2 : 0.35;
          ph.updatedAt = next.overallSuppressionDb >= ph.overallDb ? now : ph.updatedAt;
          ph.overallDb = next.overallSuppressionDb >= ph.overallDb
            ? next.overallSuppressionDb
            : Math.max(next.overallSuppressionDb, Math.round((ph.overallDb - decayDb) * 10) / 10);
          ph.noiseDb = next.noiseOnlySuppressionDb >= ph.noiseDb
            ? next.noiseOnlySuppressionDb
            : Math.max(next.noiseOnlySuppressionDb, Math.round((ph.noiseDb - decayDb) * 10) / 10);
          next.bands = next.bands.map((b) => {
            const prevPeak = ph.bands[b.id] || 0;
            const activeAtt = b.rawDb > -82 ? b.attenuationDb : 0;
            const nextPeak = activeAtt >= prevPeak ? activeAtt : Math.max(activeAtt, Math.round((prevPeak - decayDb) * 10) / 10);
            ph.bands[b.id] = nextPeak;
            return { ...b, peakAttenuationDb: nextPeak };
          });
          next.peakOverallSuppressionDb = ph.overallDb;
          next.peakNoiseSuppressionDb = ph.noiseDb;
          setBandMetrics(next);
        }
      }

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.drawImage(scrollCanvas, 0, 0, cssW, cssH);
      drawOverlay(g, cssW, cssH, sampleRate, curMode, curScale, curBand, light, sourceType);

      // Idle spectrogram renders once and stops spinning rAF until source starts
      if (sourceType !== 'idle' && document.visibilityState === 'visible' && document.documentElement.getAttribute('data-visual-sleep') !== 'true') {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        rafId = 0;
      }
    };

    const syncLoop = () => {
      if (document.visibilityState === 'visible' && document.documentElement.getAttribute('data-visual-sleep') !== 'true') {
        if (!rafId) rafId = requestAnimationFrame(renderFrame);
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    syncLoop();
    document.addEventListener('visibilitychange', syncLoop);
    const mo = new MutationObserver(syncLoop);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-visual-sleep'] });
    return () => {
      document.removeEventListener('visibilitychange', syncLoop);
      mo.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [rawAnalyserRef, cleanAnalyserRef, hostSpectrogramRef, activeSource, useDedicatedHost]);

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    let subY = relY;
    let subH = rect.height;
    let lane = mode;
    if (mode === 'split') {
      const mid = rect.height / 2;
      if (relY < mid) {
        subY = relY;
        subH = mid;
        lane = 'Raw';
      } else {
        subY = relY - mid;
        subH = rect.height - mid;
        lane = 'Cleaned';
      }
    }
    const freqHz = rowToFrequency(subY, subH, scale, 20, effectiveSampleRate / 2);
    const band = findBandForFrequency(freqHz, effectiveSampleRate);
    setHoverInfo({ freqHz, band, lane });
  };

  const activeBandMetric = isolatedBand === 'all'
    ? null
    : bandMetrics.bands.find((b) => b.id === isolatedBand);

  return (
    <section
      role="region"
      aria-label="Live audio spectrogram test bench"
      data-testid="spectrogram-test-bench"
      data-source={activeSource}
      data-mode={mode}
      data-band={isolatedBand}
      data-frozen={frozen ? 'true' : 'false'}
      className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <AudioLines className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
            <h3 className="text-[13.5px] font-bold">Live Spectrogram Test Bench</h3>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold whitespace-nowrap ${
                activeSource === 'mic'
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                  : activeSource === 'bench'
                    ? 'border-[var(--th-accent)]/45 text-[var(--th-accent)]'
                    : isLight
                      ? 'bg-slate-100 border-slate-300 text-slate-600'
                      : 'bg-white/[0.05] border-white/10 text-slate-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  activeSource === 'mic'
                    ? 'bg-emerald-400'
                    : activeSource === 'bench'
                      ? 'bg-[var(--th-accent)]'
                      : 'bg-slate-400'
                }`}
                aria-hidden="true"
              />
              {activeSource === 'mic'
                ? `Live Mic · ${gpuComputeTelemetry.engineLabel}`
                : activeSource === 'bench'
                  ? 'Test Signal · Local Only'
                  : 'Idle'}
            </span>
          </div>
          <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            Inspect real-time frequency energy, noise removal delta, and band isolation across rumble, vocal core, presence, and hiss.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isActive && (
            <>
              <label htmlFor="bench-noise-profile" className="sr-only">Test bench signal profile</label>
              <select
                id="bench-noise-profile"
                value={benchProfileId}
                onChange={(e) => setBenchProfileId(e.target.value)}
                className={`px-2 py-1.5 rounded-lg border text-[11.5px] cursor-pointer focus:outline-none focus:border-[var(--th-accent)] ${wellCls}`}
                style={{ color: isLight ? '#0f172a' : '#f1f5f9' }}
              >
                {BENCH_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </>
          )}

          {benchRunning && !isActive && (
            <button
              type="button"
              onClick={() => setBenchMonitor((v) => !v)}
              aria-pressed={benchMonitor}
              title="Audition isolated frequency band through speakers/headphones"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium cursor-pointer ${
                benchMonitor ? 'border-[var(--th-accent)]/50 text-[var(--th-accent)]' : btnCls
              }`}
            >
              {benchMonitor ? <Volume2 className="w-3.5 h-3.5" aria-hidden="true" /> : <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />}
              {benchMonitor ? 'Monitor On' : 'Monitor'}
            </button>
          )}

          {!isActive && (
            <button
              type="button"
              onClick={benchRunning ? stopBench : startBench}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                benchRunning
                  ? (isLight ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-red-500 text-white hover:bg-red-600')
                  : 'bg-[var(--th-accent)] text-slate-950 hover:opacity-95'
              }`}
            >
              {benchRunning ? <Square className="w-3 h-3 fill-current" aria-hidden="true" /> : <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />}
              {benchRunning ? 'Stop Bench' : 'Run Signal Bench'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setFrozen((v) => !v)}
            aria-pressed={frozen}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer ${
              frozen ? 'bg-amber-500/20 border-amber-400/45 text-amber-300' : btnCls
            }`}
          >
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            {frozen ? 'Frozen' : 'Freeze'}
          </button>

          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear spectrogram history"
            title="Clear spectrogram"
            className={`p-1.5 rounded-lg border cursor-pointer ${btnCls}`}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Controls Toolbar: View Mode + Frequency Scale + Band Isolation */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className={`inline-flex p-0.5 rounded-lg border gap-0.5 ${wellCls}`} role="group" aria-label="Spectrogram view mode">
            {SPECTROGRAM_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={mode === m.id}
                onClick={() => setMode(m.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  mode === m.id ? 'bg-[var(--th-accent)] text-slate-950 font-semibold' : ''
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className={`inline-flex p-0.5 rounded-lg border gap-0.5 ${wellCls}`} role="group" aria-label="Frequency axis scale">
            {SPECTROGRAM_SCALES.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={scale === s.id}
                onClick={() => setScale(s.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  scale === s.id ? 'bg-[var(--th-accent)] text-slate-950 font-semibold' : ''
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Frequency band isolation">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold mr-1" style={{ color: 'var(--text-muted)' }}>
            <Filter className="w-3 h-3" aria-hidden="true" />
            Isolate:
          </span>
          <button
            type="button"
            aria-pressed={isolatedBand === 'all'}
            onClick={() => setIsolatedBand('all')}
            className={`px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
              isolatedBand === 'all' ? 'border-[var(--th-accent)] text-[var(--th-accent)]' : btnCls
            }`}
          >
            All Bands
          </button>
          {SPECTROGRAM_BANDS.map((band) => {
            const selected = isolatedBand === band.id;
            return (
              <button
                key={band.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setIsolatedBand(selected ? 'all' : band.id)}
                title={`${band.label} (${band.rangeText}) — ${band.purpose}`}
                className={`px-2 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  selected ? 'border-[var(--th-accent)] text-[var(--th-accent)]' : btnCls
                }`}
              >
                {band.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Telemetry Summary Strip + Hover Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            <span style={{ color: 'var(--text-muted)' }}>Noise Cut: </span>
            <strong className={(bandMetrics.noiseOnlySuppressionDb ?? bandMetrics.overallSuppressionDb) >= 3 ? 'text-emerald-400' : ''}>
              {(() => {
                const v = bandMetrics.peakNoiseSuppressionDb ?? bandMetrics.noiseOnlySuppressionDb ?? bandMetrics.overallSuppressionDb;
                return v > 0 ? `-${v.toFixed(1)} dB` : '0.0 dB';
              })()}
            </strong>
          </span>
          {activeSource === 'mic' && workletStats?.aecActive && (
            <span>
              <span style={{ color: 'var(--text-muted)' }}>Echo Cut: </span>
              <strong className={workletStats.aecEchoCutDb < -1 ? 'text-emerald-400' : ''}>
                {workletStats.aecEchoCutDb < -0.5 ? `${workletStats.aecEchoCutDb.toFixed(1)} dB` : '0.0 dB'}
              </strong>
            </span>
          )}
          <span>
            <span style={{ color: 'var(--text-muted)' }}>Active Δ: </span>
            <strong className={bandMetrics.overallSuppressionDb >= 3 ? 'text-emerald-400' : ''}>
              {(() => {
                const v = bandMetrics.peakOverallSuppressionDb ?? bandMetrics.overallSuppressionDb;
                return v > 0 ? `-${v.toFixed(1)} dB` : '0.0 dB';
              })()}
            </strong>
          </span>
          <span>
            <span style={{ color: 'var(--text-muted)' }}>Vocal Retained: </span>
            <strong className={bandMetrics.vocalPreservationPct >= 75 ? 'text-emerald-400' : 'text-amber-400'}>
              {bandMetrics.vocalPreservationPct}%
            </strong>
          </span>
          <span>
            <span style={{ color: 'var(--text-muted)' }}>Sample Rate: </span>
            <strong>{(effectiveSampleRate / 1000).toFixed(0)} kHz</strong>
          </span>
          {activeBandMetric && (
            <span className="text-[var(--th-accent)]">
              Focus: {activeBandMetric.label} ({activeBandMetric.rangeText}) · Δ {formatDbReadout(activeBandMetric.deltaDb, true)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {hoverInfo && (
            <span style={{ color: 'var(--text-muted)' }}>
              {hoverInfo.lane} · <strong className={isLight ? 'text-slate-900' : 'text-slate-100'}>{formatFrequency(hoverInfo.freqHz)}</strong> ({hoverInfo.band.shortLabel})
            </span>
          )}
          {mode === 'split' ? (
            <span className="hidden sm:inline-flex items-center gap-2.5" style={{ color: 'var(--text-muted)' }}>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2 rounded-sm inline-block" style={{ background: '#5b8ec9' }} aria-hidden="true" />
                Raw
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2 rounded-sm inline-block" style={{ background: '#f99e1c' }} aria-hidden="true" />
                Cleaned
              </span>
            </span>
          ) : (
            <span className="hidden sm:inline-flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <span>-90 dB</span>
              <span
                className="w-16 h-2 rounded-full inline-block border border-white/10"
                style={{
                  background: mode === 'delta'
                    ? 'linear-gradient(90deg, #0a0e16 0%, #1ab788 42%, #f4a722 76%, #ff4e44 100%)'
                    : mode === 'raw'
                      ? 'linear-gradient(90deg, #0a0e16 0%, #4877aa 55%, #f0f4f8 100%)'
                      : 'linear-gradient(90deg, #0a0e16 0%, #9a503c 44%, #f99e1c 78%, #fff2d6 100%)'
                }}
                aria-hidden="true"
              />
              <span>0 dB</span>
            </span>
          )}
        </div>
      </div>

      {/* Main Waterfall Spectrogram Canvas */}
      <div
        className={`relative rounded-xl border overflow-hidden ${isLight ? 'bg-[#f4f6fa] border-slate-300' : 'bg-[#0a0e16] border-white/[0.1]'}`}
      >
        <canvas
          ref={canvasRef}
          data-testid="spectrogram-canvas"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverInfo(null)}
          className="w-full h-[224px] block cursor-crosshair"
          aria-label={`Live audio spectrogram waterfall showing ${mode} view on ${scale} frequency scale`}
        />
      </div>

      {/* 4-Band Isolation Meter Strip (click any card to isolate) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
        {bandMetrics.bands.map((band) => {
          const selected = isolatedBand === band.id;
          return (
            <button
              key={band.id}
              type="button"
              onClick={() => setIsolatedBand(selected ? 'all' : band.id)}
              aria-pressed={selected}
              className={`rounded-xl border p-2.5 text-left space-y-1.5 cursor-pointer transition-colors ${
                selected
                  ? 'border-[var(--th-accent)]'
                  : wellCls
              }`}
              style={selected ? { backgroundColor: 'color-mix(in srgb, var(--th-accent) 9%, transparent)' } : undefined}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[12px] font-bold truncate">{band.label}</div>
                  <div className="text-[10.5px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    {band.rangeText}
                  </div>
                </div>
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${bandStatusBadge(band.status, isLight)}`}>
                  {bandStatusLabel(band.status)}
                </span>
              </div>

              <div className="space-y-1 text-[10.5px] font-mono tabular-nums">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Raw {formatDbReadout(band.rawDb)}</span>
                  <span className={(band.peakAttenuationDb ?? band.attenuationDb) >= 3 && band.role === 'suppress' ? 'text-emerald-400 font-semibold' : ''}>
                    Δ {formatDbReadout(band.deltaDb, true)}
                    {(band.peakAttenuationDb || 0) >= 2 && (
                      <span style={{ color: 'var(--text-muted)' }}> · pk -{band.peakAttenuationDb.toFixed(0)}</span>
                    )}
                  </span>
                </div>
                <div className="space-y-0.5">
                  <div className={`h-1 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
                    <div
                      className="h-full bg-slate-400 transition-transform duration-100 origin-left"
                      style={{ transform: `scaleX(${Math.max(0, Math.min(1, band.rawNorm))})` }}
                    />
                  </div>
                  <div className={`h-1 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
                    <div
                      className="h-full bg-[var(--th-accent)] transition-transform duration-100 origin-left"
                      style={{ transform: `scaleX(${Math.max(0, Math.min(1, band.cleanNorm))})` }}
                    />
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
