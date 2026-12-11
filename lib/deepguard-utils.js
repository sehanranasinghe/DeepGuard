

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DeepGuardUtils = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '2.0.0';

  /**
   * Evaluates numerical probability score [0.0 - 1.0] and returns standard verdict.
   * Binary model convention:
   *  p_ai >= threshold (default 0.70) -> "Likely AI-generated"
   *  p_ai <= (1 - threshold) (default 0.30) -> "Likely real"
   *  otherwise -> "Inconclusive"
   */
  function getVerdict(score, threshold) {
    var t = (typeof threshold === 'number' && threshold > 0.5) ? threshold : 0.70;
    var lowT = 1.0 - t;
    if (score >= t) {
      return 'Likely AI-generated';
    } else if (score <= lowT) {
      return 'Likely real';
    } else {
      return 'Inconclusive';
    }
  }

  /**
   * Generates confidence explanation string based on score and distance from decision boundary.
   */
  function confidenceLabel(score, threshold) {
    var t = (typeof threshold === 'number' && threshold > 0.5) ? threshold : 0.70;
    var lowT = 1.0 - t;

    if (score >= 0.90) {
      return 'High confidence AI generation';
    } else if (score >= t) {
      return 'Moderate confidence AI generation';
    } else if (score <= 0.15) {
      return 'High confidence authentic media';
    } else if (score <= lowT) {
      return 'Moderate confidence authentic media';
    } else {
      return 'Uncertain / Boundary region';
    }
  }

  /**
   * Returns CSS class descriptor for UI color coding.
   */
  function confidenceClass(score, threshold) {
    var t = (typeof threshold === 'number' && threshold > 0.5) ? threshold : 0.70;
    var lowT = 1.0 - t;
    if (score >= t) {
      return 'dg-danger';
    } else if (score <= lowT) {
      return 'dg-safe';
    } else {
      return 'dg-warning';
    }
  }

  /**
   * Calculates normalized distance [0.0 - 1.0] from 0.5 boundary.
   */
  function computeConfidence(score) {
    if (typeof score !== 'number' || isNaN(score)) return 0;
    var clamped = Math.max(0, Math.min(1, score));
    return Math.round(Math.abs(clamped - 0.5) * 2 * 100) / 100;
  }

  /**
   * Validates whether an image element meets minimum resolution criteria for meaningful analysis.
   */
  function isImageWorthAnalysing(imgEl, minW, minH) {
    if (!imgEl) return false;

    var mw = minW || 100;
    var mh = minH || 100;

    // Support HTML5 Canvas elements (used in video frame extraction)
    var isCanvas = (imgEl.tagName === 'CANVAS') ||
                   (typeof HTMLCanvasElement !== 'undefined' && imgEl instanceof HTMLCanvasElement) ||
                   (typeof OffscreenCanvas !== 'undefined' && imgEl instanceof OffscreenCanvas) ||
                   (typeof imgEl.getContext === 'function' && typeof imgEl.width === 'number' && typeof imgEl.src === 'undefined');

    if (isCanvas) {
      var cw = imgEl.width || imgEl.clientWidth || 0;
      var ch = imgEl.height || imgEl.clientHeight || 0;
      return cw >= mw && ch >= mh;
    }

    // Filter transparent spacers or data tracking pixels first
    var src = (imgEl.src || imgEl.currentSrc || '').trim();
    if (!src || src.startsWith('data:image/svg') || src.length < 8) return false;

    // If the image hasn't finished loading, allow it (badge shows; actual
    // analysis happens on click, by which time the image should be loaded)
    if (!imgEl.complete && !imgEl.naturalWidth) return true;

    var w = imgEl.naturalWidth || imgEl.clientWidth || imgEl.width || 0;
    var h = imgEl.naturalHeight || imgEl.clientHeight || imgEl.height || 0;

    if (w < mw || h < mh) return false;

    return true;
  }

  /**
   * Validates whether a video element is eligible for frame extraction.
   */
  function isVideoWorthAnalysing(videoEl, minW, minH) {
    if (!videoEl) return false;
    var w = videoEl.videoWidth || videoEl.clientWidth || videoEl.width || 0;
    var h = videoEl.videoHeight || videoEl.clientHeight || videoEl.height || 0;
    var mw = minW || 120;
    var mh = minH || 120;
    if (w < mw || h < mh) return false;
    return true;
  }

  /**
   * Deterministic cache key generator for media elements.
   */
  function getElementKey(el) {
    if (!el) return '';
    var src = el.currentSrc || el.src || '';
    if (src) return src;
    var w = el.naturalWidth || el.videoWidth || el.clientWidth || el.width || 0;
    var h = el.naturalHeight || el.videoHeight || el.clientHeight || el.height || 0;
    return (el.tagName || 'MEDIA') + '_' + w + 'x' + h + '_' + (el.id || '');
  }

  /**
   * Tokenizes text into normalized lowercase alphanumeric tokens.
   */
  function tokenise(text) {
    if (!text || typeof text !== 'string') return [];
    var cleaned = text.toLowerCase().replace(/['’]/g, '');
    var matches = cleaned.match(/[a-z0-9]+/g);
    return matches || [];
  }

  /**
   * Extracts clean sentences from a body of text.
   */
  function extractSentences(text) {
    if (!text || typeof text !== 'string') return [];
    var sents = text.match(/[^.!?]+[.!?]+/g) || [];
    return sents.map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 0; });
  }

  /**
   * Measures synchronous or asynchronous execution time in milliseconds.
   */
  function measureTime(fn) {
    var start = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    try {
      var res = fn();
      if (res && typeof res.then === 'function') {
        return res.then(function (val) {
          var dur = ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - start;
          return { result: val, durationMs: Math.round(dur) };
        });
      }
      var duration = ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - start;
      return Promise.resolve({ result: res, durationMs: Math.round(duration) });
    } catch (err) {
      return Promise.reject(err);
    }
  }

  /**
   * Formats millisecond duration into a clean string.
   */
  function formatDuration(ms) {
    if (typeof ms !== 'number' || isNaN(ms)) return '0 ms';
    if (ms < 1000) return ms + ' ms';
    return (ms / 1000).toFixed(2) + ' s';
  }

  /**
   * Safe HTML string escaper.
   */
  function escapeHtml(str) {
    if (typeof str !== 'string') return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Extracts hostname safely from a URL.
   */
  function extractHostname(url) {
    if (!url || typeof url !== 'string') return 'local';
    try {
      var u = new URL(url);
      return u.hostname || 'local';
    } catch (e) {
      return 'local';
    }
  }

  return {
    VERSION: VERSION,
    getVerdict: getVerdict,
    confidenceLabel: confidenceLabel,
    confidenceClass: confidenceClass,
    computeConfidence: computeConfidence,
    isImageWorthAnalysing: isImageWorthAnalysing,
    isVideoWorthAnalysing: isVideoWorthAnalysing,
    getElementKey: getElementKey,
    tokenise: tokenise,
    extractSentences: extractSentences,
    measureTime: measureTime,
    formatDuration: formatDuration,
    escapeHtml: escapeHtml,
    extractHostname: extractHostname
  };
}));
