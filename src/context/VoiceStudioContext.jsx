import { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  VOICE_PREFS_STORAGE_KEY,
  CUSTOM_PRESETS_STORAGE_KEY,
  VOICE_PRESETS,
  VOICE_FOCUS_MODES,
  PODCAST_MASTERING_PROFILE,
  RING_BUFFER_PROFILES,
  LEAK_SHIELD_PRESETS,
  DEFAULT_VOICE_PREFS,
  sanitizeVoicePrefs,
  sanitizeCustomPresets,
  sanitizePresetName,
  createCustomPreset,
  exportPresetsJson,
  parseImportedPresetsJson,
  matchReconnectMic,
  checkSampleRateMismatch,
  isVirtualCableLabel,
  isValidMonitorOutputLabel,
  dbToGain,
  rmsToDb,
  computeGateTargetGain,
  resolveProcessingEngine,
  computeTwoStepCalibration
} from '../utils/voiceDspMath.mjs';
import {
  evaluateRingBufferHealth,
  buildSuppressorFallbackChain
} from '../utils/suppressorEngine.mjs';
import {
  resolveAutoVoiceRoute,
  detectDigitalLeakRisks,
  pickPreferredBridgeOutput,
  getCleanMonitorOutputs,
  getDiscordPairForBridgeOutput,
  isValidVirtualBridgeOutputLabel,
  isVirtualLoopbackMicLabel,
  stripChromiumDevicePrefix,
  sortInputDevicesByPriority,
  classifyInputMicVendor,
  resolveAutoPickVendorMic,
  computeAutoStudioStages,
  validateDiscordVoiceReadiness,
  computeGpuComputeTelemetry,
  VOICEMEETER_CATALOG_ID,
  VOICEMEETER_WINGET_ID,
  VB_CABLE_OFFICIAL_URL
} from '../utils/webGpuVoiceEngine.mjs';
import {
  detectMainsHumFrequencies,
  computeLoudnessMatchGains,
  encodeMonoWavPcm16,
  bytesToFloat32Array,
  concatFloat32Chunks,
  diagnoseVoicemeeterAndBridge,
  buildRedactedSupportBundle
} from '../utils/voiceAudioDiagnostics.mjs';
import {
  MIC_PROFILES_STORAGE_KEY,
  buildPerMicKey,
  loadPerMicProfilesMap,
  savePerMicProfileEntry
} from '../utils/perMicProfiles.mjs';

const DISCORD_CONFIRMED_MIC_KEY = 'sn_discord_confirmed_mic_v1';

function loadConfirmedDiscordMic() {
  try {
    return String(window.localStorage?.getItem(DISCORD_CONFIRMED_MIC_KEY) || '').slice(0, 160);
  } catch {
    return '';
  }
}

const VoiceStudioContext = createContext(null);

function loadStoredPrefs() {
  try {
    const raw = window.localStorage?.getItem(VOICE_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VOICE_PREFS };
    return sanitizeVoicePrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_VOICE_PREFS };
  }
}

function saveStoredPrefs(prefs) {
  try {
    window.localStorage?.setItem(VOICE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {}
}

function loadCustomPresets() {
  try {
    const raw = window.localStorage?.getItem(CUSTOM_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeCustomPresets(JSON.parse(raw));
  } catch {
    return [];
  }
}

function saveCustomPresets(list) {
  try {
    window.localStorage?.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

export function VoiceStudioProvider({ children, onLog }) {
  const [prefs, setPrefs] = useState(loadStoredPrefs);
  const [customPresets, setCustomPresets] = useState(loadCustomPresets);
  const [audioStatus, setAudioStatus] = useState(null);
  const [inputDevices, setInputDevices] = useState([]);
  const [outputDevices, setOutputDevices] = useState([]);

  // Session & bridge status
  const [isActive, setIsActive] = useState(false);
  const [muted, setMuted] = useState(false);
  const [bypassAll, setBypassAll] = useState(false);
  const [reconnectState, setReconnectState] = useState('idle'); // 'idle' | 'waiting' | 'reconnecting'
  const [listenMode, setListenModeRaw] = useState('off'); // 'off' | 'raw' | 'clean'
  const [monitorStatus, setMonitorStatus] = useState('idle'); // 'idle' | 'active' | 'blocked' | 'error'
  const [monitorNote, setMonitorNote] = useState('');
  const [bridgeStatus, setBridgeStatus] = useState('idle'); // 'idle' | 'active' | 'unsupported' | 'error'
  const [bridgeNote, setBridgeNote] = useState('');
  const [rnnoiseReady, setRnnoiseReady] = useState(false);
  const [rnnoiseLoadNote, setRnnoiseLoadNote] = useState('');
  const [gpuProbe] = useState(null);
  const [bridgeInstallState, setBridgeInstallState] = useState('idle'); // 'idle' | 'installing' | 'rescanning' | 'ready' | 'error'
  const [bridgeInstallPct, setBridgeInstallPct] = useState(0);
  const [bridgeInstallNote, setBridgeInstallNote] = useState('');
  const [bridgeLoopbackState, setBridgeLoopbackState] = useState('idle'); // 'idle' | 'testing' | 'pass' | 'fail' | 'missing'
  const [bridgeLoopbackResult, setBridgeLoopbackResult] = useState(null);
  const [discordScan, setDiscordScan] = useState(null);
  const [validatingDiscord, setValidatingDiscord] = useState(false);
  const [discordValidatedAt, setDiscordValidatedAt] = useState(null);
  const [confirmedDiscordMic, setConfirmedDiscordMic] = useState(loadConfirmedDiscordMic);
  const [systemGpuUsage, setSystemGpuUsage] = useState(null);
  const [workletStats, setWorkletStats] = useState(null);
  const [humDetectedHz, setHumDetectedHz] = useState([]);
  const [loudnessMatch, setLoudnessMatch] = useState(null);
  const [captureInfo, setCaptureInfo] = useState(null); // { durationSec, rawPeakDb, isSilent, sampleCount }
  const [sampleFormat, setSampleFormat] = useState('none'); // 'none' | 'wav' | 'webm'
  const [hostWavePreview, setHostWavePreview] = useState(null); // { raw: number[], clean: number[] }
  const [micProfiles, setMicProfiles] = useState(() => loadPerMicProfilesMap(typeof window !== 'undefined' ? window.localStorage : null));
  const [renderDevices, setRenderDevices] = useState([]);
  const [aecStatus, setAecStatus] = useState({
    ok: false,
    active: false,
    starting: false,
    deviceName: '',
    commDeviceName: '',
    dualCapture: false,
    sampleRate: 0,
    eventDriven: false,
    error: ''
  });
  const [recalledMicLabel, setRecalledMicLabel] = useState('');
  const [resourceUsage, setResourceUsage] = useState(null);
  const [lastExportPath, setLastExportPath] = useState('');
  const [exportingKind, setExportingKind] = useState('');
  const [staleDeviceNotice, setStaleDeviceNotice] = useState('');
  const [appVersion, setAppVersion] = useState('');
  const lastAecEndpointKeyRef = useRef('');

  // Throttled live meters (~12 Hz)
  const [inputDb, setInputDb] = useState(-90);
  const [outputDb, setOutputDb] = useState(-90);
  const [gateOpen, setGateOpen] = useState(false);
  const [vadScore, setVadScore] = useState(0);
  const [liveRateHz, setLiveRateHz] = useState(null);
  const [trackRateHz, setTrackRateHz] = useState(null);
  const [liveTrackLabel, setLiveTrackLabel] = useState('');
  const [liveLatencyMs, setLiveLatencyMs] = useState(null);

  // User feedback & modals
  const [statusNote, setStatusNote] = useState('');
  const [errorNote, setErrorNote] = useState('');
  const [micPermissionDenied, setMicPermissionDenied] = useState(false);
  const [sampleRateDismissedKey, setSampleRateDismissedKey] = useState('');
  const [wizardOpen, setWizardOpen] = useState(false);

  // 2-step calibration state
  const [calibStep, setCalibStep] = useState('idle'); // 'idle' | 'quiet' | 'speech' | 'done'
  const [calibSecondsLeft, setCalibSecondsLeft] = useState(0);
  const [calibration, setCalibration] = useState(null);
  const [recalibrateHint, setRecalibrateHint] = useState(false);

  // Side-by-side 5s raw vs cleaned recording
  const [recording, setRecording] = useState(false);
  const [recordSecondsLeft, setRecordSecondsLeft] = useState(0);
  const [rawSampleUrl, setRawSampleUrl] = useState('');
  const [cleanSampleUrl, setCleanSampleUrl] = useState('');
  const [hasClearedSampleUndo, setHasClearedSampleUndo] = useState(false);
  const [lastPrefUndo, setLastPrefUndo] = useState(null); // { label, previous, count, at }
  const leakProbePendingRef = useRef(null); // { resolve, timer }

  // Persistent refs for real-time audio graph (zero React re-renders inside audio callback)
  const ctxRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(0);
  const bridgeAudioRef = useRef(null);
  const bridgeDestRef = useRef(null);
  const monitorAudioRef = useRef(null);
  const monitorDestRef = useRef(null);
  const rawRecDestRef = useRef(null);
  const rawAnalyserRef = useRef(null);
  const cleanAnalyserRef = useRef(null);
  const inputGainRef = useRef(null);
  const hpNodeRef = useRef(null);
  const hum50Ref = useRef(null);
  const hum60Ref = useRef(null);
  const hum120Ref = useRef(null);
  const mudCutRef = useRef(null);
  const rnnoiseNodeRef = useRef(null);
  const eqLowRef = useRef(null);
  const eqMidRef = useRef(null);
  const eqHighRef = useRef(null);
  const deEsserRef = useRef(null);
  const gateGainRef = useRef(null);
  const limiterRef = useRef(null);
  const muteGainRef = useRef(null);
  const cleanMonitorGainRef = useRef(null);
  const rawMonitorGainRef = useRef(null);
  const gateStateRef = useRef(false);
  const vadRef = useRef(0);
  const rawRecRef = useRef(null);
  const cleanRecRef = useRef(null);
  const rawCaptureNodeRef = useRef(null);
  const cleanCaptureNodeRef = useRef(null);
  const captureChunksRef = useRef({ purpose: 'ab', raw: [], clean: [], doneCount: 0, sampleRate: 48000, active: false });
  const humDetectRef = useRef({ ticks: 0, hits: { 50: 0, 60: 0, 120: 0 }, misses: { 50: 0, 60: 0, 120: 0 }, active: { 50: false, 60: false, 120: false } });
  const lastRecalledMicRef = useRef('');
  const recallingMicRef = useRef(false);
  const rawSampleUrlRef = useRef('');
  const cleanSampleUrlRef = useRef('');
  const rawWavBufRef = useRef(null);
  const cleanWavBufRef = useRef(null);
  const clearedSampleUndoRef = useRef(null);
  const revokeClearedSampleUndo = useCallback(() => {
    const held = clearedSampleUndoRef.current;
    if (held) {
      if (held.rawSampleUrl) URL.revokeObjectURL(held.rawSampleUrl);
      if (held.cleanSampleUrl) URL.revokeObjectURL(held.cleanSampleUrl);
      clearedSampleUndoRef.current = null;
    }
    setHasClearedSampleUndo(false);
  }, []);
  const hostSpectrogramRef = useRef({ rawBins: null, cleanBins: null, rawFloatBins: null, cleanFloatBins: null, sampleRate: 48000, bypassAll: false, updatedAt: 0 });
  const useDedicatedHost = typeof navigator !== 'undefined'
    && /Electron/i.test(navigator.userAgent || '')
    && typeof window !== 'undefined'
    && Boolean(window.electronAPI?.sendAudioHostCommand && window.electronAPI?.onAudioHostEvent);
  const calibTimerRef = useRef(0);
  const calibDataRef = useRef({ phase: 'idle', quiet: [], speech: [] });
  const recTimerRef = useRef(0);
  const recFailSafeTimerRef = useRef(0);
  const recCountdownRef = useRef(0);
  const onLogRef = useRef(onLog);
  const wasmBytesRef = useRef(null);
  const manualStopRef = useRef(false);
  const reconnectTargetRef = useRef({ active: false, deviceId: '', deviceLabel: '' });
  const reconnectingRef = useRef(false);
  const startSessionRef = useRef(null);
  const teardownAudioGraphRef = useRef(null);
  const autoStartedRef = useRef(false);
  const lastCalibMicRef = useRef('');
  const seenVendorMicIdsRef = useRef(new Set());
  const liveIsActiveRef = useRef(false);
  const deviceSettleTimerRef = useRef(0);
  liveIsActiveRef.current = isActive;

  useEffect(() => {
    onLogRef.current = onLog;
  }, [onLog]);

  useEffect(() => {
    rawSampleUrlRef.current = rawSampleUrl;
  }, [rawSampleUrl]);

  useEffect(() => {
    cleanSampleUrlRef.current = cleanSampleUrl;
  }, [cleanSampleUrl]);

  // Persist prefs, custom presets & per-mic profiles
  useEffect(() => {
    saveStoredPrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    try {
      window.localStorage?.setItem(MIC_PROFILES_STORAGE_KEY, JSON.stringify(micProfiles));
    } catch {}
  }, [micProfiles]);

  const activeMicKey = useMemo(
    () => buildPerMicKey(prefs.selectedDeviceId, prefs.selectedDeviceLabel),
    [prefs.selectedDeviceId, prefs.selectedDeviceLabel]
  );

  // Per-Mic Auto-Recall: restore saved gain/engine/DSP/AEC settings when switching physical mics
  useEffect(() => {
    if (!prefs.perMicAutoRecall || !activeMicKey || activeMicKey === 'default') return;
    if (lastRecalledMicRef.current === activeMicKey) return;
    lastRecalledMicRef.current = activeMicKey;
    const saved = micProfiles[activeMicKey];
    if (!saved) {
      setRecalledMicLabel('');
      return;
    }
    recallingMicRef.current = true;
    setRecalledMicLabel(saved.label || prefs.selectedDeviceLabel || '');
    setPrefs((prev) => sanitizeVoicePrefs({
      ...prev,
      inputGainDb: saved.inputGainDb,
      engineMode: saved.engineMode,
      voiceFocusMode: saved.voiceFocusMode,
      gateThresholdDb: saved.gateThresholdDb ?? prev.gateThresholdDb,
      gateFloorDb: saved.gateFloorDb ?? prev.gateFloorDb,
      highPassHz: saved.highPassHz ?? prev.highPassHz,
      dynamicDeEsserOn: saved.dynamicDeEsserOn,
      dynamicDeEsserDb: saved.dynamicDeEsserDb,
      plosiveGuardOn: saved.plosiveGuardOn,
      deReverbStrength: saved.deReverbStrength,
      loopbackAecOn: saved.loopbackAecOn,
      loopbackAecMode: saved.loopbackAecMode,
      zeroLeakMode: saved.zeroLeakMode ?? prev.zeroLeakMode,
      zeroLeakFloorDb: saved.zeroLeakFloorDb ?? prev.zeroLeakFloorDb,
      hfLeakSuppress: saved.hfLeakSuppress ?? prev.hfLeakSuppress,
      studioNsOn: saved.studioNsOn ?? prev.studioNsOn,
      transientSuppressOn: saved.transientSuppressOn ?? prev.transientSuppressOn,
      tonalCleanerOn: saved.tonalCleanerOn ?? prev.tonalCleanerOn,
      comfortNoiseOn: saved.comfortNoiseOn ?? prev.comfortNoiseOn,
      echoCancel: saved.echoCancel ?? prev.echoCancel
    }));
    window.setTimeout(() => { recallingMicRef.current = false; }, 120);
  }, [activeMicKey, prefs.perMicAutoRecall, prefs.selectedDeviceLabel, micProfiles]);

  // Persist current mic settings automatically when user tweaks tone/gain/mode/AEC on a named mic
  useEffect(() => {
    if (!prefs.perMicAutoRecall || recallingMicRef.current || !activeMicKey || activeMicKey === 'default') return;
    if (!prefs.selectedDeviceLabel && !prefs.selectedDeviceId) return;
    setMicProfiles((prev) => savePerMicProfileEntry(prev, {
      ...(prev[activeMicKey] || {}),
      key: activeMicKey,
      label: stripChromiumDevicePrefix(prefs.selectedDeviceLabel || activeMicKey),
      inputGainDb: prefs.inputGainDb,
      engineMode: prefs.engineMode,
      voiceFocusMode: prefs.voiceFocusMode,
      gateThresholdDb: prefs.gateThresholdDb,
      gateFloorDb: prefs.gateFloorDb,
      highPassHz: prefs.highPassHz,
      dynamicDeEsserOn: prefs.dynamicDeEsserOn,
      dynamicDeEsserDb: prefs.dynamicDeEsserDb,
      plosiveGuardOn: prefs.plosiveGuardOn,
      deReverbStrength: prefs.deReverbStrength,
      loopbackAecOn: prefs.loopbackAecOn,
      loopbackAecMode: prefs.loopbackAecMode,
      zeroLeakMode: prefs.zeroLeakMode,
      zeroLeakFloorDb: prefs.zeroLeakFloorDb,
      hfLeakSuppress: prefs.hfLeakSuppress,
      studioNsOn: prefs.studioNsOn,
      transientSuppressOn: prefs.transientSuppressOn,
      tonalCleanerOn: prefs.tonalCleanerOn,
      comfortNoiseOn: prefs.comfortNoiseOn,
      echoCancel: prefs.echoCancel
    }));
  }, [
    prefs.perMicAutoRecall,
    activeMicKey,
    prefs.selectedDeviceId,
    prefs.selectedDeviceLabel,
    prefs.inputGainDb,
    prefs.engineMode,
    prefs.voiceFocusMode,
    prefs.gateThresholdDb,
    prefs.gateFloorDb,
    prefs.highPassHz,
    prefs.dynamicDeEsserOn,
    prefs.dynamicDeEsserDb,
    prefs.plosiveGuardOn,
    prefs.deReverbStrength,
    prefs.loopbackAecOn,
    prefs.loopbackAecMode,
    prefs.zeroLeakMode,
    prefs.zeroLeakFloorDb,
    prefs.hfLeakSuppress,
    prefs.studioNsOn,
    prefs.transientSuppressOn,
    prefs.tonalCleanerOn,
    prefs.comfortNoiseOn,
    prefs.echoCancel
  ]);

  const refreshRenderDevices = useCallback(async () => {
    if (!window.electronAPI?.listRenderDevices) return [];
    try {
      const res = await window.electronAPI.listRenderDevices();
      if (res?.ok && Array.isArray(res.devices)) {
        setRenderDevices(res.devices);
        return res.devices;
      }
    } catch {}
    return [];
  }, []);

  useEffect(() => {
    refreshRenderDevices();
  }, [refreshRenderDevices]);

  useEffect(() => {
    saveCustomPresets(customPresets);
  }, [customPresets]);

  const updatePrefs = useCallback((patch) => {
    setPrefs((prev) => sanitizeVoicePrefs({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }));
  }, []);

  const applyPreset = useCallback((presetOrId) => {
    const p = typeof presetOrId === 'string'
      ? (VOICE_PRESETS.find((x) => x.id === presetOrId) || customPresets.find((x) => x.id === presetOrId))
      : presetOrId;
    if (!p) return;
    updatePrefs({
      presetId: p.id,
      rnnoiseOn: typeof p.rnnoiseOn === 'boolean' ? p.rnnoiseOn : true,
      rnnoiseStrength: p.rnnoiseStrength,
      toneGuardOn: typeof p.toneGuardOn === 'boolean' ? p.toneGuardOn : prefs.toneGuardOn,
      tonePreserve: Number.isFinite(p.tonePreserve) ? p.tonePreserve : prefs.tonePreserve,
      autoLevelOn: typeof p.autoLevelOn === 'boolean' ? p.autoLevelOn : prefs.autoLevelOn,
      inputGainDb: p.inputGainDb,
      limiterOn: typeof p.limiterOn === 'boolean' ? p.limiterOn : true,
      highPassOn: typeof p.highPassOn === 'boolean' ? p.highPassOn : true,
      highPassHz: p.hpHz ?? p.highPassHz,
      eqOn: typeof p.eqOn === 'boolean' ? p.eqOn : true,
      eqLowDb: p.eqLowDb,
      eqMidDb: p.eqMidDb,
      eqHighDb: p.eqHighDb,
      deEsserOn: typeof p.deEsserOn === 'boolean' ? p.deEsserOn : true,
      deEsserDb: p.deEsserDb,
      humFilterOn: typeof p.humFilterOn === 'boolean' ? p.humFilterOn : false,
      humAutoDetect: typeof p.humAutoDetect === 'boolean' ? p.humAutoDetect : true,
      clarityRestore: Number.isFinite(p.clarityRestore) ? p.clarityRestore : 0,
      noiseGateOn: typeof p.noiseGateOn === 'boolean' ? p.noiseGateOn : true,
      gateThresholdDb: p.gateDb ?? p.gateThresholdDb
    });
  }, [updatePrefs, customPresets, prefs.toneGuardOn, prefs.tonePreserve, prefs.autoLevelOn]);

  const saveCustomPreset = useCallback((name) => {
    const created = createCustomPreset(name, liveSettingsRef.current.prefs);
    setCustomPresets((prev) => {
      const next = [...prev, created].slice(-12);
      return next;
    });
    updatePrefs({ presetId: created.id });
    setStatusNote(`Saved custom preset "${created.label}".`);
    return created;
  }, [updatePrefs]);

  const renameCustomPreset = useCallback((id, newName) => {
    const label = sanitizePresetName(newName, '');
    if (!label) return false;
    let found = false;
    setCustomPresets((prev) => prev.map((p) => {
      if (p.id !== id) return p;
      found = true;
      return { ...p, label };
    }));
    if (found) setStatusNote(`Renamed preset to "${label}".`);
    return found;
  }, []);

  const deleteCustomPreset = useCallback((id) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
    setPrefs((prev) => (prev.presetId === id ? { ...prev, presetId: 'balanced' } : prev));
    setStatusNote('Deleted custom preset.');
  }, []);

  const exportCustomPresetsJson = useCallback(() => {
    return exportPresetsJson(customPresets);
  }, [customPresets]);

  const importCustomPresetsJson = useCallback((jsonText) => {
    const res = parseImportedPresetsJson(jsonText, customPresets);
    if (!res.ok) {
      setErrorNote(res.error);
      return res;
    }
    setCustomPresets(res.presets);
    setStatusNote(`Imported ${res.addedCount} custom preset${res.addedCount === 1 ? '' : 's'}.`);
    return res;
  }, [customPresets]);

  const dismissRecalibrateHint = useCallback(() => {
    setRecalibrateHint(false);
  }, []);

  // Fetch GPU / installed audio companion status once
  const refreshAudioStatus = useCallback(async () => {
    if (!window.electronAPI?.getAudioStatus) return null;
    try {
      const res = await window.electronAPI.getAudioStatus();
      if (res && res.ok) setAudioStatus(res);
      return res;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    refreshAudioStatus();
  }, [refreshAudioStatus]);

  // Subscribe cleanly to real GPU utilization telemetry while tab is visible (zero fake values)
  useEffect(() => {
    let active = true;
    const applyStats = (stats) => {
      if (!active || document.visibilityState !== 'visible') return;
      const val = Number(stats?.gpuUsage);
      if (Number.isFinite(val) && val >= 0 && val <= 100) {
        setSystemGpuUsage(Math.round(val));
      }
    };
    window.electronAPI?.getHardwareStats?.()?.then?.(applyStats)?.catch?.(() => {});
    const unsub = window.electronAPI?.onHardwareStats?.(applyStats);
    return () => {
      active = false;
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  // Poll real Electron app.getAppMetrics() resource usage lazily (~2s) ONLY while window is visible
  useEffect(() => {
    if (!window.electronAPI?.getAudioResourceUsage) return undefined;
    let alive = true;
    const sample = async () => {
      if (!alive || document.visibilityState !== 'visible') return;
      try {
        const res = await window.electronAPI.getAudioResourceUsage();
        if (alive && res?.ok) setResourceUsage(res);
      } catch {}
    };
    sample();
    const id = window.setInterval(sample, 2000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [isActive]);

  // Listen to events from the dedicated hidden audio-only BrowserWindow (Electron desktop mode)
  useEffect(() => {
    if (!useDedicatedHost || !window.electronAPI?.onAudioHostEvent) return undefined;
    const unsub = window.electronAPI.onAudioHostEvent((ev) => {
      if (!ev || typeof ev !== 'object') return;
      if (ev.type === 'started') {
        reconnectTargetRef.current = { active: false, deviceId: '', deviceLabel: '' };
        setReconnectState('idle');
        setIsActive(true);
        setLiveRateHz(ev.liveRateHz || 48000);
        setTrackRateHz(ev.trackRateHz || null);
        setLiveTrackLabel(String(ev.trackLabel || ''));
        setLiveLatencyMs(ev.liveLatencyMs ?? null);
        setRnnoiseReady(Boolean(ev.rnnoiseReady));
        if (document.visibilityState === 'visible') {
          window.electronAPI?.sendAudioHostCommand?.({ type: 'want_meters', enabled: true })?.catch?.(() => {});
        }
        setStatusNote(`Hidden audio host active at ${Math.round((ev.liveRateHz || 48000) / 1000)} kHz — UI window can hibernate cleanly in tray.`);
      } else if (ev.type === 'stopped') {
        setIsActive(false);
        setMuted(false);
        setLiveTrackLabel('');
        setBridgeStatus('idle');
        setMonitorStatus('idle');
        setMonitorNote('');
        hostSpectrogramRef.current = { rawBins: null, cleanBins: null, rawFloatBins: null, cleanFloatBins: null, sampleRate: 48000, bypassAll: false, updatedAt: 0 };
        setInputDb(-90);
        setOutputDb(-90);
        setGateOpen(false);
        setWorkletStats(null);
        setHostWavePreview(null);
        setAecStatus({
          ok: false,
          active: false,
          starting: false,
          deviceName: '',
          commDeviceName: '',
          dualCapture: false,
          sampleRate: 0,
          eventDriven: false,
          error: ''
        });
      } else if (ev.type === 'rnnoise_ready') {
        setRnnoiseReady(Boolean(ev.ok));
      } else if (ev.type === 'aec_status') {
        const nextKey = ev.ok && ev.active
          ? `${ev.deviceName || ''}|${ev.commDeviceName || ''}`
          : '';
        if (nextKey && lastAecEndpointKeyRef.current && nextKey !== lastAecEndpointKeyRef.current) {
          window.electronAPI?.sendAudioHostCommand?.({ type: 'aec_reset_lag' })?.catch?.(() => {});
        }
        if (nextKey) lastAecEndpointKeyRef.current = nextKey;
        setAecStatus({
          ok: Boolean(ev.ok),
          active: Boolean(ev.active),
          starting: Boolean(ev.starting),
          deviceName: String(ev.deviceName || ''),
          commDeviceName: String(ev.commDeviceName || ''),
          dualCapture: Boolean(ev.dualCapture),
          sampleRate: Number(ev.sampleRate) || 0,
          eventDriven: Boolean(ev.eventDriven),
          error: ev.error || ''
        });
      } else if (ev.type === 'sample_rates') {
        if (Number(ev.liveRateHz) > 0) setLiveRateHz(Number(ev.liveRateHz));
        if (Number(ev.trackRateHz) > 0) setTrackRateHz(Number(ev.trackRateHz));
      } else if (ev.type === 'bridge_status') {
        setBridgeStatus(ev.bridgeStatus || 'idle');
        setBridgeNote(ev.bridgeNote || '');
      } else if (ev.type === 'monitor_status') {
        setMonitorStatus(ev.monitorStatus || 'idle');
        setMonitorNote(ev.monitorNote || '');
      } else if (ev.type === 'spectrogram' && (ev.rawFloatBins && ev.cleanFloatBins || ev.rawBins && ev.cleanBins)) {
        hostSpectrogramRef.current = {
          rawFloatBins: ev.rawFloatBins ? (ev.rawFloatBins instanceof Float32Array ? ev.rawFloatBins : new Float32Array(ev.rawFloatBins)) : null,
          cleanFloatBins: ev.cleanFloatBins ? (ev.cleanFloatBins instanceof Float32Array ? ev.cleanFloatBins : new Float32Array(ev.cleanFloatBins)) : null,
          rawBins: ev.rawBins ? (ev.rawBins instanceof Uint8Array ? ev.rawBins : new Uint8Array(ev.rawBins)) : null,
          cleanBins: ev.cleanBins ? (ev.cleanBins instanceof Uint8Array ? ev.cleanBins : new Uint8Array(ev.cleanBins)) : null,
          sampleRate: Number(ev.sampleRate) || 48000,
          bypassAll: Boolean(ev.bypassAll),
          updatedAt: Date.now()
        };
      } else if (ev.type === 'hum_detected' && Array.isArray(ev.hz)) {
        setHumDetectedHz(ev.hz);
      } else if (ev.type === 'meters') {
        const parsedInDb = Number(ev.inputDb);
        const rawDbVal = Number.isFinite(parsedInDb) ? parsedInDb : -90;
        if (calibDataRef.current.phase === 'quiet') {
          calibDataRef.current.quiet.push(rawDbVal);
        } else if (calibDataRef.current.phase === 'speech') {
          calibDataRef.current.speech.push(rawDbVal);
        }
        if (document.visibilityState === 'visible') {
          setInputDb(rawDbVal);
          setOutputDb(Number(ev.outputDb) || -90);
          setVadScore(Number(ev.vadScore) || 0);
          setGateOpen(Boolean(ev.gateOpen));
          if (Number(ev.liveRateHz) > 0) setLiveRateHz(Number(ev.liveRateHz));
          if (Number(ev.trackRateHz) > 0) setTrackRateHz(Number(ev.trackRateHz));
          if (Array.isArray(ev.wavePreview)) {
            setHostWavePreview({
              raw: Array.isArray(ev.rawWavePreview) ? ev.rawWavePreview : ev.wavePreview,
              clean: ev.wavePreview
            });
          }
          if (ev.workletStats) setWorkletStats(ev.workletStats);
        }
      } else if (ev.type === 'capture_failed') {
        if (ev.purpose === 'leak_probe' && leakProbePendingRef.current) {
          const pending = leakProbePendingRef.current;
          leakProbePendingRef.current = null;
          if (pending.timer) clearTimeout(pending.timer);
          pending.resolve({ ok: false, error: ev.message || 'Leak probe capture failed.' });
          return;
        }
        if (recTimerRef.current) { clearTimeout(recTimerRef.current); recTimerRef.current = 0; }
        if (recFailSafeTimerRef.current) { clearTimeout(recFailSafeTimerRef.current); recFailSafeTimerRef.current = 0; }
        if (recCountdownRef.current) { clearInterval(recCountdownRef.current); recCountdownRef.current = 0; }
        setRecording(false);
        setRecordSecondsLeft(0);
        setErrorNote(ev.message || 'PCM capture unavailable in hidden audio host.');
      } else if (ev.type === 'leak_probe_pcm' && ev.rawPcm) {
        const pending = leakProbePendingRef.current;
        if (pending) {
          leakProbePendingRef.current = null;
          if (pending.timer) clearTimeout(pending.timer);
          pending.resolve({
            ok: true,
            rawPcm: bytesToFloat32Array(ev.rawPcm),
            sampleRate: Number(ev.sampleRate) || 48000,
            rawPeakDb: Number.isFinite(Number(ev.rawPeakDb)) ? Number(ev.rawPeakDb) : -90
          });
        }
      } else if (ev.type === 'disconnected') {
        setReconnectState('waiting');
        setStatusNote(`${ev.label || 'Microphone'} disconnected — waiting to reconnect.`);
      } else if (ev.type === 'error') {
        const denied = /NotAllowed|PermissionDenied/i.test(String(ev.name || ''));
        setMicPermissionDenied(denied);
        setErrorNote(ev.message || 'Could not start hidden audio host.');
      } else if (ev.type === 'capture_ab_done' && ev.rawPcm && ev.cleanPcm) {
        const rawPcm = bytesToFloat32Array(ev.rawPcm);
        const cleanPcm = bytesToFloat32Array(ev.cleanPcm);
        const sr = Number(ev.sampleRate) || 48000;
        if (recTimerRef.current) { clearTimeout(recTimerRef.current); recTimerRef.current = 0; }
        if (recFailSafeTimerRef.current) { clearTimeout(recFailSafeTimerRef.current); recFailSafeTimerRef.current = 0; }
        if (recCountdownRef.current) { clearInterval(recCountdownRef.current); recCountdownRef.current = 0; }
        setRecordSecondsLeft(0);
        setRecording(false);
        if (rawPcm.length < 480 || cleanPcm.length < 480) {
          setErrorNote('Recorded take captured zero audio samples. Check your Input Mic, ensure it is not muted in Windows Sound, or restart your PC after installing VB-CABLE.');
          return;
        }
        const match = computeLoudnessMatchGains(rawPcm, cleanPcm, sr);
        const rawPeakDb = Number.isFinite(Number(ev.rawPeakDb)) ? Math.round(Number(ev.rawPeakDb) * 10) / 10 : match.raw.peakDb;
        const isSilent = rawPeakDb <= -75;
        const durationSec = Math.round((rawPcm.length / sr) * 10) / 10;
        const rawWav = encodeMonoWavPcm16(rawPcm, sr, 1.0);
        const cleanWav = encodeMonoWavPcm16(cleanPcm, sr, 1.0);
        rawWavBufRef.current = rawWav;
        cleanWavBufRef.current = cleanWav;
        revokeClearedSampleUndo();
        if (rawSampleUrlRef.current) URL.revokeObjectURL(rawSampleUrlRef.current);
        if (cleanSampleUrlRef.current) URL.revokeObjectURL(cleanSampleUrlRef.current);
        setRawSampleUrl(URL.createObjectURL(new Blob([rawWav], { type: 'audio/wav' })));
        setCleanSampleUrl(URL.createObjectURL(new Blob([cleanWav], { type: 'audio/wav' })));
        setLoudnessMatch(match);
        setCaptureInfo({ durationSec, rawPeakDb, isSilent, sampleCount: rawPcm.length });
        setSampleFormat('wav');
        if (isSilent) {
          setErrorNote(`Captured ${durationSec.toFixed(1)}s take, but microphone signal was silent (${rawPeakDb} dBFS). Check your mic mute switch, Windows Input volume, or restart your PC if you just installed VB-CABLE.`);
        } else {
          setErrorNote('');
          const khzLabel = (sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1);
          setStatusNote(`Lossless ${durationSec.toFixed(1)}s ${khzLabel} kHz WAV ready (peak ${rawPeakDb} dBFS) — press Play or Export WAV.`);
        }
      }
    });
    return typeof unsub === 'function' ? unsub : undefined;
  }, [useDedicatedHost, revokeClearedSampleUndo]);

  const [isScanningDevices, setIsScanningDevices] = useState(false);
  const [micProbeState, setMicProbeState] = useState('idle'); // 'idle' | 'probing' | 'done'
  const [micProbeResult, setMicProbeResult] = useState(null);
  const labelUnlockAttemptedRef = useRef(false);

  const setVoiceFocusMode = useCallback((modeId) => {
    const mode = VOICE_FOCUS_MODES.find((m) => m.id === modeId) || VOICE_FOCUS_MODES[1];
    updatePrefs({
      voiceFocusMode: mode.id,
      rnnoiseOn: true,
      rnnoiseStrength: mode.strength,
      tonePreserve: mode.tonePreserve,
      highPassOn: true,
      highPassHz: mode.hpHz
    });
    setStatusNote(`Voice Focus set to ${mode.label} — ${mode.desc}.`);
  }, [updatePrefs]);

  // Brief non-destructive probe across real physical/GPU mics to find which one carries live audio
  const autoFindLiveMic = useCallback(async () => {
    if (micProbeState === 'probing' || !navigator?.mediaDevices?.getUserMedia) return null;
    setMicProbeState('probing');
    setMicProbeResult(null);
    const candidates = sortInputDevicesByPriority(inputDevices)
      .filter((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .filter((d) => d.label && !isVirtualLoopbackMicLabel(d.label));
    if (candidates.length === 0) {
      const empty = { bestDevice: null, results: [], message: 'No named physical microphones found to probe. Click Re-Scan first.' };
      setMicProbeResult(empty);
      setMicProbeState('done');
      setStatusNote(empty.message);
      return empty;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const results = [];
    for (const dev of candidates) {
      let s = null;
      let pCtx = null;
      try {
        s = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: { exact: dev.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        });
        pCtx = new AudioCtx();
        const src = pCtx.createMediaStreamSource(s);
        const an = pCtx.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        const buf = new Float32Array(an.fftSize);
        let maxDb = -90;
        const start = performance.now();
        while (performance.now() - start < 320) {
          await new Promise((r) => setTimeout(r, 40));
          an.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
          const db = rmsToDb(Math.sqrt(sum / buf.length));
          if (db > maxDb) maxDb = db;
        }
        results.push({ deviceId: dev.deviceId, label: stripChromiumDevicePrefix(dev.label), peakDb: Math.round(maxDb) });
      } catch {
        results.push({ deviceId: dev.deviceId, label: stripChromiumDevicePrefix(dev.label), peakDb: -90, error: true });
      } finally {
        if (s) s.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        if (pCtx) { try { await pCtx.close(); } catch {} }
      }
    }
    const sorted = [...results].sort((a, b) => b.peakDb - a.peakDb);
    const live = sorted.find((r) => r.peakDb > -82) || null;
    const out = {
      bestDevice: live,
      results: sorted,
      message: live
        ? `Live audio detected on "${live.label}" (${live.peakDb} dB).`
        : 'All physical mics measured silent — speak briefly or check your Windows Input volume / mute switch.'
    };
    setMicProbeResult(out);
    setMicProbeState('done');
    setStatusNote(out.message);
    return out;
  }, [inputDevices, micProbeState]);

  // Enumerate input/output audio devices, auto-select NVIDIA Broadcast -> AMD Noise Suppression,
  // auto-pick virtual audio bridge output, and auto-reconnect unplugged USB mic
  const refreshDevices = useCallback(async (opts = null) => {
    if (!navigator?.mediaDevices?.enumerateDevices) return;
    const isEvent = typeof Event !== 'undefined' && opts instanceof Event;
    const forceUnlock = Boolean(!isEvent && opts && typeof opts === 'object' && opts.unlockLabels);
    if (forceUnlock) setIsScanningDevices(true);
    try {
      let list = await navigator.mediaDevices.enumerateDevices();
      let mics = list.filter((d) => d.kind === 'audioinput');
      let outs = list.filter((d) => d.kind === 'audiooutput');

      // Chromium hides real device.label strings until audio capture permission is exercised once.
      const missingLabels = (mics.length > 0 && mics.every((d) => !String(d.label || '').trim()))
        || (outs.length > 0 && outs.every((d) => !String(d.label || '').trim()));
      const shouldUnlock = missingLabels
        && typeof navigator?.mediaDevices?.getUserMedia === 'function'
        && (forceUnlock || (!labelUnlockAttemptedRef.current && Boolean(window?.electronAPI)));
      let unlockErr = null;
      if (shouldUnlock && !streamRef.current) {
        labelUnlockAttemptedRef.current = true;
        let probeStream = null;
        try {
          probeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          // Enumerate WHILE probeStream is still active so Windows Chromium keeps real labels populated.
          list = await navigator.mediaDevices.enumerateDevices();
          mics = list.filter((d) => d.kind === 'audioinput');
          outs = list.filter((d) => d.kind === 'audiooutput');
        } catch (err) {
          unlockErr = err || null;
          probeStream = null;
        } finally {
          if (probeStream) {
            try {
              probeStream.getTracks().forEach((t) => {
                try { t.stop(); } catch {}
              });
            } catch {}
          }
        }
      }

      const namedMicCount = mics.filter((d) => Boolean(String(d.label || '').trim())).length;
      if (forceUnlock) {
        if (unlockErr && /NotAllowed|PermissionDenied/i.test(String(unlockErr?.name || ''))) {
          setMicPermissionDenied(true);
          setErrorNote('Windows or Electron blocked microphone label access. Enable Windows Settings -> Privacy & security -> Microphone -> Let desktop apps access your microphone, then click Re-Scan.');
        } else if (mics.length === 0) {
          setStatusNote('No microphones found. Plug in a mic or reboot after installing Voicemeeter, then click Re-Scan.');
        } else if (namedMicCount === 0) {
          setStatusNote(`Found ${mics.length} mic(s) & ${outs.length} speaker(s), but Windows/Chromium hid device names (${unlockErr?.name || 'permission pending'}). Check Windows Microphone Privacy or click Start Auto Studio.`);
        } else {
          setMicPermissionDenied(false);
          setErrorNote('');
          setStatusNote(`Re-scanned: ${namedMicCount}/${mics.length} mic name(s) & ${outs.length} speaker(s) loaded.`);
        }
      }

      const prioritized = sortInputDevicesByPriority(mics);
      setInputDevices(mics);
      setOutputDevices(outs);
      const curPrefsSnap = liveSettingsRef.current?.prefs || {};
      const autoPick = resolveAutoPickVendorMic({
        prioritizedMics: prioritized,
        seenVendorMicIds: seenVendorMicIdsRef.current,
        manualMicOverride: Boolean(curPrefsSnap.manualMicOverride),
        selectedDeviceId: curPrefsSnap.selectedDeviceId || ''
      });
      const detectedVendorMic = autoPick.pick;
      seenVendorMicIdsRef.current = autoPick.currentVendorIds;
      setPrefs((prev) => {
        let next = prev;
        // Do NOT hijack selectedDeviceId to NVIDIA Broadcast / AMD virtual mics:
        // those are already processed outputs meant for Discord directly. Keep the user's
        // physical mic (or System Default) selected in Voice Studio to avoid double-capture / echo.
        // Auto-pick the right virtual audio bridge output (CABLE Input / Voicemeeter Input, never Headphones/monitors/In 1..5)
        const prevSelectedOutId = next.selectedOutputId;
        const selectedOut = outs.find((o) => o.deviceId === next.selectedOutputId);
        const needsBridgePick = !selectedOut || !isValidVirtualBridgeOutputLabel(selectedOut.label);
        const staleWarnings = [];
        if (prevSelectedOutId && !selectedOut) {
          staleWarnings.push('Saved virtual bridge output was not found on this PC');
        }
        if (needsBridgePick) {
          const cable = pickPreferredBridgeOutput(outs);
          if (cable && cable.deviceId && next.selectedOutputId !== cable.deviceId) {
            next = { ...next, selectedOutputId: cable.deviceId };
          }
        }
        // Auto-pick a real physical Headphones / Speakers monitor output (never a virtual bridge, Broadcast/AMD, or default alias!)
        const prevSelectedMonId = next.monitorOutputId;
        const cleanMons = getCleanMonitorOutputs(outs);
        const selectedMon = cleanMons.find((o) => o.deviceId === next.monitorOutputId);
        if (prevSelectedMonId && !selectedMon) {
          staleWarnings.push('saved headphone monitor output was not found');
        }
        if (!selectedMon) {
          const hp = cleanMons[0] || null;
          if (hp && hp.deviceId && next.monitorOutputId !== hp.deviceId) {
            next = { ...next, monitorOutputId: hp.deviceId };
          }
        }
        setStaleDeviceNotice(
          staleWarnings.length > 0
            ? `${staleWarnings.join(' and ')} — auto-selected available hardware instead.`
            : ''
        );
        return next;
      });

      if (detectedVendorMic && autoPick.newlyAppeared) {
        const cleanVendorName = stripChromiumDevicePrefix(detectedVendorMic.label || '')
          || (detectedVendorMic.vendorPriority === 'nvidia_broadcast' ? 'NVIDIA Broadcast' : 'AMD Noise Suppression');
        setStatusNote(`Detected ${cleanVendorName} — select "${cleanVendorName}" in Discord directly. Voice Studio bridge output stays off to prevent echo/feedback.`);
      }

      const target = reconnectTargetRef.current;
      if (target.active && !reconnectingRef.current && startSessionRef.current) {
        const matched = matchReconnectMic(mics, target.deviceId, target.deviceLabel);
        if (matched) {
          reconnectingRef.current = true;
          setReconnectState('reconnecting');
          setStatusNote(`Reconnecting ${matched.label || 'microphone'}...`);
          updatePrefs({ selectedDeviceId: matched.deviceId, selectedDeviceLabel: matched.label || target.deviceLabel });
          try {
            await startSessionRef.current({
              isReconnect: true,
              overrideDeviceId: matched.deviceId,
              overrideDeviceLabel: matched.label || target.deviceLabel
            });
          } finally {
            reconnectingRef.current = false;
          }
        }
      }
    } catch (err) {
      if (forceUnlock) {
        setErrorNote(err?.message || 'Could not scan audio devices right now.');
      }
    } finally {
      if (forceUnlock) setIsScanningDevices(false);
    }
  }, [updatePrefs]);

  useEffect(() => {
    refreshDevices();
    window.electronAPI?.getAppVersion?.().then((v) => {
      if (v) setAppVersion(typeof v === 'string' ? v : String(v.version || ''));
    }).catch(() => {});
    const md = navigator?.mediaDevices;
    if (!md?.addEventListener) return undefined;
    const onDeviceChange = () => {
      refreshDevices();
      refreshRenderDevices();
      // Short settle re-scan: Windows sometimes exposes NVIDIA Broadcast / AMD virtual mic labels ~1s after devicechange
      if (deviceSettleTimerRef.current) clearTimeout(deviceSettleTimerRef.current);
      deviceSettleTimerRef.current = window.setTimeout(() => {
        deviceSettleTimerRef.current = 0;
        refreshDevices();
        refreshRenderDevices();
      }, 1500);
    };
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshDevices();
      }
    };
    md.addEventListener('devicechange', onDeviceChange);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      if (deviceSettleTimerRef.current) {
        clearTimeout(deviceSettleTimerRef.current);
        deviceSettleTimerRef.current = 0;
      }
      md.removeEventListener('devicechange', onDeviceChange);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [refreshDevices, refreshRenderDevices]);

  const windowsEndpoints = useMemo(
    () => audioStatus?.windowsEndpoints || { inputs: [], outputs: [], all: [] },
    [audioStatus]
  );

  const virtualCableOutputs = useMemo(
    () => outputDevices.filter((o) => isVirtualCableLabel(o.label)),
    [outputDevices]
  );

  const monitorDevices = useMemo(
    () => getCleanMonitorOutputs(outputDevices),
    [outputDevices]
  );

  const prioritizedInputDevices = useMemo(
    () => sortInputDevicesByPriority(inputDevices),
    [inputDevices]
  );

  // GPU-vendor-driver-only resolver (NVIDIA CUDA/Tensor, AMD GPU Compute, Intel GPU/OpenVINO)
  const engine = useMemo(() => {
    const guidance = audioStatus?.guidance || {};
    return resolveProcessingEngine({
      enginePref: prefs.enginePref,
      gpuName: audioStatus?.gpuName || guidance?.gpuName || '',
      hasTensorCoreGpu: Boolean(guidance?.hasTensorCoreGpu),
      hasAmdRx: Boolean(guidance?.hasAmdRx),
      hasIntelGpu: Boolean(guidance?.hasIntelGpu),
      gpuHardware: guidance?.gpuHardware || null,
      webGpuAdapter: gpuProbe,
      installedOptions: Array.isArray(guidance?.options) ? guidance.options : [],
      inputDevices,
      selectedDeviceId: prefs.selectedDeviceId
    });
  }, [audioStatus, gpuProbe, prefs.enginePref, prefs.selectedDeviceId, inputDevices]);

  const setEngineMode = useCallback((mode) => {
    updatePrefs({ engineMode: mode });
  }, [updatePrefs]);

  // Strict vendor-first & honest live engine route resolver (zero fake WebGPU shader badges)
  const rnnoiseEffectivelyActive = Boolean(
    isActive
    && !bypassAll
    && rnnoiseReady
    && prefs.engineMode !== 'transparent'
    && prefs.engineMode !== 'gpu_driver'
    && (prefs.engineMode === 'rnnoise_wasm' || (!engine.gpuOffloadActive && prefs.rnnoiseOn))
  );

  const autoVoiceRoute = useMemo(() => {
    const guidance = audioStatus?.guidance || {};
    return resolveAutoVoiceRoute({
      inputDevices,
      outputDevices,
      windowsEndpointInputs: windowsEndpoints?.inputs || [],
      selectedDeviceId: prefs.selectedDeviceId,
      manualMicOverride: Boolean(prefs.manualMicOverride),
      engineMode: prefs.engineMode || 'auto',
      rnnoiseActive: rnnoiseEffectivelyActive || (
        prefs.engineMode !== 'transparent'
        && prefs.engineMode !== 'gpu_driver'
        && Boolean(prefs.rnnoiseOn)
      ),
      installedOptions: Array.isArray(guidance?.options) ? guidance.options : []
    });
  }, [audioStatus, inputDevices, outputDevices, windowsEndpoints, prefs.selectedDeviceId, prefs.manualMicOverride, prefs.engineMode, prefs.rnnoiseOn, rnnoiseEffectivelyActive]);

  const voicemeeterRunning = Boolean(audioStatus?.voicemeeterRunning);

  const digitalLeakRisks = useMemo(
    () => {
      const defaultMicLabel = inputDevices.find((d) => d.deviceId === 'default')?.label || '';
      return detectDigitalLeakRisks({
        selectedMicLabel: prefs.selectedDeviceLabel || liveTrackLabel || defaultMicLabel,
        inputDevices,
        voicemeeterRunning
      });
    },
    [prefs.selectedDeviceLabel, liveTrackLabel, inputDevices, voicemeeterRunning]
  );

  const selectBridgeMode = useCallback((mode) => {
    const target = typeof mode === 'string'
      ? (autoVoiceRoute?.availableBridgeModes || []).find((m) => m.id === mode)
      : mode;
    if (!target || !target.id) return false;
    if (target.kind === 'gpu_vendor') {
      // Passthrough mode: let Discord use NVIDIA Broadcast / AMD directly.
      // Never capture the GPU virtual mic as Suite input or re-output audio through a bridge.
      updatePrefs({
        engineMode: 'gpu_driver',
        bridgeAutoOn: false
      });
      if (isActive && useDedicatedHost && window.electronAPI?.sendAudioHostCommand) {
        window.electronAPI.sendAudioHostCommand({ type: 'bridge', enabled: false, outputId: '', outputLabel: '' }).catch(() => {});
      }
      setBridgeStatus('idle');
      setStatusNote(`Using ${target.label} directly — select it in Discord → Voice & Video. Bridge output paused to prevent echo/feedback.`);
      return true;
    }
    if (target.kind === 'virtual_bridge') {
      const nextEngine = (prefs.engineMode === 'gpu_driver' || prefs.engineMode === 'auto') ? 'rnnoise_wasm' : prefs.engineMode;
      updatePrefs({
        selectedOutputId: target.deviceId || '',
        bridgeAutoOn: true,
        engineMode: nextEngine
      });
      setStatusNote(`Switched bridge mode to ${target.label}.`);
      return true;
    }
    return false;
  }, [autoVoiceRoute, prefs.engineMode, updatePrefs, isActive, useDedicatedHost]);

  // Honest output voice-leak protection mode: WASAPI Loopback AEC on desktop, browser AEC on fallback
  const leakCancelMode = useMemo(() => {
    if (useDedicatedHost && prefs.loopbackAecOn !== false && prefs.loopbackAecMode !== 'off') return 'loopback';
    if (prefs.echoCancel) return 'aec';
    return 'off';
  }, [useDedicatedHost, prefs.loopbackAecOn, prefs.loopbackAecMode, prefs.echoCancel]);

  const autoStages = useMemo(
    () => computeAutoStudioStages({
      isActive,
      bypassAll,
      route: autoVoiceRoute,
      rnnoiseActive: rnnoiseEffectivelyActive,
      humDetectedHz: prefs.humFilterOn ? [50, 60, 120] : humDetectedHz,
      leakCancelMode,
      autoLevelOn: prefs.autoLevelOn,
      toneGuardOn: prefs.toneGuardOn,
      bridgeActive: bridgeStatus === 'active',
      nativeSampleRate: liveRateHz || 48000
    }),
    [isActive, bypassAll, autoVoiceRoute, rnnoiseEffectivelyActive, prefs.humFilterOn, humDetectedHz, leakCancelMode, prefs.autoLevelOn, prefs.toneGuardOn, bridgeStatus, liveRateHz]
  );

  // Explicit microphone selection (respects manual override & recalls saved per-mic profile synchronously before live restart)
  const selectMicrophone = useCallback((deviceId, manual = true) => {
    const found = inputDevices.find((d) => d.deviceId === deviceId);
    const nextLabel = found?.label || '';
    const nextKey = buildPerMicKey(deviceId, nextLabel);
    const saved = prefs.perMicAutoRecall && nextKey && nextKey !== 'default' ? micProfiles[nextKey] : null;
    const basePatch = {
      selectedDeviceId: deviceId,
      selectedDeviceLabel: nextLabel,
      manualMicOverride: Boolean(manual)
    };
    const recalledPatch = saved ? {
      inputGainDb: saved.inputGainDb,
      engineMode: saved.engineMode,
      voiceFocusMode: saved.voiceFocusMode,
      gateThresholdDb: saved.gateThresholdDb ?? prefs.gateThresholdDb,
      gateFloorDb: saved.gateFloorDb ?? prefs.gateFloorDb,
      highPassHz: saved.highPassHz ?? prefs.highPassHz,
      dynamicDeEsserOn: saved.dynamicDeEsserOn,
      dynamicDeEsserDb: saved.dynamicDeEsserDb,
      plosiveGuardOn: saved.plosiveGuardOn,
      deReverbStrength: saved.deReverbStrength,
      loopbackAecOn: saved.loopbackAecOn,
      loopbackAecMode: saved.loopbackAecMode,
      zeroLeakMode: saved.zeroLeakMode ?? prefs.zeroLeakMode,
      zeroLeakFloorDb: saved.zeroLeakFloorDb ?? prefs.zeroLeakFloorDb,
      hfLeakSuppress: saved.hfLeakSuppress ?? prefs.hfLeakSuppress,
      studioNsOn: saved.studioNsOn ?? prefs.studioNsOn,
      transientSuppressOn: saved.transientSuppressOn ?? prefs.transientSuppressOn,
      tonalCleanerOn: saved.tonalCleanerOn ?? prefs.tonalCleanerOn,
      comfortNoiseOn: saved.comfortNoiseOn ?? prefs.comfortNoiseOn,
      echoCancel: saved.echoCancel ?? prefs.echoCancel
    } : null;
    if (saved) {
      recallingMicRef.current = true;
      lastRecalledMicRef.current = nextKey;
      setRecalledMicLabel(saved.label || nextLabel || '');
      window.setTimeout(() => { recallingMicRef.current = false; }, 120);
    }
    const mergedPatch = recalledPatch ? { ...basePatch, ...recalledPatch } : basePatch;
    updatePrefs(mergedPatch);
    if (liveSettingsRef.current?.prefs) {
      liveSettingsRef.current = {
        ...liveSettingsRef.current,
        prefs: sanitizeVoicePrefs({ ...liveSettingsRef.current.prefs, ...mergedPatch })
      };
    }
    if (isActive && startSessionRef.current && teardownAudioGraphRef.current) {
      const cleanLabel = stripChromiumDevicePrefix(nextLabel) || 'System Default Mic';
      setStatusNote(`Switching live input to "${cleanLabel}"...`);
      teardownAudioGraphRef.current(true);
      startSessionRef.current({
        isReconnect: true,
        overrideDeviceId: deviceId,
        overrideDeviceLabel: nextLabel
      });
    }
  }, [inputDevices, updatePrefs, isActive, prefs.perMicAutoRecall, prefs.gateThresholdDb, prefs.gateFloorDb, prefs.highPassHz, prefs.zeroLeakMode, prefs.zeroLeakFloorDb, prefs.hfLeakSuppress, prefs.studioNsOn, prefs.transientSuppressOn, prefs.tonalCleanerOn, prefs.comfortNoiseOn, prefs.echoCancel, micProfiles]);

  // Safe 1-click official Winget install for VB-Audio Voicemeeter (WHQL-signed, anti-cheat safe)
  const installVoicemeeterBridge = useCallback(async () => {
    if (bridgeInstallState === 'installing' || bridgeInstallState === 'rescanning') return;
    if (!window.electronAPI?.installAppStoreApp) {
      setBridgeInstallState('error');
      setBridgeInstallNote('Winget 1-click install runs in the Windows Desktop app. Use Get VB-CABLE or Re-Scan after installing.');
      return;
    }
    setBridgeInstallState('installing');
    setBridgeInstallPct(12);
    setBridgeInstallNote('Starting official Winget install for VB-Audio Voicemeeter (WHQL-signed)...');
    const unsub = window.electronAPI?.onWingetProgress?.((ev) => {
      if (!ev) return;
      if (ev.id && ev.id !== VOICEMEETER_WINGET_ID && ev.id !== VOICEMEETER_CATALOG_ID) return;
      if (Number.isFinite(ev.percent)) setBridgeInstallPct(Math.max(5, Math.min(100, Math.round(ev.percent))));
      if (ev.line || ev.message) setBridgeInstallNote(String(ev.line || ev.message));
    });
    try {
      const res = await window.electronAPI.installAppStoreApp({
        appId: VOICEMEETER_CATALOG_ID,
        wingetId: VOICEMEETER_WINGET_ID,
        name: 'VB-Audio Voicemeeter'
      });
      if (!res || !res.success) {
        setBridgeInstallState('error');
        setBridgeInstallNote(res?.error || 'Could not install VB-Audio Voicemeeter via Winget.');
        return;
      }
      setBridgeInstallState('rescanning');
      setBridgeInstallPct(96);
      setBridgeInstallNote('Installed cleanly — re-scanning audio devices...');
      await refreshDevices();
      await refreshAudioStatus();
      setBridgeInstallState('ready');
      setBridgeInstallPct(100);
      setBridgeInstallNote('VB-Audio Voicemeeter installed. Re-scan or reboot if Windows has not listed Voicemeeter Out yet.');
      setStatusNote('VB-Audio Voicemeeter bridge installed safely via Winget.');
    } catch (err) {
      setBridgeInstallState('error');
      setBridgeInstallNote(err?.message || 'Winget install failed.');
    } finally {
      if (typeof unsub === 'function') unsub();
    }
  }, [bridgeInstallState, refreshDevices, refreshAudioStatus]);

  // Opens ONLY the official standalone VB-CABLE download page when no vendor GPU mic or bridge is present
  const openVbCableUrl = useCallback(() => {
    window.electronAPI?.openExternalUrl?.(VB_CABLE_OFFICIAL_URL)?.catch?.(() => {});
  }, []);

  // Persist user's explicit confirmation that the expected virtual/GPU mic is selected in Discord
  const confirmDiscordMicBound = useCallback((deviceName) => {
    const clean = String(deviceName || '').trim().slice(0, 160);
    setConfirmedDiscordMic(clean);
    try {
      if (clean) window.localStorage?.setItem(DISCORD_CONFIRMED_MIC_KEY, clean);
      else window.localStorage?.removeItem(DISCORD_CONFIRMED_MIC_KEY);
    } catch {}
  }, []);

  // One-click live Discord voice readiness check (settings.json GPU flags + devices + audio hygiene)
  const validateDiscordVoice = useCallback(async () => {
    if (validatingDiscord) return null;
    setValidatingDiscord(true);
    try {
      const [scanRes] = await Promise.all([
        window.electronAPI?.scanDiscord ? window.electronAPI.scanDiscord().catch(() => null) : Promise.resolve(null),
        refreshAudioStatus(),
        refreshDevices()
      ]);
      if (scanRes) setDiscordScan(scanRes);
      setDiscordValidatedAt(Date.now());
      return scanRes;
    } finally {
      setValidatingDiscord(false);
    }
  }, [validatingDiscord, refreshAudioStatus, refreshDevices]);

  const rawSampleRateCheck = useMemo(() => checkSampleRateMismatch({
    contextRateHz: liveRateHz,
    trackRateHz,
    windowsDefaultRateHz: audioStatus?.defaultMic?.sampleRateHz
  }), [liveRateHz, trackRateHz, audioStatus?.defaultMic?.sampleRateHz]);

  const sampleRateWarning = useMemo(() => {
    if (!rawSampleRateCheck.mismatch) return null;
    const key = `${rawSampleRateCheck.source}:${rawSampleRateCheck.actualHz}`;
    if (sampleRateDismissedKey === key) return null;
    return { ...rawSampleRateCheck, key };
  }, [rawSampleRateCheck, sampleRateDismissedKey]);

  const dismissSampleRateWarning = useCallback(() => {
    if (sampleRateWarning?.key) setSampleRateDismissedKey(sampleRateWarning.key);
  }, [sampleRateWarning]);

  const discordReadiness = useMemo(() => validateDiscordVoiceReadiness({
    discordScan,
    audioStatus,
    autoVoiceRoute,
    inputDevices,
    outputDevices,
    prefs,
    bridgeStatus,
    sampleRateWarning,
    confirmedDiscordMic
  }), [discordScan, audioStatus, autoVoiceRoute, inputDevices, outputDevices, prefs, bridgeStatus, sampleRateWarning, confirmedDiscordMic]);

  const gpuComputeTelemetry = useMemo(() => computeGpuComputeTelemetry({
    isActive,
    bypassAll,
    route: autoVoiceRoute,
    rnnoiseActive: rnnoiseEffectivelyActive,
    workletBudgetPct: workletStats?.budgetPct ?? null,
    workletAvgUs: workletStats?.processUsAvg ?? null,
    systemGpuUsage
  }), [isActive, bypassAll, autoVoiceRoute, rnnoiseEffectivelyActive, workletStats?.budgetPct, workletStats?.processUsAvg, systemGpuUsage]);

  const bridgeDiagnostics = useMemo(() => diagnoseVoicemeeterAndBridge({
    outputDevices,
    inputDevices,
    selectedOutputId: prefs.selectedOutputId,
    liveRateHz,
    trackRateHz,
    voicemeeterRunning,
    workletStats,
    bridgeStatus
  }), [outputDevices, inputDevices, prefs.selectedOutputId, liveRateHz, trackRateHz, voicemeeterRunning, workletStats, bridgeStatus]);

  const activeLatencyProfile = useMemo(
    () => RING_BUFFER_PROFILES.find((p) => p.id === prefs.latencyProfile) || RING_BUFFER_PROFILES[1],
    [prefs.latencyProfile]
  );

  const ringHealth = useMemo(() => {
    if (!workletStats) return null;
    return evaluateRingBufferHealth({
      ...workletStats,
      targetDelayMs: activeLatencyProfile.delayMs
    });
  }, [workletStats, activeLatencyProfile.delayMs]);

  const fallbackChain = useMemo(() => {
    const guidance = audioStatus?.guidance || {};
    return buildSuppressorFallbackChain({
      computeBackend: engine.computeBackend,
      gpuOffloadActive: engine.gpuOffloadActive,
      isDiscreteGpu: engine.isDiscreteGpu,
      hasTensorCoreGpu: Boolean(guidance?.hasTensorCoreGpu),
      hasAmdRx: Boolean(guidance?.hasAmdRx),
      hasIntelGpu: Boolean(guidance?.hasIntelGpu)
    });
  }, [audioStatus, engine]);

  const liveSettingsRef = useRef({ prefs, listenMode, muted, bypassAll, engine });
  useEffect(() => {
    liveSettingsRef.current = { prefs, listenMode, muted, bypassAll, engine };
  }, [prefs, listenMode, muted, bypassAll, engine]);

  // Apply Virtual Bridge output routing (strictly CABLE Input / Voicemeeter Input -> Discord; never speakers or NVIDIA Broadcast / AMD!)
  const applyBridgeSink = useCallback(async (enabled, targetSinkId) => {
    const targetOutObj = outputDevices.find((o) => o.deviceId === targetSinkId);
    const hasRealBridge = outputDevices.some((o) => isValidVirtualBridgeOutputLabel(o.label));
    const effectiveTarget = (targetOutObj && isValidVirtualBridgeOutputLabel(targetOutObj.label))
      ? targetOutObj
      : (hasRealBridge ? pickPreferredBridgeOutput(outputDevices) : null);
    const effectiveSinkId = effectiveTarget?.deviceId || '';
    const selectedVendor = classifyInputMicVendor(prefs.selectedDeviceLabel || '');
    const selectedIsVendorMic = selectedVendor === 'nvidia_broadcast' || selectedVendor === 'amd_noise_suppression';
    const vendorPassthrough = autoVoiceRoute?.activeEngine === 'gpu_vendor' || selectedIsVendorMic;

    if (useDedicatedHost && window.electronAPI?.sendAudioHostCommand) {
      if (!enabled || vendorPassthrough || !effectiveSinkId || !effectiveTarget || !isValidVirtualBridgeOutputLabel(effectiveTarget.label)) {
        window.electronAPI.sendAudioHostCommand({ type: 'bridge', enabled: false, outputId: '', outputLabel: '' }).catch(() => {});
        setBridgeStatus('idle');
        setBridgeNote(
          !enabled
            ? ''
            : vendorPassthrough
              ? 'GPU vendor mic passthrough active — bridge output paused so Discord uses Broadcast/AMD directly without echo or feedback.'
              : (!effectiveSinkId
                  ? 'No virtual cable detected — audio is not sent to speakers to prevent feedback. Install VB-CABLE or Voicemeeter to route to Discord.'
                  : 'Select Voicemeeter Input or CABLE Input (not headphones/speakers) to avoid feedback.')
        );
        return;
      }
      window.electronAPI.sendAudioHostCommand({
        type: 'bridge',
        enabled: true,
        outputId: effectiveSinkId,
        outputLabel: stripChromiumDevicePrefix(effectiveTarget?.label || 'Virtual Bridge')
      }).catch(() => {});
      return;
    }

    const audioEl = bridgeAudioRef.current;
    const dest = bridgeDestRef.current;
    if (!enabled || vendorPassthrough || !dest || !audioEl) {
      if (audioEl) {
        try {
          audioEl.pause();
          audioEl.srcObject = null;
        } catch {}
      }
      setBridgeStatus('idle');
      setBridgeNote(
        vendorPassthrough
          ? 'GPU vendor mic passthrough active — bridge output paused so Discord uses Broadcast/AMD directly without echo or feedback.'
          : ''
      );
      return;
    }

    if (!effectiveSinkId || !effectiveTarget || !isValidVirtualBridgeOutputLabel(effectiveTarget.label)) {
      setBridgeStatus('idle');
      setBridgeNote('No virtual cable detected — audio is not sent to speakers to prevent feedback. Install VB-CABLE or Voicemeeter to route to Discord.');
      try {
        audioEl.pause();
        audioEl.srcObject = null;
      } catch {}
      return;
    }
    if (typeof audioEl.setSinkId !== 'function') {
      setBridgeStatus('unsupported');
      setBridgeNote('Output routing (setSinkId) requires the Windows Desktop app or Chromium.');
      return;
    }
    try {
      await audioEl.setSinkId(effectiveSinkId);
      audioEl.srcObject = dest.stream;
      audioEl.muted = false;
      audioEl.volume = 1.0;
      await audioEl.play();
      const targetName = stripChromiumDevicePrefix(effectiveTarget?.label || 'Virtual Bridge');
      const discordPair = getDiscordPairForBridgeOutput(effectiveTarget?.label || '');
      setBridgeStatus('active');
      setBridgeNote(
        discordPair
          ? `Streaming cleaned 48 kHz voice → "${targetName}". In Discord → Voice & Video, pick Input: "${discordPair}".`
          : `Streaming cleaned 48 kHz voice → "${targetName}".`
      );
    } catch (err) {
      setBridgeStatus('error');
      setBridgeNote(err?.message || 'Could not route audio to the selected output device.');
    }
  }, [outputDevices, useDedicatedHost, autoVoiceRoute?.activeEngine, prefs.selectedDeviceLabel]);

  useEffect(() => {
    if (isActive) {
      applyBridgeSink(prefs.bridgeAutoOn, prefs.selectedOutputId);
    } else if (bridgeAudioRef.current) {
      try {
        bridgeAudioRef.current.pause();
        bridgeAudioRef.current.srcObject = null;
      } catch {}
      setBridgeStatus('idle');
    }
  }, [isActive, prefs.bridgeAutoOn, prefs.selectedOutputId, applyBridgeSink]);

  // Sync live DSP parameters smoothly without restarting mic stream
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const t = ctx.currentTime;
    const hasWorklet = Boolean(rnnoiseNodeRef.current);
    const activeBypass = Boolean(bypassAll);
    if (inputGainRef.current) {
      // Feed RNNoise clean nominal signal for accurate VAD; worklet applies soft-knee gain post-denoise
      inputGainRef.current.gain.setTargetAtTime(activeBypass || hasWorklet ? 1.0 : dbToGain(prefs.inputGainDb), t, 0.02);
    }
    if (hpNodeRef.current) {
      hpNodeRef.current.frequency.setTargetAtTime(!activeBypass && prefs.highPassOn ? prefs.highPassHz : 20, t, 0.025);
    }
    const applyHumFilterState = (node, active) => {
      if (!node) return;
      if (active) {
        node.gain.cancelScheduledValues?.(t);
        node.gain.setValueAtTime(0, t);
        node.Q.cancelScheduledValues?.(t);
        node.Q.setValueAtTime(PODCAST_MASTERING_PROFILE.humNotchQ, t);
        if (node.type !== 'notch') node.type = 'notch';
      } else {
        if (node.type !== 'peaking') node.type = 'peaking';
        node.gain.cancelScheduledValues?.(t);
        node.gain.setValueAtTime(0, t);
        node.Q.cancelScheduledValues?.(t);
        node.Q.setValueAtTime(1, t);
      }
    };
    applyHumFilterState(hum50Ref.current, !activeBypass && Boolean(prefs.humFilterOn || (prefs.humAutoDetect && humDetectedHz.includes(50))));
    applyHumFilterState(hum60Ref.current, !activeBypass && Boolean(prefs.humFilterOn || (prefs.humAutoDetect && humDetectedHz.includes(60))));
    applyHumFilterState(hum120Ref.current, !activeBypass && Boolean(prefs.humFilterOn || (prefs.humAutoDetect && humDetectedHz.includes(120))));
    if (mudCutRef.current) {
      mudCutRef.current.gain.setTargetAtTime(!activeBypass && prefs.eqOn ? PODCAST_MASTERING_PROFILE.mudCutDb : 0, t, 0.025);
    }
    if (eqLowRef.current && eqMidRef.current && eqHighRef.current) {
      eqLowRef.current.gain.setTargetAtTime(!activeBypass && prefs.eqOn ? prefs.eqLowDb : 0, t, 0.025);
      eqMidRef.current.gain.setTargetAtTime(!activeBypass && prefs.eqOn ? prefs.eqMidDb : 0, t, 0.025);
      eqHighRef.current.gain.setTargetAtTime(!activeBypass && prefs.eqOn ? prefs.eqHighDb : 0, t, 0.025);
    }
    if (deEsserRef.current) {
      deEsserRef.current.gain.setTargetAtTime(!activeBypass && prefs.deEsserOn ? prefs.deEsserDb : 0, t, 0.025);
    }
    if (limiterRef.current) {
      // Single true-peak safety ceiling invariant: worklet already soft-limits at -0.5 dBFS
      const useLim = !activeBypass && !hasWorklet && prefs.limiterOn;
      const thresh = !useLim ? 0 : -0.8;
      const ratio = !useLim ? 1 : 20;
      limiterRef.current.threshold.setTargetAtTime(thresh, t, 0.02);
      limiterRef.current.knee.setTargetAtTime(useLim ? 2 : 0, t, 0.02);
      limiterRef.current.ratio.setTargetAtTime(ratio, t, 0.02);
    }
    if (muteGainRef.current) {
      muteGainRef.current.gain.setTargetAtTime(muted ? 0 : 1, t, 0.012);
    }
    if (cleanMonitorGainRef.current && rawMonitorGainRef.current) {
      cleanMonitorGainRef.current.gain.setTargetAtTime(listenMode === 'clean' && !muted ? 0.85 : 0, t, 0.02);
      rawMonitorGainRef.current.gain.setTargetAtTime(listenMode === 'raw' && !muted ? 0.85 : 0, t, 0.02);
    }
    if (rnnoiseNodeRef.current) {
      try {
        // Avoid double-suppression when official NVIDIA Broadcast / AMD GPU mic driver is already denoising.
        const useWorkletDenoise = !activeBypass && !engine.gpuOffloadActive && Boolean(prefs.rnnoiseOn);
        const effectiveWorkletDenoise = prefs.engineMode === 'rnnoise_wasm'
          ? !activeBypass
          : (prefs.engineMode === 'transparent' || prefs.engineMode === 'gpu_driver' ? false : useWorkletDenoise);
        rnnoiseNodeRef.current.port.postMessage({
          type: 'config',
          enabled: effectiveWorkletDenoise,
          bypassAll: activeBypass,
          autoLevelOn: Boolean(prefs.autoLevelOn && Math.abs(prefs.inputGainDb) < 0.5),
          noiseGateOn: Boolean(prefs.noiseGateOn),
          gateThresholdDb: prefs.gateThresholdDb,
          gateFloorDb: prefs.gateFloorDb ?? -16,
          dynamicDeEsserOn: Boolean(prefs.dynamicDeEsserOn),
          dynamicDeEsserDb: prefs.dynamicDeEsserDb,
          plosiveGuardOn: Boolean(prefs.plosiveGuardOn),
          deReverbStrength: prefs.deReverbStrength,
          clarityRestore: prefs.clarityRestore || 0,
          loopbackAecOn: prefs.loopbackAecOn !== false,
          loopbackAecMode: prefs.loopbackAecMode || 'aggressive',
          zeroLeakMode: Boolean(prefs.zeroLeakMode),
          zeroLeakFloorDb: prefs.zeroLeakFloorDb ?? -60,
          hfLeakSuppress: prefs.hfLeakSuppress !== false,
          studioNsOn: prefs.studioNsOn !== false,
          transientSuppressOn: prefs.transientSuppressOn !== false,
          tonalCleanerOn: prefs.tonalCleanerOn !== false,
          comfortNoiseOn: prefs.comfortNoiseOn !== false,
          strength: effectiveWorkletDenoise ? prefs.rnnoiseStrength : 0,
          toneGuardOn: prefs.toneGuardOn,
          tonePreserve: prefs.tonePreserve,
          outputGain: dbToGain(prefs.inputGainDb),
          latencyProfile: prefs.latencyProfile
        });
      } catch {}
    }
    if (useDedicatedHost && isActive) {
      const activeVendor = classifyInputMicVendor(prefs.selectedDeviceLabel || liveTrackLabel || '');
      const selectedIsVendorMic = activeVendor === 'nvidia_broadcast' || activeVendor === 'amd_noise_suppression';
      const useWorkletDenoise = !activeBypass && !engine.gpuOffloadActive && !selectedIsVendorMic && Boolean(prefs.rnnoiseOn);
      const effectiveWorkletDenoise = prefs.engineMode === 'rnnoise_wasm'
        ? !activeBypass && !selectedIsVendorMic
        : (prefs.engineMode === 'transparent' || prefs.engineMode === 'gpu_driver' ? false : useWorkletDenoise);
      const safeSyncPrefs = { ...prefs };
      delete safeSyncPrefs.bridgeAutoOn;
      delete safeSyncPrefs.selectedOutputId;
      window.electronAPI?.sendAudioHostCommand?.({
        type: 'config',
        config: {
          ...safeSyncPrefs,
          muted,
          bypassAll: activeBypass,
          listenMode,
          rnnoiseEnabled: effectiveWorkletDenoise
        }
      })?.catch?.(() => {});
    }
  }, [prefs, muted, bypassAll, listenMode, engine.gpuOffloadActive, humDetectedHz, useDedicatedHost, isActive, liveTrackLabel]);

  // Live-apply Browser AEC / WebRTC NS / Auto-Gain constraints on non-Electron fallback path
  const fallbackConstraintKeyRef = useRef('');
  useEffect(() => {
    if (useDedicatedHost || !isActive || !streamRef.current) {
      fallbackConstraintKeyRef.current = '';
      return;
    }
    const nextKey = `${prefs.webrtcNs ? 1 : 0}:${prefs.echoCancel ? 1 : 0}:${prefs.autoGain ? 1 : 0}`;
    if (!fallbackConstraintKeyRef.current) {
      fallbackConstraintKeyRef.current = nextKey;
      return;
    }
    if (fallbackConstraintKeyRef.current === nextKey) return;
    fallbackConstraintKeyRef.current = nextKey;
    const track = streamRef.current.getAudioTracks?.()[0];
    if (track && typeof track.applyConstraints === 'function') {
      track.applyConstraints({
        noiseSuppression: Boolean(prefs.webrtcNs),
        echoCancellation: Boolean(prefs.echoCancel),
        autoGainControl: Boolean(prefs.autoGain)
      }).catch(() => {});
    }
  }, [useDedicatedHost, isActive, prefs.webrtcNs, prefs.echoCancel, prefs.autoGain]);

  // Keep Electron tray alive & unthrottled only while studio is live
  useEffect(() => {
    window.electronAPI?.setVoiceStudioActive?.(isActive)?.catch?.(() => {});
  }, [isActive]);

  // Sync OS-level global hotkeys preference (registered in Electron only while studio is active)
  useEffect(() => {
    window.electronAPI?.setVoiceStudioHotkeys?.(Boolean(prefs.hotkeysEnabled))?.catch?.(() => {});
  }, [prefs.hotkeysEnabled]);

  // Prompt gently for re-calibration if selected input mic changes after a calibration
  useEffect(() => {
    if (!calibration || !lastCalibMicRef.current) return;
    const currentKey = prefs.selectedDeviceId || prefs.selectedDeviceLabel || '';
    if (currentKey && currentKey !== lastCalibMicRef.current) {
      setRecalibrateHint(true);
    }
  }, [prefs.selectedDeviceId, prefs.selectedDeviceLabel, calibration]);

  const cancelCalibration = useCallback(() => {
    if (calibTimerRef.current) {
      clearInterval(calibTimerRef.current);
      calibTimerRef.current = 0;
    }
    calibDataRef.current = { phase: 'idle', quiet: [], speech: [] };
    setCalibStep('idle');
    setCalibSecondsLeft(0);
  }, []);

  const teardownAudioGraph = useCallback((preserveReconnect = false) => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = 0;
    }
    if (recTimerRef.current) {
      clearTimeout(recTimerRef.current);
      recTimerRef.current = 0;
    }
    if (recFailSafeTimerRef.current) {
      clearTimeout(recFailSafeTimerRef.current);
      recFailSafeTimerRef.current = 0;
    }
    if (recCountdownRef.current) {
      clearInterval(recCountdownRef.current);
      recCountdownRef.current = 0;
    }
    cancelCalibration();
    if (bridgeAudioRef.current) {
      try {
        bridgeAudioRef.current.pause();
        bridgeAudioRef.current.srcObject = null;
      } catch {}
    }
    if (monitorAudioRef.current) {
      try {
        monitorAudioRef.current.pause();
        monitorAudioRef.current.srcObject = null;
      } catch {}
    }
    [rawRecRef, cleanRecRef].forEach((ref) => {
      if (ref.current && ref.current.state !== 'inactive') {
        try { ref.current.stop(); } catch {}
      }
      ref.current = null;
    });
    if (rnnoiseNodeRef.current) {
      try { rnnoiseNodeRef.current.port.postMessage({ type: 'dispose' }); } catch {}
      try { rnnoiseNodeRef.current.disconnect(); } catch {}
      rnnoiseNodeRef.current = null;
    }
    [rawCaptureNodeRef, cleanCaptureNodeRef].forEach((ref) => {
      if (ref.current) {
        try { ref.current.port.postMessage({ type: 'stop' }); } catch {}
        try { ref.current.disconnect(); } catch {}
        ref.current = null;
      }
    });
    captureChunksRef.current = { purpose: 'ab', raw: [], clean: [], doneCount: 0, sampleRate: 48000, active: false };
    setHostWavePreview(null);
    humDetectRef.current = { ticks: 0, hits: { 50: 0, 60: 0, 120: 0 }, misses: { 50: 0, 60: 0, 120: 0 }, active: { 50: false, 60: false, 120: false } };
    setHumDetectedHz([]);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try { t.onended = null; } catch {}
        t.stop();
      });
      streamRef.current = null;
    }
    if (ctxRef.current) {
      ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    bridgeDestRef.current = null;
    monitorDestRef.current = null;
    rawRecDestRef.current = null;
    rawAnalyserRef.current = null;
    cleanAnalyserRef.current = null;
    inputGainRef.current = null;
    hpNodeRef.current = null;
    hum50Ref.current = null;
    hum60Ref.current = null;
    hum120Ref.current = null;
    mudCutRef.current = null;
    eqLowRef.current = null;
    eqMidRef.current = null;
    eqHighRef.current = null;
    deEsserRef.current = null;
    gateGainRef.current = null;
    limiterRef.current = null;
    muteGainRef.current = null;
    cleanMonitorGainRef.current = null;
    rawMonitorGainRef.current = null;
    vadRef.current = 0;
    setVadScore(0);
    setWorkletStats(null);
    setRnnoiseReady(false);
    setIsActive(false);
    if (!preserveReconnect) setMuted(false);
    setLiveTrackLabel('');
    setBypassAll(false);
    setBridgeStatus('idle');
    setMonitorStatus('idle');
    setMonitorNote('');
    hostSpectrogramRef.current = { rawBins: null, cleanBins: null, sampleRate: 48000, bypassAll: false, updatedAt: 0 };
    setLiveRateHz(null);
    setTrackRateHz(null);
    setLiveLatencyMs(null);
    setRecording(false);
    setRecordSecondsLeft(0);
    setInputDb(-90);
    setOutputDb(-90);
    setGateOpen(false);
    if (!preserveReconnect) {
      reconnectTargetRef.current = { active: false, deviceId: '', deviceLabel: '' };
      setReconnectState('idle');
      window.electronAPI?.setVoiceStudioActive?.(false)?.catch?.(() => {});
    }
  }, [cancelCalibration]);

  useEffect(() => {
    teardownAudioGraphRef.current = teardownAudioGraph;
  }, [teardownAudioGraph]);

  const stopSession = useCallback(() => {
    manualStopRef.current = true;
    if (useDedicatedHost) {
      window.electronAPI?.sendAudioHostCommand?.({ type: 'stop' })?.catch?.(() => {});
    }
    teardownAudioGraph(false);
  }, [teardownAudioGraph, useDedicatedHost]);

  useEffect(() => () => {
    manualStopRef.current = true;
    teardownAudioGraph(false);
    revokeClearedSampleUndo();
    if (rawSampleUrlRef.current) URL.revokeObjectURL(rawSampleUrlRef.current);
    if (cleanSampleUrlRef.current) URL.revokeObjectURL(cleanSampleUrlRef.current);
  }, [teardownAudioGraph, revokeClearedSampleUndo]);

  const applyFallbackMonitor = useCallback(async (mode, chosenMon, activeBridgeId) => {
    const audioEl = monitorAudioRef.current;
    const dest = monitorDestRef.current;
    const cleanMode = mode === 'raw' || mode === 'clean' ? mode : 'off';
    const cutGains = () => {
      if (ctxRef.current) {
        const t = ctxRef.current.currentTime;
        if (rawMonitorGainRef.current) rawMonitorGainRef.current.gain.setTargetAtTime(0, t, 0.01);
        if (cleanMonitorGainRef.current) cleanMonitorGainRef.current.gain.setTargetAtTime(0, t, 0.01);
      }
      if (audioEl) {
        try { audioEl.pause(); audioEl.srcObject = null; } catch {}
      }
    };
    if (cleanMode === 'off') {
      cutGains();
      setMonitorStatus('idle');
      setMonitorNote('');
      return;
    }
    const nextId = chosenMon?.deviceId || '';
    const nextLabel = chosenMon?.displayLabel || chosenMon?.label || '';
    if (!nextId || !isValidMonitorOutputLabel(nextLabel) || (activeBridgeId && nextId === activeBridgeId)) {
      cutGains();
      setMonitorStatus('blocked');
      setMonitorNote(
        !nextId
          ? 'Pick your real Headphones in Monitor Output to hear Raw / Cleaned (never a virtual cable).'
          : 'Blocked monitor routing into a virtual cable or default alias to prevent mic leak / feedback into Discord.'
      );
      return;
    }
    if (!audioEl || !dest || typeof audioEl.setSinkId !== 'function') {
      cutGains();
      setMonitorStatus('error');
      setMonitorNote('Headphone output routing (setSinkId) unavailable in this browser.');
      return;
    }
    try {
      await audioEl.setSinkId(nextId);
      audioEl.srcObject = dest.stream;
      audioEl.muted = false;
      audioEl.volume = 1.0;
      await audioEl.play();
      if (ctxRef.current) {
        const t = ctxRef.current.currentTime;
        const allow = !liveSettingsRef.current.muted;
        if (rawMonitorGainRef.current) rawMonitorGainRef.current.gain.setTargetAtTime(allow && cleanMode === 'raw' ? 0.85 : 0, t, 0.015);
        if (cleanMonitorGainRef.current) cleanMonitorGainRef.current.gain.setTargetAtTime(allow && cleanMode === 'clean' ? 0.85 : 0, t, 0.015);
      }
      setMonitorStatus('active');
      setMonitorNote(`Monitoring ${cleanMode === 'raw' ? 'Raw' : 'Cleaned'} → "${nextLabel}".`);
    } catch (err) {
      cutGains();
      setMonitorStatus('error');
      setMonitorNote(err?.message || 'Could not play monitor audio to selected Headphones.');
    }
  }, []);

  const startSession = useCallback(async (opts = {}) => {
    const isReconnect = Boolean(opts?.isReconnect);
    if (isActive && !isReconnect) return;
    manualStopRef.current = false;
    setErrorNote('');
    setMicPermissionDenied(false);
    if (!isReconnect) setStatusNote('');
    setRnnoiseLoadNote('');
    if (!navigator?.mediaDevices?.getUserMedia) {
      setErrorNote('Microphone capture is unavailable in this environment.');
      return;
    }
    const { prefs: curPrefs, listenMode: curListen, engine: curEngine } = liveSettingsRef.current;
    const targetDeviceId = typeof opts?.overrideDeviceId === 'string' ? opts.overrideDeviceId : curPrefs.selectedDeviceId;

    // Electron Desktop Mode: run real-time audio inside the isolated bare hidden audio-only window
    // so mainWindow keeps backgroundThrottling: true and hibernates completely in tray (~0% GPU).
    if (useDedicatedHost && window.electronAPI?.sendAudioHostCommand) {
      const targetMicObj = inputDevices.find((d) => d.deviceId === targetDeviceId);
      const targetVendor = classifyInputMicVendor(targetMicObj?.label || curPrefs.selectedDeviceLabel || '');
      const targetIsVendorMic = targetVendor === 'nvidia_broadcast' || targetVendor === 'amd_noise_suppression';
      const vendorPassthrough = autoVoiceRoute?.activeEngine === 'gpu_vendor' || targetIsVendorMic;
      const useWorkletDenoise = !liveSettingsRef.current.bypassAll && !curEngine.gpuOffloadActive && !targetIsVendorMic && Boolean(curPrefs.rnnoiseOn);
      const effectiveWorkletDenoise = curPrefs.engineMode === 'rnnoise_wasm'
        ? !liveSettingsRef.current.bypassAll && !targetIsVendorMic
        : (curPrefs.engineMode === 'transparent' || curPrefs.engineMode === 'gpu_driver' ? false : useWorkletDenoise);
      const outObj = outputDevices.find((o) => o.deviceId === curPrefs.selectedOutputId);
      const validOut = vendorPassthrough
        ? null
        : (outObj && isValidVirtualBridgeOutputLabel(outObj.label) ? outObj : pickPreferredBridgeOutput(outputDevices));
      const candidateMon = monitorDevices.find((o) => o.deviceId === curPrefs.monitorOutputId) || monitorDevices[0] || null;
      const validMon = candidateMon && (!validOut?.deviceId || candidateMon.deviceId !== validOut.deviceId) ? candidateMon : null;
      const res = await window.electronAPI.sendAudioHostCommand({
        type: 'start',
        config: {
          ...curPrefs,
          deviceId: targetDeviceId || '',
          outputId: validOut?.deviceId || '',
          outputLabel: stripChromiumDevicePrefix(validOut?.label || ''),
          monitorOutputId: validMon?.deviceId || '',
          monitorOutputLabel: stripChromiumDevicePrefix(validMon?.label || ''),
          bridgeAutoOn: Boolean(curPrefs.bridgeAutoOn && validOut && !vendorPassthrough),
          muted: Boolean(opts?.isReconnect ? liveSettingsRef.current.muted : false),
          bypassAll: Boolean(liveSettingsRef.current.bypassAll),
          listenMode: opts?.overrideListenMode || curListen,
          rnnoiseEnabled: effectiveWorkletDenoise
        }
      });
      if (!res?.ok) {
        const msg = res?.error || 'Could not launch isolated hidden audio host.';
        setErrorNote(msg);
        return { ok: false, error: msg };
      }
      return { ok: true };
    }

    try {
      const baseConstraints = {
        noiseSuppression: curPrefs.webrtcNs,
        echoCancellation: curPrefs.echoCancel,
        autoGainControl: curPrefs.autoGain,
        channelCount: 1,
        latency: 0.01
      };
      if (targetDeviceId) {
        baseConstraints.deviceId = { exact: targetDeviceId };
      }

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: baseConstraints });
      } catch (constraintErr) {
        // Some Windows drivers reject sampleRate: 48000 / latency: 0.01 — retry with minimal constraints on the exact device.
        const name = String(constraintErr?.name || '');
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') throw constraintErr;
        const fallbackConstraints = {
          noiseSuppression: curPrefs.webrtcNs,
          echoCancellation: curPrefs.echoCancel,
          autoGainControl: curPrefs.autoGain
        };
        if (targetDeviceId) fallbackConstraints.deviceId = { exact: targetDeviceId };
        stream = await navigator.mediaDevices.getUserMedia({ audio: fallbackConstraints });
      }
      streamRef.current = stream;

      const primaryTrack = stream.getAudioTracks()[0];
      const rawTrackLabel = opts?.overrideDeviceLabel || primaryTrack?.label || curPrefs.selectedDeviceLabel || '';
      const isLoopbackTrack = isVirtualLoopbackMicLabel(rawTrackLabel);
      const detectedLabel = isLoopbackTrack ? '' : rawTrackLabel;
      const detectedTrackRate = Number(primaryTrack?.getSettings?.()?.sampleRate) || null;
      setTrackRateHz(detectedTrackRate);
      if (isLoopbackTrack) {
        if (curPrefs.selectedDeviceLabel && isVirtualLoopbackMicLabel(curPrefs.selectedDeviceLabel)) {
          updatePrefs({ selectedDeviceLabel: '' });
        }
        setStatusNote(`Windows Default Recording is set to "${stripChromiumDevicePrefix(rawTrackLabel)}" (a virtual output, not your physical mic). Set your real microphone as Default in Windows Sound Settings.`);
      } else if (detectedLabel && detectedLabel !== curPrefs.selectedDeviceLabel) {
        updatePrefs({ selectedDeviceLabel: detectedLabel });
      }
      reconnectTargetRef.current = { active: false, deviceId: targetDeviceId || '', deviceLabel: detectedLabel };
      setReconnectState('idle');

      // Watch for USB mic unplug / hardware disconnect so we auto-reconnect cleanly on replug
      if (primaryTrack) {
        primaryTrack.onended = () => {
          if (manualStopRef.current) return;
          reconnectTargetRef.current = {
            active: true,
            deviceId: targetDeviceId || '',
            deviceLabel: primaryTrack.label || detectedLabel
          };
          teardownAudioGraph(true);
          setReconnectState('waiting');
          setStatusNote(`${primaryTrack.label || 'Microphone'} disconnected — waiting to auto-reconnect when plugged back in.`);
          onLogRef.current?.({
            title: 'Microphone disconnected',
            type: 'warn',
            message: 'Voice Studio is waiting for your USB mic to reconnect.'
          });
        };
      }

      refreshDevices();
      // Short follow-up re-scan so Chromium IPC cache populates real device labels after capture starts
      setTimeout(() => { refreshDevices(); }, 180);

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const profileCfg = RING_BUFFER_PROFILES.find((p) => p.id === curPrefs.latencyProfile) || RING_BUFFER_PROFILES[1];
      let ctx;
      try {
        ctx = new AudioCtx({ latencyHint: profileCfg.latencyHint });
      } catch {
        ctx = new AudioCtx({ latencyHint: 'interactive' });
      }
      ctxRef.current = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaStreamSource(stream);

      // Raw signal tap (for Raw meter, Headphone A/B monitor, and waveform visualizer)
      const rawAnalyser = ctx.createAnalyser();
      rawAnalyser.fftSize = 2048;
      rawAnalyser.smoothingTimeConstant = 0.65;
      rawAnalyserRef.current = rawAnalyser;
      // Passive 8192-sample window (~170 ms @ 48 kHz) gives sharp 5.86 Hz resolution for 50 vs 60 Hz hum detection
      const rawHumAnalyser = ctx.createAnalyser();
      rawHumAnalyser.fftSize = 8192;
      source.connect(rawHumAnalyser);
      const rawMonitor = ctx.createGain();
      rawMonitor.gain.value = 0;
      rawMonitorGainRef.current = rawMonitor;
      const monitorDest = ctx.createMediaStreamDestination();
      monitorDestRef.current = monitorDest;
      const rawRecDest = ctx.createMediaStreamDestination();
      rawRecDestRef.current = rawRecDest;

      source.connect(rawAnalyser);
      rawAnalyser.connect(rawMonitor);
      rawMonitor.connect(monitorDest);
      source.connect(rawRecDest);

      // Processed chain: Input Gain -> High-Pass -> Tone/Leveler Worklet -> 3-Band EQ -> De-Esser -> Gate -> Soft Limiter -> Mute
      const inputGain = ctx.createGain();
      inputGain.gain.value = dbToGain(curPrefs.inputGainDb);
      inputGainRef.current = inputGain;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = curPrefs.highPassOn ? curPrefs.highPassHz : 20;
      hp.Q.value = 0.707;
      hpNodeRef.current = hp;

      // Surgical 50/60/120 Hz ground-hum notch filters (flat peaking gain=0 no-op when inactive — never Q=0.001 notch!)
      const useHumInit = Boolean(curPrefs.humFilterOn);
      const makeHumNotch = (freq) => {
        const n = ctx.createBiquadFilter();
        n.frequency.value = freq;
        if (useHumInit) {
          n.type = 'notch';
          n.Q.value = PODCAST_MASTERING_PROFILE.humNotchQ;
          n.gain.value = 0;
        } else {
          n.type = 'peaking';
          n.Q.value = 1;
          n.gain.value = 0;
        }
        return n;
      };
      const hum50 = makeHumNotch(PODCAST_MASTERING_PROFILE.humNotchHz[0]);
      const hum60 = makeHumNotch(PODCAST_MASTERING_PROFILE.humNotchHz[1]);
      const hum120 = makeHumNotch(PODCAST_MASTERING_PROFILE.humNotchHz[2]);
      hum50Ref.current = hum50;
      hum60Ref.current = hum60;
      hum120Ref.current = hum120;

      // Light mud cut at 280 Hz keeps voice clear and podcast-crisp without thinning chest tone
      const mudCut = ctx.createBiquadFilter();
      mudCut.type = 'peaking';
      mudCut.frequency.value = PODCAST_MASTERING_PROFILE.mudCutHz;
      mudCut.Q.value = PODCAST_MASTERING_PROFILE.mudCutQ;
      mudCut.gain.value = curPrefs.eqOn ? PODCAST_MASTERING_PROFILE.mudCutDb : 0;
      mudCutRef.current = mudCut;

      // Optional dedicated AudioWorklet RNNoise WASM processor (zero allocations on audio thread)
      let rnnoiseNode = null;
      if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        try {
          await ctx.audioWorklet.addModule('./rnnoise-worklet.js');
          if (!wasmBytesRef.current) {
            const resp = await fetch('./rnnoise.wasm');
            if (resp.ok) wasmBytesRef.current = await resp.arrayBuffer();
          }
          if (wasmBytesRef.current) {
            const useWorkletDenoise = !liveSettingsRef.current.bypassAll && !curEngine.gpuOffloadActive && Boolean(curPrefs.rnnoiseOn);
            const effectiveWorkletDenoise = curPrefs.engineMode === 'rnnoise_wasm'
              ? !liveSettingsRef.current.bypassAll
              : (curPrefs.engineMode === 'transparent' || curPrefs.engineMode === 'gpu_driver' ? false : useWorkletDenoise);
            rnnoiseNode = new AudioWorkletNode(ctx, 'rnnoise-worklet', {
              numberOfInputs: 1,
              numberOfOutputs: 1,
              outputChannelCount: [1],
                processorOptions: {
                  enabled: effectiveWorkletDenoise,
                  bypassAll: Boolean(liveSettingsRef.current.bypassAll),
                  autoLevelOn: Boolean(curPrefs.autoLevelOn && Math.abs(curPrefs.inputGainDb) < 0.5),
                  noiseGateOn: Boolean(curPrefs.noiseGateOn),
                  gateThresholdDb: curPrefs.gateThresholdDb,
                  gateFloorDb: curPrefs.gateFloorDb ?? -16,
                  dynamicDeEsserOn: Boolean(curPrefs.dynamicDeEsserOn),
                  dynamicDeEsserDb: curPrefs.dynamicDeEsserDb,
                  plosiveGuardOn: Boolean(curPrefs.plosiveGuardOn),
                  deReverbStrength: curPrefs.deReverbStrength,
                  clarityRestore: curPrefs.clarityRestore || 0,
                  loopbackAecOn: curPrefs.loopbackAecOn !== false,
                  loopbackAecMode: curPrefs.loopbackAecMode || 'aggressive',
                  zeroLeakMode: Boolean(curPrefs.zeroLeakMode),
                  zeroLeakFloorDb: curPrefs.zeroLeakFloorDb ?? -60,
                  hfLeakSuppress: curPrefs.hfLeakSuppress !== false,
                  studioNsOn: curPrefs.studioNsOn !== false,
                  transientSuppressOn: curPrefs.transientSuppressOn !== false,
                  tonalCleanerOn: curPrefs.tonalCleanerOn !== false,
                  comfortNoiseOn: curPrefs.comfortNoiseOn !== false,
                  strength: effectiveWorkletDenoise ? curPrefs.rnnoiseStrength : 0,
                  toneGuardOn: curPrefs.toneGuardOn,
                  tonePreserve: curPrefs.tonePreserve,
                  outputGain: dbToGain(curPrefs.inputGainDb),
                  latencyProfile: curPrefs.latencyProfile
                }
              });
              rnnoiseNode.port.onmessage = (ev) => {
                const msg = ev.data;
                if (!msg) return;
                if (msg.type === 'ready') {
                  setRnnoiseReady(Boolean(msg.ok));
                } else if (msg.type === 'vad') {
                  vadRef.current = Number(msg.value) || 0;
                } else if (msg.type === 'stats') {
                  if (document.visibilityState === 'visible') {
                    setWorkletStats({
                      processUsAvg: msg.processUsAvg,
                      processUsPeak: msg.processUsPeak,
                      budgetPct: msg.budgetPct,
                      queueDelayMs: msg.queueDelayMs,
                      bufferFillMs: msg.bufferFillMs ?? msg.queueDelayMs,
                      driftPpm: msg.driftPpm ?? 0,
                      ringFillPct: msg.ringFillPct ?? 0,
                      underruns: msg.underruns,
                      overruns: msg.overruns,
                      clipCount: msg.clipCount ?? 0,
                      noiseFloorDb: msg.noiseFloorDb ?? -90,
                      snrDb: msg.snrDb ?? 0,
                      deEssCutDb: msg.deEssCutDb ?? 0,
                      plosiveCutDb: msg.plosiveCutDb ?? 0,
                      deReverbCutDb: msg.deReverbCutDb ?? 0,
                      aecActive: Boolean(msg.aecActive),
                      aecRefDb: msg.aecRefDb ?? -90,
                      aecEchoCutDb: msg.aecEchoCutDb ?? 0,
                      hfLeakCutDb: msg.hfLeakCutDb ?? 0,
                      leakGateState: msg.leakGateState || 'open',
                      aecDelayMs: msg.aecDelayMs ?? 0,
                      aecDoubleTalk: Boolean(msg.aecDoubleTalk),
                      toneMatchPct: msg.toneMatchPct ?? 100,
                      activeMixPct: msg.activeMixPct ?? Math.round(curPrefs.rnnoiseStrength * 100),
                      peakDbfs: msg.peakDbfs ?? -90,
                      levelerDb: msg.levelerDb ?? 0,
                      latencyProfile: msg.latencyProfile
                    });
                  }
                } else if (msg.type === 'error') {
                  setRnnoiseLoadNote(msg.message || 'RNNoise worklet bypassed.');
                }
              };
              // Keep inputGain transparent so RNNoise VAD sees clean nominal audio
              inputGain.gain.value = 1.0;
              // Send a cloned ArrayBuffer so cached bytes stay intact across restarts
              const copy = wasmBytesRef.current.slice(0);
              rnnoiseNode.port.postMessage({ type: 'init', wasmBytes: copy }, [copy]);
              rnnoiseNode.port.postMessage({
                type: 'config',
                enabled: effectiveWorkletDenoise,
                bypassAll: Boolean(liveSettingsRef.current.bypassAll),
                autoLevelOn: Boolean(curPrefs.autoLevelOn && Math.abs(curPrefs.inputGainDb) < 0.5),
                noiseGateOn: Boolean(curPrefs.noiseGateOn),
                gateThresholdDb: curPrefs.gateThresholdDb,
                gateFloorDb: curPrefs.gateFloorDb ?? -16,
                dynamicDeEsserOn: Boolean(curPrefs.dynamicDeEsserOn),
                dynamicDeEsserDb: curPrefs.dynamicDeEsserDb,
                plosiveGuardOn: Boolean(curPrefs.plosiveGuardOn),
                deReverbStrength: curPrefs.deReverbStrength,
                clarityRestore: curPrefs.clarityRestore || 0,
                loopbackAecOn: curPrefs.loopbackAecOn !== false,
                loopbackAecMode: curPrefs.loopbackAecMode || 'aggressive',
                zeroLeakMode: Boolean(curPrefs.zeroLeakMode),
                zeroLeakFloorDb: curPrefs.zeroLeakFloorDb ?? -60,
                hfLeakSuppress: curPrefs.hfLeakSuppress !== false,
                studioNsOn: curPrefs.studioNsOn !== false,
                transientSuppressOn: curPrefs.transientSuppressOn !== false,
                tonalCleanerOn: curPrefs.tonalCleanerOn !== false,
                comfortNoiseOn: curPrefs.comfortNoiseOn !== false,
                strength: effectiveWorkletDenoise ? curPrefs.rnnoiseStrength : 0,
                toneGuardOn: curPrefs.toneGuardOn,
                tonePreserve: curPrefs.tonePreserve,
                outputGain: dbToGain(curPrefs.inputGainDb),
                latencyProfile: curPrefs.latencyProfile
              });
              rnnoiseNodeRef.current = rnnoiseNode;
          }
        } catch {
          rnnoiseNode = null;
          setRnnoiseReady(false);
          setRnnoiseLoadNote('RNNoise AudioWorklet unavailable here — running lightweight Web Audio filters.');
        }
      }

      const eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = 180;
      eqLow.gain.value = curPrefs.eqOn ? curPrefs.eqLowDb : 0;
      eqLowRef.current = eqLow;

      const eqMid = ctx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = PODCAST_MASTERING_PROFILE.presenceHz;
      eqMid.Q.value = PODCAST_MASTERING_PROFILE.presenceQ;
      eqMid.gain.value = curPrefs.eqOn ? curPrefs.eqMidDb : 0;
      eqMidRef.current = eqMid;

      const eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = 5000;
      eqHigh.gain.value = curPrefs.eqOn ? curPrefs.eqHighDb : 0;
      eqHighRef.current = eqHigh;

      const deEsser = ctx.createBiquadFilter();
      deEsser.type = 'peaking';
      deEsser.frequency.value = 6500;
      deEsser.Q.value = 2.2;
      deEsser.gain.value = curPrefs.deEsserOn ? curPrefs.deEsserDb : 0;
      deEsserRef.current = deEsser;

      const gate = ctx.createGain();
      gate.gain.value = 1;
      gateGainRef.current = gate;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = curPrefs.limiterOn ? -0.8 : 0;
      limiter.knee.value = curPrefs.limiterOn ? 2 : 0;
      limiter.ratio.value = curPrefs.limiterOn ? 20 : 1;
      limiter.attack.value = 0.001;
      limiter.release.value = 0.08;
      // Single limiter invariant: let worklet own soft-knee -0.5 dBFS limiting when loaded
      if (rnnoiseNode) {
        limiter.threshold.value = 0;
        limiter.knee.value = 0;
        limiter.ratio.value = 1;
      }
      limiterRef.current = limiter;

      const muteGain = ctx.createGain();
      muteGain.gain.value = 1;
      muteGainRef.current = muteGain;

      const cleanAnalyser = ctx.createAnalyser();
      cleanAnalyser.fftSize = 1024;
      cleanAnalyser.smoothingTimeConstant = 0.65;
      cleanAnalyserRef.current = cleanAnalyser;

      const cleanMonitor = ctx.createGain();
      cleanMonitor.gain.value = 0;
      cleanMonitorGainRef.current = cleanMonitor;

      const bridgeDest = ctx.createMediaStreamDestination();
      bridgeDestRef.current = bridgeDest;

      // Connect graph cleanly: inputGain -> HPF -> 50/60/120 Hz hum notches -> RNNoise -> mud cut -> EQ -> de-esser -> soft gate -> true-peak ceiling
      source.connect(inputGain);
      inputGain.connect(hp);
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
      deEsser.connect(gate);
      gate.connect(limiter);
      limiter.connect(muteGain);
      muteGain.connect(cleanAnalyser);
      cleanAnalyser.connect(cleanMonitor);
      cleanMonitor.connect(monitorDestRef.current);
      cleanAnalyser.connect(bridgeDest);

      // Optional lossless PCM capture taps for loudness-matched A/B & WAV export (zero audio change)
      if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        try {
          await ctx.audioWorklet.addModule('./pcm-capture-worklet.js');
          const silentSink = ctx.createGain();
          silentSink.gain.value = 0;
          silentSink.connect(ctx.destination);

          const makeCap = (slot) => {
            const node = new AudioWorkletNode(ctx, 'pcm-capture-worklet', {
              numberOfInputs: 1,
              numberOfOutputs: 1,
              outputChannelCount: [1]
            });
            node.port.onmessage = (ev) => {
              const msg = ev?.data;
              if (!msg) return;
              const cap = captureChunksRef.current;
              if (!cap.active) return;
              if (msg.type === 'chunk' && msg.data) {
                cap[slot].push(msg.data);
              } else if (msg.type === 'done') {
                cap.doneCount += 1;
                if (cap.doneCount >= 2) {
                  cap.active = false;
                  if (recTimerRef.current) {
                    clearTimeout(recTimerRef.current);
                    recTimerRef.current = 0;
                  }
                  if (recCountdownRef.current) {
                    clearInterval(recCountdownRef.current);
                    recCountdownRef.current = 0;
                  }
                  const rawPcm = concatFloat32Chunks(cap.raw);
                  const cleanPcm = concatFloat32Chunks(cap.clean);
                  const sr = cap.sampleRate || 48000;
                  const match = computeLoudnessMatchGains(rawPcm, cleanPcm, sr);
                  const rawWav = encodeMonoWavPcm16(rawPcm, sr, 1.0);
                  const cleanWav = encodeMonoWavPcm16(cleanPcm, sr, 1.0);
                  rawWavBufRef.current = rawWav;
                  cleanWavBufRef.current = cleanWav;
                  revokeClearedSampleUndo();
                  if (rawSampleUrlRef.current) URL.revokeObjectURL(rawSampleUrlRef.current);
                  if (cleanSampleUrlRef.current) URL.revokeObjectURL(cleanSampleUrlRef.current);
                  setRawSampleUrl(URL.createObjectURL(new Blob([rawWav], { type: 'audio/wav' })));
                  setCleanSampleUrl(URL.createObjectURL(new Blob([cleanWav], { type: 'audio/wav' })));
                  setLoudnessMatch(match);
                  setCaptureInfo({
                    durationSec: Math.round((rawPcm.length / sr) * 10) / 10,
                    rawPeakDb: match.raw.peakDb,
                    isSilent: match.raw.peakDb <= -75,
                    sampleCount: rawPcm.length
                  });
                  setSampleFormat('wav');
                  setRecordSecondsLeft(0);
                  setRecording(false);
                  const khzLabel = (sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1);
                  setStatusNote(`Lossless ${khzLabel} kHz WAV samples ready — loudness matching enabled for fair A/B.`);
                }
              }
            };
            node.connect(silentSink);
            return node;
          };

          const rawCap = makeCap('raw');
          const cleanCap = makeCap('clean');
          source.connect(rawCap);
          cleanAnalyser.connect(cleanCap);
          rawCaptureNodeRef.current = rawCap;
          cleanCaptureNodeRef.current = cleanCap;
        } catch {
          rawCaptureNodeRef.current = null;
          cleanCaptureNodeRef.current = null;
        }
      }

      const baseLat = Number(ctx.baseLatency) || 0;
      const outLat = Number(ctx.outputLatency) || 0;
      const totalLatMs = baseLat + outLat > 0 ? Math.round((baseLat + outLat) * 1000 * 10) / 10 : null;
      setLiveRateHz(ctx.sampleRate);
      setLiveLatencyMs(totalLatMs);

      // Low-load ~12 Hz (80 ms) meter + adaptive gate + calibration sampling loop
      const rawBuf = new Float32Array(rawAnalyser.fftSize);
      const rawHumBuf = new Float32Array(rawHumAnalyser.fftSize);
      const cleanBuf = new Float32Array(cleanAnalyser.fftSize);
      let silentTicks = 0;
      let warnedSilence = false;
      timerRef.current = window.setInterval(() => {
        if (!rawAnalyserRef.current || !cleanAnalyserRef.current || !ctxRef.current) return;
        rawAnalyserRef.current.getFloatTimeDomainData(rawBuf);
        cleanAnalyserRef.current.getFloatTimeDomainData(cleanBuf);

        let sumRaw = 0;
        for (let i = 0; i < rawBuf.length; i += 1) sumRaw += rawBuf[i] * rawBuf[i];
        const rawDbVal = rmsToDb(Math.sqrt(sumRaw / rawBuf.length));

        let sumClean = 0;
        for (let i = 0; i < cleanBuf.length; i += 1) sumClean += cleanBuf[i] * cleanBuf[i];
        const cleanDbVal = rmsToDb(Math.sqrt(sumClean / cleanBuf.length));

        const s = liveSettingsRef.current;
        if (!s.muted && rawDbVal <= -88) {
          silentTicks += 1;
          if (silentTicks >= 32 && !warnedSilence) {
            warnedSilence = true;
            const liveTrack = streamRef.current?.getAudioTracks?.()[0];
            const micName = stripChromiumDevicePrefix(liveTrack?.label || detectedLabel || 'selected mic');
            const mutedTag = liveTrack?.muted ? ' (track reported muted by Windows)' : '';
            setStatusNote(`No audio signal from "${micName}"${mutedTag}. Check your mic mute switch, Windows Input volume, or select your active mic above.`);
          }
        } else if (rawDbVal > -85) {
          silentTicks = 0;
          warnedSilence = false;
        }
        const rnnoiseActive = Boolean(rnnoiseNodeRef.current && !s.engine.gpuOffloadActive && s.prefs.rnnoiseOn);
        const workletOwnsGate = Boolean(rnnoiseNodeRef.current);
        const targetGain = workletOwnsGate
          ? 1.0 // Zero 80 ms main-thread gain wobble: worklet owns audio-thread gating
          : computeGateTargetGain(rawDbVal, {
              noiseGateOn: s.prefs.noiseGateOn,
              gateThresholdDb: s.prefs.gateThresholdDb,
              bypassAll: s.bypassAll,
              rnnoiseActive
            });
        const shouldOpen = workletOwnsGate
          ? (vadRef.current >= 0.45 || rawDbVal >= s.prefs.gateThresholdDb)
          : targetGain >= 0.99;
        if (shouldOpen !== gateStateRef.current) {
          gateStateRef.current = shouldOpen;
          setGateOpen(shouldOpen);
        }
        gateGainRef.current?.gain.setTargetAtTime(targetGain, ctxRef.current.currentTime, shouldOpen ? 0.005 : 0.055);

        // Passive auto-hum detector (~2 Hz): engages 50/60/120 Hz notch strictly when real hum persists
        const hd = humDetectRef.current;
        hd.ticks += 1;
        if (hd.ticks >= 6) {
          hd.ticks = 0;
          if (!s.bypassAll && s.prefs.humAutoDetect && !s.prefs.humFilterOn) {
            rawHumAnalyser.getFloatTimeDomainData(rawHumBuf);
            const det = detectMainsHumFrequencies(rawHumBuf, ctxRef.current.sampleRate);
            let changed = false;
            [50, 60, 120].forEach((hz) => {
              const hit = det.detectedHz.includes(hz);
              if (hit) {
                hd.hits[hz] = Math.min(5, hd.hits[hz] + 1);
                hd.misses[hz] = 0;
                if (hd.hits[hz] >= 3 && !hd.active[hz]) {
                  hd.active[hz] = true;
                  changed = true;
                }
              } else {
                hd.hits[hz] = 0;
                hd.misses[hz] = Math.min(5, hd.misses[hz] + 1);
                if (hd.misses[hz] >= 4 && hd.active[hz]) {
                  hd.active[hz] = false;
                  changed = true;
                }
              }
            });
            if (changed) {
              const nextHz = [50, 60, 120].filter((hz) => hd.active[hz]);
              setHumDetectedHz(nextHz);
            }
          }
        }

        if (calibDataRef.current.phase === 'quiet') {
          calibDataRef.current.quiet.push(rawDbVal);
        } else if (calibDataRef.current.phase === 'speech') {
          calibDataRef.current.speech.push(rawDbVal);
        }

        // Skip React UI meter re-renders while window is minimized/hidden in tray
        if (document.visibilityState === 'visible') {
          setInputDb(rawDbVal);
          setOutputDb(cleanDbVal);
          setVadScore(vadRef.current);
        }
      }, 80);

      setIsActive(true);
      setMuted(false);
      if (curPrefs.bridgeAutoOn && curPrefs.selectedOutputId) {
        await applyBridgeSink(true, curPrefs.selectedOutputId);
      }
      const effectiveListen = opts?.overrideListenMode || curListen;
      if (effectiveListen === 'raw' || effectiveListen === 'clean') {
        const chosenMon = monitorDevices.find((o) => o.deviceId === curPrefs.monitorOutputId) || monitorDevices[0] || null;
        await applyFallbackMonitor(effectiveListen, chosenMon, curPrefs.selectedOutputId);
      }
      setStatusNote(
        curEngine.gpuOffloadActive
          ? `${curEngine.shortLabel} active at ${(ctx.sampleRate / 1000).toFixed(0)} kHz — GPU driver handling denoising.`
          : `${curEngine.shortLabel} at ${(ctx.sampleRate / 1000).toFixed(0)} kHz${totalLatMs !== null ? ` (~${totalLatMs} ms)` : ''} — lightweight voice shaping live (no CPU neural suppressor).`
      );
      onLogRef.current?.({
        title: 'Voice Studio started',
        type: 'info',
        message: `${curEngine.label} active at ${ctx.sampleRate} Hz.`
      });
    } catch (err) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      setMicPermissionDenied(denied);
      setErrorNote(
        denied
          ? 'Microphone permission was denied. Allow mic access in Windows Privacy settings to start Voice Studio.'
          : (err?.message || 'Could not start microphone session.')
      );
      stopSession();
    }
  }, [isActive, refreshDevices, applyBridgeSink, applyFallbackMonitor, stopSession, teardownAudioGraph, updatePrefs, inputDevices, outputDevices, monitorDevices, useDedicatedHost, revokeClearedSampleUndo, autoVoiceRoute?.activeEngine]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => !prev);
  }, []);

  const toggleBypassAll = useCallback(() => {
    setBypassAll((prev) => !prev);
  }, []);

  const setMonitorOutput = useCallback((deviceId) => {
    const found = monitorDevices.find((d) => d.deviceId === deviceId);
    const nextId = found ? found.deviceId : '';
    const nextLabel = found ? found.displayLabel : '';
    updatePrefs({ monitorOutputId: nextId });
    if (isActive && listenMode !== 'off') {
      if (useDedicatedHost) {
        window.electronAPI?.sendAudioHostCommand?.({
          type: 'monitor',
          mode: listenMode,
          outputId: nextId,
          outputLabel: nextLabel
        })?.catch?.(() => {});
      } else {
        applyFallbackMonitor(listenMode, found || null, liveSettingsRef.current.prefs.selectedOutputId);
      }
    }
  }, [monitorDevices, updatePrefs, useDedicatedHost, isActive, listenMode, applyFallbackMonitor]);

  const setListenMode = useCallback((mode) => {
    const nextMode = mode === 'raw' || mode === 'clean' ? mode : 'off';
    setListenModeRaw(nextMode);
    if (nextMode === 'off') {
      setMonitorStatus('idle');
      setMonitorNote('');
      if (useDedicatedHost && isActive) {
        window.electronAPI?.sendAudioHostCommand?.({ type: 'monitor', mode: 'off', outputId: '', outputLabel: '' })?.catch?.(() => {});
      } else if (!useDedicatedHost && isActive) {
        applyFallbackMonitor('off', null, '');
      }
      return;
    }
    const chosen = monitorDevices.find((d) => d.deviceId === liveSettingsRef.current.prefs.monitorOutputId) || monitorDevices[0] || null;
    if (!isActive) {
      startSessionRef.current?.({ overrideListenMode: nextMode });
      return;
    }
    if (useDedicatedHost) {
      window.electronAPI?.sendAudioHostCommand?.({
        type: 'monitor',
        mode: nextMode,
        outputId: chosen?.deviceId || '',
        outputLabel: chosen?.displayLabel || ''
      })?.catch?.(() => {});
    } else {
      applyFallbackMonitor(nextMode, chosen, liveSettingsRef.current.prefs.selectedOutputId);
    }
  }, [monitorDevices, useDedicatedHost, isActive, applyFallbackMonitor]);

  const setSpectrogramVisible = useCallback((enabled) => {
    if (!useDedicatedHost) return;
    window.electronAPI?.sendAudioHostCommand?.({ type: 'want_spectrogram', enabled: Boolean(enabled) })?.catch?.(() => {});
  }, [useDedicatedHost]);

  // Listen to safe OS-level global shortcuts from Electron main process
  useEffect(() => {
    const unsub = window.electronAPI?.onVoiceStudioHotkey?.((payload) => {
      if (!payload || !isActive) return;
      if (payload.action === 'toggle_mute') {
        setMuted((prev) => !prev);
      } else if (payload.action === 'toggle_bypass') {
        setBypassAll((prev) => !prev);
      }
    });
    return typeof unsub === 'function' ? unsub : undefined;
  }, [isActive]);

  // 2-step calibration: Step 1 quiet floor (3s) -> Step 2 normal talking (3s)
  const runTwoStepCalibration = useCallback(() => {
    if (!isActive || calibStep === 'quiet' || calibStep === 'speech') return;
    cancelCalibration();
    setCalibration(null);
    setRecalibrateHint(false);
    // Guarantee hidden audio host streams raw inputDb meters during the 6s measurement
    if (useDedicatedHost && window.electronAPI?.sendAudioHostCommand) {
      window.electronAPI.sendAudioHostCommand({ type: 'want_meters', enabled: true })?.catch?.(() => {});
    }
    calibDataRef.current = { phase: 'quiet', quiet: [], speech: [] };
    setCalibStep('quiet');
    setCalibSecondsLeft(3);
    setStatusNote('Step 1/2: Stay quiet for 3 seconds to measure your room noise floor...');

    let ticks = 0;
    calibTimerRef.current = window.setInterval(() => {
      ticks += 1;
      if (ticks < 3) {
        setCalibSecondsLeft(3 - ticks);
        return;
      }
      if (ticks === 3) {
        calibDataRef.current.phase = 'speech';
        setCalibStep('speech');
        setCalibSecondsLeft(3);
        setStatusNote('Step 2/2: Talk normally for 3 seconds so we can balance your gain & gate...');
        return;
      }
      if (ticks < 6) {
        setCalibSecondsLeft(6 - ticks);
        return;
      }
      clearInterval(calibTimerRef.current);
      calibTimerRef.current = 0;
      const { quiet, speech } = calibDataRef.current;
      calibDataRef.current = { phase: 'idle', quiet: [], speech: [] };
      const res = computeTwoStepCalibration(quiet, speech);
      lastCalibMicRef.current = liveSettingsRef.current.prefs.selectedDeviceId || liveSettingsRef.current.prefs.selectedDeviceLabel || '';
      setRecalibrateHint(false);
      setCalibration(res);
      setCalibStep('done');
      setCalibSecondsLeft(0);
      setStatusNote(`Calibration ready: Gate ${res.recommendedGateDb} dB · Gain ${res.recommendedGainDb >= 0 ? '+' : ''}${res.recommendedGainDb} dB · Discord ${res.discordSensitivityDb} dB.`);
    }, 1000);
  }, [isActive, calibStep, cancelCalibration, useDedicatedHost]);

  const applyCalibration = useCallback((overrides = null) => {
    if (!calibration) return;
    const applyGain = overrides?.applyGain !== false;
    const applyGate = overrides?.applyGate !== false;
    const applyDepth = overrides?.applyDepth !== false;
    const patch = {};
    const appliedParts = [];
    if (applyGate) {
      patch.noiseGateOn = true;
      patch.gateThresholdDb = calibration.recommendedGateDb;
      appliedParts.push(`gate ${calibration.recommendedGateDb} dB`);
    }
    if (applyDepth && Number.isFinite(calibration.recommendedGateFloorDb)) {
      patch.noiseGateOn = true;
      patch.gateFloorDb = calibration.recommendedGateFloorDb;
      appliedParts.push(`depth ${calibration.recommendedGateFloorDb} dB`);
    }
    if (applyGain) {
      patch.inputGainDb = calibration.recommendedGainDb;
      appliedParts.push(`gain ${calibration.recommendedGainDb >= 0 ? '+' : ''}${calibration.recommendedGainDb} dB`);
    }
    if (Object.keys(patch).length === 0) return;
    updatePrefs(patch);
    setRecalibrateHint(false);
    setStatusNote(`Applied Auto-Tune: ${appliedParts.join(' · ')}.`);
  }, [calibration, updatePrefs]);

  const stopSampleRecording = useCallback(() => {
    if (recTimerRef.current) {
      clearTimeout(recTimerRef.current);
      recTimerRef.current = 0;
    }
    if (recFailSafeTimerRef.current) {
      clearTimeout(recFailSafeTimerRef.current);
      recFailSafeTimerRef.current = 0;
    }
    if (recCountdownRef.current) {
      clearInterval(recCountdownRef.current);
      recCountdownRef.current = 0;
    }
    setRecordSecondsLeft(0);
    if (captureChunksRef.current.active) {
      try { rawCaptureNodeRef.current?.port?.postMessage({ type: 'stop' }); } catch {}
      try { cleanCaptureNodeRef.current?.port?.postMessage({ type: 'stop' }); } catch {}
    }
    if (rawRecRef.current && rawRecRef.current.state !== 'inactive') {
      try { rawRecRef.current.stop(); } catch {}
    }
    if (cleanRecRef.current && cleanRecRef.current.state !== 'inactive') {
      try { cleanRecRef.current.stop(); } catch {}
    }
  }, []);

  const clearComparisonSamples = useCallback(() => {
    const prevRawUrl = rawSampleUrlRef.current;
    const prevCleanUrl = cleanSampleUrlRef.current;
    if (prevRawUrl || prevCleanUrl) {
      revokeClearedSampleUndo();
      clearedSampleUndoRef.current = {
        rawSampleUrl: prevRawUrl,
        cleanSampleUrl: prevCleanUrl,
        rawWavBuf: rawWavBufRef.current,
        cleanWavBuf: cleanWavBufRef.current,
        loudnessMatch,
        captureInfo,
        sampleFormat,
        lastExportPath
      };
      setHasClearedSampleUndo(true);
    }
    rawWavBufRef.current = null;
    cleanWavBufRef.current = null;
    setLastExportPath('');
    setRawSampleUrl('');
    setCleanSampleUrl('');
    setLoudnessMatch(null);
    setCaptureInfo(null);
    setSampleFormat('none');
    setStatusNote('Cleared comparison samples — click Undo Clear to restore.');
  }, [revokeClearedSampleUndo, loudnessMatch, captureInfo, sampleFormat, lastExportPath]);

  const undoClearComparisonSamples = useCallback(() => {
    const held = clearedSampleUndoRef.current;
    if (!held) return;
    clearedSampleUndoRef.current = null;
    setHasClearedSampleUndo(false);
    rawWavBufRef.current = held.rawWavBuf || null;
    cleanWavBufRef.current = held.cleanWavBuf || null;
    setRawSampleUrl(held.rawSampleUrl || '');
    setCleanSampleUrl(held.cleanSampleUrl || '');
    setLoudnessMatch(held.loudnessMatch || null);
    setCaptureInfo(held.captureInfo || null);
    setSampleFormat(held.sampleFormat || 'none');
    setLastExportPath(held.lastExportPath || '');
    setStatusNote('Restored your previous 30-second comparison take.');
  }, []);

  const dismissClearedSampleUndo = useCallback(() => {
    revokeClearedSampleUndo();
  }, [revokeClearedSampleUndo]);

  const arrayBufferToBase64 = useCallback((buf) => {
    const bytes = new Uint8Array(buf);
    const chunk = 0x8000;
    let bin = '';
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }, []);

  const saveWavViaNativeDialog = useCallback(async (wavBuf, fallbackUrl, filename, kind) => {
    setErrorNote('');
    setExportingKind(kind);
    try {
      let buf = wavBuf;
      if (!buf && fallbackUrl) {
        const resp = await fetch(fallbackUrl);
        if (resp.ok) buf = await resp.arrayBuffer();
      }
      if (buf && window.electronAPI?.saveWavFile && !filename.toLowerCase().endsWith('.webm')) {
        const base64 = arrayBufferToBase64(buf);
        const res = await window.electronAPI.saveWavFile({ filename, base64 });
        if (res?.ok && !res.canceled && res.filePath) {
          setLastExportPath(res.filePath);
          setStatusNote(`Saved ${filename} to ${res.filePath}`);
          return res;
        }
        if (res?.canceled) return res;
        if (!res?.fallbackBrowser) {
          setErrorNote(res?.error || `Could not export ${filename}.`);
          return res;
        }
      }
      // Browser preview fallback only
      if (fallbackUrl && typeof document !== 'undefined') {
        const a = document.createElement('a');
        a.href = fallbackUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setStatusNote(`Downloaded ${filename}.`);
      } else {
        setErrorNote('Record a 30-second sample first before exporting WAV.');
      }
      return { ok: false };
    } catch (err) {
      setErrorNote(err?.message || `Failed to export ${filename}.`);
      return { ok: false, error: err?.message };
    } finally {
      setExportingKind('');
    }
  }, [arrayBufferToBase64]);

  const downloadRawWav = useCallback(() => (
    saveWavViaNativeDialog(rawWavBufRef.current, rawSampleUrlRef.current, `voice-studio-raw.${sampleFormat === 'webm' ? 'webm' : 'wav'}`, 'raw')
  ), [saveWavViaNativeDialog, sampleFormat]);

  const downloadCleanWav = useCallback(() => (
    saveWavViaNativeDialog(cleanWavBufRef.current, cleanSampleUrlRef.current, `voice-studio-enhanced.${sampleFormat === 'webm' ? 'webm' : 'wav'}`, 'clean')
  ), [saveWavViaNativeDialog, sampleFormat]);

  const exportVoiceReport = useCallback(async () => {
    setErrorNote('');
    setExportingKind('report');
    try {
      const report = {
        activeEngine: autoVoiceRoute.label,
        routeId: autoVoiceRoute.routeId,
        isActive,
        muted,
        bypassAll,
        dedicatedAudioHost: useDedicatedHost,
        liveRateHz,
        trackRateHz,
        liveLatencyMs,
        humDetectedHz,
        inputDb,
        outputDb,
        aecStatus,
        loudnessMatch,
        workletStats,
        ringHealth,
        bridgeDiagnostics,
        discordReadiness: {
          overall: discordReadiness?.overall,
          passedCount: discordReadiness?.passedCount,
          totalCount: discordReadiness?.totalCount,
          summary: discordReadiness?.summary
        },
        prefs: {
          engineMode: prefs.engineMode,
          presetId: prefs.presetId,
          voiceFocusMode: prefs.voiceFocusMode,
          inputGainDb: prefs.inputGainDb,
          rnnoiseStrength: prefs.rnnoiseStrength,
          tonePreserve: prefs.tonePreserve,
          eqOn: prefs.eqOn,
          highPassOn: prefs.highPassOn,
          humFilterOn: prefs.humFilterOn,
          humAutoDetect: prefs.humAutoDetect,
          dynamicDeEsserOn: prefs.dynamicDeEsserOn,
          plosiveGuardOn: prefs.plosiveGuardOn,
          deReverbStrength: prefs.deReverbStrength,
          clarityRestore: prefs.clarityRestore,
          loopbackAecOn: prefs.loopbackAecOn,
          loopbackAecMode: prefs.loopbackAecMode,
          loopbackDeviceId: prefs.loopbackDeviceId,
          echoCancel: prefs.echoCancel,
          webrtcNs: prefs.webrtcNs,
          noiseGateOn: prefs.noiseGateOn,
          gateThresholdDb: prefs.gateThresholdDb,
          gateFloorDb: prefs.gateFloorDb,
          zeroLeakMode: prefs.zeroLeakMode,
          studioNsOn: prefs.studioNsOn,
          transientSuppressOn: prefs.transientSuppressOn,
          tonalCleanerOn: prefs.tonalCleanerOn,
          comfortNoiseOn: prefs.comfortNoiseOn,
          latencyProfile: prefs.latencyProfile
        }
      };
      if (window.electronAPI?.saveVoiceReport) {
        const res = await window.electronAPI.saveVoiceReport(report);
        if (res?.ok && !res.canceled && res.filePath) {
          setLastExportPath(res.filePath);
          setStatusNote(`Saved voice report to ${res.filePath}`);
          return res;
        }
        if (res?.canceled) return res;
        if (!res?.fallbackBrowser) {
          setErrorNote(res?.error || 'Could not save voice diagnostic report.');
          return res;
        }
      }
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `voice-studio-report-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusNote('Downloaded voice diagnostic report.');
      return { ok: true };
    } catch (err) {
      setErrorNote(err?.message || 'Failed to export voice report.');
      return { ok: false };
    } finally {
      setExportingKind('');
    }
  }, [
    autoVoiceRoute,
    isActive,
    muted,
    bypassAll,
    useDedicatedHost,
    liveRateHz,
    trackRateHz,
    liveLatencyMs,
    humDetectedHz,
    inputDb,
    outputDb,
    aecStatus,
    loudnessMatch,
    workletStats,
    ringHealth,
    bridgeDiagnostics,
    discordReadiness,
    prefs
  ]);

  const openLastExportFolder = useCallback(() => {
    if (!lastExportPath) return;
    window.electronAPI?.showItemInFolder?.(lastExportPath)?.catch?.(() => {});
  }, [lastExportPath]);

  // Dual synchronized 30-second Raw vs Enhanced capture (lossless PCM16 WAV preferred)
  const recordSideBySideSample = useCallback(() => {
    if (recording) return;
    if (useDedicatedHost && isActive) {
      setRecording(true);
      setRecordSecondsLeft(30);
      setStatusNote('Recording lossless 30s Raw & Enhanced WAV samples — speak normally...');
      window.electronAPI?.sendAudioHostCommand?.({ type: 'start_capture', purpose: 'ab', seconds: 30 })?.catch?.(() => {});
      let left = 30;
      recCountdownRef.current = window.setInterval(() => {
        left -= 1;
        setRecordSecondsLeft(Math.max(0, left));
      }, 1000);
      recTimerRef.current = window.setTimeout(() => {
        window.electronAPI?.sendAudioHostCommand?.({ type: 'stop_capture' })?.catch?.(() => {});
        // Fail-safe reset if host never replies (prevents permanently stuck button)
        recFailSafeTimerRef.current = window.setTimeout(() => {
          recFailSafeTimerRef.current = 0;
          if (recCountdownRef.current) { clearInterval(recCountdownRef.current); recCountdownRef.current = 0; }
          setRecording(false);
          setRecordSecondsLeft(0);
        }, 2500);
      }, 30250);
      return;
    }
    const rawCap = rawCaptureNodeRef.current;
    const cleanCap = cleanCaptureNodeRef.current;
    const ctx = ctxRef.current;
    if (rawCap && cleanCap && ctx) {
      const sr = ctx.sampleRate || 48000;
      const maxSamples = sr * 30;
      captureChunksRef.current = { purpose: 'ab', raw: [], clean: [], doneCount: 0, sampleRate: sr, active: true };
      setRecording(true);
      setRecordSecondsLeft(30);
      setStatusNote('Recording lossless 30s Raw & Enhanced WAV samples — speak normally...');
      rawCap.port.postMessage({ type: 'start', maxSamples });
      cleanCap.port.postMessage({ type: 'start', maxSamples });
      let left = 30;
      recCountdownRef.current = window.setInterval(() => {
        left -= 1;
        setRecordSecondsLeft(Math.max(0, left));
      }, 1000);
      recTimerRef.current = window.setTimeout(() => {
        try { rawCap.port.postMessage({ type: 'stop' }); } catch {}
        try { cleanCap.port.postMessage({ type: 'stop' }); } catch {}
      }, 30250);
      return;
    }

    const rawStream = rawRecDestRef.current?.stream;
    const cleanStream = bridgeDestRef.current?.stream;
    if (!rawStream || !cleanStream || typeof MediaRecorder === 'undefined') return;
    try {
      const rawChunks = [];
      const cleanChunks = [];
      const mrRaw = new MediaRecorder(rawStream);
      const mrClean = new MediaRecorder(cleanStream);
      rawRecRef.current = mrRaw;
      cleanRecRef.current = mrClean;

      let doneCount = 0;
      const finishCheck = () => {
        doneCount += 1;
        if (doneCount < 2) return;
        if (recCountdownRef.current) {
          clearInterval(recCountdownRef.current);
          recCountdownRef.current = 0;
        }
        setRecordSecondsLeft(0);
        revokeClearedSampleUndo();
        if (rawSampleUrlRef.current) URL.revokeObjectURL(rawSampleUrlRef.current);
        if (cleanSampleUrlRef.current) URL.revokeObjectURL(cleanSampleUrlRef.current);
        setRawSampleUrl(URL.createObjectURL(new Blob(rawChunks, { type: mrRaw.mimeType || 'audio/webm' })));
        setCleanSampleUrl(URL.createObjectURL(new Blob(cleanChunks, { type: mrClean.mimeType || 'audio/webm' })));
        setLoudnessMatch(null);
        setSampleFormat('webm');
        setRecording(false);
        setStatusNote('Raw vs Cleaned 30-second side-by-side samples are ready to play.');
      };

      mrRaw.ondataavailable = (e) => { if (e.data.size > 0) rawChunks.push(e.data); };
      mrClean.ondataavailable = (e) => { if (e.data.size > 0) cleanChunks.push(e.data); };
      mrRaw.onstop = finishCheck;
      mrClean.onstop = finishCheck;

      setRecording(true);
      setRecordSecondsLeft(30);
      setStatusNote('Recording simultaneous 30s Raw & Cleaned samples — speak normally...');
      mrRaw.start();
      mrClean.start();
      let left = 30;
      recCountdownRef.current = window.setInterval(() => {
        left -= 1;
        setRecordSecondsLeft(Math.max(0, left));
      }, 1000);
      recTimerRef.current = window.setTimeout(() => {
        if (mrRaw.state !== 'inactive') mrRaw.stop();
        if (mrClean.state !== 'inactive') mrClean.stop();
      }, 30000);
    } catch {
      if (recCountdownRef.current) {
        clearInterval(recCountdownRef.current);
        recCountdownRef.current = 0;
      }
      setRecordSecondsLeft(0);
      setRecording(false);
      setErrorNote('Side-by-side recording is unavailable in this browser.');
    }
  }, [recording, isActive, useDedicatedHost, revokeClearedSampleUndo]);

  useEffect(() => {
    startSessionRef.current = startSession;
  }, [startSession]);

  // Opt-in auto-start once on launch when bridge is armed & autoStartBridge is enabled
  useEffect(() => {
    if (autoStartedRef.current) return;
    if (prefs.bridgeAutoOn && prefs.autoStartBridge && !isActive && startSessionRef.current) {
      autoStartedRef.current = true;
      startSessionRef.current();
    }
  }, [prefs.bridgeAutoOn, prefs.autoStartBridge, isActive]);

  const retryReconnect = useCallback(() => {
    startSession({ isReconnect: true });
  }, [startSession]);

  const launchVoicemeeter = useCallback(async () => {
    if (!window.electronAPI?.launchVoicemeeter) {
      return { ok: false, error: 'Launching Voicemeeter requires the Windows Desktop app.' };
    }
    try {
      const res = await window.electronAPI.launchVoicemeeter();
      if (res?.ok) {
        setStatusNote('Launching Voicemeeter — make sure B1 is turned ON on Virtual Input.');
        setTimeout(() => { refreshAudioStatus(); }, 1800);
      } else if (res?.error) {
        setErrorNote(res.error);
      }
      return res;
    } catch (err) {
      const error = err?.message || 'Could not launch Voicemeeter.';
      setErrorNote(error);
      return { ok: false, error };
    }
  }, [refreshAudioStatus]);

  const verifyBridgeLoopback = useCallback(async () => {
    if (bridgeLoopbackState === 'testing') return null;
    const selectedOutObj = outputDevices.find((o) => o.deviceId === prefs.selectedOutputId);
    const hasRealBridge = outputDevices.some((o) => isValidVirtualBridgeOutputLabel(o.label));
    const effectiveTarget = (selectedOutObj && isValidVirtualBridgeOutputLabel(selectedOutObj.label))
      ? selectedOutObj
      : (hasRealBridge ? pickPreferredBridgeOutput(outputDevices) : null);

    if (!effectiveTarget) {
      const res = {
        ok: false,
        peakDb: -90,
        targetOutput: '',
        discordMic: '',
        message: 'No virtual bridge output found. Install VB-CABLE (direct wire) or Voicemeeter, then click Re-Scan.'
      };
      setBridgeLoopbackState('missing');
      setBridgeLoopbackResult(res);
      return res;
    }

    const targetOutput = stripChromiumDevicePrefix(effectiveTarget.label);
    const expectedDiscordName = getDiscordPairForBridgeOutput(effectiveTarget.label) || '';
    const normExpected = expectedDiscordName.toLowerCase().trim();
    const concreteInputs = inputDevices.filter(
      (d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications'
    );
    const searchPool = concreteInputs.length > 0 ? concreteInputs : inputDevices;
    const pairedMic = normExpected
      ? (searchPool.find((d) => stripChromiumDevicePrefix(d.label).toLowerCase().trim() === normExpected)
        || searchPool.find((d) => stripChromiumDevicePrefix(d.label).toLowerCase().includes(normExpected)))
      : null;

    if (!pairedMic) {
      const bridgeOption = audioStatus?.guidance?.options?.find((o) => o.id === 'local_virtual_bridge');
      const isVmTarget = /voicemeeter/i.test(targetOutput);
      const isVbTarget = /\bcable\s+input\b/i.test(targetOutput) && !isVmTarget;
      let extraHint = 'Click Re-Scan after checking Windows Sound Recording devices.';
      if (isVmTarget && voicemeeterRunning === false) {
        extraHint = 'Voicemeeter is not running — open Voicemeeter and turn ON B1 on Virtual Input, then retry.';
      } else if (isVbTarget && bridgeOption?.vbCableInstalledOnDisk) {
        extraHint = 'VB-CABLE is installed on disk but Windows has not activated CABLE Output yet — restart your PC once.';
      }
      const res = {
        ok: false,
        peakDb: -90,
        targetOutput,
        discordMic: expectedDiscordName,
        message: `Paired Discord mic${expectedDiscordName ? ` "${expectedDiscordName}"` : ''} was not found for ${targetOutput}. ${extraHint}`
      };
      setBridgeLoopbackState('missing');
      setBridgeLoopbackResult(res);
      return res;
    }

    const discordMic = stripChromiumDevicePrefix(pairedMic.label) || expectedDiscordName;
    if (!navigator?.mediaDevices?.getUserMedia) {
      const res = {
        ok: false,
        peakDb: -90,
        targetOutput,
        discordMic,
        message: 'Microphone loopback testing is unavailable in this environment.'
      };
      setBridgeLoopbackState('fail');
      setBridgeLoopbackResult(res);
      return res;
    }

    setBridgeLoopbackState('testing');
    setBridgeLoopbackResult(null);

    let tempCtx = null;
    let osc = null;
    let toneGain = null;
    let dest = null;
    let tempAudio = null;
    let captureStream = null;
    let captureSrc = null;
    let analyser = null;

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      tempCtx = new AudioCtx();
      if (tempCtx.state === 'suspended') {
        await tempCtx.resume().catch(() => {});
      }

      osc = tempCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 440;

      toneGain = tempCtx.createGain();
      toneGain.gain.value = 0.18;

      dest = tempCtx.createMediaStreamDestination();
      osc.connect(toneGain);
      toneGain.connect(dest);

      tempAudio = new Audio();
      if (typeof tempAudio.setSinkId !== 'function') {
        const res = {
          ok: false,
          peakDb: -90,
          targetOutput,
          discordMic,
          message: 'Output routing (setSinkId) requires the Windows Desktop app or Chromium.'
        };
        setBridgeLoopbackState('fail');
        setBridgeLoopbackResult(res);
        return res;
      }

      await tempAudio.setSinkId(effectiveTarget.deviceId);
      tempAudio.srcObject = dest.stream;
      tempAudio.muted = false;
      tempAudio.volume = 1.0;

      captureStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: pairedMic.deviceId },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });

      captureSrc = tempCtx.createMediaStreamSource(captureStream);
      analyser = tempCtx.createAnalyser();
      analyser.fftSize = 512;
      captureSrc.connect(analyser);

      await tempAudio.play();
      osc.start();

      const buf = new Float32Array(analyser.fftSize);
      let maxDb = -90;
      const startedAt = performance.now();
      while (performance.now() - startedAt < 450) {
        await new Promise((r) => setTimeout(r, 45));
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
        const db = rmsToDb(Math.sqrt(sum / buf.length));
        if (db > maxDb) maxDb = db;
      }

      const peakDb = Math.round(maxDb * 10) / 10;
      const ok = peakDb > -52;
      const res = {
        ok,
        peakDb,
        targetOutput,
        discordMic,
        message: ok
          ? `Loopback verified — audio is arriving at ${discordMic}`
          : `No signal arrived at ${discordMic}. If using Voicemeeter, make sure Voicemeeter is running and B1 is turned ON — or install VB-CABLE (direct wire).`
      };
      setBridgeLoopbackState(ok ? 'pass' : 'fail');
      setBridgeLoopbackResult(res);
      return res;
    } catch (err) {
      const res = {
        ok: false,
        peakDb: -90,
        targetOutput,
        discordMic,
        message: err?.message || `Could not complete loopback check for ${discordMic}.`
      };
      setBridgeLoopbackState('fail');
      setBridgeLoopbackResult(res);
      return res;
    } finally {
      if (osc) {
        try { osc.stop(); } catch {}
        try { osc.disconnect(); } catch {}
      }
      if (toneGain) {
        try { toneGain.disconnect(); } catch {}
      }
      if (captureSrc) {
        try { captureSrc.disconnect(); } catch {}
      }
      if (analyser) {
        try { analyser.disconnect(); } catch {}
      }
      if (tempAudio) {
        try { tempAudio.pause(); } catch {}
        try { tempAudio.srcObject = null; } catch {}
      }
      if (dest?.stream) {
        try { dest.stream.getTracks().forEach((t) => { try { t.stop(); } catch {} }); } catch {}
      }
      if (captureStream) {
        try { captureStream.getTracks().forEach((t) => { try { t.stop(); } catch {} }); } catch {}
      }
      if (tempCtx) {
        try { await tempCtx.close(); } catch {}
      }
    }
  }, [bridgeLoopbackState, outputDevices, inputDevices, prefs.selectedOutputId, audioStatus, voicemeeterRunning]);

  const copySupportBundle = useCallback(async () => {
    const selectedMic = inputDevices.find((d) => d.deviceId === prefs.selectedDeviceId);
    const selectedOut = outputDevices.find((d) => d.deviceId === prefs.selectedOutputId);
    const selectedMon = monitorDevices.find((d) => d.deviceId === prefs.monitorOutputId);
    const bundle = buildRedactedSupportBundle({
      appVersion: appVersion || '2.9.3',
      platform: typeof navigator !== 'undefined' ? (navigator.platform || 'win32') : 'win32',
      gpuName: audioStatus?.guidance?.gpuName || gpuProbe?.name || '',
      gpuBackend: audioStatus?.guidance?.gpuHardware?.backendLabel || '',
      liveRateHz,
      trackRateHz,
      micLabel: selectedMic?.label || prefs.selectedDeviceLabel || '',
      bridgeLabel: selectedOut?.label || '',
      monitorLabel: selectedMon?.label || '',
      isActive,
      bridgeStatus,
      listenMode,
      voicemeeterRunning,
      aecStatus,
      workletStats,
      lastError: errorNote || aecStatus?.error || '',
      leakRisks: digitalLeakRisks,
      prefs,
      renderDeviceCount: renderDevices?.length || 0,
      inputDeviceCount: inputDevices?.length || 0,
      outputDeviceCount: outputDevices?.length || 0
    });
    const text = JSON.stringify(bundle, null, 2);
    if (!navigator?.clipboard?.writeText) {
      return { ok: false, error: 'Clipboard access is unavailable in this environment.', bundle };
    }
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, bundle };
    } catch (err) {
      return { ok: false, error: err?.message || 'Clipboard permission denied.', bundle };
    }
  }, [
    appVersion,
    audioStatus,
    gpuProbe,
    liveRateHz,
    trackRateHz,
    inputDevices,
    outputDevices,
    monitorDevices,
    renderDevices,
    prefs,
    isActive,
    bridgeStatus,
    listenMode,
    voicemeeterRunning,
    aecStatus,
    workletStats,
    errorNote,
    digitalLeakRisks
  ]);

  const openMicPrivacy = useCallback(() => {
    window.electronAPI?.openWindowsSettings?.('ms-settings:privacy-microphone').catch(() => {});
  }, []);

  const openSoundSettings = useCallback(() => {
    window.electronAPI?.openWindowsSettings?.('ms-settings:sound').catch(() => {});
  }, []);

  const applyPrefsWithUndo = useCallback((label, patch, explicitPrevious = null) => {
    if (!patch || typeof patch !== 'object') return 0;
    const keys = Object.keys(patch);
    if (keys.length === 0) return 0;
    let capturedPrev = explicitPrevious;
    if (!capturedPrev || typeof capturedPrev !== 'object') {
      capturedPrev = {};
      for (const k of keys) capturedPrev[k] = prefs[k];
    }
    setLastPrefUndo({ label: String(label || 'Change'), previous: capturedPrev, count: keys.length, at: Date.now() });
    updatePrefs(patch);
    return keys.length;
  }, [prefs, updatePrefs]);

  const undoLastPrefChange = useCallback(() => {
    if (!lastPrefUndo || !lastPrefUndo.previous) return;
    const { label, previous, count } = lastPrefUndo;
    setLastPrefUndo(null);
    updatePrefs(previous);
    setStatusNote(`Reverted ${count} setting${count === 1 ? '' : 's'} from ${label}.`);
  }, [lastPrefUndo, updatePrefs]);

  const dismissLastPrefUndo = useCallback(() => {
    setLastPrefUndo(null);
  }, []);

  const PRESERVED_DEVICE_KEYS = useMemo(() => new Set([
    'selectedDeviceId',
    'selectedDeviceLabel',
    'manualMicOverride',
    'selectedOutputId',
    'monitorOutputId',
    'loopbackDeviceId',
    'bridgeAutoOn',
    'autoStartBridge',
    'hotkeysEnabled',
    'perMicAutoRecall',
    'proMode',
    'uiSpectrogramOpen',
    'vizMode'
  ]), []);

  const dspDefaultDiff = useMemo(() => {
    const patch = {};
    const prev = {};
    for (const [k, defVal] of Object.entries(DEFAULT_VOICE_PREFS)) {
      if (PRESERVED_DEVICE_KEYS.has(k)) continue;
      if (prefs[k] !== defVal) {
        patch[k] = defVal;
        prev[k] = prefs[k];
      }
    }
    return { patch, prev, count: Object.keys(patch).length };
  }, [prefs, PRESERVED_DEVICE_KEYS]);

  const hasModifiedDspDefaults = dspDefaultDiff.count > 0;

  const resetPrefsToDefaults = useCallback(() => {
    const { patch, prev, count } = dspDefaultDiff;
    if (count === 0) {
      setStatusNote('All Voice Studio DSP settings are already at safe defaults.');
      return 0;
    }
    applyPrefsWithUndo('Reset to Defaults', patch, prev);
    setRecalibrateHint(false);
    setStatusNote(`Reverted ${count} Voice Studio setting${count === 1 ? '' : 's'} to safe defaults (mic & output preserved).`);
    return count;
  }, [dspDefaultDiff, applyPrefsWithUndo]);

  const runLeakProbeCapture = useCallback(async (seconds = 2.8) => {
    if (!useDedicatedHost || !window.electronAPI?.sendAudioHostCommand) {
      return { ok: false, error: 'Host leak probe unavailable in browser preview.' };
    }
    if (leakProbePendingRef.current) {
      const old = leakProbePendingRef.current;
      leakProbePendingRef.current = null;
      if (old.timer) clearTimeout(old.timer);
      old.resolve({ ok: false, error: 'Replaced by a newer leak probe.' });
    }
    return new Promise((resolve) => {
      const timeoutMs = Math.max(4500, Math.round(seconds * 1000) + 2800);
      const timer = setTimeout(() => {
        if (leakProbePendingRef.current?.timer === timer) {
          leakProbePendingRef.current = null;
          resolve({ ok: false, error: 'Timed out waiting for leak probe capture from audio host.' });
        }
      }, timeoutMs);
      leakProbePendingRef.current = { resolve, timer };
      window.electronAPI.sendAudioHostCommand({
        type: 'start_capture',
        purpose: 'leak_probe',
        seconds: Math.max(1, Math.min(6, Number(seconds) || 2.8))
      }).then((res) => {
        if (res && res.ok === false && leakProbePendingRef.current?.timer === timer) {
          leakProbePendingRef.current = null;
          clearTimeout(timer);
          resolve({ ok: false, error: res.error || 'Could not start host leak probe.' });
        }
      }).catch((err) => {
        if (leakProbePendingRef.current?.timer === timer) {
          leakProbePendingRef.current = null;
          clearTimeout(timer);
          resolve({ ok: false, error: err?.message || 'Host leak probe command failed.' });
        }
      });
    });
  }, [useDedicatedHost]);

  const leakShieldId = (prefs.loopbackAecOn === false || prefs.loopbackAecMode === 'off')
    ? 'off'
    : (prefs.loopbackAecMode === 'aggressive' && prefs.zeroLeakMode !== false ? 'zero_leak' : 'balanced');

  const setLeakShieldMode = useCallback((modeId) => {
    const preset = LEAK_SHIELD_PRESETS.find((p) => p.id === modeId) || LEAK_SHIELD_PRESETS[2];
    updatePrefs({
      loopbackAecOn: preset.loopbackAecOn,
      loopbackAecMode: preset.loopbackAecMode,
      zeroLeakMode: preset.zeroLeakMode,
      zeroLeakFloorDb: preset.zeroLeakFloorDb,
      hfLeakSuppress: preset.hfLeakSuppress,
      echoCancel: preset.loopbackAecOn ? false : prefs.echoCancel
    });
  }, [prefs.echoCancel, updatePrefs]);

  const value = useMemo(() => ({
    prefs,
    updatePrefs,
    setVoiceFocusMode,
    setEngineMode,
    applyPreset,
    customPresets,
    saveCustomPreset,
    renameCustomPreset,
    deleteCustomPreset,
    exportCustomPresetsJson,
    importCustomPresetsJson,
    audioStatus,
    refreshAudioStatus,
    inputDevices,
    prioritizedInputDevices,
    outputDevices,
    windowsEndpoints,
    virtualCableOutputs,
    isScanningDevices,
    micProbeState,
    micProbeResult,
    autoFindLiveMic,
    refreshDevices,
    selectMicrophone,
    engine,
    autoVoiceRoute,
    selectBridgeMode,
    autoStages,
    bridgeDiagnostics,
    humDetectedHz,
    leakCancelMode,
    leakShieldId,
    setLeakShieldMode,
    bridgeInstallState,
    bridgeInstallPct,
    bridgeInstallNote,
    installVoicemeeterBridge,
    openVbCableUrl,
    voicemeeterRunning,
    launchVoicemeeter,
    bridgeLoopbackState,
    bridgeLoopbackResult,
    verifyBridgeLoopback,
    copySupportBundle,
    staleDeviceNotice,
    setStaleDeviceNotice,
    discordScan,
    validatingDiscord,
    discordValidatedAt,
    confirmedDiscordMic,
    confirmDiscordMicBound,
    validateDiscordVoice,
    discordReadiness,
    systemGpuUsage,
    gpuComputeTelemetry,
    fallbackChain,
    gpuProbe,
    workletStats,
    ringHealth,
    rnnoiseReady,
    rnnoiseLoadNote,
    isActive,
    muted,
    bypassAll,
    reconnectState,
    retryReconnect,
    toggleMute,
    toggleBypassAll,
    listenMode,
    setListenMode,
    monitorDevices,
    monitorStatus,
    monitorNote,
    setMonitorOutput,
    hostSpectrogramRef,
    setSpectrogramVisible,
    bridgeStatus,
    bridgeNote,
    inputDb,
    outputDb,
    gateOpen,
    vadScore,
    liveRateHz,
    trackRateHz,
    liveLatencyMs,
    sampleRateWarning,
    dismissSampleRateWarning,
    statusNote,
    setStatusNote,
    errorNote,
    setErrorNote,
    micPermissionDenied,
    setMicPermissionDenied,
    wizardOpen,
    setWizardOpen,
    calibStep,
    calibSecondsLeft,
    calibration,
    recalibrateHint,
    dismissRecalibrateHint,
    runTwoStepCalibration,
    cancelCalibration,
    applyCalibration,
    recording,
    recordSecondsLeft,
    rawSampleUrl,
    cleanSampleUrl,
    loudnessMatch,
    captureInfo,
    sampleFormat,
    hostWavePreview,
    downloadRawWav,
    downloadCleanWav,
    exportVoiceReport,
    lastExportPath,
    openLastExportFolder,
    exportingKind,
    resourceUsage,
    useDedicatedHost,
    renderDevices,
    refreshRenderDevices,
    digitalLeakRisks,
    aecStatus,
    recalledMicLabel,
    recordSideBySideSample,
    stopSampleRecording,
    clearComparisonSamples,
    hasClearedSampleUndo,
    undoClearComparisonSamples,
    dismissClearedSampleUndo,
    lastPrefUndo,
    applyPrefsWithUndo,
    undoLastPrefChange,
    dismissLastPrefUndo,
    hasModifiedDspDefaults,
    resetPrefsToDefaults,
    runLeakProbeCapture,
    startSession,
    stopSession,
    openMicPrivacy,
    openSoundSettings,
    rawAnalyserRef,
    cleanAnalyserRef
  }), [
    prefs,
    updatePrefs,
    setVoiceFocusMode,
    setEngineMode,
    applyPreset,
    customPresets,
    saveCustomPreset,
    renameCustomPreset,
    deleteCustomPreset,
    exportCustomPresetsJson,
    importCustomPresetsJson,
    audioStatus,
    refreshAudioStatus,
    inputDevices,
    prioritizedInputDevices,
    outputDevices,
    windowsEndpoints,
    virtualCableOutputs,
    isScanningDevices,
    micProbeState,
    micProbeResult,
    autoFindLiveMic,
    refreshDevices,
    selectMicrophone,
    engine,
    autoVoiceRoute,
    selectBridgeMode,
    autoStages,
    bridgeDiagnostics,
    humDetectedHz,
    leakCancelMode,
    leakShieldId,
    setLeakShieldMode,
    bridgeInstallState,
    bridgeInstallPct,
    bridgeInstallNote,
    installVoicemeeterBridge,
    openVbCableUrl,
    voicemeeterRunning,
    launchVoicemeeter,
    bridgeLoopbackState,
    bridgeLoopbackResult,
    verifyBridgeLoopback,
    copySupportBundle,
    staleDeviceNotice,
    setStaleDeviceNotice,
    discordScan,
    validatingDiscord,
    discordValidatedAt,
    confirmedDiscordMic,
    confirmDiscordMicBound,
    validateDiscordVoice,
    discordReadiness,
    systemGpuUsage,
    gpuComputeTelemetry,
    fallbackChain,
    gpuProbe,
    workletStats,
    ringHealth,
    rnnoiseReady,
    rnnoiseLoadNote,
    isActive,
    muted,
    bypassAll,
    reconnectState,
    retryReconnect,
    toggleMute,
    toggleBypassAll,
    listenMode,
    setListenMode,
    monitorDevices,
    monitorStatus,
    monitorNote,
    setMonitorOutput,
    setSpectrogramVisible,
    bridgeStatus,
    bridgeNote,
    inputDb,
    outputDb,
    gateOpen,
    vadScore,
    liveRateHz,
    trackRateHz,
    liveLatencyMs,
    sampleRateWarning,
    dismissSampleRateWarning,
    statusNote,
    errorNote,
    micPermissionDenied,
    wizardOpen,
    calibStep,
    calibSecondsLeft,
    calibration,
    recalibrateHint,
    dismissRecalibrateHint,
    runTwoStepCalibration,
    cancelCalibration,
    applyCalibration,
    recording,
    recordSecondsLeft,
    rawSampleUrl,
    cleanSampleUrl,
    loudnessMatch,
    captureInfo,
    sampleFormat,
    hostWavePreview,
    downloadRawWav,
    downloadCleanWav,
    exportVoiceReport,
    lastExportPath,
    openLastExportFolder,
    exportingKind,
    resourceUsage,
    useDedicatedHost,
    renderDevices,
    refreshRenderDevices,
    digitalLeakRisks,
    aecStatus,
    recalledMicLabel,
    recordSideBySideSample,
    stopSampleRecording,
    clearComparisonSamples,
    hasClearedSampleUndo,
    undoClearComparisonSamples,
    dismissClearedSampleUndo,
    lastPrefUndo,
    applyPrefsWithUndo,
    undoLastPrefChange,
    dismissLastPrefUndo,
    hasModifiedDspDefaults,
    resetPrefsToDefaults,
    runLeakProbeCapture,
    startSession,
    stopSession,
    openMicPrivacy,
    openSoundSettings
  ]);

  return (
    <VoiceStudioContext.Provider value={value}>
      {/* Single persistent hidden bridge & monitor <audio> elements kept alive across tabs & tray */}
      <audio ref={bridgeAudioRef} hidden playsInline aria-hidden="true" />
      <audio ref={monitorAudioRef} hidden playsInline aria-hidden="true" />
      {children}
    </VoiceStudioContext.Provider>
  );
}

export function useVoiceStudio() {
  const ctx = useContext(VoiceStudioContext);
  if (!ctx) {
    throw new Error('useVoiceStudio must be used within VoiceStudioProvider');
  }
  return ctx;
}
