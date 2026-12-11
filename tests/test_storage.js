/**
 * DeepGuard v2 - Storage Layer Unit Tests
 * ========================================
 */

const assert = require('assert');
const DeepGuardStorage = require('../lib/storage');

function runTests() {
  console.log('[Test:Storage] Starting storage layer tests...');

  // Test 1: Settings CRUD
  return DeepGuardStorage.getSettings().then(initSettings => {
    assert.strictEqual(typeof initSettings.enabled, 'boolean', 'Enabled should be boolean');
    assert.strictEqual(typeof initSettings.confidenceThreshold, 'number', 'Threshold should be number');
    console.log('  ✓ Test 1 Passed: Settings initial read');

    return DeepGuardStorage.saveSettings({ confidenceThreshold: 0.80 }).then(updated => {
      assert.strictEqual(updated.confidenceThreshold, 0.80, 'Threshold should be updated to 0.80');
      console.log('  ✓ Test 2 Passed: Settings save & update');

      // Test 2: Record Scans
      const mockScan = {
        mediaType: 'image',
        verdict: 'Likely AI-generated',
        score: 0.89,
        pReal: 0.11,
        pAi: 0.89,
        confidence: 0.78,
        durationMs: 42,
        hostname: 'example.org'
      };

      return DeepGuardStorage.recordScan(mockScan).then(saved => {
        assert.ok(saved.id, 'Record should have unique ID');
        assert.strictEqual(saved.verdict, 'Likely AI-generated', 'Verdict should match');
        console.log('  ✓ Test 3 Passed: Scan insertion');

        return DeepGuardStorage.getScans({ limit: 10 }).then(scans => {
          assert.ok(scans.length >= 1, 'Should find at least 1 scan record');
          console.log('  ✓ Test 4 Passed: Scan retrieval');

          // Test 3: Record Feedback
          const mockFeedback = {
            scanId: saved.id,
            userLabel: 'ai',
            reason: 'Synthetic eye texture'
          };

          return DeepGuardStorage.recordFeedback(mockFeedback).then(savedFb => {
            assert.strictEqual(savedFb.scanId, saved.id, 'Feedback scanId should match');
            console.log('  ✓ Test 5 Passed: Feedback recording');

            // Test 4: Aggregate statistics calculation
            return DeepGuardStorage.getStats().then(stats => {
              assert.ok(stats.totalScans >= 1, 'Total scans should be >= 1');
              assert.ok(stats.detectedAi >= 1, 'Detected AI count should be >= 1');
              assert.strictEqual(stats.agreementRate, 100, 'User agreement rate should be 100%');
              console.log('  ✓ Test 6 Passed: Aggregate stats calculation');

              // Test 5: CSV & JSON export
              return Promise.all([
                DeepGuardStorage.exportJSON(),
                DeepGuardStorage.exportCSV()
              ]).then(([jsonStr, csvStr]) => {
                const parsed = JSON.parse(jsonStr);
                assert.ok(parsed.scans.length >= 1, 'JSON export should contain scans');
                assert.ok(csvStr.includes('Scan ID,Timestamp'), 'CSV export should contain headers');
                console.log('  ✓ Test 7 Passed: Data export (JSON & CSV)');

                // Test 6: Clear History
                return DeepGuardStorage.clearHistory().then(() => {
                  return DeepGuardStorage.getScans({ limit: 10 }).then(clearedScans => {
                    assert.strictEqual(clearedScans.length, 0, 'Scans should be empty after clear');
                    console.log('  ✓ Test 8 Passed: Clear history');
                  });
                });
              });
            });
          });
        });
      });
    });
  });
}

if (require.main === module) {
  runTests().then(() => console.log('[Test:Storage] All tests PASSED!')).catch(err => {
    console.error('[Test:Storage] FAILED:', err);
    process.exit(1);
  });
}

module.exports = runTests;
