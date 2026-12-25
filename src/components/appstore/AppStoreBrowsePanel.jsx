import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Download,
  ExternalLink,
  FolderOpen,
  CheckCircle2,
  Loader2,
  X,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
  HardDrive
} from 'lucide-react';
import AppBrandLogo from './AppBrandLogo';
import SafetyTierBadge from '../SafetyTierBadge';
import { APPSTORE_CATALOG } from '../../data/appStoreCatalog.mjs';

function normalizeInstallInput(raw) {
  return String(raw || '').trim().replace(/^"+|"+$/g, '');
}

function validateClientCustomPath(raw) {
  const val = normalizeInstallInput(raw);
  if (!val) return { valid: false, message: 'Enter a valid local folder path or switch to Default Path.' };
  if (/^\\\\/.test(val)) return { valid: false, message: 'UNC network paths are not allowed.' };
  if (!/^[A-Za-z]:\\/.test(val)) return { valid: false, message: 'Must start with a drive letter (e.g. D:\\Apps\\Steam).' };
  if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(val)) return { valid: false, message: 'Path cannot contain "..".' };
  if (/[:*?"<>|]/.test(val.slice(2))) return { valid: false, message: 'Path contains illegal Windows filename characters.' };
  const norm = val.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
  if (
    /^[a-z]:$/.test(norm) ||
    /^[a-z]:\\windows(?:\\|$)/.test(norm) ||
    ['c:\\program files', 'c:\\program files (x86)', 'c:\\programdata', 'c:\\users'].includes(norm)
  ) {
    return { valid: false, message: 'Choose a dedicated subfolder rather than a protected OS root.' };
  }
  return { valid: true, message: '' };
}

const VPN_TIER_FILTERS = [
  { id: 'all', label: 'All Tiers' },
  { id: 'free', label: 'Free' },
  { id: 'free_account', label: 'Free + Account' },
  { id: 'trial', label: 'Trial' },
  { id: 'paid', label: 'Paid' }
];

const PRICING_TIER_META = {
  free: {
    label: 'FREE',
    className: 'bg-emerald-950/70 border-emerald-500/45 text-emerald-300'
  },
  free_account: {
    label: 'FREE + ACCOUNT',
    className: 'bg-cyan-950/70 border-cyan-500/45 text-cyan-300'
  },
  trial: {
    label: 'TRIAL',
    className: 'bg-amber-950/70 border-amber-500/45 text-amber-300'
  },
  paid: {
    label: 'PAID',
    className: 'bg-rose-950/70 border-rose-500/45 text-rose-300'
  }
};

export default React.memo(function AppStoreBrowsePanel({
  catalog = APPSTORE_CATALOG,
  installedApps = [],
  searchQuery: externalSearchQuery,
  onClearSearch,
  hideInlineSearch = false,
  isBusy = false,
  activeProgress = null,
  onInstallApp,
  onInstallRuntimesPack,
  onPickInstallDirectory,
  onOpenOfficialUrl,
  onAbortOperation
}) {
  const [selectedPersona, setSelectedPersona] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedPricingTier, setSelectedPricingTier] = useState('all');
  const [localSearchQuery, setLocalSearchQuery] = useState('');
  const [installModalApp, setInstallModalApp] = useState(null);
  const [pathMode, setPathMode] = useState('default'); // 'default' | 'custom'
  const [customPath, setCustomPath] = useState('D:\\Apps');
  const [interactiveMode, setInteractiveMode] = useState(false);
  const [modalError, setModalError] = useState('');

  const effectiveSearchQuery = externalSearchQuery !== undefined ? externalSearchQuery : localSearchQuery;
  const personas = catalog?.personas || [];
  const categories = catalog?.categories || [];
  const runtimePacks = catalog?.runtimePacks || [];
  const catalogApps = catalog?.apps || [];

  const personaSearchMap = useMemo(() => {
    const map = new Map();
    for (const p of personas) {
      map.set(p.id, `${p.label || ''} ${p.description || ''}`.toLowerCase());
    }
    return map;
  }, [personas]);

  const categorySearchMap = useMemo(() => {
    const map = new Map();
    for (const c of categories) {
      map.set(c.id, `${c.label || ''} ${c.description || ''}`.toLowerCase());
    }
    return map;
  }, [categories]);

  const installedNameList = useMemo(() => {
    return (Array.isArray(installedApps) ? installedApps : [])
      .map((a) => String(a?.name || '').trim().toLowerCase())
      .filter(Boolean);
  }, [installedApps]);

  const installedMatchSet = useMemo(() => {
    const matched = new Set();
    for (const item of catalogApps) {
      const patterns = Array.isArray(item.matchPatterns) && item.matchPatterns.length > 0
        ? item.matchPatterns
        : [item.name];
      const hit = patterns.some((p) => {
        const clean = String(p || '').trim().toLowerCase();
        if (clean.length < 3) return false;
        return installedNameList.some((n) => n === clean || n.startsWith(`${clean} `) || n.includes(clean));
      });
      if (hit) matched.add(item.id);
    }
    return matched;
  }, [catalogApps, installedNameList]);

  const personaCounts = useMemo(() => {
    const counts = { all: catalogApps.length };
    for (const p of personas) {
      if (p.id !== 'all') counts[p.id] = 0;
    }
    for (const app of catalogApps) {
      for (const r of (app.roles || [])) {
        if (counts[r] !== undefined) counts[r] += 1;
      }
    }
    return counts;
  }, [catalogApps, personas]);

  const categoryCounts = useMemo(() => {
    const pool = selectedPersona === 'all'
      ? catalogApps
      : catalogApps.filter((a) => (a.roles || []).includes(selectedPersona));
    const counts = { all: pool.length };
    for (const cat of categories) {
      if (cat.id !== 'all') counts[cat.id] = 0;
    }
    for (const app of pool) {
      if (counts[app.category] !== undefined) counts[app.category] += 1;
    }
    return counts;
  }, [catalogApps, categories, selectedPersona]);

  const matchesQueryNormalized = (fields, query) => {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    const blob = fields.filter(Boolean).join(' ').toLowerCase();
    if (blob.includes(q)) return true;
    const compactQ = q.replace(/[^a-z0-9]/g, '');
    if (compactQ.length >= 2) {
      return blob.replace(/[^a-z0-9]/g, '').includes(compactQ);
    }
    return false;
  };

  const filteredRuntimePacks = useMemo(() => {
    const q = effectiveSearchQuery.trim().toLowerCase();
    if (!q) return runtimePacks;
    return runtimePacks.filter((pack) => {
      const pkgsText = (pack.packages || []).map((p) => `${p.name} ${p.wingetId}`).join(' ');
      return matchesQueryNormalized([pack.id, pack.name, pack.subtitle, pack.description, pkgsText], q);
    });
  }, [runtimePacks, effectiveSearchQuery]);

  const pricingTierCounts = useMemo(() => {
    const counts = { all: 0, free: 0, free_account: 0, trial: 0, paid: 0 };
    if (selectedCategory !== 'vpn') return counts;
    for (const app of catalogApps) {
      if (app.category !== 'vpn') continue;
      if (selectedPersona !== 'all' && !(app.roles || []).includes(selectedPersona)) continue;
      counts.all += 1;
      const tier = app.pricingTier;
      if (tier && counts[tier] !== undefined) counts[tier] += 1;
    }
    return counts;
  }, [catalogApps, selectedCategory, selectedPersona]);

  const filteredApps = useMemo(() => {
    const q = effectiveSearchQuery.trim().toLowerCase();
    return catalogApps.filter((app) => {
      if (selectedPersona !== 'all' && !(app.roles || []).includes(selectedPersona)) return false;
      if (selectedCategory !== 'all' && app.category !== selectedCategory) return false;
      if (selectedCategory === 'vpn' && selectedPricingTier !== 'all' && app.pricingTier !== selectedPricingTier) return false;
      if (!q) return true;
      const catText = categorySearchMap.get(app.category) || app.category || '';
      const roleText = (app.roles || []).map((r) => personaSearchMap.get(r) || r).join(' ');
      return matchesQueryNormalized(
        [app.id, app.name, app.publisher, app.description, app.wingetId, app.pricingLabel, app.pricingTier, catText, roleText, ...(app.tags || [])],
        q
      );
    });
  }, [catalogApps, categorySearchMap, effectiveSearchQuery, personaSearchMap, selectedCategory, selectedPersona, selectedPricingTier]);

  const openInstallModal = (app) => {
    if (!app || isBusy) return;
    setModalError('');
    setInstallModalApp(app);
    setPathMode('default');
    setCustomPath(`D:\\Apps\\${app.name.replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'App'}`);
    setInteractiveMode(Boolean(app.interactiveInstall));
  };

  const handleBrowseFolder = async () => {
    if (!onPickInstallDirectory) return;
    setModalError('');
    const res = await onPickInstallDirectory();
    if (!res || res.canceled) return;
    if (res.valid === false && res.error) {
      setModalError(res.error);
      return;
    }
    if (res.path) {
      setPathMode('custom');
      setCustomPath(res.path);
    }
  };

  const handleConfirmInstall = async (e) => {
    e.preventDefault();
    if (!installModalApp || isBusy) return;
    let finalInstallPath = '';
    if (pathMode === 'custom' && installModalApp.supportsCustomPath !== false) {
      const check = validateClientCustomPath(customPath);
      if (!check.valid) {
        setModalError(check.message);
        return;
      }
      finalInstallPath = normalizeInstallInput(customPath);
    }
    const targetApp = installModalApp;
    setInstallModalApp(null);
    await onInstallApp?.({
      app: targetApp,
      installPath: finalInstallPath,
      interactive: interactiveMode
    });
  };

  const showRuntimeSection = !effectiveSearchQuery.trim() || filteredRuntimePacks.length > 0;

  return (
    <div data-search-target="appstore-browse" className="space-y-4">
      <SafetyTierBadge
        compact
        tier="safe_recommended"
        plainSummary="Uses official Winget package IDs with exact hash verification where published. Review custom install paths before starting."
      />

      {/* 1-Click Mandatory Runtimes Pack Section */}
      {showRuntimeSection && (
        <section className="chrono-plate rounded-2xl p-4 shadow-2xl space-y-3 border-t border-t-[#ff5500]/40">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#ff7029]" aria-hidden="true" />
                <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                  1-Click Essential Gaming &amp; System Runtimes
                </h3>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-500/40 text-emerald-300">
                  .NET + VC++ ALL + DIRECTX 11 &amp; 12
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                One-click silent installer for every mandatory .NET Desktop Runtime, Visual C++ Redistributable (2005–2022 x86 &amp; x64), and DirectX 11/12 libraries.
              </p>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => onInstallRuntimesPack?.('all')}
              className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer inline-flex items-center gap-2 shrink-0 disabled:opacity-50"
            >
              {isBusy && activeProgress?.phase === 'runtimes' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>1-CLICK INSTALL ALL RUNTIMES</span>
            </button>
          </div>

          {activeProgress && (
            <div className="chrono-well p-3 rounded-xl border border-[#ff5500]/45 space-y-2 font-mono text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff661a] shrink-0" />
                  <span className="text-white font-bold truncate">
                    {activeProgress.line || activeProgress.name || 'Installing package...'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {typeof activeProgress.percent === 'number' && (
                    <span className="text-[#ff7029] font-bold tabular-nums">{activeProgress.percent}%</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onAbortOperation?.()}
                    className="px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-600 border border-rose-500/45 text-rose-200 hover:text-white text-[10px] font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <X className="w-3 h-3" />
                    <span>ABORT</span>
                  </button>
                </div>
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/70 overflow-hidden border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-[#ff5500] to-amber-400 transition-[width] duration-200"
                  style={{ width: `${Math.max(4, Math.min(100, Number(activeProgress.percent || 12)))}%` }}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
            {filteredRuntimePacks.map((pack) => (
              <div
                key={pack.id}
                className="chrono-list-row chrono-well p-3 rounded-xl flex flex-col justify-between gap-2.5 border border-white/[0.08]"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <AppBrandLogo iconKey={pack.iconKey} name={pack.name} size={40} />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-[12.5px] font-bold text-white leading-snug">{pack.name}</div>
                    <div className="text-[10.5px] font-mono text-cyan-300/90 leading-snug">{pack.subtitle}</div>
                    <div className="text-[11px] text-slate-400 leading-snug line-clamp-2 pt-0.5">{pack.description}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <span className="text-[10px] font-mono text-slate-400">
                    {pack.packages?.length || 1} package{(pack.packages?.length || 1) === 1 ? '' : 's'} · Silent setup
                  </span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onInstallRuntimesPack?.(pack.id)}
                    className="px-3 py-1 rounded-xl chrono-btn-subtle text-[10.5px] font-mono font-bold text-emerald-300 hover:text-white hover:border-emerald-500/50 transition cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    INSTALL ({pack.packages?.length || 1})
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Categorized Curated App & Driver Catalog */}
      <section className="chrono-plate rounded-2xl p-4 shadow-2xl space-y-3 border-t border-t-cyan-500/35">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Verified App &amp; Hardware Driver Store
              </h3>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-cyan-950/60 border border-cyan-500/40 text-cyan-300 tabular-nums">
                {filteredApps.length} / {catalogApps.length} SHOWN
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-slate-300">
                DEFAULT OR CUSTOM PATH
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Curated suites for everyday users, professionals &amp; businesses, gamers, streamers, editors, designers, and developers.
            </p>
          </div>

          {!hideInlineSearch && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" aria-hidden="true" />
              <input
                type="text"
                value={localSearchQuery}
                onChange={(e) => setLocalSearchQuery(e.target.value)}
                aria-label="Search AppStore catalog"
                placeholder="Search apps, roles, drivers..."
                className="w-full sm:w-64 bg-[#07090e] border border-[#1b2230] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500] font-mono"
              />
            </div>
          )}
        </div>

        {/* Role / Field Profile Filter Bar (Google Play / MS Store Style Curated Audience) */}
        {personas.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Filter By Role / Field
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by user profile or field">
              {personas.map((p) => {
                const active = selectedPersona === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    title={p.description}
                    onClick={() => setSelectedPersona(p.id)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-400/65 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                        : 'chrono-btn-subtle text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>{p.label}</span>
                    <span className="text-[10px] opacity-80 tabular-nums">({personaCounts[p.id] ?? 0})</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Store Categories Filter Bar */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
            Store Categories
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="AppStore categories">
            {categories.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  title={cat.description}
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    if (cat.id !== 'vpn') setSelectedPricingTier('all');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border inline-flex items-center gap-1.5 ${
                    active
                      ? 'chrono-btn border-transparent'
                      : 'chrono-btn-subtle text-slate-300 hover:text-white'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className="text-[10px] opacity-80 tabular-nums">({categoryCounts[cat.id] ?? 0})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* VPN Pricing Tier Filter Bar */}
        {selectedCategory === 'vpn' && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              VPN Pricing &amp; Account Tier
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter VPNs by pricing tier">
              {VPN_TIER_FILTERS.map((tf) => {
                const active = selectedPricingTier === tf.id;
                return (
                  <button
                    key={tf.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`appstore-vpn-tier-${tf.id}`}
                    onClick={() => setSelectedPricingTier(tf.id)}
                    className={`px-3 py-1 rounded-xl text-[10.5px] font-mono font-bold transition cursor-pointer border inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-[#ff5500]/20 border-[#ff5500]/65 text-[#ff884d]'
                        : 'chrono-btn-subtle text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>{tf.label}</span>
                    <span className="text-[10px] opacity-80 tabular-nums">({pricingTierCounts[tf.id] ?? 0})</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Catalog Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {filteredApps.length === 0 ? (
            <div className="chrono-well p-6 text-center text-xs text-slate-400 font-mono rounded-xl md:col-span-2 xl:col-span-3 space-y-3">
              <div>
                No apps or drivers match {effectiveSearchQuery ? `"${effectiveSearchQuery}"` : 'the selected role & category filters'}.
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedPersona('all');
                  setSelectedCategory('all');
                  setSelectedPricingTier('all');
                  setLocalSearchQuery('');
                  onClearSearch?.();
                }}
                className="px-3.5 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 hover:text-white cursor-pointer"
              >
                Reset Filters &amp; Search
              </button>
            </div>
          ) : (
            filteredApps.map((app) => {
              const isInstalled = installedMatchSet.has(app.id);
              const isVendorPortal = Boolean(app.vendorPortalOnly && !app.wingetId);
              const tierMeta = app.pricingTier ? PRICING_TIER_META[app.pricingTier] : null;

              return (
                <div
                  key={app.id}
                  data-testid={`appstore-card-${app.id}`}
                  className="chrono-list-row chrono-well p-3 rounded-xl flex flex-col justify-between gap-2.5 border border-white/[0.08] hover:border-white/20 transition"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <AppBrandLogo
                      iconKey={app.iconKey}
                      name={app.name}
                      publisher={app.publisher}
                      size={42}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13px] font-bold text-white truncate">{app.name}</span>
                        {tierMeta && (
                          <span
                            data-testid={`appstore-tier-badge-${app.id}`}
                            className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border uppercase tracking-wide ${tierMeta.className}`}
                          >
                            {app.pricingLabel || tierMeta.label}
                          </span>
                        )}
                        {isInstalled && (
                          <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span>INSTALLED</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-400 truncate">
                        {app.publisher} · {app.versionHint || 'Stable'}
                      </div>
                      <p className="text-[11px] text-slate-300 leading-snug line-clamp-2 pt-0.5">
                        {app.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                    <span className="text-[10px] font-mono text-slate-400 truncate">
                      {isVendorPortal
                        ? 'Official Installer'
                        : app.supportsCustomPath === false
                        ? 'Default Path'
                        : 'Custom / Default'}
                    </span>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {app.officialUrl && !isVendorPortal && (
                        <button
                          type="button"
                          onClick={() => onOpenOfficialUrl?.(app.officialUrl, app.name)}
                          title={`Open official ${app.name} website`}
                          aria-label={`Open official ${app.name} website`}
                          className="p-1.5 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isVendorPortal ? (
                        <button
                          type="button"
                          onClick={() => onOpenOfficialUrl?.(app.officialUrl, app.name)}
                          className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-cyan-300 hover:text-white transition cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>OFFICIAL DOWNLOAD</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openInstallModal(app)}
                          className="px-3 py-1.5 rounded-xl chrono-btn text-[11px] font-mono font-bold transition cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{isInstalled ? 'REINSTALL' : 'INSTALL'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Install Options & Path Choice Modal */}
      {installModalApp && (typeof document !== 'undefined' ? createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="appstore-install-modal-title"
        >
          <form
            onSubmit={handleConfirmInstall}
            className="w-full max-w-lg chrono-plate rounded-2xl p-5 shadow-2xl border border-white/15 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <AppBrandLogo
                  iconKey={installModalApp.iconKey}
                  name={installModalApp.name}
                  publisher={installModalApp.publisher}
                  size={44}
                />
                <div className="min-w-0">
                  <h4 id="appstore-install-modal-title" className="text-sm font-extrabold text-white truncate">
                    Install {installModalApp.name}
                  </h4>
                  <p className="text-[11px] font-mono text-slate-400 truncate">
                    {installModalApp.publisher} · {installModalApp.wingetId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInstallModalApp(null)}
                aria-label="Close install dialog"
                className="p-1.5 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-200 uppercase tracking-wider font-mono">
                Installation Destination
              </div>

              <label className="chrono-well p-3 rounded-xl flex items-start gap-2.5 cursor-pointer border border-white/10">
                <input
                  type="radio"
                  name="appstore-path-mode"
                  value="default"
                  checked={pathMode === 'default'}
                  onChange={() => {
                    setPathMode('default');
                    setModalError('');
                  }}
                  className="mt-0.5 accent-[#ff5500]"
                />
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Use Default Path (Recommended)</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Installs to the standard vendor folder (Program Files / AppData) for clean updates and shortcut registration.
                  </div>
                </div>
              </label>

              {installModalApp.supportsCustomPath !== false ? (
                <div className="chrono-well p-3 rounded-xl space-y-2 border border-white/10">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="appstore-path-mode"
                      value="custom"
                      checked={pathMode === 'custom'}
                      onChange={() => {
                        setPathMode('custom');
                        setModalError('');
                      }}
                      className="mt-0.5 accent-[#ff5500]"
                    />
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Choose Custom Folder</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Installs into your chosen drive directory when supported (auto-falls back to default if vendor MSI locks location).
                      </div>
                    </div>
                  </label>

                  {pathMode === 'custom' && (
                    <div className="flex items-center gap-2 pl-6 pt-1">
                      <input
                        type="text"
                        value={customPath}
                        onChange={(e) => {
                          setCustomPath(e.target.value);
                          setModalError('');
                        }}
                        aria-label="Custom installation folder path"
                        placeholder="D:\Apps\ProgramName"
                        className="flex-1 bg-[#07090e] border border-[#1b2230] rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500] font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleBrowseFolder}
                        className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 hover:text-white cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Browse</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="chrono-well p-2.5 rounded-xl text-[11px] font-mono text-amber-300 border border-amber-500/35 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>This driver/system package requires its default Windows installation path.</span>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-300 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={interactiveMode}
                  onChange={(e) => setInteractiveMode(e.target.checked)}
                  className="accent-[#ff5500]"
                />
                <span>Show vendor installer wizard window (Interactive mode)</span>
              </label>

              {modalError && (
                <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/45 text-xs font-mono text-rose-200">
                  {modalError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setInstallModalApp(null)}
                className="px-3.5 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>START INSTALL</span>
              </button>
            </div>
          </form>
        </div>,
        document.body
      ) : null)}
    </div>
  );
});
