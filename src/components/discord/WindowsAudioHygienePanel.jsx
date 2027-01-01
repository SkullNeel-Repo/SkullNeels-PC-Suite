import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  RotateCcw,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  Info,
  AlertCircle,
  Wrench,
  X,
  ChevronDown,
  ChevronUp,
  Search,
  Copy,
  Check
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import {
  summarizeMicChecks,
  filterMicChecks,
  filterTroubleshootingItems,
  buildHygieneSummaryText
} from '../../utils/audioHygieneHelpers.mjs';

export default function WindowsAudioHygienePanel({ onLog }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const borderCls = isLight ? 'border-slate-200' : 'border-white/[0.08]';
  const cardCls = isLight ? 'chrono-plate bg-white border-slate-200' : 'chrono-plate border-white/[0.08]';
  const wellCls = isLight ? 'bg-slate-50 border-slate-200' : 'chrono-well border-white/[0.06]';
  const btnCls = isLight
    ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
    : 'chrono-well border-white/[0.12] text-slate-100 hover:border-white/25 hover:bg-white/[0.08]';

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'attention'
  const [troubleOpen, setTroubleOpen] = useState(false);
  const [troubleQuery, setTroubleQuery] = useState('');
  const [driversOpen, setDriversOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedFixId, setCopiedFixId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await window.electronAPI?.getAudioStatus?.();
      if (res?.ok) {
        setStatus(res);
      } else {
        setLoadError(res?.error || 'Could not read Windows audio hygiene status.');
      }
    } catch (err) {
      setLoadError(err?.message || 'Could not read Windows audio hygiene status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSetDucking = async (val, actionLabel) => {
    setBusy(true);
    setNote('');
    try {
      const res = await window.electronAPI?.setCommunicationsDucking?.(val);
      if (res?.ok) {
        const msg = actionLabel || `Windows Communications Ducking set to "${res.label}".`;
        onLog?.({ title: 'Audio ducking updated', type: 'success', message: msg });
        setNote(msg);
        await load();
      } else {
        setNote(res?.error || 'Could not update Windows Communications Ducking.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRevertDucking = async () => {
    setBusy(true);
    setNote('');
    try {
      const res = await window.electronAPI?.revertCommunicationsDucking?.();
      if (res?.ok) {
        onLog?.({ title: 'Audio ducking reverted', type: 'info', message: 'Restored original Windows setting.' });
        setNote('Restored original Windows Communications Ducking baseline.');
        await load();
      } else {
        setNote(res?.error || 'Could not revert ducking setting.');
      }
    } finally {
      setBusy(false);
    }
  };

  const openWinUri = (uri) => {
    window.electronAPI?.openWindowsSettings?.(uri).catch(() => {});
  };

  const duck = status?.ducking;
  const defaultDuckVal = Number.isFinite(Number(status?.defaultDuckingValue)) ? Number(status.defaultDuckingValue) : 2;
  const checks = useMemo(() => (Array.isArray(status?.micChecks) ? status.micChecks : []), [status]);
  const options = useMemo(() => (Array.isArray(status?.guidance?.options) ? status.guidance.options : []), [status]);
  const troubleshooting = useMemo(() => (Array.isArray(status?.troubleshooting) ? status.troubleshooting : []), [status]);

  const summary = useMemo(() => summarizeMicChecks(checks), [checks]);
  const visibleChecks = useMemo(() => filterMicChecks(checks, filterMode), [checks, filterMode]);
  const filteredTrouble = useMemo(() => filterTroubleshootingItems(troubleshooting, troubleQuery), [troubleshooting, troubleQuery]);
  const detectedDriverCount = useMemo(() => options.filter((o) => Boolean(o?.installed)).length, [options]);

  const handleCopySummary = () => {
    const text = buildHygieneSummaryText({
      checks,
      gpuName: status?.guidance?.gpuName || '',
      detectedDriverCount,
      totalDriverCount: options.length
    });
    if (!navigator.clipboard?.writeText) {
      setNote('Clipboard unavailable — select and copy text manually.');
      return;
    }
    navigator.clipboard.writeText(text).then(() => {
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1800);
    }).catch(() => {
      setNote('Clipboard access blocked — select and copy text manually.');
    });
  };

  const handleCopyFix = (item) => {
    const text = `${item.symptom}\nCause: ${item.cause}\nFix: ${item.fix}`;
    if (!navigator.clipboard?.writeText) {
      setNote('Clipboard unavailable — select and copy fix manually.');
      return;
    }
    navigator.clipboard.writeText(text).then(() => {
      setCopiedFixId(item.id);
      window.setTimeout(() => setCopiedFixId(''), 1800);
    }).catch(() => {
      setNote('Clipboard access blocked — select and copy fix manually.');
    });
  };

  const allOptimal = summary.total > 0 && summary.attentionCount === 0;

  return (
    <div className="space-y-3.5">
      {/* Windows Mic Checks */}
      <section className={`rounded-2xl border overflow-hidden ${cardCls}`} aria-label="Windows Microphone and Audio Hygiene checks">
        {/* Top GPU-composited completion hairline */}
        <div className={`h-[3px] w-full ${isLight ? 'bg-slate-200' : 'bg-white/[0.08]'}`}>
          <div
            className={`h-full w-full origin-left transition-transform duration-300 ${allOptimal ? 'bg-emerald-400' : 'bg-[var(--th-accent)]'}`}
            style={{ transform: `scaleX(${summary.progressScale.toFixed(4)})` }}
          />
        </div>

        <div className="p-4 space-y-3">
          {/* Header Row */}
          <div className="flex flex-wrap items-start justify-between gap-3 px-1">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[16px] font-bold tracking-tight">Windows Microphone &amp; Audio Hygiene</h2>
                {!loading && summary.total > 0 && (
                  <span className={`text-[11.5px] font-mono tabular-nums font-semibold ${allOptimal ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {summary.optimalCount}/{summary.total - summary.advisoryCount} Optimal
                    {summary.attentionCount > 0 ? ` · ${summary.attentionCount} to fix` : ''}
                  </span>
                )}
              </div>
              <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                Needs-attention items appear first. Checks ducking, privacy permissions, default mic &amp; 48 kHz / 0 dB gain hygiene.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {checks.length > 0 && (
                <button
                  type="button"
                  id="audio-hygiene-copy-summary-btn"
                  onClick={handleCopySummary}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] font-medium whitespace-nowrap cursor-pointer ${btnCls}`}
                >
                  {copiedSummary ? <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  {copiedSummary ? 'Copied' : 'Copy Summary'}
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={load}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${btnCls}`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh
              </button>
            </div>
          </div>

          {/* Filter Strip (shown inline only when there are actionable issues) */}
          {!loading && summary.total > 0 && summary.attentionCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className={`inline-flex p-0.5 rounded-lg border gap-0.5 ${wellCls}`} role="group" aria-label="Filter hygiene checks">
                {[
                  { id: 'all', label: `All (${summary.total})` },
                  { id: 'attention', label: `Needs Attention (${summary.attentionCount})` }
                ].map((opt) => {
                  const active = filterMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilterMode(opt.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        active ? 'bg-[var(--th-accent)] text-slate-950' : ''
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {summary.advisoryCount > 0 ? `${summary.advisoryCount} advisory tip${summary.advisoryCount === 1 ? '' : 's'} included` : 'All checks live'}
              </span>
            </div>
          )}

          {/* Status / Error Alerts */}
          {loadError && (
            <div role="alert" className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-2.5 text-[12px] text-amber-300 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                {loadError}
              </span>
              <button
                type="button"
                onClick={load}
                className="px-2.5 py-1 rounded-md border border-amber-400/45 text-[11px] font-semibold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {note && (
            <div role="status" className={`px-4 py-2.5 rounded-xl border text-[12px] flex items-center justify-between gap-3 ${wellCls}`} style={{ color: 'var(--th-accent)' }}>
              <span className="min-w-0 flex-1">{note}</span>
              <button
                type="button"
                onClick={() => setNote('')}
                aria-label="Dismiss message"
                className={`p-1 rounded-md shrink-0 cursor-pointer transition-colors ${isLight ? 'hover:bg-slate-200 text-slate-600' : 'hover:bg-white/10 text-slate-300'}`}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Loading State */}
          {loading && checks.length === 0 ? (
            <div className={`rounded-xl border px-4 py-6 text-center text-[12px] flex items-center justify-center gap-2 ${wellCls}`} style={{ color: 'var(--text-muted)' }}>
              <RefreshCw className="w-4 h-4 animate-spin text-[var(--th-accent)]" aria-hidden="true" />
              Auditing Windows audio hygiene…
            </div>
          ) : visibleChecks.length === 0 ? (
            <div className={`rounded-xl border px-4 py-5 text-center text-[12.5px] flex items-center justify-center gap-2 ${wellCls}`}>
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="text-emerald-400 font-medium">
                {filterMode === 'attention' ? 'No hygiene issues need attention.' : 'No audio hygiene checks reported yet.'}
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              {visibleChecks.map((chk) => (
                <div
                  key={chk.id}
                  className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${wellCls} ${
                    chk.status === 'needs_attention' ? 'border-l-2 border-l-amber-400' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-[13.5px]">
                      {chk.status === 'optimal' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />}
                      {chk.status === 'needs_attention' && <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />}
                      {chk.status === 'advisory' && <Info className="w-4 h-4 opacity-60 shrink-0" aria-hidden="true" />}
                      <span className="font-semibold">{chk.title}</span>
                      <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>·</span>
                      <span
                        className={`text-[12px] font-medium ${
                          chk.status === 'optimal'
                            ? 'text-emerald-400'
                            : chk.status === 'needs_attention'
                              ? 'text-amber-400'
                              : ''
                        }`}
                        style={chk.status === 'advisory' ? { color: 'var(--text-muted)' } : undefined}
                      >
                        {chk.currentLabel}
                      </span>
                    </div>
                    <p className="text-[12px] mt-1 max-w-2xl leading-snug" style={{ color: 'var(--text-muted)' }}>
                      {chk.detail} Target: <strong>{chk.targetLabel}</strong>.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {chk.id === 'comms_ducking' && duck ? (
                      <>
                        {duck.ledger?.canRevert && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleRevertDucking}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-45 ${btnCls}`}
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            Revert
                          </button>
                        )}
                        {!duck.isWindowsDefault && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSetDucking(defaultDuckVal, 'Reset Windows Communications Ducking to factory default (Reduce by 50%).')}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-45 ${btnCls}`}
                          >
                            Reset to Default
                          </button>
                        )}
                        {duck.isOptimal ? (
                          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-400 whitespace-nowrap pl-1">
                            Do Nothing Active
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSetDucking(3)}
                            className="px-3 py-1.5 rounded-lg bg-[var(--th-accent)] text-slate-950 text-[12px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            Set to Do Nothing
                          </button>
                        )}
                      </>
                    ) : chk.msSettingsUri ? (
                      <button
                        type="button"
                        onClick={() => openWinUri(chk.msSettingsUri)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-medium whitespace-nowrap cursor-pointer ${btnCls}`}
                      >
                        {chk.id === 'mic_privacy' ? 'Open Privacy Settings' : 'Open Sound Settings'}
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Collapsible Discord Voice Troubleshooting Checklist */}
      {troubleshooting.length > 0 && (
        <section className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
          <button
            type="button"
            aria-expanded={troubleOpen}
            aria-controls="audio-hygiene-trouble-body"
            onClick={() => setTroubleOpen((v) => !v)}
            className="w-full flex flex-wrap items-center justify-between gap-3 text-left px-1 cursor-pointer"
          >
            <div className="min-w-0">
              <h3 className="text-[14.5px] font-bold flex items-center gap-2">
                <Wrench className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
                Discord Voice Troubleshooting Checklist
                <span className="text-[11px] font-mono tabular-nums font-normal" style={{ color: 'var(--text-muted)' }}>
                  ({troubleshooting.length} guides)
                </span>
              </h3>
              <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Searchable quick fixes for mic dropouts, echo, and robotic audio on any Windows PC.
              </p>
            </div>
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11.5px] font-medium shrink-0 ${btnCls}`}>
              {troubleOpen ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
              {troubleOpen ? 'Hide' : 'Show Guides'}
            </span>
          </button>

          {troubleOpen && (
            <div id="audio-hygiene-trouble-body" className="space-y-2.5 pt-1 border-t border-white/[0.06]">
              <div className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 ${wellCls}`}>
                <Search className="w-3.5 h-3.5 shrink-0 opacity-60" aria-hidden="true" />
                <input
                  type="search"
                  value={troubleQuery}
                  onChange={(e) => setTroubleQuery(e.target.value)}
                  placeholder="Search symptom, cause, or fix (e.g. echo, robotic, muted)…"
                  aria-label="Search troubleshooting checklist"
                  className="w-full bg-transparent text-[12px] focus:outline-none"
                />
                {troubleQuery && (
                  <button
                    type="button"
                    onClick={() => setTroubleQuery('')}
                    aria-label="Clear search"
                    className="p-0.5 rounded hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {filteredTrouble.length === 0 ? (
                <div className={`rounded-xl border px-4 py-4 text-center text-[12px] ${wellCls}`} style={{ color: 'var(--text-muted)' }}>
                  No troubleshooting items match “{troubleQuery}”.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {filteredTrouble.map((item) => (
                    <div key={item.id} className={`rounded-xl border p-3.5 text-[12px] space-y-1.5 flex flex-col ${wellCls}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-[13px] leading-snug" style={{ color: 'var(--text-primary)' }}>
                          {item.symptom}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyFix(item)}
                          aria-label={`Copy fix for ${item.symptom}`}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-medium shrink-0 cursor-pointer ${btnCls}`}
                        >
                          {copiedFixId === item.id ? <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                          {copiedFixId === item.id ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <div style={{ color: 'var(--text-muted)' }}>
                        <strong>Likely cause:</strong> {item.cause}
                      </div>
                      <div className="flex-1" style={{ color: 'var(--text-muted)' }}>
                        <strong>Fix:</strong> {item.fix}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Collapsible Local GPU Audio Drivers & Endpoints (Zero External Links) */}
      <section className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
        <button
          type="button"
          aria-expanded={driversOpen}
          aria-controls="audio-hygiene-drivers-body"
          onClick={() => setDriversOpen((v) => !v)}
          className="w-full flex flex-wrap items-center justify-between gap-3 text-left px-1 cursor-pointer"
        >
          <div className="min-w-0">
            <h3 className="text-[14.5px] font-bold flex flex-wrap items-center gap-2">
              <Info className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
              Local GPU Audio Drivers &amp; Endpoints
              {options.length > 0 && (
                <span className={`text-[11px] font-mono tabular-nums font-medium ${detectedDriverCount > 0 ? 'text-emerald-400' : ''}`} style={detectedDriverCount === 0 ? { color: 'var(--text-muted)' } : undefined}>
                  {detectedDriverCount}/{options.length} Detected Locally
                </span>
              )}
            </h3>
            <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Detected GPU: <strong>{status?.guidance?.gpuName || 'Scanning...'}</strong> · Local vendor hardware &amp; driver audit only.
            </p>
          </div>
          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11.5px] font-medium shrink-0 ${btnCls}`}>
            {driversOpen ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
            {driversOpen ? 'Hide' : 'Show Audit'}
          </span>
        </button>

        {driversOpen && (
          <div id="audio-hygiene-drivers-body" className={`pt-2 border-t ${borderCls}`}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {options.map((opt) => (
                <div key={opt.id} className={`rounded-xl border p-3.5 flex flex-col gap-1.5 ${wellCls}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <span className="font-semibold">{opt.title}</span>
                    <span className={`text-[11.5px] font-medium ${opt.installed ? 'text-emerald-400' : ''}`} style={!opt.installed ? { color: 'var(--text-muted)' } : undefined}>
                      {opt.installed ? 'Detected Locally' : 'Not Detected'}
                    </span>
                  </div>
                  <div className="text-[11.5px]" style={{ color: 'var(--th-accent)' }}>
                    {opt.worksOn}
                  </div>
                  <p className="text-[12px] leading-relaxed flex-1" style={{ color: 'var(--text-muted)' }}>
                    {opt.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
