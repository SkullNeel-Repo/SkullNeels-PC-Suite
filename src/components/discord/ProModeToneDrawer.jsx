import { Sliders, ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import {
  RING_BUFFER_PROFILES,
  GATE_DEPTH_PRESETS,
  DEFAULT_VOICE_PREFS,
  MIN_GATE_THRESHOLD_DB,
  MAX_GATE_THRESHOLD_DB
} from '../../utils/voiceDspMath.mjs';

export default function ProModeToneDrawer() {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const cardCls = isLight ? 'chrono-plate bg-white border-slate-200' : 'chrono-plate border-white/[0.08]';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.08]';
  const borderCls = isLight ? 'border-slate-200' : 'border-white/[0.08]';

  const {
    prefs,
    updatePrefs,
    renderDevices,
    refreshRenderDevices,
    aecStatus,
    recalledMicLabel,
    hasModifiedDspDefaults,
    resetPrefsToDefaults
  } = useVoiceStudio();
  const open = Boolean(prefs.proMode);

  return (
    <section
      role="region"
      aria-label="Pro Mode tone and studio DSP controls"
      className={`rounded-2xl border overflow-hidden ${cardCls}`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => updatePrefs({ proMode: !open })}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          {open ? <ChevronDown className="w-4 h-4 shrink-0 text-[var(--th-accent)]" /> : <ChevronRight className="w-4 h-4 shrink-0 opacity-70" />}
          <Sliders className="w-4 h-4 shrink-0 text-[var(--th-accent)]" aria-hidden="true" />
          <span className="text-[13px] font-bold">Pro Mode Tone Drawer</span>
          {!open && (
            <span className="text-[11.5px] truncate hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
              Dynamic De-Esser · Plosive Guard · Room De-Reverb · 3-Band EQ · Per-Mic Auto-Recall
            </span>
          )}
        </div>
        <span className="text-[11px] font-semibold shrink-0" style={{ color: recalledMicLabel ? '#34d399' : 'var(--text-muted)' }}>
          {recalledMicLabel ? 'Mic profile recalled' : (open ? 'Hide' : 'Optional')}
        </span>
      </button>

      {open && (
        <div className={`px-4 pb-4 pt-3 border-t space-y-3 text-[12px] ${borderCls}`}>
          {/* Row 1: Dynamic De-Esser, Adaptive Plosive Guard, Room De-Reverb, Clarity Restore */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className={`rounded-xl border p-3 space-y-2 ${wellCls}`}>
              <label className="flex items-center justify-between gap-2 font-semibold cursor-pointer">
                <span>Dynamic De-Esser</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs.dynamicDeEsserOn)}
                  onChange={(e) => updatePrefs({ dynamicDeEsserOn: e.target.checked })}
                  className="accent-[var(--th-accent)] cursor-pointer"
                />
              </label>
              <div className="flex justify-between text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                <span>Sibilance Cut</span>
                <span>{Number(prefs.dynamicDeEsserDb ?? -4.5).toFixed(1)} dB</span>
              </div>
              <input
                type="range"
                min={-12}
                max={0}
                step={0.5}
                value={prefs.dynamicDeEsserDb ?? -4.5}
                disabled={!prefs.dynamicDeEsserOn}
                onChange={(e) => updatePrefs({ dynamicDeEsserDb: Number(e.target.value) })}
                aria-label="Dynamic De-Esser reduction in dB"
                className="w-full h-1.5 accent-[var(--th-accent)] cursor-pointer disabled:opacity-40"
              />
            </div>

            <div className={`rounded-xl border p-3 space-y-2 ${wellCls}`}>
              <label className="flex items-center justify-between gap-2 font-semibold cursor-pointer">
                <span>Adaptive Plosive Guard</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs.plosiveGuardOn)}
                  onChange={(e) => updatePrefs({ plosiveGuardOn: e.target.checked })}
                  className="accent-[var(--th-accent)] cursor-pointer"
                />
              </label>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Ducks sub-135 Hz &ldquo;P&rdquo;/&ldquo;B&rdquo; air pops &amp; desk bumps only during bursts — keeps deep voices warm.
              </p>
            </div>

            <div className={`rounded-xl border p-3 space-y-2 ${wellCls}`}>
              <div className="flex justify-between font-semibold">
                <label htmlFor="pro-dereverb-slider">Room De-Reverb</label>
                <span className="font-mono tabular-nums text-[11.5px] text-[var(--th-accent)]">
                  {Math.round((prefs.deReverbStrength || 0) * 100)}%
                </span>
              </div>
              <input
                id="pro-dereverb-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={prefs.deReverbStrength || 0}
                onChange={(e) => updatePrefs({ deReverbStrength: Number(e.target.value) })}
                className="w-full h-1.5 accent-[var(--th-accent)] cursor-pointer"
              />
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Tightens hollow room bounce &amp; wall echo tails.
              </p>
            </div>

            <div className={`rounded-xl border p-3 space-y-2 ${wellCls}`}>
              <div className="flex justify-between font-semibold">
                <label htmlFor="pro-clarity-slider">Anti-Hiss Clarity</label>
                <span className="font-mono tabular-nums text-[11.5px] text-[var(--th-accent)]">
                  {Math.round((prefs.clarityRestore || 0) * 100)}%
                </span>
              </div>
              <input
                id="pro-clarity-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={prefs.clarityRestore || 0}
                onChange={(e) => updatePrefs({ clarityRestore: Number(e.target.value) })}
                className="w-full h-1.5 accent-[var(--th-accent)] cursor-pointer"
              />
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Restores &gt;3.5 kHz air strictly during speech (0 dB in silence).
              </p>
            </div>
          </div>

          {/* Row 2: 3-Band EQ (Warmth / Clarity / Air) + High-Pass */}
          <div className={`rounded-xl border p-3 space-y-2.5 ${wellCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(prefs.eqOn)}
                  onChange={(e) => updatePrefs({ eqOn: e.target.checked })}
                  className="accent-[var(--th-accent)] cursor-pointer"
                />
                3-Band Tone EQ (Warmth / Clarity / Air)
              </label>
              <label className="inline-flex items-center gap-2 text-[11.5px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(prefs.highPassOn)}
                  onChange={(e) => updatePrefs({ highPassOn: e.target.checked })}
                  className="accent-[var(--th-accent)] cursor-pointer"
                />
                High-Pass ({prefs.highPassHz} Hz)
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { key: 'eqLowDb', label: 'Warmth (180 Hz)', val: prefs.eqLowDb },
                { key: 'eqMidDb', label: 'Clarity (3.2 kHz)', val: prefs.eqMidDb },
                { key: 'eqHighDb', label: 'Air (5 kHz)', val: prefs.eqHighDb }
              ].map((band) => (
                <div key={band.key} className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    <span>{band.label}</span>
                    <span>{Number(band.val) >= 0 ? '+' : ''}{Number(band.val).toFixed(1)} dB</span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    disabled={!prefs.eqOn}
                    value={band.val}
                    onChange={(e) => updatePrefs({ [band.key]: Number(e.target.value) })}
                    aria-label={band.label}
                    className="w-full h-1.5 accent-[var(--th-accent)] cursor-pointer disabled:opacity-40"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Row 3: Switches (Auto-Level, Manual Hum Notches, Noise Gate, Per-Mic Auto-Recall) + Latency Profile */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {[
              { key: 'autoLevelOn', label: 'Speech Auto-Level', desc: 'Smooth ±3 dB leveling' },
              { key: 'humFilterOn', label: 'Force Hum Notches', desc: '50–240 Hz mains & harmonics' },
              { key: 'noiseGateOn', label: 'Audio-Thread Gate', desc: `Threshold ${prefs.gateThresholdDb} dB` },
              { key: 'perMicAutoRecall', label: 'Per-Mic Auto-Recall', desc: 'Save settings per mic' }
            ].map((item) => (
              <label key={item.key} className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border cursor-pointer ${wellCls}`}>
                <span className="min-w-0">
                  <span className="block font-semibold truncate">{item.label}</span>
                  <span className="block text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>{item.desc}</span>
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs[item.key])}
                  onChange={(e) => updatePrefs({ [item.key]: e.target.checked })}
                  className="accent-[var(--th-accent)] cursor-pointer shrink-0"
                />
              </label>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                Noise Gate Depth
              </span>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Noise gate depth">
                {GATE_DEPTH_PRESETS.map((g) => {
                  const curFloor = prefs.gateFloorDb ?? -16;
                  const active = Math.abs(curFloor - g.floorDb) <= 3;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      disabled={!prefs.noiseGateOn}
                      title={g.desc}
                      aria-pressed={active}
                      onClick={() => updatePrefs({ gateFloorDb: g.floorDb })}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer disabled:opacity-40 ${
                        active
                          ? 'border-[var(--th-accent)]/60 text-[var(--th-accent)]'
                          : wellCls
                      }`}
                    >
                      {g.label} ({g.floorDb} dB)
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="pro-gate-threshold-slider" className="text-[11.5px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                Noise Gate Threshold
              </label>
              <div className="flex items-center gap-2.5 flex-1 min-w-[180px] max-w-md">
                <input
                  id="pro-gate-threshold-slider"
                  type="range"
                  min={MIN_GATE_THRESHOLD_DB}
                  max={MAX_GATE_THRESHOLD_DB}
                  step={1}
                  disabled={!prefs.noiseGateOn}
                  value={prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb}
                  onChange={(e) => updatePrefs({ gateThresholdDb: Number(e.target.value) })}
                  aria-label="Pro Mode noise gate threshold in decibels"
                  className="w-full h-1.5 accent-[var(--th-accent)] cursor-pointer disabled:opacity-40"
                />
                <span className="font-mono tabular-nums text-[11.5px] font-semibold w-14 text-right whitespace-nowrap shrink-0 text-[var(--th-accent)]">
                  {prefs.gateThresholdDb ?? DEFAULT_VOICE_PREFS.gateThresholdDb} dB
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="text-[11.5px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                Headset Leak Floor
              </span>
              <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.hfLeakSuppress !== false}
                  onChange={(e) => updatePrefs({ hfLeakSuppress: e.target.checked })}
                  className="accent-[var(--th-accent)] cursor-pointer"
                />
                6.8–24 kHz HF Bleed Cut
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Headset zero-leak floor">
              {[
                { label: 'Natural', db: -32, aecMode: 'balanced', zeroLeak: false },
                { label: 'Tight', db: -40, aecMode: 'aggressive', zeroLeak: true },
                { label: 'Zero-Leak', db: -60, aecMode: 'aggressive', zeroLeak: true }
              ].map((opt) => {
                const active = Math.abs((prefs.zeroLeakFloorDb ?? -60) - opt.db) <= 3;
                return (
                  <button
                    key={opt.db}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePrefs({
                      loopbackAecOn: true,
                      loopbackAecMode: opt.aecMode,
                      zeroLeakFloorDb: opt.db,
                      zeroLeakMode: opt.zeroLeak
                    })}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                      active
                        ? 'border-[var(--th-accent)]/60 text-[var(--th-accent)]'
                        : wellCls
                    }`}
                  >
                    {opt.label} ({opt.db} dB)
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Stage 2 Full-Band Noise Suppression (0–24 kHz)
            </span>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Full-band noise suppression toggles">
              {[
                { key: 'studioNsOn', label: 'MMSE-STSA NS', title: 'Full-band 0–24 kHz MCRA spectral noise suppressor (<= 1% CPU)' },
                { key: 'transientSuppressOn', label: 'Click Cut', title: 'Suppresses mechanical keyboard clicks during pauses' },
                { key: 'tonalCleanerOn', label: 'Coil-Whine Cut', title: 'Notches narrowband stationary USB buzz & whine tones' },
                { key: 'comfortNoiseOn', label: 'Comfort Noise', title: 'Subtle -68 dBFS pink-tilted floor during deep cuts' }
              ].map((t) => {
                const on = prefs[t.key] !== false;
                return (
                  <button
                    key={t.key}
                    type="button"
                    title={t.title}
                    aria-pressed={on}
                    onClick={() => updatePrefs({ [t.key]: !on })}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                      on
                        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                        : wellCls
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Ring-Buffer Latency Profile
            </span>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Ring buffer latency profile">
              {RING_BUFFER_PROFILES.map((p) => {
                const active = prefs.latencyProfile === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={p.desc}
                    aria-pressed={active}
                    onClick={() => updatePrefs({ latencyProfile: p.id })}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                      active
                        ? 'border-[var(--th-accent)]/60 text-[var(--th-accent)]'
                        : wellCls
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="aec-loopback-device" className="text-[11.5px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Echo Reference Output (WASAPI Loopback)
            </label>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <select
                id="aec-loopback-device"
                value={prefs.loopbackDeviceId || ''}
                onChange={(e) => updatePrefs({ loopbackDeviceId: e.target.value })}
                className={`rounded-lg border px-2.5 py-1 text-[11.5px] max-w-[300px] cursor-pointer ${wellCls}`}
              >
                <option value="">Auto-Track Windows Default (eConsole + eComm)</option>
                {(Array.isArray(renderDevices) ? renderDevices : []).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => refreshRenderDevices?.()}
                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${wellCls}`}
              >
                Refresh
              </button>
              {aecStatus?.active && aecStatus?.dualCapture && (
                <span className="text-[10.5px] font-mono text-emerald-300">Dual Capture</span>
              )}
            </div>
          </div>

          <div className={`pt-2 border-t flex flex-wrap items-center justify-between gap-2 ${borderCls}`}>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Reverts all Voice Studio DSP settings to safe defaults (preserves your selected mic, bridge &amp; headphones; Undo available).
            </span>
            <button
              type="button"
              id="pro-reset-defaults-btn"
              disabled={!hasModifiedDspDefaults}
              onClick={() => resetPrefsToDefaults?.()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${wellCls}`}
            >
              <RotateCcw className="w-3.5 h-3.5 text-[var(--th-accent)]" aria-hidden="true" />
              Reset DSP Defaults
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
