const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const AUTO_TUNE_PATH = path.join(ROOT, 'src', 'components', 'discord', 'AutoTuneWizardModal.jsx');
const SETUP_WIZARD_PATH = path.join(ROOT, 'src', 'components', 'discord', 'VoiceSetupWizardModal.jsx');

test('AutoTuneWizardModal and VoiceSetupWizardModal never cancel sibling Auto-Tune while closed', () => {
  for (const filePath of [AUTO_TUNE_PATH, SETUP_WIZARD_PATH]) {
    const src = fs.readFileSync(filePath, 'utf8');
    const name = path.basename(filePath);

    assert.match(src, /const wasOpenRef = useRef\(false\);/, `${name} must track previous open state`);
    assert.match(src, /const calibStepRef = useRef\(calibStep\);/, `${name} must track latest calibStep in a ref`);
    assert.match(src, /if \(wasOpenRef\.current && !isOpen\)/, `${name} must only cancel on open -> closed transition`);
    assert.doesNotMatch(
      src,
      /if \(!isOpen\)\s*\{[\s\S]{0,180}cancelCalibration\(\)/,
      `${name} must not call cancelCalibration() unconditionally whenever !isOpen`
    );
    assert.doesNotMatch(
      src,
      /\}, \[isOpen, calibStep, cancelCalibration\]\);/,
      `${name} close-cleanup effect must not re-run when calibStep changes while closed`
    );
  }
});

test('AutoTuneWizardModal and VoiceSetupWizardModal still clear pendingAuto* refs and handle unmount safely', () => {
  const autoSrc = fs.readFileSync(AUTO_TUNE_PATH, 'utf8');
  assert.match(autoSrc, /if \(calibStepRef\.current === 'quiet' \|\| calibStepRef\.current === 'speech'\)/);
  assert.match(autoSrc, /wasOpenRef\.current = isOpen;/);

  const setupSrc = fs.readFileSync(SETUP_WIZARD_PATH, 'utf8');
  assert.match(setupSrc, /if \(calibStepRef\.current === 'quiet' \|\| calibStepRef\.current === 'speech'\)/);
  assert.match(setupSrc, /wasOpenRef\.current = isOpen;/);
});
