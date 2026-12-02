import { ShieldCheck, CheckCircle2, Flame, ShieldAlert } from 'lucide-react';

export function safeText(val, fallback = '') {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return fallback;
  const s = String(val).trim();
  return s === '[object Object]' ? fallback : s;
}

export function toArray(val) {
  if (!val) return [];
  const raw = Array.isArray(val) ? val : [val];
  return raw.map(v => safeText(v, '')).filter(Boolean);
}

export function formatEndpoint(addr, port) {
  const safeAddr = (addr && String(addr).trim() && addr !== '-') ? String(addr).trim() : '0.0.0.0';
  const safePort = (port !== undefined && port !== null && String(port).trim() !== '') ? String(port).trim() : '*';
  const bracketed = safeAddr.includes(':') && !safeAddr.startsWith('[') ? `[${safeAddr}]` : safeAddr;
  return `${bracketed}:${safePort}`;
}

const FALLBACK_MANDATORY = new Set([
  'system', 'idle', 'registry', 'memory compression', 'svchost', 'lsass',
  'csrss', 'services', 'wininit', 'smss', 'winlogon', 'dwm', 'explorer',
  'msmpeng', 'securityhealthservice', 'electron'
]);
const FALLBACK_USELESS = new Set([
  'diagtrack', 'compattelrunner', 'googleupdate', 'microsoftedgeupdate',
  'nvtelemetrycontainer', 'phoneexperiencehost', 'widgets', 'widgetservice',
  'adobegcclient', 'gamebar'
]);

export function normalizeConnClassification(conn, policy) {
  if (!conn || typeof conn !== 'object') conn = {};
  const rawPid = conn.pid ?? conn.PID ?? conn.OwningProcess;
  const numericPid = Number(rawPid) || 0;
  const procName = safeText(conn.processName, '') || safeText(conn.ProcessName, 'System');
  const procKey = procName.toLowerCase().replace(/\.exe$/i, '');
  const procPath = safeText(conn.processPath, '') || safeText(conn.ProcessPath, '');
  const pathKey = procPath.toLowerCase();

  const rawCat = safeText(conn.riskCategory, '');
  const trustedMatch = (policy?.trustedFalsePositives || []).some(t =>
    (t.processPath && pathKey && t.processPath.toLowerCase() === pathKey) ||
    (!pathKey && t.processName && t.processName.toLowerCase().replace(/\.exe$/i, '') === procKey)
  );
  const blockedMatch = (policy?.blocked || []).some(b =>
    (b.processPath && pathKey && b.processPath.toLowerCase() === pathKey) ||
    (!pathKey && b.processName && b.processName.toLowerCase().replace(/\.exe$/i, '') === procKey)
  );

  let riskCategory = ['mandatory', 'needed', 'useless', 'malicious'].includes(rawCat) ? rawCat : '';
  if (!riskCategory) {
    if (blockedMatch) riskCategory = 'malicious';
    else if (trustedMatch) riskCategory = 'needed';
    else if (numericPid <= 4 || FALLBACK_MANDATORY.has(procKey)) riskCategory = 'mandatory';
    else if (FALLBACK_USELESS.has(procKey)) riskCategory = 'useless';
    else riskCategory = 'needed';
  }

  const labelMap = {
    mandatory: 'MANDATORILY REQUIRED',
    needed: 'NEEDED',
    useless: 'USELESS',
    malicious: blockedMatch || conn.isBlocked ? 'BLOCKED / HARMFUL' : 'HARMFUL / SUSPICIOUS'
  };
  const recMap = {
    mandatory: 'DO NOT TERMINATE',
    needed: 'KEEP RUNNING',
    useless: 'SAFE TO TERMINATE',
    malicious: blockedMatch || conn.isBlocked ? 'RE-ENABLE IF FALSE POSITIVE' : 'TERMINATE & BLOCK'
  };
  const defaultReasonMap = {
    mandatory: 'Core Windows kernel/network or essential security process.',
    needed: 'Active user application or verified software.',
    useless: 'Background telemetry, updater, or non-essential helper.',
    malicious: 'High-risk behavior, untrusted staging path, or dangerous outbound port detected.'
  };

  return {
    riskCategory,
    classificationLabel: safeText(conn.classificationLabel, labelMap[riskCategory]),
    recommendedAction: safeText(conn.recommendedAction, recMap[riskCategory]),
    classificationReason: safeText(conn.classificationReason, defaultReasonMap[riskCategory]),
    signerStatus: safeText(conn.signerStatus, ''),
    signerName: safeText(conn.signerName, '') || safeText(conn.company, ''),
    description: safeText(conn.description, ''),
    isCoreProtected: typeof conn.isCoreProtected === 'boolean' ? conn.isCoreProtected : (riskCategory === 'mandatory' || numericPid <= 4),
    isBlocked: Boolean(conn.isBlocked || blockedMatch),
    isFalsePositiveTrusted: Boolean(conn.isFalsePositiveTrusted || trustedMatch)
  };
}

export const TIER_STYLES = {
  mandatory: {
    card: 'bg-[#09111b] border border-[#1b2e42] border-l-4 border-l-cyan-400',
    dot: 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]',
    badge: 'bg-cyan-950/80 text-cyan-300 border border-cyan-500/45',
    verdict: 'text-cyan-300 bg-cyan-950/40 border-cyan-500/30',
    icon: ShieldCheck
  },
  needed: {
    card: 'bg-[#091311] border border-[#173028] border-l-4 border-l-emerald-400',
    dot: 'bg-emerald-400 shadow-[0_0_8px_#10b981]',
    badge: 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/45',
    verdict: 'text-emerald-300 bg-emerald-950/40 border-emerald-500/30',
    icon: CheckCircle2
  },
  useless: {
    card: 'bg-[#14100a] border border-[#382914] border-l-4 border-l-amber-400',
    dot: 'bg-amber-400 shadow-[0_0_8px_#f59e0b]',
    badge: 'bg-amber-950/80 text-amber-300 border border-amber-500/45',
    verdict: 'text-amber-300 bg-amber-950/40 border-amber-500/30',
    icon: Flame
  },
  malicious: {
    card: 'bg-[#190a10] border border-rose-500/45 border-l-4 border-l-rose-500 shadow-[0_0_16px_rgba(244,63,94,0.12)]',
    dot: 'bg-rose-500 shadow-[0_0_10px_#f43f5e] animate-pulse',
    badge: 'bg-rose-950/90 text-rose-200 border border-rose-500/70',
    verdict: 'text-rose-200 bg-rose-950/60 border-rose-500/50',
    icon: ShieldAlert
  }
};
