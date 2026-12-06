(function () {
  var _lastHudState = {
    fps: '', ft: '', fps1: '', fps01: '', warn: '',
    cpuU: '', cpuT: '', gpuU: '', gpuT: '',
    theme: '', font: '', corner: '', opacity: '', metricsSig: '', displaySig: '',
    w: 0, h: 0
  };
  var _activeMetrics = {
    fps: true,
    fps1Low: true,
    fps01Low: false,
    frameTimeMs: true,
    cpuUsage: true,
    cpuTemp: true,
    gpuUsage: true,
    gpuTemp: true
  };
  var _lastStatsData = {};

  function applyMetricVisibility(data) {
    var hudRoot = document.getElementById('hudRoot');
    var grpFps = document.getElementById('grpFps');
    var partFps = document.getElementById('partFps');
    var partFt = document.getElementById('partFrameTime');
    var part1 = document.getElementById('partFps1Low');
    var part01 = document.getElementById('partFps01Low');
    var grpCpu = document.getElementById('grpCpu');
    var cpuU = document.getElementById('cpuUsageVal');
    var cpuT = document.getElementById('cpuTempVal');
    var grpGpu = document.getElementById('grpGpu');
    var gpuU = document.getElementById('gpuUsageVal');
    var gpuT = document.getElementById('gpuTempVal');
    var divFpsCpu = document.getElementById('divFpsCpu');
    var divCpuGpu = document.getElementById('divCpuGpu');

    var showFps = _activeMetrics.fps !== false;
    var showFt = _activeMetrics.frameTimeMs !== false;
    var show1 = _activeMetrics.fps1Low !== false;
    var show01 = Boolean(_activeMetrics.fps01Low);
    var showCpuU = _activeMetrics.cpuUsage !== false;
    var showCpuT = _activeMetrics.cpuTemp !== false;
    var showGpuU = _activeMetrics.gpuUsage !== false;
    var showGpuT = _activeMetrics.gpuTemp !== false;

    var hasFpsGrp = showFps || showFt || show1 || show01;
    var hasCpuGrp = showCpuU || showCpuT;
    var hasGpuGrp = showGpuU || showGpuT;
    var hasAny = hasFpsGrp || hasCpuGrp || hasGpuGrp;

    if (hudRoot) hudRoot.style.display = hasAny ? 'inline-flex' : 'none';
    if (grpFps) grpFps.style.display = hasFpsGrp ? 'inline-flex' : 'none';
    if (partFps) partFps.style.display = showFps ? 'inline-flex' : 'none';
    if (partFt) partFt.style.display = showFt ? 'inline-flex' : 'none';
    if (part1) part1.style.display = show1 ? 'inline-flex' : 'none';
    if (part01) part01.style.display = show01 ? 'inline-flex' : 'none';
    if (grpCpu) grpCpu.style.display = hasCpuGrp ? 'inline-flex' : 'none';
    if (cpuU) cpuU.style.display = showCpuU ? '' : 'none';
    if (grpGpu) grpGpu.style.display = hasGpuGrp ? 'inline-flex' : 'none';
    if (gpuU) gpuU.style.display = showGpuU ? '' : 'none';

    var hasCpuTempVal = data && data.cpuTemp !== null && data.cpuTemp !== undefined;
    if (cpuT) {
      if (!showCpuT) {
        cpuT.style.display = 'none';
      } else if (hasCpuTempVal) {
        cpuT.style.display = '';
      } else if (!showCpuU) {
        cpuT.textContent = '--°C';
        cpuT.style.color = 'var(--hud-unit, #e2e8f0)';
        cpuT.style.display = '';
        _lastHudState.cpuT = '--°C';
      } else {
        cpuT.style.display = 'none';
      }
    }

    var hasGpuTempVal = data && data.gpuTemp !== null && data.gpuTemp !== undefined;
    if (gpuT) {
      if (!showGpuT) {
        gpuT.style.display = 'none';
      } else if (hasGpuTempVal) {
        gpuT.style.display = '';
      } else if (!showGpuU) {
        gpuT.textContent = '--°C';
        gpuT.style.color = 'var(--hud-unit, #e2e8f0)';
        gpuT.style.display = '';
        _lastHudState.gpuT = '--°C';
      } else {
        gpuT.style.display = 'none';
      }
    }

    if (divFpsCpu) divFpsCpu.style.display = (hasFpsGrp && (hasCpuGrp || hasGpuGrp)) ? '' : 'none';
    if (divCpuGpu) divCpuGpu.style.display = (hasCpuGrp && hasGpuGrp) ? '' : 'none';
  }

  window.updateHudStats = function (data) {
    if (!data) data = _lastStatsData || {};
    var fpsEl = document.getElementById('fpsVal');
    var ftEl = document.getElementById('frameTimeVal');
    var fps1El = document.getElementById('fps1LowVal');
    var fps01El = document.getElementById('fps01LowVal');
    var cpuU = document.getElementById('cpuUsageVal');
    var cpuT = document.getElementById('cpuTempVal');
    var gpuU = document.getElementById('gpuUsageVal');
    var gpuT = document.getElementById('gpuTempVal');

    var hasLiveFps = data.fps !== null && data.fps !== undefined && data.fps > 0;
    var nextFps = hasLiveFps ? String(data.fps) : '--';
    if (fpsEl && _lastHudState.fps !== nextFps) {
      fpsEl.textContent = nextFps;
      _lastHudState.fps = nextFps;
    }

    var nextFt = (hasLiveFps && data.avgFrameTimeMs !== null && data.avgFrameTimeMs !== undefined && data.avgFrameTimeMs > 0)
      ? Number(data.avgFrameTimeMs).toFixed(1)
      : '--';
    if (ftEl && _lastHudState.ft !== nextFt) {
      ftEl.textContent = nextFt;
      _lastHudState.ft = nextFt;
    }

    var next1Low = (hasLiveFps && data.fps1Low !== null && data.fps1Low !== undefined && data.fps1Low > 0)
      ? String(Math.round(data.fps1Low))
      : '--';
    if (fps1El && _lastHudState.fps1 !== next1Low) {
      fps1El.textContent = next1Low;
      _lastHudState.fps1 = next1Low;
    }

    var next01Low = (hasLiveFps && data.fps01Low !== null && data.fps01Low !== undefined && data.fps01Low > 0)
      ? String(Math.round(data.fps01Low))
      : '--';
    if (fps01El && _lastHudState.fps01 !== next01Low) {
      fps01El.textContent = next01Low;
      _lastHudState.fps01 = next01Low;
    }

    var warnEl = document.getElementById('fpsWarn');
    if (warnEl) {
      var nextWarn = (nextFps === '--' && data.fpsAdvisory === 'needs-admin') ? 'ADM' : '';
      if (_lastHudState.warn !== nextWarn) {
        warnEl.style.display = nextWarn ? 'inline' : 'none';
        if (nextWarn) {
          warnEl.textContent = nextWarn;
          warnEl.title = 'Run as Administrator for standalone ETW FPS tracing';
        }
        _lastHudState.warn = nextWarn;
      }
    }

    var cpuVal = (data.cpuUsage !== null && data.cpuUsage !== undefined) ? data.cpuUsage : 0;
    var nextCpuU = cpuVal + '%';
    if (cpuU && _lastHudState.cpuU !== nextCpuU) {
      cpuU.textContent = nextCpuU;
      window.applyMetricTone(cpuU, cpuVal, 'usage');
      _lastHudState.cpuU = nextCpuU;
    }

    var nextCpuT = (data.cpuTemp !== null && data.cpuTemp !== undefined) ? (data.cpuTemp + '°C') : '';
    if (cpuT && nextCpuT && _lastHudState.cpuT !== nextCpuT) {
      cpuT.textContent = nextCpuT;
      window.applyMetricTone(cpuT, data.cpuTemp, 'temp');
      _lastHudState.cpuT = nextCpuT;
    } else if (cpuT && !nextCpuT && _activeMetrics.cpuUsage !== false) {
      _lastHudState.cpuT = '';
    }

    var gpuVal = (data.gpuUsage !== null && data.gpuUsage !== undefined) ? data.gpuUsage : 0;
    var nextGpuU = gpuVal + '%';
    if (gpuU && _lastHudState.gpuU !== nextGpuU) {
      gpuU.textContent = nextGpuU;
      window.applyMetricTone(gpuU, gpuVal, 'usage');
      _lastHudState.gpuU = nextGpuU;
    }

    var nextGpuT = (data.gpuTemp !== null && data.gpuTemp !== undefined) ? (data.gpuTemp + '°C') : '';
    if (gpuT && nextGpuT && _lastHudState.gpuT !== nextGpuT) {
      gpuT.textContent = nextGpuT;
      window.applyMetricTone(gpuT, data.gpuTemp, 'temp');
      _lastHudState.gpuT = nextGpuT;
    } else if (gpuT && !nextGpuT && _activeMetrics.gpuUsage !== false) {
      _lastHudState.gpuT = '';
    }

    applyMetricVisibility(data);
  };

  var _ovResizeRaf = 0;
  var _pendingForceMeasure = false;
  function scheduleHudMeasure(force) {
    if (!window.measureHudRoot || !window.hudBridge || !window.hudBridge.notifySize) return;
    if (force) _pendingForceMeasure = true;
    var runMeasure = function (isFinal) {
      var useForce = Boolean(force || _pendingForceMeasure);
      var size = window.measureHudRoot();
      if (!size || size.width <= 0 || size.height <= 0) {
        if (isFinal) _pendingForceMeasure = false;
        return;
      }
      if (useForce || Math.abs(size.width - _lastHudState.w) > 0 || Math.abs(size.height - _lastHudState.h) > 0) {
        _lastHudState.w = size.width;
        _lastHudState.h = size.height;
        window.hudBridge.notifySize({ width: size.width, height: size.height, force: useForce });
      }
      if (isFinal) _pendingForceMeasure = false;
    };
    runMeasure(false);
    if (_ovResizeRaf) cancelAnimationFrame(_ovResizeRaf);
    _ovResizeRaf = requestAnimationFrame(function () {
      _ovResizeRaf = 0;
      runMeasure(true);
    });
  }

  if (window.hudBridge && window.hudBridge.onOverlayPayload) {
    window.hudBridge.onOverlayPayload(function (payload) {
      if (!payload) return;
      var forceMeasure = Boolean(payload.remeasure);
      var layoutDirty = forceMeasure;
      if (payload.themeId && payload.themeId !== _lastHudState.theme) {
        _lastHudState.theme = payload.themeId;
        window.setOverlayTheme && window.setOverlayTheme(payload.themeId);
      }
      if (payload.fontSize && payload.fontSize !== _lastHudState.font) {
        _lastHudState.font = payload.fontSize;
        window.setOverlayFontSize && window.setOverlayFontSize(payload.fontSize);
        layoutDirty = true;
        forceMeasure = true;
      }
      if (payload.displayMeta && typeof payload.displayMeta === 'object') {
        var nextDispSig = JSON.stringify(payload.displayMeta);
        if (nextDispSig !== _lastHudState.displaySig) {
          _lastHudState.displaySig = nextDispSig;
          window.setOverlayDisplayContext && window.setOverlayDisplayContext(payload.displayMeta);
          layoutDirty = true;
          forceMeasure = true;
        }
      }
      if (payload.corner && payload.corner !== _lastHudState.corner) {
        _lastHudState.corner = payload.corner;
        window.setOverlayCorner && window.setOverlayCorner(payload.corner);
        layoutDirty = true;
        forceMeasure = true;
      }
      if (payload.opacity !== undefined && payload.opacity !== null) {
        var nextOpacity = Math.min(1, Math.max(0.4, Number(payload.opacity) || 1));
        var nextOpStr = String(nextOpacity);
        if (nextOpStr !== _lastHudState.opacity) {
          _lastHudState.opacity = nextOpStr;
          var hudRootEl = document.getElementById('hudRoot');
          if (hudRootEl) hudRootEl.style.opacity = nextOpStr;
        }
      }
      var metricsChanged = false;
      if (payload.metrics && typeof payload.metrics === 'object') {
        var nextSig = JSON.stringify(payload.metrics);
        if (nextSig !== _lastHudState.metricsSig) {
          _lastHudState.metricsSig = nextSig;
          _activeMetrics = {
            fps: payload.metrics.fps !== false,
            fps1Low: payload.metrics.fps1Low !== false,
            fps01Low: Boolean(payload.metrics.fps01Low),
            frameTimeMs: payload.metrics.frameTimeMs !== false,
            cpuUsage: payload.metrics.cpuUsage !== false,
            cpuTemp: payload.metrics.cpuTemp !== false,
            gpuUsage: payload.metrics.gpuUsage !== false,
            gpuTemp: payload.metrics.gpuTemp !== false
          };
          metricsChanged = true;
          layoutDirty = true;
          forceMeasure = true;
        }
      }
      if (payload.stats) {
        _lastStatsData = payload.stats;
        window.updateHudStats(payload.stats);
        layoutDirty = true;
      } else if (metricsChanged) {
        window.updateHudStats(_lastStatsData);
      }
      if (layoutDirty) {
        scheduleHudMeasure(forceMeasure);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    applyMetricVisibility(_lastStatsData);
    scheduleHudMeasure(true);
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      scheduleHudMeasure(true);
    }).catch(function () {});
  }
})();
