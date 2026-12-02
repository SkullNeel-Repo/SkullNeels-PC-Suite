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
  ram_trim: {
    id: 'ram_trim',
    name: 'Cryo-Compression Chamber',
    badge: 'MEMORY PISTON',
    description: 'Titanium pistons compress idle working-set blocks inward as RAM load unwinds.',
    icon: 'ram',
    metricUnit: 'MB',
    metricLabel: 'Working Set Reclaimed'
  },
  clean: {
    id: 'clean',
    name: 'Magnetic Flux Purge',
    badge: 'FLUX CORE',
    description: 'Magnetic collector vortex draws stale cache shards into the incineration core.',
    icon: 'general',
    metricUnit: 'MB',
    metricLabel: 'Storage Reclaimed'
  },
  dism: {
    id: 'dism',
    name: 'Monolith Compaction',
    badge: 'WINSXS ENGINE',
    description: 'Detached WinSxS component blocks re-align and lock into a compacted monolith.',
    icon: 'system',
    metricUnit: 'MB',
    metricLabel: 'Store Compacted'
  },
  browser: {
    id: 'browser',
    name: 'Prism Phase-Purge',
    badge: 'SAPPHIRE PRISM',
    description: 'Rotating frosted sapphire prism vaporizes stale shader and browser cache nodes.',
    icon: 'browser',
    metricUnit: 'MB',
    metricLabel: 'Browser Cache Purged'
  },
  speedtest: {
    id: 'speedtest',
    name: 'Torque Gyro-Turbine',
    badge: 'GYRO BENCH',
    description: '3D metallic rotor and tachymeter needle driven by live multi-stream throughput.',
    icon: 'speedtest',
    metricUnit: 'Mbps',
    metricLabel: 'Live Throughput'
  },
  dns: {
    id: 'dns',
    name: 'Armor Vault Lock',
    badge: 'DOH SHIELD',
    description: 'Geodesic radar rings align and snap hexagonal armor plates shut on encrypted DoH.',
    icon: 'dns',
    metricUnit: '%',
    metricLabel: 'Tunnel Integrity'
  },
  network: {
    id: 'network',
    name: 'Conduit Pulse Flush',
    badge: 'FIBER CONDUIT',
    description: 'Optical signal pulses sweep through machined titanium and glass stack channels.',
    icon: 'network',
    metricUnit: '%',
    metricLabel: 'Stack Recovery'
  },
  gaming: {
    id: 'gaming',
    name: 'Hyper-Core Unpark',
    badge: 'AFTERBURNER CORE',
    description: 'Radial titanium cooling vents open cleanly around the spinning high-clock core.',
    icon: 'gaming',
    metricUnit: '%',
    metricLabel: 'Core Optimization'
  },
  apps: {
    id: 'apps',
    name: 'Cartridge Slot / Laser Sweep',
    badge: 'MODULE BAY',
    description: 'Precision optical laser plane sweeps cartridge modules and leftover artifacts.',
    icon: 'apps',
    metricUnit: 'ops',
    metricLabel: 'Modules Actioned'
  },
  checkpoint: {
    id: 'checkpoint',
    name: 'Time-Lock Seal',
    badge: 'CHRONO CAPSULE',
    description: 'Counter-rotating titanium chronometer rings lock shut around the snapshot core.',
    icon: 'checkpoints',
    metricUnit: '%',
    metricLabel: 'Snapshot Seal'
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

  if (
    icon === 'ram' ||
    icon === 'ram_trim' ||
    icon === 'memory' ||
    icon === 'optimizer' ||
    titleLower.includes('ram') ||
    titleLower.includes('working set')
  ) {
    return 'ram_trim';
  }
  if (icon === 'speedtest' || titleLower.includes('speedtest')) {
    return 'speedtest';
  }
  if (
    icon === 'dns' ||
    titleLower.includes('dns') ||
    titleLower.includes('doh') ||
    titleLower.includes('leak')
  ) {
    return 'dns';
  }
  if (icon === 'checkpoints' || icon === 'checkpoint' || titleLower.includes('restore') || titleLower.includes('rollback') || titleLower.includes('revert all')) {
    return 'checkpoint';
  }
  if (icon === 'debloaters' || icon === 'gaming' || titleLower.includes('gaming') || titleLower.includes('debloat')) {
    return 'gaming';
  }
  if (
    icon === 'updates' ||
    icon === 'winget' ||
    icon === 'apps' ||
    icon === 'uninstaller' ||
    icon === 'tools' ||
    icon === 'scheduler' ||
    titleLower.includes('winget') ||
    titleLower.includes('uninstall') ||
    titleLower.includes('leftover')
  ) {
    return 'apps';
  }
  if (icon === 'network' || icon === 'wifi' || titleLower.includes('network') || titleLower.includes('socket') || titleLower.includes('firewall')) {
    return 'network';
  }
  if (icon === 'browser' || titleLower.includes('browser')) {
    return 'browser';
  }
  if (
    icon === 'system' ||
    itemIds.includes('dism') ||
    titleLower.includes('dism') ||
    titleLower.includes('windows system') ||
    titleLower.includes('winsxs')
  ) {
    return 'dism';
  }
  if (icon === 'general' || icon === 'cleaner' || icon === 'shortcuts' || icon === 'largefiles' || mode === 'clean') {
    return 'clean';
  }

  return 'clean';
}
