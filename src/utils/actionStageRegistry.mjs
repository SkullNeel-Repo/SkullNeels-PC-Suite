export const VISUAL_MODES = ['full_3d', 'lite', 'reduced_motion'];
export const DEFAULT_VISUAL_MODE = 'full_3d';
export const SETTLE_DURATION_MS = 1200;

export function normalizeVisualMode(mode, fallback = DEFAULT_VISUAL_MODE) {
  if (typeof mode === 'string') {
    const normalized = mode.trim().toLowerCase();
    if (VISUAL_MODES.includes(normalized)) {
      return normalized;
    }
  }
  return VISUAL_MODES.includes(fallback) ? fallback : DEFAULT_VISUAL_MODE;
}

export function resolveEffectiveVisualMode(
  persistedMode,
  { prefersReducedMotion = false, visualSleep = false } = {}
) {
  if (visualSleep || prefersReducedMotion) {
    return 'reduced_motion';
  }
  return normalizeVisualMode(persistedMode, DEFAULT_VISUAL_MODE);
}

export const ACTION_STAGE_SCENES = {
  cockpit_telemetry: {
    id: 'cockpit_telemetry',
    name: 'Cockpit Telemetry Deck',
    badge: 'FLIGHT DECK',
    description: 'Dashboard needles sweep dual dials while live EKG waveform pulses across the console.',
    icon: 'overview',
    metricUnit: '%',
    metricLabel: 'Telemetry Health'
  },
  cleaner_vortex_hub: {
    id: 'cleaner_vortex_hub',
    name: 'Dustpan & Whisk Purge',
    badge: 'CLEANER HUB',
    description: 'Bristled brush sweeps across beveled aluminum dustpan clearing stale cache dust.',
    icon: 'cleaner',
    metricUnit: 'MB',
    metricLabel: 'Storage Reclaimed'
  },
  clean: {
    id: 'clean',
    name: 'Broom Sweep Purge',
    badge: 'TEMP SWEEP',
    description: 'Floor sweep broom pushes scattered temp junk into open aluminum wedge dustpan.',
    icon: 'general',
    metricUnit: 'MB',
    metricLabel: 'Storage Reclaimed'
  },
  dism: {
    id: 'dism',
    name: 'WinSxS Store Compaction',
    badge: 'WINSXS ENGINE',
    description: 'Calibration gear ejects stale WinSxS cache slivers while Windows panes lock tight.',
    icon: 'system',
    metricUnit: 'MB',
    metricLabel: 'Store Compacted'
  },
  browser: {
    id: 'browser',
    name: 'Browser Wiper Squeegee',
    badge: 'CACHE WIPER',
    description: 'Squeegee wiper sweeps across desktop browser frame clearing cookie & cache discs.',
    icon: 'browser',
    metricUnit: 'MB',
    metricLabel: 'Browser Cache Purged'
  },
  storage_array: {
    id: 'storage_array',
    name: 'NVMe & Platter Sweep',
    badge: 'DRIVE ARRAY',
    description: 'Drive platter spins while actuator arm sweeps sector tracks across NVMe storage.',
    icon: 'storage',
    metricUnit: 'MB',
    metricLabel: 'Drive Analyzed'
  },
  largefiles_shred: {
    id: 'largefiles_shred',
    name: 'Large File Slicer',
    badge: 'VAULT SHRED',
    description: 'Magnifier lens inspects oversized >500 MB slab while laser beam slices free space.',
    icon: 'largefiles',
    metricUnit: 'MB',
    metricLabel: 'Large Files Erased'
  },
  duplicates_dedupe: {
    id: 'duplicates_dedupe',
    name: 'SHA-256 Twin-Hash Dedupe',
    badge: 'TWIN HASH',
    description: 'Identical file documents align under "=" hash bar; original locks while duplicate clears.',
    icon: 'duplicates',
    metricUnit: 'MB',
    metricLabel: 'Duplicates Removed'
  },
  shortcuts_repair: {
    id: 'shortcuts_repair',
    name: 'Link Weld & Prune',
    badge: 'ORPHAN REPAIR',
    description: 'Forged chain links weld clean across folder mouth while dead shortcuts purge.',
    icon: 'shortcuts',
    metricUnit: 'items',
    metricLabel: 'Links Cleaned'
  },
  optimizer_cryo: {
    id: 'optimizer_cryo',
    name: 'Processor Tuning Core',
    badge: 'CPU ENGINE',
    description: 'Turbo boost chevron rises smoothly above beveled desktop CPU IHS lid.',
    icon: 'optimizer',
    metricUnit: '%',
    metricLabel: 'Tuning Progress'
  },
  ram_trim: {
    id: 'ram_trim',
    name: 'DDR5 Working Set Trimmer',
    badge: 'RAM SHEARS',
    description: 'Precision steel shears snip bloated memory blocks off twin upright DDR5 DIMMs.',
    icon: 'ram',
    metricUnit: 'MB',
    metricLabel: 'Working Set Reclaimed'
  },
  startup_ignition: {
    id: 'startup_ignition',
    name: 'Boot Ignition Gate',
    badge: 'STARTUP GATE',
    description: 'Illuminated power gate pulses cleanly as startup autorun bottlenecks drop.',
    icon: 'startup',
    metricUnit: '%',
    metricLabel: 'Boot Optimization'
  },
  services_grid: {
    id: 'services_grid',
    name: 'Daemon Service Grid',
    badge: 'SERVICE MESH',
    description: 'Meshed daemon gears throttle while service toggle switch snaps to tuned state.',
    icon: 'services',
    metricUnit: '%',
    metricLabel: 'Services Tuned'
  },
  debloat_switchboard: {
    id: 'debloat_switchboard',
    name: 'Telemetry Extraction Rig',
    badge: 'DEBLOATER',
    description: 'Bloated telemetry antenna lifts off kernel board as 10 tweak gates lock clean.',
    icon: 'debloaters',
    metricUnit: '%',
    metricLabel: 'Tweaks Applied'
  },
  gaming: {
    id: 'gaming',
    name: 'Nitro Game Mode Engage',
    badge: 'NITRO BOOST',
    description: 'Pro controller banks dynamically as twin rear NO2 canisters fire boost plumes.',
    icon: 'gaming',
    metricUnit: '%',
    metricLabel: 'Gaming Ultra Lock'
  },
  apps_cartridge: {
    id: 'apps_cartridge',
    name: 'App Grid Calibrator',
    badge: 'MODULE BAY',
    description: 'Four sculpted bento app tiles calibrate and snap flush into dock alignment.',
    icon: 'apps',
    metricUnit: 'ops',
    metricLabel: 'Modules Actioned'
  },
  uninstaller: {
    id: 'uninstaller',
    name: 'App Disintegrator Bin',
    badge: 'REVO PURGE',
    description: 'App package tile shatters into falling dust voxels inside open steel bin and seals shut.',
    icon: 'uninstaller',
    metricUnit: 'items',
    metricLabel: 'Leftovers Purged'
  },
  winget: {
    id: 'winget',
    name: 'Package Upgrade Crate',
    badge: 'WINGET UPGRADE',
    description: 'Opened 2-flap package crate lifts upgrade chevron and seals with verified badge.',
    icon: 'winget',
    metricUnit: 'ops',
    metricLabel: 'Packages Updated'
  },
  scheduler_chrono: {
    id: 'scheduler_chrono',
    name: 'Maintenance Chronometer',
    badge: 'TASK SCHEDULER',
    description: 'Calendar desk plate locks onto chronometer sweep trigger hand.',
    icon: 'scheduler',
    metricUnit: '%',
    metricLabel: 'Schedule Armed'
  },
  network_relay_hub: {
    id: 'network_relay_hub',
    name: 'Dual-Antenna Router Relay',
    badge: 'ROUTER HUB',
    description: 'Twin router antennas pulse packet waves across illuminated RJ45 port bridge.',
    icon: 'network',
    metricUnit: '%',
    metricLabel: 'Adapter Status'
  },
  sockets_guard: {
    id: 'sockets_guard',
    name: 'Firewall Port Gate',
    badge: 'SOCKET GUARD',
    description: 'Armored RJ45 socket gate clamps rogue processes shut while traffic bars pulse.',
    icon: 'sockets',
    metricUnit: 'ops',
    metricLabel: 'Socket Guarded'
  },
  network: {
    id: 'network',
    name: '5-Step Stack Wrench',
    badge: 'STACK REPAIR',
    description: 'Forged spanner ratchets across 5 stacked TCP/IP conduit bars to clear faults.',
    icon: 'repair',
    metricUnit: '%',
    metricLabel: 'Stack Recovery'
  },
  wifi_cipher: {
    id: 'wifi_cipher',
    name: 'Wireless Key Cipher',
    badge: 'WLAN KEY',
    description: 'Physical titanium key turns inside cipher lock pulsing tiered Wi-Fi arcs.',
    icon: 'wifi',
    metricUnit: '%',
    metricLabel: 'Profile Decoded'
  },
  speedtest: {
    id: 'speedtest',
    name: 'Tachymeter Speed Bench',
    badge: 'GYRO BENCH',
    description: 'Graduated 270-deg speedometer needle tracks live Mbps from Download to Upload.',
    icon: 'speedtest',
    metricUnit: 'Mbps',
    metricLabel: 'Live Throughput'
  },
  security_bastion: {
    id: 'security_bastion',
    name: 'Bastion Padlock Shield',
    badge: 'SECURITY HUB',
    description: 'Heavy padlock shackle drops cleanly into armored shield cylinder and locks shut.',
    icon: 'security',
    metricUnit: '%',
    metricLabel: 'Shield Integrity'
  },
  dns: {
    id: 'dns',
    name: 'DoH Globe Shield Lock',
    badge: 'DOH SHIELD',
    description: 'Armored shield and padlock ring clamp over spinning meridian globe sealing DoH.',
    icon: 'dns',
    metricUnit: '%',
    metricLabel: 'Tunnel Integrity'
  },
  checkpoint: {
    id: 'checkpoint',
    name: 'Rewind Snapshot Vault',
    badge: 'RESTORE POINT',
    description: 'Counter-clockwise rewind arrow sweeps around analog clock capturing system snapshot.',
    icon: 'checkpoints',
    metricUnit: '%',
    metricLabel: 'Snapshot Seal'
  },
  ledger_rollback: {
    id: 'ledger_rollback',
    name: 'Config Ledger Undo',
    badge: 'LEDGER ROLLBACK',
    description: 'Bound configuration ledger rewinds modified entries back onto original baseline spine.',
    icon: 'ledger_rollback',
    metricUnit: '%',
    metricLabel: 'Baseline Restored'
  },
  diag_export: {
    id: 'diag_export',
    name: 'Sanitized Diagnostic Clip',
    badge: 'EXPORT BUNDLE',
    description: 'Diagnostic clipboard redacts private tokens and exports clean bundle arrow.',
    icon: 'diag_export',
    metricUnit: '%',
    metricLabel: 'Bundle Sanitized'
  },
  suite_update: {
    id: 'suite_update',
    name: 'SHA-256 Installer Gate',
    badge: 'VERIFIED UPDATE',
    description: 'Shielded suite emblem descends into checksum cradle as verified hash seals.',
    icon: 'suite_update',
    metricUnit: '%',
    metricLabel: 'Checksum Verified'
  }
};

export const ACTION_STAGE_TYPES = Object.keys(ACTION_STAGE_SCENES);

export function resolveActionStageType({ actionType, iconName, title, mode, items } = {}) {
  if (typeof actionType === 'string' && ACTION_STAGE_SCENES[actionType]) {
    return actionType;
  }

  const icon = String(iconName || '').toLowerCase().trim();
  const titleLower = String(title || '').toLowerCase();
  const itemIds = Array.isArray(items)
    ? items.map((i) => String(i?.id || i?.name || '').toLowerCase()).join(' ')
    : '';

  if (icon === 'ledger_rollback' || titleLower.includes('revert all') || titleLower.includes('rollback') || titleLower.includes('config ledger')) {
    return 'ledger_rollback';
  }
  if (icon === 'diag_export' || titleLower.includes('diagnostic')) {
    return 'diag_export';
  }
  if (icon === 'suite_update' || titleLower.includes('suite update') || titleLower.includes('self-update')) {
    return 'suite_update';
  }
  if (icon === 'checkpoints' || icon === 'checkpoint' || titleLower.includes('restore')) {
    return 'checkpoint';
  }
  if (icon === 'ram' || icon === 'ram_trim' || icon === 'memory' || titleLower.includes('ram') || titleLower.includes('working set')) {
    return 'ram_trim';
  }
  if (icon === 'startup') return 'startup_ignition';
  if (icon === 'services') return 'services_grid';
  if (icon === 'optimizer') return 'optimizer_cryo';
  if (icon === 'debloaters' || titleLower.includes('debloat')) {
    return 'debloat_switchboard';
  }
  if (icon === 'gaming' || icon === 'gaming_ultra' || titleLower.includes('gaming')) {
    return 'gaming';
  }
  if (icon === 'uninstaller' || titleLower.includes('uninstall') || titleLower.includes('leftover')) {
    return 'uninstaller';
  }
  if (icon === 'winget' || icon === 'updates' || titleLower.includes('winget')) {
    return 'winget';
  }
  if (icon === 'scheduler' || titleLower.includes('schedule')) {
    return 'scheduler_chrono';
  }
  if (icon === 'apps' || icon === 'tools') {
    return 'apps_cartridge';
  }
  if (icon === 'largefiles' || titleLower.includes('large file')) {
    return 'largefiles_shred';
  }
  if (icon === 'duplicates' || titleLower.includes('duplicate')) {
    return 'duplicates_dedupe';
  }
  if (icon === 'shortcuts' || titleLower.includes('shortcut') || titleLower.includes('orphan')) {
    return 'shortcuts_repair';
  }
  if (icon === 'storage') {
    return 'storage_array';
  }
  if (icon === 'sockets' || titleLower.includes('socket') || titleLower.includes('firewall') || titleLower.includes('harmful')) {
    return 'sockets_guard';
  }
  if (icon === 'wifi' || titleLower.includes('wi-fi') || titleLower.includes('wifi')) {
    return 'wifi_cipher';
  }
  if (icon === 'speedtest' || titleLower.includes('speedtest')) {
    return 'speedtest';
  }
  if (icon === 'repair' || icon === 'network' || titleLower.includes('network') || titleLower.includes('winsock') || titleLower.includes('tcp')) {
    return icon === 'network' && titleLower.includes('router') ? 'network_relay_hub' : 'network';
  }
  if (icon === 'dns' || titleLower.includes('dns') || titleLower.includes('doh') || titleLower.includes('leak')) {
    return 'dns';
  }
  if (icon === 'security') {
    return 'security_bastion';
  }
  if (icon === 'browser' || titleLower.includes('browser')) {
    return 'browser';
  }
  if (icon === 'system' || itemIds.includes('dism') || titleLower.includes('dism') || titleLower.includes('windows system') || titleLower.includes('winsxs')) {
    return 'dism';
  }
  if (icon === 'cleaner') {
    return 'cleaner_vortex_hub';
  }
  if (icon === 'overview') {
    return 'cockpit_telemetry';
  }
  if (icon === 'general' || mode === 'clean') {
    return 'clean';
  }

  return 'clean';
}
