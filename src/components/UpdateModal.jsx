import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  CheckCircle2,
  X,
  Play,
  Sparkles,
  Wrench,
  FolderOpen
} from 'lucide-react';
import Icon3D from './Icon3D';

function formatBytesShort(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UpdateModal({
  isOpen,
  onClose,
  currentVersion = '',
  updateState = {},
  autoCheckUpdatesWeekly = true,
  onToggleWeeklyCheck,
  onCheckUpdates,
  onDownloadUpdate,
  onLaunchVerifiedInstaller
}) {
  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const [optimisticClearing, setOptimisticClearing] = useState(false);

  useEffect(() => {
    if (!updateState.checking && !updateState.downloading) {
      setOptimisticClearing(false);
    }
  }, [updateState.checking, updateState.downloading, updateState.error, updateState.availableUpdate, updateState.downloadedFilePath]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
      requestAnimationFrame(() => {
        closeBtnRef.current?.focus();
      });
    } else if (dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const handleClose = () => {
      dialog.returnValue = '';
      if (isOpen) onClose?.();
    };
    const handleCancel = (e) => {
      if (updateState.downloading) {
        e.preventDefault();
      }
    };
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);

    let cleanupBackdrop = null;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onPointerDown = (e) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e) => {
        if (pressedOutside && isOutside(e) && dialog.open && !updateState.downloading) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      cleanupBackdrop = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
      cleanupBackdrop?.();
    };
  }, [isOpen, onClose, updateState.downloading]);

  const {
    checking = false,
    downloading = false,
    downloadProgress = null,
    availableUpdate = null,
    downloadedFilePath = '',
    verifiedSha256 = '',
    lastCheckedAt = '',
    error = ''
  } = updateState;

  const cleanCurrentVersion = String(currentVersion || '').trim().replace(/^v/i, '');
  const versionLabel = cleanCurrentVersion ? `v${cleanCurrentVersion}` : 'v—';
  const rawParsedNotes = availableUpdate?.parsedNotes || { changes: [], fixes: [], notes: [], compareUrl: '' };
  const isCompareOnlyLine = (line) =>
    /^\s*(?:[-*•]\s*)?(?:\*\*)?Full Changelog(?:\*\*)?\s*:\s*https?:\/\/\S+\s*$/i.test(String(line || ''));
  const filteredNotes = (Array.isArray(rawParsedNotes.notes) ? rawParsedNotes.notes : []).filter(
    (n) => n && !isCompareOnlyLine(n)
  );
  const parsedNotes = {
    changes: Array.isArray(rawParsedNotes.changes) ? rawParsedNotes.changes : [],
    fixes: Array.isArray(rawParsedNotes.fixes) ? rawParsedNotes.fixes : [],
    notes: filteredNotes,
    compareUrl: typeof rawParsedNotes.compareUrl === 'string' ? rawParsedNotes.compareUrl : ''
  };
  const hasStructuredNotes =
    parsedNotes.changes.length > 0 || parsedNotes.fixes.length > 0 || parsedNotes.notes.length > 0;
  const fallbackBody = String(availableUpdate?.body || '')
    .split(/\r?\n/)
    .filter((line) => !isCompareOnlyLine(line))
    .join('\n')
    .trim();
  const isVerifiedReady = Boolean(
    availableUpdate &&
      downloadedFilePath &&
      verifiedSha256 &&
      /^[0-9a-f]{64}$/.test(verifiedSha256)
  );
  const activeError = !checking && !downloading && !optimisticClearing && error ? String(error) : '';
  const isRefreshWarning = Boolean(
    activeError &&
      availableUpdate &&
      !isVerifiedReady &&
      !/sha-256|tamper|download|installer|launch/i.test(activeError)
  );

  const handleCheckClick = async () => {
    setOptimisticClearing(true);
    try {
      await onCheckUpdates?.();
    } finally {
      setOptimisticClearing(false);
    }
  };

  const handleDownloadClick = async () => {
    setOptimisticClearing(true);
    try {
      await onDownloadUpdate?.();
    } finally {
      setOptimisticClearing(false);
    }
  };

  const handleLaunchClick = async () => {
    setOptimisticClearing(true);
    try {
      await onLaunchVerifiedInstaller?.(downloadedFilePath);
    } finally {
      setOptimisticClearing(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby={downloading ? 'none' : 'any'}
      aria-labelledby="update-modal-title"
      className="sn-modal-dialog chrono-popover rounded-2xl w-[min(46rem,calc(100vw-2rem))] max-h-[min(44rem,calc(100vh-3rem))] border-t-2 border-t-[#ff5500] p-0 text-slate-100 overflow-hidden shadow-2xl m-auto"
    >
      <div className="flex flex-col max-h-[min(44rem,calc(100vh-3rem))] font-sans">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] chrono-well flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#ff5500]/15 border border-[#ff5500]/45 flex items-center justify-center text-[#ff661a] shrink-0">
              <Icon3D name="suite_update" size={24} active />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id="update-modal-title" className="text-sm font-extrabold text-white uppercase tracking-wider">
                  Stable Suite Updater
                </h2>
                <span className="chrono-badge sn-tone-success border">
                  STABLE ONLY • SHA-256 VERIFIED
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                Installed: {versionLabel}
                {lastCheckedAt ? ` • Last Checked: ${new Date(lastCheckedAt).toLocaleString()}` : ''}
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            disabled={downloading}
            onClick={() => dialogRef.current?.close()}
            aria-label="Close Updater"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Weekly notification preference + manual check trigger */}
          <div className="chrono-well rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(autoCheckUpdatesWeekly)}
                onChange={(e) => onToggleWeeklyCheck?.(e.target.checked)}
                className="w-4 h-4 accent-[#ff5500] rounded cursor-pointer"
              />
              <span>
                Weekly stable update check <span className="text-slate-400 font-mono text-[10.5px]">(notify only — never auto-downloads)</span>
              </span>
            </label>

            <button
              type="button"
              onClick={handleCheckClick}
              disabled={checking || downloading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 hover:text-white transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin text-[#ff661a]' : ''}`} aria-hidden="true" />
              <span>{checking ? 'CHECKING...' : 'CHECK UPDATES'}</span>
            </button>
          </div>

          {activeError && isRefreshWarning && (
            <div role="status" className="rounded-xl p-3.5 sn-tone-warn border text-xs flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <div className="font-bold">Refresh Warning (Cached Release Loaded)</div>
                  <div className="font-mono text-[11px] leading-relaxed">
                    {/timed out|timeout|ETIMEDOUT/i.test(activeError)
                      ? `Refresh check timed out — showing previously loaded v${availableUpdate.version} release details. You can retry or download now.`
                      : `Refresh check failed (${activeError}) — showing previously loaded v${availableUpdate.version} release details. You can retry or download now.`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCheckClick}
                disabled={checking || downloading}
                className="px-2.5 py-1 rounded-lg chrono-btn-subtle text-[11px] font-mono font-bold shrink-0 cursor-pointer disabled:opacity-50"
              >
                Retry
              </button>
            </div>
          )}

          {activeError && !isRefreshWarning && (
            <div role="alert" className="rounded-xl p-3.5 sn-tone-danger border text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1 min-w-0">
                  <div className="font-bold">Update Verification / Network Notice</div>
                  <div className="font-mono text-[11px] leading-relaxed break-words">{activeError}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={availableUpdate && !isVerifiedReady ? handleDownloadClick : handleCheckClick}
                  disabled={checking || downloading}
                  className="px-2.5 py-1 rounded-lg chrono-btn-subtle text-[11px] font-mono font-bold cursor-pointer disabled:opacity-50"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => window.electronAPI?.openExternalUrl?.(
                    availableUpdate?.htmlUrl || 'https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/latest'
                  )}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg chrono-btn-subtle text-[11px] font-mono font-bold cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  <span>GitHub Releases</span>
                </button>
              </div>
            </div>
          )}

          {!availableUpdate ? (
            <div className="chrono-well rounded-2xl p-6 text-center space-y-2.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" aria-hidden="true" />
              <div className="text-sm font-bold text-white">
                {checking ? 'Checking GitHub stable releases...' : `You are on the latest checked build (${versionLabel})`}
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                SkullNeel&apos;s PC Suite strictly queries stable GitHub releases (rejecting drafts and pre-releases) and verifies every installer against <code className="font-mono text-cyan-300">SHA256SUMS.txt</code> before launch.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Release Summary Header */}
              <div className="chrono-plate rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-white">
                      Update Available: v{availableUpdate.version}
                    </span>
                    <span className="chrono-badge bg-[#ff5500]/15 text-[#ff7029] border border-[#ff5500]/45">
                      STABLE RELEASE
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {availableUpdate.installerAsset?.name || 'Setup Installer'}
                    {availableUpdate.installerAsset?.size
                      ? ` • ${formatBytesShort(availableUpdate.installerAsset.size)}`
                      : ''}
                    {availableUpdate.publishedAt
                      ? ` • Published ${new Date(availableUpdate.publishedAt).toLocaleDateString()}`
                      : ''}
                  </div>
                </div>

                {availableUpdate.htmlUrl && (
                  <button
                    type="button"
                    onClick={() => window.electronAPI?.openExternalUrl?.(availableUpdate.htmlUrl)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-cyan-300 hover:text-white cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>GITHUB RELEASE</span>
                  </button>
                )}
              </div>

              {/* Before Update: Changes & Fixes Breakdown */}
              <div className="chrono-well rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                  <h2 className="text-xs font-extrabold text-white uppercase tracking-wider font-mono">
                    Changes &amp; Fixes in v{availableUpdate.version}
                  </h2>
                  <span className="text-[10px] font-mono text-slate-400">PRE-INSTALL REVIEW</span>
                </div>

                {!hasStructuredNotes ? (
                  <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {fallbackBody || 'Structured release notes are available on GitHub.'}
                  </p>
                ) : (
                  <div className="space-y-3 text-xs">
                    {parsedNotes.changes.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[10.5px] font-mono font-bold text-[#ff7029] uppercase">
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>What Changed</span>
                        </div>
                        <ul className="space-y-1 pl-4 list-disc text-slate-200">
                          {parsedNotes.changes.map((c, idx) => (
                            <li key={`chg-${idx}`} className="leading-relaxed">{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {parsedNotes.fixes.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[10.5px] font-mono font-bold text-emerald-400 uppercase">
                          <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>What Was Fixed</span>
                        </div>
                        <ul className="space-y-1 pl-4 list-disc text-slate-200">
                          {parsedNotes.fixes.map((f, idx) => (
                            <li key={`fix-${idx}`} className="leading-relaxed">{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {parsedNotes.notes.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10.5px] font-mono font-bold text-cyan-300 uppercase">
                          Release Highlights
                        </div>
                        <ul className="space-y-1 pl-4 list-disc text-slate-300">
                          {parsedNotes.notes.map((n, idx) => (
                            <li key={`note-${idx}`} className="leading-relaxed">{n}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {parsedNotes.compareUrl && (
                  <div className="pt-2 border-t border-white/[0.06] flex justify-end">
                    <button
                      type="button"
                      onClick={() => window.electronAPI?.openExternalUrl?.(parsedNotes.compareUrl)}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-300 hover:text-white transition cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      <span>View Full Changelog</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Download & SHA-256 Progress / Verification Status */}
              {downloading && downloadProgress && (
                <div className="chrono-well rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-slate-200 font-bold uppercase">
                      {downloadProgress.phase === 'fetching_sums'
                        ? 'Fetching SHA256SUMS.txt...'
                        : downloadProgress.phase === 'verifying'
                        ? 'Verifying SHA-256 Digest...'
                        : downloadProgress.phase === 'installing'
                        ? 'Launching Verified Setup & Restarting...'
                        : `Downloading ${downloadProgress.fileName || 'Setup'}...`}
                    </span>
                    <span className="text-[#ff7029] font-bold shrink-0">
                      {downloadProgress.percent || 0}%
                      {downloadProgress.totalBytes > 0
                        ? ` (${formatBytesShort(downloadProgress.receivedBytes)} / ${formatBytesShort(downloadProgress.totalBytes)})`
                        : ''}
                    </span>
                  </div>
                  <progress
                    value={downloadProgress.percent || 0}
                    max={100}
                    className="w-full h-2 rounded-full overflow-hidden accent-[#ff5500]"
                  />
                  {downloadProgress.phase === 'installing' && (
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {downloadProgress.message || 'Closing SkullNeel\'s PC Suite to run Setup. The app will reopen automatically with What Changed & What Was Fixed once installation finishes.'}
                    </p>
                  )}
                </div>
              )}

              {isVerifiedReady && (
                <div className="rounded-xl p-3.5 sn-tone-success border space-y-1.5 text-xs">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>SHA-256 Verified via SHA256SUMS.txt (timingSafeEqual)</span>
                  </div>
                  <div className="font-mono text-[10.5px] opacity-90 break-all">
                    SHA-256: {verifiedSha256}
                  </div>
                  <p className="text-[11px] opacity-90 leading-relaxed">
                    Clicking Launch opens the visible Setup wizard so you can follow installation progress. Once finished, the Suite reopens automatically and shows the full changelog — your scheduled tasks and settings are preserved.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] chrono-well flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="text-[10.5px] font-mono text-slate-400">
            Host allowlist: github.com · objects.githubusercontent.com · release-assets.githubusercontent.com · github-releases.githubusercontent.com
          </div>

          <div className="flex items-center gap-2">
            {availableUpdate && !isVerifiedReady && (
              <button
                type="button"
                onClick={handleDownloadClick}
                disabled={downloading || !availableUpdate.installerAsset || !availableUpdate.sumsAsset}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {downloading
                    ? 'DOWNLOADING & VERIFYING...'
                    : (!availableUpdate.sumsAsset ? 'SHA256SUMS.TXT MISSING' : 'DOWNLOAD & VERIFY')}
                </span>
              </button>
            )}

            {isVerifiedReady && activeError && (
              <button
                type="button"
                onClick={() => window.electronAPI?.showItemInFolder?.(downloadedFilePath)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-cyan-300 hover:text-white cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>REVEAL IN EXPLORER</span>
              </button>
            )}

            {isVerifiedReady && (
              <button
                type="button"
                onClick={handleLaunchClick}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>LAUNCH VERIFIED INSTALLER</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
