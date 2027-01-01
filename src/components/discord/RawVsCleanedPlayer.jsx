import { useState, useRef, useEffect } from 'react';
import {
  Mic,
  Play,
  Square,
  Volume2,
  VolumeX,
  ArrowLeftRight,
  Trash2,
  AudioWaveform,
  Download,
  FileJson,
  FolderOpen,
  RotateCcw,
  Repeat,
  X
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import {
  resolveFlipTarget,
  computeSyncFlipPosition,
  computeRecordProgressScale,
  formatTakeSummary
} from '../../utils/rawCleanTestLoop.mjs';

/**
 * Live side-by-side Raw vs Cleaned audio comparison player for Voice Input Studio.
 * Lets users:
 *  - Flip live headphone monitoring instantly between Off / Raw / Cleaned
 *  - Capture a synchronized 30-second Raw & Cleaned take (auto-starting live mic if needed)
 *  - Play either track side-by-side or instant A/B flip at the exact same timestamp
 */
export default function RawVsCleanedPlayer() {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const cardCls = isLight ? 'chrono-plate bg-white border-slate-200' : 'chrono-plate border-white/[0.08]';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.08]';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.12] text-slate-100 hover:border-white/25 hover:bg-white/[0.08]';

  const {
    prefs,
    isActive,
    startSession,
    listenMode,
    setListenMode,
    monitorDevices,
    monitorStatus,
    monitorNote,
    setMonitorOutput,
    inputDb,
    outputDb,
    liveRateHz,
    recording,
    recordSecondsLeft,
    rawSampleUrl,
    cleanSampleUrl,
    loudnessMatch,
    captureInfo,
    sampleFormat,
    downloadRawWav,
    downloadCleanWav,
    exportVoiceReport,
    lastExportPath,
    openLastExportFolder,
    exportingKind,
    recordSideBySideSample,
    stopSampleRecording,
    clearComparisonSamples,
    hasClearedSampleUndo,
    undoClearComparisonSamples,
    dismissClearedSampleUndo
  } = useVoiceStudio();

  const rawAudioRef = useRef(null);
  const cleanAudioRef = useRef(null);
  const pendingAutoRecordRef = useRef(false);
  const recordingRef = useRef(recording);
  const stopSampleRecordingRef = useRef(stopSampleRecording);
  useEffect(() => {
    recordingRef.current = recording;
    stopSampleRecordingRef.current = stopSampleRecording;
  }, [recording, stopSampleRecording]);
  useEffect(() => () => {
    if (recordingRef.current) stopSampleRecordingRef.current?.();
  }, []);
  const [activePlayback, setActivePlayback] = useState('none'); // 'none' | 'raw' | 'clean'
  const [matchLoudness, setMatchLoudness] = useState(true);
  const [loopPlayback, setLoopPlayback] = useState(false);
  const [playbackError, setPlaybackError] = useState('');
  const [rawDuration, setRawDuration] = useState(0);
  const [cleanDuration, setCleanDuration] = useState(0);

  // Reset playback state cleanly whenever a new recording arrives or samples are cleared
  useEffect(() => {
    setPlaybackError('');
    setActivePlayback('none');
    setRawDuration(0);
    setCleanDuration(0);
  }, [rawSampleUrl, cleanSampleUrl]);

  // Keep playback volumes loudness-matched when enabled (attenuates louder track — zero clipping)
  useEffect(() => {
    const rawEl = rawAudioRef.current;
    const cleanEl = cleanAudioRef.current;
    if (rawEl) {
      rawEl.volume = matchLoudness && loudnessMatch?.matched ? Math.max(0.05, Math.min(1, loudnessMatch.rawGainLin)) : 1.0;
    }
    if (cleanEl) {
      cleanEl.volume = matchLoudness && loudnessMatch?.matched ? Math.max(0.05, Math.min(1, loudnessMatch.cleanGainLin)) : 1.0;
    }
  }, [matchLoudness, loudnessMatch, rawSampleUrl, cleanSampleUrl]);

  // Once user clicks "Start & Test (30s)" and stream becomes active, trigger capture cleanly
  useEffect(() => {
    if (isActive && pendingAutoRecordRef.current && !recording) {
      pendingAutoRecordRef.current = false;
      const id = window.setTimeout(() => recordSideBySideSample(), 120);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [isActive, recording, recordSideBySideSample]);

  const handleStartOrRecord = async () => {
    if (recording) {
      stopSampleRecording?.();
      return;
    }
    if (!isActive) {
      pendingAutoRecordRef.current = true;
      try {
        await startSession();
        window.setTimeout(() => {
          if (pendingAutoRecordRef.current) {
            pendingAutoRecordRef.current = false;
            setPlaybackError('Microphone did not start in time — check Windows mic permissions or your selected Input Mic.');
          }
        }, 4500);
      } catch (err) {
        pendingAutoRecordRef.current = false;
        setPlaybackError(err?.message || 'Could not start microphone capture.');
      }
      return;
    }
    recordSideBySideSample();
  };

  const playTrack = (which) => {
    const rawEl = rawAudioRef.current;
    const cleanEl = cleanAudioRef.current;
    if (!rawEl || !cleanEl) return;
    const target = which === 'raw' ? rawEl : cleanEl;
    const other = which === 'raw' ? cleanEl : rawEl;
    try {
      setPlaybackError('');
      other.pause();
      if (target.ended) target.currentTime = 0;
      const playPromise = target.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          setActivePlayback('none');
          setPlaybackError(err?.message || 'Could not play recorded audio sample.');
        });
      }
      setActivePlayback(which);
    } catch (err) {
      setPlaybackError(err?.message || 'Could not play recorded audio sample.');
    }
  };

  const handleInstantFlip = () => {
    const rawEl = rawAudioRef.current;
    const cleanEl = cleanAudioRef.current;
    if (!rawEl || !cleanEl) return;
    const nextTrack = resolveFlipTarget({
      activePlayback,
      rawPaused: rawEl.paused,
      cleanPaused: cleanEl.paused
    });
    const switchToClean = nextTrack === 'clean';
    const fromEl = switchToClean ? rawEl : cleanEl;
    const toEl = switchToClean ? cleanEl : rawEl;
    try {
      setPlaybackError('');
      const rawDur = Number(toEl.duration);
      const syncPos = Number.isFinite(rawDur) && rawDur > 0
        ? computeSyncFlipPosition({
          fromTime: fromEl.currentTime,
          targetDuration: rawDur,
          loop: loopPlayback
        })
        : 0;
      fromEl.pause();
      toEl.currentTime = syncPos;
      const playPromise = toEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          setActivePlayback('none');
          setPlaybackError(err?.message || 'Could not switch playback stream.');
        });
      }
      setActivePlayback(nextTrack);
    } catch (err) {
      setPlaybackError(err?.message || 'Could not switch playback stream.');
    }
  };

  const handleClear = () => {
    try {
      rawAudioRef.current?.pause();
      cleanAudioRef.current?.pause();
    } catch {}
    setPlaybackError('');
    setActivePlayback('none');
    clearComparisonSamples?.();
  };

  const khzText = liveRateHz
    ? `${(liveRateHz / 1000).toFixed(liveRateHz % 1000 === 0 ? 0 : 1)} kHz`
    : '48 kHz';
  const hasSamples = Boolean(rawSampleUrl && cleanSampleUrl);
  const canExport = hasSamples && (!captureInfo || captureInfo.sampleCount >= 480);
  const meterPct = (db) => Math.max(0, Math.min(100, Math.round(((db + 90) / 90) * 100)));

  return (
    <section
      role="region"
      aria-label="Live side-by-side Raw vs Cleaned audio comparison player"
      className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <h3 className="text-[13.5px] font-bold flex items-center gap-2">
            <AudioWaveform className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
            Live Raw vs Cleaned Comparison Player
          </h3>
          <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            Capture a lossless {khzText} WAV 30-second take to compare your untouched mic against enhanced output at equal perceived loudness.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Instant Live Monitor Switch */}
          <div
            className={`inline-flex p-0.5 rounded-lg border gap-0.5 ${wellCls}`}
            role="group"
            aria-label="Live headphone A/B monitor"
          >
            {[
              { id: 'off', label: 'Off', icon: VolumeX },
              { id: 'raw', label: 'Hear Raw', icon: Volume2 },
              { id: 'clean', label: 'Hear Cleaned', icon: Volume2 }
            ].map((m) => {
              const Icon = m.icon;
              const active = listenMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setListenMode(m.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    active ? 'bg-[var(--th-accent)] text-slate-950 font-semibold' : ''
                  }`}
                >
                  <Icon className="w-3 h-3" aria-hidden="true" />
                  {m.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleStartOrRecord}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              recording
                ? (isLight ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-red-500 text-white hover:bg-red-600')
                : 'bg-[var(--th-accent)] text-slate-950 hover:opacity-95'
            }`}
          >
            {recording ? <Square className="w-3 h-3 fill-current" aria-hidden="true" /> : <Mic className="w-3.5 h-3.5" aria-hidden="true" />}
            {recording
              ? `Stop (${recordSecondsLeft || 30}s)`
              : isActive
                ? 'Record 30s Test'
                : 'Start & Test (30s)'}
          </button>
          <button
            type="button"
            disabled={exportingKind === 'report'}
            onClick={() => exportVoiceReport?.()}
            title="Export redacted Voice Studio telemetry JSON (sample rate, drift, glitches, DSP cuts, real CPU/GPU/RAM)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50 ${btnCls}`}
          >
            <FileJson className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
            {exportingKind === 'report' ? 'Saving...' : 'Export Report'}
          </button>

          {lastExportPath && (
            <button
              type="button"
              onClick={() => openLastExportFolder?.()}
              title={`Open saved file location: ${lastExportPath}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] font-semibold whitespace-nowrap cursor-pointer ${btnCls}`}
            >
              <FolderOpen className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Open Folder
            </button>
          )}
        </div>
      </div>

      {/* Synchronized Recording Progress Strip */}
      {recording && (
        <div className={`rounded-xl border px-3 py-2 flex items-center gap-3 text-[11.5px] ${wellCls}`}>
          <span className="inline-flex items-center gap-1.5 font-semibold text-red-400 shrink-0">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
            Recording synchronized take…
          </span>
          <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
            <div
              className="h-full bg-red-500 transition-transform duration-300 origin-left"
              style={{ transform: `scaleX(${computeRecordProgressScale(recordSecondsLeft, 30)})` }}
            />
          </div>
          <span className="font-mono tabular-nums shrink-0">{recordSecondsLeft || 30}s left</span>
        </div>
      )}

      {/* Inline Undo Clear Status Bar (stays visible until restored, dismissed, or new take) */}
      {hasClearedSampleUndo && !hasSamples && !recording && (
        <div
          role="status"
          className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] ${isLight ? 'bg-amber-50 border-amber-200 text-amber-900' : 'border-amber-400/35 bg-amber-500/10 text-amber-200'}`}
        >
          <span>Cleared your last 30-second comparison take.</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              id="raw-clean-undo-clear-btn"
              onClick={() => undoClearComparisonSamples?.()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-400/50 text-[11px] font-semibold cursor-pointer hover:opacity-85"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Undo Clear
            </button>
            <button
              type="button"
              onClick={() => dismissClearedSampleUndo?.()}
              aria-label="Dismiss undo notice"
              className="p-1 rounded-md hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Dedicated Take Control Strip (keeps header uncluttered during rapid A/B loops) */}
      {hasSamples && !recording && (
        <div className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] ${wellCls}`}>
          <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {formatTakeSummary({ captureInfo, loudnessMatch, rawDuration, cleanDuration })}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <label
              title="Continuously loop the 30-second take while flipping Raw ↔ Cleaned"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${btnCls}`}
            >
              <input
                type="checkbox"
                checked={loopPlayback}
                onChange={(e) => setLoopPlayback(e.target.checked)}
                className="accent-[var(--th-accent)] cursor-pointer"
              />
              <Repeat className="w-3 h-3 text-[var(--th-accent)]" aria-hidden="true" />
              A/B Loop
            </label>
            {loudnessMatch?.matched && (
              <label
                title="Matches perceived active-speech RMS so louder output never skews A/B comparisons"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${btnCls}`}
              >
                <input
                  type="checkbox"
                  checked={matchLoudness}
                  onChange={(e) => setMatchLoudness(e.target.checked)}
                  className="accent-[var(--th-accent)] cursor-pointer"
                />
                Loudness Match
              </label>
            )}
            <button
              type="button"
              id="raw-clean-flip-btn"
              onClick={handleInstantFlip}
              title="Switch between Raw and Cleaned at the exact same timestamp"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] font-semibold whitespace-nowrap cursor-pointer ${btnCls}`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
              Flip {resolveFlipTarget({ activePlayback }) === 'clean' ? '→ Cleaned' : '→ Raw'}
            </button>
            <button
              type="button"
              id="raw-clean-clear-btn"
              onClick={handleClear}
              aria-label="Clear recorded comparison samples"
              title="Clear recorded samples (one-click Undo available)"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${btnCls}`}
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Headphone Monitor Output Picker (isolated real headset — Hard Feedback-Loop Guard blocks virtual cables) */}
      <div className={`rounded-xl border px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2 text-[11.5px] ${wellCls}`}>
        <label htmlFor="monitor-output-select" className="font-semibold shrink-0 flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
          <Volume2 className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
          Headphones (Monitor Only)
        </label>
        <select
          id="monitor-output-select"
          value={prefs?.monitorOutputId || ''}
          onChange={(e) => setMonitorOutput?.(e.target.value)}
          className={`flex-1 min-w-0 px-2.5 py-1 rounded-lg border text-[11.5px] cursor-pointer focus:outline-none focus:border-[var(--th-accent)] ${isLight ? 'bg-white border-slate-200' : 'bg-black/25 border-white/[0.1]'}`}
          style={{ color: isLight ? '#0f172a' : '#f1f5f9' }}
        >
          {monitorDevices?.length > 0 ? (
            monitorDevices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>{d.displayLabel}</option>
            ))
          ) : (
            <option value="">No real headphones/speakers detected</option>
          )}
        </select>
        {monitorStatus === 'blocked' ? (
          <span className="text-[11px] font-semibold text-amber-400 shrink-0">Loop Guard Blocked</span>
        ) : monitorStatus === 'active' ? (
          <span className="text-[11px] font-semibold text-emerald-400 shrink-0">Safe Headset Out</span>
        ) : (
          <span className="text-[10.5px] shrink-0" style={{ color: 'var(--text-muted)' }}>Virtual cables excluded</span>
        )}
      </div>

      {monitorNote && (monitorStatus === 'blocked' || monitorStatus === 'error') && (
        <div role="alert" className="rounded-xl border border-amber-400/40 bg-amber-500/12 px-3 py-2 text-[11.5px] text-amber-300">
          {monitorNote}
        </div>
      )}

      {/* Playback / Empty / Silent Take Alert */}
      {(playbackError || (hasSamples && captureInfo?.isSilent)) && (
        <div
          role="alert"
          className="rounded-xl border border-amber-400/40 bg-amber-500/12 px-3 py-2 text-[11.5px] text-amber-300"
        >
          {playbackError
            ? `Playback error: ${playbackError}`
            : `Silent take captured (${captureInfo.durationSec.toFixed(1)}s · ${captureInfo.rawPeakDb} dBFS). Check your mic mute switch, Windows Input volume, or restart your PC if you just installed VB-CABLE.`}
        </div>
      )}

      {/* Side-by-Side Dual Decks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Left Deck: Raw Microphone */}
        <div className={`rounded-xl border p-3 space-y-2 transition-colors ${
          activePlayback === 'raw' ? 'border-slate-400/70' : wellCls
        } ${activePlayback === 'raw' ? (isLight ? 'bg-slate-100' : 'bg-white/[0.06]') : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" aria-hidden="true" />
              <span className="text-[12.5px] font-bold">Raw Microphone</span>
              <span className="text-[10.5px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {isActive
                  ? `${Math.round(inputDb)} dB`
                  : captureInfo
                    ? `${captureInfo.durationSec.toFixed(1)}s · ${captureInfo.isSilent ? 'Silent' : `${captureInfo.rawPeakDb} dB`}`
                    : (rawDuration > 0 ? `${rawDuration.toFixed(1)}s` : 'Unprocessed')}
              </span>
            </div>
            {hasSamples && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={exportingKind === 'raw' || !canExport}
                  onClick={() => downloadRawWav?.()}
                  title={`Export raw ${sampleFormat === 'webm' ? 'WebM' : 'PCM16 WAV'} via Windows Save dialog`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${btnCls}`}
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  {exportingKind === 'raw' ? 'Saving...' : (sampleFormat === 'webm' ? 'WebM' : 'WAV')}
                </button>
                <button
                  type="button"
                  disabled={!canExport}
                  onClick={() => playTrack('raw')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${btnCls}`}
                >
                  <Play className="w-3 h-3" aria-hidden="true" />
                  Play Raw
                </button>
              </div>
            )}
          </div>
          <div className={`h-1 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
            <div
              className="h-full bg-slate-400 transition-transform duration-75 origin-left"
              style={{ transform: `scaleX(${isActive ? meterPct(inputDb) / 100 : 0})` }}
            />
          </div>
          {rawSampleUrl ? (
            <audio
              ref={rawAudioRef}
              controls
              loop={loopPlayback}
              preload="metadata"
              src={rawSampleUrl}
              onLoadedMetadata={(e) => setRawDuration(Number(e.currentTarget?.duration) || 0)}
              onError={() => setPlaybackError('Could not load raw audio sample for playback. Try recording a new 30-second take.')}
              onPlay={() => { setPlaybackError(''); setActivePlayback('raw'); }}
              onEnded={() => setActivePlayback((cur) => (cur === 'raw' ? 'none' : cur))}
              className="w-full h-8"
              aria-label="Raw microphone 30 second recording"
            />
          ) : (
            <div className={`h-8 rounded-lg border border-dashed flex items-center justify-center text-[11px] ${
              isLight ? 'border-slate-300 text-slate-500' : 'border-white/12 text-slate-400'
            }`}>
              Press Record 30s Test to capture raw voice
            </div>
          )}
        </div>

        {/* Right Deck: Cleaned Output */}
        <div className={`rounded-xl border p-3 space-y-2 transition-colors ${
          activePlayback === 'clean' ? 'border-[var(--th-accent)]' : wellCls
        }`} style={activePlayback === 'clean' ? { backgroundColor: 'color-mix(in srgb, var(--th-accent) 10%, transparent)' } : undefined}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[var(--th-accent)] shrink-0" aria-hidden="true" />
              <span className="text-[12.5px] font-bold text-[var(--th-accent)]">Cleaned Output</span>
              <span className="text-[10.5px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {isActive
                  ? `${Math.round(outputDb)} dB`
                  : cleanDuration > 0
                    ? `${cleanDuration.toFixed(1)}s`
                    : (captureInfo ? `${captureInfo.durationSec.toFixed(1)}s` : 'Auto Studio')}
              </span>
            </div>
            {hasSamples && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={exportingKind === 'clean' || !canExport}
                  onClick={() => downloadCleanWav?.()}
                  title={`Export enhanced ${sampleFormat === 'webm' ? 'WebM' : 'PCM16 WAV'} via Windows Save dialog`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${btnCls}`}
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  {exportingKind === 'clean' ? 'Saving...' : (sampleFormat === 'webm' ? 'WebM' : 'WAV')}
                </button>
                <button
                  type="button"
                  disabled={!canExport}
                  onClick={() => playTrack('clean')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--th-accent)] text-slate-950 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3 h-3" aria-hidden="true" />
                  Play Cleaned
                </button>
              </div>
            )}
          </div>
          <div className={`h-1 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
            <div
              className="h-full bg-[var(--th-accent)] transition-transform duration-75 origin-left"
              style={{ transform: `scaleX(${isActive ? meterPct(outputDb) / 100 : 0})` }}
            />
          </div>
          {cleanSampleUrl ? (
            <audio
              ref={cleanAudioRef}
              controls
              loop={loopPlayback}
              preload="metadata"
              src={cleanSampleUrl}
              onLoadedMetadata={(e) => setCleanDuration(Number(e.currentTarget?.duration) || 0)}
              onError={() => setPlaybackError('Could not load enhanced audio sample for playback. Try recording a new 30-second take.')}
              onPlay={() => { setPlaybackError(''); setActivePlayback('clean'); }}
              onEnded={() => setActivePlayback((cur) => (cur === 'clean' ? 'none' : cur))}
              className="w-full h-8"
              aria-label="Cleaned studio output 30 second recording"
            />
          ) : (
            <div className={`h-8 rounded-lg border border-dashed flex items-center justify-center text-[11px] ${
              isLight ? 'border-slate-300 text-slate-500' : 'border-white/12 text-slate-400'
            }`}>
              Synchronized enhanced take will appear here
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
