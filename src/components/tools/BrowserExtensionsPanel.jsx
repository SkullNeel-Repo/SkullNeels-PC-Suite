import React, { useState, useEffect, useCallback } from 'react';
import {
  Puzzle,
  RefreshCw,
  ShieldAlert,
  AlertTriangle,
  ShieldCheck,
  ExternalLink,
  Search
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

function getRiskTone(risk) {
  if (risk === 'high') return 'danger';
  if (risk === 'medium') return 'warning';
  return 'keep';
}

function getSourceLabel(source) {
  if (source === 'locales') return 'Resolved via _locales';
  if (source === 'catalog') return 'Auto-identified ID';
  if (source === 'preferences') return 'Resolved via Profile';
  if (source === 'short_name' || source === 'action_title') return 'Resolved via Manifest';
  return '';
}

export default function BrowserExtensionsPanel({ onLog }) {
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [riskFilter, setRiskFilter] = useState('all');
  const [browserFilter, setBrowserFilter] = useState('all');
  const [search, setSearch] = useState('');

  const runAudit = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.auditBrowserExtensions?.();
      if (res) {
        setAudit(res);
        onLog?.({
          title: 'Browser Extension Audit Complete',
          type: 'info',
          message: `Audited ${res.totalCount || 0} extension(s): ${res.highRiskCount || 0} high-risk, ${res.mediumRiskCount || 0} medium-risk.`
        });
      }
    } catch (err) {
      onLog?.({ title: 'Extension Audit Error', type: 'error', message: err?.message || 'Audit failed' });
    } finally {
      setLoading(false);
    }
  }, [onLog]);

  useEffect(() => {
    runAudit();
  }, [runAudit]);

  const extensions = Array.isArray(audit?.extensions) ? audit.extensions : [];
  const browserCounts = extensions.reduce((acc, ext) => {
    const bName = String(ext.browserName || 'Unknown Browser').trim();
    acc[bName] = (acc[bName] || 0) + 1;
    return acc;
  }, {});
  const browserNames = Object.keys(browserCounts).sort((a, b) => a.localeCompare(b));
  const browserScoped = browserFilter === 'all'
    ? extensions
    : extensions.filter((ext) => String(ext.browserName || 'Unknown Browser').trim() === browserFilter);
  const scopedHigh = browserScoped.filter((e) => e.riskLevel === 'high').length;
  const scopedMedium = browserScoped.filter((e) => e.riskLevel === 'medium').length;
  const scopedLow = Math.max(0, browserScoped.length - scopedHigh - scopedMedium);

  const filtered = browserScoped.filter((ext) => {
    if (riskFilter !== 'all' && ext.riskLevel !== riskFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(ext.name || '').toLowerCase().includes(q) ||
      String(ext.extensionId || '').toLowerCase().includes(q) ||
      String(ext.description || '').toLowerCase().includes(q) ||
      String(ext.browserName || '').toLowerCase().includes(q) ||
      (ext.flaggedPermissions || []).some((p) => String(p).toLowerCase().includes(q))
    );
  });

  return (
    <div data-search-target="apps-extensions" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-amber-500/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon3D name="extensions" size={22} active className="shrink-0" />
            <div className="min-w-0">
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Browser Extension Permission Inspector
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Auto-resolves localized extension names from _locales &amp; catalogs, then audits Chromium &amp; Firefox permissions.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, ID, or perm..."
                aria-label="Search browser extensions by name, ID, or permission"
                className="sn-input rounded-xl pl-8 pr-3 py-1.5 text-xs font-mono w-56"
              />
            </div>
            <button
              type="button"
              onClick={runAudit}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl chrono-btn text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>AUDIT</span>
            </button>
          </div>
        </div>

        <SafetyTierBadge
          variant="banner"
          title="Read-Only Extension Manifest Audit"
          safety={{
            tier: 'safe_recommended',
            plainSummary: 'Inspects installed browser extension manifests and _locales bundles on disk without modifying browser profiles. Remove suspicious extensions inside your browser’s Extensions page.',
            nativeMethod: 'Read-only manifest.json, _locales/*/messages.json, Preferences & extensions.json resolution across Chrome, Edge, Brave, Vivaldi, Opera & Firefox.'
          }}
        />

        {/* Browser-Specific Filter Controls */}
        {browserNames.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs" role="group" aria-label="Filter extensions by browser">
            <button
              type="button"
              onClick={() => setBrowserFilter('all')}
              className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer transition whitespace-nowrap ${
                browserFilter === 'all'
                  ? 'border-cyan-400/60 bg-cyan-950/35 text-cyan-200'
                  : 'chrono-well border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              ALL BROWSERS ({extensions.length})
            </button>
            {browserNames.map((bName) => (
              <button
                key={bName}
                type="button"
                onClick={() => setBrowserFilter(bName)}
                className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer transition whitespace-nowrap ${
                  browserFilter === bName
                    ? 'border-cyan-400/60 bg-cyan-950/35 text-cyan-200'
                    : 'chrono-well border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                {bName} ({browserCounts[bName]})
              </button>
            ))}
          </div>
        )}

        {/* Summary Filter Controls */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          {[
            { id: 'all', label: `ALL (${browserScoped.length})`, Icon: Puzzle },
            { id: 'high', label: `HIGH RISK (${scopedHigh})`, Icon: ShieldAlert },
            { id: 'medium', label: `MEDIUM (${scopedMedium})`, Icon: AlertTriangle },
            { id: 'low', label: `LOW (${scopedLow})`, Icon: ShieldCheck }
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setRiskFilter(id)}
              className={`px-3 py-1.5 rounded-xl border font-bold flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                riskFilter === id
                  ? 'bg-[#ff5500]/20 border-[#ff5500]/60 text-white'
                  : 'chrono-well border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Extensions List */}
        <div className="space-y-2.5 max-h-[54vh] overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <div className="chrono-well rounded-xl p-6 text-center text-xs font-mono text-slate-400">
              {loading ? 'Scanning installed browser extension manifests...' : 'No browser extensions match the current filter.'}
            </div>
          ) : (
            filtered.map((ext) => {
              const sourceLabel = getSourceLabel(ext.resolutionSource);
              return (
                <div
                  key={ext.id}
                  className="chrono-well rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="text-[13px] font-bold text-white truncate">{ext.name}</span>
                      <span className="text-[10.5px] font-mono text-slate-300">
                        {ext.browserName} · {ext.profileName || 'Default'}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                        v{ext.version} · MV{ext.manifestVersion || 3}
                      </span>
                      <span
                        className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2 py-0.5 uppercase"
                        data-chip-tone={getRiskTone(ext.riskLevel)}
                      >
                        {ext.riskLevel} risk
                      </span>
                    </div>

                    {ext.description && (
                      <p className="text-[11px] text-slate-300/90 leading-snug">{ext.description}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-slate-400">
                      {ext.extensionId && (
                        <span title={`Extension ID: ${ext.extensionId}`} className="select-all">
                          ID: {ext.extensionId}
                        </span>
                      )}
                      {sourceLabel && (
                        <span className="text-emerald-300/90">
                          · {sourceLabel}
                        </span>
                      )}
                    </div>

                    {Array.isArray(ext.flaggedPermissions) && ext.flaggedPermissions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] font-mono text-slate-400">FLAGGED:</span>
                        {ext.flaggedPermissions.map((perm) => (
                          <span
                            key={perm}
                            className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-950/60 border border-rose-500/35 text-rose-300"
                          >
                            {perm}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {ext.path && (
                    <button
                      type="button"
                      onClick={() => window.electronAPI?.showItemInFolder?.(ext.path)}
                      title="Open extension folder in Explorer"
                      className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-slate-300 hover:text-white text-[11px] font-mono font-bold flex items-center gap-1.5 cursor-pointer shrink-0 self-end sm:self-center"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>FOLDER</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
