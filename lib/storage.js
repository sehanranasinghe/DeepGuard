

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DeepGuardStorage = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DB_NAME = 'DeepGuardDB_v2';
  var DB_VERSION = 1;
  var SCAN_STORE = 'scans';
  var FEEDBACK_STORE = 'feedback';

  var DEFAULT_SETTINGS = {
    enabled: true,
    scanImages: true,
    scanVideos: true,
    scanText: true,
    showInfoIcon: true,
    confidenceThreshold: 0.70,
    maxVideoFrames: 8,
    maxHistoryRecords: 1000
  };

  var _dbPromise = null;

  // In-memory fallback for test environments without browser IndexedDB
  var _memoryScans = [];
  var _memoryFeedback = [];
  var _memorySettings = Object.assign({}, DEFAULT_SETTINGS);

  /**
   * Detects whether storage.js is executing inside a webpage content script
   * rather than an extension page (popup/dashboard/service worker).
   * Content scripts have a webpage origin whose IndexedDB is isolated from
   * chrome-extension://<id>/, so writes must be proxied to background.js.
   */
  function isContentScriptContext() {
    return (
      typeof window !== 'undefined' &&
      typeof location !== 'undefined' &&
      location.protocol !== 'chrome-extension:' &&
      typeof chrome !== 'undefined' &&
      chrome.runtime &&
      typeof chrome.runtime.sendMessage === 'function'
    );
  }

  function sendStorageMessage(action, payload) {
    return new Promise(function (resolve, reject) {
      try {
        chrome.runtime.sendMessage({ action: action, payload: payload }, function (res) {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else if (res && res.error) {
            reject(new Error(res.error));
          } else {
            resolve(res ? res.data : null);
          }
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Initializes or upgrades IndexedDB database
   */
  function initDB() {
    if (_dbPromise) return _dbPromise;

    if (typeof indexedDB === 'undefined') {
      console.warn('[DeepGuard:Storage] IndexedDB not available in current context. Using memory fallback.');
      return Promise.resolve(null);
    }

    _dbPromise = new Promise(function (resolve, reject) {
      var request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = function (event) {
        var db = event.target.result;

        // Scans store
        if (!db.objectStoreNames.contains(SCAN_STORE)) {
          var scanStore = db.createObjectStore(SCAN_STORE, { keyPath: 'id' });
          scanStore.createIndex('timestamp', 'timestamp', { unique: false });
          scanStore.createIndex('mediaType', 'mediaType', { unique: false });
          scanStore.createIndex('verdict', 'verdict', { unique: false });
          scanStore.createIndex('hostname', 'hostname', { unique: false });
        }

        // Feedback store
        if (!db.objectStoreNames.contains(FEEDBACK_STORE)) {
          var fbStore = db.createObjectStore(FEEDBACK_STORE, { keyPath: 'id' });
          fbStore.createIndex('scanId', 'scanId', { unique: false });
          fbStore.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };

      request.onsuccess = function (event) {
        resolve(event.target.result);
      };

      request.onerror = function (event) {
        console.error('[DeepGuard:Storage] IndexedDB open error:', event.target.error);
        reject(event.target.error);
      };
    });

    return _dbPromise;
  }

  /**
   * Generates a unique record identifier
   */
  function generateId(prefix) {
    var p = prefix || 'rec';
    return p + '_' + Date.now() + '_' + Math.random().toString(36).substr(2, 7);
  }

  // ── Settings (chrome.storage.local) ─────────────────────────────────────────

  function getSettings() {
    return new Promise(function (resolve) {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(['deepguard_settings'], function (res) {
          if (chrome.runtime && chrome.runtime.lastError) {
            console.warn('[DeepGuard:Storage] Settings read error:', chrome.runtime.lastError.message);
            resolve(Object.assign({}, DEFAULT_SETTINGS));
            return;
          }
          var merged = Object.assign({}, DEFAULT_SETTINGS, res.deepguard_settings || {});
          resolve(merged);
        });
      } else {
        resolve(Object.assign({}, _memorySettings));
      }
    });
  }

  function saveSettings(newSettings) {
    return new Promise(function (resolve, reject) {
      var merged = Object.assign({}, DEFAULT_SETTINGS, newSettings);
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ deepguard_settings: merged }, function () {
          if (chrome.runtime && chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            resolve(merged);
          }
        });
      } else {
        _memorySettings = Object.assign({}, merged);
        resolve(merged);
      }
    });
  }

  // ── Scans Store (IndexedDB) ─────────────────────────────────────────────────

  function recordScan(entry) {
    if (!entry) return Promise.reject(new Error('Invalid scan entry'));

    var scanRecord = {
      id: entry.id || generateId('scan'),
      timestamp: entry.timestamp || new Date().toISOString(),
      mediaType: entry.mediaType || 'image',
      verdict: entry.verdict || 'Inconclusive',
      score: typeof entry.score === 'number' ? Math.round(entry.score * 1000) / 1000 : 0,
      pReal: typeof entry.pReal === 'number' ? Math.round(entry.pReal * 1000) / 1000 : null,
      pAi: typeof entry.pAi === 'number' ? Math.round(entry.pAi * 1000) / 1000 : null,
      confidence: typeof entry.confidence === 'number' ? Math.round(entry.confidence * 100) / 100 : 0,
      modelVersion: entry.modelVersion || 'EfficientNet-B0 (v2.0)',
      detectorVersion: entry.detectorVersion || 'DeepGuard v2.0',
      durationMs: typeof entry.durationMs === 'number' ? Math.round(entry.durationMs) : 0,
      hostname: entry.hostname || (typeof location !== 'undefined' ? location.hostname : 'local'),
      status: entry.status || (entry.verdict === 'Inconclusive' ? 'inconclusive' : 'success'),
      userFeedback: entry.userFeedback || null,
      details: entry.details || null
    };

    if (isContentScriptContext()) {
      return sendStorageMessage('STORAGE_RECORD_SCAN', scanRecord);
    }

    return initDB().then(function (db) {
      if (!db) {
        _memoryScans.unshift(scanRecord);
        return scanRecord;
      }

      return new Promise(function (resolve, reject) {
        var tx = db.transaction([SCAN_STORE], 'readwrite');
        var store = tx.objectStore(SCAN_STORE);
        var req = store.put(scanRecord);

        req.onsuccess = function () {
          resolve(scanRecord);
        };
        req.onerror = function (event) {
          reject(event.target.error);
        };
      });
    });
  }

  function getScans(options) {
    var opts = options || {};
    var limit = typeof opts.limit === 'number' ? opts.limit : 500;
    var mediaType = opts.mediaType || null;
    var verdict = opts.verdict || null;
    var search = opts.search ? opts.search.toLowerCase() : null;

    return initDB().then(function (db) {
      if (!db) {
        var filtered = _memoryScans.filter(function (s) {
          if (mediaType && s.mediaType !== mediaType) return false;
          if (verdict && s.verdict !== verdict) return false;
          if (search && !((s.hostname || '').toLowerCase().includes(search) || (s.verdict || '').toLowerCase().includes(search))) return false;
          return true;
        });
        return filtered.slice(0, limit);
      }

      return new Promise(function (resolve, reject) {
        var tx = db.transaction([SCAN_STORE], 'readonly');
        var store = tx.objectStore(SCAN_STORE);
        var req = store.openCursor(null, 'prev'); // Most recent first
        var results = [];

        req.onsuccess = function (event) {
          var cursor = event.target.result;
          if (cursor && results.length < limit) {
            var val = cursor.value;
            var match = true;

            if (mediaType && val.mediaType !== mediaType) match = false;
            if (verdict && val.verdict !== verdict) match = false;
            if (search && !((val.hostname || '').toLowerCase().includes(search) || (val.verdict || '').toLowerCase().includes(search))) match = false;

            if (match) results.push(val);
            cursor.continue();
          } else {
            resolve(results);
          }
        };

        req.onerror = function (event) {
          reject(event.target.error);
        };
      });
    });
  }

  function getScanById(id) {
    if (!id) return Promise.resolve(null);

    return initDB().then(function (db) {
      if (!db) {
        var found = _memoryScans.find(function (s) { return s.id === id; });
        return found || null;
      }

      return new Promise(function (resolve, reject) {
        var tx = db.transaction([SCAN_STORE], 'readonly');
        var store = tx.objectStore(SCAN_STORE);
        var req = store.get(id);

        req.onsuccess = function () {
          resolve(req.result || null);
        };
        req.onerror = function (event) {
          reject(event.target.error);
        };
      });
    });
  }

  // ── Feedback Store (IndexedDB) ──────────────────────────────────────────────

  function recordFeedback(feedback) {
    if (!feedback || !feedback.userLabel) {
      return Promise.reject(new Error('Invalid feedback payload'));
    }

    var fbRecord = {
      id: feedback.id || generateId('fb'),
      scanId: feedback.scanId || null,
      userLabel: feedback.userLabel, // 'ai' or 'not_ai'
      timestamp: feedback.timestamp || new Date().toISOString(),
      reason: feedback.reason || null
    };

    if (isContentScriptContext()) {
      return sendStorageMessage('STORAGE_RECORD_FEEDBACK', fbRecord);
    }

    return initDB().then(function (db) {
      if (!db) {
        _memoryFeedback.unshift(fbRecord);
        if (fbRecord.scanId) {
          var scan = _memoryScans.find(function (s) { return s.id === fbRecord.scanId; });
          if (scan) scan.userFeedback = fbRecord.userLabel;
        }
        return fbRecord;
      }

      return new Promise(function (resolve, reject) {
        var tx = db.transaction([FEEDBACK_STORE, SCAN_STORE], 'readwrite');
        var fbStore = tx.objectStore(FEEDBACK_STORE);
        fbStore.put(fbRecord);

        // If scanId matches, update scan record userFeedback
        if (fbRecord.scanId) {
          var scanStore = tx.objectStore(SCAN_STORE);
          var getReq = scanStore.get(fbRecord.scanId);
          getReq.onsuccess = function () {
            if (getReq.result) {
              var updated = getReq.result;
              updated.userFeedback = fbRecord.userLabel;
              scanStore.put(updated);
            }
          };
        }

        tx.oncomplete = function () {
          resolve(fbRecord);
        };
        tx.onerror = function (event) {
          reject(event.target.error);
        };
      });
    });
  }

  function getFeedback(limit) {
    var max = limit || 200;
    return initDB().then(function (db) {
      if (!db) return _memoryFeedback.slice(0, max);

      return new Promise(function (resolve, reject) {
        var tx = db.transaction([FEEDBACK_STORE], 'readonly');
        var store = tx.objectStore(FEEDBACK_STORE);
        var req = store.openCursor(null, 'prev');
        var results = [];

        req.onsuccess = function (event) {
          var cursor = event.target.result;
          if (cursor && results.length < max) {
            results.push(cursor.value);
            cursor.continue();
          } else {
            resolve(results);
          }
        };

        req.onerror = function (event) {
          reject(event.target.error);
        };
      });
    });
  }

  // ── Summary Statistics ──────────────────────────────────────────────────────

  function getStats() {
    return getScans({ limit: 5000 }).then(function (scans) {
      var total = scans.length;
      var images = 0;
      var videos = 0;
      var texts = 0;
      var detectedAi = 0;
      var detectedReal = 0;
      var inconclusive = 0;
      var totalLatency = 0;
      var feedbackAgreed = 0;
      var feedbackTotal = 0;

      scans.forEach(function (s) {
        if (s.mediaType === 'image') images++;
        else if (s.mediaType === 'video') videos++;
        else if (s.mediaType === 'text') texts++;

        if (s.verdict === 'Likely AI-generated') detectedAi++;
        else if (s.verdict === 'Likely real') detectedReal++;
        else inconclusive++;

        if (s.durationMs) totalLatency += s.durationMs;

        if (s.userFeedback) {
          feedbackTotal++;
          var isAiVerdict = (s.verdict === 'Likely AI-generated');
          var userSaidAi = (s.userFeedback === 'ai');
          if (isAiVerdict === userSaidAi) feedbackAgreed++;
        }
      });

      var avgLatency = total > 0 ? Math.round(totalLatency / total) : 0;
      var agreementRate = feedbackTotal > 0 ? Math.round((feedbackAgreed / feedbackTotal) * 100) : null;

      return {
        totalScans: total,
        images: images,
        videos: videos,
        texts: texts,
        detectedAi: detectedAi,
        detectedReal: detectedReal,
        inconclusive: inconclusive,
        avgLatencyMs: avgLatency,
        feedbackTotal: feedbackTotal,
        agreementRate: agreementRate
      };
    });
  }

  // ── Clear & Export ──────────────────────────────────────────────────────────

  function clearHistory() {
    return initDB().then(function (db) {
      _memoryScans = [];
      _memoryFeedback = [];

      if (!db) return true;

      return new Promise(function (resolve, reject) {
        var tx = db.transaction([SCAN_STORE, FEEDBACK_STORE], 'readwrite');
        tx.objectStore(SCAN_STORE).clear();
        tx.objectStore(FEEDBACK_STORE).clear();

        tx.oncomplete = function () {
          resolve(true);
        };
        tx.onerror = function (event) {
          reject(event.target.error);
        };
      });
    });
  }

  function exportJSON() {
    return Promise.all([getScans({ limit: 10000 }), getFeedback(5000)]).then(function (res) {
      var exportData = {
        app: 'DeepGuard v2',
        exportDate: new Date().toISOString(),
        scans: res[0],
        feedback: res[1]
      };
      return JSON.stringify(exportData, null, 2);
    });
  }

  function exportCSV() {
    return getScans({ limit: 10000 }).then(function (scans) {
      var headers = [
        'Scan ID',
        'Timestamp',
        'Media Type',
        'Verdict',
        'AI Score',
        'Real Score',
        'Confidence',
        'Duration (ms)',
        'Hostname',
        'Status',
        'User Feedback'
      ];

      var rows = scans.map(function (s) {
        return [
          s.id,
          s.timestamp,
          s.mediaType,
          '"' + (s.verdict || '').replace(/"/g, '""') + '"',
          s.score !== null ? s.score : '',
          s.pReal !== null ? s.pReal : '',
          s.confidence !== null ? s.confidence : '',
          s.durationMs || 0,
          '"' + (s.hostname || '').replace(/"/g, '""') + '"',
          s.status || '',
          s.userFeedback || ''
        ].join(',');
      });

      return [headers.join(',')].concat(rows).join('\n');
    });
  }

  return {
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    initDB: initDB,
    getSettings: getSettings,
    saveSettings: saveSettings,
    recordScan: recordScan,
    getScans: getScans,
    getScanById: getScanById,
    recordFeedback: recordFeedback,
    getFeedback: getFeedback,
    getStats: getStats,
    clearHistory: clearHistory,
    exportJSON: exportJSON,
    exportCSV: exportCSV
  };
}));
