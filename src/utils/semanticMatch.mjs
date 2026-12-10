export const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const MAX_SEARCH_QUERY_LENGTH = 2000;
export const MAX_IMAGE_BASE64_LENGTH = 7 * 1024 * 1024; // ~5.2 MB decoded

export const SUITE_KNOWLEDGE_CORPUS = [
  {
    id: 'crash-doctor',
    title: 'BSOD & Crash Doctor',
    category: 'Diagnostics',
    route: 'overview',
    subTab: null,
    description: 'Inspect Windows minidumps, VIDEO_TDR_FAILURE, WHEA hardware errors, Event Viewer critical crashes, and driver stop codes.',
    embedText: 'BSOD blue screen crash dump minidump stop code VIDEO_TDR_FAILURE nvlddmkm WHEA-Logger Event Viewer Kernel-Power 41 system freeze reboot driver crash'
  },
  {
    id: 'ram-working-set',
    title: 'Kernel RAM Working-Set Trim',
    category: 'Optimizer',
    route: 'optimizer',
    subTab: 'memory',
    description: 'Safely trims idle process working sets using user-mode quota APIs with automatic anti-cheat game holdoff.',
    embedText: 'RAM memory usage high memory leak slow computer trim flush working set free gigabytes low memory stutter paging'
  },
  {
    id: 'startup-manager',
    title: 'Windows Startup Manager',
    category: 'Optimizer',
    route: 'optimizer',
    subTab: 'startup',
    description: 'Audit HKCU/HKLM Run and StartupApproved entries with boot-impact scoring to speed up Windows sign-in.',
    embedText: 'slow boot startup programs launch on login Discord Steam Spotify OneDrive HKCU Run StartupApproved boot time delay'
  },
  {
    id: 'gaming-ultra-mode',
    title: 'Gaming Ultra Mode & Game Profiles',
    category: 'Gaming',
    route: 'optimizer',
    subTab: 'gaming',
    description: 'High-performance power plan tuning, CPU core unparking, frame-time stability monitoring, and anti-cheat safe game profiles.',
    embedText: 'FPS drops frame stutter gaming performance high performance power plan CPU cores unpark anti-cheat Vanguard EAC BattlEye frame time 1% low'
  },
  {
    id: 'disk-smart-health',
    title: 'NVMe / SSD SMART Wear & Thermal Health',
    category: 'Hardware Health',
    route: 'overview',
    subTab: null,
    description: 'Read-only WMI/CIM storage wear level, media error counters, and NVMe controller temperatures.',
    embedText: 'SSD NVMe hard drive failing SMART health wear percentage bad sectors disk temperature storage controller I/O error slow disk'
  },
  {
    id: 'storage-visualizer',
    title: 'Disk Space Sunburst & Large Files',
    category: 'Storage',
    route: 'storage',
    subTab: 'visualizer',
    description: 'Interactive folder sunburst treemap, multi-GB file finder, duplicate SHA-256 hunter, and broken shortcut cleaner.',
    embedText: 'disk full low disk space C drive out of storage large files ISO video captures duplicate files folder size treemap WizTree'
  },
  {
    id: 'windows-os-clean',
    title: 'Windows OS Clean & DISM / SFC Repair',
    category: 'Cleaner',
    route: 'cleaner',
    subTab: 'system',
    description: 'Clean Windows Update cache, Delivery Optimization, shader caches, and run Component Store DISM health checks.',
    embedText: 'corrupted Windows system files DISM SFC scannow Windows Update cache WinSxS shader cache DirectX temp files cleanup'
  },
  {
    id: 'browser-clean-ext',
    title: 'Browser Cache & Extension Permission Audit',
    category: 'Privacy & Apps',
    route: 'apps',
    subTab: 'extensions',
    description: 'Inspect Chrome, Edge, Brave, and Firefox extensions for Manifest V2 risks, proxy hijacking, and broad <all_urls> permissions.',
    embedText: 'browser slow Chrome Edge Brave Firefox malicious extension Manifest V2 proxy hijack adware popups privacy permissions cookies cache'
  },
  {
    id: 'dns-doh-shield',
    title: 'DNS Changer & Encrypted DoH Shield',
    category: 'Security & Network',
    route: 'security',
    subTab: 'dns',
    description: 'Switch between Cloudflare, Quad9, AdGuard, and NextDNS with DNS-over-HTTPS encryption and instant DHCP rollback.',
    embedText: 'DNS lookup failed website not loading slow browsing ad blocking NextDNS Cloudflare 1.1.1.1 Quad9 DNS over HTTPS DoH privacy'
  },
  {
    id: 'network-repair-sockets',
    title: 'Active Sockets, Firewall & Network Repair',
    category: 'Network',
    route: 'network',
    subTab: 'repair',
    description: 'Inspect live TCP/UDP connections per app, reset Winsock/TCP-IP stack, flush DNS cache, and restart network adapters.',
    embedText: 'no internet connection Wi-Fi disconnected Ethernet packet loss Winsock reset TCP IP flush DNS suspicious connection firewall block port'
  },
  {
    id: 'speedtest-bufferbloat',
    title: 'Speedtest & Bufferbloat Grade Diagnostics',
    category: 'Network',
    route: 'speedtest',
    subTab: null,
    description: 'Measure download/upload throughput, loaded latency jitter, packet loss, and A+ to F bufferbloat grading.',
    embedText: 'high ping lag spikes gaming latency bufferbloat jitter packet loss ISP bandwidth download upload speed test router'
  },
  {
    id: 'checkpoints-rollback',
    title: 'System Restore Points & Config Ledger Rollback',
    category: 'Recovery',
    route: 'security',
    subTab: 'checkpoints',
    description: 'Create Windows restore checkpoints and 1-click revert any optimizer, DNS, service, or debloater tweak from the audit ledger.',
    embedText: 'undo changes rollback tweak system restore point backup config revert settings recovery safe mode'
  },
  {
    id: 'hardware-studio-3d',
    title: 'Interactive 3D Hardware Rig Studio',
    category: 'Visualization',
    route: 'studio3d',
    subTab: null,
    description: 'Explore an exploded PBR 3D workstation rig model reflecting live CPU, GPU, and memory thermal telemetry.',
    embedText: '3D rig view hardware visualizer exploded motherboard GPU cooler thermal visualization workstation model'
  }
];

export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    const a = Number(vecA[i]);
    const b = Number(vecB[i]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  if (normA === 0 || normB === 0) return 0;
  const sim = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(-1, Math.min(1, sim));
}

export function rankCandidatesByEmbedding(queryVector, candidatesWithVectors, topK = 5) {
  if (!Array.isArray(queryVector) || queryVector.length === 0 || !Array.isArray(candidatesWithVectors)) {
    return [];
  }
  const scored = candidatesWithVectors.map((item) => {
    const similarity = cosineSimilarity(queryVector, item.embedding);
    const matchPercent = Math.round(Math.max(0, Math.min(1, similarity)) * 100);
    return {
      id: item.id,
      title: item.title,
      category: item.category,
      route: item.route,
      subTab: item.subTab ?? null,
      description: item.description,
      similarity: Number(similarity.toFixed(4)),
      matchPercent
    };
  });
  scored.sort((a, b) => (b.similarity !== a.similarity ? b.similarity - a.similarity : a.title.localeCompare(b.title)));
  return scored.slice(0, Math.max(1, Math.min(topK, scored.length)));
}

export function validateSemanticSearchRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Search payload must be a JSON object.' };
  }
  const query = typeof body.query === 'string' ? body.query.trim() : '';
  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const imageMimeType = typeof body.imageMimeType === 'string' ? body.imageMimeType.trim().toLowerCase() : '';
  const topKRaw = Number(body.topK);
  const topK = Number.isFinite(topKRaw) ? Math.max(1, Math.min(10, Math.floor(topKRaw))) : 5;

  if (!query && !imageBase64) {
    return { valid: false, error: 'Enter a diagnostic symptom or upload a screenshot to search.' };
  }
  if (query.length > MAX_SEARCH_QUERY_LENGTH) {
    return { valid: false, error: `Query exceeds maximum length of ${MAX_SEARCH_QUERY_LENGTH} characters.` };
  }
  if (imageBase64) {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(imageMimeType)) {
      return { valid: false, error: 'Image must be PNG, JPEG, or WebP.' };
    }
    if (imageBase64.length > MAX_IMAGE_BASE64_LENGTH) {
      return { valid: false, error: 'Uploaded screenshot exceeds the 5 MB size limit.' };
    }
    if (!/^[A-Za-z0-9+/=]+$/.test(imageBase64)) {
      return { valid: false, error: 'Uploaded image payload is not valid base64.' };
    }
  }

  return {
    valid: true,
    value: {
      query,
      imageBase64,
      imageMimeType,
      topK
    }
  };
}
