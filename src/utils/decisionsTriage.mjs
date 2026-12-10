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
    model: 'gemini-decision-1',
    usage: rawResult.usage || null,
    answers: normalized
  };
}
