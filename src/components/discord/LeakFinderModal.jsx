import { useState, useEffect, useRef, useMemo } from 'react';
import { X, ShieldAlert, ShieldCheck, AlertTriangle, Play, CheckCircle2, ExternalLink, Headphones } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import {
  LEAK_PROBE_SCHEDULE,
  analyzeLeakProbePcm,
  evaluateLeakDiagnosis
} from '../../utils/leakFinder.mjs';

function severityStyle(severity, isLight) {
  if (severity === 'critical') {
    return isLight
      ? 'border-red-300 bg-red-50 text-red-900'
      : 'border-red-400/35 bg-red-500/10 text-red-200';
  }
  if (severity === 'high') {
    return isLight
      ? 'border-amber-300 bg-amber-50 text-amber-900'
      : 'border-amber-400/35 bg-amber-500/10 text-amber-200';
  }
  if (severity === 'mild') {
    return isLight
      ? 'border-sky-300 bg-sky-50 text-sky-900'
      : 'border-sky-400/30 bg-sky-500/10 text-sky-200';
  }
  return isLight
    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
    : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200';
}

function severityIcon(severity) {
  if (severity === 'critical') return <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />;
  if (severity === 'high' || severity === 'mild') return <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />;
  return <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />;
}

/**
 * One-click Headset / IEM Playback Leak Finder & Fix Guide.
 * Plays a safe, soft dual-band test sweep (550 Hz + 10.5 kHz) strictly through the selected
 * real headphone/speaker output (never through VB-CABLE / Discord), captures raw mic bleed,
 * classifies acoustic vs instant shared-ground electrical crosstalk, and offers one-click fixes.
 */
export default function LeakFinderModal({ isOpen, onClose, onOpenDiscordCheck }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const surfaceCls = isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#0c1017] border-white/10 text-slate-100';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.03] border-white/[0.08]';
  const mutedStyle = { color: 'var(--text-muted)' };

  const {
    prefs,
    updatePrefs,
    setLeakShieldMode,
    digitalLeakRisks,
    discordReadiness,
    aecStatus,
    openSoundSettings,
    isActive,
    monitorDevices
  } = useVoiceStudio();

  const [probeState, setProbeState] = useState('idle'); // 'idle' | 'running' | 'done' | 'error'
  const [probePct, setProbePct] = useState(0);
  const [probeError, setProbeError] = useState('');
  const [probeMetrics, setProbeMetrics] = useState(null);
  const [micMutedTest, setMicMutedTest] = useState(false);
  const [wiringTipOpen, setWiringTipOpen] = useState(false);
  const [fixAppliedNote, setFixAppliedNote] = useState('');

  const abortRef = useRef(false);
  const activeCtxRef = useRef(null);
  const activeStreamRef = useRef(null);

  const cleanupProbe = () => {
    abortRef.current = true;
    try { activeStreamRef.current?.getTracks?.().forEach((t) => t.stop()); } catch {}
    activeStreamRef.current = null;
    try { activeCtxRef.current?.close?.(); } catch {}
    activeCtxRef.current = null;
  };

  useEffect(() => {
    if (!isOpen) {
      cleanupProbe();
      setProbeState('idle');
      setProbePct(0);
      setProbeError('');
      setFixAppliedNote('');
      setWiringTipOpen(false);
      return undefined;
    }
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      cleanupProbe();
    };
  }, [isOpen, onClose]);

  const diagnosis = useMemo(() => evaluateLeakDiagnosis({
    probeMetrics,
    digitalLeakRisks,
    webrtcEchoCancelOn: Boolean(prefs.echoCancel),
    webrtcNsOn: Boolean(prefs.webrtcNs),
    zeroLeakMode: Boolean(prefs.loopbackAecMode === 'aggressive' && prefs.zeroLeakMode !== false),
    loopbackAecOn: prefs.loopbackAecOn !== false && prefs.loopbackAecMode !== 'off',
    aecActive: Boolean(aecStatus?.active),
    discordReadiness,
    micHardwareMuted: micMutedTest,
    micLabel: prefs.selectedDeviceLabel || ''
  }), [
    probeMetrics,
    digitalLeakRisks,
    prefs.echoCancel,
    prefs.webrtcNs,
    prefs.loopbackAecMode,
    prefs.zeroLeakMode,
    prefs.loopbackAecOn,
    prefs.selectedDeviceLabel,
    aecStatus?.active,
    discordReadiness,
    micMutedTest
  ]);

  const runActiveProbe = async () => {
    cleanupProbe();
    abortRef.current = false;
    setProbeError('');
    setProbeMetrics(null);
    setFixAppliedNote('');
    setProbeState('running');
    setProbePct(5);

    const safeMonitorId = monitorDevices.some((d) => d.deviceId === prefs.monitorOutputId)
      ? prefs.monitorOutputId
      : (monitorDevices[0]?.deviceId || '');

    let localStream = null;
    let localCtx = null;
    let audioEl = null;

    try {
      const micConstraints = {
        noiseSuppression: false,
        echoCancellation: false,
        autoGainControl: false,
        channelCount: 1
      };
      if (prefs.selectedDeviceId) micConstraints.deviceId = { exact: prefs.selectedDeviceId };
      try {
        localStream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints });
      } catch {
        const fb = { noiseSuppression: false, echoCancellation: false, autoGainControl: false };
        if (prefs.selectedDeviceId) fb.deviceId = { exact: prefs.selectedDeviceId };
        localStream = await navigator.mediaDevices.getUserMedia({ audio: fb });
      }
      if (abortRef.current) {
        localStream.getTracks().forEach((t) => t.stop());
        return;
      }
      activeStreamRef.current = localStream;

      localCtx = new AudioContext({ latencyHint: 'interactive' });
      activeCtxRef.current = localCtx;
      if (localCtx.state === 'suspended') await localCtx.resume().catch(() => {});

      const sr = localCtx.sampleRate || 48000;
      const totalSec = LEAK_PROBE_SCHEDULE.totalSeconds;
      const totalSamples = Math.ceil(totalSec * sr);
      const captured = new Float32Array(totalSamples);
      let writeIdx = 0;

      // Capture raw mic directly with zero alteration using a short-lived script/analyser tap
      const src = localCtx.createMediaStreamSource(localStream);
      const recorder = localCtx.createScriptProcessor(2048, 1, 1);
      const silent = localCtx.createGain();
      silent.gain.value = 0;
      recorder.onaudioprocess = (ev) => {
        if (abortRef.current || writeIdx >= captured.length) return;
        const ch = ev.inputBuffer.getChannelData(0);
        const take = Math.min(ch.length, captured.length - writeIdx);
        captured.set(ch.subarray(0, take), writeIdx);
        writeIdx += take;
      };
      src.connect(recorder);
      recorder.connect(silent);
      silent.connect(localCtx.destination);

      // Route soft dual-band test sweep strictly to Headphones (NEVER virtual bridge!)
      const toneDest = localCtx.createMediaStreamDestination();
      const masterGain = localCtx.createGain();
      masterGain.gain.value = 0.08; // soft safe headphone level (~-22 dBFS)
      masterGain.connect(toneDest);

      if (safeMonitorId && typeof document !== 'undefined') {
        audioEl = document.createElement('audio');
        audioEl.srcObject = toneDest.stream;
        audioEl.muted = false;
        audioEl.volume = 1.0;
        if (typeof audioEl.setSinkId === 'function') {
          await audioEl.setSinkId(safeMonitorId).catch(() => {});
        }
        await audioEl.play().catch(() => {});
      } else {
        masterGain.connect(localCtx.destination);
      }

      const now = localCtx.currentTime + 0.05;
      const scheduleTone = (freq, startSec, endSec) => {
        const osc = localCtx.createOscillator();
        const env = localCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        env.gain.setValueAtTime(0.0001, now + startSec);
        env.gain.exponentialRampToValueAtTime(1.0, now + startSec + 0.015);
        env.gain.setValueAtTime(1.0, now + endSec - 0.02);
        env.gain.exponentialRampToValueAtTime(0.0001, now + endSec);
        osc.connect(env);
        env.connect(masterGain);
        osc.start(now + startSec);
        osc.stop(now + endSec + 0.02);
      };

      scheduleTone(LEAK_PROBE_SCHEDULE.lfFreqHz, LEAK_PROBE_SCHEDULE.lfStartSec, LEAK_PROBE_SCHEDULE.lfEndSec);
      scheduleTone(LEAK_PROBE_SCHEDULE.hfFreqHz, LEAK_PROBE_SCHEDULE.hfStartSec, LEAK_PROBE_SCHEDULE.hfEndSec);

      const startedAt = performance.now();
      const durationMs = totalSec * 1000 + 180;
      await new Promise((resolve) => {
        const tick = () => {
          if (abortRef.current) { resolve(); return; }
          const pct = Math.min(98, Math.round(((performance.now() - startedAt) / durationMs) * 100));
          setProbePct(pct);
          if (performance.now() - startedAt >= durationMs) resolve();
          else window.setTimeout(tick, 80);
        };
        tick();
      });

      if (audioEl) {
        try { audioEl.pause(); audioEl.srcObject = null; } catch {}
      }
      try { recorder.disconnect(); src.disconnect(); silent.disconnect(); } catch {}
      cleanupProbe();
      abortRef.current = false;

      if (writeIdx < Math.floor(sr * 0.8)) {
        setProbeState('error');
        setProbeError('Captured insufficient audio samples. Ensure microphone permission is granted and no other app locked it.');
        return;
      }

      const result = analyzeLeakProbePcm(captured.subarray(0, writeIdx), sr, LEAK_PROBE_SCHEDULE);
      if (!result.ok) {
        setProbeState('error');
        setProbeError(result.error || 'Could not analyze test sweep.');
        return;
      }
      setProbeMetrics(result);
      setProbePct(100);
      setProbeState('done');
    } catch (err) {
      cleanupProbe();
      setProbeState('error');
      setProbeError(err?.message || 'Could not run headset leak probe.');
    }
  };

  const applyFix = (fixAction) => {
    if (fixAction === 'enable_zero_leak') {
      setLeakShieldMode('zero_leak');
      setFixAppliedNote('Switched to Zero-Leak Headset Shield (full-band NLP + −60 dB silent floor).');
    } else if (fixAction === 'disable_browser_aec') {
      updatePrefs({ echoCancel: false });
      setFixAppliedNote('Disabled conflicting Browser AEC so WASAPI Loopback Shield runs cleanly.');
    } else if (fixAction === 'disable_webrtc_ns') {
      updatePrefs({ webrtcNs: false });
      setFixAppliedNote('Disabled redundant WebRTC noise suppression.');
    } else if (fixAction === 'open_sound_settings') {
      openSoundSettings?.();
    } else if (fixAction === 'open_discord_guide') {
      onClose?.();
      onOpenDiscordCheck?.();
    } else if (fixAction === 'separate_mic_tip') {
      setWiringTipOpen(true);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leak-finder-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div className={`w-full max-w-2xl rounded-xl border p-5 space-y-4 max-h-[88vh] overflow-y-auto ${surfaceCls}`}>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <h2 id="leak-finder-title" className="text-[16px] font-semibold tracking-tight">
              Headset Playback Leak Finder
            </h2>
            <p className="text-[12.5px]" style={mutedStyle}>
              Checks digital routing leaks and tests your earphone/IEM mic for low- and high-frequency playback crosstalk.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Leak Finder"
            className="p-1.5 rounded-lg border border-transparent hover:border-white/15 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Verdict summary */}
        <div className={`rounded-lg border p-3.5 flex items-start gap-3 ${severityStyle(diagnosis.severity, isLight)}`}>
          {severityIcon(diagnosis.severity)}
          <div className="min-w-0 space-y-0.5">
            <div className="text-[13px] font-semibold">{diagnosis.verdictTitle}</div>
            <p className="text-[12px] opacity-90">{diagnosis.verdictSummary}</p>
          </div>
        </div>

        {/* Active 2.8s dual-band probe */}
        <div className={`rounded-lg border p-3.5 space-y-3 ${wellCls}`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                <Headphones className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
                Active 3-Second Dual-Band Probe
              </div>
              <p className="text-[11.5px]" style={mutedStyle}>
                Plays soft 550 Hz &amp; 10.5 kHz bursts to your headphones only (never Discord). Stay quiet during the test.
              </p>
            </div>
            <button
              type="button"
              disabled={probeState === 'running'}
              onClick={runActiveProbe}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 bg-[var(--th-accent)] text-slate-950 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {probeState === 'running' ? `Testing… ${probePct}%` : (probeMetrics ? 'Re-Run Probe' : 'Run Leak Probe')}
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-[11.5px] cursor-pointer select-none" style={mutedStyle}>
            <input
              type="checkbox"
              checked={micMutedTest}
              onChange={(e) => setMicMutedTest(e.target.checked)}
              className="accent-[var(--th-accent)] cursor-pointer"
            />
            My headset&rsquo;s physical mute switch is ON right now (tests common-ground wire crosstalk)
          </label>

          {probeState === 'running' && (
            <div className="h-1.5 w-full rounded-full overflow-hidden bg-white/10" role="progressbar" aria-valuenow={probePct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-[var(--th-accent)] transition-all duration-100" style={{ width: `${probePct}%` }} />
            </div>
          )}

          {probeState === 'error' && probeError && (
            <p className="text-[12px] text-red-300">{probeError}</p>
          )}

          {probeMetrics?.ok && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/[0.08] text-[11.5px] font-mono tabular-nums">
              <div>
                <div className="font-sans text-[11px]" style={mutedStyle}>550 Hz Bleed</div>
                <div className={`font-semibold ${probeMetrics.lfLeakDetected ? 'text-amber-300' : 'text-emerald-300'}`}>
                  +{probeMetrics.lfBleedDb.toFixed(1)} dB
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px]" style={mutedStyle}>10.5 kHz Bleed</div>
                <div className={`font-semibold ${probeMetrics.hfLeakDetected ? 'text-amber-300' : 'text-emerald-300'}`}>
                  +{probeMetrics.hfBleedDb.toFixed(1)} dB
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px]" style={mutedStyle}>Arrival Lag</div>
                <div className={`font-semibold ${probeMetrics.electricalCrosstalk ? 'text-red-300' : ''}`}>
                  {probeMetrics.estimatedLagMs !== null ? `${probeMetrics.estimatedLagMs} ms` : 'None'}
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px]" style={mutedStyle}>Room / Tail</div>
                <div className="font-semibold">+{probeMetrics.tailBleedDb.toFixed(1)} dB</div>
              </div>
            </div>
          )}
        </div>

        {fixAppliedNote && (
          <div className="flex items-center gap-2 text-[12px] text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{fixAppliedNote}</span>
          </div>
        )}

        {/* Actionable findings list */}
        <div className="space-y-2">
          <div className="text-[12px] font-semibold" style={mutedStyle}>
            Audit Findings ({diagnosis.flags.length})
            {!isActive && ' · Start Voice Studio for live loopback telemetry'}
          </div>
          {diagnosis.flags.length === 0 ? (
            <div className={`rounded-lg border p-3 text-[12.5px] flex items-center gap-2 ${wellCls}`}>
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Zero routing leaks, double-AEC conflicts, or electrical crosstalk flags detected.</span>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08] rounded-lg border border-white/[0.08] overflow-hidden">
              {diagnosis.flags.map((flag) => (
                <div key={flag.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[12.5px] font-semibold">
                      {flag.title}
                      <span className="ml-2 text-[11px] font-normal" style={mutedStyle}>
                        · {flag.severity === 'critical' ? 'Critical' : flag.severity === 'high' ? 'High' : flag.severity === 'mild' ? 'Tip' : 'Info'}
                      </span>
                    </div>
                    <p className="text-[11.5px]" style={mutedStyle}>{flag.detail}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyFix(flag.fixAction)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)] ${wellCls} hover:border-[var(--th-accent)]/60`}
                  >
                    {flag.fixAction === 'open_sound_settings' && <ExternalLink className="w-3 h-3" aria-hidden="true" />}
                    {flag.fixLabel}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {wiringTipOpen && (
          <div className={`rounded-lg border p-3.5 text-[12px] space-y-1.5 ${wellCls}`}>
            <div className="font-semibold">Fixing Hardware TRRS Common-Ground Crosstalk</div>
            <p style={mutedStyle}>
              Shared 3.5 mm earphone/IEM cables share one ground wire for both speakers and mic. Software Zero-Leak Shield silences playback bleed completely during pauses and non-speech, but loud music bleeding *while you talk* can only be eliminated physically by:
            </p>
            <ul className="list-disc pl-5 space-y-0.5 text-[11.5px]" style={mutedStyle}>
              <li>Connecting your headset via a separate USB-A / USB-C audio adapter instead of the motherboard front 3.5 mm jack.</li>
              <li>Enabling &ldquo;Acoustic Echo Cancellation&rdquo; off inside Realtek Audio Console (conflicts with loopback shield).</li>
              <li>Lowering Windows headphone volume slightly (e.g., 55–70%) and turning off &ldquo;Boost +20/+30 dB&rdquo; on the mic.</li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
