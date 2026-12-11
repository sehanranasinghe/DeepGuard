

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.VideoDetector = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_FRAMES = 8;
  var MIN_VALID_FRAMES = 3;
  var MIN_W = 120;
  var MIN_H = 120;

  var _cache = {};

  // ── Cache ───────────────────────────────────────────────────────────────────
  function cacheGet(k) { return k ? (_cache[k] || null) : null; }
  function cacheSet(k, v) { if (k) _cache[k] = v; }
  function clearCache() { _cache = {}; }

  /**
   * Samples a single frame snapshot from an HTMLVideoElement onto a temporary canvas
   */
  function captureVideoFrame(videoEl) {
    try {
      if (typeof document === 'undefined') return null;
      var vw = videoEl.videoWidth || videoEl.clientWidth || 320;
      var vh = videoEl.videoHeight || videoEl.clientHeight || 240;

      var canvas = document.createElement('canvas');
      canvas.id = 'dg_frame_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
      canvas.width = vw;
      canvas.height = vh;
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(videoEl, 0, 0, vw, vh);

      // Verify readability (CORS check)
      ctx.getImageData(0, 0, 1, 1);
      return canvas;
    } catch (err) {
      // SecurityError if cross-origin
      return null;
    }
  }

  /**
   * Aggregates individual frame scores into a summary evaluation
   */
  function aggregateFrameScores(frameResults, threshold) {
    var validFrames = frameResults.filter(function (r) {
      return r && typeof r.score === 'number' && !r.skipped && !r.corsBlocked;
    });

    if (validFrames.length < MIN_VALID_FRAMES) {
      return {
        isViable: false,
        validCount: validFrames.length,
        failedCount: frameResults.length - validFrames.length,
        verdict: 'Inconclusive',
        label: 'Insufficient frames',
        explanation: 'Could only sample ' + validFrames.length + ' valid frames (minimum required: ' + MIN_VALID_FRAMES + '). Video may be buffering, cross-origin protected, or too short.'
      };
    }

    var scores = validFrames.map(function (f) { return f.score; });
    var sum = scores.reduce(function (a, b) { return a + b; }, 0);
    var mean = sum / scores.length;

    // Standard deviation (temporal consistency across frames)
    var variance = scores.reduce(function (acc, s) { return acc + Math.pow(s - mean, 2); }, 0) / scores.length;
    var stdDev = Math.sqrt(variance);
    var consistency = Math.max(0, Math.min(1, 1.0 - (stdDev * 2.0))); // Higher = more consistent

    var flaggedAiCount = scores.filter(function (s) { return s >= threshold; }).length;
    var flaggedRealCount = scores.filter(function (s) { return s <= (1.0 - threshold); }).length;

    var utils = (typeof DeepGuardUtils !== 'undefined') ? DeepGuardUtils : require('./deepguard-utils');
    var verdict = utils.getVerdict(mean, threshold);

    var explanation = '';
    if (verdict === 'Likely AI-generated') {
      explanation = 'Sampled ' + validFrames.length + ' frames with average AI probability of ' + Math.round(mean * 100) + '%. ' +
        flaggedAiCount + ' of ' + validFrames.length + ' frames exhibited synthetic generation markers. Temporal consistency: ' + Math.round(consistency * 100) + '%.';
    } else if (verdict === 'Likely real') {
      explanation = 'Sampled ' + validFrames.length + ' frames with average AI probability of ' + Math.round(mean * 100) + '%. ' +
        'Frames consistently demonstrated natural camera optical noise and sensor dispersion. Temporal consistency: ' + Math.round(consistency * 100) + '%.';
    } else {
      explanation = 'Sampled ' + validFrames.length + ' frames with inconclusive aggregate score (' + Math.round(mean * 100) + '%). ' +
        'Frame variation (std dev: ' + stdDev.toFixed(2) + ') indicates mixed signals or compression noise.';
    }

    explanation += ' (Note: Frame-level image analysis; does not evaluate temporal motion continuity).';

    return {
      isViable: true,
      validCount: validFrames.length,
      failedCount: frameResults.length - validFrames.length,
      meanScore: Math.round(mean * 1000) / 1000,
      stdDev: Math.round(stdDev * 1000) / 1000,
      consistency: Math.round(consistency * 100) / 100,
      flaggedAiCount: flaggedAiCount,
      flaggedRealCount: flaggedRealCount,
      verdict: verdict,
      label: utils.confidenceLabel(mean, threshold),
      explanation: explanation,
      frameScores: scores
    };
  }

  /**
   * Main video analysis routine
   */
  function analyseVideo(videoEl, options) {
    var opts = options || {};
    var utils = (typeof DeepGuardUtils !== 'undefined') ? DeepGuardUtils : require('./deepguard-utils');
    var storage = (typeof DeepGuardStorage !== 'undefined') ? DeepGuardStorage : require('./storage');
    var imageDetector = (typeof ImageDetector !== 'undefined') ? ImageDetector : require('./image-detector');

    // 1. Validation & Eligibility
    if (!utils.isVideoWorthAnalysing(videoEl, MIN_W, MIN_H)) {
      return Promise.resolve({
        mediaType: 'video',
        score: null,
        verdict: 'Inconclusive',
        label: 'Resolution too low',
        explanation: 'Video dimensions are below the minimum threshold (120x120px) required for frame extraction.',
        durationMs: 0,
        skipped: true,
        status: 'skipped'
      });
    }

    var cacheKey = utils.getElementKey(videoEl);
    var cached = cacheGet(cacheKey);
    if (cached) return Promise.resolve(cached);

    // Initial check on canvas access
    var initialCanvas = captureVideoFrame(videoEl);
    if (!initialCanvas) {
      var corsResult = {
        mediaType: 'video',
        score: null,
        verdict: 'Inconclusive',
        label: 'CORS Restricted',
        explanation: 'Video pixels cannot be sampled due to browser cross-origin security restrictions. DeepGuard will not guess on protected media.',
        durationMs: 0,
        corsBlocked: true,
        status: 'inconclusive'
      };
      cacheSet(cacheKey, corsResult);
      return Promise.resolve(corsResult);
    }

    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

    return storage.getSettings().then(function (settings) {
      if (settings.enabled === false || settings.scanVideos === false) {
        return {
          mediaType: 'video',
          score: null,
          verdict: 'Disabled',
          label: 'Detector disabled',
          explanation: 'Video analysis is currently disabled in settings.',
          durationMs: 0,
          skipped: true,
          status: 'disabled'
        };
      }

      var maxFrames = opts.maxFrames || settings.maxVideoFrames || DEFAULT_FRAMES;
      var threshold = opts.threshold || settings.confidenceThreshold || 0.70;

      // Sample frames asynchronously
      var frameCanvases = [];
      frameCanvases.push(initialCanvas);

      // Collect sample snapshots across a short interval
      var samplePromises = [];
      for (var f = 1; f < maxFrames; f++) {
        samplePromises.push(new Promise(function (res) {
          setTimeout(function () {
            var c = captureVideoFrame(videoEl);
            res(c);
          }, f * 120); // 120ms intervals
        }));
      }

      return Promise.all(samplePromises).then(function (extraCanvases) {
        extraCanvases.forEach(function (c) {
          if (c) frameCanvases.push(c);
        });

        // Run each frame through image detector
        var analysisPromises = frameCanvases.map(function (c) {
          return imageDetector.analyseImage(c, threshold);
        });

        return Promise.all(analysisPromises).then(function (frameResults) {
          var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          var durationMs = Math.round(t1 - t0);

          var agg = aggregateFrameScores(frameResults, threshold);

          var scanRecord = {
            mediaType: 'video',
            score: agg.isViable ? agg.meanScore : null,
            pReal: agg.isViable ? Math.round((1 - agg.meanScore) * 1000) / 1000 : null,
            pAi: agg.isViable ? agg.meanScore : null,
            confidence: agg.isViable ? utils.computeConfidence(agg.meanScore) : 0,
            threshold: threshold,
            verdict: agg.verdict,
            label: agg.label,
            explanation: agg.explanation,
            durationMs: durationMs,
            modelVersion: 'EfficientNet-B0 (Frame Sampling)',
            detectorVersion: 'DeepGuard v2.0',
            status: agg.verdict === 'Inconclusive' ? 'inconclusive' : 'success',
            details: {
              framesTotal: frameCanvases.length,
              framesValid: agg.validCount || 0,
              framesFailed: agg.failedCount || 0,
              temporalConsistency: agg.consistency || 0,
              frameScores: agg.frameScores || []
            }
          };

          cacheSet(cacheKey, scanRecord);

          // Persist to IndexedDB before returning so scanRecord.id is populated for feedback
          return storage.recordScan(scanRecord).then(function (saved) {
            if (saved && saved.id) scanRecord.id = saved.id;
            return scanRecord;
          }).catch(function (e) {
            console.warn('[DeepGuard:Video] Save error:', e.message);
            return scanRecord;
          });
        });
      });
    }).catch(function (err) {
      console.error('[DeepGuard:Video] Pipeline error:', err);
      return {
        mediaType: 'video',
        score: null,
        verdict: 'Inconclusive',
        label: 'Video analysis error',
        explanation: 'Encountered an unexpected error while analysing video frames: ' + err.message,
        durationMs: 0,
        status: 'error'
      };
    });
  }

  return {
    analyseVideo: analyseVideo,
    aggregateFrameScores: aggregateFrameScores,
    captureVideoFrame: captureVideoFrame,
    clearCache: clearCache
  };
}));
