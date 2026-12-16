export const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const MAX_SEARCH_QUERY_LENGTH = 2000;
export const MAX_IMAGE_BASE64_LENGTH = 7 * 1024 * 1024; // ~5.2 MB decoded

export const SUITE_KNOWLEDGE_CORPUS = [
  {
    id: 'crash-doctor',
    title: 'BSOD & Crash Doctor',
    category: 'Diagnostics',
    route: 'overview',
    subTab: 'triage',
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
    route: 'gaming',
    subTab: 'ultra',
    description: 'High-performance power plan tuning, CPU core unparking, frame-time stability monitoring, and anti-cheat safe game profiles.',
    embedText: 'FPS drops frame stutter gaming performance high performance power plan CPU cores unpark anti-cheat Vanguard EAC BattlEye frame time 1% low'
  },
  {
    id: 'disk-smart-health',
    title: 'NVMe / SSD SMART Wear & Thermal Health',
    category: 'Hardware Health',
    route: 'smart',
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
    route: 'network',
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
    id: 'lan-device-scanner',
    title: 'LAN Wi-Fi Device Scanner',
    category: 'Network & Security',
    route: 'network',
    subTab: 'lan',
    description: 'Discover every phone, PC, smart TV, and router on your local Wi-Fi/LAN with IP, MAC address, vendor lookup, and ping latency.',
    embedText: 'who is on my wifi unknown device router network scan lan arp mac address intruder local network devices ip scan'
  },
  {
    id: 'startup-watchdog',
    title: 'Startup Watchdog & Persistence Guard',
    category: 'Optimizer & Security',
    route: 'optimizer',
    subTab: 'startup',
    description: 'Snapshot Windows startup entries and flag any newly added program sneaking into login persistence.',
    embedText: 'new startup app sneaking into boot watchdog startup alert persistence monitor registry run newly installed startup'
  },
  {
    id: 'battery-power-intelligence',
    title: 'Battery Health & Windows Power Plans',
    category: 'Hardware Health',
    route: 'overview',
    subTab: 'hardware',
    description: 'Inspect laptop battery wear %, full-charge vs design capacity, cycle counts, and switch Windows power plans in 1 click.',
    embedText: 'battery draining fast laptop battery wear capacity power plan balanced high performance ultimate performance powercfg ac power'
  },
  {
    id: 'quick-rig-benchmark',
    title: 'Quick Rig Benchmark (Before vs After)',
    category: 'Gaming & Performance',
    route: 'gaming',
    subTab: 'benchmark',
    description: 'Run a 10-second CPU, RAM bandwidth, and SSD read/write benchmark and compare before-vs-after optimization deltas.',
    embedText: 'benchmark pc speed test cpu score ram bandwidth ssd read write compare before after optimization performance gain'
  },
  {
    id: 'game-clips-manager',
    title: 'Game Clips & Captures Manager',
    category: 'Storage & Gaming',
    route: 'storage',
    subTab: 'captures',
    description: 'Find huge Xbox Game Bar, NVIDIA ShadowPlay, OBS Studio, and Steam recordings to preview, open, or reclaim gigabytes safely.',
    embedText: 'game clips recordings shadowplay xbox game bar obs videos huge captures mp4 mkv reclaim disk space screenshots'
  },
  {
    id: 'appstore-runtimes-drivers',
    title: 'AppStore, Drivers & 1-Click .NET / VC++ / DirectX Runtimes',
    category: 'Apps & Drivers',
    route: 'appstore',
    subTab: 'browse',
    description: 'Install curated browsers, gaming launchers, GPU/motherboard/RGB drivers (NVIDIA, AMD, Lian Li, OpenRGB, GCC), 1-click runtimes, updates, and uninstall leftovers.',
    embedText: 'appstore install apps drivers nvidia amd radeon motherboard lian li openrgb gcc dotnet .net vcredist visual c++ directx 11 12 steam valorant epic winrar 7zip uninstall update'
  }
];

const SYNONYM_GROUPS = [
  ['bsod', 'crash', 'blue', 'screen', 'bugcheck', 'minidump', 'freeze', 'reboot', 'restart', 'tdr', 'nvlddmkm', 'amdkmdag', 'driver', 'resetting'],
  ['fps', 'stutter', 'lag', 'frame', 'gaming', 'drop', 'drops', 'jitter', 'microstutter', 'gpu', 'vanguard', 'anticheat'],
  ['boot', 'startup', 'slow', 'login', 'background', 'apps', 'programs', 'launch', 'watchdog'],
  ['disk', 'space', 'storage', 'full', 'drive', 'gb', 'gigabytes', 'captures', 'clips', 'videos', 'shadowplay', 'obs', 'clean', 'junk'],
  ['ssd', 'nvme', 'hdd', 'smart', 'wear', 'temperature', 'temp', 'failing', 'sector', 'tbw', 'health'],
  ['ping', 'latency', 'internet', 'wifi', 'network', 'packet', 'loss', 'bufferbloat', 'speed', 'speedtest', 'router', 'lan', 'devices'],
  ['dns', 'doh', 'cloudflare', 'nextdns', 'quad9', 'adguard', 'website', 'browsing', 'ads'],
  ['ram', 'memory', 'leak', 'paging', 'flush', 'trim', 'working'],
  ['browser', 'chrome', 'edge', 'firefox', 'brave', 'extension', 'popup', 'redirect', 'adware', 'cookies', 'cache'],
  ['battery', 'laptop', 'drain', 'charge', 'power', 'plan', 'watt', 'wear'],
  ['benchmark', 'score', 'before', 'after', 'compare', 'cpu', 'bandwidth'],
  ['undo', 'revert', 'rollback', 'restore', 'backup', 'checkpoint'],
  ['windows', 'update', 'corrupt', 'dism', 'sfc', 'winsxs', 'shader']
];

function tokenizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2);
}

function expandTokens(tokens) {
  const weighted = new Map();
  for (const tok of tokens) {
    weighted.set(tok, (weighted.get(tok) || 0) + 1.0);
    for (const group of SYNONYM_GROUPS) {
      if (group.includes(tok)) {
        for (const syn of group) {
          if (syn !== tok) {
            weighted.set(syn, Math.max(weighted.get(syn) || 0, 0.45));
          }
        }
      }
    }
  }
  return weighted;
}

/**
 * 100% Free Offline Semantic & Screenshot Matcher (Zero API Key).
 * Uses weighted synonym-expanded cosine TF-IDF similarity over SUITE_KNOWLEDGE_CORPUS
 * plus local filename/context signal extraction for attached screenshots.
 */
export function rankLocalSemanticMatches({ query = '', imageName = '', imageBase64 = '', topK = 5 } = {}) {
  const safeTopK = Math.max(1, Math.min(10, Math.floor(Number(topK) || 5)));
  const cleanQuery = String(query || '').trim();
  const cleanImgName = String(imageName || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const combinedInput = [cleanQuery, cleanImgName].filter(Boolean).join(' ');

  const queryTokens = tokenizeText(combinedInput);
  const queryVec = expandTokens(queryTokens);

  // If only an anonymous screenshot without filename hints was attached, surface diagnostics/visual triage tools first
  const imageOnlyFallback = !cleanQuery && Boolean(imageBase64) && queryTokens.length === 0;

  // Build IDF across corpus
  const docCount = SUITE_KNOWLEDGE_CORPUS.length;
  const df = new Map();
  const docTokensList = SUITE_KNOWLEDGE_CORPUS.map((item) => {
    const titleToks = tokenizeText(item.title);
    const catToks = tokenizeText(item.category);
    const bodyToks = tokenizeText(`${item.description} ${item.embedText}`);
    const unique = new Set([...titleToks, ...catToks, ...bodyToks]);
    for (const t of unique) {
      df.set(t, (df.get(t) || 0) + 1);
    }
    return { item, titleToks, catToks, bodyToks };
  });

  const scored = docTokensList.map(({ item, titleToks, catToks, bodyToks }) => {
    if (imageOnlyFallback) {
      const visualBonus = ['crash-doctor', 'disk-smart-health', 'network-repair-sockets', 'browser-clean-ext', 'windows-os-clean'].indexOf(item.id);
      const sim = visualBonus >= 0 ? Number((0.86 - visualBonus * 0.08).toFixed(4)) : 0.35;
      return {
        id: item.id,
        title: item.title,
        category: item.category,
        route: item.route,
        subTab: item.subTab ?? null,
        description: item.description,
        similarity: sim,
        matchPercent: Math.round(sim * 100),
        matchedTerms: ['screenshot']
      };
    }

    const docVec = new Map();
    const addTerms = (arr, boost) => {
      for (const tok of arr) {
        const idf = Math.log(1 + docCount / (1 + (df.get(tok) || 1))) + 0.5;
        docVec.set(tok, (docVec.get(tok) || 0) + boost * idf);
      }
    };
    addTerms(titleToks, 2.2);
    addTerms(catToks, 1.4);
    addTerms(bodyToks, 1.0);

    let dot = 0;
    let normQ = 0;
    let normD = 0;
    const matchedTerms = [];

    for (const [term, qWeight] of queryVec.entries()) {
      const idf = Math.log(1 + docCount / (1 + (df.get(term) || 1))) + 0.5;
      const qw = qWeight * idf;
      normQ += qw * qw;
      const dw = docVec.get(term) || 0;
      if (dw > 0) {
        dot += qw * dw;
        if (qWeight >= 0.9 && !matchedTerms.includes(term)) matchedTerms.push(term);
      } else {
        // Substring match for partial words/stop codes (e.g. "0x116", "stutter")
        for (const [dTerm, dVal] of docVec.entries()) {
          if (term.length >= 4 && (dTerm.includes(term) || term.includes(dTerm))) {
            dot += qw * dVal * 0.65;
            if (qWeight >= 0.9 && !matchedTerms.includes(term)) matchedTerms.push(term);
            break;
          }
        }
      }
    }
    for (const dw of docVec.values()) {
      normD += dw * dw;
    }

    const rawCos = (normQ > 0 && normD > 0) ? (dot / (Math.sqrt(normQ) * Math.sqrt(normD))) : 0;
    // Calibrate into intuitive 0..0.98 confidence range
    const calibrated = Math.max(0.08, Math.min(0.98, Math.pow(Math.max(0, rawCos), 0.58) * 1.18));
    return {
      id: item.id,
      title: item.title,
      category: item.category,
      route: item.route,
      subTab: item.subTab ?? null,
      description: item.description,
      similarity: Number(calibrated.toFixed(4)),
      matchPercent: Math.round(calibrated * 100),
      matchedTerms: matchedTerms.slice(0, 5)
    };
  });

  scored.sort((a, b) => (b.similarity !== a.similarity ? b.similarity - a.similarity : a.title.localeCompare(b.title)));
  const mode = cleanQuery && imageBase64 ? 'local-multimodal' : imageBase64 ? 'local-screenshot' : 'local-semantic';

  return {
    ok: true,
    engine: 'local-offline',
    mode,
    dimensions: SUITE_KNOWLEDGE_CORPUS.length * 16,
    matches: scored.slice(0, safeTopK)
  };
}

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
  const imageName = typeof body.imageName === 'string' ? body.imageName.trim().slice(0, 180) : '';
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
      imageName,
      topK
    }
  };
}

