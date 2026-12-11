
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TextDetector = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MIN_CHARS = 150;
  var MIN_WORDS = 25;
  var CACHE_MAX = 100;

  var WEIGHTS = {
    burstiness: 0.25,
    ttr: 0.20,
    sentLenVar: 0.15,
    repetition: 0.20,
    punctDensity: 0.10,
    paraUniform: 0.10
  };

  var _cache = {};
  var _cacheKeys = [];

  function cacheGet(k) { return k ? (_cache[k] || null) : null; }
  function cacheSet(k, v) {
    if (!k) return;
    if (_cacheKeys.length >= CACHE_MAX) {
      delete _cache[_cacheKeys.shift()];
    }
    _cache[k] = v;
    _cacheKeys.push(k);
  }
  function clearCache() {
    _cache = {};
    _cacheKeys = [];
  }

  // ── Heuristic 1: Sentence Length Burstiness ─────────────────────────────────
  // Human writing varies rhythmically between very short and lengthy sentences (high CV).
  // Generative AI outputs commonly have tightly clustered sentence lengths (low CV).
  function computeBurstiness(sentences) {
    if (!sentences || sentences.length < 3) return 0.50;
    var lengths = sentences.map(function (s) {
      return s.trim().split(/\s+/).filter(Boolean).length;
    });
    var sum = lengths.reduce(function (a, b) { return a + b; }, 0);
    var mean = sum / lengths.length;
    if (mean === 0) return 0.50;

    var variance = lengths.reduce(function (a, b) { return a + Math.pow(b - mean, 2); }, 0) / lengths.length;
    var cv = Math.sqrt(variance) / mean; // Coefficient of variation

    // Lower CV means more uniform (more AI-like)
    return Math.max(0, Math.min(1, 1.0 - (cv / 0.70)));
  }

  // ── Heuristic 2: Type-Token Ratio (TTR) ─────────────────────────────────────
  // Evaluates unique vocabulary ratio. Repetitive vocabulary patterns -> higher AI score.
  function computeTTR(tokens) {
    if (!tokens || tokens.length < MIN_WORDS) return 0.50;
    var unique = {};
    for (var i = 0; i < tokens.length; i++) {
      unique[tokens[i]] = true;
    }
    var uniqueCount = Object.keys(unique).length;
    var ratio = uniqueCount / tokens.length;

    // Normal prose TTR for 100-300 words is typically 0.60-0.75.
    // Lower TTR (< 0.50) indicates high lexical repetition
    return Math.max(0, Math.min(1, (0.65 - ratio) / 0.25 + 0.40));
  }

  // ── Heuristic 3: Sentence Length Dispersion ─────────────────────────────────
  function computeSentenceVariance(sentences) {
    if (!sentences || sentences.length < 3) return 0.50;
    var charLengths = sentences.map(function (s) { return s.length; });
    var sum = charLengths.reduce(function (a, b) { return a + b; }, 0);
    var mean = sum / charLengths.length;
    var variance = charLengths.reduce(function (a, b) { return a + Math.pow(b - mean, 2); }, 0) / charLengths.length;
    var stdDev = Math.sqrt(variance);

    // Standard deviation under 30 characters indicates highly robotic pacing
    return Math.max(0, Math.min(1, 1.0 - (stdDev / 75.0)));
  }

  // ── Heuristic 4: Trigram Repetition ─────────────────────────────────────────
  function computeNgramRepetition(tokens) {
    if (!tokens || tokens.length < 30) return 0.50;
    var trigrams = {};
    var totalTrigrams = tokens.length - 2;

    for (var i = 0; i < totalTrigrams; i++) {
      var tri = tokens[i] + ' ' + tokens[i + 1] + ' ' + tokens[i + 2];
      trigrams[tri] = (trigrams[tri] || 0) + 1;
    }

    var repeatedCount = 0;
    var keys = Object.keys(trigrams);
    for (var k = 0; k < keys.length; k++) {
      if (trigrams[keys[k]] > 1) repeatedCount++;
    }

    var repRatio = repeatedCount / Math.max(1, keys.length);
    return Math.max(0, Math.min(1, repRatio * 5.0));
  }

  // ── Heuristic 5: Punctuation Rhythm ─────────────────────────────────────────
  function computePunctuationConsistency(text, wordCount) {
    var puncts = (text.match(/[,;:\-\—()]/g) || []).length;
    if (wordCount < MIN_WORDS) return 0.50;
    var density = puncts / wordCount;

    // Typical human text fluctuates between 0.04 and 0.18.
    // AI text clusters unnaturally close to 0.10.
    var deviation = Math.abs(density - 0.10);
    return Math.max(0, Math.min(1, 1.0 - (deviation * 7.5)));
  }

  // ── Heuristic 6: Paragraph Uniformity ───────────────────────────────────────
  function computeParagraphUniformity(text) {
    var paras = text.split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(function (p) { return p.length > 40; });
    if (paras.length < 3) return 0.50;

    var lens = paras.map(function (p) { return p.length; });
    var mean = lens.reduce(function (a, b) { return a + b; }, 0) / lens.length;
    var variance = lens.reduce(function (a, b) { return a + Math.pow(b - mean, 2); }, 0) / lens.length;
    var cv = Math.sqrt(variance) / (mean || 1);

    return Math.max(0, Math.min(1, 1.0 - (cv / 0.45)));
  }

  // ── Composite Score Computation ─────────────────────────────────────────────
  function evaluateTextSignals(text) {
    var utils = (typeof DeepGuardUtils !== 'undefined') ? DeepGuardUtils : require('./deepguard-utils');

    var sentences = utils.extractSentences(text);
    var tokens = utils.tokenise(text);
    var wordCount = tokens.length;

    var bursty = computeBurstiness(sentences);
    var ttr = computeTTR(tokens);
    var slv = computeSentenceVariance(sentences);
    var rep = computeNgramRepetition(tokens);
    var punct = computePunctuationConsistency(text, wordCount);
    var para = computeParagraphUniformity(text);

    var compositeScore = (
      bursty * WEIGHTS.burstiness +
      ttr * WEIGHTS.ttr +
      slv * WEIGHTS.sentLenVar +
      rep * WEIGHTS.repetition +
      punct * WEIGHTS.punctDensity +
      para * WEIGHTS.paraUniform
    );

    compositeScore = Math.max(0, Math.min(1, compositeScore));

    return {
      score: Math.round(compositeScore * 1000) / 1000,
      wordCount: wordCount,
      sentenceCount: sentences.length,
      features: {
        burstiness: Math.round(bursty * 100) / 100,
        vocabDiversity: Math.round(ttr * 100) / 100,
        sentenceVariance: Math.round(slv * 100) / 100,
        phraseRepetition: Math.round(rep * 100) / 100,
        punctuationRhythm: Math.round(punct * 100) / 100,
        paragraphUniformity: Math.round(para * 100) / 100
      }
    };
  }

  function buildTextExplanation(score, verdict, features) {
    var signals = [];
    if (features.burstiness > 0.65) signals.push('monotonous sentence pacing');
    if (features.vocabDiversity > 0.65) signals.push('low vocabulary variation');
    if (features.phraseRepetition > 0.50) signals.push('repeated phrase structures');
    if (features.paragraphUniformity > 0.65) signals.push('symmetrical paragraph sizing');

    var rationale = '';
    if (verdict === 'Likely AI-generated') {
      rationale = 'Linguistic heuristics detected strong uniformity: ' + (signals.join(', ') || 'structured syntax patterns') + '.';
    } else if (verdict === 'Likely real') {
      rationale = 'Text exhibits natural human variation in sentence length, vocabulary diversity, and structural cadence.';
    } else {
      rationale = 'Analysis produced balanced signals without dominant AI or human stylistic markers.';
    }

    return rationale + ' (Heuristic estimate based on statistical regularity; not proof of authorship).';
  }

  // ── Public API ──────────────────────────────────────────────────────────────
  function analyseText(rawText, customThreshold) {
    var utils = (typeof DeepGuardUtils !== 'undefined') ? DeepGuardUtils : require('./deepguard-utils');
    var storage = (typeof DeepGuardStorage !== 'undefined') ? DeepGuardStorage : require('./storage');

    if (!rawText || typeof rawText !== 'string' || rawText.trim().length < MIN_CHARS) {
      return Promise.resolve({
        mediaType: 'text',
        score: null,
        verdict: 'Inconclusive',
        label: 'Text too short',
        explanation: 'Selected text must contain at least ' + MIN_CHARS + ' characters (' + MIN_WORDS + ' words) for meaningful statistical evaluation.',
        durationMs: 0,
        skipped: true,
        status: 'skipped'
      });
    }

    var text = rawText.trim();
    var cacheKey = text.substring(0, 120);
    var cached = cacheGet(cacheKey);
    if (cached) return Promise.resolve(cached);

    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

    return storage.getSettings().then(function (settings) {
      if (settings.enabled === false || settings.scanText === false) {
        return {
          mediaType: 'text',
          score: null,
          verdict: 'Disabled',
          label: 'Detector disabled',
          explanation: 'Text analysis is currently disabled in settings.',
          durationMs: 0,
          skipped: true,
          status: 'disabled'
        };
      }

      var threshold = (typeof customThreshold === 'number') ? customThreshold : (settings.confidenceThreshold || 0.70);

      var evalResult = evaluateTextSignals(text);
      var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      var durationMs = Math.round(t1 - t0);

      var score = evalResult.score;
      var verdict = utils.getVerdict(score, threshold);
      var explanation = buildTextExplanation(score, verdict, evalResult.features);

      var scanRecord = {
        mediaType: 'text',
        score: score,
        pReal: Math.round((1 - score) * 1000) / 1000,
        pAi: score,
        confidence: utils.computeConfidence(score),
        threshold: threshold,
        verdict: verdict,
        label: utils.confidenceLabel(score, threshold),
        explanation: explanation,
        durationMs: durationMs,
        modelVersion: 'Statistical Heuristics (v2.0)',
        detectorVersion: 'DeepGuard v2.0',
        status: verdict === 'Inconclusive' ? 'inconclusive' : 'success',
        details: {
          wordCount: evalResult.wordCount,
          sentenceCount: evalResult.sentenceCount,
          features: evalResult.features
        }
      };

      cacheSet(cacheKey, scanRecord);

      // Persist to IndexedDB before returning so scanRecord.id is populated for feedback
      return storage.recordScan(scanRecord).then(function (saved) {
        if (saved && saved.id) scanRecord.id = saved.id;
        return scanRecord;
      }).catch(function (e) {
        console.warn('[DeepGuard:Text] Save error:', e.message);
        return scanRecord;
      });
    });
  }

  return {
    analyseText: analyseText,
    evaluateTextSignals: evaluateTextSignals,
    clearCache: clearCache
  };
}));
