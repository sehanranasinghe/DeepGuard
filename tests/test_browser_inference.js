/**
 * DeepGuard v2 - In-Browser Model & Canvas Video Integration Tests
 * ===============================================================
 * Validates:
 *  1. Canvas support in isImageWorthAnalysing (fixes video frame rejection bug).
 *  2. TensorFlow.js GraphModel loading and forward pass execution.
 *  3. Verification that video frame aggregation receives valid numeric outputs.
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');

const DeepGuardUtils = require('../lib/deepguard-utils');
const tf = require('../lib/tf.min.js');

async function runTests() {
  console.log('[Test:BrowserInference] Starting integration tests...');

  // Test 1: Canvas element validation in isImageWorthAnalysing
  console.log('--- Test 1: Canvas Element Validation ---');
  const mockCanvasValid = {
    tagName: 'CANVAS',
    width: 320,
    height: 240,
    getContext: () => ({})
  };
  const isCanvasValid = DeepGuardUtils.isImageWorthAnalysing(mockCanvasValid, 100, 100);
  assert.strictEqual(isCanvasValid, true, 'Canvas element with >= 100x100 must be accepted');

  const mockCanvasSmall = {
    tagName: 'CANVAS',
    width: 64,
    height: 64,
    getContext: () => ({})
  };
  const isCanvasSmall = DeepGuardUtils.isImageWorthAnalysing(mockCanvasSmall, 100, 100);
  assert.strictEqual(isCanvasSmall, false, 'Canvas smaller than 100x100 must be rejected');

  // Verify normal image handling still works
  const mockImgValid = {
    tagName: 'IMG',
    src: 'https://example.com/photo.jpg',
    complete: true,
    naturalWidth: 400,
    naturalHeight: 300
  };
  assert.strictEqual(DeepGuardUtils.isImageWorthAnalysing(mockImgValid, 100, 100), true);

  const mockSpacer = {
    tagName: 'IMG',
    src: 'data:image/svg+xml;base64,PHN2Zz...',
    complete: true,
    naturalWidth: 500,
    naturalHeight: 500
  };
  assert.strictEqual(DeepGuardUtils.isImageWorthAnalysing(mockSpacer, 100, 100), false, 'SVG spacer must be skipped');
  console.log('  ✓ Test 1 Passed: Canvas elements correctly accepted without requiring .src attribute');

  // Test 2: TensorFlow.js GraphModel Loading & Real Prediction
  console.log('--- Test 2: Neural Network Model Forward Pass ---');
  const modelDir = path.join(__dirname, '..', 'models', 'image-model');
  const modelJsonPath = path.join(modelDir, 'model.json');
  assert.ok(fs.existsSync(modelJsonPath), 'model.json must exist');

  const modelJson = JSON.parse(fs.readFileSync(modelJsonPath, 'utf8'));
  const weightManifest = modelJson.weightsManifest[0];
  const buffers = weightManifest.paths.map(p => fs.readFileSync(path.join(modelDir, p)));

  // Custom IOHandler to simulate browser fetch in headless Node
  const handler = {
    load: async () => {
      const combined = Buffer.concat(buffers);
      const ab = combined.buffer.slice(combined.byteOffset, combined.byteOffset + combined.byteLength);
      return {
        modelTopology: modelJson.modelTopology,
        weightSpecs: weightManifest.weights,
        weightData: ab,
        format: modelJson.format,
        generatedBy: modelJson.generatedBy,
        convertedBy: modelJson.convertedBy,
        signature: modelJson.signature
      };
    }
  };

  const model = await tf.loadGraphModel(handler);
  assert.ok(model, 'Model must load into memory');
  console.log('  ✓ Model loaded into memory successfully');

  // Run forward pass on simulated normalized input [1, 224, 224, 3]
  const inputTensor = tf.zeros([1, 224, 224, 3]);
  const outputTensor = model.predict(inputTensor);
  const probs = await outputTensor.data();

  inputTensor.dispose();
  outputTensor.dispose();

  assert.strictEqual(probs.length, 2, 'Output tensor must have 2 class probabilities');
  const pReal = probs[0];
  const pAi = probs[1];
  assert.ok(!isNaN(pReal) && !isNaN(pAi), 'Probabilities must be valid numbers (not NaN)');
  assert.ok(pReal >= 0 && pReal <= 1.0, `pReal (${pReal}) must be in range [0, 1]`);
  assert.ok(pAi >= 0 && pAi <= 1.0, `pAi (${pAi}) must be in range [0, 1]`);
  assert.ok(Math.abs((pReal + pAi) - 1.0) < 0.05, 'Probabilities must sum to ~1.0');

  console.log(`  ✓ Test 2 Passed: Model inference executed (pReal: ${pReal.toFixed(4)}, pAi: ${pAi.toFixed(4)})`);

  // Test 3: Element Cache Key Generator with Canvas & Video
  console.log('--- Test 3: Element Cache Key Stability ---');
  const key1 = DeepGuardUtils.getElementKey(mockCanvasValid);
  assert.ok(key1.includes('CANVAS_320x240'), 'Key should incorporate tag and dimensions');

  const key2 = DeepGuardUtils.getElementKey({
    tagName: 'VIDEO',
    currentSrc: 'https://example.com/clip.mp4',
    videoWidth: 1920,
    videoHeight: 1080
  });
  assert.strictEqual(key2, 'https://example.com/clip.mp4', 'Key should prioritize currentSrc if present');
  console.log('  ✓ Test 3 Passed: Cache keys correctly generated for canvas and media');

  console.log('\n=================================================================');
  console.log('  ALL BROWSER INFERENCE & CANVAS INTEGRATION TESTS PASSED!');
  console.log('=================================================================');
}

if (require.main === module) {
  runTests().then(() => process.exit(0)).catch(err => {
    console.error('FAILED:', err);
    process.exit(1);
  });
}

module.exports = runTests;
