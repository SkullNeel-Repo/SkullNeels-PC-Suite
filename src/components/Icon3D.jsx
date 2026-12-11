import React, { useRef, useState, useCallback } from 'react';
import ForgedIcon from './ForgedIcon';
import { useTheme } from '../context/ThemeContext';
import { getTheme3DProfile } from '../themes/theme3dProfiles.mjs';

import iconOverviewChassis from '../assets/icons-3d/overview-chassis.avif';
import iconOverviewCore from '../assets/icons-3d/overview-core.avif';
import iconCleanerChassis from '../assets/icons-3d/cleaner-chassis.avif';
import iconCleanerCore from '../assets/icons-3d/cleaner-core.avif';
import iconGeneralChassis from '../assets/icons-3d/general-chassis.avif';
import iconGeneralCore from '../assets/icons-3d/general-core.avif';
import iconSystemChassis from '../assets/icons-3d/system-chassis.avif';
import iconSystemCore from '../assets/icons-3d/system-core.avif';
import iconBrowserChassis from '../assets/icons-3d/browser-chassis.avif';
import iconBrowserCore from '../assets/icons-3d/browser-core.avif';
import iconStorageChassis from '../assets/icons-3d/storage-chassis.avif';
import iconStorageCore from '../assets/icons-3d/storage-core.avif';
import iconLargefilesChassis from '../assets/icons-3d/largefiles-chassis.avif';
import iconLargefilesCore from '../assets/icons-3d/largefiles-core.avif';
import iconDuplicatesChassis from '../assets/icons-3d/duplicates-chassis.avif';
import iconDuplicatesCore from '../assets/icons-3d/duplicates-core.avif';
import iconShortcutsChassis from '../assets/icons-3d/shortcuts-chassis.avif';
import iconShortcutsCore from '../assets/icons-3d/shortcuts-core.avif';
import iconOptimizerChassis from '../assets/icons-3d/optimizer-chassis.avif';
import iconOptimizerCore from '../assets/icons-3d/optimizer-core.avif';
import iconRamChassis from '../assets/icons-3d/ram-chassis.avif';
import iconRamCore from '../assets/icons-3d/ram-core.avif';
import iconStartupChassis from '../assets/icons-3d/startup-chassis.avif';
import iconStartupCore from '../assets/icons-3d/startup-core.avif';
import iconServicesChassis from '../assets/icons-3d/services-chassis.avif';
import iconServicesCore from '../assets/icons-3d/services-core.avif';
import iconDebloatersChassis from '../assets/icons-3d/debloaters-chassis.avif';
import iconDebloatersCore from '../assets/icons-3d/debloaters-core.avif';
import iconGamingChassis from '../assets/icons-3d/gaming-chassis.avif';
import iconGamingCore from '../assets/icons-3d/gaming-core.avif';
import iconAppsChassis from '../assets/icons-3d/apps-chassis.avif';
import iconAppsCore from '../assets/icons-3d/apps-core.avif';
import iconUninstallerChassis from '../assets/icons-3d/uninstaller-chassis.avif';
import iconUninstallerCore from '../assets/icons-3d/uninstaller-core.avif';
import iconWingetChassis from '../assets/icons-3d/winget-chassis.avif';
import iconWingetCore from '../assets/icons-3d/winget-core.avif';
import iconSchedulerChassis from '../assets/icons-3d/scheduler-chassis.avif';
import iconSchedulerCore from '../assets/icons-3d/scheduler-core.avif';
import iconNetworkChassis from '../assets/icons-3d/network-chassis.avif';
import iconNetworkCore from '../assets/icons-3d/network-core.avif';
import iconSocketsChassis from '../assets/icons-3d/sockets-chassis.avif';
import iconSocketsCore from '../assets/icons-3d/sockets-core.avif';
import iconRepairChassis from '../assets/icons-3d/repair-chassis.avif';
import iconRepairCore from '../assets/icons-3d/repair-core.avif';
import iconWifiChassis from '../assets/icons-3d/wifi-chassis.avif';
import iconWifiCore from '../assets/icons-3d/wifi-core.avif';
import iconSpeedtestChassis from '../assets/icons-3d/speedtest-chassis.avif';
import iconSpeedtestCore from '../assets/icons-3d/speedtest-core.avif';
import iconSecurityChassis from '../assets/icons-3d/security-chassis.avif';
import iconSecurityCore from '../assets/icons-3d/security-core.avif';
import iconDnsChassis from '../assets/icons-3d/dns-chassis.avif';
import iconDnsCore from '../assets/icons-3d/dns-core.avif';
import iconCheckpointsChassis from '../assets/icons-3d/checkpoints-chassis.avif';
import iconCheckpointsCore from '../assets/icons-3d/checkpoints-core.avif';
import iconLedgerRollbackChassis from '../assets/icons-3d/ledger_rollback-chassis.avif';
import iconLedgerRollbackCore from '../assets/icons-3d/ledger_rollback-core.avif';
import iconDiagExportChassis from '../assets/icons-3d/diag_export-chassis.avif';
import iconDiagExportCore from '../assets/icons-3d/diag_export-core.avif';
import iconSuiteUpdateChassis from '../assets/icons-3d/suite_update-chassis.avif';
import iconSuiteUpdateCore from '../assets/icons-3d/suite_update-core.avif';

export const ICON_3D_ASSETS = {
  overview: { chassis: iconOverviewChassis, core: iconOverviewCore },
  cleaner: { chassis: iconCleanerChassis, core: iconCleanerCore },
  general: { chassis: iconGeneralChassis, core: iconGeneralCore },
  system: { chassis: iconSystemChassis, core: iconSystemCore },
  browser: { chassis: iconBrowserChassis, core: iconBrowserCore },
  storage: { chassis: iconStorageChassis, core: iconStorageCore },
  largefiles: { chassis: iconLargefilesChassis, core: iconLargefilesCore },
  duplicates: { chassis: iconDuplicatesChassis, core: iconDuplicatesCore },
  shortcuts: { chassis: iconShortcutsChassis, core: iconShortcutsCore },
  optimizer: { chassis: iconOptimizerChassis, core: iconOptimizerCore },
  ram: { chassis: iconRamChassis, core: iconRamCore },
  startup: { chassis: iconStartupChassis, core: iconStartupCore },
  services: { chassis: iconServicesChassis, core: iconServicesCore },
  debloaters: { chassis: iconDebloatersChassis, core: iconDebloatersCore },
  gaming: { chassis: iconGamingChassis, core: iconGamingCore },
  apps: { chassis: iconAppsChassis, core: iconAppsCore },
  uninstaller: { chassis: iconUninstallerChassis, core: iconUninstallerCore },
  winget: { chassis: iconWingetChassis, core: iconWingetCore },
  scheduler: { chassis: iconSchedulerChassis, core: iconSchedulerCore },
  network: { chassis: iconNetworkChassis, core: iconNetworkCore },
  sockets: { chassis: iconSocketsChassis, core: iconSocketsCore },
  repair: { chassis: iconRepairChassis, core: iconRepairCore },
  wifi: { chassis: iconWifiChassis, core: iconWifiCore },
  speedtest: { chassis: iconSpeedtestChassis, core: iconSpeedtestCore },
  security: { chassis: iconSecurityChassis, core: iconSecurityCore },
  dns: { chassis: iconDnsChassis, core: iconDnsCore },
  checkpoints: { chassis: iconCheckpointsChassis, core: iconCheckpointsCore },
  ledger_rollback: { chassis: iconLedgerRollbackChassis, core: iconLedgerRollbackCore },
  diag_export: { chassis: iconDiagExportChassis, core: iconDiagExportCore },
  suite_update: { chassis: iconSuiteUpdateChassis, core: iconSuiteUpdateCore }
};

export const ICON_3D_ALIASES = {
  sec_cockpit: 'overview',
  sec_cleaner: 'cleaner',
  sec_perf: 'optimizer',
  sec_sec: 'security',
  memory: 'ram',
  ram_trim: 'ram',
  updates: 'winget',
  tools: 'apps',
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
 * 2-Layer Studio-Baked Concept A 512x512 10-bit AVIF 3D Icon:
 *   - Layer 1: Z-neutral brushed metal chassis styled per active THEME_3D_PROFILES finish.
 *   - Layer 2: Depth-occluded 3D core mask composited with live dual-tone theme gradient + glow.
 *   - Falls back cleanly to ForgedIcon SVG when paletteOverride or asset error occurs.
 */
export default React.memo(function Icon3D({
  name,
  size = 24,
  active = false,
  className = '',
  paletteOverride = null,
  alt = ''
}) {
  const { themeId } = useTheme();
  const profile = getTheme3DProfile(themeId);
  const wrapRef = useRef(null);
  const [imgFailed, setImgFailed] = useState(false);

  const resolvedKey = resolveIcon3DKey(name);
  const srcPair = resolvedKey ? ICON_3D_ASSETS[resolvedKey] : null;

  const remSize = ((Number(size) || 24) * 1.28) / 16;
  const dim = `${remSize.toFixed(3)}rem`;

  const handlePointerMove = useCallback((e) => {
    const el = wrapRef.current;
    if (!el || isTiltDisabled()) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    const rx = (-ny * 15).toFixed(2);
    const ry = (nx * 15).toFixed(2);
    const tx = (nx * 1.8).toFixed(2);
    const ty = (ny * 1.8).toFixed(2);
    const sx = ((nx * 0.5 + 0.5) * 100).toFixed(1);
    const sy = ((ny * 0.5 + 0.5) * 100).toFixed(1);
    el.style.setProperty('--icon3d-rx', `${rx}deg`);
    el.style.setProperty('--icon3d-ry', `${ry}deg`);
    el.style.setProperty('--icon3d-tx', `${tx}px`);
    el.style.setProperty('--icon3d-ty', `${ty}px`);
    el.style.setProperty('--icon3d-sx', `${sx}%`);
    el.style.setProperty('--icon3d-sy', `${sy}%`);
  }, []);

  const handlePointerLeave = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    el.style.setProperty('--icon3d-rx', '0deg');
    el.style.setProperty('--icon3d-ry', '0deg');
    el.style.setProperty('--icon3d-tx', '0px');
    el.style.setProperty('--icon3d-ty', '0px');
    el.style.setProperty('--icon3d-sx', '32%');
    el.style.setProperty('--icon3d-sy', '22%');
  }, []);

  const numericSize = Number(size) || 24;
  const isCompactIcon = numericSize <= 22;

  if (paletteOverride) {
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

  // Crisp sculpted vector rendering inside the interactive 3D tilt & sheen stage for compact UI icons (<=22px)
  // or dedicated vector-only glyphs (smart_drive, battery_health, triage_scorer, semantic_match, extensions, settings, sec_apps)
  if (isCompactIcon || !srcPair || imgFailed) {
    const vectorKey = String(name || resolvedKey || 'overview').trim().toLowerCase();
    return (
      <span
        ref={wrapRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{
          width: dim,
          height: dim
        }}
        data-active={active ? 'true' : 'false'}
        data-icon3d={resolvedKey || vectorKey}
        data-icon-render="crisp-vector"
        data-icon-theme={profile.id}
        className={`icon3d-stage relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
        aria-hidden={alt ? undefined : 'true'}
      >
        {active && <span className="icon3d-active-halo pointer-events-none" aria-hidden="true" />}
        <span className="icon3d-img relative flex items-center justify-center w-full h-full pointer-events-none">
          <ForgedIcon
            name={vectorKey}
            size={numericSize}
            active={active}
            className="w-full h-full"
          />
        </span>
        <span className="icon3d-sheen pointer-events-none" aria-hidden="true" />
      </span>
    );
  }

  const baseGlow = profile.isLight
    ? 2
    : ((profile.coreGlowPx || 7) + (active ? 3 : 0));
  const coreShadow = profile.isLight
    ? `contrast(1.12) saturate(1.16) drop-shadow(0 1px ${baseGlow}px ${profile.coreEmissive}66)`
    : `brightness(${active ? 1.24 : 1.16}) contrast(1.12) saturate(1.22) drop-shadow(0 0 ${baseGlow}px ${profile.coreEmissive}${active ? 'dd' : '88'})`;

  const chassisStyleFilter = profile.chassisFilter
    ? (active && !profile.isLight
      ? `${profile.chassisFilter} brightness(1.06) contrast(1.06)`
      : profile.chassisFilter)
    : undefined;

  // Jewel-core 3-stop gradient anchored in core hue to avoid muddy complementary RGB midpoint
  const coreGradient = profile.isLight
    ? `linear-gradient(135deg, ${profile.coreColor} 0%, ${profile.coreEmissive} 68%, ${profile.secondaryColor} 100%)`
    : `linear-gradient(135deg, color-mix(in srgb, ${profile.coreColor} 74%, #ffffff) 0%, ${profile.coreColor} 46%, ${profile.coreEmissive} 86%, color-mix(in srgb, ${profile.coreEmissive} 72%, ${profile.secondaryColor}) 100%)`;

  return (
    <span
      ref={wrapRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        width: dim,
        height: dim,
        '--icon3d-chassis-filter': profile.chassisFilter || 'none'
      }}
      data-active={active ? 'true' : 'false'}
      data-icon3d={resolvedKey}
      data-icon-theme={profile.id}
      className={`icon3d-stage relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden={alt ? undefined : 'true'}
    >
      {active && <span className="icon3d-active-halo pointer-events-none" aria-hidden="true" />}
      <span className="icon3d-img relative block w-full h-full pointer-events-none">
        <img
          src={srcPair.chassis}
          alt={alt}
          width={512}
          height={512}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setImgFailed(true)}
          style={{ filter: chassisStyleFilter }}
          className="icon3d-chassis-img w-full h-full object-contain pointer-events-none"
        />
        <span
          className="icon3d-core-layer absolute inset-0 pointer-events-none"
          style={{ isolation: 'isolate', filter: coreShadow }}
          aria-hidden="true"
        >
          <img
            src={srcPair.core}
            alt=""
            width={512}
            height={512}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setImgFailed(true)}
            style={{ filter: profile.isLight ? 'brightness(1.06) contrast(1.12)' : 'brightness(1.22) contrast(1.16)' }}
            className="w-full h-full object-contain pointer-events-none"
          />
          <span
            className="absolute inset-0 pointer-events-none"
            style={{
              background: coreGradient,
              WebkitMaskImage: `url("${srcPair.core}")`,
              maskImage: `url("${srcPair.core}")`,
              WebkitMaskSize: 'contain',
              maskSize: 'contain',
              WebkitMaskRepeat: 'no-repeat',
              maskRepeat: 'no-repeat',
              WebkitMaskPosition: 'center',
              maskPosition: 'center',
              mixBlendMode: 'multiply'
            }}
          />
          {!profile.isLight && (
            <span
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at var(--icon3d-sx, 32%) var(--icon3d-sy, 22%), rgba(255,255,255,0.62) 0%, rgba(255,255,255,0.16) 28%, transparent 56%)',
                WebkitMaskImage: `url("${srcPair.core}")`,
                maskImage: `url("${srcPair.core}")`,
                WebkitMaskSize: 'contain',
                maskSize: 'contain',
                WebkitMaskRepeat: 'no-repeat',
                maskRepeat: 'no-repeat',
                WebkitMaskPosition: 'center',
                maskPosition: 'center',
                mixBlendMode: 'screen',
                opacity: active ? 0.85 : 0.55
              }}
            />
          )}
        </span>
      </span>
      <span className="icon3d-sheen pointer-events-none" aria-hidden="true" />
    </span>
  );
});
