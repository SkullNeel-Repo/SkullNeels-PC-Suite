import React, { useState, useRef } from 'react';
import {
  Download,
  Upload,
  Copy,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';
import { useActionModal } from '../../context/ActionModalContext';

export default function SuiteProfileBackupCard({ onLog }) {
  const { showToast } = useActionModal();
  const [busy, setBusy] = useState(false);
  const [importText, setImportText] = useState('');
  const [statusMsg, setStatusMsg] = useState(null);
  const fileInputRef = useRef(null);

  const handleExportDownload = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await window.electronAPI?.exportSuiteProfile?.({ includeSecrets: false });
      if (res?.success && res.json) {
        const blob = new Blob([res.json], { type: 'application/json;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `skullneel-pc-suite-profile-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setStatusMsg({ type: 'success', text: 'Exported JSON profile backup cleanly (NextDNS Linked-IP secrets stripped).' });
        showToast?.({
          title: 'Profile Backup Exported',
          message: 'Saved suite settings, DNS profiles, game profiles, and socket policy to JSON.',
          type: 'success',
          statusLabel: 'EXPORTED'
        });
        onLog?.({ title: 'Suite Profile Exported', type: 'success', message: 'Exported schema v1 JSON profile backup.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyJson = async () => {
    setBusy(true);
    try {
      const res = await window.electronAPI?.exportSuiteProfile?.({ includeSecrets: false });
      if (res?.success && res.json) {
        await navigator.clipboard?.writeText?.(res.json);
        setStatusMsg({ type: 'success', text: 'Copied sanitized JSON profile to clipboard.' });
        showToast?.({ title: 'Profile Copied', message: 'Copied JSON profile backup to clipboard.', type: 'success', statusLabel: 'COPIED' });
      }
    } finally {
      setBusy(false);
    }
  };

  const applyImportJson = async (rawText) => {
    if (!rawText || !rawText.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await window.electronAPI?.importSuiteProfile?.(rawText);
      if (res?.success) {
        const sections = Array.isArray(res.importedSections) ? res.importedSections.join(', ') : 'settings';
        setStatusMsg({ type: 'success', text: `Imported profile sections: ${sections}.` });
        setImportText('');
        showToast?.({
          title: 'Suite Profile Restored',
          message: `Imported ${sections} cleanly.`,
          type: 'success',
          statusLabel: 'IMPORTED'
        });
        onLog?.({ title: 'Suite Profile Imported', type: 'success', message: `Restored profile sections: ${sections}.` });
      } else {
        const err = res?.error || 'Invalid or unsupported profile JSON schema.';
        setStatusMsg({ type: 'error', text: err });
        showToast?.({ title: 'Import Rejected', message: err, type: 'error', statusLabel: 'INVALID' });
      }
    } catch (err) {
      setStatusMsg({ type: 'error', text: err?.message || 'Malformed JSON input.' });
    } finally {
      setBusy(false);
    }
  };

  const handleFilePicked = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      applyImportJson(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div data-search-target="checkpoints-profile-backup" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-emerald-400/40">
      <SafetyTierBadge
        compact
        tier="safe_recommended"
        plainSummary="Exports/imports JSON configuration profiles only. Passwords, secrets, and Windows keys are never exported."
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex items-center gap-2.5">
            <Icon3D name="diag_export" size={22} active />
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Exportable / Syncable Suite Profile Backup (JSON)
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Back up or transfer themes, tray preferences, custom DNS profiles, per-game rules, and Socket Guard trust lists across PCs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyJson}
            disabled={busy}
            className="chrono-well px-3 py-1.5 rounded-xl text-xs font-mono font-bold text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>COPY JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportDownload}
            disabled={busy}
            className="px-3.5 py-1.5 rounded-xl chrono-btn text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>EXPORT .JSON</span>
          </button>
        </div>
      </div>

      <div className="chrono-well rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
          <span>IMPORT PROFILE FROM FILE OR PASTE SCHEMA V1 JSON:</span>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFilePicked}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
              className="px-3 py-1 rounded-lg chrono-btn-subtle text-cyan-300 hover:text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>CHOOSE .JSON FILE</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <textarea
            rows={3}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder='Paste exported JSON profile here ({"schemaVersion": 1, "data": {...}})'
            className="flex-1 bg-[#07090e] border border-white/15 rounded-xl p-2.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-[#ff5500]"
          />
          <button
            type="button"
            onClick={() => applyImportJson(importText)}
            disabled={busy || !importText.trim()}
            className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 self-end sm:self-stretch"
          >
            IMPORT JSON
          </button>
        </div>

        {statusMsg && (
          <div className={`text-xs font-mono flex items-center gap-1.5 ${statusMsg.type === 'success' ? 'text-emerald-300' : 'text-rose-300'}`}>
            {statusMsg.type === 'success' ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
            <span>{statusMsg.text}</span>
          </div>
        )}
      </div>
    </div>
  );
}
