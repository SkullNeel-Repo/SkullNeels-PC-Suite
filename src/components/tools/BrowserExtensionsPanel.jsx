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
import SafetyTierBadge from '../SafetyTierBadge';

function getRiskTone(risk) {
  if (risk === 'high') return 'danger';
  if (risk === 'medium') return 'warning';
  return 'keep';
}

export default function BrowserExtensionsPanel({ onLog }) {
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [riskFilter, setRiskFilter] = useState('all');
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
  const filtered = extensions.filter((ext) => {
    if (riskFilter !== 'all' && ext.riskLevel !== riskFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(ext.name || '').toLowerCase().includes(q) ||
      String(ext.browserName || '').toLowerCase().includes(q) ||
      (ext.flaggedPermissions || []).some((p) => String(p).toLowerCase().includes(q))
    );
  });

  return (
    <div data-search-target="apps-extensions" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-amber-500/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Puzzle className="w-4 h-4 text-amber-400" />
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Browser Extension Permission Inspector
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Audits Chromium &amp; Firefox extensions for high-privilege permissions (proxy, debugger, nativeMessaging, all-site access).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search extension or permission..."
                className="bg-[#07090e] border border-[#1b2230] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500] font-mono w-52"
              />
            </div>
            <button
              type="button"
              onClick={runAudit}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl chrono-btn text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
            plainSummary: 'Inspects installed browser extension manifests on disk without modifying browser profiles. Remove suspicious extensions inside your browser’s Extensions page.',
            nativeMethod: 'Read-only manifest.json / extensions.json permission classification across Chrome, Edge, Brave, Vivaldi, Opera & Firefox.'
          }}
        />

        {/* Summary Filter Chips */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          {[
            { id: 'all', label: `ALL (${audit?.totalCount || 0})`, Icon: Puzzle },
            { id: 'high', label: `HIGH RISK (${audit?.highRiskCount || 0})`, Icon: ShieldAlert },
            { id: 'medium', label: `MEDIUM (${audit?.mediumRiskCount || 0})`, Icon: AlertTriangle },
            { id: 'low', label: `LOW (${Math.max(0, (audit?.totalCount || 0) - (audit?.highRiskCount || 0) - (audit?.mediumRiskCount || 0))})`, Icon: ShieldCheck }
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setRiskFilter(id)}
              className={`px-3 py-1.5 rounded-xl border font-bold flex items-center gap-1.5 cursor-pointer transition ${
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
            filtered.map((ext) => (
              <div
                key={ext.id}
                className="chrono-well rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-white truncate">{ext.name}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300">
                      {ext.browserName} • {ext.profileName || 'Default'}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      v{ext.version} • MV{ext.manifestVersion || 3}
                    </span>
                    <span
                      className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2 py-0.5 uppercase"
                      data-chip-tone={getRiskTone(ext.riskLevel)}
                    >
                      {ext.riskLevel} risk
                    </span>
                  </div>

                  {ext.description && (
                    <p className="text-[11px] text-slate-400 truncate">{ext.description}</p>
                  )}

                  {Array.isArray(ext.flaggedPermissions) && ext.flaggedPermissions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[10px] font-mono text-slate-500">FLAGGED:</span>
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
            ))
          )}
        </div>
      </div>
    </div>
  );
}
