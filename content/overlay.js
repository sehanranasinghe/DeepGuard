

(function (root) {
  'use strict';

  var HOST_ID = 'deepguard-v2-root';
  var _shadowRoot = null;
  var _activeBadge = null;
  var _activePanel = null;
  var _targetElement = null;
  var _currentScanId = null;
  var _hideBadgeTimer = null;

  /**
   * Initializes or retrieves the extension's Shadow DOM host
   */
  function getShadowRoot() {
    if (_shadowRoot) return _shadowRoot;

    var hostEl = document.getElementById(HOST_ID);
    if (!hostEl) {
      hostEl = document.createElement('div');
      hostEl.id = HOST_ID;
      hostEl.style.position = 'absolute';
      hostEl.style.top = '0';
      hostEl.style.left = '0';
      hostEl.style.width = '0';
      hostEl.style.height = '0';
      hostEl.style.overflow = 'visible';
      hostEl.style.zIndex = '2147483647';
      document.documentElement.appendChild(hostEl);
    }

    _shadowRoot = hostEl.attachShadow({ mode: 'open' });

    // Link isolated CSS styles
    var cssUrl = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL)
      ? chrome.runtime.getURL('content/overlay.css')
      : 'content/overlay.css';

    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = cssUrl;
    _shadowRoot.appendChild(link);

    return _shadowRoot;
  }

  // ── Position Helper ─────────────────────────────────────────────────────────
  function getElementRect(el) {
    var r = el.getBoundingClientRect();
    var sx = window.scrollX || window.pageXOffset || 0;
    var sy = window.scrollY || window.pageYOffset || 0;
    return {
      top: r.top + sy,
      left: r.left + sx,
      right: r.right + sx,
      bottom: r.bottom + sy,
      width: r.width,
      height: r.height,
      viewportTop: r.top,
      viewportLeft: r.left
    };
  }

  // ── ⓘ Information Badge ─────────────────────────────────────────────────────
  function showMediaBadge(mediaEl, onTriggerAnalysis) {
    var shadow = getShadowRoot();
    clearTimeout(_hideBadgeTimer);

    if (_activeBadge && _targetElement === mediaEl) {
      return; // Already active for this element
    }

    hideBadge();
    _targetElement = mediaEl;

    var rect = getElementRect(mediaEl);

    var badge = document.createElement('div');
    badge.className = 'dg-media-badge';
    badge.title = 'DeepGuard v2: Click to inspect AI authenticity';
    badge.innerHTML =
      '<svg viewBox="0 0 24 24">' +
        '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>' +
      '</svg>';

    // Position at top-right of media element with 8px margin
    badge.style.top = Math.max(8, rect.top + 8) + 'px';
    badge.style.left = Math.max(8, rect.right - 36) + 'px';

    badge.addEventListener('mouseenter', function () {
      clearTimeout(_hideBadgeTimer);
    });

    badge.addEventListener('mouseleave', function () {
      scheduleHideBadge(200);
    });

    badge.addEventListener('click', function (e) {
      e.stopPropagation();
      e.preventDefault();
      if (onTriggerAnalysis) {
        showLoadingPanel(mediaEl);
        onTriggerAnalysis(mediaEl);
      }
    });

    shadow.appendChild(badge);
    _activeBadge = badge;
  }

  function scheduleHideBadge(delay) {
    clearTimeout(_hideBadgeTimer);
    _hideBadgeTimer = setTimeout(function () {
      hideBadge();
    }, delay || 250);
  }

  function hideBadge() {
    clearTimeout(_hideBadgeTimer);
    if (_activeBadge && _activeBadge.parentNode) {
      _activeBadge.parentNode.removeChild(_activeBadge);
    }
    _activeBadge = null;
  }

  // ── Loading State Panel ─────────────────────────────────────────────────────
  function showLoadingPanel(targetEl) {
    var shadow = getShadowRoot();
    hidePanel();

    var rect = getElementRect(targetEl);
    var panel = document.createElement('div');
    panel.className = 'dg-panel';

    panel.innerHTML =
      '<div class="dg-header">' +
        '<div class="dg-brand">' +
          '<svg class="dg-brand-icon" viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/></svg>' +
          'DeepGuard v2' +
        '</div>' +
        '<button class="dg-close-btn">&times;</button>' +
      '</div>' +
      '<div class="dg-loading-state">' +
        '<div class="dg-spinner"></div>' +
        '<div class="dg-loading-text">Running local on-device inference...</div>' +
      '</div>';

    panel.querySelector('.dg-close-btn').addEventListener('click', hidePanel);
    positionPanel(panel, rect);
    shadow.appendChild(panel);
    _activePanel = panel;
  }

  // ── Verdict Display Panel ───────────────────────────────────────────────────
  function showVerdictPanel(targetEl, result) {
    var shadow = getShadowRoot();
    hidePanel();

    if (!result) return;
    _currentScanId = result.id || null;

    var rect = getElementRect(targetEl);
    var panel = document.createElement('div');
    panel.className = 'dg-panel';

    var score = typeof result.score === 'number' ? result.score : 0;
    var pct = Math.round(score * 100);
    var verdict = result.verdict || 'Inconclusive';
    var isSkip = !!result.skipped;

    var utils = (typeof DeepGuardUtils !== 'undefined') ? DeepGuardUtils : {
      confidenceClass: function (s) { return s >= 0.7 ? 'dg-danger' : s <= 0.3 ? 'dg-safe' : 'dg-warning'; }
    };
    var cls = isSkip ? 'dg-warning' : utils.confidenceClass(score);

    var mediaLabel = (result.mediaType || 'Image').toUpperCase();

    // Bars HTML
    var barsHtml = '';
    if (!isSkip && typeof result.pReal === 'number' && !isNaN(result.pReal) && typeof result.pAi === 'number' && !isNaN(result.pAi)) {
      barsHtml =
        '<div class="dg-bars-container">' +
          '<div class="dg-bar-row">' +
            '<div class="dg-bar-labels"><span>AI Probability</span><strong>' + Math.round(result.pAi * 100) + '%</strong></div>' +
            '<div class="dg-bar-track"><div class="dg-bar-fill dg-ai" style="width:' + Math.round(result.pAi * 100) + '%"></div></div>' +
          '</div>' +
          '<div class="dg-bar-row">' +
            '<div class="dg-bar-labels"><span>Real / Authentic</span><strong>' + Math.round(result.pReal * 100) + '%</strong></div>' +
            '<div class="dg-bar-track"><div class="dg-bar-fill dg-real" style="width:' + Math.round(result.pReal * 100) + '%"></div></div>' +
          '</div>' +
        '</div>';
    } else if (result.details && result.details.features) {
      var f = result.details.features;
      barsHtml =
        '<div class="dg-bars-container">' +
          '<div class="dg-bar-row">' +
            '<div class="dg-bar-labels"><span>Sentence Uniformity</span><strong>' + Math.round((f.burstiness || 0) * 100) + '%</strong></div>' +
            '<div class="dg-bar-track"><div class="dg-bar-fill dg-signal" style="width:' + Math.round((f.burstiness || 0) * 100) + '%"></div></div>' +
          '</div>' +
          '<div class="dg-bar-row">' +
            '<div class="dg-bar-labels"><span>Vocabulary Repetition</span><strong>' + Math.round((f.vocabDiversity || 0) * 100) + '%</strong></div>' +
            '<div class="dg-bar-track"><div class="dg-bar-fill dg-signal" style="width:' + Math.round((f.vocabDiversity || 0) * 100) + '%"></div></div>' +
          '</div>' +
        '</div>';
    }

    panel.innerHTML =
      '<div class="dg-header">' +
        '<div class="dg-brand">' +
          '<svg class="dg-brand-icon" viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/></svg>' +
          'DeepGuard v2' +
        '</div>' +
        '<button class="dg-close-btn">&times;</button>' +
      '</div>' +
      '<div class="dg-verdict-banner">' +
        '<div class="dg-score-circle ' + cls + '">' +
          (isSkip || result.score === null ? '—' : pct + '%') +
          '<span class="label">' + (isSkip ? 'SKIP' : 'AI Prob') + '</span>' +
        '</div>' +
        '<div class="dg-verdict-info">' +
          '<div class="dg-verdict-title ' + cls + '">' + verdict + '</div>' +
          '<div class="dg-media-meta">' + mediaLabel + ' &bull; ' + (result.label || '') + '</div>' +
        '</div>' +
      '</div>' +
      barsHtml +
      '<div class="dg-explanation">' + (result.explanation || 'Analysis completed.') + '</div>' +
      '<div class="dg-details-grid">' +
        '<span>Model: <strong>' + (result.modelVersion || 'Local Model') + '</strong></span>' +
        '<span>Time: <strong>' + (result.durationMs || 0) + ' ms</strong></span>' +
        '<span>Confidence: <strong>' + Math.round((result.confidence || 0) * 100) + '%</strong></span>' +
        '<span>Origin: <strong>' + (result.hostname || 'local') + '</strong></span>' +
      '</div>' +
      '<div class="dg-feedback-area">' +
        '<div class="dg-actions">' +
          '<button class="dg-btn dg-btn-ai" data-label="ai">&#9888; Report as AI</button>' +
          '<button class="dg-btn dg-btn-real" data-label="not_ai">&#10003; Report as Real</button>' +
        '</div>' +
      '</div>' +
      '<p class="dg-privacy-note">&#128274; Evaluated locally on-device. Zero data leaves your browser.</p>';

    // Close action
    panel.querySelector('.dg-close-btn').addEventListener('click', hidePanel);

    // Feedback actions
    var fbArea = panel.querySelector('.dg-feedback-area');
    panel.querySelectorAll('[data-label]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var label = btn.getAttribute('data-label');
        var storage = (typeof DeepGuardStorage !== 'undefined') ? DeepGuardStorage : null;
        if (storage) {
          storage.recordFeedback({
            scanId: _currentScanId,
            userLabel: label
          }).then(function () {
            fbArea.innerHTML =
              '<div class="dg-feedback-confirm">' +
                (label === 'ai' ? '&#9888; Recorded as AI — thank you!' : '&#10003; Recorded as Authentic — thank you!') +
              '</div>';
          }).catch(function (e) {
            console.warn('[DeepGuard:Feedback] Error recording feedback:', e);
          });
        }
      });
    });

    positionPanel(panel, rect);
    shadow.appendChild(panel);
    _activePanel = panel;
  }

  function positionPanel(panel, rect) {
    var pw = 320;
    var ph = 260;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var sx = window.scrollX || window.pageXOffset || 0;
    var sy = window.scrollY || window.pageYOffset || 0;

    // Prefer displaying on the right of the media
    var left = rect.right + 10;
    if (left + pw > vw + sx - 12) {
      left = rect.left - pw - 10; // Flip to left
    }
    left = Math.max(sx + 10, left);

    var top = rect.top;
    if (top + ph > vh + sy - 12) {
      top = vh + sy - ph - 12;
    }
    top = Math.max(sy + 10, top);

    panel.style.left = left + 'px';
    panel.style.top = top + 'px';
  }

  function hidePanel() {
    if (_activePanel && _activePanel.parentNode) {
      _activePanel.parentNode.removeChild(_activePanel);
    }
    _activePanel = null;
  }

  function hideAll() {
    hideBadge();
    hidePanel();
  }

  // Export to global scope so content.js can access DeepGuardOverlay
  root.DeepGuardOverlay = {
    showMediaBadge: showMediaBadge,
    scheduleHideBadge: scheduleHideBadge,
    hideBadge: hideBadge,
    showLoadingPanel: showLoadingPanel,
    showVerdictPanel: showVerdictPanel,
    hidePanel: hidePanel,
    hideAll: hideAll
  };
}(typeof self !== 'undefined' ? self : this));
