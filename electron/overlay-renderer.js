(function () {
  var MAX_SAMPLES = 40;
  var _ftSamples = [];
  var _mode = 'compact';
  var _scale = 1.0;

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el && el.textContent !== String(text)) {
      el.textContent = String(text);
    }
  }

  function setColor(id, color) {
    var el = document.getElementById(id);
    if (el && color && el.style.color !== color) {
      el.style.color = color;
    }
  }

  function setHidden(id, hidden) {
    var el = document.getElementById(id);
    if (!el) return;
    if (hidden) el.classList.add('is-hidden');
    else el.classList.remove('is-hidden');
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
    var el = document.getElementById(id);
    if (!el) return;
    var safe = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    el.style.width = safe + '%';
    if (colorOverride) el.style.background = colorOverride;
  }

  function buildAreaGraph(samples, w, h) {
    if (!Array.isArray(samples) || samples.length < 2) {
      return {
        line: '0,' + (h - 4) + ' ' + w + ',' + (h - 4),
        area: '0,' + h + ' 0,' + (h - 4) + ' ' + w + ',' + (h - 4) + ' ' + w + ',' + h,
        yMax: 33,
        yMid: 17
      };
    }
    var maxVal = 16.6;
    for (var i = 0; i < samples.length; i++) {
      if (samples[i] > maxVal) maxVal = samples[i];
    }
    var ceiling = Math.max(16, Math.ceil(maxVal * 1.15));
    var step = w / Math.max(1, samples.length - 1);
    var linePts = [];
    for (var j = 0; j < samples.length; j++) {
      var x = Number((j * step).toFixed(1));
      var norm = Math.max(0, Math.min(1, samples[j] / ceiling));
      var y = Number(((h - 3) - norm * (h - 6)).toFixed(1));
      linePts.push(x + ',' + y);
    }
    return {
      line: linePts.join(' '),
      area: '0,' + h + ' ' + linePts.join(' ') + ' ' + w + ',' + h,
      yMax: ceiling,
      yMid: Math.round(ceiling / 2)
    };
  }

  function applyMode(mode) {
    var valid = (mode === 'off' || mode === 'compact' || mode === 'important' || mode === 'detailed')
      ? mode
      : 'compact';
    _mode = valid;
    var root = document.getElementById('deckRoot');
    if (root) root.dataset.mode = valid;
  }

  function applyScale(scale) {
    var s = Number(scale);
    if (!Number.isFinite(s)) return;
    _scale = Math.max(0.75, Math.min(1.5, Math.round(s * 100) / 100));
    var root = document.getElementById('deckRoot');
    if (root) {
      root.style.zoom = String(_scale);
    }
  }

  function updatePayload(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (payload.mode) applyMode(payload.mode);
    if (payload.scale !== undefined && payload.scale !== null) {
      applyScale(payload.scale);
    }
    var root = document.getElementById('deckRoot');
    if (payload.opacity !== undefined && payload.opacity !== null && root) {
      root.style.opacity = String(Math.max(0.4, Math.min(1, Number(payload.opacity) || 1)));
    }
    if (payload.hotkey !== undefined) {
      setText('dHotkeyHint', payload.hotkey ? ('Cycle: ' + payload.hotkey) : 'Hotkey disabled');
    }

    var stats = payload.stats || {};
    var activeGame = typeof payload.activeGameName === 'string' ? payload.activeGameName.trim() : '';
    var hasGame = activeGame.length > 0;

    setText('cGameName', activeGame);
    setHidden('cGameSep', !hasGame);
    setText('iGameName', activeGame);
    setText('dGameName', activeGame);

    var hasFps = stats.fps !== null && stats.fps !== undefined && Number(stats.fps) > 0;
    var fpsVal = hasFps ? Math.round(Number(stats.fps)) : null;
    var fgInfo = payload.frameGen || {};
    var renderedVal = (hasFps && Number.isFinite(Number(fgInfo.renderedFps)) && Number(fgInfo.renderedFps) > 0)
      ? Math.round(Number(fgInfo.renderedFps))
      : ((hasFps && Number.isFinite(Number(stats.renderedFps)) && Number(stats.renderedFps) > 0) ? Math.round(Number(stats.renderedFps)) : fpsVal);
    var rawRatio = (hasFps && renderedVal !== null && renderedVal > 0) ? (fpsVal / renderedVal) : 1;
    var isFgActive = Boolean(hasFps && (fgInfo.isFrameGenActive === true || stats.frameGenActive === true || (renderedVal !== null && renderedVal > 0 && rawRatio >= 1.30 && (fpsVal - renderedVal) >= 8)));
    var fgMult = null;
    if (isFgActive) {
      if (Number.isFinite(Number(fgInfo.multiplier)) && Number(fgInfo.multiplier) >= 2) {
        fgMult = Math.round(Number(fgInfo.multiplier));
      } else if (renderedVal !== null && renderedVal > 0 && rawRatio >= 1.30) {
        var multCandidates = [2, 3, 4, 5, 6];
        var bestErr = Infinity;
        for (var mIdx = 0; mIdx < multCandidates.length; mIdx++) {
          var cand = multCandidates[mIdx];
          var relErr = Math.abs(rawRatio - cand) / cand;
          if (relErr <= 0.12 && relErr < bestErr) {
            fgMult = cand;
            bestErr = relErr;
          }
        }
      }
    }
    var fgBadgeText = isFgActive ? (fgInfo.badgeText || (fgMult !== null ? ('FG ' + fgMult + 'x') : 'FG')) : '';
    var fgRatioText = (isFgActive && renderedVal > 0) ? (Number.isFinite(Number(fgInfo.ratio)) ? Number(fgInfo.ratio).toFixed(2) : rawRatio.toFixed(2)) : '';
    var fgTooltip = isFgActive ? ('Displayed ' + fpsVal + ' / Rendered ' + renderedVal + ' FPS' + (fgRatioText ? (' (~' + fgRatioText + 'x)') : '')) : '';
    function setFgBadge(id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (isFgActive) {
        el.classList.remove('is-hidden');
        if (el.textContent !== fgBadgeText) el.textContent = fgBadgeText;
        if (el.title !== fgTooltip) el.title = fgTooltip;
      } else {
        el.classList.add('is-hidden');
      }
    }
    var ftVal = (hasFps && Number.isFinite(Number(stats.avgFrameTimeMs)) && Number(stats.avgFrameTimeMs) > 0)
      ? Number(stats.avgFrameTimeMs)
      : (hasFps ? (1000 / Math.max(1, fpsVal)) : null);
    var low1 = (hasFps && Number.isFinite(Number(stats.fps1Low)) && Number(stats.fps1Low) > 0)
      ? Math.round(Number(stats.fps1Low))
      : null;
    var low01 = (hasFps && Number.isFinite(Number(stats.fps01Low)) && Number(stats.fps01Low) > 0)
      ? Math.round(Number(stats.fps01Low))
      : null;
    var longest = Number.isFinite(Number(payload.longestFrameMs)) && Number(payload.longestFrameMs) > 0
      ? Number(payload.longestFrameMs)
      : (ftVal !== null ? ftVal : null);

    if (ftVal !== null) {
      _ftSamples.push(Math.max(1, Math.min(200, ftVal)));
      if (_ftSamples.length > MAX_SAMPLES) _ftSamples.shift();
    } else if (_ftSamples.length > 0 && payload.clearHistory) {
      _ftSamples.length = 0;
    }

    var cpu = (stats.cpuUsage !== null && stats.cpuUsage !== undefined && Number.isFinite(Number(stats.cpuUsage)))
      ? Math.round(Number(stats.cpuUsage))
      : null;
    var gpu = (stats.gpuUsage !== null && stats.gpuUsage !== undefined && Number.isFinite(Number(stats.gpuUsage)))
      ? Math.round(Number(stats.gpuUsage))
      : null;
    var ramPct = (stats.ramUsage !== null && stats.ramUsage !== undefined && Number.isFinite(Number(stats.ramUsage)))
      ? Math.round(Number(stats.ramUsage))
      : null;
    var wholePc = (cpu !== null && gpu !== null) ? Math.round((cpu + gpu) / 2) : (cpu !== null ? cpu : gpu);
    var busiest = (stats.busiestThreadPct !== null && stats.busiestThreadPct !== undefined && Number.isFinite(Number(stats.busiestThreadPct)))
      ? Math.round(Number(stats.busiestThreadPct))
      : null;
    var usedMemGB = Number(stats.usedMemGB);
    var totalMemGB = Number(stats.totalMemGB);
    var hasRamGb = Number.isFinite(usedMemGB) && usedMemGB > 0;
    var hasTotalGb = Number.isFinite(totalMemGB) && totalMemGB > 0;
    var srcName = stats.fpsSource ? String(stats.fpsSource).toUpperCase() : 'ETW';
    var pingVal = (payload.gamePingMs !== null && payload.gamePingMs !== undefined && Number.isFinite(Number(payload.gamePingMs)) && Number(payload.gamePingMs) > 0)
      ? Math.round(Number(payload.gamePingMs))
      : null;
    var cpuTempNum = Number.isFinite(Number(stats.cpuTemp)) && Number(stats.cpuTemp) > 0 ? Math.round(Number(stats.cpuTemp)) : null;
    var gpuTempNum = Number.isFinite(Number(stats.gpuTemp)) && Number(stats.gpuTemp) > 0 ? Math.round(Number(stats.gpuTemp)) : null;

    var adv = payload.bottleneck || { headline: 'System telemetry ready', hint: 'Launch a game to capture live frame pacing', tone: 'neutral' };
    var railHex = railColorForHealth(adv.tone, ftVal);
    if (root) {
      root.style.setProperty('--hud-rail', railHex);
    }
    var gColors = graphColors(ftVal);

    // 1) Compact view (Enigma × Vodka)
    setText('cFps', fpsVal !== null ? fpsVal : '--');
    setColor('cFps', fpsColor(fpsVal));
    setFgBadge('cFgBadge');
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
    setText('cPing', pingVal !== null ? (pingVal + 'ms') : '--ms');
    setColor('cPing', pingColor(pingVal));
    setHidden('cPingWrap', pingVal === null);

    // 2) Important view (LMB × Vodka)
    setText('iFps', fpsVal !== null ? fpsVal : '--');
    setColor('iFps', fpsColor(fpsVal));
    setFgBadge('iFgBadge');
    setText('iSrcTag', srcName);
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
    var impGraph = buildAreaGraph(_ftSamples, 274, 22);
    var impLine = document.getElementById('impSparkLine');
    var impArea = document.getElementById('impSparkArea');
    if (impLine) {
      impLine.setAttribute('points', impGraph.line);
      impLine.setAttribute('stroke', gColors.stroke);
    }
    if (impArea) {
      impArea.setAttribute('points', impGraph.area);
      impArea.setAttribute('fill', gColors.fill);
    }

    // 3) Detailed view (Vodka × LMB × Enigma)
    setText('dFps', fpsVal !== null ? fpsVal : '--');
    setColor('dFps', fpsColor(fpsVal));
    setFgBadge('dFgBadge');
    setText('dSrc', srcName + ' · 0-HOOK');
    setText('dRealSub', (renderedVal !== null ? renderedVal : '--') + ' rendered FPS');
    setText('dFt', ftVal !== null ? (ftVal.toFixed(1) + ' ms') : '-- ms');
    setColor('dFt', ftColor(ftVal));
    setText('d1Low', low1 !== null ? low1 : '--');
    setColor('d1Low', fpsColor(low1));
    setText('d01Low', low01 !== null ? low01 : '--');
    setColor('d01Low', fpsColor(low01));
    setText('dLongest', longest !== null ? (longest.toFixed(1) + ' ms') : '-- ms');
    setColor('dLongest', ftColor(longest));
    var detGraph = buildAreaGraph(_ftSamples, 250, 54);
    var detLine = document.getElementById('detSparkLine');
    var detArea = document.getElementById('detSparkArea');
    if (detLine) {
      detLine.setAttribute('points', detGraph.line);
      detLine.setAttribute('stroke', gColors.stroke);
    }
    if (detArea) {
      detArea.setAttribute('points', detGraph.area);
      detArea.setAttribute('fill', gColors.fill);
    }
    setText('dYMax', detGraph.yMax);
    setText('dYMid', detGraph.yMid);

    var advWrap = document.getElementById('dAdvWrap');
    var advEl = document.getElementById('dAdvTitle');
    if (advWrap) advWrap.dataset.tone = adv.tone || 'neutral';
    if (advEl) {
      advEl.textContent = adv.headline || '';
      advEl.dataset.tone = adv.tone || 'neutral';
    }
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
    if (Number.isFinite(vramUsed) && vramUsed >= 0 && Number.isFinite(vramTotal) && vramTotal > 0) {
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

    function plainPowerPlan(v) {
      var s = String(v || '').trim();
      if (!s) return '--';
      if (/ultimate/i.test(s)) return 'Ultimate Performance';
      if (/high/i.test(s) && /perf/i.test(s)) return 'High Performance';
      if (/power\s*saver/i.test(s)) return 'Power Saver';
      if (/balanced/i.test(s)) return 'Balanced';
      return s.replace(/\s*\([0-9a-fA-F-]{36}\)\s*/g, '').trim() || '--';
    }
    function plainPriority(v) {
      var s = String(v ?? '').trim();
      if (!s) return '--';
      if (/^0x26$/i.test(s) || s === '38' || /high[_\s-]*foreground/i.test(s)) return 'High Foreground';
      if (/^0x28$/i.test(s) || s === '40') return 'High (Fixed)';
      if (/^0x24$/i.test(s) || s === '36') return 'High (Variable)';
      if (/^0x18$/i.test(s) || s === '24') return 'Long Fixed';
      if (/^0x1a$/i.test(s) || s === '26') return 'Background Favored';
      if (/^0x0?2$/i.test(s) || s === '2' || /^balanced$/i.test(s) || /^normal$/i.test(s)) return 'Balanced';
      return s;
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

    setText('dPipe', hasFps ? 'ETW Live · 0-Hook' : 'Standby · 0-Hook');

    scheduleMeasure();
  }

  var _raf = 0;
  function scheduleMeasure() {
    if (!window.hudBridge || !window.hudBridge.notifySize) return;
    if (_raf) cancelAnimationFrame(_raf);
    _raf = requestAnimationFrame(function () {
      _raf = 0;
      var root = document.getElementById('deckRoot');
      if (!root || _mode === 'off') return;
      var rect = root.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        window.hudBridge.notifySize({
          width: Math.ceil(rect.width * _scale) + 4,
          height: Math.ceil(rect.height * _scale) + 4,
          force: true
        });
      }
    });
  }

  if (window.hudBridge && window.hudBridge.onOverlayPayload) {
    window.hudBridge.onOverlayPayload(updatePayload);
  }

  document.addEventListener('DOMContentLoaded', scheduleMeasure);
})();
