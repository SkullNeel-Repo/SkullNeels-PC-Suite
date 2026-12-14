(function () {
  var MAX_SPARK_SAMPLES = 28;
  var _ftHistory = [];
  var _lastHudState = {
    fps: '', ft: '', fps1: '', fps01: '', warn: '',
    cpuU: '', cpuT: '', gpuU: '', gpuT: '',
    ramU: '', ramGb: '', profile: '',
    theme: '', font: '', corner: '', layout: '', opacity: '', metricsSig: '', displaySig: '',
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
    gpuTemp: true,
    ram: true,
    gameProfile: true,
    sparkline: true,
    microBars: true
  };
  var _lastStatsData = {};

  function computeFrameTimeSparkline(samples, width, height) {
    var w = width || 56;
    var h = height || 14;
    if (!Array.isArray(samples) || samples.length < 2) {
      var flatY = (h - 2.5).toFixed(1);
      return {
        points: '0,' + flatY + ' ' + w + ',' + flatY,
        hasSpike: false,
        spikeX: 0,
        spikeY: 0
      };
    }
    var minVal = Infinity;
    var maxVal = -Infinity;
    var sum = 0;
    for (var i = 0; i < samples.length; i++) {
      var v = samples[i];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
      sum += v;
    }
    var avg = sum / samples.length;
    var lo = Math.max(1, Math.min(minVal * 0.85, avg * 0.65));
    var hi = Math.max(lo + 6, maxVal * 1.12, avg * 1.45);
    var span = hi - lo;
    var padTop = 1.8;
    var padBottom = 1.8;
    var usableH = Math.max(4, h - padTop - padBottom);
    var stepX = samples.length > 1 ? (w / (samples.length - 1)) : w;
    var pts = [];
    var spikeThreshold = Math.max(20, avg * 1.65);
    var spikeIdx = -1;
    var spikeVal = -1;

    for (var j = 0; j < samples.length; j++) {
      var sVal = samples[j];
      var norm = Math.max(0, Math.min(1, (sVal - lo) / span));
      var x = Number((j * stepX).toFixed(1));
      var y = Number((h - padBottom - norm * usableH).toFixed(1));
      pts.push(x + ',' + y);
      if (sVal >= spikeThreshold && sVal >= spikeVal) {
        spikeVal = sVal;
        spikeIdx = j;
      }
    }

    var spikeX = 0;
    var spikeY = 0;
    if (spikeIdx >= 0) {
      var spNorm = Math.max(0, Math.min(1, (samples[spikeIdx] - lo) / span));
      spikeX = Number((spikeIdx * stepX).toFixed(1));
      spikeY = Number((h - padBottom - spNorm * usableH).toFixed(1));
    }

    return {
      points: pts.join(' '),
      hasSpike: spikeIdx >= 0,
      spikeX: spikeX,
      spikeY: spikeY
    };
  }

  function updateFrameTimeSparkline(data, hasLiveFps) {
    var haloEl = document.getElementById('fpsSparkHalo');
    var lineEl = document.getElementById('fpsSparkLine');
    var spikeEl = document.getElementById('fpsSparkSpike');
    if (!haloEl || !lineEl) return;

    if (hasLiveFps) {
      var ftMs = (data && Number.isFinite(Number(data.avgFrameTimeMs)) && Number(data.avgFrameTimeMs) > 0)
        ? Number(data.avgFrameTimeMs)
        : (1000 / Math.max(1, Number(data.fps)));
      var clampedFt = Math.max(1, Math.min(200, ftMs));
      _ftHistory.push(clampedFt);
      if (_ftHistory.length > MAX_SPARK_SAMPLES) {
        _ftHistory.shift();
      }
    } else if (_ftHistory.length > 0) {
      _ftHistory.length = 0;
    }

    var graph = computeFrameTimeSparkline(_ftHistory, 56, 14);
    haloEl.setAttribute('points', graph.points);
    lineEl.setAttribute('points', graph.points);
    if (spikeEl) {
      if (graph.hasSpike) {
        spikeEl.setAttribute('cx', String(graph.spikeX));
        spikeEl.setAttribute('cy', String(graph.spikeY));
        spikeEl.style.display = 'inline';
      } else {
        spikeEl.style.display = 'none';
      }
    }
  }

  function resolveSeverityRank(tier) {
    if (tier === 'high') return 3;
    if (tier === 'moderate') return 2;
    return 1;
  }

  function updateMicroBar(fillEl, usageVal, tempVal, kind) {
    if (!fillEl) return;
    var hasUsage = usageVal !== null && usageVal !== undefined && Number.isFinite(Number(usageVal));
    var hasTemp = tempVal !== null && tempVal !== undefined && Number.isFinite(Number(tempVal));
    var pct = 0;
    if (hasUsage) {
      pct = Math.max(0, Math.min(100, Number(usageVal)));
    } else if (hasTemp) {
      // Map 30C..95C smoothly into 0..100% when usage is unticked
      pct = Math.max(0, Math.min(100, ((Number(tempVal) - 30) / 65) * 100));
    }

    var uTone = hasUsage ? window.getMetricLevelTone(usageVal, kind || 'usage') : null;
    var tTone = hasTemp ? window.getMetricLevelTone(tempVal, 'temp') : null;
    var bestTone = uTone || tTone || window.getMetricLevelTone(0, 'usage');
    if (uTone && tTone && resolveSeverityRank(tTone.tier) > resolveSeverityRank(uTone.tier)) {
      bestTone = tTone;
    }

    var roundedPct = Math.round(pct);
    var freePct = Math.max(0, 100 - roundedPct);
    fillEl.style.width = Math.max(pct > 0 ? 4 : 0, roundedPct) + '%';
    fillEl.style.backgroundColor = bestTone.color;
    fillEl.style.boxShadow = '0 0 5px ' + bestTone.glow;
    fillEl.dataset.tier = bestTone.tier;
    fillEl.dataset.pct = String(roundedPct);
    fillEl.dataset.freePct = String(freePct);
    if (fillEl.parentElement) {
      fillEl.parentElement.dataset.pct = String(roundedPct);
      fillEl.parentElement.dataset.freePct = String(freePct);
      fillEl.parentElement.title = roundedPct + '% used · ' + freePct + '% available';
    }
  }

  function applyMetricVisibility(data) {
    var hudRoot = document.getElementById('hudRoot');
    var grpProfile = document.getElementById('grpProfile');
    var divProfileFps = document.getElementById('divProfileFps');
    var grpFps = document.getElementById('grpFps');
    var partFps = document.getElementById('partFps');
    var partSpark = document.getElementById('partSparkline');
    var partFt = document.getElementById('partFrameTime');
    var part1 = document.getElementById('partFps1Low');
    var part01 = document.getElementById('partFps01Low');
    var grpCpu = document.getElementById('grpCpu');
    var cpuU = document.getElementById('cpuUsageVal');
    var cpuT = document.getElementById('cpuTempVal');
    var cpuBarTrack = document.getElementById('cpuBarTrack');
    var grpGpu = document.getElementById('grpGpu');
    var gpuU = document.getElementById('gpuUsageVal');
    var gpuT = document.getElementById('gpuTempVal');
    var gpuBarTrack = document.getElementById('gpuBarTrack');
    var grpRam = document.getElementById('grpRam');
    var ramBarTrack = document.getElementById('ramBarTrack');
    var divFpsCpu = document.getElementById('divFpsCpu');
    var divCpuGpu = document.getElementById('divCpuGpu');
    var divGpuRam = document.getElementById('divGpuRam');

    var showFps = _activeMetrics.fps !== false;
    var showFt = _activeMetrics.frameTimeMs !== false;
    var show1 = _activeMetrics.fps1Low !== false;
    var show01 = Boolean(_activeMetrics.fps01Low);
    var showCpuU = _activeMetrics.cpuUsage !== false;
    var showCpuT = _activeMetrics.cpuTemp !== false;
    var showGpuU = _activeMetrics.gpuUsage !== false;
    var showGpuT = _activeMetrics.gpuTemp !== false;
    var showRam = _activeMetrics.ram !== false;
    var showProfileOpt = _activeMetrics.gameProfile !== false;
    var showSpark = _activeMetrics.sparkline !== false;
    var showBars = _activeMetrics.microBars !== false;

    var profileName = (data && typeof data.activeGameProfile === 'string') ? data.activeGameProfile.trim() : '';
    var hasProfileGrp = Boolean(showProfileOpt && profileName);
    var hasFpsGrp = showFps || showFt || show1 || show01;
    var hasCpuGrp = showCpuU || showCpuT;
    var hasGpuGrp = showGpuU || showGpuT;
    var hasRamGrp = showRam;
    var hasAny = hasProfileGrp || hasFpsGrp || hasCpuGrp || hasGpuGrp || hasRamGrp;

    if (hudRoot) hudRoot.style.display = hasAny ? 'inline-flex' : 'none';
    if (grpProfile) grpProfile.style.display = hasProfileGrp ? 'inline-flex' : 'none';
    if (grpFps) grpFps.style.display = hasFpsGrp ? 'inline-flex' : 'none';
    if (partFps) partFps.style.display = showFps ? 'inline-flex' : 'none';
    if (partSpark) partSpark.style.display = (showSpark && hasFpsGrp) ? 'inline-flex' : 'none';
    if (partFt) partFt.style.display = showFt ? 'inline-flex' : 'none';
    if (part1) part1.style.display = show1 ? 'inline-flex' : 'none';
    if (part01) part01.style.display = show01 ? 'inline-flex' : 'none';
    if (grpCpu) grpCpu.style.display = hasCpuGrp ? 'inline-flex' : 'none';
    if (cpuU) cpuU.style.display = showCpuU ? '' : 'none';
    if (cpuBarTrack) cpuBarTrack.style.display = (showBars && hasCpuGrp) ? 'block' : 'none';
    if (grpGpu) grpGpu.style.display = hasGpuGrp ? 'inline-flex' : 'none';
    if (gpuU) gpuU.style.display = showGpuU ? '' : 'none';
    if (gpuBarTrack) gpuBarTrack.style.display = (showBars && hasGpuGrp) ? 'block' : 'none';
    if (grpRam) grpRam.style.display = hasRamGrp ? 'inline-flex' : 'none';
    if (ramBarTrack) ramBarTrack.style.display = (showBars && hasRamGrp) ? 'block' : 'none';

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

    if (divProfileFps) divProfileFps.style.display = (hasProfileGrp && (hasFpsGrp || hasCpuGrp || hasGpuGrp || hasRamGrp)) ? '' : 'none';
    if (divFpsCpu) divFpsCpu.style.display = (hasFpsGrp && (hasCpuGrp || hasGpuGrp || hasRamGrp)) ? '' : 'none';
    if (divCpuGpu) divCpuGpu.style.display = (hasCpuGrp && (hasGpuGrp || hasRamGrp)) ? '' : 'none';
    if (divGpuRam) divGpuRam.style.display = (hasGpuGrp && hasRamGrp) ? '' : 'none';
  }

  window._hudOverlayHelpers = {
    computeFrameTimeSparkline: computeFrameTimeSparkline
  };

  window.updateHudStats = function (data) {
    if (!data) data = _lastStatsData || {};
    var profileEl = document.getElementById('profileNameVal');
    var fpsEl = document.getElementById('fpsVal');
    var ftEl = document.getElementById('frameTimeVal');
    var fps1El = document.getElementById('fps1LowVal');
    var fps01El = document.getElementById('fps01LowVal');
    var cpuU = document.getElementById('cpuUsageVal');
    var cpuT = document.getElementById('cpuTempVal');
    var cpuBarFill = document.getElementById('cpuBarFill');
    var gpuU = document.getElementById('gpuUsageVal');
    var gpuT = document.getElementById('gpuTempVal');
    var gpuBarFill = document.getElementById('gpuBarFill');
    var ramU = document.getElementById('ramUsageVal');
    var ramGb = document.getElementById('ramGbVal');
    var ramBarFill = document.getElementById('ramBarFill');

    var nextProfile = (typeof data.activeGameProfile === 'string') ? data.activeGameProfile.trim() : '';
    if (profileEl && _lastHudState.profile !== nextProfile) {
      profileEl.textContent = nextProfile;
      _lastHudState.profile = nextProfile;
    }

    var hasLiveFps = data.fps !== null && data.fps !== undefined && Number(data.fps) > 0;
    var nextFps = hasLiveFps ? String(Math.round(Number(data.fps))) : '--';
    if (fpsEl && _lastHudState.fps !== nextFps) {
      fpsEl.textContent = nextFps;
      _lastHudState.fps = nextFps;
    }

    var nextFt = (hasLiveFps && data.avgFrameTimeMs !== null && data.avgFrameTimeMs !== undefined && Number(data.avgFrameTimeMs) > 0)
      ? Number(data.avgFrameTimeMs).toFixed(1)
      : '--';
    if (ftEl && _lastHudState.ft !== nextFt) {
      ftEl.textContent = nextFt;
      _lastHudState.ft = nextFt;
    }

    var next1Low = (hasLiveFps && data.fps1Low !== null && data.fps1Low !== undefined && Number(data.fps1Low) > 0)
      ? String(Math.round(Number(data.fps1Low)))
      : '--';
    if (fps1El && _lastHudState.fps1 !== next1Low) {
      fps1El.textContent = next1Low;
      _lastHudState.fps1 = next1Low;
    }

    var next01Low = (hasLiveFps && data.fps01Low !== null && data.fps01Low !== undefined && Number(data.fps01Low) > 0)
      ? String(Math.round(Number(data.fps01Low)))
      : '--';
    if (fps01El && _lastHudState.fps01 !== next01Low) {
      fps01El.textContent = next01Low;
      _lastHudState.fps01 = next01Low;
    }

    if (_activeMetrics.sparkline !== false) {
      updateFrameTimeSparkline(data, hasLiveFps);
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
    updateMicroBar(
      cpuBarFill,
      _activeMetrics.cpuUsage !== false ? cpuVal : null,
      _activeMetrics.cpuTemp !== false ? data.cpuTemp : null,
      'usage'
    );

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
    updateMicroBar(
      gpuBarFill,
      _activeMetrics.gpuUsage !== false ? gpuVal : null,
      _activeMetrics.gpuTemp !== false ? data.gpuTemp : null,
      'usage'
    );

    var ramPct = (data.ramUsage !== null && data.ramUsage !== undefined && Number.isFinite(Number(data.ramUsage)))
      ? Math.max(0, Math.min(100, Math.round(Number(data.ramUsage))))
      : null;
    var nextRamU = ramPct !== null ? (ramPct + '%') : '--%';
    if (ramU && _lastHudState.ramU !== nextRamU) {
      ramU.textContent = nextRamU;
      if (ramPct !== null) {
        window.applyMetricTone(ramU, ramPct, 'ram');
      } else {
        ramU.style.color = 'var(--hud-ram, #a5f3fc)';
      }
      _lastHudState.ramU = nextRamU;
    }
    var usedGbNum = Number(data.usedMemGB);
    var nextRamGb = (Number.isFinite(usedGbNum) && usedGbNum > 0) ? (usedGbNum.toFixed(1) + 'G') : '';
    if (ramGb && _lastHudState.ramGb !== nextRamGb) {
      ramGb.textContent = nextRamGb;
      ramGb.style.display = nextRamGb ? '' : 'none';
      _lastHudState.ramGb = nextRamGb;
    }
    updateMicroBar(ramBarFill, ramPct !== null ? ramPct : 0, null, 'ram');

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
      if (payload.layout && payload.layout !== _lastHudState.layout) {
        _lastHudState.layout = payload.layout;
        window.setOverlayLayout && window.setOverlayLayout(payload.layout);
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
            gpuTemp: payload.metrics.gpuTemp !== false,
            ram: payload.metrics.ram !== false,
            gameProfile: payload.metrics.gameProfile !== false,
            sparkline: payload.metrics.sparkline !== false,
            microBars: payload.metrics.microBars !== false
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
