/**
 * Pure DNS preset & server matching helpers.
 * Accurately detects pre-set OS DNS resolvers (including IPv4-only assignments like 1.1.1.1
 * when applyIpv6 is toggled on, IPv6-only assignments, DoH template matches, or explicit preset IDs).
 */

export function normalizeDnsIpList(list) {
  const arr = Array.isArray(list) ? list : (typeof list === 'string' && list.trim() ? [list] : []);
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    const clean = String(item || '').trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/**
 * Evaluates whether a DNS preset or benchmark server matches the adapter's current OS DNS state.
 *
 * Returns `{ matched: boolean, scope: 'full' | 'ipv4-only' | 'ipv6-only' | 'doh' | 'none' }`.
 */
export function matchDnsPresetToAdapter(preset, currentDns, options = {}) {
  if (!preset || typeof preset !== 'object') {
    return { matched: false, scope: 'none' };
  }

  const activeIpv4 = normalizeDnsIpList(options.activeIpv4 ?? currentDns?.ipv4);
  const activeIpv6 = normalizeDnsIpList(options.activeIpv6 ?? currentDns?.ipv6);
  const activeDoh = String(currentDns?.dohTemplate || '').trim().toLowerCase();
  const activePresetId = String(currentDns?.currentPreset || '').trim().toLowerCase();

  const presetId = String(preset.id || '').trim().toLowerCase();
  const presetIpv4 = normalizeDnsIpList(preset.ipv4?.length ? preset.ipv4 : (preset.host ? [preset.host] : []));
  const presetIpv6 = normalizeDnsIpList(preset.ipv6);
  const presetDoh = String(preset.doh || '').trim().toLowerCase();

  const ipv4Matched = presetIpv4.length > 0 && presetIpv4.some((ip) => activeIpv4.includes(ip));
  const ipv6Matched = presetIpv6.length > 0 && presetIpv6.some((ip) => activeIpv6.includes(ip));
  const dohMatched = Boolean(presetDoh && activeDoh && presetDoh === activeDoh);
  const idMatched = Boolean(presetId && activePresetId && presetId === activePresetId);

  if (ipv4Matched && ipv6Matched) {
    return { matched: true, scope: 'full' };
  }
  if (ipv4Matched) {
    // If the adapter has NO IPv6 DNS servers configured, or only IPv4 matches (e.g. user manually set 1.1.1.1 in Windows),
    // treat the preset as active while indicating IPv4-only scope when IPv6 is unconfigured or different.
    return { matched: true, scope: activeIpv6.length === 0 ? 'ipv4-only' : (presetIpv6.length === 0 ? 'full' : 'ipv4-only') };
  }
  if (ipv6Matched) {
    return { matched: true, scope: 'ipv6-only' };
  }
  if (dohMatched || idMatched) {
    return { matched: true, scope: 'doh' };
  }
  return { matched: false, scope: 'none' };
}

export function doesDnsPresetMatchAdapter(preset, currentDns, options = {}) {
  return matchDnsPresetToAdapter(preset, currentDns, options).matched;
}

export function detectActiveDnsPreset(presets = {}, customProfiles = [], currentDns = null) {
  if (!currentDns) return null;

  for (const prof of (Array.isArray(customProfiles) ? customProfiles : [])) {
    const res = matchDnsPresetToAdapter(prof, currentDns);
    if (res.matched) {
      return { kind: 'custom', preset: prof, scope: res.scope };
    }
  }

  const presetList = Array.isArray(presets) ? presets : Object.values(presets || {});
  for (const preset of presetList) {
    const res = matchDnsPresetToAdapter(preset, currentDns);
    if (res.matched) {
      return { kind: 'preset', preset, scope: res.scope };
    }
  }

  return null;
}
