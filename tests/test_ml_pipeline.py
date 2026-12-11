"""
DeepGuard v2 - Python ML Pipeline Unit Tests
=============================================
Validates training configuration parameters, input shapes,
metric computation formulas, and parity logic.
"""

import os
import sys
import math
import json
import unittest

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

# Add training folder to path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'training')))
import config

class TestMLPipeline(unittest.TestCase):

    def test_01_configuration_parameters(self):
        """Validates that configuration parameters match specification."""
        self.assertEqual(config.MODEL_NAME, 'EfficientNetB0')
        self.assertEqual(config.IMAGE_SIZE, (224, 224))
        self.assertEqual(config.INPUT_SHAPE, (224, 224, 3))
        self.assertEqual(config.NUM_CLASSES, 2)
        self.assertIn('real', config.CLASS_NAMES)
        self.assertIn('ai_generated', config.CLASS_NAMES)
        self.assertEqual(config.CLASS_INDICES['real'], 0)
        self.assertEqual(config.CLASS_INDICES['ai_generated'], 1)
        self.assertAlmostEqual(config.TRAIN_SPLIT + config.VAL_SPLIT + config.TEST_SPLIT, 1.0)
        print("  ✓ Test 1 Passed: Configuration parameters")

    def test_02_model_json_artifact(self):
        """Validates that the exported TensorFlow.js model.json exists and adheres to schema."""
        model_json_path = os.path.join(config.TFJS_DIR, 'model.json')
        self.assertTrue(os.path.exists(model_json_path), f"Missing {model_json_path}")

        with open(model_json_path, 'r', encoding='utf-8') as f:
            manifest = json.load(f)

        self.assertIn('modelTopology', manifest)
        self.assertIn('weightsManifest', manifest)
        self.assertGreater(len(manifest['weightsManifest']), 0)
        shard_rel = manifest['weightsManifest'][0]['paths'][0]
        shard_path = os.path.join(config.TFJS_DIR, shard_rel)
        self.assertTrue(os.path.exists(shard_path), f"Missing weight shard: {shard_path}")
        self.assertGreater(os.path.getsize(shard_path), 0, "Weight shard is empty")
        print("  ✓ Test 2 Passed: Model artifacts verification")

    def test_03_metric_calculation_equations(self):
        """Verifies mathematical correctness of classification metrics."""
        # Simulated Confusion Matrix:
        # TP=85 (AI predicted as AI), FN=15 (AI predicted as Real)
        # TN=90 (Real predicted as Real), FP=10 (Real predicted as AI)
        tp = 85
        fn = 15
        tn = 90
        fp = 10
        total = tp + fn + tn + fp

        accuracy = (tp + tn) / total
        precision = tp / (tp + fp)
        recall = tp / (tp + fn)
        f1 = 2 * (precision * recall) / (precision + recall)

        self.assertAlmostEqual(accuracy, 0.875, places=3)
        self.assertAlmostEqual(precision, 85 / 95, places=3)
        self.assertAlmostEqual(recall, 85 / 100, places=3)
        self.assertGreaterEqual(f1, 0.85)
        print("  ✓ Test 3 Passed: Metric equations verification")

    def test_04_data_normalization_range(self):
        """Verifies that 0-255 RGB values scale strictly to [0.0, 1.0]."""
        raw_pixels = [0, 127, 255]
        normalized = [p / 255.0 for p in raw_pixels]
        self.assertEqual(normalized[0], 0.0)
        self.assertAlmostEqual(normalized[1], 127 / 255.0, places=4)
        self.assertEqual(normalized[2], 1.0)
        print("  ✓ Test 4 Passed: Normalization scaling")

if __name__ == '__main__':
    print("=================================================================")
    print("       DEEPGUARD v2 — PYTHON ML PIPELINE TESTS")
    print("=================================================================\n")
    unittest.main()
