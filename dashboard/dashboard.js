

'use strict';

document.addEventListener('DOMContentLoaded', function () {
  // Navigation elements
  var navItems = document.querySelectorAll('.nav-item');
  var tabPanes = document.querySelectorAll('.tab-pane');
  var pageHeading = document.getElementById('page-heading');
  var pageSubheading = document.getElementById('page-subheading');

  // Overview elements
  var cardTotal = document.getElementById('card-total-scans');
  var cardAi = document.getElementById('card-ai-scans');
  var cardAiPct = document.getElementById('card-ai-pct');
  var cardReal = document.getElementById('card-real-scans');
  var cardRealPct = document.getElementById('card-real-pct');
  var cardInconclusive = document.getElementById('card-inconclusive-scans');
  var cardInconclusivePct = document.getElementById('card-inconclusive-pct');
  var cardAvgLatency = document.getElementById('card-avg-latency');
  var cardAgreementRate = document.getElementById('card-agreement-rate');
  var cardFeedbackCount = document.getElementById('card-feedback-count');

  var distImgCount = document.getElementById('dist-img-count');
  var distImgBar = document.getElementById('dist-img-bar');
  var distVidCount = document.getElementById('dist-vid-count');
  var distVidBar = document.getElementById('dist-vid-bar');
  var distTxtCount = document.getElementById('dist-txt-count');
  var distTxtBar = document.getElementById('dist-txt-bar');

  // History elements
  var filterSearch = document.getElementById('filter-search');
  var filterMedia = document.getElementById('filter-media');
  var filterVerdict = document.getElementById('filter-verdict');
  var historyTbody = document.getElementById('history-tbody');

  // Feedback elements
  var feedbackTbody = document.getElementById('feedback-tbody');

  // Settings elements
  var setThreshold = document.getElementById('set-threshold');
  var setThresholdVal = document.getElementById('set-threshold-val');
  var setVideoFrames = document.getElementById('set-video-frames');
  var setVideoFramesVal = document.getElementById('set-video-frames-val');
  var btnSaveSettings = document.getElementById('btn-save-settings');
  var saveStatus = document.getElementById('save-status');

  // Export & Danger actions
  var btnExportCsv = document.getElementById('btn-export-csv');
  var btnExportJson = document.getElementById('btn-export-json');
  var btnClearHistory = document.getElementById('btn-clear-history');

  // Modals
  var detailsModal = document.getElementById('details-modal');
  var modalTitle = document.getElementById('modal-title');
  var modalContent = document.getElementById('modal-content');
  var confirmModal = document.getElementById('confirm-modal');
  var btnCancelClear = document.getElementById('btn-cancel-clear');
  var btnConfirmClear = document.getElementById('btn-confirm-clear');

  var btnRefresh = document.getElementById('btn-refresh');

  // ── Tab Switching ───────────────────────────────────────────────────────────
  navItems.forEach(function (btn) {
    btn.addEventListener('click', function () {
      navItems.forEach(function (n) { n.classList.remove('active'); });
      tabPanes.forEach(function (p) { p.classList.remove('active'); });

      btn.classList.add('active');
      var targetId = btn.getAttribute('data-tab');
      document.getElementById(targetId).classList.add('active');

      if (targetId === 'tab-overview') {
        pageHeading.textContent = 'Overview & Analytics';
        pageSubheading.textContent = 'Aggregated insights computed directly from local on-device records.';
        loadOverview();
      } else if (targetId === 'tab-history') {
        pageHeading.textContent = 'Scan History Log';
        pageSubheading.textContent = 'Inspect, search, and filter individual media classification records.';
        loadHistory();
      } else if (targetId === 'tab-feedback') {
        pageHeading.textContent = 'User Feedback & Verification';
        pageSubheading.textContent = 'Records of user agreement and reported classification errors.';
        loadFeedback();
      } else if (targetId === 'tab-settings') {
        pageHeading.textContent = 'Settings & Data Export';
        pageSubheading.textContent = 'Configure decision boundaries, manage local privacy, and export metadata.';
        loadSettings();
      }
    });
  });

  // ── Load Overview Tab ───────────────────────────────────────────────────────
  function loadOverview() {
    DeepGuardStorage.getStats().then(function (stats) {
      var total = stats.totalScans || 0;
      cardTotal.textContent = total;

      cardAi.textContent = stats.detectedAi || 0;
      var aiPct = total > 0 ? Math.round((stats.detectedAi / total) * 100) : 0;
      cardAiPct.textContent = aiPct + '% of scans';

      cardReal.textContent = stats.detectedReal || 0;
      var realPct = total > 0 ? Math.round((stats.detectedReal / total) * 100) : 0;
      cardRealPct.textContent = realPct + '% of scans';

      cardInconclusive.textContent = stats.inconclusive || 0;
      var incPct = total > 0 ? Math.round((stats.inconclusive / total) * 100) : 0;
      cardInconclusivePct.textContent = incPct + '% of scans';

      cardAvgLatency.textContent = (stats.avgLatencyMs || 0) + ' ms';

      if (stats.agreementRate !== null) {
        cardAgreementRate.textContent = stats.agreementRate + '%';
      } else {
        cardAgreementRate.textContent = '—';
      }
      cardFeedbackCount.textContent = (stats.feedbackTotal || 0) + ' feedback reports';

      // Media breakdown bars
      distImgCount.textContent = stats.images || 0;
      distVidCount.textContent = stats.videos || 0;
      distTxtCount.textContent = stats.texts || 0;

      var maxMedia = Math.max(stats.images || 0, stats.videos || 0, stats.texts || 0, 1);
      distImgBar.style.width = Math.round(((stats.images || 0) / maxMedia) * 100) + '%';
      distVidBar.style.width = Math.round(((stats.videos || 0) / maxMedia) * 100) + '%';
      distTxtBar.style.width = Math.round(((stats.texts || 0) / maxMedia) * 100) + '%';
    });
  }

  // ── Load History Tab ────────────────────────────────────────────────────────
  function loadHistory() {
    var search = (filterSearch.value || '').trim();
    var mediaType = filterMedia.value || null;
    var verdict = filterVerdict.value || null;

    DeepGuardStorage.getScans({
      search: search,
      mediaType: mediaType,
      verdict: verdict,
      limit: 200
    }).then(function (scans) {
      if (!scans || scans.length === 0) {
        historyTbody.innerHTML = '<tr><td colspan="9" class="text-center py-4 text-muted">No scan records match the current filters.</td></tr>';
        return;
      }

      historyTbody.innerHTML = '';
      scans.forEach(function (s) {
        var tr = document.createElement('tr');

        var dateStr = new Date(s.timestamp).toLocaleString();
        var typeIcon = s.mediaType === 'video' ? '&#127916; Video' : (s.mediaType === 'text' ? '&#128221; Text' : '&#128444; Image');

        var cls = s.verdict === 'Likely AI-generated' ? 'pill-danger' : (s.verdict === 'Likely real' ? 'pill-safe' : 'pill-warning');
        var aiPct = s.score !== null ? Math.round(s.score * 100) + '%' : '—';
        var realPct = s.pReal !== null ? Math.round(s.pReal * 100) + '%' : '—';

        var fbStr = s.userFeedback ? (s.userFeedback === 'ai' ? '&#9888; Reported AI' : '&#10003; Marked Real') : '<span style="color:#64748b">—</span>';

        tr.innerHTML =
          '<td>' + dateStr + '</td>' +
          '<td>' + typeIcon + '</td>' +
          '<td><span class="pill-status ' + cls + '">' + DeepGuardUtils.escapeHtml(s.verdict) + '</span></td>' +
          '<td><strong>' + aiPct + '</strong></td>' +
          '<td>' + realPct + '</td>' +
          '<td>' + DeepGuardUtils.escapeHtml(s.hostname || 'local') + '</td>' +
          '<td>' + (s.durationMs || 0) + ' ms</td>' +
          '<td>' + fbStr + '</td>' +
          '<td><button class="btn-view" data-id="' + s.id + '">View</button></td>';

        historyTbody.appendChild(tr);
      });

      // View details click handlers
      historyTbody.querySelectorAll('.btn-view').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-id');
          openScanDetails(id);
        });
      });
    });
  }

  // Filter change events
  filterSearch.addEventListener('input', debounce(loadHistory, 300));
  filterMedia.addEventListener('change', loadHistory);
  filterVerdict.addEventListener('change', loadHistory);

  // ── Load Feedback Tab ───────────────────────────────────────────────────────
  function loadFeedback() {
    DeepGuardStorage.getFeedback(200).then(function (feedbackList) {
      if (!feedbackList || feedbackList.length === 0) {
        feedbackTbody.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-muted">No user feedback submitted yet.</td></tr>';
        return;
      }

      feedbackTbody.innerHTML = '';
      feedbackList.forEach(function (fb) {
        var tr = document.createElement('tr');
        var dateStr = new Date(fb.timestamp).toLocaleString();
        var labelStr = fb.userLabel === 'ai'
          ? '<span class="pill-status pill-danger">&#9888; Reported as AI</span>'
          : '<span class="pill-status pill-safe">&#10003; Marked as Real</span>';

        tr.innerHTML =
          '<td>' + dateStr + '</td>' +
          '<td><code>' + DeepGuardUtils.escapeHtml(fb.scanId || 'Manual') + '</code></td>' +
          '<td>' + labelStr + '</td>' +
          '<td><span style="color:#34d399;">Recorded locally</span></td>';

        feedbackTbody.appendChild(tr);
      });
    });
  }

  // ── Load Settings Tab ───────────────────────────────────────────────────────
  function loadSettings() {
    DeepGuardStorage.getSettings().then(function (s) {
      var thr = Math.round((s.confidenceThreshold || 0.70) * 100);
      setThreshold.value = thr;
      setThresholdVal.textContent = thr + '%';

      var frames = s.maxVideoFrames || 8;
      setVideoFrames.value = frames;
      setVideoFramesVal.textContent = frames + ' frames';
    });
  }

  setThreshold.addEventListener('input', function () {
    setThresholdVal.textContent = this.value + '%';
  });

  setVideoFrames.addEventListener('input', function () {
    setVideoFramesVal.textContent = this.value + ' frames';
  });

  btnSaveSettings.addEventListener('click', function () {
    var newSettings = {
      confidenceThreshold: parseInt(setThreshold.value, 10) / 100,
      maxVideoFrames: parseInt(setVideoFrames.value, 10)
    };

    DeepGuardStorage.saveSettings(newSettings).then(function (saved) {
      saveStatus.textContent = '✓ Settings successfully saved!';
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: 'SETTINGS_UPDATED', payload: saved });
      }
      setTimeout(function () { saveStatus.textContent = ''; }, 2500);
    });
  });

  // ── Scan Details Modal ──────────────────────────────────────────────────────
  function openScanDetails(id) {
    DeepGuardStorage.getScanById(id).then(function (scan) {
      if (!scan) return;
      modalTitle.textContent = 'Scan Detail: ' + scan.id;

      var cls = scan.verdict === 'Likely AI-generated' ? 'pill-danger' : (scan.verdict === 'Likely real' ? 'pill-safe' : 'pill-warning');

      var detailsJson = scan.details ? JSON.stringify(scan.details, null, 2) : 'None';

      modalContent.innerHTML =
        '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">' +
          '<span class="pill-status ' + cls + '" style="font-size:13px; padding:4px 10px;">' + DeepGuardUtils.escapeHtml(scan.verdict) + '</span>' +
          '<span style="color:#94a3b8; font-size:12px;">' + new Date(scan.timestamp).toLocaleString() + '</span>' +
        '</div>' +
        '<div style="background:#111c35; border-radius:8px; padding:12px; margin-bottom:12px;">' +
          '<p style="margin-bottom:6px;"><strong>Origin:</strong> ' + DeepGuardUtils.escapeHtml(scan.hostname) + '</p>' +
          '<p style="margin-bottom:6px;"><strong>Model:</strong> ' + DeepGuardUtils.escapeHtml(scan.modelVersion) + '</p>' +
          '<p style="margin-bottom:6px;"><strong>AI Probability:</strong> ' + (scan.score !== null ? Math.round(scan.score * 100) + '%' : '—') + '</p>' +
          '<p style="margin-bottom:6px;"><strong>Real Probability:</strong> ' + (scan.pReal !== null ? Math.round(scan.pReal * 100) + '%' : '—') + '</p>' +
          '<p style="margin-bottom:6px;"><strong>Inference Latency:</strong> ' + (scan.durationMs || 0) + ' ms</p>' +
          '<p style="margin-bottom:6px;"><strong>User Feedback:</strong> ' + (scan.userFeedback || 'None') + '</p>' +
        '</div>' +
        '<div style="margin-bottom:12px;">' +
          '<strong>Rationale:</strong>' +
          '<p style="font-size:12px; color:#cbd5e1; margin-top:4px; line-height:1.4;">' + DeepGuardUtils.escapeHtml(scan.explanation) + '</p>' +
        '</div>' +
        (scan.details ? '<div><strong>Technical Signal Breakdown:</strong><pre style="background:#070d19; padding:8px; border-radius:6px; font-size:11px; overflow-x:auto; margin-top:4px;">' + DeepGuardUtils.escapeHtml(detailsJson) + '</pre></div>' : '');

      detailsModal.classList.remove('hidden');
    });
  }

  document.querySelectorAll('.modal-close, .modal-backdrop').forEach(function (el) {
    el.addEventListener('click', function () {
      detailsModal.classList.add('hidden');
      confirmModal.classList.add('hidden');
    });
  });

  // ── Export CSV & JSON ───────────────────────────────────────────────────────
  btnExportCsv.addEventListener('click', function () {
    DeepGuardStorage.exportCSV().then(function (csv) {
      downloadFile(csv, 'DeepGuard_Scans_Export.csv', 'text/csv;charset=utf-8;');
    });
  });

  btnExportJson.addEventListener('click', function () {
    DeepGuardStorage.exportJSON().then(function (json) {
      downloadFile(json, 'DeepGuard_Scans_Export.json', 'application/json;charset=utf-8;');
    });
  });

  function downloadFile(content, filename, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ── Clear History ───────────────────────────────────────────────────────────
  btnClearHistory.addEventListener('click', function () {
    confirmModal.classList.remove('hidden');
  });

  btnCancelClear.addEventListener('click', function () {
    confirmModal.classList.add('hidden');
  });

  btnConfirmClear.addEventListener('click', function () {
    DeepGuardStorage.clearHistory().then(function () {
      confirmModal.classList.add('hidden');
      loadOverview();
      loadHistory();
      loadFeedback();
    });
  });

  btnRefresh.addEventListener('click', function () {
    loadOverview();
    loadHistory();
    loadFeedback();
  });

  function debounce(fn, delay) {
    var timer;
    return function () {
      clearTimeout(timer);
      timer = setTimeout(fn, delay);
    };
  }

  // Initial load
  loadOverview();

  // Auto-refresh when new scans/feedback are recorded or dashboard tab becomes visible
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function (msg) {
      if (msg && (msg.action === 'SCAN_RECORDED' || msg.action === 'FEEDBACK_RECORDED')) {
        loadOverview();
        loadHistory();
        loadFeedback();
      }
    });
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      loadOverview();
      loadHistory();
      loadFeedback();
    }
  });
});
