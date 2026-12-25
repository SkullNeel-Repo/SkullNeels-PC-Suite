import React, { useEffect, useRef } from 'react';

/**
 * Exact object-cover coordinate mapper (normalized 0..1 artwork space -> viewport px).
 * Guarantees every kinetic particle, CRT radar, Arc Reactor pulse, volcanic ember source,
 * and ruby glint stays 100% locked to the painted collector artwork across all aspect ratios.
 */
function getCoverRect(vw, vh, imgAspect = 16 / 9) {
  const viewAspect = vw / Math.max(1, vh);
  if (viewAspect > imgAspect) {
    const w = vw;
    const h = vw / imgAspect;
    return { ox: 0, oy: (vh - h) * 0.5, w, h };
  }
  const h = vh;
  const w = vh * imgAspect;
  return { ox: (vw - w) * 0.5, oy: 0, w, h };
}

function pt(rect, nx, ny) {
  return { x: rect.ox + nx * rect.w, y: rect.oy + ny * rect.h };
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
}

let cachedEmberSprites = null;
function getEmberSprites() {
  if (cachedEmberSprites) return cachedEmberSprites;
  if (typeof document === 'undefined') return null;
  const makeSprite = (isHot) => {
    const size = 64;
    const half = size * 0.5;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const gctx = c.getContext('2d');
    if (!gctx) return null;
    const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, isHot ? 'rgba(255, 250, 210, 1)' : 'rgba(255, 190, 110, 1)');
    grad.addColorStop(0.35, 'rgba(249, 115, 22, 0.65)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, size, size);
    return c;
  };
  const hot = makeSprite(true);
  const warm = makeSprite(false);
  if (!hot || !warm) return null;
  cachedEmberSprites = { hot, warm };
  return cachedEmberSprites;
}

function drawFourPointStar(ctx, x, y, r, color, alpha, rot = 0) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.22;
    const px = Math.cos(angle) * rad;
    const py = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const MATRIX_GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789ABCDEF';
const LATVERIAN_RUNES = ['ᛟ', 'ᚦ', 'ᚱ', 'ᚲ', 'ᚷ', 'ᚹ', 'ᚺ', 'ᚾ', 'ᛁ', 'ᛃ', 'ᛇ', 'ᛈ', 'ᛉ', 'ᛊ', 'ᛏ', 'ᛒ'];

function createThemeState(themeId) {
  const rand = (min, max) => min + Math.random() * (max - min);

  switch (themeId) {
    case 'matrix': {
      // Movie-authentic falling Katakana columns confined to left (0..0.165) & right (0.825..0.995) side monitors
      const cols = [];
      for (let i = 0; i < 14; i++) {
        const isLeft = i < 7;
        const lane = isLeft ? i : i - 7;
        const nx = isLeft ? (0.012 + lane * 0.0235) : (0.832 + lane * 0.0235);
        cols.push({
          nx,
          ny: rand(-0.4, 1.0),
          speed: rand(0.22, 0.46),
          len: Math.floor(rand(10, 20)),
          seed: Math.floor(rand(0, 1000))
        });
      }
      const pings = Array.from({ length: 5 }, () => ({
        angle: rand(0, Math.PI * 2),
        dist: rand(0.25, 0.85),
        phase: rand(0, Math.PI * 2)
      }));
      return { cols, pings };
    }

    case 'doomsday-volcanic': {
      // 56 embers originating ONLY along the left lava cliff, right lava cliff & bottom caldera fissures
      const embers = Array.from({ length: 56 }, (_, i) => {
        const zone = i % 3; // 0 = left cliff, 1 = right cliff, 2 = bottom caldera
        const baseNx = zone === 0 ? rand(0.02, 0.21) : zone === 1 ? rand(0.79, 0.97) : rand(0.18, 0.82);
        const baseNy = zone === 2 ? rand(0.84, 1.02) : rand(0.24, 0.98);
        return {
          zone,
          baseNx,
          nx: baseNx,
          ny: baseNy,
          vy: rand(0.09, 0.24),
          vx: zone === 0 ? rand(0.01, 0.045) : zone === 1 ? rand(-0.045, -0.01) : rand(-0.02, 0.02),
          size: rand(1.4, 3.8),
          phase: rand(0, Math.PI * 2),
          wobble: rand(1.4, 3.6),
          hot: Math.random() > 0.42
        };
      });
      return { embers };
    }

    case 'doomsday-latveria': {
      const runes = Array.from({ length: 24 }, (_, i) => {
        const side = i % 2 === 0 ? 'left' : 'right';
        return {
          side,
          nx: side === 'left' ? rand(0.03, 0.14) : rand(0.86, 0.97),
          ny: rand(0.08, 0.94),
          vy: rand(0.035, 0.085),
          glyph: LATVERIAN_RUNES[i % LATVERIAN_RUNES.length],
          size: rand(11, 17),
          phase: rand(0, Math.PI * 2)
        };
      });
      const sparks = Array.from({ length: 34 }, (_, i) => ({
        t: i / 34,
        speed: rand(0.055, 0.11),
        size: rand(1.5, 3.2),
        jitter: rand(-0.012, 0.012),
        phase: rand(0, Math.PI * 2)
      }));
      return { runes, sparks };
    }

    case 'ironman-mark85': {
      const nanites = Array.from({ length: 36 }, (_, i) => ({
        angle: (i / 36) * Math.PI * 2,
        radius: rand(0.075, 0.185),
        speed: rand(0.18, 0.55) * (i % 2 === 0 ? 1 : -1),
        size: rand(2.2, 4.4),
        isGold: i % 3 === 0,
        phase: rand(0, Math.PI * 2)
      }));
      const sparks = Array.from({ length: 22 }, () => ({
        nx: rand(0.04, 0.96),
        ny: rand(0.08, 0.95),
        vy: rand(0.04, 0.11),
        isGold: Math.random() > 0.45,
        size: rand(1.4, 2.8)
      }));
      return { nanites, sparks };
    }

    case 'ironman-jarvis': {
      const packets = Array.from({ length: 28 }, (_, i) => ({
        orbit: 0.055 + (i % 4) * 0.028,
        angle: rand(0, Math.PI * 2),
        speed: (0.28 + (i % 4) * 0.14) * (i % 2 === 0 ? 1 : -1),
        isAmber: i % 3 === 0,
        size: rand(2.0, 3.6)
      }));
      return { packets };
    }

    case 'ironman-stark': {
      const nodes = Array.from({ length: 24 }, () => ({
        nx: rand(0.06, 0.94),
        ny: rand(0.10, 0.90),
        vx: rand(-0.012, 0.012),
        vy: rand(-0.012, 0.012),
        size: rand(1.6, 3.0),
        phase: rand(0, Math.PI * 2)
      }));
      return { nodes };
    }

    case 'cyberpunk': {
      const rain = Array.from({ length: 72 }, () => ({
        nx: rand(-0.05, 1.08),
        ny: rand(0, 1),
        speed: rand(0.45, 0.95),
        len: rand(18, 42),
        cyan: Math.random() > 0.48
      }));
      const spinners = Array.from({ length: 9 }, (_, i) => ({
        nx: rand(0, 1),
        ny: rand(0.14, 0.78),
        dir: i % 2 === 0 ? 1 : -1,
        speed: rand(0.18, 0.44),
        len: rand(65, 160),
        color: i % 3 === 0 ? '#22d3ee' : i % 3 === 1 ? '#f43f5e' : '#facc15'
      }));
      return { rain, spinners };
    }

    case 'spiderman-spiderverse': {
      const shards = Array.from({ length: 28 }, (_, i) => {
        const corner = i % 4;
        return {
          corner,
          angle: rand(0.08, 1.48),
          dist: rand(0.05, 0.34),
          len: rand(24, 78),
          color: i % 3 === 0 ? '#22d3ee' : i % 3 === 1 ? '#f43f5e' : '#facc15',
          phase: rand(0, 10)
        };
      });
      return { shards };
    }

    case 'spiderman-classic': {
      const lights = Array.from({ length: 34 }, () => ({
        nx: rand(0.12, 0.88),
        ny: rand(0.84, 0.97),
        phase: rand(0, Math.PI * 2),
        speed: rand(1.2, 3.8),
        warm: Math.random() > 0.35
      }));
      return { lights };
    }

    case 'spiderman-symbiote': {
      const spores = Array.from({ length: 32 }, (_, i) => ({
        side: i % 2 === 0 ? 'left' : 'right',
        nx: i % 2 === 0 ? rand(0.02, 0.24) : rand(0.76, 0.98),
        ny: rand(0.08, 0.92),
        vy: rand(-0.04, 0.04),
        vx: i % 2 === 0 ? rand(0.008, 0.024) : rand(-0.024, -0.008),
        size: rand(1.4, 3.0),
        phase: rand(0, Math.PI * 2)
      }));
      return { spores };
    }

    case 'doomsday-bunker': {
      const dust = Array.from({ length: 34 }, () => ({
        nx: rand(0.04, 0.96),
        ny: rand(0.08, 0.94),
        vx: rand(-0.008, 0.016),
        vy: rand(-0.015, 0.005),
        size: rand(1.2, 2.8),
        phase: rand(0, Math.PI * 2)
      }));
      return { dust };
    }

    case 'forged-carbon': {
      // Sparks jetting out of all 4 molten caliper vents (left top/bot & right top/bot)
      const vents = [
        { nx: 0.115, ny: 0.28, dir: 1 },
        { nx: 0.115, ny: 0.72, dir: 1 },
        { nx: 0.885, ny: 0.28, dir: -1 },
        { nx: 0.885, ny: 0.72, dir: -1 }
      ];
      const sparks = Array.from({ length: 44 }, (_, i) => {
        const v = vents[i % 4];
        return {
          vent: v,
          nx: v.nx + rand(-0.02, 0.02),
          ny: v.ny + rand(-0.08, 0.08),
          vx: v.dir * rand(0.035, 0.11),
          vy: rand(-0.14, -0.03),
          life: rand(0, 1),
          size: rand(1.5, 3.2)
        };
      });
      return { sparks };
    }

    case 'gold-bronze': {
      const stars = Array.from({ length: 20 }, (_, i) => ({
        angle: rand(Math.PI * 0.52, Math.PI * 1.18),
        rad: rand(0.11, 0.42),
        phase: rand(0, Math.PI * 2),
        speed: rand(1.2, 2.8),
        size: rand(4, 10)
      }));
      const motes = Array.from({ length: 24 }, () => ({
        nx: rand(0.50, 0.98),
        ny: rand(0.04, 0.88),
        vy: rand(0.015, 0.04),
        size: rand(1.3, 2.6),
        phase: rand(0, Math.PI * 2)
      }));
      return { stars, motes };
    }

    case 'gold-sovereign': {
      const flakes = Array.from({ length: 34 }, (_, i) => {
        const isEdge = i % 4;
        return {
          nx: isEdge === 0 ? rand(0.02, 0.22) : isEdge === 1 ? rand(0.78, 0.98) : rand(0.08, 0.92),
          ny: rand(0.02, 0.98),
          vy: rand(0.018, 0.048),
          vx: rand(-0.012, 0.012),
          rot: rand(0, Math.PI * 2),
          vrot: rand(-1.8, 1.8),
          size: rand(2.2, 4.8),
          phase: rand(0, Math.PI * 2)
        };
      });
      return { flakes };
    }

    case 'white-ruby':
    case 'glass-clear-milk':
    case 'glass-mica-milk': {
      const glints = Array.from({ length: 22 }, (_, i) => ({
        nx: i < 8
          ? (themeId === 'white-ruby' ? rand(0.78, 0.85) : rand(0.76, 0.89))
          : (i % 2 === 0 ? rand(0.03, 0.16) : rand(0.84, 0.97)),
        ny: i < 8
          ? (themeId === 'white-ruby' ? rand(0.24, 0.40) : rand(0.14, 0.36))
          : rand(0.08, 0.92),
        phase: rand(0, Math.PI * 2),
        speed: rand(1.4, 3.2),
        size: i < 8 ? rand(7, 15) : rand(4, 9)
      }));
      return { glints };
    }

    case 'glass-smoked-satin':
    default: {
      const motes = Array.from({ length: 26 }, () => ({
        nx: rand(0.14, 0.86),
        ny: rand(0.10, 0.92),
        vy: rand(0.015, 0.042),
        size: rand(1.4, 3.0),
        phase: rand(0, Math.PI * 2)
      }));
      return { motes };
    }
  }
}

function getLatveriaPerimeterPoint(t) {
  // Traces the octagonal forged-iron rune frame cleanly clockwise (0..1)
  const pts = [
    [0.10, 0.045], [0.90, 0.045], [0.965, 0.16], [0.965, 0.84],
    [0.90, 0.955], [0.10, 0.955], [0.035, 0.84], [0.035, 0.16]
  ];
  const n = pts.length;
  const scaled = ((t % 1) + 1) % 1 * n;
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const a = pts[idx];
  const b = pts[(idx + 1) % n];
  return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
}

function renderFrame(ctx, themeId, state, t, dt, vw, vh) {
  const rect = getCoverRect(vw, vh, 16 / 9);
  ctx.clearRect(0, 0, vw, vh);

  switch (themeId) {
    case 'matrix': {
      // 1) Movie-authentic falling Katakana/Hex scripture columns on BOTH side monitors
      ctx.font = `700 ${Math.max(11, Math.round(rect.w * 0.011))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      for (const col of state.cols) {
        col.ny += col.speed * dt;
        if (col.ny - col.len * 0.032 > 1.05) {
          col.ny = -0.05;
          col.seed = (col.seed + 13) % 997;
        }
        const x = rect.ox + col.nx * rect.w;
        for (let k = 0; k < col.len; k++) {
          const cy = col.ny - k * 0.030;
          if (cy < -0.03 || cy > 1.03) continue;
          const y = rect.oy + cy * rect.h;
          const charIdx = Math.abs(Math.floor(col.seed + k * 7 + t * (k === 0 ? 14 : 3.2))) % MATRIX_GLYPHS.length;
          const glyph = MATRIX_GLYPHS[charIdx];
          if (k === 0) {
            ctx.fillStyle = 'rgba(34, 255, 102, 0.22)';
            ctx.beginPath();
            ctx.arc(x, y - rect.w * 0.0035, rect.w * 0.0085, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(230, 255, 240, 0.96)';
          } else {
            const fade = Math.max(0, 1 - k / col.len);
            ctx.fillStyle = `rgba(34, 255, 102, ${(fade * 0.72).toFixed(2)})`;
          }
          ctx.fillText(glyph, x, y);
        }
      }

      // 2) Live animated CENTER CRT MONITOR (clipped strictly inside the painted CRT bezel)
      const crtL = rect.ox + 0.228 * rect.w;
      const crtT = rect.oy + 0.145 * rect.h;
      const crtW = 0.515 * rect.w;
      const crtH = 0.640 * rect.h;
      ctx.save();
      ctx.beginPath();
      drawRoundedRectPath(ctx, crtL, crtT, crtW, crtH, 16);
      ctx.clip();

      // 2a) Advancing 3D perspective green tunnel frames flying toward viewer
      const cx = rect.ox + 0.485 * rect.w;
      const cy = rect.oy + 0.485 * rect.h;
      for (let i = 0; i < 4; i++) {
        const prog = ((t * 0.38 + i * 0.25) % 1);
        const scale = 0.14 + prog * prog * 0.92;
        const rw = crtW * 0.62 * scale;
        const rh = crtH * 0.64 * scale;
        ctx.strokeStyle = `rgba(34, 255, 102, ${(Math.sin(prog * Math.PI) * 0.36).toFixed(2)})`;
        ctx.lineWidth = 1.25;
        ctx.strokeRect(cx - rw * 0.5, cy - rh * 0.5, rw, rh);
      }

      // 2b) Live sweeping phosphor RADAR BEAM locked to the painted CRT top-left radar circle
      const rCenter = pt(rect, 0.308, 0.252);
      const rRad = rect.w * 0.044;
      const sweepAngle = t * 2.1;
      ctx.save();
      ctx.translate(rCenter.x, rCenter.y);
      ctx.rotate(sweepAngle);
      const grad = ctx.createLinearGradient(0, 0, rRad, 0);
      grad.addColorStop(0, 'rgba(34,255,102,0.55)');
      grad.addColorStop(1, 'rgba(134,239,172,0.95)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(rRad, 0);
      ctx.stroke();
      ctx.fillStyle = 'rgba(34,255,102,0.16)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rRad, -0.58, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      for (const ping of state.pings) {
        const px = rCenter.x + Math.cos(ping.angle) * rRad * ping.dist;
        const py = rCenter.y + Math.sin(ping.angle) * rRad * ping.dist;
        const pulse = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.1 - ping.angle));
        ctx.fillStyle = `rgba(187, 247, 208, ${(pulse * 0.85).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2c) Live oscillating green CRT oscilloscope trace (left schematic box)
      const oscX = rect.ox + 0.245 * rect.w;
      const oscY = rect.oy + 0.555 * rect.h;
      const oscW = 0.105 * rect.w;
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.82)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let x = 0; x <= oscW; x += 4) {
        const norm = x / oscW;
        const amp = Math.sin(norm * Math.PI * 5 + t * 5.2) * 7 + Math.sin(norm * Math.PI * 13 - t * 8.5) * 3;
        if (x === 0) ctx.moveTo(oscX + x, oscY + amp);
        else ctx.lineTo(oscX + x, oscY + amp);
      }
      ctx.stroke();

      // 2d) Live vertical phosphor CRT refresh scanline
      const scanY = crtT + ((t * 0.28) % 1) * crtH;
      const scanGrad = ctx.createLinearGradient(0, scanY - 24, 0, scanY + 6);
      scanGrad.addColorStop(0, 'rgba(34,255,102,0)');
      scanGrad.addColorStop(0.85, 'rgba(34,255,102,0.16)');
      scanGrad.addColorStop(1, 'rgba(187,247,208,0.42)');
      ctx.fillStyle = scanGrad;
      ctx.fillRect(crtL, scanY - 24, crtW, 30);
      ctx.restore();
      break;
    }

    case 'doomsday-volcanic': {
      // Rich turbulent volcanic embers rising strictly from left lava cliff, right lava cliff & bottom caldera
      ctx.globalCompositeOperation = 'lighter';
      for (const e of state.embers) {
        e.ny -= e.vy * dt;
        e.nx += (e.vx + Math.sin(t * e.wobble + e.phase) * 0.018) * dt;
        if (e.ny < 0.04 || e.nx < -0.02 || e.nx > 1.02) {
          e.nx = e.baseNx + (Math.random() - 0.5) * 0.04;
          e.ny = e.zone === 2 ? 0.94 + Math.random() * 0.08 : 0.65 + Math.random() * 0.35;
        }
        const p = pt(rect, e.nx, e.ny);
        const flicker = 0.55 + 0.45 * Math.sin(t * 7.5 + e.phase);
        const edgeFade = Math.min(1, Math.max(0, (e.ny - 0.04) * 3.5));
        const alpha = flicker * edgeFade;

        // Glowing ember tail
        ctx.strokeStyle = e.hot
          ? `rgba(253, 224, 71, ${(alpha * 0.65).toFixed(2)})`
          : `rgba(249, 115, 22, ${(alpha * 0.62).toFixed(2)})`;
        ctx.lineWidth = e.size * 0.7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - e.vx * 65, p.y + e.vy * 42);
        ctx.stroke();

        // Pre-baked ember glow sprite stamp (zero per-frame createRadialGradient allocation)
        const sprites = getEmberSprites();
        const r = e.size * 3.2;
        if (sprites) {
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          ctx.drawImage(e.hot ? sprites.hot : sprites.warm, p.x - r, p.y - r, r * 2, r * 2);
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = e.hot
            ? `rgba(255, 250, 210, ${alpha.toFixed(2)})`
            : `rgba(255, 190, 110, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, e.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'doomsday-latveria': {
      ctx.globalCompositeOperation = 'lighter';
      // 1) Orbiting eldritch emerald energy bolts racing along the octagonal rune armor frame
      for (const s of state.sparks) {
        s.t = (s.t + s.speed * dt) % 1;
        const [nx, ny] = getLatveriaPerimeterPoint(s.t);
        const [pnx, pny] = getLatveriaPerimeterPoint(s.t - 0.012);
        const p = pt(rect, nx + s.jitter, ny + s.jitter);
        const prev = pt(rect, pnx + s.jitter, pny + s.jitter);
        const alpha = 0.42 + 0.52 * Math.sin(t * 4.5 + s.phase);
        ctx.strokeStyle = `rgba(52, 211, 153, ${(alpha * 0.78).toFixed(2)})`;
        ctx.lineWidth = s.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.fillStyle = `rgba(167, 243, 208, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s.size * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2) Rising ethereal Latverian carved rune glyphs drifting softly along outer flanks
      ctx.textAlign = 'center';
      for (const r of state.runes) {
        r.ny -= r.vy * dt;
        if (r.ny < 0.04) r.ny = 0.95;
        const p = pt(rect, r.nx + Math.sin(t * 1.4 + r.phase) * 0.008, r.ny);
        const alpha = Math.sin(r.ny * Math.PI) * (0.32 + 0.32 * Math.sin(t * 2.6 + r.phase));
        ctx.font = `700 ${Math.round(r.size)}px monospace`;
        ctx.fillStyle = `rgba(110, 231, 183, ${Math.max(0, alpha).toFixed(2)})`;
        ctx.fillText(r.glyph, p.x, p.y);
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'ironman-mark85': {
      ctx.globalCompositeOperation = 'lighter';
      const core = pt(rect, 0.878, 0.195);
      const baseR = rect.w * 0.056;

      // Synchronized Arc Reactor plasma pulse rings locked to painted core
      for (let i = 0; i < 3; i++) {
        const prog = (t * 0.48 + i / 3) % 1;
        const rad = baseR * (0.68 + prog * 1.35);
        const alpha = (1 - prog) * 0.55;
        ctx.strokeStyle = `rgba(125, 211, 252, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 2.0 * (1 - prog * 0.5);
        ctx.beginPath();
        ctx.arc(core.x, core.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Orbiting Stark Mark 85 nanotech micro-particles assembling around Arc Reactor
      for (const n of state.nanites) {
        n.angle += n.speed * dt;
        const rad = rect.w * n.radius;
        const px = core.x + Math.cos(n.angle) * rad;
        const py = core.y + Math.sin(n.angle) * rad;
        const a = 0.40 + 0.45 * Math.sin(t * 3.5 + n.phase);
        ctx.fillStyle = n.isGold
          ? `rgba(251, 191, 36, ${a.toFixed(2)})`
          : `rgba(125, 211, 252, ${a.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, n.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rising gold/cyan micro-sparks
      for (const s of state.sparks) {
        s.ny -= s.vy * dt;
        if (s.ny < 0.02) s.ny = 0.98;
        const p = pt(rect, s.nx, s.ny);
        ctx.fillStyle = s.isGold ? 'rgba(251,191,36,0.58)' : 'rgba(56,189,248,0.62)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'ironman-jarvis': {
      ctx.globalCompositeOperation = 'lighter';
      const core = pt(rect, 0.838, 0.275);

      // Audio-reactive J.A.R.V.I.S. harmonic pulse wave around orbital core
      for (let i = 0; i < 3; i++) {
        const prog = (t * 0.42 + i / 3) % 1;
        const r = rect.w * (0.045 + prog * 0.11);
        ctx.strokeStyle = i % 2 === 0
          ? `rgba(34, 211, 238, ${((1 - prog) * 0.52).toFixed(2)})`
          : `rgba(251, 191, 36, ${((1 - prog) * 0.42).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(core.x, core.y, r, prog * 3, prog * 3 + Math.PI * 1.45);
        ctx.stroke();
      }

      // Orbiting telemetry packets
      for (const p of state.packets) {
        p.angle += p.speed * dt;
        const r = rect.w * p.orbit;
        const x = core.x + Math.cos(p.angle) * r;
        const y = core.y + Math.sin(p.angle) * r;
        const tx = core.x + Math.cos(p.angle - p.speed * 0.16) * r;
        const ty = core.y + Math.sin(p.angle - p.speed * 0.16) * r;
        ctx.strokeStyle = p.isAmber ? 'rgba(251,191,36,0.72)' : 'rgba(34,211,238,0.78)';
        ctx.lineWidth = p.size * 0.7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      // Precision HUD optical scan line
      const scanY = ((t * 0.18) % 1) * vh;
      const g = ctx.createLinearGradient(0, scanY - 12, 0, scanY + 2);
      g.addColorStop(0, 'rgba(34,211,238,0)');
      g.addColorStop(1, 'rgba(34,211,238,0.28)');
      ctx.fillStyle = g;
      ctx.fillRect(0, scanY - 12, vw, 14);
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'ironman-stark': {
      ctx.globalCompositeOperation = 'lighter';
      const core = pt(rect, 0.768, 0.355);
      // Dual-axis CAD laser plotting crosshair
      const lx = rect.ox + (0.08 + ((t * 0.14) % 0.84)) * rect.w;
      const ly = rect.oy + (0.10 + ((t * 0.19) % 0.80)) * rect.h;
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, vh);
      ctx.moveTo(0, ly);
      ctx.lineTo(vw, ly);
      ctx.stroke();

      // Target lock diamond at CAD laser intersection
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.78)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(lx - 8, ly - 8, 16, 16);

      // Expanding blueprint radial wave from exact hologram center
      for (let i = 0; i < 2; i++) {
        const prog = (t * 0.36 + i * 0.5) % 1;
        ctx.strokeStyle = `rgba(96, 165, 250, ${((1 - prog) * 0.45).toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(core.x, core.y, rect.w * (0.04 + prog * 0.14), 0, Math.PI * 2);
        ctx.stroke();
      }

      for (const n of state.nodes) {
        n.nx = (n.nx + n.vx * dt + 1) % 1;
        n.ny = (n.ny + n.vy * dt + 1) % 1;
        const p = pt(rect, n.nx, n.ny);
        ctx.fillStyle = `rgba(147, 197, 253, ${(0.35 + 0.45 * Math.sin(t * 2.5 + n.phase)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, n.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'cyberpunk': {
      ctx.globalCompositeOperation = 'lighter';
      // Diagonal Night-City neon rain streaks
      ctx.lineCap = 'round';
      for (const r of state.rain) {
        r.ny += r.speed * dt;
        r.nx -= r.speed * 0.14 * dt;
        if (r.ny > 1.04) {
          r.ny = -0.05;
          r.nx = Math.random() * 1.1;
        }
        const p = pt(rect, r.nx, r.ny);
        ctx.strokeStyle = r.cyan ? 'rgba(34, 211, 238, 0.42)' : 'rgba(244, 63, 94, 0.36)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + r.len * 0.16, p.y - r.len);
        ctx.stroke();
      }

      // High-speed aerial spinner light trails across skyline
      for (const s of state.spinners) {
        s.nx += s.dir * s.speed * dt;
        if (s.dir > 0 && s.nx > 1.18) s.nx = -0.18;
        if (s.dir < 0 && s.nx < -0.18) s.nx = 1.18;
        const p = pt(rect, s.nx, s.ny);
        const grad = ctx.createLinearGradient(p.x, p.y, p.x - s.dir * s.len, p.y);
        grad.addColorStop(0, s.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - s.dir * s.len, p.y);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'spiderman-spiderverse': {
      // Authentic 12fps stepped comic animation feel
      const steppedT = Math.floor(t * 12) / 12;
      ctx.globalCompositeOperation = 'lighter';
      const corners = [
        [0, 0, 1, 1],
        [1, 0, -1, 1],
        [0, 1, 1, -1],
        [1, 1, -1, -1]
      ];
      for (const sh of state.shards) {
        const [cx, cy, dx, dy] = corners[sh.corner];
        const pulse = (steppedT * 0.9 + sh.phase) % 1;
        const r1 = (sh.dist + pulse * 0.14) * rect.w;
        const r2 = r1 + sh.len;
        const ox = rect.ox + cx * rect.w;
        const oy = rect.oy + cy * rect.h;
        const x1 = ox + Math.cos(sh.angle) * r1 * dx;
        const y1 = oy + Math.sin(sh.angle) * r1 * dy;
        const x2 = ox + Math.cos(sh.angle) * r2 * dx;
        const y2 = oy + Math.sin(sh.angle) * r2 * dy;
        const alpha = Math.sin(pulse * Math.PI) * 0.72;
        ctx.strokeStyle = sh.color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Stepped RGB chromatic glitch slice along frame edges every ~2.4s
      const glitchPhase = steppedT % 2.4;
      if (glitchPhase < 0.25) {
        ctx.globalAlpha = 0.75;
        const gy = rect.oy + ((Math.floor(steppedT * 37) % 80) + 10) * 0.01 * rect.h;
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(0, gy, vw * 0.18, 4);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(vw * 0.80, gy + 4, vw * 0.20, 4);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'spiderman-classic': {
      ctx.globalCompositeOperation = 'lighter';
      // 1) Crackling golden Spider-Sense lightning arcs around top-right web origin
      const origin = pt(rect, 0.92, 0.12);
      const tingle = Math.pow(Math.max(0, Math.sin(t * 2.6)), 3);
      if (tingle > 0.08) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${(tingle * 0.88).toFixed(2)})`;
        ctx.lineWidth = 2.1;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i < 6; i++) {
          const ang = Math.PI * (0.58 + i * 0.13);
          const jitter = Math.sin(t * 18 + i * 3) * 0.06;
          ctx.beginPath();
          for (let seg = 0; seg <= 3; seg++) {
            const dist = 34 + seg * 28;
            const perp = (seg % 2 === 0 ? 1 : -1) * 9 * (seg > 0 ? 1 : 0);
            const px = origin.x + Math.cos(ang + jitter) * dist - Math.sin(ang) * perp;
            const py = origin.y + Math.sin(ang + jitter) * dist + Math.cos(ang) * perp;
            if (seg === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      }

      // 2) Silver tension-glint waves expanding out from BOTH top-right & bottom-left webs
      const webOrigins = [pt(rect, 0.99, 0.02), pt(rect, 0.01, 0.98)];
      for (const wo of webOrigins) {
        const prog = (t * 0.34) % 1;
        ctx.strokeStyle = `rgba(226, 232, 240, ${((1 - prog) * 0.38).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(wo.x, wo.y, rect.w * (0.04 + prog * 0.30), 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3) Twinkling NYC skyline lights
      for (const l of state.lights) {
        const p = pt(rect, l.nx, l.ny);
        const a = 0.25 + 0.70 * Math.max(0, Math.sin(t * l.speed + l.phase));
        ctx.fillStyle = l.warm ? `rgba(254, 240, 138, ${a.toFixed(2)})` : `rgba(186, 230, 253, ${a.toFixed(2)})`;
        ctx.fillRect(p.x, p.y, 2.2, 2.2);
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'spiderman-symbiote': {
      ctx.globalCompositeOperation = 'lighter';
      // Organic writhing liquid-silver symbiote tendrils along left & right edges
      for (let side = 0; side < 2; side++) {
        const isLeft = side === 0;
        for (let k = 0; k < 4; k++) {
          const baseY = rect.oy + (0.18 + k * 0.21) * rect.h;
          const x0 = isLeft ? rect.ox : rect.ox + rect.w;
          const dir = isLeft ? 1 : -1;
          const reach = rect.w * (0.11 + 0.045 * Math.sin(t * 1.4 + k * 1.7 + side));
          const wave1 = Math.sin(t * 2.1 + k * 2.2) * 34;
          const wave2 = Math.cos(t * 1.7 + k * 1.5) * 28;
          ctx.strokeStyle = `rgba(248, 250, 252, ${(0.24 + 0.16 * Math.sin(t * 2 + k)).toFixed(2)})`;
          ctx.lineWidth = 2.2 - k * 0.25;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x0, baseY);
          ctx.bezierCurveTo(
            x0 + dir * reach * 0.38, baseY + wave1,
            x0 + dir * reach * 0.72, baseY - wave2,
            x0 + dir * reach, baseY + wave1 * 0.5
          );
          ctx.stroke();
        }
      }
      // Bio-silver drifting spores
      for (const s of state.spores) {
        s.nx += s.vx * dt;
        s.ny += s.vy * dt;
        if (s.side === 'left' && s.nx > 0.28) s.nx = 0.02;
        if (s.side === 'right' && s.nx < 0.72) s.nx = 0.98;
        if (s.ny < 0.05 || s.ny > 0.95) s.vy *= -1;
        const p = pt(rect, s.nx, s.ny);
        ctx.fillStyle = `rgba(248, 250, 252, ${(0.3 + 0.45 * Math.sin(t * 3 + s.phase)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'doomsday-bunker': {
      ctx.globalCompositeOperation = 'lighter';
      // Rotating amber/violet vault lock radar cone locked precisely onto painted gear hub
      const hub = pt(rect, 0.768, 0.278);
      const rad = rect.w * 0.095;
      ctx.save();
      ctx.translate(hub.x, hub.y);
      ctx.rotate(t * 1.15);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rad, -0.52, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(rad, 0);
      ctx.stroke();
      ctx.restore();

      // Blinking left-console status LEDs
      const leds = [
        [0.194, 0.425, '#a855f7', 2.4],
        [0.194, 0.488, '#f59e0b', 1.6],
        [0.194, 0.562, '#a855f7', 3.1]
      ];
      for (const [lx, ly, col, freq] of leds) {
        const p = pt(rect, lx, ly);
        const on = Math.sin(t * freq) > 0;
        if (on) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Drifting tungsten bunker dust motes
      for (const d of state.dust) {
        d.nx = (d.nx + d.vx * dt + 1) % 1;
        d.ny = (d.ny + d.vy * dt + 1) % 1;
        const p = pt(rect, d.nx, d.ny);
        ctx.fillStyle = `rgba(253, 230, 138, ${(0.22 + 0.28 * Math.sin(t * 2 + d.phase)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, d.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'forged-carbon': {
      ctx.globalCompositeOperation = 'lighter';
      // Dual-side brake caliper ember sparks launching from ALL 4 molten orange vents
      for (const s of state.sparks) {
        s.life += dt * 0.65;
        s.nx += s.vx * dt;
        s.ny += s.vy * dt;
        if (s.life >= 1) {
          s.life = 0;
          s.nx = s.vent.nx + (Math.random() - 0.5) * 0.025;
          s.ny = s.vent.ny + (Math.random() - 0.5) * 0.08;
        }
        const p = pt(rect, s.nx, s.ny);
        const alpha = Math.sin(s.life * Math.PI);
        ctx.strokeStyle = `rgba(255, 118, 36, ${(alpha * 0.85).toFixed(2)})`;
        ctx.lineWidth = s.size * 0.75;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - s.vx * 36, p.y - s.vy * 36);
        ctx.stroke();

        ctx.fillStyle = `rgba(255, 232, 180, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'gold-bronze': {
      ctx.globalCompositeOperation = 'lighter';
      // Watchmaker specular star-twinkles across the engraved Swiss Tourbillon upper-right rings
      const hub = pt(rect, 0.96, 0.06);
      for (const s of state.stars) {
        const px = hub.x + Math.cos(s.angle) * rect.w * s.rad;
        const py = hub.y + Math.sin(s.angle) * rect.w * s.rad;
        const a = Math.pow(Math.max(0, Math.sin(t * s.speed + s.phase)), 4) * 0.9;
        drawFourPointStar(ctx, px, py, s.size, '#fae0c3', a, t * 0.4);
      }
      for (const m of state.motes) {
        m.ny -= m.vy * dt;
        if (m.ny < 0.02) m.ny = 0.94;
        const p = pt(rect, m.nx, m.ny);
        ctx.fillStyle = `rgba(217, 147, 82, ${(0.30 + 0.35 * Math.sin(t * 2.2 + m.phase)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'gold-sovereign': {
      ctx.globalCompositeOperation = 'lighter';
      // Tumbling 24K gold leaf flakes drifting softly around the Art-Deco perimeter
      for (const f of state.flakes) {
        f.ny += f.vy * dt;
        f.nx += f.vx * dt;
        f.rot += f.vrot * dt;
        if (f.ny > 1.02) f.ny = -0.02;
        const p = pt(rect, f.nx, f.ny);
        const glint = 0.30 + 0.65 * Math.abs(Math.sin(t * 2.4 + f.phase));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(f.rot);
        ctx.fillStyle = `rgba(254, 240, 138, ${glint.toFixed(2)})`;
        ctx.fillRect(-f.size, -f.size * 0.45, f.size * 2, f.size * 0.9);
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'white-ruby':
    case 'glass-clear-milk':
    case 'glass-mica-milk': {
      // Crisp 4-point gem/prism star-glints locked to exact ruby or sapphire crystal & border facets
      const starColor = themeId === 'white-ruby'
        ? '#ffe4e6'
        : themeId === 'glass-mica-milk'
        ? '#93c5fd'
        : '#bae6fd';
      const coreColor = themeId === 'white-ruby'
        ? '#e11d48'
        : themeId === 'glass-mica-milk'
        ? '#2563eb'
        : '#0284c7';
      for (const g of state.glints) {
        const p = pt(rect, g.nx, g.ny);
        const a = Math.pow(Math.max(0, Math.sin(t * g.speed + g.phase)), 3) * 0.92;
        drawFourPointStar(ctx, p.x, p.y, g.size * 1.15, coreColor, a * 0.55, t * 0.35 + g.phase);
        drawFourPointStar(ctx, p.x, p.y, g.size * 0.78, starColor, a, t * 0.35 + g.phase);
      }

      // Gliding prismatic caustic ray across crystal surface
      const rayX = ((t * 0.14) % 1.4 - 0.2) * vw;
      const rayGrad = ctx.createLinearGradient(rayX - 80, 0, rayX + 80, vh);
      rayGrad.addColorStop(0, 'rgba(255,255,255,0)');
      rayGrad.addColorStop(0.5, themeId === 'white-ruby' ? 'rgba(251,113,133,0.14)' : 'rgba(56,189,248,0.14)');
      rayGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rayGrad;
      ctx.fillRect(0, 0, vw, vh);
      break;
    }

    case 'glass-smoked-satin':
    default: {
      ctx.globalCompositeOperation = 'lighter';
      // Gliding silky moonlit columns across vertical fluted glass ribs
      for (let i = 0; i < 3; i++) {
        const x = rect.ox + ((0.22 + ((t * 0.08 + i * 0.33) % 0.62)) * rect.w);
        const grad = ctx.createLinearGradient(x - 36, 0, x + 36, 0);
        grad.addColorStop(0, 'rgba(226,232,240,0)');
        grad.addColorStop(0.5, 'rgba(203,213,225,0.14)');
        grad.addColorStop(1, 'rgba(226,232,240,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(x - 36, rect.oy + 0.08 * rect.h, 72, rect.h * 0.84);
      }
      // Crisp specular glint on upper-right smoked diamond crystal
      const diamond = pt(rect, 0.752, 0.215);
      drawFourPointStar(ctx, diamond.x, diamond.y, 13, '#e0f2fe', 0.35 + 0.55 * Math.abs(Math.sin(t * 1.8)), t * 0.25);

      for (const m of state.motes) {
        m.ny -= m.vy * dt;
        if (m.ny < 0.05) m.ny = 0.94;
        const p = pt(rect, m.nx, m.ny);
        ctx.fillStyle = `rgba(226, 232, 240, ${(0.22 + 0.32 * Math.sin(t * 2 + m.phase)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
  }
}

export default React.memo(function ThemeKineticCanvas({ themeId = 'forged-carbon', active = true }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!active) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;

    let vw = 0;
    let vh = 0;
    const resize = () => {
      const parent = canvas.parentElement;
      vw = Math.max(320, parent?.clientWidth || window.innerWidth || 1440);
      vh = Math.max(200, parent?.clientHeight || window.innerHeight || 900);
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const state = createThemeState(themeId);
    let disposed = false;
    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    const minFrameMs = themeId === 'spiderman-spiderverse' ? 83 : 33; // 12fps comic vs 30fps smooth

    const shouldPause = () => {
      if (document.hidden) return true;
      if (document.documentElement.getAttribute('data-visual-sleep') === 'true') return true;
      if (typeof document.hasFocus === 'function' && !document.hasFocus()) return true;
      return false;
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (disposed || rafId || shouldPause()) return;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const tick = (now) => {
      rafId = 0;
      if (disposed || shouldPause()) return;
      const deltaMs = now - lastTs;
      if (deltaMs >= minFrameMs) {
        lastTs = now;
        const dt = Math.min(0.08, deltaMs / 1000);
        elapsed += dt;
        renderFrame(ctx, themeId, state, elapsed, dt, vw, vh);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const syncLoopState = () => {
      if (shouldPause()) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    // Draw first frame immediately so first paint is never blank
    renderFrame(ctx, themeId, state, 0.4, 0.033, vw, vh);
    startLoop();

    let resizeObserver = null;
    const onResize = () => resize();
    if (typeof ResizeObserver === 'function' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(canvas.parentElement);
    } else {
      window.addEventListener('resize', onResize, { passive: true });
    }

    let sleepObserver = null;
    if (typeof MutationObserver === 'function') {
      sleepObserver = new MutationObserver(syncLoopState);
      sleepObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-visual-sleep']
      });
    }

    document.addEventListener('visibilitychange', syncLoopState);
    window.addEventListener('focus', syncLoopState);
    window.addEventListener('blur', syncLoopState);

    return () => {
      disposed = true;
      stopLoop();
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener('resize', onResize);
      if (sleepObserver) sleepObserver.disconnect();
      document.removeEventListener('visibilitychange', syncLoopState);
      window.removeEventListener('focus', syncLoopState);
      window.removeEventListener('blur', syncLoopState);
    };
  }, [themeId, active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="theme-kinetic-canvas"
      data-kinetic-canvas-theme={themeId}
      className="theme-kinetic-canvas absolute inset-0 w-full h-full pointer-events-none"
    />
  );
});
