(function () {
  var _lastNetState = { dl: '', dlUnit: '', ul: '', ulUnit: '', total: '', theme: '', font: '', corner: '', opacity: '', metricsSig: '', displaySig: '', w: 0, h: 0 };
  var _activeNetMetrics = { download: true, upload: true, sessionTotal: true };

  function applyNetVisibility() {
    var hudRoot = document.getElementById('hudRoot');
    var grpDl = document.getElementById('grpDl');
    var grpUl = document.getElementById('grpUl');
    var grpSess = document.getElementById('grpSess');
    var divDlUl = document.getElementById('divDlUl');
    var divUlSess = document.getElementById('divUlSess');

    var showDl = _activeNetMetrics.download !== false;
    var showUl = _activeNetMetrics.upload !== false;
    var showSess = _activeNetMetrics.sessionTotal !== false;
    var hasAny = showDl || showUl || showSess;

    if (hudRoot) hudRoot.style.display = hasAny ? 'inline-flex' : 'none';
    if (grpDl) grpDl.style.display = showDl ? 'inline-flex' : 'none';
    if (grpUl) grpUl.style.display = showUl ? 'inline-flex' : 'none';
    if (grpSess) grpSess.style.display = showSess ? 'inline-flex' : 'none';
    if (divDlUl) divDlUl.style.display = (showDl && (showUl || showSess)) ? '' : 'none';
    if (divUlSess) divUlSess.style.display = (showUl && showSess) ? '' : 'none';
  }

  window.updateNetSpeed = function (dl, dlUnit, ul, ulUnit, total) {
    var d = document.getElementById('dlVal');
    var du = document.getElementById('dlUnit');
    var u = document.getElementById('ulVal');
    var uu = document.getElementById('ulUnit');
    var tot = document.getElementById('netTotal');
    var changed = false;

    if (d && _lastNetState.dl !== dl) { d.textContent = dl; _lastNetState.dl = dl; changed = true; }
    if (du && dlUnit && _lastNetState.dlUnit !== dlUnit) { du.textContent = dlUnit; _lastNetState.dlUnit = dlUnit; changed = true; }
    if (u && _lastNetState.ul !== ul) { u.textContent = ul; _lastNetState.ul = ul; changed = true; }
    if (uu && ulUnit && _lastNetState.ulUnit !== ulUnit) { uu.textContent = ulUnit; _lastNetState.ulUnit = ulUnit; changed = true; }
    if (tot && typeof total === 'string' && _lastNetState.total !== total) { tot.textContent = total; _lastNetState.total = total; changed = true; }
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
          var hudRootEl = document.getElementById('hudRoot');
          if (hudRootEl) hudRootEl.style.opacity = nextOpStr;
        }
      }
      if (payload.metrics && typeof payload.metrics === 'object') {
        var nextSig = JSON.stringify(payload.metrics);
        if (nextSig !== _lastNetState.metricsSig) {
          _lastNetState.metricsSig = nextSig;
          _activeNetMetrics = {
            download: payload.metrics.download !== false,
            upload: payload.metrics.upload !== false,
            sessionTotal: payload.metrics.sessionTotal !== false
          };
          applyNetVisibility();
          layoutDirty = true;
          forceMeasure = true;
        }
      }
      if (typeof payload.dl === 'string' && typeof payload.ul === 'string') {
        if (window.updateNetSpeed(payload.dl, payload.dlUnit || 'B/s', payload.ul, payload.ulUnit || 'B/s', payload.total || '0 B')) {
          layoutDirty = true;
        }
      }
      if (layoutDirty) {
        scheduleNetMeasure(forceMeasure);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    applyNetVisibility();
    scheduleNetMeasure(true);
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      scheduleNetMeasure(true);
    }).catch(function () {});
  }
})();
