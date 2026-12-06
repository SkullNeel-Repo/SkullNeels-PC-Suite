/**
 * Deterministic Offline Procedural 3D PBR Texture Generators (DataTexture)
 * Supports all 8 surface finishes referenced by THEME_3D_PROFILES.
 */

import { DataTexture, RGBAFormat, RepeatWrapping } from 'three/webgpu';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildMapsFromHeight(height, size, roughBase, roughSpan, repeat = 3) {
  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const idx = y * size + x;
      const dx = (height[y * size + xp] - height[y * size + xm]) * 2.2;
      const dy = (height[yp * size + x] - height[ym * size + x]) * 2.2;
      const inv = 1 / Math.hypot(-dx, -dy, 1.0);
      const p = idx * 4;

      normalData[p] = Math.round(((-dx) * inv * 0.5 + 0.5) * 255);
      normalData[p + 1] = Math.round(((-dy) * inv * 0.5 + 0.5) * 255);
      normalData[p + 2] = Math.round((1.0 * inv * 0.5 + 0.5) * 255);
      normalData[p + 3] = 255;

      const r = Math.max(20, Math.min(255, Math.round(roughBase + height[idx] * roughSpan)));
      roughData[p] = r;
      roughData[p + 1] = r;
      roughData[p + 2] = r;
      roughData[p + 3] = 255;
    }
  }

  const normalMap = new DataTexture(normalData, size, size, RGBAFormat);
  normalMap.wrapS = RepeatWrapping;
  normalMap.wrapT = RepeatWrapping;
  normalMap.repeat.set(repeat, repeat);
  normalMap.needsUpdate = true;

  const roughnessMap = new DataTexture(roughData, size, size, RGBAFormat);
  roughnessMap.wrapS = RepeatWrapping;
  roughnessMap.wrapT = RepeatWrapping;
  roughnessMap.repeat.set(repeat, repeat);
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

function makeBrushed(size = 128) {
  const rand = mulberry32(90210);
  const h = new Float32Array(size * size);
  const rows = new Float32Array(size);
  for (let y = 0; y < size; y++) rows[y] = (rand() - 0.5) * 0.72 + Math.sin(y * 0.45) * 0.24;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      h[y * size + x] = Math.max(0, Math.min(1, 0.5 + (Math.sin(x * 0.1 + rows[y] * 4) * 0.25 + rows[y] * 0.65) * 0.45));
    }
  }
  return buildMapsFromHeight(h, size, 130, 95, 3);
}

function makeCarbonWeave(size = 128) {
  const h = new Float32Array(size * size);
  const cell = 16;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tx = Math.floor(x / cell);
      const ty = Math.floor(y / cell);
      const lx = (x % cell) / cell;
      const ly = (y % cell) / cell;
      const isWarp = ((tx + ty) & 1) === 0;
      const profile = isWarp ? Math.sin(ly * Math.PI) : Math.sin(lx * Math.PI);
      const fiber = isWarp ? Math.sin(x * 1.4) * 0.08 : Math.sin(y * 1.4) * 0.08;
      h[y * size + x] = Math.max(0, Math.min(1, 0.25 + profile * 0.65 + fiber));
    }
  }
  return buildMapsFromHeight(h, size, 115, 110, 4);
}

function makeVolcanicBasalt(size = 128) {
  const rand = mulberry32(424242);
  const h = new Float32Array(size * size);
  const pts = [];
  for (let i = 0; i < 20; i++) pts.push([rand() * size, rand() * size]);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let d1 = 1e9;
      let d2 = 1e9;
      for (const [px, py] of pts) {
        let dx = Math.abs(x - px);
        let dy = Math.abs(y - py);
        if (dx > size / 2) dx = size - dx;
        if (dy > size / 2) dy = size - dy;
        const d = Math.hypot(dx, dy);
        if (d < d1) { d2 = d1; d1 = d; }
        else if (d < d2) { d2 = d; }
      }
      const edge = d2 - d1;
      const grain = (rand() - 0.5) * 0.22;
      h[y * size + x] = edge < 2.4 ? 0.05 : Math.max(0.25, Math.min(1.0, 0.72 + grain + Math.min(0.25, edge * 0.014)));
    }
  }
  return buildMapsFromHeight(h, size, 185, 68, 2);
}

function makeHexGrid(size = 128) {
  const h = new Float32Array(size * size);
  const s = 18;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = x / s;
      const gy = y / (s * 0.866);
      const row = Math.floor(gy);
      const ox = gx - (row % 2 === 1 ? 0.5 : 0);
      const fx = ox - Math.round(ox);
      const fy = gy - Math.round(gy);
      const dist = Math.hypot(fx, fy);
      h[y * size + x] = dist > 0.42 ? 0.82 : 0.28 + Math.max(0, 0.42 - dist) * 0.8;
    }
  }
  return buildMapsFromHeight(h, size, 130, 95, 4);
}

function makeHalftone(size = 128) {
  const h = new Float32Array(size * size);
  const step = 12;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = (x % step) / step - 0.5;
      const cy = (y % step) / step - 0.5;
      const d = Math.hypot(cx, cy);
      h[y * size + x] = d < 0.30 ? 0.85 : 0.25;
    }
  }
  return buildMapsFromHeight(h, size, 130, 80, 4);
}

function makeFrost(size = 128) {
  const rand = mulberry32(7711);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = 0.38 + (rand() - 0.5) * 0.35;
  return buildMapsFromHeight(h, size, 155, 65, 3);
}

function makeSmooth(size = 64, roughBase = 45) {
  const h = new Float32Array(size * size);
  h.fill(0.5);
  return buildMapsFromHeight(h, size, roughBase, 15, 2);
}

export function createTextureBank() {
  const bank = {
    brushed: makeBrushed(128),
    carbon: makeCarbonWeave(128),
    basalt: makeVolcanicBasalt(128),
    hex: makeHexGrid(128),
    halftone: makeHalftone(128),
    frost: makeFrost(128),
    ceramic: makeSmooth(64, 52),
    mirror: makeSmooth(64, 24)
  };
  return {
    bank,
    dispose() {
      for (const pair of Object.values(bank)) {
        pair.normalMap?.dispose?.();
        pair.roughnessMap?.dispose?.();
      }
    }
  };
}
