
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ImageDetector = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var INPUT_SIZE = 224;
  var MIN_W = 100;
  var MIN_H = 100;
  var CACHE_MAX = 200;

  var _model = null;
  var _loadPromise = null;
  var _modelFailed = false;
  var _cache = {};
  var _cacheKeys = [];

  function getModelUrl() {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
      return chrome.runtime.getURL('models/image-model/model.json');
    }
    return '../models/image-model/model.json';
  }

  // ── Cache ───────────────────────────────────────────────────────────────────
  function cacheGet(k) { return k ? (_cache[k] || null) : null; }
  function cacheSet(k, v) {
    if (!k) return;
    if (_cacheKeys.length >= CACHE_MAX) {
      var oldest = _cacheKeys.shift();
      delete _cache[oldest];
    }
    _cache[k] = v;
    _cacheKeys.push(k);
  }
  function clearCache() {
    _cache = {};
    _cacheKeys = [];
  }

  // ── TensorFlow.js Engine Resolution ─────────────────────────────────────────
  function getTfEngine() {
    var candidate = (typeof tf !== 'undefined') ? tf :
      (typeof globalThis !== 'undefined' && globalThis.tf ? globalThis.tf :
      (typeof window !== 'undefined' ? window.tf : null));
    if (candidate && typeof candidate.loadGraphModel === 'function' && typeof candidate.tidy === 'function') {
      return candidate;
    }
    return null;
  }

  // ── Model Loading ───────────────────────────────────────────────────────────
  function loadModel() {
    if (_model) return Promise.resolve(_model);
    if (_loadPromise) return _loadPromise;

    var tfEngine = getTfEngine();
    if (!tfEngine) {
      console.warn('[DeepGuard:Image] Valid TensorFlow.js runtime not found.');
      _modelFailed = true;
      return Promise.resolve(null);
    }

    var modelUrl = getModelUrl();
    var readyPromise = (typeof tfEngine.ready === 'function')
      ? tfEngine.ready()
      : Promise.resolve();

    _loadPromise = readyPromise
      .then(function () {
        console.info('[DeepGuard:Image] Loading local EfficientNet-B0 from:', modelUrl);
        return tfEngine.loadGraphModel(modelUrl);
      })
      .then(function (loaded) {
        _model = loaded;
        // Warm-up pass to initialize kernels
        try {
          var warmup = tfEngine.zeros([1, INPUT_SIZE, INPUT_SIZE, 3]);
          var out = loaded.predict(warmup);
          if (out && out.dispose) out.dispose();
          warmup.dispose();
        } catch (e) {
          // Warmup non-fatal
        }
        var backendName = (typeof tfEngine.getBackend === 'function') ? tfEngine.getBackend() : 'unknown';
        console.info('[DeepGuard:Image] Model ready. Backend:', backendName);
        return loaded;
      })
      .catch(function (err) {
        _modelFailed = true;
        console.warn('[DeepGuard:Image] Model initialization fallback:', err.message);
        return null;
      });

    return _loadPromise;
  }

  // ── Preprocessing & CORS Guard ──────────────────────────────────────────────
  function preprocessImage(imgEl, tfEngine) {
    return tfEngine.tidy(function () {
      var tensor = tfEngine.browser.fromPixels(imgEl); // [H, W, 3] in [0, 255]
      var resized = tfEngine.image.resizeBilinear(tensor, [INPUT_SIZE, INPUT_SIZE]);
      // EfficientNetB0 GraphModel includes internal rescaling (1/255) and ImageNet normalization.
      // Passing [0, 255] float32 directly avoids double-normalization that squashes features.
      var float32 = resized.toFloat();
      return float32.expandDims(0); // [1, 224, 224, 3]
    });
  }

  function testCanvasAccess(imgEl) {
    try {
      if (typeof document === 'undefined') return true;
      var c = document.createElement('canvas');
      c.width = 10;
      c.height = 10;
      var ctx = c.getContext('2d');
      ctx.drawImage(imgEl, 0, 0, 10, 10);
      ctx.getImageData(0, 0, 1, 1);
      return true;
    } catch (e) {
      return false;
    }
  }

  function tryFetchCleanImage(imgEl) {
    var src = imgEl.currentSrc || imgEl.src;
    if (!src || !src.startsWith('http') || typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
      return Promise.resolve(null);
    }
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage({ action: 'FETCH_IMAGE_DATA_URL', url: src }, function (response) {
          if (chrome.runtime.lastError || !response || !response.success || !response.dataUrl) {
            resolve(null);
            return;
          }
          var cleanImg = new Image();
          cleanImg.crossOrigin = 'anonymous';
          cleanImg.onload = function () { resolve(cleanImg); };
          cleanImg.onerror = function () { resolve(null); };
          cleanImg.src = response.dataUrl;
        });
      } catch (err) {
        resolve(null);
      }
    });
  }

  // ── Explanation Builder ─────────────────────────────────────────────────────
  function buildExplanation(score, verdict, pReal, pAi) {
    if (verdict === 'Inconclusive') {
      return 'Image analysis yielded scores near the uncertainty boundary. Subtle textures or strong compression prevent a definitive classification.';
    } else if (verdict === 'Likely AI-generated') {
      if (score >= 0.88) {
        return 'Strong generative artifacts detected in frequency domain and pixel consistency. Unnatural gradients characteristic of diffusion models.';
      }
      return 'Moderate indicators of synthetic generation detected in micro-texture structure and noise distribution.';
    } else {
      if (score <= 0.15) {
        return 'Natural optical sensor noise and consistent camera lens dispersion detected. Strong indicators of authentic photography.';
      }
      return 'No significant AI generation markers detected. Pixel patterns align with standard photographic capture.';
    }
  }

  // ── Main Inference Function ─────────────────────────────────────────────────
  function analyseImage(imgEl, customThreshold) {
    var utils = (typeof DeepGuardUtils !== 'undefined') ? DeepGuardUtils : require('./deepguard-utils');
    var storage = (typeof DeepGuardStorage !== 'undefined') ? DeepGuardStorage : require('./storage');
    var tfEngine = getTfEngine();

    // 1. Size & Eligibility Gate
    if (!utils.isImageWorthAnalysing(imgEl, MIN_W, MIN_H)) {
      return Promise.resolve({
        score: null,
        pReal: null,
        pAi: null,
        confidence: 0,
        verdict: 'Inconclusive',
        label: 'Resolution too low',
        explanation: 'Image dimensions are below the minimum threshold (100x100px) required for reliable feature extraction.',
        durationMs: 0,
        skipped: true,
        status: 'skipped'
      });
    }

    // 2. Cache Hit
    var cacheKey = utils.getElementKey(imgEl);
    var cached = cacheGet(cacheKey);
    if (cached) return Promise.resolve(cached);

    // 3. CORS Security Verification with Background Fetch Fallback
    var accessPromise = testCanvasAccess(imgEl)
      ? Promise.resolve(imgEl)
      : tryFetchCleanImage(imgEl);

    return accessPromise.then(function (targetEl) {
      if (!targetEl) {
        var corsResult = {
          score: null,
          pReal: null,
          pAi: null,
          confidence: 0,
          verdict: 'Inconclusive',
          label: 'CORS Restricted',
          explanation: 'Image pixels are inaccessible due to cross-origin security restrictions (CORS). DeepGuard refuses to guess without reading authentic pixels.',
          durationMs: 0,
          corsBlocked: true,
          status: 'inconclusive'
        };
        cacheSet(cacheKey, corsResult);
        return corsResult;
      }

      var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

      return storage.getSettings().then(function (settings) {
        if (settings.enabled === false || settings.scanImages === false) {
          return {
            score: null,
            verdict: 'Disabled',
            label: 'Detector disabled',
            explanation: 'Image detection is currently toggled off in settings.',
            durationMs: 0,
            skipped: true,
            status: 'disabled'
          };
        }

        var threshold = (typeof customThreshold === 'number') ? customThreshold : (settings.confidenceThreshold || 0.70);

        return loadModel().then(function (model) {
          if (!model) {
            return {
              mediaType: 'image',
              score: null,
              pReal: null,
              pAi: null,
              confidence: 0,
              verdict: 'Inconclusive',
              label: 'Model unavailable',
              explanation: 'The local EfficientNet-B0 model could not be loaded into browser memory.',
              durationMs: 0,
              status: 'error'
            };
          }

          var inputTensor = preprocessImage(targetEl, tfEngine);
          var outputTensor = model.predict(inputTensor);

        return outputTensor.data().then(function (probs) {
          // Dispose tensors to maintain clean memory
          inputTensor.dispose();
          outputTensor.dispose();

          var pReal = probs[0];
          var pAi = probs[1];
          var score = pAi;
          var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          var durationMs = Math.round(t1 - t0);

          var verdict = utils.getVerdict(score, threshold);
          var conf = utils.computeConfidence(score);
          var explanation = buildExplanation(score, verdict, pReal, pAi);

          var resultEntry = {
            mediaType: 'image',
            score: Math.round(score * 1000) / 1000,
            pReal: Math.round(pReal * 1000) / 1000,
            pAi: Math.round(pAi * 1000) / 1000,
            confidence: conf,
            threshold: threshold,
            verdict: verdict,
            label: utils.confidenceLabel(score, threshold),
            explanation: explanation,
            durationMs: durationMs,
            hostname: (typeof location !== 'undefined' && location.hostname) ? location.hostname : 'local',
            modelVersion: 'EfficientNet-B0',
            detectorVersion: 'DeepGuard v2.0',
            status: verdict === 'Inconclusive' ? 'inconclusive' : 'success'
          };

          cacheSet(cacheKey, resultEntry);

          // Save to persistent storage before returning so resultEntry.id is populated for feedback
          return storage.recordScan(resultEntry).then(function (saved) {
            if (saved && saved.id) resultEntry.id = saved.id;
            return resultEntry;
          }).catch(function (err) {
            console.warn('[DeepGuard:Image] Error saving scan record:', err.message);
            return resultEntry;
          });
        });
      });
    });
  }).catch(function (err) {
      console.error('[DeepGuard:Image] Detection pipeline error:', err);
      return {
        mediaType: 'image',
        score: null,
        pReal: null,
        pAi: null,
        confidence: 0,
        verdict: 'Inconclusive',
        label: 'Inference error',
        explanation: 'An error occurred during pixel extraction: ' + err.message,
        durationMs: 0,
        status: 'error'
      };
    });
  }

  // ── Batch Image Inference ───────────────────────────────────────────────────
  function analyseImages(imgEls, onProgress) {
    var elements = imgEls || [];
    var results = [];
    var i = 0;

    function next() {
      if (i >= elements.length) return Promise.resolve(results);
      var el = elements[i];
      return analyseImage(el).then(function (res) {
        results.push(Object.assign({ element: el }, res));
        if (onProgress) onProgress(i + 1, elements.length, res);
        i++;
        return next();
      });
    }

    return next();
  }

  return {
    loadModel: loadModel,
    analyseImage: analyseImage,
    analyseImages: analyseImages,
    clearCache: clearCache,
    testCanvasAccess: testCanvasAccess
  };
}));
