import { useState } from 'react';
import {
  UserCheck,
  Mic,
  Trash2,
  ShieldCheck,
  Download,
  ChevronDown,
  ChevronRight,
  HardDrive
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';

const STRICTNESS_OPTIONS = [
  { id: 'off', label: 'Off', desc: 'Allow all speakers in the room' },
  { id: 'balanced', label: 'Balanced Room', desc: 'Duck other voices by ~15 dB' },
  { id: 'strict', label: 'Strict Only-Me', desc: 'Cut other voices by ~32 dB' }
];

function formatMb(bytes) {
  return `${(Number(bytes || 0) / (1024 * 1024)).toFixed(1)} MB`;
}

export default function VoiceprintCard() {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const cardCls = isLight ? 'chrono-plate bg-white border-slate-200' : 'chrono-plate border-white/[0.08]';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.08]';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.12] text-slate-100 hover:border-white/25 hover:bg-white/[0.08]';

  const {
    isActive,
    prefs,
    updatePrefs,
    voiceprintInfo,
    enrollingVoiceprint,
    enrollSecondsLeft,
    enrollVoiceprint,
    deleteVoiceprint,
    speakerMatchPct,
    speakerMatched,
    voiceModelsState,
    downloadVoiceModel,
    deleteVoiceModel,
    modelDownloadingId,
    modelDownloadPct,
    modelError,
    neuralStatus
  } = useVoiceStudio();

  const [packsOpen, setPacksOpen] = useState(false);

  return (
    <section
      role="region"
      aria-label="Only My Voice speaker lock and verified neural packs"
      className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <UserCheck className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
            <h3 className="text-[13.5px] font-bold">Only My Voice (Speaker Lock)</h3>
            <span className={`px-2 py-0.5 rounded-full border text-[10.5px] font-semibold whitespace-nowrap ${
              voiceprintInfo
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                : isLight
                  ? 'bg-slate-100 border-slate-300 text-slate-600'
                  : 'bg-white/[0.05] border-white/10 text-slate-400'
            }`}>
              {voiceprintInfo
                ? (voiceprintInfo.matcherKind === 'campplus_onnx' && neuralStatus?.campplusReady
                  ? 'CAM++ Neural (Local)'
                  : 'Acoustic Voiceprint (Local)')
                : 'Not Enrolled'}
            </span>
          </div>
          <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            Suppresses different voices in pauses &amp; solo speech using a 20-dim local pitch/timbre fingerprint. Raw enrollment audio is discarded immediately — never uploaded.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!isActive || enrollingVoiceprint}
            onClick={() => enrollVoiceprint?.()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50 ${
              enrollingVoiceprint
                ? 'bg-red-500 text-white'
                : 'bg-[var(--th-accent)] text-slate-950 hover:opacity-95'
            }`}
          >
            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
            {enrollingVoiceprint
              ? `Enrolling… ${enrollSecondsLeft || 5}s`
              : voiceprintInfo
                ? 'Re-Enroll (5s)'
                : 'Enroll My Voice (5s)'}
          </button>

          {voiceprintInfo && (
            <button
              type="button"
              onClick={() => deleteVoiceprint?.()}
              title="Delete local voiceprint embedding"
              aria-label="Delete local voiceprint"
              className={`p-1.5 rounded-lg border cursor-pointer ${btnCls}`}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Other-speaker suppression mode">
          <span className="text-[11px] font-semibold mr-1" style={{ color: 'var(--text-muted)' }}>
            Room Suppression
          </span>
          {STRICTNESS_OPTIONS.map((opt) => {
            const active = (prefs.tseStrictness || 'strict') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                title={opt.desc}
                aria-pressed={active}
                onClick={() => updatePrefs({ tseStrictness: opt.id })}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'border-[var(--th-accent)]/60 text-[var(--th-accent)]'
                    : btnCls
                }`}
                style={active ? { backgroundColor: 'color-mix(in srgb, var(--th-accent) 14%, transparent)' } : undefined}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
          {voiceprintInfo && (
            <span>
              Enrolled: <strong>{voiceprintInfo.quality}</strong> ({voiceprintInfo.pitchMedianHz} Hz)
            </span>
          )}
          {voiceprintInfo && isActive && prefs.tseStrictness !== 'off' && (
            <span className={`px-2 py-0.5 rounded-md border ${
              speakerMatchPct === null
                ? (isLight ? 'border-slate-300 text-slate-500' : 'border-white/10 text-slate-400')
                : speakerMatched
                  ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-400/35 bg-amber-500/10 text-amber-300'
            }`}>
              Match: {speakerMatchPct === null ? 'Listening' : `${speakerMatchPct}%`}
            </span>
          )}
        </div>
      </div>

      {/* Collapsible Opt-In SHA-256 Verified Neural Model Packs */}
      <div className={`rounded-xl border overflow-hidden ${wellCls}`}>
        <button
          type="button"
          aria-expanded={packsOpen}
          onClick={() => setPacksOpen((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[12px] font-semibold cursor-pointer hover:bg-white/[0.03]"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            {packsOpen ? <ChevronDown className="w-3.5 h-3.5 text-[var(--th-accent)] shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 opacity-70 shrink-0" />}
            <HardDrive className="w-3.5 h-3.5 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
            Optional Neural Model Packs (SHA-256 Verified · Pure ONNX Data)
          </span>
          <span className="text-[10.5px] font-normal shrink-0" style={{ color: 'var(--text-muted)' }}>
            {voiceModelsState.models.filter((m) => m.verified).length}/{voiceModelsState.models.length || 2} verified
          </span>
        </button>

        {packsOpen && (
          <div className={`px-3 pb-3 pt-2 border-t space-y-2 ${isLight ? 'border-slate-200' : 'border-white/[0.06]'}`}>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Downloaded strictly on request from official <code>k2-fsa/sherpa-onnx</code> GitHub Releases and verified with <code>crypto.timingSafeEqual</code> SHA-256. Stored locally as pure data files — zero executables. Both packs execute live via the bundled lean ONNX Runtime Web WASM engine (<code>dpdfnet-worker.js</code> &amp; <code>campplus-worker.js</code>) with automatic fallback to RNNoise WASM / local acoustic voiceprint.
            </p>
            {modelError && (
              <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
                {modelError}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {voiceModelsState.models.map((m) => {
                const isBusy = modelDownloadingId === m.id;
                return (
                  <div key={m.id} className={`rounded-lg border p-2.5 space-y-1.5 ${isLight ? 'bg-white border-slate-200' : 'bg-black/20 border-white/[0.08]'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[12px] font-semibold truncate">{m.name}</div>
                        <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                          {formatMb(m.sizeBytes)} · {m.license}
                        </div>
                      </div>
                      {m.verified && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-400/35 bg-emerald-500/10 text-[10px] font-semibold text-emerald-300 shrink-0">
                          <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                          Verified
                        </span>
                      )}
                    </div>
                    <p className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>{m.summary}</p>
                    <div className="flex items-center gap-2 pt-0.5">
                      {!m.verified ? (
                        <button
                          type="button"
                          disabled={Boolean(modelDownloadingId)}
                          onClick={() => downloadVoiceModel?.(m.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${btnCls}`}
                        >
                          <Download className="w-3 h-3 text-[var(--th-accent)]" aria-hidden="true" />
                          {isBusy ? `Downloading ${modelDownloadPct}%` : `Download (${formatMb(m.sizeBytes)})`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => deleteVoiceModel?.(m.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${btnCls}`}
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
