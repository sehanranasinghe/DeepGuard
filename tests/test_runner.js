/**
 * DeepGuard v2 - Master JavaScript Test Runner
 * =============================================
 * Executes all component test suites sequentially and summarizes results.
 */

const testText = require('./test_text_detector');
const testVideo = require('./test_video_aggregation');
const testStorage = require('./test_storage');
const testBrowserInference = require('./test_browser_inference');

async function runAllSuites() {
  console.log('=================================================================');
  console.log('       DEEPGUARD v2 — AUTOMATED TEST SUITE RUNNER');
  console.log('=================================================================\n');

  const start = Date.now();
  let passedSuites = 0;
  let totalSuites = 4;

  try {
    console.log('--- Suite 1: Text Detector Heuristics ---');
    await testText();
    passedSuites++;
    console.log('--- Suite 1 Passed ---\n');

    console.log('--- Suite 2: Video Frame Aggregation & Consistency ---');
    await testVideo();
    passedSuites++;
    console.log('--- Suite 2 Passed ---\n');

    console.log('--- Suite 3: Local Storage Layer & IndexedDB ---');
    await testStorage();
    passedSuites++;
    console.log('--- Suite 3 Passed ---\n');

    console.log('--- Suite 4: Browser Inference, TF.js GraphModel & Canvas ---');
    await testBrowserInference();
    passedSuites++;
    console.log('--- Suite 4 Passed ---\n');

    const duration = Date.now() - start;
    console.log('=================================================================');
    console.log(`  ALL TEST SUITES PASSED! (${passedSuites}/${totalSuites}) in ${duration}ms`);
    console.log('=================================================================');
    process.exit(0);
  } catch (err) {
    console.error('\n❌ TEST RUNNER FAILURE:', err);
    console.log('=================================================================');
    console.log(`  TESTS FAILED: ${passedSuites}/${totalSuites} suites passed.`);
    console.log('=================================================================');
    process.exit(1);
  }
}

runAllSuites();
