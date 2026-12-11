

(function () {
  'use strict';

  var _settings = null;
  var _observedElements = new WeakSet();

  function loadSettings() {
    if (typeof DeepGuardStorage !== 'undefined') {
      return DeepGuardStorage.getSettings().then(function (s) {
        _settings = s;
        return s;
      });
    }
    _settings = { enabled: true, scanImages: true, scanVideos: true, scanText: true, showInfoIcon: true };
    return Promise.resolve(_settings);
  }

  // ── Element Binding ─────────────────────────────────────────────────────────
  function bindMediaElement(el) {
    if (!el || _observedElements.has(el)) return;
    _observedElements.add(el);

    var isImg = el.tagName === 'IMG';
    var isVid = el.tagName === 'VIDEO';

    if (!isImg && !isVid) return;

    console.debug('[DeepGuard] Bound', el.tagName, el.src || el.currentSrc || '(no src)');

    el.addEventListener('mouseenter', function () {
      if (!_settings || !_settings.enabled || !_settings.showInfoIcon) {
        console.debug('[DeepGuard] mouseenter skipped — settings:', _settings);
        return;
      }
      if (isImg && !_settings.scanImages) return;
      if (isVid && !_settings.scanVideos) return;

      var utils = (typeof DeepGuardUtils !== 'undefined') ? DeepGuardUtils : null;
      if (utils) {
        if (isImg && !utils.isImageWorthAnalysing(el)) {
          console.debug('[DeepGuard] Image skipped (too small/invalid):', el.src);
          return;
        }
        if (isVid && !utils.isVideoWorthAnalysing(el)) {
          console.debug('[DeepGuard] Video skipped (too small/invalid)');
          return;
        }
      }

      var overlay = (typeof DeepGuardOverlay !== 'undefined') ? DeepGuardOverlay : null;
      if (!overlay) {
        console.warn('[DeepGuard] DeepGuardOverlay is not available!');
        return;
      }

      console.debug('[DeepGuard] Showing badge for', el.tagName, el.src && el.src.substring(0, 80));

      overlay.showMediaBadge(el, function (targetEl) {
        try {
          if (isImg && typeof ImageDetector !== 'undefined') {
            ImageDetector.analyseImage(targetEl).then(function (result) {
              overlay.showVerdictPanel(targetEl, result);
            }).catch(function (err) {
              console.error('[DeepGuard] Image analysis error:', err);
              overlay.showVerdictPanel(targetEl, {
                verdict: 'Inconclusive',
                explanation: 'Analysis failed: ' + (err.message || err),
                score: null, pReal: null, pAi: null,
                mediaType: 'image', skipped: true
              });
            });
          } else if (isVid && typeof VideoDetector !== 'undefined') {
            VideoDetector.analyseVideo(targetEl).then(function (result) {
              overlay.showVerdictPanel(targetEl, result);
            }).catch(function (err) {
              console.error('[DeepGuard] Video analysis error:', err);
              overlay.showVerdictPanel(targetEl, {
                verdict: 'Inconclusive',
                explanation: 'Analysis failed: ' + (err.message || err),
                score: null, pReal: null, pAi: null,
                mediaType: 'video', skipped: true
              });
            });
          } else {
            console.warn('[DeepGuard] No detector available for', el.tagName);
          }
        } catch (err) {
          console.error('[DeepGuard] Unexpected analysis error:', err);
        }
      });
    });

    el.addEventListener('mouseleave', function () {
      var overlay = (typeof DeepGuardOverlay !== 'undefined') ? DeepGuardOverlay : null;
      if (overlay) {
        overlay.scheduleHideBadge(250);
      }
    });
  }

  // ── Initial Page Scan ───────────────────────────────────────────────────────
  function scanPageMedia() {
    var images = document.querySelectorAll('img');
    images.forEach(function (img) { bindMediaElement(img); });

    var videos = document.querySelectorAll('video');
    videos.forEach(function (vid) { bindMediaElement(vid); });
  }

  // ── MutationObserver for Dynamic Content ────────────────────────────────────
  function setupMutationObserver() {
    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var mut = mutations[i];
        if (mut.addedNodes && mut.addedNodes.length) {
          for (var j = 0; j < mut.addedNodes.length; j++) {
            var node = mut.addedNodes[j];
            if (node.nodeType === Node.ELEMENT_NODE) {
              if (node.tagName === 'IMG' || node.tagName === 'VIDEO') {
                bindMediaElement(node);
              } else {
                var childImgs = node.querySelectorAll('img');
                childImgs.forEach(function (img) { bindMediaElement(img); });
                var childVids = node.querySelectorAll('video');
                childVids.forEach(function (vid) { bindMediaElement(vid); });
              }
            }
          }
        }
      }
    });

    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  // ── Context Menu & Runtime Messaging ────────────────────────────────────────
  function setupMessageListener() {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessage) return;

    chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
      if (!message || !message.action) return false;

      if (message.action === 'CONTEXT_ANALYZE_TEXT') {
        var text = message.text || '';
        if (typeof TextDetector !== 'undefined') {
          TextDetector.analyseText(text).then(function (result) {
            // Display panel near selection
            var selection = window.getSelection();
            var targetRect = {
              top: window.scrollY + 100,
              left: window.scrollX + (window.innerWidth / 2) - 160,
              right: window.scrollX + (window.innerWidth / 2) + 160,
              bottom: window.scrollY + 200,
              width: 320,
              height: 100
            };

            if (selection && selection.rangeCount > 0) {
              var range = selection.getRangeAt(0);
              var clientRect = range.getBoundingClientRect();
              if (clientRect.width > 0) {
                targetRect = {
                  top: clientRect.top + window.scrollY,
                  left: clientRect.left + window.scrollX,
                  right: clientRect.right + window.scrollX,
                  bottom: clientRect.bottom + window.scrollY,
                  width: clientRect.width,
                  height: clientRect.height
                };
              }
            }

            var dummyEl = document.createElement('div');
            dummyEl.style.position = 'absolute';
            dummyEl.style.top = targetRect.top + 'px';
            dummyEl.style.left = targetRect.left + 'px';
            dummyEl.style.width = targetRect.width + 'px';
            dummyEl.style.height = targetRect.height + 'px';

            if (typeof DeepGuardOverlay !== 'undefined') {
              DeepGuardOverlay.showVerdictPanel(dummyEl, result);
            }
            sendResponse({ success: true, result: result });
          });
        }
        return true; // async sendResponse
      }

      if (message.action === 'SETTINGS_UPDATED') {
        _settings = Object.assign({}, _settings, message.settings || {});
        sendResponse({ success: true });
        return false;
      }

      if (message.action === 'GET_PAGE_MEDIA_COUNT') {
        var imgCount = document.querySelectorAll('img').length;
        var vidCount = document.querySelectorAll('video').length;
        sendResponse({ images: imgCount, videos: vidCount });
        return false;
      }

      return false;
    });
  }

  // ── Initialization ──────────────────────────────────────────────────────────
  loadSettings().then(function () {
    console.info('[DeepGuard v2] Content script initialized. Settings:', JSON.stringify(_settings));
    console.info('[DeepGuard v2] Globals available:',
      'DeepGuardOverlay=' + (typeof DeepGuardOverlay !== 'undefined'),
      'DeepGuardUtils=' + (typeof DeepGuardUtils !== 'undefined'),
      'ImageDetector=' + (typeof ImageDetector !== 'undefined'),
      'VideoDetector=' + (typeof VideoDetector !== 'undefined'),
      'TextDetector=' + (typeof TextDetector !== 'undefined'),
      'DeepGuardStorage=' + (typeof DeepGuardStorage !== 'undefined')
    );

    scanPageMedia();
    setupMutationObserver();
    setupMessageListener();

    // Re-scan after full page load in case images were still loading at document_idle
    window.addEventListener('load', function () {
      console.debug('[DeepGuard v2] Window load fired — re-scanning media.');
      scanPageMedia();
    });
  });
}());
