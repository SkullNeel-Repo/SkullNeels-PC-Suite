(function () {
  var MAX_SAMPLES = 40;
  var FG_MULT_CANDIDATES = [2, 3, 4, 5, 6];
  var _ftSamples = [];
  var _mode = 'compact';
  var _scale = 1.0;

  // Lightweight caches to minimize DOM lookups, layout thrash, and style recalcs
  var _elCache = Object.create(null);
  var _prevText = Object.create(null);
  var _prevColor = Object.create(null);
  var _prevHidden = Object.create(null);
  var _prevBarW = Object.create(null);
  var _prevBarBg = Object.create(null);
  var _prevAttr = Object.create(null);
  var _lastFgKey = '';
  var _lastLayoutKey = '';
  var _lastOpacity = '';
  var _lastRail = '';
  var _lastScale = '';
  var _lastCorner = '';
  var _lastBlurAttr = '';
  var _lastVisualModeAttr = '';
  var _lastFullscreenAttr = '';
  var _lastAdvTone = '';
  var _lastHotkey = undefined;
  var _lastGameName = null;
  var _impGraphVer = -1;
  var _detGraphVer = -1;
  var _graphVer = 0;
  var _lastImpStroke = '';
  var _lastDetStroke = '';

  function $(id) {
    var el = _elCache[id];
    if (el !== undefined) return el;
    el = document.getElementById(id) || null;
    _elCache[id] = el;
    return el;
  }

  function setText(id, text) {
    var s = String(text);
    if (_prevText[id] === s) return;
    var el = $(id);
    if (!el) return;
    _prevText[id] = s;
    if (el.textContent !== s) el.textContent = s;
  }

  function setColor(id, color) {
    if (!color || _prevColor[id] === color) return;
    var el = $(id);
    if (!el) return;
    _prevColor[id] = color;
    if (el.style.color !== color) el.style.color = color;
  }

  function setHidden(id, hidden) {
    var h = Boolean(hidden);
    if (_prevHidden[id] === h) return;
    var el = $(id);
    if (!el) return;
    _prevHidden[id] = h;
    if (h) el.classList.add('is-hidden');
    else el.classList.remove('is-hidden');
  }

  function setAttr(el, key, attr, value) {
    var cacheKey = key + ':' + attr;
    if (_prevAttr[cacheKey] === value) return;
    _prevAttr[cacheKey] = value;
    el.setAttribute(attr, value);
  }

  function loadColor(pct) {
    var n = Number(pct);
    if (!Number.isFinite(n) || n < 0) return '#94a3b8';
    if (n >= 85) return '#ef4444';
    if (n >= 60) return '#f59e0b';
    return '#22c55e';
  }

  function fpsColor(fps) {
    var n = Number(fps);
    if (!Number.isFinite(n) || n <= 0) return '#cbd5e1';
    if (n < 30) return '#f87171';
    if (n < 60) return '#fbbf24';
    if (n >= 120) return '#4ade80';
    return '#f8fafc';
  }

  function ftColor(ms) {
    var n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return '#cbd5e1';
    if (n > 33.4) return '#f87171';
    if (n > 16.8) return '#fbbf24';
    if (n <= 8.5) return '#4ade80';
    return '#f8fafc';
  }

  function tempColor(t) {
    var n = Number(t);
    if (!Number.isFinite(n) || n <= 0) return '#cbd5e1';
    if (n >= 85) return '#fca5a5';
    if (n >= 70) return '#fde68a';
    return '#86efac';
  }

  function pingColor(ms) {
    var n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return '#cbd5e1';
    if (n >= 80) return '#fca5a5';
    if (n >= 40) return '#fde68a';
    return '#86efac';
  }

  function railColorForHealth(advTone, ftVal) {
    if (advTone === 'danger' || (ftVal !== null && ftVal > 33.4)) return '#ef4444';
    if (advTone === 'amber' || (ftVal !== null && ftVal > 16.8)) return '#f59e0b';
    if (advTone === 'good') return '#22c55e';
    return '#22d3ee';
  }

  function graphColors(ftVal) {
    if (ftVal !== null && ftVal > 33.4) return { stroke: '#f87171', fill: 'rgba(248,113,113,0.24)' };
    if (ftVal !== null && ftVal > 16.8) return { stroke: '#fb923c', fill: 'rgba(249,115,22,0.26)' };
    if (ftVal !== null && ftVal <= 8.5) return { stroke: '#4ade80', fill: 'rgba(74,222,128,0.22)' };
    return { stroke: '#22d3ee', fill: 'rgba(34,211,238,0.22)' };
  }

  function setBar(id, pct, colorOverride) {
    var safe = pct > 0 ? (pct >= 100 ? 1 : pct / 100) : 0;
    var tStr = 'scaleX(' + safe.toFixed(3) + ')';
    var tChanged = _prevBarW[id] !== tStr;
    var cChanged = Boolean(colorOverride && _prevBarBg[id] !== colorOverride);
    if (!tChanged && !cChanged) return;
    var el = $(id);
    if (!el) return;
    if (tChanged) {
      _prevBarW[id] = tStr;
      el.style.transform = tStr;
    }
    if (cChanged) {
      _prevBarBg[id] = colorOverride;
      el.style.background = colorOverride;
    }
  }

  function buildAreaGraph(samples, w, h) {
    var len = samples.length;
    if (len < 2) {
      var yBase = h - 4;
      var flatLine = '0,' + yBase + ' ' + w + ',' + yBase;
      return {
        line: flatLine,
        area: '0,' + h + ' ' + flatLine + ' ' + w + ',' + h,
        yMax: 33,
        yMid: 17
      };
    }
    var maxVal = 16.6;
    for (var i = 0; i < len; i++) {
      if (samples[i] > maxVal) maxVal = samples[i];
    }
    var ceiling = Math.max(16, Math.ceil(maxVal * 1.15));
    var invCeil = 1 / ceiling;
    var usableH = h - 6;
    var yBottom = h - 3;
    var step = w / (len - 1);
    var lineStr = '';
    for (var j = 0; j < len; j++) {
      var x = Math.round(j * step * 10) / 10;
      var norm = samples[j] * invCeil;
      if (norm < 0) norm = 0;
      else if (norm > 1) norm = 1;
      var y = Math.round((yBottom - norm * usableH) * 10) / 10;
      if (j > 0) lineStr += ' ';
      lineStr += x + ',' + y;
    }
    return {
      line: lineStr,
      area: '0,' + h + ' ' + lineStr + ' ' + w + ',' + h,
      yMax: ceiling,
      yMid: Math.round(ceiling / 2)
    };
  }

  function plainPowerPlan(v) {
    var s = String(v || '').trim();
    if (!s || /^unchanged$/i.test(s)) return '--';
    if (/ultimate[_\s-]*perf|e9a42b02-d5df-448d-aa00-03f14749eb61/i.test(s)) return 'Ultimate Performance';
    if (/high[_\s-]*perf|scheme_min|8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c/i.test(s)) return 'High Performance';
    if (/power[_\s-]*saver|scheme_max|a1841308-3541-4fab-bc81-f71556f20b4a/i.test(s)) return 'Power Saver';
    if (/balanced|scheme_balanced|381b4222-f694-41f0-9685-ff5bb260df2e/i.test(s)) return 'Balanced';
    var stripped = s
      .replace(/\s*\([0-9a-fA-F-]{36}\)\s*/g, '')
      .replace(/\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!stripped || /^0x[0-9a-f]+$/i.test(stripped) || /^power\s*scheme$/i.test(stripped)) return 'Custom';
    return stripped;
  }

  function plainPriority(v) {
    if (v === null || v === undefined || v === '') return '--';
    var s = String(v).trim();
    if (!s || /^unchanged$/i.test(s)) return '--';
    var cleaned = s.replace(/^win32priorityseparation\s*=\s*/i, '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    if (/^0x26$/i.test(cleaned) || cleaned === '38' || /high[_\s-]*foreground/i.test(cleaned)) return 'High Foreground';
    if (/^0x28$/i.test(cleaned) || cleaned === '40') return 'High (Fixed)';
    if (/^0x24$/i.test(cleaned) || cleaned === '36') return 'High (Variable)';
    if (/^0x18$/i.test(cleaned) || cleaned === '24') return 'Long Fixed';
    if (/^0x1a$/i.test(cleaned) || cleaned === '26') return 'Background Favored';
    if (/^0x0?2$/i.test(cleaned) || cleaned === '2' || cleaned === '0' || /^balanced$/i.test(cleaned) || /^normal$/i.test(cleaned) || /^default$/i.test(cleaned)) return 'Balanced';
    if (/high/i.test(cleaned)) return 'High';
    if (/normal|default|standard/i.test(cleaned)) return 'Balanced';
    if (/^0x[0-9a-f]+$/i.test(cleaned) || /^\d+$/.test(cleaned)) return 'Custom';
    return cleaned.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Custom';
  }

  function syncAllFgBadges(isFgActive, badgeText, tooltip) {
    var key = isFgActive ? (badgeText + '|' + tooltip) : '0';
    if (key === _lastFgKey) return;
    _lastFgKey = key;
    var ids = ['cFgBadge', 'iFgBadge', 'dFgBadge'];
    for (var i = 0; i < ids.length; i++) {
      var el = $(ids[i]);
      if (!el) continue;
      if (isFgActive) {
        if (_prevHidden[ids[i]] !== false) {
          _prevHidden[ids[i]] = false;
          el.classList.remove('is-hidden');
        }
        if (el.textContent !== badgeText) el.textContent = badgeText;
        if (el.title !== tooltip) el.title = tooltip;
      } else {
        if (_prevHidden[ids[i]] !== true) {
          _prevHidden[ids[i]] = true;
          el.classList.add('is-hidden');
        }
      }
    }
  }

  function applyMode(mode) {
    var valid = (mode === 'off' || mode === 'compact' || mode === 'important' || mode === 'detailed')
      ? mode
      : 'compact';
    if (_mode === valid) return false;
    _mode = valid;
    var root = $('deckRoot');
    if (root) root.dataset.mode = valid;
    return true;
  }

  function applyScale(scale) {
    var s = Number(scale);
    if (!Number.isFinite(s)) return false;
    var clamped = Math.max(0.75, Math.min(1.5, Math.round(s * 100) / 100));
    var sStr = String(clamped);
    if (_lastScale === sStr) return false;
    _scale = clamped;
    _lastScale = sStr;
    var root = $('deckRoot');
    if (root) root.style.zoom = sStr;
    return true;
  }

  function resolveFgFast(hasFps, fpsVal, fgInfo, stats) {
    if (!hasFps) return { active: false, rendered: null, badge: '', tooltip: '' };
    // Fast path: reuse precomputed payload.frameGen without looping candidates
    if (fgInfo && typeof fgInfo === 'object' && typeof fgInfo.isFrameGenActive === 'boolean') {
      var preRend = Number(fgInfo.renderedFps);
      var rendVal = (preRend > 0 && Number.isFinite(preRend)) ? Math.round(preRend) : fpsVal;
      if (!fgInfo.isFrameGenActive) {
        return { active: false, rendered: rendVal, badge: '', tooltip: '' };
      }
      var preBadge = fgInfo.badgeText;
      var preRatio = Number(fgInfo.ratio);
      if (!preBadge) {
        var multVal = Number(fgInfo.multiplier);
        if (multVal >= 2 && Number.isFinite(multVal)) {
          preBadge = 'FG ' + Math.round(multVal) + 'x';
        } else if (rendVal > 0) {
          var rr = fpsVal / rendVal;
          var bestM = null;
          var bestErr = Infinity;
          for (var c = 0; c < FG_MULT_CANDIDATES.length; c++) {
            var n = FG_MULT_CANDIDATES[c];
            var rel = Math.abs(rr - n) / n;
            if (rel <= 0.12 && rel < bestErr) {
              bestM = n;
              bestErr = rel;
            }
          }
          preBadge = bestM !== null ? ('FG ' + bestM + 'x') : 'FG';
          if (!(preRatio > 0)) preRatio = Math.round(rr * 100) / 100;
        } else {
          preBadge = 'FG';
        }
      }
      var ratioStr = (preRatio > 0 && Number.isFinite(preRatio))
        ? preRatio.toFixed(2)
        : (rendVal > 0 ? (fpsVal / rendVal).toFixed(2) : '');
      return {
        active: true,
        rendered: rendVal,
        badge: preBadge,
        tooltip: 'Displayed ' + fpsVal + ' / Rendered ' + rendVal + ' FPS' + (ratioStr ? (' (~' + ratioStr + 'x)') : '')
      };
    }

    // Fallback path when payload.frameGen is absent
    var rawR = Number(stats.renderedFps);
    var fbRend = (rawR > 0 && Number.isFinite(rawR)) ? Math.round(rawR) : fpsVal;
    var rawRatio = fbRend > 0 ? fpsVal / fbRend : 1;
    var active = Boolean(stats.frameGenActive === true || (fbRend > 0 && rawRatio >= 1.30 && (fpsVal - fbRend) >= 8));
    if (!active) return { active: false, rendered: fbRend, badge: '', tooltip: '' };
    var mult = null;
    if (fbRend > 0 && rawRatio >= 1.30) {
      var minErr = Infinity;
      for (var i = 0; i < FG_MULT_CANDIDATES.length; i++) {
        var cand = FG_MULT_CANDIDATES[i];
        var err = Math.abs(rawRatio - cand) / cand;
        if (err <= 0.12 && err < minErr) {
          mult = cand;
          minErr = err;
        }
      }
    }
    var badge = mult !== null ? ('FG ' + mult + 'x') : 'FG';
    return {
      active: true,
      rendered: fbRend,
      badge: badge,
      tooltip: 'Displayed ' + fpsVal + ' / Rendered ' + fbRend + ' FPS (~' + rawRatio.toFixed(2) + 'x)'
    };
  }

  function updatePayload(payload) {
    if (!payload || typeof payload !== 'object') return;
    var modeChanged = payload.mode ? applyMode(payload.mode) : false;
    var scaleChanged = (payload.scale !== undefined && payload.scale !== null) ? applyScale(payload.scale) : false;
    if (typeof payload.corner === 'string' && payload.corner && payload.corner !== _lastCorner) {
      _lastCorner = payload.corner;
      if (document.body && document.body.dataset) {
        document.body.dataset.corner = payload.corner;
      }
    }
    var root = $('deckRoot');
    if (root) {
      var visualModeAttr = (typeof payload.visualMode === 'string' && payload.visualMode) ? payload.visualMode : 'full_3d';
      if (visualModeAttr !== _lastVisualModeAttr) {
        _lastVisualModeAttr = visualModeAttr;
        if (root.dataset) root.dataset.visualMode = visualModeAttr;
      }
      var fsAttr = payload.isFullscreen === true ? 'true' : 'false';
      if (fsAttr !== _lastFullscreenAttr) {
        _lastFullscreenAttr = fsAttr;
        if (root.dataset) root.dataset.fullscreen = fsAttr;
      }
      var blurDisabled = payload.disableBlur === true || visualModeAttr === 'lite' || visualModeAttr === 'reduced_motion' || payload.isFullscreen === true;
      var blurAttr = blurDisabled ? 'off' : 'on';
      if (blurAttr !== _lastBlurAttr) {
        _lastBlurAttr = blurAttr;
        if (root.dataset) root.dataset.blur = blurAttr;
      }
    }
    if (payload.opacity !== undefined && payload.opacity !== null && root) {
      var parsedOpacity = Number(payload.opacity);
      var clampedOpacity = Number.isFinite(parsedOpacity) ? Math.max(0, Math.min(1, parsedOpacity)) : 1;
      var opStr = String(clampedOpacity);
      if (opStr !== _lastOpacity) {
        _lastOpacity = opStr;
        // Text, numbers, icons & bars stay 100% opaque always — opacity controls glass BG only
        root.style.opacity = '1';
        if (root.style.setProperty) {
          var bgAlpha = (clampedOpacity * 0.72).toFixed(2);
          var bgAlphaAlt = (clampedOpacity * 0.62).toFixed(2);
          var borderAlpha = (clampedOpacity <= 0 ? 0 : Math.max(0.10, clampedOpacity * 0.34)).toFixed(2);
          root.style.setProperty('--hud-bg-alpha', bgAlpha);
          root.style.setProperty('--hud-bg-alpha-alt', bgAlphaAlt);
          root.style.setProperty('--hud-border-alpha', borderAlpha);
        }
      }
    }
    if (payload.hotkey !== undefined && payload.hotkey !== _lastHotkey) {
      _lastHotkey = payload.hotkey;
      setText('dHotkeyHint', payload.hotkey ? ('Cycle: ' + payload.hotkey) : 'Hotkey disabled');
    }

    var stats = payload.stats || {};
    var activeGame = typeof payload.activeGameName === 'string' ? payload.activeGameName.trim() : '';
    var hasGame = activeGame.length > 0;
    if (activeGame !== _lastGameName) {
      _lastGameName = activeGame;
      setText('cGameName', activeGame);
      setHidden('cGameSep', !hasGame);
      setText('iGameName', activeGame);
      setText('dGameName', activeGame);
    }

    var rawFps = Number(stats.fps);
    var hasFps = rawFps > 0 && Number.isFinite(rawFps);
    var fpsVal = hasFps ? Math.round(rawFps) : null;
    var fg = resolveFgFast(hasFps, fpsVal, payload.frameGen, stats);
    syncAllFgBadges(fg.active, fg.badge, fg.tooltip);

    var rawFt = Number(stats.avgFrameTimeMs);
    var ftVal = hasFps
      ? ((rawFt > 0 && Number.isFinite(rawFt)) ? rawFt : (1000 / Math.max(1, fpsVal)))
      : null;

    if (ftVal !== null) {
      _ftSamples.push(ftVal < 1 ? 1 : (ftVal > 200 ? 200 : ftVal));
      if (_ftSamples.length > MAX_SAMPLES) _ftSamples.shift();
      _graphVer++;
    } else if (_ftSamples.length > 0 && payload.clearHistory) {
      _ftSamples.length = 0;
      _graphVer++;
    }

    var cpuNum = Number(stats.cpuUsage);
    var cpu = (stats.cpuUsage !== null && stats.cpuUsage !== undefined && Number.isFinite(cpuNum)) ? Math.round(cpuNum) : null;
    var gpuNum = Number(stats.gpuUsage);
    var gpu = (stats.gpuUsage !== null && stats.gpuUsage !== undefined && Number.isFinite(gpuNum)) ? Math.round(gpuNum) : null;
    var pingRaw = Number(payload.gamePingMs);
    var pingVal = (payload.gamePingMs !== null && payload.gamePingMs !== undefined && pingRaw > 0 && Number.isFinite(pingRaw))
      ? Math.round(pingRaw)
      : null;
    var cpuTempRaw = Number(stats.cpuTemp);
    var cpuTempNum = (cpuTempRaw > 0 && Number.isFinite(cpuTempRaw)) ? Math.round(cpuTempRaw) : null;
    var gpuTempRaw = Number(stats.gpuTemp);
    var gpuTempNum = (gpuTempRaw > 0 && Number.isFinite(gpuTempRaw)) ? Math.round(gpuTempRaw) : null;

    var adv = payload.bottleneck || { headline: 'System telemetry ready', hint: 'Launch a game to capture live frame pacing', tone: 'neutral' };
    var railHex = railColorForHealth(adv.tone, ftVal);
    if (root && railHex !== _lastRail) {
      _lastRail = railHex;
      root.style.setProperty('--hud-rail', railHex);
    }

    var layoutKey = _mode + '|' + _lastScale + '|' + (hasGame ? 1 : 0) + '|' + (fg.active ? fg.badge : '') + '|' + (pingVal !== null ? 1 : 0) + '|' + (cpuTempNum !== null ? 1 : 0) + '|' + (gpuTempNum !== null ? 1 : 0);

    // 1) Compact view — ONLY update when active
    if (_mode === 'compact') {
      setText('cFps', fpsVal !== null ? fpsVal : '--');
      setColor('cFps', fpsColor(fpsVal));
      setText('cCpu', cpu !== null ? (cpu + '%') : '--%');
      setColor('cCpu', cpu !== null ? loadColor(cpu) : '#cbd5e1');
      setHidden('cCpuTemp', cpuTempNum === null);
      if (cpuTempNum !== null) {
        setText('cCpuTemp', cpuTempNum + '°C');
        setColor('cCpuTemp', tempColor(cpuTempNum));
      }
      setText('cGpu', gpu !== null ? (gpu + '%') : '--%');
      setColor('cGpu', gpu !== null ? loadColor(gpu) : '#cbd5e1');
      setHidden('cGpuTemp', gpuTempNum === null);
      if (gpuTempNum !== null) {
        setText('cGpuTemp', gpuTempNum + '°C');
        setColor('cGpuTemp', tempColor(gpuTempNum));
      }
      setHidden('cPingWrap', pingVal === null);
      if (pingVal !== null) {
        setText('cPing', pingVal + 'ms');
        setColor('cPing', pingColor(pingVal));
      }
      if (modeChanged || scaleChanged || layoutKey !== _lastLayoutKey) {
        _lastLayoutKey = layoutKey;
        scheduleMeasure(modeChanged || scaleChanged);
      }
      return;
    }

    var low1Raw = Number(stats.fps1Low);
    var low1 = (hasFps && low1Raw > 0 && Number.isFinite(low1Raw)) ? Math.round(low1Raw) : null;
    var ramRaw = Number(stats.ramUsage);
    var ramPct = (stats.ramUsage !== null && stats.ramUsage !== undefined && Number.isFinite(ramRaw)) ? Math.round(ramRaw) : null;
    var gColors = graphColors(ftVal);

    // 2) Important view — ONLY update when active
    if (_mode === 'important') {
      setText('iFps', fpsVal !== null ? fpsVal : '--');
      setColor('iFps', fpsColor(fpsVal));
      setHidden('iSrcTag', !hasFps);
      if (hasFps) setText('iSrcTag', 'LIVE');
      setText('iFt', ftVal !== null ? (ftVal.toFixed(1) + ' ms') : '-- ms');
      setColor('iFt', ftColor(ftVal));
      setText('i1Low', low1 !== null ? low1 : '--');
      setColor('i1Low', fpsColor(low1));
      setText('iGpu', gpu !== null ? (gpu + '%') : '--%');
      setText('iCpu', cpu !== null ? (cpu + '%') : '--%');
      setText('iRam', ramPct !== null ? (ramPct + '%') : '--%');
      setColor('iGpu', gpu !== null ? loadColor(gpu) : '#cbd5e1');
      setColor('iCpu', cpu !== null ? loadColor(cpu) : '#cbd5e1');
      setColor('iRam', ramPct !== null ? loadColor(ramPct) : '#cbd5e1');
      setBar('iGpuBar', gpu || 0, loadColor(gpu));
      setBar('iCpuBar', cpu || 0, loadColor(cpu));
      setBar('iRamBar', ramPct || 0, loadColor(ramPct));
      if (_impGraphVer !== _graphVer || _lastImpStroke !== gColors.stroke) {
        _impGraphVer = _graphVer;
        _lastImpStroke = gColors.stroke;
        var impGraph = buildAreaGraph(_ftSamples, 274, 22);
        var impLine = $('impSparkLine');
        var impArea = $('impSparkArea');
        if (impLine) {
          setAttr(impLine, 'impSparkLine', 'points', impGraph.line);
          setAttr(impLine, 'impSparkLine', 'stroke', gColors.stroke);
        }
        if (impArea) {
          setAttr(impArea, 'impSparkArea', 'points', impGraph.area);
          setAttr(impArea, 'impSparkArea', 'fill', gColors.fill);
        }
      }
      if (modeChanged || scaleChanged || layoutKey !== _lastLayoutKey) {
        _lastLayoutKey = layoutKey;
        scheduleMeasure(modeChanged || scaleChanged);
      }
      return;
    }

    // 3) Detailed view
    if (_mode !== 'detailed') return;
    var low01Raw = Number(stats.fps01Low);
    var low01 = (hasFps && low01Raw > 0 && Number.isFinite(low01Raw)) ? Math.round(low01Raw) : null;
    var longestRaw = Number(payload.longestFrameMs);
    var longest = (longestRaw > 0 && Number.isFinite(longestRaw)) ? longestRaw : (ftVal !== null ? ftVal : null);
    var wholePc = (cpu !== null && gpu !== null) ? Math.round((cpu + gpu) / 2) : (cpu !== null ? cpu : gpu);
    var busRaw = Number(stats.busiestThreadPct);
    var busiest = (stats.busiestThreadPct !== null && stats.busiestThreadPct !== undefined && Number.isFinite(busRaw)) ? Math.round(busRaw) : null;
    var usedMemGB = Number(stats.usedMemGB);
    var totalMemGB = Number(stats.totalMemGB);
    var hasRamGb = usedMemGB > 0 && Number.isFinite(usedMemGB);
    var hasTotalGb = totalMemGB > 0 && Number.isFinite(totalMemGB);

    setText('dFps', fpsVal !== null ? fpsVal : '--');
    setColor('dFps', fpsColor(fpsVal));
    setText('dSrc', hasFps ? 'LIVE' : 'STANDBY');
    setText('dRealSub', (fg.rendered !== null ? fg.rendered : '--') + ' rendered FPS');
    setText('dFt', ftVal !== null ? (ftVal.toFixed(1) + ' ms') : '-- ms');
    setColor('dFt', ftColor(ftVal));
    setText('d1Low', low1 !== null ? low1 : '--');
    setColor('d1Low', fpsColor(low1));
    setText('d01Low', low01 !== null ? low01 : '--');
    setColor('d01Low', fpsColor(low01));
    setText('dLongest', longest !== null ? (longest.toFixed(1) + ' ms') : '-- ms');
    setColor('dLongest', ftColor(longest));
    if (_detGraphVer !== _graphVer || _lastDetStroke !== gColors.stroke) {
      _detGraphVer = _graphVer;
      _lastDetStroke = gColors.stroke;
      var detGraph = buildAreaGraph(_ftSamples, 250, 54);
      var detLine = $('detSparkLine');
      var detArea = $('detSparkArea');
      if (detLine) {
        setAttr(detLine, 'detSparkLine', 'points', detGraph.line);
        setAttr(detLine, 'detSparkLine', 'stroke', gColors.stroke);
      }
      if (detArea) {
        setAttr(detArea, 'detSparkArea', 'points', detGraph.area);
        setAttr(detArea, 'detSparkArea', 'fill', gColors.fill);
      }
      setText('dYMax', detGraph.yMax);
      setText('dYMid', detGraph.yMid);
    }

    var tone = adv.tone || 'neutral';
    if (tone !== _lastAdvTone) {
      _lastAdvTone = tone;
      var advWrap = $('dAdvWrap');
      if (advWrap) advWrap.dataset.tone = tone;
      var advTitleEl = $('dAdvTitle');
      if (advTitleEl) advTitleEl.dataset.tone = tone;
    }
    setText('dAdvTitle', adv.headline || '');
    setText('dAdvHint', adv.hint || '');

    setBar('dGpuBar', gpu || 0, gpu !== null ? loadColor(gpu) : '#94a3b8');
    setText('dGpuVal', gpu !== null ? (gpu + '%') : '--%');
    setColor('dGpuVal', gpu !== null ? loadColor(gpu) : '#cbd5e1');
    setBar('dCpuBar', cpu || 0, cpu !== null ? loadColor(cpu) : '#94a3b8');
    setText('dCpuVal', cpu !== null ? (cpu + '%') : '--%');
    setColor('dCpuVal', cpu !== null ? loadColor(cpu) : '#cbd5e1');
    setBar('dWholeBar', wholePc || 0, wholePc !== null ? loadColor(wholePc) : '#94a3b8');
    setText('dWholeVal', wholePc !== null ? (wholePc + '%') : '--%');
    setColor('dWholeVal', wholePc !== null ? loadColor(wholePc) : '#cbd5e1');
    setHidden('dBusiestRow', busiest === null);
    if (busiest !== null) {
      setBar('dBusiestBar', busiest, loadColor(busiest));
      setText('dBusiestVal', busiest + '%');
      setColor('dBusiestVal', loadColor(busiest));
    }
    setBar('dRamBar', ramPct || 0, ramPct !== null ? loadColor(ramPct) : '#94a3b8');
    setText('dRamVal', hasRamGb ? (usedMemGB.toFixed(1) + ' GB') : (ramPct !== null ? (ramPct + '%') : '--'));
    setColor('dRamVal', ramPct !== null ? loadColor(ramPct) : '#cbd5e1');

    var vramUsed = Number(stats.vramUsedGB);
    var vramTotal = Number(stats.vramTotalGB);
    var hasVram = Number.isFinite(vramUsed) && vramUsed >= 0 && vramTotal > 0 && Number.isFinite(vramTotal);
    if (hasVram) {
      var vPct = Math.max(0, Math.min(100, (vramUsed / vramTotal) * 100));
      setText('dVramText', vramUsed.toFixed(1) + ' of ' + vramTotal.toFixed(1) + ' GB');
      setColor('dVramText', loadColor(vPct));
      setHidden('dVramSeg', false);
      setBar('dVramUsed', vPct, loadColor(vPct));
      setBar('dVramOther', 0, '#94a3b8');
    } else {
      setText('dVramText', 'Driver-managed');
      setColor('dVramText', '#cbd5e1');
      setHidden('dVramSeg', true);
    }

    setText('dCpuTemp', cpuTempNum !== null ? (cpuTempNum + '°C') : '--');
    setColor('dCpuTemp', tempColor(cpuTempNum));
    setText('dGpuTemp', gpuTempNum !== null ? (gpuTempNum + '°C') : '--');
    setColor('dGpuTemp', tempColor(gpuTempNum));
    setText('dRamPool', hasRamGb && hasTotalGb ? (usedMemGB.toFixed(1) + ' / ' + totalMemGB.toFixed(1) + ' GB') : '--');
    setHidden('dPingRow', pingVal === null);
    if (pingVal !== null) {
      setText('dPing', pingVal + ' ms');
      setColor('dPing', pingColor(pingVal));
    }

    var planText = plainPowerPlan(stats.activePowerPlan);
    var priText = plainPriority(stats.activePriority);
    var ultraRaw = String(stats.gamingUltraStatus || '').trim();
    var ultraText = /^active$|^on$|^true$/i.test(ultraRaw)
      ? 'Active'
      : (/^partial$/i.test(ultraRaw) ? 'Partial' : (/^off$|^false$/i.test(ultraRaw) ? 'Off' : '--'));
    setText('dPowerPlan', planText);
    setColor('dPowerPlan', /ultimate/i.test(planText) ? '#4ade80' : (/high/i.test(planText) ? '#fde68a' : '#e2e8f0'));
    setText('dPriority', priText);
    setColor('dPriority', /high/i.test(priText) ? '#4ade80' : '#e2e8f0');
    setText('dUltraStatus', ultraText);
    setColor('dUltraStatus', ultraText === 'Active' ? '#4ade80' : (ultraText === 'Partial' ? '#fbbf24' : '#94a3b8'));

    setText('dPipe', hasFps ? 'Live' : 'Standby');

    var detLayoutKey = layoutKey + '|' + (busiest !== null ? 1 : 0) + '|' + (hasVram ? 1 : 0);
    if (modeChanged || scaleChanged || detLayoutKey !== _lastLayoutKey) {
      _lastLayoutKey = detLayoutKey;
      scheduleMeasure(modeChanged || scaleChanged);
    }
  }

  var _raf = 0;
  var _pendingForce = false;
  var _lastSentW = 0;
  var _lastSentH = 0;
  function scheduleMeasure(force) {
    if (!window.hudBridge || !window.hudBridge.notifySize) return;
    if (force === true) _pendingForce = true;
    if (_raf) cancelAnimationFrame(_raf);
    _raf = requestAnimationFrame(function () {
      _raf = 0;
      var useForce = _pendingForce;
      _pendingForce = false;
      var root = $('deckRoot');
      if (!root || _mode === 'off') return;
      var rect = root.getBoundingClientRect();
      // NOTE: root.style.zoom already scales getBoundingClientRect() in Chromium.
      // Do NOT multiply rect.width/height by _scale again (that double-scales).
      // Use max with scrollWidth/scrollHeight * _scale to prevent right-edge crop when constrained.
      var measuredW = Math.max(rect.width || 0, (root.scrollWidth || 0) * _scale);
      var measuredH = Math.max(rect.height || 0, (root.scrollHeight || 0) * _scale);
      if (measuredW > 0 && measuredH > 0) {
        var nextW = Math.ceil(measuredW) + 8;
        var nextH = Math.ceil(measuredH) + 6;
        if (!useForce && nextW === _lastSentW && nextH === _lastSentH) return;
        _lastSentW = nextW;
        _lastSentH = nextH;
        var sizePayload = { width: nextW, height: nextH };
        if (useForce) sizePayload.force = true;
        window.hudBridge.notifySize(sizePayload);
      }
    });
  }

  function installResizeWatchers() {
    var root = $('deckRoot');
    if (root && typeof ResizeObserver !== 'undefined') {
      try {
        var ro = new ResizeObserver(function () {
          scheduleMeasure(false);
        });
        ro.observe(root);
      } catch (e) {}
    }
    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(function () {
        scheduleMeasure(false);
      }).catch(function () {});
    }
  }

  if (window.hudBridge && window.hudBridge.onOverlayPayload) {
    window.hudBridge.onOverlayPayload(updatePayload);
  }

  document.addEventListener('DOMContentLoaded', function () {
    installResizeWatchers();
    scheduleMeasure(true);
  });
})();
