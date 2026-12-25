import React, { useRef, useState, useCallback, useEffect } from 'react';
import ForgedIcon from './ForgedIcon';
import { useTheme } from '../context/ThemeContext';
import { getTheme3DProfile } from '../themes/theme3dProfiles.mjs';
import { computeDynamicThemeIconColors } from '../utils/icon3dPalettes.mjs';
import { ICON_3D_ASSETS_128 } from '../assets/icons3d128';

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

import iconCpuChipChassis from '../assets/icons-3d/cpu_chip-chassis.avif';
import iconCpuChipCore from '../assets/icons-3d/cpu_chip-core.avif';
import iconGpuCardChassis from '../assets/icons-3d/gpu_card-chassis.avif';
import iconGpuCardCore from '../assets/icons-3d/gpu_card-core.avif';
import iconMotherboardChassis from '../assets/icons-3d/motherboard-chassis.avif';
import iconMotherboardCore from '../assets/icons-3d/motherboard-core.avif';
import iconChassisPowerChassis from '../assets/icons-3d/chassis_power-chassis.avif';
import iconChassisPowerCore from '../assets/icons-3d/chassis_power-core.avif';
import iconHealthScoreChassis from '../assets/icons-3d/health_score-chassis.avif';
import iconHealthScoreCore from '../assets/icons-3d/health_score-core.avif';
import iconRigStudio3DChassis from '../assets/icons-3d/rig_studio_3d-chassis.avif';
import iconRigStudio3DCore from '../assets/icons-3d/rig_studio_3d-core.avif';
import iconSmartDriveChassis from '../assets/icons-3d/smart_drive-chassis.avif';
import iconSmartDriveCore from '../assets/icons-3d/smart_drive-core.avif';
import iconTriageScorerChassis from '../assets/icons-3d/triage_scorer-chassis.avif';
import iconTriageScorerCore from '../assets/icons-3d/triage_scorer-core.avif';
import iconSemanticMatchChassis from '../assets/icons-3d/semantic_match-chassis.avif';
import iconSemanticMatchCore from '../assets/icons-3d/semantic_match-core.avif';
import iconExtensionsChassis from '../assets/icons-3d/extensions-chassis.avif';
import iconExtensionsCore from '../assets/icons-3d/extensions-core.avif';
import iconCrashDoctorChassis from '../assets/icons-3d/crash_doctor-chassis.avif';
import iconCrashDoctorCore from '../assets/icons-3d/crash_doctor-core.avif';
import iconSettingsChassis from '../assets/icons-3d/settings-chassis.avif';
import iconSettingsCore from '../assets/icons-3d/settings-core.avif';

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
  suite_update: { chassis: iconSuiteUpdateChassis, core: iconSuiteUpdateCore },
  cpu_chip: { chassis: iconCpuChipChassis, core: iconCpuChipCore },
  gpu_card: { chassis: iconGpuCardChassis, core: iconGpuCardCore },
  motherboard: { chassis: iconMotherboardChassis, core: iconMotherboardCore },
  chassis_power: { chassis: iconChassisPowerChassis, core: iconChassisPowerCore },
  health_score: { chassis: iconHealthScoreChassis, core: iconHealthScoreCore },
  rig_studio_3d: { chassis: iconRigStudio3DChassis, core: iconRigStudio3DCore },
  smart_drive: { chassis: iconSmartDriveChassis, core: iconSmartDriveCore },
  triage_scorer: { chassis: iconTriageScorerChassis, core: iconTriageScorerCore },
  semantic_match: { chassis: iconSemanticMatchChassis, core: iconSemanticMatchCore },
  extensions: { chassis: iconExtensionsChassis, core: iconExtensionsCore },
  crash_doctor: { chassis: iconCrashDoctorChassis, core: iconCrashDoctorCore },
  settings: { chassis: iconSettingsChassis, core: iconSettingsCore }
};

export const ICON_3D_ALIASES = {
  sec_cockpit: 'overview',
  sec_cleaner: 'cleaner',
  sec_perf: 'optimizer',
  sec_apps: 'apps',
  sec_sec: 'security',
  sec_network: 'network',
  sec_hardware: 'cpu_chip',
  memory: 'ram',
  ram_trim: 'ram',
  updates: 'winget',
  appstore: 'apps',
  tools: 'apps',
  gaming_ultra: 'gaming',
  battery_health: 'chassis_power',
  power_wake: 'chassis_power',
  power: 'chassis_power',
  hardware: 'cpu_chip',
  cpu: 'cpu_chip',
  gpu: 'gpu_card',
  mobo: 'motherboard',
  bios: 'motherboard',
  privilege_admin: 'security',
  privilege_warn: 'security',
  os_kernel: 'system',
  adapter_link: 'network',
  route_diag: 'network',
  driver_advisor: 'cpu_chip',
  frame_pacing: 'speedtest',
  health: 'health_score',
  triage: 'triage_scorer',
  search: 'semantic_match',
  crash: 'crash_doctor',
  backup: 'checkpoints',
  telemetry: 'overview'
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
 *   - Layer 2: Depth-occluded 3D core mask composited with live dual-tone theme gradient + luminous glow.
 *   - Renders studio 3D AVIF at ALL sizes (sidebar, cards, headers, sub-tabs, modals).
 *   - Falls back to ForgedIcon SVG only when paletteOverride is passed or an image load error occurs.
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
  const pointerRafRef = useRef(0);
  const pendingPointerRef = useRef({ x: 0, y: 0 });
  const [imgFailed, setImgFailed] = useState(false);

  const numericSize = Number(size) || 24;
  const useCompactTier = numericSize <= 32;
  const tierRes = useCompactTier ? 128 : 512;
  const resolvedKey = resolveIcon3DKey(name);
  const srcPair = resolvedKey
    ? (useCompactTier && ICON_3D_ASSETS_128[resolvedKey] ? ICON_3D_ASSETS_128[resolvedKey] : ICON_3D_ASSETS[resolvedKey])
    : null;

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedKey, themeId, srcPair?.chassis, srcPair?.core]);

  useEffect(() => {
    return () => {
      if (pointerRafRef.current) {
        window.cancelAnimationFrame(pointerRafRef.current);
        pointerRafRef.current = 0;
      }
    };
  }, []);

  // Slight optical boost on compact icons (14–22px) so 3D metallic forms & luminous cores stay crystal clear
  const opticalScale = numericSize <= 18 ? 1.44 : numericSize <= 22 ? 1.36 : 1.28;
  const remSize = (numericSize * opticalScale) / 16;
  const dim = `${remSize.toFixed(3)}rem`;

  const handlePointerMove = useCallback((e) => {
    if (!wrapRef.current || isTiltDisabled()) return;
    pendingPointerRef.current.x = e.clientX;
    pendingPointerRef.current.y = e.clientY;
    if (pointerRafRef.current) return;
    pointerRafRef.current = window.requestAnimationFrame(() => {
      pointerRafRef.current = 0;
      const el = wrapRef.current;
      if (!el || isTiltDisabled()) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((pendingPointerRef.current.x - rect.left) / rect.width - 0.5) * 2;
      const ny = ((pendingPointerRef.current.y - rect.top) / rect.height - 0.5) * 2;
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
    });
  }, []);

  const handlePointerLeave = useCallback(() => {
    if (pointerRafRef.current) {
      window.cancelAnimationFrame(pointerRafRef.current);
      pointerRafRef.current = 0;
    }
    const el = wrapRef.current;
    if (!el) return;
    el.style.setProperty('--icon3d-rx', '0deg');
    el.style.setProperty('--icon3d-ry', '0deg');
    el.style.setProperty('--icon3d-tx', '0px');
    el.style.setProperty('--icon3d-ty', '0px');
    el.style.setProperty('--icon3d-sx', '32%');
    el.style.setProperty('--icon3d-sy', '22%');
  }, []);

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

  if (!srcPair || imgFailed) {
    const vectorKey = String(name || resolvedKey || 'overview').trim().toLowerCase();
    return (
      <span
        ref={wrapRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{ width: dim, height: dim }}
        data-active={active ? 'true' : 'false'}
        data-icon3d={resolvedKey || vectorKey}
        data-icon-render="fallback-vector"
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

  const isCompact = numericSize <= 22;
  const palette = computeDynamicThemeIconColors(profile, resolvedKey);

  // Crisp neutral metallic 3D base before masked theme-primary gradient tint (zero muddy sepia wash)
  const chassisBaseFilter = profile.isLight
    ? (active
      ? 'brightness(0.76) contrast(1.48) saturate(0.14) drop-shadow(0 1px 1.4px rgba(15,23,42,0.38))'
      : 'brightness(0.82) contrast(1.40) saturate(0.12) drop-shadow(0 1px 1.2px rgba(15,23,42,0.30))')
    : (active
      ? 'brightness(1.06) contrast(1.40) saturate(0.14) drop-shadow(0 1.5px 2px rgba(0,0,0,0.92))'
      : 'brightness(0.95) contrast(1.36) saturate(0.10) drop-shadow(0 1.5px 2px rgba(0,0,0,0.85))');

  // Theme-harmonized primary gradient for the icon's metallic body
  const chassisGradient = `linear-gradient(145deg, ${palette.chassisStart} 0%, ${palette.chassisEnd} 100%)`;

  // Tight, razor-sharp luminous micro-glow anchored to the high-contrast inner drawing color
  const glowPx = profile.isLight
    ? (isCompact ? 1.0 : 1.6)
    : (isCompact ? (active ? 3.0 : 2.1) : (active ? 5.6 : 4.0));

  const coreShadow = profile.isLight
    ? `contrast(1.26) saturate(1.48) drop-shadow(0 1px ${glowPx}px ${palette.emissive}66)`
    : `brightness(${active ? 1.22 : 1.15}) contrast(1.24) saturate(1.52) drop-shadow(0 0 ${glowPx}px ${palette.emissive}${active ? 'dd' : 'aa'})`;

  // Dynamic 3-color distinguishing core gradient:
  //   Stop 1 (tertiaryRim)   -> crisp luminous specular crown/edge
  //   Stop 2 (contrastPop)   -> high-contrast hue-shifted secondary color so the inner drawing pops unmistakably
  //   Stop 3 (themeAnchor)   -> active theme primary accent tying the icon seamlessly into the theme
  const coreGradient = profile.isLight
    ? `linear-gradient(135deg, ${palette.tertiaryRim} 0%, ${palette.contrastPop} 52%, ${palette.themeAnchor} 100%)`
    : `linear-gradient(135deg, ${palette.tertiaryRim} 0%, ${palette.contrastPop} 50%, ${palette.themeAnchor} 100%)`;

  return (
    <span
      ref={wrapRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        width: dim,
        height: dim,
        '--icon3d-chassis-filter': chassisBaseFilter,
        '--icon3d-accent': palette.contrastPop
      }}
      data-active={active ? 'true' : 'false'}
      data-icon3d={resolvedKey}
      data-icon-render="studio-3d-avif"
      data-icon-tier={tierRes}
      data-icon-theme={profile.id}
      data-icon-color={palette.contrastPop}
      className={`icon3d-stage relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden={alt ? undefined : 'true'}
    >
      {active && !isCompact && <span className="icon3d-active-halo pointer-events-none" aria-hidden="true" />}
      <span className="icon3d-img relative block w-full h-full pointer-events-none">
        {/* Layer 1: Brushed 3D Metallic Chassis tinted cleanly with the active theme's primary gradient */}
        <span
          className="icon3d-chassis-layer absolute inset-0 pointer-events-none"
          style={{ isolation: 'isolate' }}
        >
          <img
            src={srcPair.chassis}
            alt={alt}
            width={tierRes}
            height={tierRes}
            loading="eager"
            decoding="async"
            draggable={false}
            onError={() => setImgFailed(true)}
            style={{ filter: chassisBaseFilter }}
            className="icon3d-chassis-img w-full h-full object-contain pointer-events-none"
          />
          <span
            className="absolute inset-0 pointer-events-none"
            style={{
              background: chassisGradient,
              WebkitMaskImage: `url("${srcPair.chassis}")`,
              maskImage: `url("${srcPair.chassis}")`,
              WebkitMaskSize: 'contain',
              maskSize: 'contain',
              WebkitMaskRepeat: 'no-repeat',
              maskRepeat: 'no-repeat',
              WebkitMaskPosition: 'center',
              maskPosition: 'center',
              mixBlendMode: profile.isLight ? 'color' : 'soft-light',
              opacity: active ? Math.min(0.88, palette.chassisTintOpacity + 0.16) : palette.chassisTintOpacity
            }}
            aria-hidden="true"
          />
          {!isCompact && (
            <span
              className="absolute inset-0 pointer-events-none"
              style={{
                background: chassisGradient,
                WebkitMaskImage: `url("${srcPair.chassis}")`,
                maskImage: `url("${srcPair.chassis}")`,
                WebkitMaskSize: 'contain',
                maskSize: 'contain',
                WebkitMaskRepeat: 'no-repeat',
                maskRepeat: 'no-repeat',
                WebkitMaskPosition: 'center',
                maskPosition: 'center',
                mixBlendMode: 'color',
                opacity: profile.isLight ? 0.34 : (active ? 0.56 : 0.44)
              }}
              aria-hidden="true"
            />
          )}
        </span>

        {/* Layer 2: Distinguishing 3D Inner Drawing composited with Dynamic Tri-Color Contrast Gradient */}
        <span
          className="icon3d-core-layer absolute inset-0 pointer-events-none"
          style={{ isolation: 'isolate', filter: coreShadow }}
          aria-hidden="true"
        >
          <img
            src={srcPair.core}
            alt=""
            width={tierRes}
            height={tierRes}
            loading="eager"
            decoding="async"
            draggable={false}
            onError={() => setImgFailed(true)}
            style={{ filter: profile.isLight ? 'brightness(1.06) contrast(1.24)' : 'brightness(1.22) contrast(1.22)' }}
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
          {!profile.isLight && !isCompact && (
            <span
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at var(--icon3d-sx, 32%) var(--icon3d-sy, 22%), rgba(255,255,255,0.68) 0%, rgba(255,255,255,0.18) 28%, transparent 56%)',
                WebkitMaskImage: `url("${srcPair.core}")`,
                maskImage: `url("${srcPair.core}")`,
                WebkitMaskSize: 'contain',
                maskSize: 'contain',
                WebkitMaskRepeat: 'no-repeat',
                maskRepeat: 'no-repeat',
                WebkitMaskPosition: 'center',
                maskPosition: 'center',
                mixBlendMode: 'screen',
                opacity: active ? 0.82 : 0.52
              }}
            />
          )}
        </span>
      </span>
      <span className="icon3d-sheen pointer-events-none" aria-hidden="true" />
    </span>
  );
});
