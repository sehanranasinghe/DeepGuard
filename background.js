
'use strict';

importScripts('lib/storage.js');

var CONTEXT_MENU_TEXT_ID = 'dg_analyze_selected_text';

// ── Extension Lifecycle ───────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(function (details) {
  console.info('[DeepGuard:SW] Installed reason:', details.reason);

  // Initialize context menu
  chrome.contextMenus.removeAll(function () {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_TEXT_ID,
      title: 'Analyze selected text with DeepGuard',
      contexts: ['selection']
    });
  });

  // Ensure default settings exist
  chrome.storage.local.get(['deepguard_settings'], function (res) {
    if (!res.deepguard_settings) {
      var defaults = {
        enabled: true,
        scanImages: true,
        scanVideos: true,
        scanText: true,
        showInfoIcon: true,
        confidenceThreshold: 0.70,
        maxVideoFrames: 8,
        maxHistoryRecords: 1000
      };
      chrome.storage.local.set({ deepguard_settings: defaults });
    }
  });
});

// ── Context Menu Click Handler ────────────────────────────────────────────────
chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (info.menuItemId === CONTEXT_MENU_TEXT_ID && tab && tab.id) {
    var selectedText = info.selectionText || '';
    if (selectedText.trim().length > 0) {
      chrome.tabs.sendMessage(tab.id, {
        action: 'CONTEXT_ANALYZE_TEXT',
        text: selectedText
      }, function (response) {
        if (chrome.runtime.lastError) {
          console.warn('[DeepGuard:SW] Content script unreachable on tab:', tab.id, chrome.runtime.lastError.message);
        }
      });
    }
  }
});

// ── Validated Message Passing ─────────────────────────────────────────────────
chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (!message || typeof message.action !== 'string') {
    sendResponse({ error: 'Invalid message structure' });
    return false;
  }

  // 1. Settings update propagation
  if (message.action === 'SETTINGS_UPDATED') {
    var newSettings = message.payload || {};
    chrome.tabs.query({}, function (tabs) {
      tabs.forEach(function (t) {
        if (t.id) {
          chrome.tabs.sendMessage(t.id, {
            action: 'SETTINGS_UPDATED',
            settings: newSettings
          }, function () {
            void chrome.runtime.lastError; // silence inactive tab warnings
          });
        }
      });
    });
    sendResponse({ success: true });
    return false;
  }

  // 2. Open dashboard page
  if (message.action === 'OPEN_DASHBOARD') {
    var url = chrome.runtime.getURL('dashboard/dashboard.html');
    chrome.tabs.create({ url: url });
    sendResponse({ success: true });
    return false;
  }

  // 3. Ping / health check
  if (message.action === 'PING') {
    sendResponse({ status: 'active', version: '2.0.0' });
    return false;
  }

  // 4. Fetch image data URL using extension host permissions to bypass webpage CORS
  if (message.action === 'FETCH_IMAGE_DATA_URL') {
    var imgUrl = message.url;
    if (!imgUrl || typeof imgUrl !== 'string') {
      sendResponse({ error: 'Missing image URL' });
      return false;
    }
    fetch(imgUrl)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var mime = res.headers.get('content-type') || 'image/jpeg';
        return res.arrayBuffer().then(function (buf) {
          var bytes = new Uint8Array(buf);
          var binary = '';
          var len = bytes.byteLength;
          var chunk = 8192;
          for (var i = 0; i < len; i += chunk) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, len)));
          }
          var base64 = btoa(binary);
          var dataUrl = 'data:' + mime + ';base64,' + base64;
          sendResponse({ success: true, dataUrl: dataUrl });
        });
      })
      .catch(function (err) {
        sendResponse({ error: err.message });
      });
    return true;
  }

  // 5. Proxy IndexedDB writes from content scripts into extension-origin DeepGuardDB_v2
  if (message.action === 'STORAGE_RECORD_SCAN') {
    DeepGuardStorage.recordScan(message.payload)
      .then(function (saved) {
        chrome.runtime.sendMessage({ action: 'SCAN_RECORDED', data: saved }, function () {
          void chrome.runtime.lastError;
        });
        sendResponse({ success: true, data: saved });
      })
      .catch(function (err) {
        sendResponse({ error: err.message });
      });
    return true;
  }

  if (message.action === 'STORAGE_RECORD_FEEDBACK') {
    DeepGuardStorage.recordFeedback(message.payload)
      .then(function (saved) {
        chrome.runtime.sendMessage({ action: 'FEEDBACK_RECORDED', data: saved }, function () {
          void chrome.runtime.lastError;
        });
        sendResponse({ success: true, data: saved });
      })
      .catch(function (err) {
        sendResponse({ error: err.message });
      });
    return true;
  }

  return false;
});
