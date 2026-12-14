export const ALLOWED_TRIAGE_TARGETS = ['crash', 'startup', 'extension', 'custom'];

export const QUESTION_KEY_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

export const MAX_DIAGNOSTIC_TEXT_LENGTH = 12000;
export const MAX_TITLE_LENGTH = 200;

export const TRIAGE_PRESETS = [
  {
    id: 'crash-tdr-gpu',
    targetType: 'crash',
    itemTitle: 'VIDEO_TDR_FAILURE (0x00000116) — nvlddmkm.sys',
    diagnosticText:
      'BugCheck 0x00000116 (VIDEO_TDR_FAILURE) in nvlddmkm.sys after 42 minutes of 3D gameplay. Event ID 4101 Display driver nvlddmkm stopped responding and has successfully recovered. GPU hotspot reached 92C, PCIe link Gen4 x16, driver version 566.36.'
  },
  {
    id: 'startup-discord-high',
    targetType: 'startup',
    itemTitle: 'Discord Update.exe (HKCU\\Run — High Boot Impact)',
    diagnosticText:
      'Startup entry: Discord (C:\\Users\\Public\\AppData\\Local\\Discord\\Update.exe --processStart Discord.exe). Location: HKCU\\Run. BootImpact: High. Launches Electron desktop client and background voice modules on every Windows sign-in.'
  },
  {
    id: 'ext-mv2-proxy',
    targetType: 'extension',
    itemTitle: 'Legacy Proxy Switcher v2.1.4 (Chrome MV2)',
    diagnosticText:
      'Browser extension: Legacy Proxy Switcher (Manifest V2, Chrome Default profile). Flagged permissions: proxy, <all_urls>, webRequest, storage. Unknown publisher, not updated in 18 months.'
  },
  {
    id: 'custom-whea-nvme',
    targetType: 'custom',
    itemTitle: 'WHEA-Logger Event ID 17 — PCI Express Root Port',
    diagnosticText:
      'A corrected hardware error has occurred. Component: PCI Express Root Port. Error Source: Advanced Error Reporting (PCI Express). Primary Device Name: PCI\\VEN_8086&DEV_7A38. NVMe drive SMART shows 2% wear, 48C temp, 14 media error log entries.'
  }
];

export const SEVERITY_RUBRIC_LEVELS = [
  'Benign / Informational: Normal background behavior or cosmetic notice with no performance, stability, or security risk.',
  'Minor / Optional Optimization: Low-impact startup overhead or non-critical warning that can be tuned safely at convenience.',
  'High Impact / Degraded Stability: Noticeable system slowdown, repeated driver resets, or elevated privacy/permission exposure requiring targeted remediation.',
  'Critical / Immediate Attention: Active crash loop, hardware/NVMe failure indicator, or high-risk permission/security exposure needing prompt action.'
];

export function buildTriageQuestions(targetType = 'custom') {
  const safeTarget = ALLOWED_TRIAGE_TARGETS.includes(targetType) ? targetType : 'custom';

  const routeCriteriaByTarget = {
    crash: {
      driver_reinstall: 'Display, audio, or kernel driver reset/bugcheck best fixed by clean driver reinstall or rollback.',
      hardware_thermal_check: 'Thermal throttling, WHEA PCIe/memory error, or SMART media failure indicating hardware or cooling diagnostics.',
      os_repair_dism: 'Windows system file corruption, update failure, or OS component fault needing SFC/DISM repair.',
      safe_monitor: 'Isolated transient warning with no recurring instability; keep monitoring.',
      other: 'Issue falls outside standard driver, hardware, OS repair, or monitor tracks.'
    },
    startup: {
      disable_startup: 'Non-essential launcher, updater, or chat app that slows boot and is safe to disable from Windows sign-in.',
      delay_or_keep: 'Useful background utility or peripheral companion app better kept enabled or delayed.',
      investigate_security: 'Unrecognized path, suspicious script, or unexpected persistence entry requiring security verification.',
      other: 'Startup entry does not fit standard disable, keep, or security investigation routes.'
    },
    extension: {
      remove_extension: 'Manifest V2 legacy extension or broad proxy/<all_urls> permissions presenting high privacy or security risk.',
      audit_permissions: 'Moderately privileged extension (e.g. content blocker) where site access should be restricted to specific hosts.',
      keep_trusted: 'Minimal-permission utility extension with low risk and normal behavior.',
      other: 'Extension requires manual review outside these categories.'
    },
    custom: {
      driver_or_os_repair: 'Software, driver, or Windows component issue addressable via driver update or SFC/DISM repair.',
      hardware_check: 'Physical storage, thermal, power, or PCIe/memory hardware warning needing hardware diagnostics.',
      optimize_or_disable: 'Startup overhead, bloated service, or optional tuning item safe to disable or optimize.',
      security_review: 'Elevated permission, suspicious network socket, or policy risk requiring security inspection.',
      other: 'Diagnostic report does not match the primary remediation tracks.'
    }
  };

  return {
    requires_immediate_action: {
      type: 'noul',
      instructions:
        'Does this Windows PC diagnostic item require prompt user remediation rather than passive monitoring?',
      criteria: {
        true_description: 'Active crash, hardware/SMART error, severe driver fault, or high-risk security/permission exposure.',
        false_description: 'Normal background service, optional performance tweak, or benign informational telemetry.'
      }
    },
    hardware_or_driver_fault: {
      type: 'noul',
      instructions:
        'Does this diagnostic report point to an underlying hardware, thermal, storage, or device driver fault?',
      criteria: {
        true_description: 'Mentions BSOD/bugcheck, TDR reset, WHEA PCIe/CPU error, SMART errors, thermal throttling, or faulty driver.',
        false_description: 'Purely user-space startup clutter, browser extension permissions, or normal software configuration.'
      }
    },
    safe_to_disable_or_defer: {
      type: 'noul',
      instructions:
        'Can this item be safely disabled, removed, or deferred without breaking core Windows OS boot or security?',
      criteria: {
        true_description: 'Optional user app startup, third-party browser extension, or non-critical background launcher.',
        false_description: 'Core Windows kernel component, critical hardware failure, or required system driver.'
      }
    },
    recommended_route: {
      type: 'choice',
      instructions: `Select the single best next remediation track for this ${safeTarget} diagnostic report.`,
      criteria: routeCriteriaByTarget[safeTarget]
    },
    severity_rubric: {
      type: 'score',
      instructions: 'Rate the overall operational severity and urgency of this Windows diagnostic report from lowest (0) to highest (3).',
      criteria: SEVERITY_RUBRIC_LEVELS
    }
  };
}

export function validateQuestionsMap(questions) {
  if (!questions || typeof questions !== 'object' || Array.isArray(questions)) {
    return { valid: false, error: 'Questions must be a non-empty object.' };
  }
  const entries = Object.entries(questions);
  if (entries.length < 1 || entries.length > 1000) {
    return { valid: false, error: 'Questions must contain between 1 and 1,000 entries.' };
  }
  for (const [key, q] of entries) {
    if (!QUESTION_KEY_REGEX.test(key)) {
      return { valid: false, error: `Invalid question key "${key}". Must match [A-Za-z0-9_-]{1,64}.` };
    }
    if (!q || typeof q !== 'object' || typeof q.instructions !== 'string' || !q.instructions.trim()) {
      return { valid: false, error: `Question "${key}" requires non-empty text instructions.` };
    }
    if (q.type === 'choice') {
      const optKeys = q.criteria && typeof q.criteria === 'object' ? Object.keys(q.criteria) : [];
      if (optKeys.length < 2 || optKeys.length > 255) {
        return { valid: false, error: `Choice question "${key}" requires 2 to 255 criteria options.` };
      }
    } else if (q.type === 'score') {
      if (!Array.isArray(q.criteria) || q.criteria.length < 2 || q.criteria.length > 255) {
        return { valid: false, error: `Score question "${key}" requires 2 to 255 rubric criteria levels.` };
      }
    } else if (q.type !== 'noul') {
      return { valid: false, error: `Unsupported question type "${q.type}" for "${key}".` };
    }
  }
  return { valid: true };
}

export function validateTriageRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Request payload must be a JSON object.' };
  }
  const targetType = typeof body.targetType === 'string' ? body.targetType.trim().toLowerCase() : 'custom';
  if (!ALLOWED_TRIAGE_TARGETS.includes(targetType)) {
    return { valid: false, error: `Invalid targetType. Allowed values: ${ALLOWED_TRIAGE_TARGETS.join(', ')}.` };
  }
  const diagnosticText = typeof body.diagnosticText === 'string' ? body.diagnosticText.trim() : '';
  if (!diagnosticText) {
    return { valid: false, error: 'Diagnostic text cannot be empty.' };
  }
  if (diagnosticText.length > MAX_DIAGNOSTIC_TEXT_LENGTH) {
    return { valid: false, error: `Diagnostic text exceeds maximum length of ${MAX_DIAGNOSTIC_TEXT_LENGTH} characters.` };
  }
  const itemTitle = typeof body.itemTitle === 'string'
    ? body.itemTitle.trim().slice(0, MAX_TITLE_LENGTH)
    : 'Custom Diagnostic Item';

  return {
    valid: true,
    value: {
      targetType,
      itemTitle: itemTitle || 'Custom Diagnostic Item',
      diagnosticText
    }
  };
}

export function normalizeDecisionResponse(rawResult, questions, confidenceThreshold = 0.65) {
  if (!rawResult || typeof rawResult !== 'object') {
    return { ok: false, error: 'Empty response returned by Decisions API.' };
  }

  if (!rawResult.answers || typeof rawResult.answers !== 'object') {
    const feedback = rawResult.prompt_feedback || rawResult.promptFeedback || null;
    return {
      ok: false,
      blocked: Boolean(feedback),
      promptFeedback: feedback,
      error: feedback
        ? `Decisions API blocked or omitted answers (${feedback.block_reason || feedback.blockReason || 'safety_filter'}).`
        : 'Decisions API did not return answers.'
    };
  }

  const normalized = {};
  for (const [key, q] of Object.entries(questions)) {
    const ans = rawResult.answers[key];
    if (!ans || typeof ans !== 'object') continue;

    if (ans.type === 'noul' && typeof ans.noul === 'number') {
      const confidence = typeof ans.confidence === 'number'
        ? ans.confidence
        : Math.max(ans.noul, 1 - ans.noul);
      normalized[key] = {
        type: 'noul',
        noul: Number(ans.noul.toFixed(4)),
        confidence: Number(confidence.toFixed(4)),
        verdict: ans.noul >= 0.5 ? 'yes' : 'no',
        highConfidence: confidence >= confidenceThreshold
      };
    } else if (ans.type === 'choice' && typeof ans.choice === 'string') {
      const probs = ans.probabilities && typeof ans.probabilities === 'object' ? ans.probabilities : {};
      const sortedOptions = Object.entries(probs)
        .filter(([, p]) => typeof p === 'number')
        .sort(([aKey, aProb], [bKey, bProb]) => (bProb !== aProb ? bProb - aProb : aKey.localeCompare(bKey)))
        .map(([option, probability]) => ({
          option,
          probability: Number(probability.toFixed(4)),
          description: q.criteria?.[option] || ''
        }));
      const confidence = typeof ans.confidence === 'number'
        ? ans.confidence
        : (sortedOptions[0]?.probability ?? 0);
      normalized[key] = {
        type: 'choice',
        choice: ans.choice,
        routedChoice: confidence >= confidenceThreshold ? ans.choice : 'manual_review',
        confidence: Number(confidence.toFixed(4)),
        probabilities: probs,
        sortedOptions
      };
    } else if (ans.type === 'score' && typeof ans.score === 'number') {
      const maxScore = Math.max(1, (Array.isArray(q.criteria) ? q.criteria.length : 2) - 1);
      const probs = ans.probabilities && typeof ans.probabilities === 'object' ? ans.probabilities : {};
      const legend = ans.legend && typeof ans.legend === 'object' ? ans.legend : {};
      const rankedLevels = Object.entries(probs)
        .filter(([, p]) => typeof p === 'number')
        .sort(([, a], [, b]) => b - a);
      const topLevelKey = rankedLevels[0]?.[0] ?? String(Math.round(ans.score));
      const topLevelIndex = Number(topLevelKey);
      const topLevelLabel = legend[topLevelKey] || q.criteria?.[topLevelIndex] || `Level ${topLevelKey}`;
      const confidence = typeof ans.confidence === 'number' ? ans.confidence : (rankedLevels[0]?.[1] ?? 0);
      normalized[key] = {
        type: 'score',
        score: Number(ans.score.toFixed(4)),
        maxScore,
        normalized: Number((ans.score / maxScore).toFixed(4)),
        topLevelIndex,
        topLevelLabel,
        confidence: Number(confidence.toFixed(4)),
        legend,
        probabilities: probs
      };
    }
  }

  return {
    ok: true,
    model: rawResult.model || 'local-triage-engine',
    usage: rawResult.usage || null,
    answers: normalized
  };
}

function clampProb(v, min = 0.03, max = 0.98) {
  return Math.max(min, Math.min(max, v));
}

function normalizeProbMap(rawMap) {
  const entries = Object.entries(rawMap);
  const total = entries.reduce((acc, [, v]) => acc + Math.max(0.01, Number(v) || 0.01), 0);
  const out = {};
  for (const [k, v] of entries) {
    out[k] = Number((Math.max(0.01, Number(v) || 0.01) / total).toFixed(4));
  }
  return out;
}

/**
 * 100% Free, Offline, Zero-API-Key Calibrated Diagnostic Triage & Rubric Scorer.
 * Evaluates Windows BSOD stop codes, Event Viewer logs, startup commands,
 * browser extension manifests, and hardware telemetry locally in <1ms.
 */
export function evaluateLocalTriage(payload, confidenceThreshold = 0.65) {
  const validation = validateTriageRequest(payload);
  if (!validation.valid || !validation.value) {
    return { ok: false, error: validation.error || 'Invalid diagnostic payload.' };
  }

  const { targetType, itemTitle, diagnosticText } = validation.value;
  const questions = buildTriageQuestions(targetType);
  const text = `${itemTitle}\n${diagnosticText}`;
  const lower = text.toLowerCase();
  const findings = [];

  // Signal detectors
  const hasGpuDriver = /\b(nvlddmkm|amdkmdag|atikmpag|igdkmd|dxgkrnl|video_tdr_failure|0x0*116|event\s*id\s*4101|display driver|gpu driver|tdr)\b/i.test(text);
  const hasHardwareErr = /\b(whea|0x0*124|whea_uncorrectable_error|pci\s*express|aer|smart|media\s*error|bad\s*sector|nvme.*error|ecc|memory_management|0x0*1a|thermal\s*throttl|hotspot|overheat)\b/i.test(text);
  const tempMatch = text.match(/(\d{2,3})\s*°?\s*c\b/i);
  const highTemp = tempMatch ? Number(tempMatch[1]) >= 85 : false;
  if (highTemp) findings.push(`Elevated thermal reading detected (${tempMatch[1]}°C) — inspect cooling/airflow and thermal paste.`);

  const hasBsod = /\b(bsod|bugcheck|stop\s*code|minidump|0x0*(116|133|124|9f|1e|50|3b|7e|d1|ef|1a)|dpc_watchdog|driver_power_state|irql_not_less_or_equal|critical_process_died|kernel-power\s*41|ntoskrnl)\b/i.test(text);
  const hasOsCorruption = /\b(sfc|dism|winsxs|cbs\.log|corrupt|0x8007|0x800f|windows\s*update\s*fail|system\s*file|ntfs|chkdsk|volmgr|critical_process_died|0x0*ef)\b/i.test(text);
  const hasSuspiciousPath = /\b(%temp%|\\temp\\|\\appdata\\roaming\\.*\.vbs|powershell\s+.*-enc|wscript|cscript|mshta|regsvr32|rundll32.*http|unsigned|unknown\s*publisher|miner|trojan|hijack)\b/i.test(text);
  const hasCommonStartupApp = /\b(discord|steam|epic|spotify|onedrive|teams|skype|adobe|updater|update\.exe|helper|launcher|electron|bootimpact:\s*high|hkcu\\run|hklm\\run)\b/i.test(text);
  const hasEssentialStartup = /\b(windows\s*security|securityhealth|realtek|intel\s*graphics|nvidia\s*container|audio\s*service|synaptics|antivirus|defender)\b/i.test(text);
  const hasHighRiskExt = /\b(manifest\s*v2|mv2|<all_urls>|webrequest|proxy|debugger|nativemessaging|cookies|not\s*updated|unknown\s*publisher)\b/i.test(text);
  const hasModerateExt = /\b(content\s*blocker|adblock|ublock|tabs|storage|activeTab|scripting)\b/i.test(text);
  const hasNetworkSecurity = /\b(suspicious\s*connection|outbound|firewall|port\s*scan|reverse\s*shell|c2|beacon|dns\s*hijack|proxy)\b/i.test(text);

  if (hasGpuDriver) findings.push('Display driver timeout / TDR reset signature detected (e.g. 0x116 / Event ID 4101 / nvlddmkm). Clean DDU reinstall or driver rollback recommended.');
  if (hasHardwareErr) findings.push('Hardware/WHEA/SMART reliability indicator present — verify NVMe health, PCIe seating, RAM stability (XMP/EXPO), and cooling.');
  if (hasOsCorruption) findings.push('Windows system component or update integrity indicators found — run DISM Component Cleanup & SFC verification.');
  if (hasSuspiciousPath) findings.push('Elevated persistence/script or untrusted publisher signal detected — audit binary path and active sockets.');
  if (targetType === 'startup' && hasCommonStartupApp) findings.push('High-impact user-space startup launcher detected — safe to disable or delay to accelerate Windows sign-in.');
  if (targetType === 'extension' && hasHighRiskExt) findings.push('Legacy Manifest V2 or broad traffic-intercept permissions (proxy / <all_urls> / webRequest) flagged.');

  // 1. Compute Yes/No (noul) probabilities
  let pImmediate = 0.28;
  let pHardware = 0.15;
  let pSafeDisable = 0.25;

  if (hasBsod) { pImmediate += 0.56; pHardware += 0.62; pSafeDisable -= 0.15; }
  if (hasGpuDriver) { pImmediate += 0.45; pHardware += 0.72; pSafeDisable -= 0.14; }
  if (hasHardwareErr || highTemp) { pImmediate += 0.52; pHardware += 0.76; pSafeDisable -= 0.16; }
  if (hasOsCorruption) { pImmediate += 0.46; pHardware += 0.22; pSafeDisable -= 0.12; }
  if (hasSuspiciousPath || hasNetworkSecurity) { pImmediate += 0.54; pSafeDisable += 0.35; }

  if (targetType === 'startup') {
    if (hasSuspiciousPath) {
      pImmediate = 0.89;
      pHardware = 0.08;
      pSafeDisable = 0.91;
    } else if (hasCommonStartupApp && !hasEssentialStartup) {
      pImmediate = 0.34;
      pHardware = 0.06;
      pSafeDisable = 0.93;
    } else if (hasEssentialStartup) {
      pImmediate = 0.14;
      pHardware = 0.12;
      pSafeDisable = 0.22;
    } else {
      pImmediate = 0.36;
      pHardware = 0.09;
      pSafeDisable = 0.76;
    }
  } else if (targetType === 'extension') {
    if (hasHighRiskExt) {
      pImmediate = 0.87;
      pHardware = 0.05;
      pSafeDisable = 0.95;
    } else if (hasModerateExt) {
      pImmediate = 0.42;
      pHardware = 0.05;
      pSafeDisable = 0.84;
    } else {
      pImmediate = 0.22;
      pHardware = 0.05;
      pSafeDisable = 0.78;
    }
  }

  pImmediate = clampProb(pImmediate);
  pHardware = clampProb(pHardware);
  pSafeDisable = clampProb(pSafeDisable);

  // 2. Compute route probabilities per targetType
  let routeWeights = {};
  if (targetType === 'crash') {
    routeWeights = {
      driver_reinstall: hasGpuDriver ? 0.96 : hasBsod ? 0.34 : 0.08,
      hardware_thermal_check: (hasHardwareErr || highTemp) ? (hasGpuDriver ? 0.18 : 0.92) : 0.06,
      os_repair_dism: hasOsCorruption ? 0.90 : 0.05,
      safe_monitor: (!hasBsod && !hasGpuDriver && !hasHardwareErr && !hasOsCorruption) ? 0.86 : 0.03,
      other: 0.02
    };
  } else if (targetType === 'startup') {
    routeWeights = {
      disable_startup: (hasCommonStartupApp && !hasEssentialStartup) ? 0.82 : hasEssentialStartup ? 0.12 : 0.48,
      delay_or_keep: hasEssentialStartup ? 0.78 : hasCommonStartupApp ? 0.14 : 0.32,
      investigate_security: hasSuspiciousPath ? 0.86 : 0.05,
      other: 0.03
    };
  } else if (targetType === 'extension') {
    routeWeights = {
      remove_extension: hasHighRiskExt ? 0.86 : 0.10,
      audit_permissions: hasModerateExt ? (hasHighRiskExt ? 0.12 : 0.74) : 0.14,
      keep_trusted: (!hasHighRiskExt && !hasModerateExt) ? 0.76 : 0.05,
      other: 0.03
    };
  } else {
    routeWeights = {
      driver_or_os_repair: (hasGpuDriver || hasOsCorruption || hasBsod) ? 0.74 : 0.12,
      hardware_check: (hasHardwareErr || highTemp) ? 0.82 : 0.14,
      optimize_or_disable: hasCommonStartupApp ? 0.72 : 0.12,
      security_review: (hasSuspiciousPath || hasNetworkSecurity || hasHighRiskExt) ? 0.80 : 0.08,
      other: 0.05
    };
  }

  const routeProbs = normalizeProbMap(routeWeights);
  const topRoute = Object.entries(routeProbs).sort((a, b) => b[1] - a[1])[0]?.[0] || 'other';

  // 3. Compute severity rubric (0..3)
  let severityLevel = 1;
  if ((hasHardwareErr && (lower.includes('error') || lower.includes('fail'))) || (hasBsod && (hasGpuDriver || hasHardwareErr)) || hasSuspiciousPath) {
    severityLevel = 3;
  } else if (hasBsod || hasGpuDriver || hasHighRiskExt || hasOsCorruption || highTemp) {
    severityLevel = 2;
  } else if (hasCommonStartupApp || hasModerateExt) {
    severityLevel = 1;
  } else {
    severityLevel = 0;
  }

  const sevWeights = { '0': 0.04, '1': 0.08, '2': 0.08, '3': 0.04 };
  sevWeights[String(severityLevel)] = 0.78;
  if (severityLevel > 0) sevWeights[String(severityLevel - 1)] = 0.14;
  if (severityLevel < 3) sevWeights[String(severityLevel + 1)] = 0.12;
  const sevProbs = normalizeProbMap(sevWeights);
  const expectedScore = Object.entries(sevProbs).reduce((acc, [lvl, p]) => acc + Number(lvl) * p, 0);

  const legend = {};
  SEVERITY_RUBRIC_LEVELS.forEach((desc, idx) => {
    legend[String(idx)] = desc;
  });

  if (findings.length === 0) {
    findings.push('No critical crash or hardware failure signature found; safe to apply standard preventive checks or passive monitoring.');
  }

  const rawResult = {
    model: 'local-offline-triage-v2',
    usage: { mode: '100% offline local engine', apiKeyRequired: false },
    answers: {
      requires_immediate_action: {
        type: 'noul',
        noul: pImmediate,
        confidence: Math.max(pImmediate, 1 - pImmediate)
      },
      hardware_or_driver_fault: {
        type: 'noul',
        noul: pHardware,
        confidence: Math.max(pHardware, 1 - pHardware)
      },
      safe_to_disable_or_defer: {
        type: 'noul',
        noul: pSafeDisable,
        confidence: Math.max(pSafeDisable, 1 - pSafeDisable)
      },
      recommended_route: {
        type: 'choice',
        choice: topRoute,
        confidence: routeProbs[topRoute] || 0.7,
        probabilities: routeProbs
      },
      severity_rubric: {
        type: 'score',
        score: expectedScore,
        confidence: sevProbs[String(severityLevel)] || 0.75,
        probabilities: sevProbs,
        legend
      }
    }
  };

  const normalized = normalizeDecisionResponse(rawResult, questions, confidenceThreshold);
  return {
    ...normalized,
    targetType,
    itemTitle,
    engine: 'local-offline',
    findings
  };
}

