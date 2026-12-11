/**
 * DeepGuard v2 - Text Detector Unit Tests
 * ========================================
 */

const assert = require('assert');
const path = require('path');

const DeepGuardUtils = require('../lib/deepguard-utils');
global.DeepGuardUtils = DeepGuardUtils;

const TextDetector = require('../lib/text-detector');

function runTests() {
  console.log('[Test:TextDetector] Starting unit tests...');

  // Test 1: Minimum character length gate
  return TextDetector.analyseText("Too short text.").then(res => {
    assert.strictEqual(res.skipped, true, 'Short text should be skipped');
    assert.strictEqual(res.verdict, 'Inconclusive', 'Skipped text should have Inconclusive verdict');
    console.log('  ✓ Test 1 Passed: Short text rejection');

    // Test 2: Highly repetitive synthetic text
    const repetitiveText = (
      "In order to achieve optimal performance, it is important to understand the process. " +
      "In order to achieve optimal performance, it is important to understand the process. " +
      "In order to achieve optimal performance, it is important to understand the process. " +
      "In order to achieve optimal performance, it is important to understand the process."
    );

    return TextDetector.analyseText(repetitiveText).then(resRep => {
      assert.strictEqual(resRep.skipped, undefined, 'Repetitive text should be evaluated');
      assert.ok(resRep.score >= 0.50, `Repetitive text score (${resRep.score}) should be >= 0.50`);
      assert.ok(resRep.details.features.phraseRepetition > 0.40, 'Phrase repetition signal should be elevated');
      console.log('  ✓ Test 2 Passed: Repetitive text detection');

      // Test 3: Diverse natural prose
      const diverseText = (
        "Yesterday morning, a brisk wind swept across the mountain peaks as our expedition prepared to depart. " +
        "We checked our compasses, tightened our bootlaces, and began climbing the steep granite trail. " +
        "Surprisingly, the summit was shrouded in dense fog, yet the quiet stillness created an unforgettable atmosphere. " +
        "Every single step demanded focus, patience, and unwavering endurance."
      );

      return TextDetector.analyseText(diverseText).then(resDiv => {
        assert.ok(typeof resDiv.score === 'number', 'Score should be numeric');
        assert.ok(resDiv.score < 0.65, `Natural prose score (${resDiv.score}) should be lower than repetitive score`);
        assert.ok(resDiv.details.wordCount > 40, 'Word count should be tracked');
        console.log('  ✓ Test 3 Passed: Natural human prose evaluation');
      });
    });
  });
}

if (require.main === module) {
  runTests().then(() => console.log('[Test:TextDetector] All tests PASSED!')).catch(err => {
    console.error('[Test:TextDetector] FAILED:', err);
    process.exit(1);
  });
}

module.exports = runTests;
