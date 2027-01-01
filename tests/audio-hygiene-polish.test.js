'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('summarizeMicChecks computes optimal/attention/advisory counts and GPU progress scale accurately', async () => {
  const { summarizeMicChecks } = await import('../src/utils/audioHygieneHelpers.mjs');

  const empty = summarizeMicChecks([]);
  assert.equal(empty.total, 0);
  assert.equal(empty.progressScale, 0);
  assert.equal(empty.scorePct, 0);

  const mixed = summarizeMicChecks([
    { id: 'a', status: 'optimal' },
    { id: 'b', status: 'needs_attention' },
    { id: 'c', status: 'advisory' },
    { id: 'd', status: 'optimal' }
  ]);
  assert.equal(mixed.total, 4);
  assert.equal(mixed.optimalCount, 2);
  assert.equal(mixed.attentionCount, 1);
  assert.equal(mixed.advisoryCount, 1);
  // Actionable = 2 optimal / (2 optimal + 1 attention) = 67%
  assert.equal(mixed.scorePct, 67);
});

test('sortMicChecksByPriority and filterMicChecks surface needs_attention first and filter cleanly', async () => {
  const { sortMicChecksByPriority, filterMicChecks } = await import('../src/utils/audioHygieneHelpers.mjs');

  const sample = [
    { id: 'ok1', status: 'optimal' },
    { id: 'adv1', status: 'advisory' },
    { id: 'fix1', status: 'needs_attention' },
    { id: 'ok2', status: 'optimal' },
    { id: 'fix2', status: 'needs_attention' }
  ];

  const sorted = sortMicChecksByPriority(sample);
  assert.deepEqual(sorted.map((c) => c.id), ['fix1', 'fix2', 'adv1', 'ok1', 'ok2']);

  const onlyFix = filterMicChecks(sample, 'attention');
  assert.deepEqual(onlyFix.map((c) => c.id), ['fix1', 'fix2']);
});

test('filterTroubleshootingItems matches symptom, cause, and fix case-insensitively', async () => {
  const { filterTroubleshootingItems } = await import('../src/utils/audioHygieneHelpers.mjs');

  const items = [
    { id: '1', symptom: 'Robotic voice', cause: 'Sample rate mismatch', fix: 'Set 48 kHz' },
    { id: '2', symptom: 'Echo in call', cause: 'Speakers leaking', fix: 'Use Zero-Leak Shield' }
  ];

  assert.equal(filterTroubleshootingItems(items, '').length, 2);
  assert.deepEqual(filterTroubleshootingItems(items, '48 KHZ').map((x) => x.id), ['1']);
  assert.deepEqual(filterTroubleshootingItems(items, 'leaking').map((x) => x.id), ['2']);
  assert.equal(filterTroubleshootingItems(items, 'nonexistent').length, 0);
});

test('buildHygieneSummaryText formats plain-text summary honestly with zero external links', async () => {
  const { buildHygieneSummaryText } = await import('../src/utils/audioHygieneHelpers.mjs');

  const text = buildHygieneSummaryText({
    checks: [
      { id: 'd', title: 'Ducking', status: 'needs_attention', currentLabel: 'Reduce by 50%' },
      { id: 'p', title: 'Mic Privacy', status: 'optimal', currentLabel: 'Allowed' }
    ],
    gpuName: 'RTX 4070',
    detectedDriverCount: 1,
    totalDriverCount: 2
  });

  assert.match(text, /1 optimal · 1 need attention/);
  assert.match(text, /\[FIX\] Ducking: Reduce by 50%/);
  assert.match(text, /\[OK\] Mic Privacy: Allowed/);
  assert.match(text, /RTX 4070 \(1\/2 local audio drivers detected\)/);
  assert.doesNotMatch(text, /https?:\/\//i);
});

test('WindowsAudioHygienePanel layout, collapsible sections, Copy Summary, and security invariants', () => {
  const panel = read('src/components/discord/WindowsAudioHygienePanel.jsx');
  const guide = read('src/components/AppGuideModal.jsx');

  // New polish features
  assert.match(panel, /summarizeMicChecks\(/);
  assert.match(panel, /filterMicChecks\(/);
  assert.match(panel, /filterTroubleshootingItems\(/);
  assert.match(panel, /id="audio-hygiene-copy-summary-btn"/);
  assert.match(panel, /id="audio-hygiene-trouble-body"/);
  assert.match(panel, /id="audio-hygiene-drivers-body"/);
  assert.match(panel, /Needs Attention/);
  assert.match(panel, /Copy Summary/);
  assert.match(panel, /scaleX\(/);
  assert.match(panel, /loadError/);

  // Zero unauthorized external URLs or banned CPU tools
  assert.doesNotMatch(panel, /https?:\/\//i);
  assert.doesNotMatch(panel, /CPU Fallback/i);
  assert.doesNotMatch(panel, /equalizer\s*apo|steelseries\s*sonar/i);

  // App Guide synced
  assert.match(guide, /Needs Attention filter/i);
});
