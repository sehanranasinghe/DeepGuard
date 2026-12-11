/**
 * DeepGuard v2 - Video Frame Score Aggregation Unit Tests
 * =======================================================
 */

const assert = require('assert');
const DeepGuardUtils = require('../lib/deepguard-utils');
global.DeepGuardUtils = DeepGuardUtils;

const VideoDetector = require('../lib/video-detector');

function runTests() {
  console.log('[Test:VideoAggregation] Starting unit tests...');

  // Test 1: Insufficient frames gate (< 3 valid frames)
  const fewFrames = [
    { score: 0.85 },
    { score: null, skipped: true }
  ];
  const resFew = VideoDetector.aggregateFrameScores(fewFrames, 0.70);
  assert.strictEqual(resFew.isViable, false, 'Should be marked as not viable');
  assert.strictEqual(resFew.verdict, 'Inconclusive', 'Verdict must be Inconclusive');
  assert.strictEqual(resFew.validCount, 1, 'Valid count should be 1');
  console.log('  ✓ Test 1 Passed: Insufficient frames rejection');

  // Test 2: Consistent AI-generated video frames
  const aiFrames = [
    { score: 0.86 },
    { score: 0.92 },
    { score: 0.88 },
    { score: 0.90 },
    { score: 0.85 }
  ];
  const resAi = VideoDetector.aggregateFrameScores(aiFrames, 0.70);
  assert.strictEqual(resAi.isViable, true, 'Should be viable');
  assert.strictEqual(resAi.verdict, 'Likely AI-generated', 'Verdict must be Likely AI-generated');
  assert.ok(resAi.meanScore >= 0.85, `Mean score (${resAi.meanScore}) should be >= 0.85`);
  assert.ok(resAi.consistency >= 0.75, 'Consistency should be high for uniform frames');
  assert.strictEqual(resAi.flaggedAiCount, 5, 'All 5 frames should be flagged as AI');
  console.log('  ✓ Test 2 Passed: Consistent AI-generated frames aggregation');

  // Test 3: Consistent Authentic Real video frames
  const realFrames = [
    { score: 0.12 },
    { score: 0.15 },
    { score: 0.10 },
    { score: 0.18 },
    { score: 0.14 }
  ];
  const resReal = VideoDetector.aggregateFrameScores(realFrames, 0.70);
  assert.strictEqual(resReal.isViable, true, 'Should be viable');
  assert.strictEqual(resReal.verdict, 'Likely real', 'Verdict must be Likely real');
  assert.ok(resReal.meanScore <= 0.20, `Mean score (${resReal.meanScore}) should be <= 0.20`);
  assert.strictEqual(resReal.flaggedRealCount, 5, 'All 5 frames should be flagged as real');
  console.log('  ✓ Test 3 Passed: Consistent Authentic video frames aggregation');

  // Test 4: High variance / Intermittent anomaly frames
  const mixedFrames = [
    { score: 0.20 },
    { score: 0.85 },
    { score: 0.15 },
    { score: 0.75 }
  ];
  const resMixed = VideoDetector.aggregateFrameScores(mixedFrames, 0.70);
  assert.strictEqual(resMixed.isViable, true, 'Should be viable');
  assert.ok(resMixed.stdDev > 0.25, `Standard deviation (${resMixed.stdDev}) should be high`);
  assert.ok(resMixed.consistency < 0.60, 'Consistency should be reduced due to high variance');
  console.log('  ✓ Test 4 Passed: High-variance frame aggregation & consistency metric');

  return Promise.resolve();
}

if (require.main === module) {
  runTests().then(() => console.log('[Test:VideoAggregation] All tests PASSED!')).catch(err => {
    console.error('[Test:VideoAggregation] FAILED:', err);
    process.exit(1);
  });
}

module.exports = runTests;
