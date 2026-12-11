(function () {
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var SPARK_SLOTS = 8;
  var IDLE_THRESHOLD_BPS = 1024;
  var IDLE_TICKS_REQUIRED = 3;

  var _dlHistory = [0, 0, 0, 0, 0, 0, 0, 0];
  var _ulHistory = [0, 0, 0, 0, 0, 0, 0, 0];
  var _barNodes = [];
  var _idleTicks = 0;
  var _isIdleDimmed = false;
  var _baseOpacity = 1.0;

  var _lastNetState = {
    dl: '', dlUnit: '', ul: '', ulUnit: '', total: '', ping: '',
    theme: '', font: '', corner: '', opacity: '', metricsSig: '', displaySig: '',
    w: 0, h: 0
  };
  var _activeNetMetrics = {
    download: true,
    upload: true,
    sessionTotal: true,
    sparkline: true,
    autoDimIdle: true,
    ping: false
  };

  function ensureSparkBarNodes() {
    if (_barNodes.length === SPARK_SLOTS) return _barNodes;
    var container = document.getElementById('netSparkBars');
    if (!container) return [];
    while (container.firstChild) container.removeChild(container.firstChild);
    _barNodes = [];
    for (var i = 0; i < SPARK_SLOTS; i++) {
      var slotX = i * 6;
      var dlRect = document.createElementNS(SVG_NS, 'rect');
      dlRect.setAttribute('class', 'bar-dl');
      dlRect.setAttribute('x', String(slotX + 0.5));
      dlRect.setAttribute('y', '13.5');
      dlRect.setAttribute('width', '2.2');
      dlRect.setAttribute('height', '1.5');
      dlRect.setAttribute('rx', '0.6');

      var ulRect = document.createElementNS(SVG_NS, 'rect');
      ulRect.setAttribute('class', 'bar-ul');
      ulRect.setAttribute('x', String(slotX + 3.0));
      ulRect.setAttribute('y', '13.5');
      ulRect.setAttribute('width', '2.2');
      ulRect.setAttribute('height', '1.5');
      ulRect.setAttribute('rx', '0.6');

      container.appendChild(dlRect);
      container.appendChild(ulRect);
      _barNodes.push({ dl: dlRect, ul: ulRect });
    }
    return _barNodes;
  }

  function computeSparkBarHeights(dlArr, ulArr, maxHeightPx) {
    var maxH = maxHeightPx || 14;
    var peakBps = 16384; // 16 KB/s baseline floor so tiny background chatter does not max bars
    for (var i = 0; i < dlArr.length; i++) {
      if (dlArr[i] > peakBps) peakBps = dlArr[i];
      if (ulArr[i] > peakBps) peakBps = ulArr[i];
    }
    var logPeak = Math.log10(peakBps + 1);
    var result = [];
    for (var j = 0; j < dlArr.length; j++) {
      var dlNorm = dlArr[j] > 0 ? Math.min(1, Math.log10(dlArr[j] + 1) / logPeak) : 0;
      var ulNorm = ulArr[j] > 0 ? Math.min(1, Math.log10(ulArr[j] + 1) / logPeak) : 0;
      var dlH = dlNorm > 0 ? Math.max(2.2, Number((dlNorm * maxH).toFixed(1))) : 1.2;
      var ulH = ulNorm > 0 ? Math.max(2.2, Number((ulNorm * maxH).toFixed(1))) : 1.2;
      result.push({ dlH: dlH, ulH: ulH });
    }
    return result;
  }

  function renderNetSparkline(rawDownBps, rawUpBps) {
    var downVal = Math.max(0, Number(rawDownBps) || 0);
    var upVal = Math.max(0, Number(rawUpBps) || 0);
    _dlHistory.push(downVal);
    if (_dlHistory.length > SPARK_SLOTS) _dlHistory.shift();
    _ulHistory.push(upVal);
    if (_ulHistory.length > SPARK_SLOTS) _ulHistory.shift();

    var nodes = ensureSparkBarNodes();
    if (!nodes.length) return;
    var heights = computeSparkBarHeights(_dlHistory, _ulHistory, 13.5);
    var baselineY = 15;
    for (var i = 0; i < nodes.length; i++) {
      var h = heights[i] || { dlH: 1.2, ulH: 1.2 };
      nodes[i].dl.setAttribute('height', String(h.dlH));
      nodes[i].dl.setAttribute('y', String(Number((baselineY - h.dlH).toFixed(1))));
      nodes[i].ul.setAttribute('height', String(h.ulH));
      nodes[i].ul.setAttribute('y', String(Number((baselineY - h.ulH).toFixed(1))));
    }
  }

  function applyEffectiveOpacity() {
    var hudRootEl = document.getElementById('hudRoot');
    if (!hudRootEl) return;
    var effective = (_activeNetMetrics.autoDimIdle !== false && _isIdleDimmed)
      ? Math.max(0.28, Number((_baseOpacity * 0.36).toFixed(2)))
      : _baseOpacity;
    hudRootEl.style.opacity = String(effective);
    hudRootEl.dataset.idle = (_activeNetMetrics.autoDimIdle !== false && _isIdleDimmed) ? 'true' : 'false';
  }

  function updateIdleDimState(rawDownBps, rawUpBps) {
    var d = Math.max(0, Number(rawDownBps) || 0);
    var u = Math.max(0, Number(rawUpBps) || 0);
    if (d < IDLE_THRESHOLD_BPS && u < IDLE_THRESHOLD_BPS) {
      _idleTicks += 1;
      if (_idleTicks >= IDLE_TICKS_REQUIRED) {
        _isIdleDimmed = true;
      }
    } else {
      _idleTicks = 0;
      _isIdleDimmed = false;
    }
    applyEffectiveOpacity();
  }

  function applyNetVisibility() {
    var hudRoot = document.getElementById('hudRoot');
    var grpSpark = document.getElementById('grpNetSpark');
    var grpDl = document.getElementById('grpDl');
    var grpUl = document.getElementById('grpUl');
    var grpPing = document.getElementById('grpPing');
    var grpSess = document.getElementById('grpSess');
    var divDlUl = document.getElementById('divDlUl');
    var divUlPing = document.getElementById('divUlPing');
    var divPingSess = document.getElementById('divPingSess');

    var showDl = _activeNetMetrics.download !== false;
    var showUl = _activeNetMetrics.upload !== false;
    var showPing = Boolean(_activeNetMetrics.ping);
    var showSess = _activeNetMetrics.sessionTotal !== false;
    var showSpark = _activeNetMetrics.sparkline !== false;
    var hasAny = showDl || showUl || showPing || showSess;

    if (hudRoot) hudRoot.style.display = hasAny ? 'inline-flex' : 'none';
    if (grpSpark) grpSpark.style.display = (showSpark && hasAny) ? 'inline-flex' : 'none';
    if (grpDl) grpDl.style.display = showDl ? 'inline-flex' : 'none';
    if (grpUl) grpUl.style.display = showUl ? 'inline-flex' : 'none';
    if (grpPing) grpPing.style.display = showPing ? 'inline-flex' : 'none';
    if (grpSess) grpSess.style.display = showSess ? 'inline-flex' : 'none';

    if (divDlUl) divDlUl.style.display = (showDl && (showUl || showPing || showSess)) ? '' : 'none';
    if (divUlPing) divUlPing.style.display = (showUl && (showPing || showSess)) ? '' : 'none';
    if (divPingSess) divPingSess.style.display = (showPing && showSess) ? '' : 'none';
  }

  window._netHudHelpers = {
    computeSparkBarHeights: computeSparkBarHeights,
    getIdleState: function () {
      return { idleTicks: _idleTicks, isIdleDimmed: _isIdleDimmed, baseOpacity: _baseOpacity };
    }
  };

  window.updateNetSpeed = function (dl, dlUnit, ul, ulUnit, total, extra) {
    var d = document.getElementById('dlVal');
    var du = document.getElementById('dlUnit');
    var u = document.getElementById('ulVal');
    var uu = document.getElementById('ulUnit');
    var tot = document.getElementById('netTotal');
    var pingEl = document.getElementById('pingVal');
    var changed = false;

    if (d && _lastNetState.dl !== dl) { d.textContent = dl; _lastNetState.dl = dl; changed = true; }
    if (du && dlUnit && _lastNetState.dlUnit !== dlUnit) { du.textContent = dlUnit; _lastNetState.dlUnit = dlUnit; changed = true; }
    if (u && _lastNetState.ul !== ul) { u.textContent = ul; _lastNetState.ul = ul; changed = true; }
    if (uu && ulUnit && _lastNetState.ulUnit !== ulUnit) { uu.textContent = ulUnit; _lastNetState.ulUnit = ulUnit; changed = true; }
    if (tot && typeof total === 'string' && _lastNetState.total !== total) { tot.textContent = total; _lastNetState.total = total; changed = true; }

    var opts = (extra && typeof extra === 'object') ? extra : {};
    if (pingEl) {
      var hasPing = opts.pingMs !== null && opts.pingMs !== undefined && Number.isFinite(Number(opts.pingMs)) && Number(opts.pingMs) >= 0;
      var nextPing = hasPing ? String(Math.round(Number(opts.pingMs))) : '--';
      if (_lastNetState.ping !== nextPing) {
        pingEl.textContent = nextPing;
        if (hasPing && window.applyMetricTone) {
          window.applyMetricTone(pingEl, Number(opts.pingMs), 'ping');
        } else {
          pingEl.style.color = 'var(--hud-unit, #e2e8f0)';
        }
        _lastNetState.ping = nextPing;
        changed = true;
      }
    }

    if (opts.rawDownBps !== undefined || opts.rawUpBps !== undefined) {
      if (_activeNetMetrics.sparkline !== false) {
        renderNetSparkline(opts.rawDownBps, opts.rawUpBps);
      }
      updateIdleDimState(opts.rawDownBps, opts.rawUpBps);
    }

    return changed;
  };

  var _resizeRaf = 0;
  var _pendingForceMeasure = false;
  function scheduleNetMeasure(force) {
    if (!window.measureHudRoot || !window.hudBridge || !window.hudBridge.notifySize) return;
    if (force) _pendingForceMeasure = true;
    var runMeasure = function (isFinal) {
      var useForce = Boolean(force || _pendingForceMeasure);
      var size = window.measureHudRoot();
      if (!size || size.width <= 0 || size.height <= 0) {
        if (isFinal) _pendingForceMeasure = false;
        return;
      }
      if (useForce || Math.abs(size.width - _lastNetState.w) > 0 || Math.abs(size.height - _lastNetState.h) > 0) {
        _lastNetState.w = size.width;
        _lastNetState.h = size.height;
        window.hudBridge.notifySize({ width: size.width, height: size.height, force: useForce });
      }
      if (isFinal) _pendingForceMeasure = false;
    };
    runMeasure(false);
    if (_resizeRaf) cancelAnimationFrame(_resizeRaf);
    _resizeRaf = requestAnimationFrame(function () {
      _resizeRaf = 0;
      runMeasure(true);
    });
  }

  if (window.hudBridge && window.hudBridge.onNetPayload) {
    window.hudBridge.onNetPayload(function (payload) {
      if (!payload) return;
      var forceMeasure = Boolean(payload.remeasure);
      var layoutDirty = forceMeasure;
      if (payload.themeId && payload.themeId !== _lastNetState.theme) {
        _lastNetState.theme = payload.themeId;
        window.setOverlayTheme && window.setOverlayTheme(payload.themeId);
      }
      if (payload.fontSize && payload.fontSize !== _lastNetState.font) {
        _lastNetState.font = payload.fontSize;
        window.setOverlayFontSize && window.setOverlayFontSize(payload.fontSize);
        layoutDirty = true;
        forceMeasure = true;
      }
      if (payload.displayMeta && typeof payload.displayMeta === 'object') {
        var nextDispSig = JSON.stringify(payload.displayMeta);
        if (nextDispSig !== _lastNetState.displaySig) {
          _lastNetState.displaySig = nextDispSig;
          window.setOverlayDisplayContext && window.setOverlayDisplayContext(payload.displayMeta);
          layoutDirty = true;
          forceMeasure = true;
        }
      }
      if (payload.corner && payload.corner !== _lastNetState.corner) {
        _lastNetState.corner = payload.corner;
        window.setOverlayCorner && window.setOverlayCorner(payload.corner);
        layoutDirty = true;
        forceMeasure = true;
      }
      if (payload.opacity !== undefined && payload.opacity !== null) {
        var nextOpacity = Math.min(1, Math.max(0.4, Number(payload.opacity) || 1));
        var nextOpStr = String(nextOpacity);
        if (nextOpStr !== _lastNetState.opacity) {
          _lastNetState.opacity = nextOpStr;
          _baseOpacity = nextOpacity;
          applyEffectiveOpacity();
        }
      }
      if (payload.metrics && typeof payload.metrics === 'object') {
        var nextSig = JSON.stringify(payload.metrics);
        if (nextSig !== _lastNetState.metricsSig) {
          _lastNetState.metricsSig = nextSig;
          _activeNetMetrics = {
            download: payload.metrics.download !== false,
            upload: payload.metrics.upload !== false,
            sessionTotal: payload.metrics.sessionTotal !== false,
            sparkline: payload.metrics.sparkline !== false,
            autoDimIdle: payload.metrics.autoDimIdle !== false,
            ping: Boolean(payload.metrics.ping)
          };
          applyNetVisibility();
          applyEffectiveOpacity();
          layoutDirty = true;
          forceMeasure = true;
        }
      }
      if (typeof payload.dl === 'string' && typeof payload.ul === 'string') {
        if (window.updateNetSpeed(payload.dl, payload.dlUnit || 'B/s', payload.ul, payload.ulUnit || 'B/s', payload.total || '0 B', {
          rawDownBps: payload.rawDownBps,
          rawUpBps: payload.rawUpBps,
          pingMs: payload.pingMs
        })) {
          layoutDirty = true;
        }
      }
      if (layoutDirty) {
        scheduleNetMeasure(forceMeasure);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    ensureSparkBarNodes();
    applyNetVisibility();
    scheduleNetMeasure(true);
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      scheduleNetMeasure(true);
    }).catch(function () {});
  }
})();
