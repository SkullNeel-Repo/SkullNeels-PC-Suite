const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mod;

test.before(async () => {
  const url = pathToFileURL(path.join(__dirname, '..', 'src', 'utils', 'decisionsTriage.mjs')).href;
  mod = await import(url);
});

test('buildTriageQuestions creates valid noul, choice (with other), and lowest-first score rubric for every targetType', () => {
  for (const targetType of mod.ALLOWED_TRIAGE_TARGETS) {
    const q = mod.buildTriageQuestions(targetType);
    const validation = mod.validateQuestionsMap(q);
    assert.equal(validation.valid, true, `Expected valid questions for ${targetType}: ${validation.error}`);

    // Verify 3 noul gates + 1 choice + 1 score
    assert.equal(q.requires_immediate_action.type, 'noul');
    assert.equal(q.hardware_or_driver_fault.type, 'noul');
    assert.equal(q.safe_to_disable_or_defer.type, 'noul');
    assert.equal(q.recommended_route.type, 'choice');
    assert.ok(q.recommended_route.criteria.other, `Choice question for ${targetType} must include catch-all "other"`);
    assert.equal(q.severity_rubric.type, 'score');
    assert.equal(q.severity_rubric.criteria.length, 4);
    assert.match(q.severity_rubric.criteria[0], /Benign/i);
    assert.match(q.severity_rubric.criteria[3], /Critical/i);
  }
});

test('validateTriageRequest rejects empty or oversized input and normalizes valid payload', () => {
  const empty = mod.validateTriageRequest({ targetType: 'crash', diagnosticText: '   ' });
  assert.equal(empty.valid, false);

  const badType = mod.validateTriageRequest({ targetType: 'unknown_kind', diagnosticText: 'Kernel error 41' });
  assert.equal(badType.valid, false);

  const tooLong = mod.validateTriageRequest({ targetType: 'crash', diagnosticText: 'A'.repeat(12001) });
  assert.equal(tooLong.valid, false);

  const valid = mod.validateTriageRequest({
    targetType: 'startup',
    itemTitle: '  Updater.exe  ',
    diagnosticText: '  C:\\Program Files\\Vendor\\Updater.exe --silent  '
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.value.targetType, 'startup');
  assert.equal(valid.value.itemTitle, 'Updater.exe');
  assert.equal(valid.value.diagnosticText, 'C:\\Program Files\\Vendor\\Updater.exe --silent');
});

test('normalizeDecisionResponse handles calibrated noul, choice threshold routing, and score normalization', () => {
  const questions = mod.buildTriageQuestions('crash');
  const rawHighConf = {
    answers: {
      requires_immediate_action: { type: 'noul', noul: 0.91, confidence: 0.91 },
      hardware_or_driver_fault: { type: 'noul', noul: 0.88, confidence: 0.88 },
      safe_to_disable_or_defer: { type: 'noul', noul: 0.16, confidence: 0.84 },
      recommended_route: {
        type: 'choice',
        choice: 'driver_reinstall',
        confidence: 0.82,
        probabilities: {
          driver_reinstall: 0.82,
          hardware_thermal_check: 0.1,
          os_repair_dism: 0.05,
          safe_monitor: 0.02,
          other: 0.01
        }
      },
      severity_rubric: {
        type: 'score',
        score: 2.34,
        confidence: 0.86,
        probabilities: {
          '0': 0.01,
          '1': 0.09,
          '2': 0.62,
          '3': 0.28
        }
      }
    }
  };

  const normalized = mod.normalizeDecisionResponse(rawHighConf, questions);
  assert.equal(normalized.ok, true);
  assert.equal(normalized.answers.recommended_route.routedChoice, 'driver_reinstall');
  assert.equal(normalized.answers.severity_rubric.score, 2.34);
  assert.equal(normalized.answers.severity_rubric.maxScore, 3);
  assert.equal(normalized.answers.severity_rubric.normalized, 0.78);
  assert.equal(normalized.answers.requires_immediate_action.verdict, 'yes');
  assert.equal(normalized.answers.safe_to_disable_or_defer.verdict, 'no');

  // Below-threshold choice must route to manual_review
  const rawLowConf = {
    answers: {
      ...rawHighConf.answers,
      recommended_route: {
        type: 'choice',
        choice: 'driver_reinstall',
        confidence: 0.42,
        probabilities: { driver_reinstall: 0.42, other: 0.58 }
      }
    }
  };
  const lowNormalized = mod.normalizeDecisionResponse(rawLowConf, questions);
  assert.equal(lowNormalized.ok, true);
  assert.equal(lowNormalized.answers.recommended_route.routedChoice, 'manual_review');

  // Blocked or missing answers must fail cleanly with no fabricated fallback
  const blocked = mod.normalizeDecisionResponse({ prompt_feedback: { block_reason: 'SAFETY' } }, questions);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.blocked, true);
});
