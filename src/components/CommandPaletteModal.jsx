import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  Zap,
  Compass,
  X,
  CornerDownLeft,
  Sparkles,
  Download,
  Palette,
  FileDown,
  RotateCcw,
  ShieldCheck
} from 'lucide-react';
import { SEARCH_CATALOG, searchCatalog } from '../utils/searchCatalog';
import Icon3D from './Icon3D';
import SafetyTierBadge from './SafetyTierBadge';

function resolvePaletteSafetyTier(item) {
  if (item?.safetyTier) return item.safetyTier;
  if (item?.kind !== 'action') return null;
  switch (item.actionId) {
    case 'revertAllChanges':
      return 'caution';
    case 'toggleGamingUltra':
      return 'optional';
    case 'flushRam':
    case 'quickClean':
    case 'toggleGameHud':
    case 'toggleNetHud':
    case 'flushDns':
    case 'runDnsLeakTest':
    case 'exportDiagnostics':
    case 'copyDiagnostics':
    case 'checkUpdates':
    case 'openThemePicker':
      return 'safe_recommended';
    default:
      return null;
  }
}

function resolvePaletteIcon3D(item) {
  if (item.icon) return item.icon;
  if (item.kind === 'navigate') {
    const sub = String(item.subTab || '').toLowerCase();
    if (sub === 'memory') return 'ram';
    if (sub === 'updates' || sub === 'winget') return 'winget';
    return sub || item.tab || 'overview';
  }
  switch (item.actionId) {
    case 'flushRam':
      return 'ram';
    case 'quickClean':
      return 'general';
    case 'toggleGameHud':
    case 'toggleGamingUltra':
      return 'gaming';
    case 'toggleNetHud':
      return 'sockets';
    case 'flushDns':
    case 'runDnsLeakTest':
      return 'dns';
    case 'exportDiagnostics':
    case 'copyDiagnostics':
      return 'diag_export';
    case 'checkUpdates':
      return 'suite_update';
    case 'revertAllChanges':
      return 'ledger_rollback';
    case 'openThemePicker':
      return 'overview';
    default:
      return '';
  }
}

function getItemIcon(item) {
  if (item.kind === 'navigate') return Compass;
  switch (item.actionId) {
    case 'openThemePicker':
      return Palette;
    case 'exportDiagnostics':
    case 'copyDiagnostics':
      return FileDown;
    case 'checkUpdates':
      return Download;
    case 'revertAllChanges':
      return RotateCcw;
    case 'runDnsLeakTest':
    case 'flushDns':
      return ShieldCheck;
    default:
      return Zap;
  }
}

export default function CommandPaletteModal({
  isOpen,
  onClose,
  onExecuteCommand,
  availableUpdate = null
}) {
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const allEntries = useMemo(() => {
    return SEARCH_CATALOG.map((entry) => {
      if (entry.actionId === 'checkUpdates' && availableUpdate?.version) {
        return {
          ...entry,
          subtitle: `Update v${availableUpdate.version} available — Click top-left pill or inspect changes`,
          shortcutHint: `v${availableUpdate.version}`
        };
      }
      return entry;
    });
  }, [availableUpdate]);

  const hasQuery = query.trim().length > 0;
  const filteredItems = useMemo(() => {
    if (!hasQuery) return [];
    return searchCatalog(query, allEntries);
  }, [allEntries, query, hasQuery]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, isOpen]);

  // Native <dialog>.showModal() open/close lifecycle + light-dismiss fallback when closedBy is absent
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
      requestAnimationFrame(() => {
        inputRef.current?.focus();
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
      e.preventDefault();
      dialog.close();
    };
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);

    // Light-dismiss pointerdown+pointerup fallback where HTMLDialogElement.prototype.closedBy is unavailable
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
        if (pressedOutside && isOutside(e) && dialog.open) {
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
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector(`[data-palette-idx="${activeIndex}"]`);
    activeEl?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, isOpen, filteredItems.length]);

  const handleSelectItem = (item) => {
    if (!item) return;
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.returnValue = '';
      dialog.close();
    } else {
      onClose?.();
    }
    onExecuteCommand?.(item);
  };

  const handleInputKeyDown = (e) => {
    if (filteredItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filteredItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(filteredItems.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredItems[activeIndex] || filteredItems[0];
      if (target) handleSelectItem(target);
    }
  };

  const activeItem = filteredItems[activeIndex] || null;
  const activeDescendantId = activeItem ? `palette-opt-${activeItem.id}` : undefined;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="command-palette-title"
      className="sn-modal-dialog chrono-popover rounded-2xl w-[min(44rem,calc(100vw-2rem))] max-h-[min(39rem,calc(100vh-3rem))] border-t-2 border-t-[#ff5500] p-0 text-slate-100 overflow-hidden shadow-2xl m-auto"
    >
      <div className="flex flex-col max-h-[min(39rem,calc(100vh-3rem))] font-sans">
        {/* Search Header */}
        <div className="px-4 py-3.5 border-b border-white/[0.08] bg-black/35 flex items-center gap-3 shrink-0">
          <h2 id="command-palette-title" className="visually-hidden">
            Command Palette
          </h2>
          <Search className="w-4 h-4 text-[#ff661a] shrink-0" aria-hidden="true" />
          <label htmlFor="command-palette-search" className="visually-hidden">
            Search tabs, subtabs, and quick actions
          </label>
          <input
            id="command-palette-search"
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={hasQuery}
            aria-controls="command-palette-listbox"
            aria-activedescendant={activeDescendantId}
            aria-autocomplete="list"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search any tab, cleaner, tweak, tool, or setting..."
            autoFocus
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (dialogRef.current?.open) dialogRef.current.close();
              else onClose?.();
            }}
            aria-label="Close Command Palette"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results List (Blank when query is empty) */}
        {hasQuery && (
          <>
            <div
              id="command-palette-listbox"
              ref={listRef}
              role="listbox"
              aria-label="Command Palette results"
              className="flex-1 overflow-y-auto p-2.5 space-y-1 max-h-[26rem]"
            >
              {filteredItems.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2">
                  <Sparkles className="w-6 h-6 text-slate-500 mx-auto" aria-hidden="true" />
                  <p className="text-xs font-mono text-slate-400">
                    No tabs, tools, or settings matched &ldquo;{query}&rdquo;.
                  </p>
                </div>
              ) : (
                filteredItems.map((item, idx) => {
                  const Icon = getItemIcon(item);
                  const icon3dName = resolvePaletteIcon3D(item);
                  const safetyTier = resolvePaletteSafetyTier(item);
                  const isSelected = idx === activeIndex;
                  return (
                    <div
                      key={item.id}
                      id={`palette-opt-${item.id}`}
                      role="option"
                      aria-selected={isSelected}
                      data-palette-idx={idx}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelectItem(item)}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl cursor-pointer transition border ${
                        isSelected
                          ? 'bg-[#ff5500]/18 border-[#ff5500]/65 shadow-[0_0_16px_rgba(var(--th-accent-rgb),0.18)]'
                          : 'border-transparent hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                            item.kind === 'action'
                              ? 'bg-[#ff5500]/15 border-[#ff5500]/40 text-[#ff7029]'
                              : 'bg-cyan-500/12 border-cyan-500/35 text-cyan-300'
                          }`}
                        >
                          {icon3dName ? (
                            <Icon3D name={icon3dName} size={20} active={isSelected} />
                          ) : (
                            <Icon className="w-4 h-4" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-white truncate">
                              {item.title}
                            </span>
                            {item.breadcrumb && (
                              <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-black/40 border border-white/10 text-cyan-300 shrink-0">
                                {item.breadcrumb}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {safetyTier && (
                          <SafetyTierBadge compact tier={safetyTier} />
                        )}
                        {item.shortcutHint && (
                          <span className="text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/50 border border-white/10 text-slate-300">
                            {item.shortcutHint}
                          </span>
                        )}
                        {isSelected && (
                          <CornerDownLeft className="w-3.5 h-3.5 text-[#ff7029]" aria-hidden="true" />
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Hints */}
            <div className="px-4 py-2.5 border-t border-white/[0.08] bg-black/40 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400 shrink-0">
              <div className="flex items-center gap-3">
                <span><kbd className="px-1.5 py-0.5 rounded bg-black/60 border border-white/15 text-slate-200">↑↓</kbd> Navigate</span>
                <span><kbd className="px-1.5 py-0.5 rounded bg-black/60 border border-white/15 text-slate-200">Enter</kbd> Jump</span>
                <span><kbd className="px-1.5 py-0.5 rounded bg-black/60 border border-white/15 text-slate-200">Esc</kbd> Close</span>
              </div>
              <span>{filteredItems.length} match{filteredItems.length === 1 ? '' : 'es'}</span>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
