
'use strict';

document.addEventListener('DOMContentLoaded', function () {
  var masterToggle = document.getElementById('master-toggle');
  var toggleImg = document.getElementById('toggle-img');
  var toggleVid = document.getElementById('toggle-vid');
  var toggleTxt = document.getElementById('toggle-txt');

  var statTotal = document.getElementById('stat-total');
  var statAi = document.getElementById('stat-ai');
  var statReal = document.getElementById('stat-real');
  var statInconclusive = document.getElementById('stat-inconclusive');

  var recentList = document.getElementById('recent-scans-list');
  var btnOpenDashboard = document.getElementById('btn-open-dashboard');

  var textInput = document.getElementById('quick-text-input');
  var btnAnalyzeText = document.getElementById('btn-analyze-text');
  var textResultBox = document.getElementById('quick-text-result');

  // ── 1. Load Settings ────────────────────────────────────────────────────────
  function refreshSettingsUI() {
    DeepGuardStorage.getSettings().then(function (s) {
      masterToggle.checked = s.enabled !== false;
      toggleImg.checked = s.scanImages !== false;
      toggleVid.checked = s.scanVideos !== false;
      toggleTxt.checked = s.scanText !== false;

      // Update disabled visuals
      var opacity = masterToggle.checked ? '1' : '0.5';
      document.querySelector('.detectors-card').style.opacity = opacity;
    });
  }

  function persistSettings() {
    var newSettings = {
      enabled: masterToggle.checked,
      scanImages: toggleImg.checked,
      scanVideos: toggleVid.checked,
      scanText: toggleTxt.checked
    };

    DeepGuardStorage.saveSettings(newSettings).then(function (saved) {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: 'SETTINGS_UPDATED', payload: saved });
      }
      refreshSettingsUI();
    });
  }

  masterToggle.addEventListener('change', persistSettings);
  toggleImg.addEventListener('change', persistSettings);
  toggleVid.addEventListener('change', persistSettings);
  toggleTxt.addEventListener('change', persistSettings);

  // ── 2. Load Real Statistics from IndexedDB ──────────────────────────────────
  function loadStats() {
    DeepGuardStorage.getStats().then(function (stats) {
      statTotal.textContent = stats.totalScans || 0;
      statAi.textContent = stats.detectedAi || 0;
      statReal.textContent = stats.detectedReal || 0;
      statInconclusive.textContent = stats.inconclusive || 0;
    }).catch(function (err) {
      console.warn('[DeepGuard:Popup] Error querying stats:', err);
    });
  }

  // ── 3. Load Recent Activity ─────────────────────────────────────────────────
  function loadRecentScans() {
    DeepGuardStorage.getScans({ limit: 4 }).then(function (scans) {
      if (!scans || scans.length === 0) {
        recentList.innerHTML = '<div class="empty-state">No scans recorded yet. Hover over media on any page to inspect!</div>';
        return;
      }

      recentList.innerHTML = '';
      scans.forEach(function (s) {
        var item = document.createElement('div');
        item.className = 'recent-item';

        var typeIcon = s.mediaType === 'video' ? '&#127916;' : (s.mediaType === 'text' ? '&#128221;' : '&#128444;');
        var cls = DeepGuardUtils.confidenceClass(s.score);
        var pct = s.score !== null ? Math.round(s.score * 100) + '%' : '—';

        item.innerHTML =
          '<div class="recent-item-meta">' +
            '<span>' + typeIcon + '</span>' +
            '<span>' + DeepGuardUtils.escapeHtml(s.hostname || 'local') + '</span>' +
          '</div>' +
          '<div class="recent-pill ' + cls + '">' +
            (s.verdict === 'Inconclusive' ? 'Inconclusive' : (pct + ' ' + (s.verdict === 'Likely AI-generated' ? 'AI' : 'Real'))) +
          '</div>';

        recentList.appendChild(item);
      });
    }).catch(function (err) {
      console.warn('[DeepGuard:Popup] Error querying recent scans:', err);
    });
  }

  // ── 4. Quick Text Analyzer Sandbox ──────────────────────────────────────────
  btnAnalyzeText.addEventListener('click', function () {
    var text = (textInput.value || '').trim();
    if (text.length < 150) {
      textResultBox.className = 'quick-result-card';
      textResultBox.innerHTML = '<span style="color:#fbbf24;">&#9888; Please enter at least 150 characters (approx. 25 words) for heuristic analysis.</span>';
      return;
    }

    btnAnalyzeText.textContent = 'Analyzing...';
    btnAnalyzeText.disabled = true;

    TextDetector.analyseText(text).then(function (res) {
      btnAnalyzeText.textContent = 'Analyze Text';
      btnAnalyzeText.disabled = false;

      var cls = DeepGuardUtils.confidenceClass(res.score);
      var pct = Math.round(res.score * 100);

      textResultBox.className = 'quick-result-card';
      textResultBox.innerHTML =
        '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">' +
          '<strong class="' + cls + '">' + res.verdict + ' (' + pct + '% Uniformity)</strong>' +
          '<span style="color:#94a3b8; font-size:10px;">' + res.durationMs + ' ms</span>' +
        '</div>' +
        '<p style="color:#cbd5e1; font-size:10.5px; line-height:1.3;">' + DeepGuardUtils.escapeHtml(res.explanation) + '</p>';

      loadStats();
      loadRecentScans();
    }).catch(function (err) {
      btnAnalyzeText.textContent = 'Analyze Text';
      btnAnalyzeText.disabled = false;
      textResultBox.className = 'quick-result-card';
      textResultBox.innerHTML = '<span style="color:#f87171;">Error during analysis: ' + err.message + '</span>';
    });
  });

  // ── 5. Open Full Dashboard ──────────────────────────────────────────────────
  btnOpenDashboard.addEventListener('click', function () {
    var url = chrome.runtime.getURL('dashboard/dashboard.html');
    chrome.tabs.create({ url: url });
  });

  // Initial populate
  refreshSettingsUI();
  loadStats();
  loadRecentScans();
});
