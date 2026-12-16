import React, { useState, useRef } from 'react';
import {
  Search,
  ImagePlus,
  X,
  Loader2,
  ArrowUpRight,
  AlertTriangle,
  ShieldAlert
} from 'lucide-react';
import Icon3D from '../Icon3D';
import { rankLocalSemanticMatches } from '../../utils/semanticMatch.mjs';

const QUICK_SYMPTOMS = [
  'Games stutter and GPU driver keeps resetting',
  'PC boots slowly with too many background apps',
  'C drive running out of space from huge captures',
  'High ping and latency spikes during online matches',
  'Check unknown devices connected to my Wi-Fi',
  'Compare before and after PC benchmark score'
];

export default function SemanticMatchPanel({ onSelectTab, onLog }) {
  const [query, setQuery] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [apiError, setApiError] = useState(null);
  const [searchResult, setSearchResult] = useState(null);
  const fileInputRef = useRef(null);

  const handleImageSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setValidationError('');
    setApiError(null);

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setValidationError('Please upload a PNG, JPEG, or WebP screenshot.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setValidationError('Screenshot must be 5 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
      if (!base64) {
        setValidationError('Could not read the selected image file.');
        return;
      }
      setImageFile({
        name: file.name,
        mimeType: file.type,
        base64,
        previewUrl: dataUrl
      });
    };
    reader.readAsDataURL(file);
  };

  const runSearch = async (overrideQuery) => {
    const activeQuery = typeof overrideQuery === 'string' ? overrideQuery : query;
    setValidationError('');
    setApiError(null);

    if (!activeQuery.trim() && !imageFile) {
      setValidationError('Describe a PC symptom or attach a screenshot to find matching diagnostics and tools.');
      return;
    }

    setIsSearching(true);
    try {
      const data = rankLocalSemanticMatches({
        query: activeQuery.trim(),
        imageName: imageFile?.name || '',
        imageBase64: imageFile?.base64 || '',
        topK: 5
      });

      setSearchResult(data);
      onLog?.({
        title: 'Offline Smart Match',
        type: 'info',
        message: `Ranked ${data.matches?.length || 0} PC Suite modules locally (${data.mode}).`
      });
    } catch (err) {
      setApiError({
        message: err?.message || 'Unable to run local symptom match.',
        hint: ''
      });
      setSearchResult(null);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    runSearch();
  };

  const handleLaunchMatch = (match) => {
    onSelectTab?.(match.route, match.subTab);
  };

  return (
    <section
      aria-label="Smart Semantic and Screenshot Diagnostic Search"
      className="chrono-plate rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Icon3D name="semantic_match" size={22} active className="shrink-0" />
            <h3 className="text-base font-extrabold tracking-wide text-white uppercase">
              Smart Semantic &amp; Screenshot Match
            </h3>
            <span className="text-[10.5px] font-mono font-bold text-cyan-300">
              100% Free Local TF-IDF · Zero API Key
            </span>
          </div>
          <p className="text-xs sm:text-[13px] text-slate-400 leading-relaxed">
            Describe any Windows symptom in plain English or attach a screenshot to jump directly to the best PC Suite module offline.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="space-y-2.5">
          <div>
            <label htmlFor="semantic-search-input" className="visually-hidden">
              Describe a PC symptom or issue
            </label>
            <input
              id="semantic-search-input"
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (validationError) setValidationError('');
              }}
              placeholder="e.g., My screen flickers after waking up, or my browser has suspicious redirects..."
              className="w-full rounded-xl px-3.5 py-2.5 text-xs font-mono bg-[#0b1019] border border-white/15 text-white"
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleImageSelect}
            className="hidden"
            aria-label="Upload diagnostic screenshot"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 hover:text-white cursor-pointer shrink-0"
            >
              <ImagePlus className="w-4 h-4 text-cyan-300" />
              <span>{imageFile ? 'Replace Image' : 'Attach Screenshot'}</span>
            </button>

            <button
              type="submit"
              disabled={isSearching}
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-60 shrink-0"
            >
              {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              <span>{isSearching ? 'Matching...' : 'Match Tools'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sample symptom queries">
          {QUICK_SYMPTOMS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setQuery(sample);
                runSearch(sample);
              }}
              className="px-2.5 py-1 rounded-lg chrono-btn-subtle text-[10.5px] font-mono text-slate-300 hover:text-white cursor-pointer"
            >
              {sample}
            </button>
          ))}
        </div>

        {imageFile && (
          <div className="chrono-well rounded-xl p-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={imageFile.previewUrl}
                alt="Uploaded diagnostic screenshot preview"
                className="w-11 h-11 rounded-lg object-cover border border-white/20 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-white truncate">{imageFile.name}</div>
                <div className="text-[10.5px] font-mono text-slate-400">Multimodal screenshot ready for embedding match</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setImageFile(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              aria-label="Remove attached screenshot"
              className="p-1.5 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {validationError && (
          <div role="alert" className="rounded-xl px-3 py-2 border border-amber-400/50 bg-amber-950/60 text-amber-100 text-xs font-mono flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
            <span>{validationError}</span>
          </div>
        )}

        {apiError && (
          <div role="alert" className="rounded-xl px-3 py-2.5 border border-rose-400/55 bg-rose-950/70 text-rose-100 text-xs space-y-1">
            <div className="font-mono font-bold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-300" />
              <span>{apiError.message}</span>
            </div>
            {apiError.hint && <p className="text-[11px] text-rose-200 pl-6">{apiError.hint}</p>}
          </div>
        )}
      </form>

      {searchResult && Array.isArray(searchResult.matches) && (
        <div className="space-y-2 pt-2 border-t border-white/10" data-testid="semantic-match-results">
          <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
            <span>TOP SEMANTIC MATCHES ({searchResult.mode?.toUpperCase()})</span>
            <span>{searchResult.dimensions}-dim vectors</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {searchResult.matches.map((match) => (
              <div key={match.id} className="chrono-well rounded-xl p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-bold text-white truncate">{match.title}</span>
                    <span className="safety-chip rounded-full border font-mono font-bold" data-chip-tone="keep">
                      {match.matchPercent}% ({match.similarity.toFixed(2)})
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{match.description}</p>
                </div>

                <div className="space-y-1.5">
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 rounded-full"
                      style={{ width: `${Math.max(5, match.matchPercent)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">{match.category}</span>
                    <button
                      type="button"
                      onClick={() => handleLaunchMatch(match)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg chrono-btn-subtle text-[10.5px] font-mono font-bold text-cyan-200 hover:text-white cursor-pointer"
                    >
                      <span>Launch</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
