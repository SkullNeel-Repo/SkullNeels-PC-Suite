import React, { useRef, useState, useCallback } from 'react';
import ForgedIcon from './ForgedIcon';

import iconOverview from '../assets/icons-3d/overview.avif';
import iconCleaner from '../assets/icons-3d/cleaner.avif';
import iconGeneral from '../assets/icons-3d/general.avif';
import iconSystem from '../assets/icons-3d/system.avif';
import iconBrowser from '../assets/icons-3d/browser.avif';
import iconStorage from '../assets/icons-3d/storage.avif';
import iconOptimizer from '../assets/icons-3d/optimizer.avif';
import iconRam from '../assets/icons-3d/ram.avif';
import iconDebloaters from '../assets/icons-3d/debloaters.avif';
import iconGaming from '../assets/icons-3d/gaming.avif';
import iconApps from '../assets/icons-3d/apps.avif';
import iconWinget from '../assets/icons-3d/winget.avif';
import iconScheduler from '../assets/icons-3d/scheduler.avif';
import iconNetwork from '../assets/icons-3d/network.avif';
import iconSpeedtest from '../assets/icons-3d/speedtest.avif';
import iconDns from '../assets/icons-3d/dns.avif';
import iconCheckpoints from '../assets/icons-3d/checkpoints.avif';

export const ICON_3D_ASSETS = {
  overview: iconOverview,
  cleaner: iconCleaner,
  general: iconGeneral,
  system: iconSystem,
  browser: iconBrowser,
  storage: iconStorage,
  optimizer: iconOptimizer,
  ram: iconRam,
  debloaters: iconDebloaters,
  gaming: iconGaming,
  apps: iconApps,
  winget: iconWinget,
  scheduler: iconScheduler,
  network: iconNetwork,
  speedtest: iconSpeedtest,
  dns: iconDns,
  checkpoints: iconCheckpoints
};

export const ICON_3D_ALIASES = {
  sec_cockpit: 'overview',
  sec_cleaner: 'cleaner',
  sec_perf: 'optimizer',
  sec_sec: 'dns',
  memory: 'ram',
  ram_trim: 'ram',
  tools: 'apps',
  uninstaller: 'apps',
  updates: 'winget',
  largefiles: 'storage',
  duplicates: 'storage',
  shortcuts: 'storage',
  wifi: 'network',
  sockets: 'network',
  repair: 'network',
  gaming_ultra: 'gaming'
};

export function resolveIcon3DKey(name) {
  if (!name) return '';
  const key = String(name).trim().toLowerCase();
  if (ICON_3D_ASSETS[key]) return key;
  if (ICON_3D_ALIASES[key] && ICON_3D_ASSETS[ICON_3D_ALIASES[key]]) {
    return ICON_3D_ALIASES[key];
  }
  return '';
}

function isTiltDisabled() {
  if (typeof document === 'undefined') return true;
  const root = document.documentElement;
  if (root.getAttribute('data-visual-sleep') === 'true') return true;
  if (root.getAttribute('data-visual-mode') === 'reduced_motion') return true;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return true;
  } catch {}
  return false;
}

/**
 * Studio-Baked 512x512 10-bit AVIF 3D Icon with GPU-composited hover-only cursor tilt,
 * specular sheen, live theme-tinted --th-accent aura, and clean ForgedIcon SVG fallback.
 */
export default React.memo(function Icon3D({
  name,
  size = 24,
  active = false,
  className = '',
  paletteOverride = null,
  alt = ''
}) {
  const wrapRef = useRef(null);
  const [imgFailed, setImgFailed] = useState(false);

  const resolvedKey = resolveIcon3DKey(name);
  const src = resolvedKey ? ICON_3D_ASSETS[resolvedKey] : null;

  const remSize = ((Number(size) || 24) * 1.28) / 16;
  const dim = `${remSize.toFixed(3)}rem`;

  const handlePointerMove = useCallback((e) => {
    const el = wrapRef.current;
    if (!el || isTiltDisabled()) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    const rx = (-ny * 14).toFixed(2);
    const ry = (nx * 14).toFixed(2);
    const sx = ((nx * 0.5 + 0.5) * 100).toFixed(1);
    const sy = ((ny * 0.5 + 0.5) * 100).toFixed(1);
    el.style.setProperty('--icon3d-rx', `${rx}deg`);
    el.style.setProperty('--icon3d-ry', `${ry}deg`);
    el.style.setProperty('--icon3d-sx', `${sx}%`);
    el.style.setProperty('--icon3d-sy', `${sy}%`);
  }, []);

  const handlePointerLeave = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    el.style.setProperty('--icon3d-rx', '0deg');
    el.style.setProperty('--icon3d-ry', '0deg');
    el.style.setProperty('--icon3d-sx', '35%');
    el.style.setProperty('--icon3d-sy', '25%');
  }, []);

  if (paletteOverride || !src || imgFailed) {
    return (
      <ForgedIcon
        name={name}
        size={size}
        active={active}
        className={className}
        paletteOverride={paletteOverride}
      />
    );
  }

  return (
    <span
      ref={wrapRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{ width: dim, height: dim }}
      data-active={active ? 'true' : 'false'}
      data-icon3d={resolvedKey}
      className={`icon3d-stage relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden={alt ? undefined : 'true'}
    >
      {active && <span className="icon3d-active-halo pointer-events-none" aria-hidden="true" />}
      <img
        src={src}
        alt={alt}
        width={512}
        height={512}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setImgFailed(true)}
        className="icon3d-img w-full h-full object-contain pointer-events-none"
      />
      <span className="icon3d-sheen pointer-events-none" aria-hidden="true" />
    </span>
  );
});
