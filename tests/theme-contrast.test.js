const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const cssPath = path.join(__dirname, '..', 'src', 'index.css');
const css = fs.readFileSync(cssPath, 'utf8');

function extractBlock(selectorRegex) {
  const match = css.match(selectorRegex);
  assert.ok(match, `Missing CSS block for ${selectorRegex}`);
  return match[1];
}

function getVar(block, name) {
  const m = block.match(new RegExp(`${name}\\s*:\\s*([^;]+);`));
  assert.ok(m, `Missing CSS variable ${name}`);
  return m[1].trim();
}

function parseHex(hex) {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
    1
  ];
}

function parseRgba(str) {
  const m = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  assert.ok(m, `Could not parse rgba from: ${str}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
}

function compositeOver(fg, bg) {
  const a = fg[3];
  return [
    fg[0] * a + bg[0] * (1 - a),
    fg[1] * a + bg[1] * (1 - a),
    fg[2] * a + bg[2] * (1 - a),
    1
  ];
}

function relativeLuminance([r, g, b]) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('forged-carbon default theme tokens meet WCAG AA/AAA contrast and text hierarchy', () => {
  const rootBlock = extractBlock(/:root\s*\{([\s\S]*?)\n\}/);
  const darkBase = parseHex('#07090d');

  // Top highlight stop of --surface-card is the lightest card backdrop (worst-case contrast)
  const cardTop = compositeOver(parseRgba(getVar(rootBlock, '--surface-card')), darkBase);
  const wellBg = compositeOver(parseRgba(getVar(rootBlock, '--surface-well')), darkBase);

  const textPrimary = parseHex(getVar(rootBlock, '--text-primary'));
  const textSecondary = parseHex(getVar(rootBlock, '--text-secondary'));
  const textMuted = parseHex(getVar(rootBlock, '--text-muted'));
  const textPlaceholder = parseHex(getVar(rootBlock, '--text-placeholder'));
  const accentText = parseHex(getVar(rootBlock, '--accent-text'));

  // Primary & secondary exceed WCAG AAA (7:1) on worst-case card surface
  assert.ok(contrastRatio(textPrimary, cardTop) >= 7.0, 'forged-carbon primary text should meet AAA >= 7:1');
  assert.ok(contrastRatio(textSecondary, cardTop) >= 7.0, 'forged-carbon secondary text should meet AAA >= 7:1');

  // Muted, placeholder, and accent meet WCAG AA (>= 4.5:1)
  assert.ok(contrastRatio(textMuted, cardTop) >= 5.5, 'forged-carbon muted text should meet >= 5.5:1');
  assert.ok(contrastRatio(textPlaceholder, wellBg) >= 7.0, 'forged-carbon placeholder on well should meet >= 7:1');
  assert.ok(contrastRatio(accentText, cardTop) >= 4.5, 'forged-carbon accent text should meet AA >= 4.5:1');

  // Distinct visual hierarchy: primary > secondary > muted > placeholder
  assert.ok(relativeLuminance(textPrimary) > relativeLuminance(textSecondary));
  assert.ok(relativeLuminance(textSecondary) > relativeLuminance(textMuted));
  assert.ok(relativeLuminance(textMuted) > relativeLuminance(textPlaceholder));
});

test('glass-smoked-satin theme tokens remain WCAG AA/AAA readable over dark and bright desktop backdrops', () => {
  const smokedBlock = extractBlock(/:root\[data-theme="glass-smoked-satin"\]\s*\{([\s\S]*?)\n\}/);
  const darkBackdrop = parseHex('#07090d');
  const brightBackdrop = parseHex('#e2e8f0');

  const cardTopRgba = parseRgba(getVar(smokedBlock, '--surface-card'));
  const wellRgba = parseRgba(getVar(smokedBlock, '--surface-well'));
  const headerRgba = parseRgba(getVar(smokedBlock, '--surface-header'));

  // Verify frosted surfaces have sufficient smoke opacity (>= 0.78) to protect legibility
  assert.ok(cardTopRgba[3] >= 0.78, 'glass-smoked-satin card alpha must be >= 0.78');
  assert.ok(wellRgba[3] >= 0.80, 'glass-smoked-satin well alpha must be >= 0.80');
  assert.ok(headerRgba[3] >= 0.75, 'glass-smoked-satin header alpha must be >= 0.75');

  const textPrimary = parseHex(getVar(smokedBlock, '--text-primary'));
  const textSecondary = parseHex(getVar(smokedBlock, '--text-secondary'));
  const textMuted = parseHex(getVar(smokedBlock, '--text-muted'));
  const textPlaceholder = parseHex(getVar(smokedBlock, '--text-placeholder'));
  const accentText = parseHex(getVar(smokedBlock, '--accent-text'));

  for (const [label, backdrop] of [['dark', darkBackdrop], ['bright', brightBackdrop]]) {
    const cardEffective = compositeOver(cardTopRgba, backdrop);
    const wellEffective = compositeOver(wellRgba, backdrop);

    assert.ok(
      contrastRatio(textPrimary, cardEffective) >= 7.0,
      `glass-smoked-satin primary text over ${label} backdrop must meet AAA >= 7:1`
    );
    assert.ok(
      contrastRatio(textSecondary, cardEffective) >= 6.0,
      `glass-smoked-satin secondary text over ${label} backdrop must meet >= 6:1`
    );
    assert.ok(
      contrastRatio(textMuted, cardEffective) >= 4.5,
      `glass-smoked-satin muted text over ${label} backdrop must meet AA >= 4.5:1`
    );
    assert.ok(
      contrastRatio(accentText, cardEffective) >= 5.0,
      `glass-smoked-satin accent text over ${label} backdrop must meet >= 5:1`
    );
    assert.ok(
      contrastRatio(textPlaceholder, wellEffective) >= 4.5,
      `glass-smoked-satin placeholder on well over ${label} backdrop must meet AA >= 4.5:1`
    );
  }

  // Distinct visual hierarchy: primary > secondary > muted > placeholder
  assert.ok(relativeLuminance(textPrimary) > relativeLuminance(textSecondary));
  assert.ok(relativeLuminance(textSecondary) > relativeLuminance(textMuted));
  assert.ok(relativeLuminance(textMuted) > relativeLuminance(textPlaceholder));
});
