/**
 * Build-Time 3D Studio Icon Baker (Forged Mechanical Precision)
 * Renders 17 procedural PBR 3D artifacts at 1024x1024 using headless Electron
 * (Three.js WebGPURenderer + AgXToneMapping + RoomEnvironment + micro-brushed textures)
 * and encodes crisp 512x512 10-bit 4:4:4 transparent AVIF icons via sharp.
 *
 * Usage: npm run bake:icons3d
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'src', 'assets', 'icons-3d');
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');

export const ICON_NAMES = [
  'overview',
  'cleaner',
  'general',
  'system',
  'browser',
  'storage',
  'optimizer',
  'ram',
  'debloaters',
  'gaming',
  'apps',
  'winget',
  'scheduler',
  'network',
  'speedtest',
  'dns',
  'checkpoints'
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function getBakerHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Forged Mechanical Studio Baker</title>
  <script type="importmap">
  {
    "imports": {
      "three": "/three/build/three.webgpu.js",
      "three/webgpu": "/three/build/three.webgpu.js",
      "three/tsl": "/three/build/three.tsl.js",
      "three/addons/": "/three/examples/jsm/"
    }
  }
  </script>
  <style>
    html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
    canvas { display: block; width: 1024px; height: 1024px; }
  </style>
</head>
<body>
  <script type="module" src="/studio-baker.mjs"></script>
</body>
</html>`;
}

function getStudioBakerClientModule() {
  return `
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const ICON_LIST = ${JSON.stringify(ICON_NAMES)};

// Deterministic seeded PRNG for 100% offline procedural micro-brushed & carbon maps
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createBrushedMetalMaps(size = 256) {
  const rand = mulberry32(90210);
  const height = new Float32Array(size * size);
  const roughData = new Uint8Array(size * size * 4);

  // Fine anisotropic linear brush lines + subtle grain
  const rowOffsets = new Float32Array(size);
  for (let y = 0; y < size; y++) {
    rowOffsets[y] = (rand() - 0.5) * 0.75 + Math.sin(y * 0.43) * 0.25;
  }

  for (let y = 0; y < size; y++) {
    const row = rowOffsets[y];
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const streak = Math.sin(x * 0.08 + row * 4.0) * 0.28 + row * 0.62 + (rand() - 0.5) * 0.14;
      const h = Math.max(0, Math.min(1, 0.5 + streak * 0.45));
      height[idx] = h;
      const rVal = Math.round(145 + h * 85);
      const p = idx * 4;
      roughData[p] = rVal;
      roughData[p + 1] = rVal;
      roughData[p + 2] = rVal;
      roughData[p + 3] = 255;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dX = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dY = (height[yp * size + x] - height[ym * size + x]) * strength;
      const nx = -dX;
      const ny = -dY;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const p = (y * size + x) * 4;
      normalData[p] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      normalData[p + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      normalData[p + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      normalData[p + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(3, 3);
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

function createCarbonWeaveMaps(size = 256) {
  const height = new Float32Array(size * size);
  const roughData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tx = Math.floor(x / 8);
      const ty = Math.floor(y / 8);
      const weave = ((tx + ty) % 2 === 0)
        ? Math.sin((x % 8) / 8 * Math.PI) * 0.7
        : Math.sin((y % 8) / 8 * Math.PI) * 0.7;
      const idx = y * size + x;
      height[idx] = weave;
      const rVal = Math.round(135 + weave * 95);
      const p = idx * 4;
      roughData[p] = rVal;
      roughData[p + 1] = rVal;
      roughData[p + 2] = rVal;
      roughData[p + 3] = 255;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dX = (height[y * size + xp] - height[y * size + xm]) * 1.9;
      const dY = (height[yp * size + x] - height[ym * size + x]) * 1.9;
      const invLen = 1 / Math.hypot(-dX, -dY, 1.0);
      const p = (y * size + x) * 4;
      normalData[p] = Math.round(((-dX) * invLen * 0.5 + 0.5) * 255);
      normalData[p + 1] = Math.round(((-dY) * invLen * 0.5 + 0.5) * 255);
      normalData[p + 2] = Math.round((1.0 * invLen * 0.5 + 0.5) * 255);
      normalData[p + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(4, 4);
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(4, 4);
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

function createMaterials(maps) {
  const obsidian = new THREE.MeshPhysicalMaterial({
    color: 0x151b26,
    metalness: 0.82,
    roughness: 0.32,
    clearcoat: 0.48,
    clearcoatRoughness: 0.18,
    normalMap: maps.carbon.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughnessMap: maps.carbon.roughnessMap,
    envMapIntensity: 1.25
  });

  const titanium = new THREE.MeshPhysicalMaterial({
    color: 0xdce4ee,
    metalness: 0.96,
    roughness: 0.22,
    clearcoat: 0.24,
    clearcoatRoughness: 0.14,
    normalMap: maps.metal.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: maps.metal.roughnessMap,
    envMapIntensity: 1.45
  });

  const gunmetal = new THREE.MeshPhysicalMaterial({
    color: 0x4f5d73,
    metalness: 0.92,
    roughness: 0.26,
    clearcoat: 0.28,
    clearcoatRoughness: 0.16,
    normalMap: maps.metal.normalMap,
    normalScale: new THREE.Vector2(0.38, 0.38),
    envMapIntensity: 1.3
  });

  const copperAlloy = new THREE.MeshPhysicalMaterial({
    color: 0xe08346,
    metalness: 0.94,
    roughness: 0.22,
    clearcoat: 0.28,
    normalMap: maps.metal.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    envMapIntensity: 1.35
  });

  const sapphireGlass = new THREE.MeshPhysicalMaterial({
    color: 0x4fc3f7,
    metalness: 0.04,
    roughness: 0.08,
    transparent: true,
    opacity: 0.22,
    ior: 1.56,
    reflectivity: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.55,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const makeCore = (hex, emissiveHex, intensity = 1.7) =>
    new THREE.MeshStandardMaterial({
      color: hex,
      emissive: new THREE.Color(emissiveHex),
      emissiveIntensity: intensity,
      metalness: 0.15,
      roughness: 0.2
    });

  return {
    obsidian,
    titanium,
    gunmetal,
    copperAlloy,
    sapphireGlass,
    coreEmber: makeCore(0xff4d00, 0xff3d00, 1.85),
    coreCyan: makeCore(0x00f5c0, 0x00dfa8, 1.65),
    coreAzure: makeCore(0x1cb5ff, 0x0284c7, 1.75),
    coreAmber: makeCore(0xf59e0b, 0xea580c, 1.7)
  };
}

function makeGearShape(outerR, innerR, teeth, toothDepth) {
  const shape = new THREE.Shape();
  const steps = teeth * 4;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const mod = i % 4;
    const r = (mod === 1 || mod === 2) ? outerR : (outerR - toothDepth);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}

function buildArtifact(name, mat) {
  const g = new THREE.Group();
  let coreColor = 0xff6418;

  switch (name) {
    case 'overview': {
      // Gyroscopic cockpit core: outer chamfered bezel + dual intersecting gimbal rings + sapphire dome + glowing reticle core
      coreColor = 0x22f3c4;
      const outerHousing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.14, 32, 72), mat.obsidian);
      const bezelAccent = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.04, 20, 72), mat.titanium);
      bezelAccent.position.z = 0.11;

      const gimbalA = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.065, 24, 64), mat.titanium);
      gimbalA.rotation.set(0.55, 0.35, 0.2);

      const gimbalB = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.052, 24, 64), mat.gunmetal);
      gimbalB.rotation.set(-0.65, 0.55, -0.35);

      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.36, 48, 36), mat.sapphireGlass);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.21, 1), mat.coreCyan);
      const emberRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.025, 16, 48), mat.coreEmber);
      emberRing.rotation.x = Math.PI * 0.38;

      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2 + Math.PI / 4;
        const lug = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.14, 0.28, 4, 0.03), mat.titanium);
        lug.position.set(Math.cos(angle) * 0.96, Math.sin(angle) * 0.96, 0);
        lug.rotation.z = angle;
        g.add(lug);
      }
      g.add(outerHousing, bezelAccent, gimbalA, gimbalB, core, emberRing, lens);
      break;
    }

    case 'cleaner': {
      // Magnetic collector ring: precision toroidal stator + 6 magnetic coils + obsidian aperture + flux core
      coreColor = 0xff6418;
      const stator = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.13, 32, 72), mat.obsidian);
      const innerRim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.045, 24, 64), mat.titanium);
      const outerRim = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.038, 24, 64), mat.titanium);
      g.add(stator, innerRim, outerRim);

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const coil = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.28, 0.34, 4, 0.04), mat.titanium);
        coil.position.set(Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0);
        coil.rotation.z = a;
        const glowBand = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.3, 0.36, 2, 0.02), mat.coreEmber);
        glowBand.position.copy(coil.position);
        glowBand.rotation.z = a;
        g.add(coil, glowBand);
      }

      const fluxArc1 = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.032, 16, 48), mat.coreCyan);
      fluxArc1.rotation.set(0.8, 0.4, 0);
      const fluxArc2 = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.028, 16, 48), mat.coreEmber);
      fluxArc2.rotation.set(-0.7, -0.5, 0.3);
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), mat.coreEmber);
      const shield = new THREE.Mesh(new THREE.SphereGeometry(0.36, 40, 28), mat.sapphireGlass);
      g.add(fluxArc1, fluxArc2, core, shield);
      break;
    }

    case 'general': {
      // Carbon vortex turbine: forged carbon shroud + titanium intake lip + 9 angled turbine blades + amber core cone
      coreColor = 0xff6418;
      const shroud = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 0.86, 0.56, 64, 1, true),
        mat.obsidian
      );
      shroud.rotation.x = Math.PI / 2;
      const backPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.14, 64), mat.gunmetal);
      backPlate.rotation.x = Math.PI / 2;
      backPlate.position.z = -0.22;

      const intakeLip = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.085, 28, 72), mat.titanium);
      intakeLip.position.z = 0.25;

      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(0.16, -0.05);
      bladeShape.quadraticCurveTo(0.48, 0.02, 0.78, 0.18);
      bladeShape.lineTo(0.75, 0.3);
      bladeShape.quadraticCurveTo(0.44, 0.14, 0.15, 0.07);
      bladeShape.closePath();

      const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.04,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.012,
        bevelSegments: 3
      });

      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const pivot = new THREE.Group();
        pivot.rotation.z = a;
        const blade = new THREE.Mesh(bladeGeo, i % 3 === 0 ? mat.titanium : mat.gunmetal);
        blade.rotation.x = 0.52;
        blade.position.z = 0.02;
        pivot.add(blade);
        g.add(pivot);
      }

      const emberRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.036, 20, 48), mat.coreEmber);
      emberRing.position.z = 0.08;
      const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.44, 48), mat.titanium);
      noseCone.rotation.x = Math.PI / 2;
      noseCone.position.z = 0.18;
      const glassCap = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.06, 56), mat.sapphireGlass);
      glassCap.rotation.x = Math.PI / 2;
      glassCap.position.z = 0.24;

      g.add(shroud, backPlate, intakeLip, emberRing, noseCone, glassCap);
      g.rotation.set(0.2, -0.25, 0);
      break;
    }

    case 'system': {
      // Interlocking dark-steel WinSxS cubes: multi-tier beveled monolith cubes + glowing internal core lattice
      coreColor = 0x38bdf8;
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.72), mat.coreAzure);
      g.add(core);

      const offsets = [
        [-0.44, -0.44, -0.44], [0.44, -0.44, -0.44],
        [-0.44, 0.44, -0.44],  [0.44, 0.44, -0.44],
        [-0.44, -0.44, 0.44],  [0.44, -0.44, 0.44],
        [-0.44, 0.44, 0.44],   [0.54, 0.54, 0.54] // top-front cube slightly detached/locking in!
      ];

      offsets.forEach(([x, y, z], idx) => {
        const useTi = idx === 7 || idx === 0 || idx === 3;
        const cube = new THREE.Mesh(
          new RoundedBoxGeometry(0.7, 0.7, 0.7, 5, 0.08),
          idx === 7 ? mat.sapphireGlass : (useTi ? mat.titanium : mat.obsidian)
        );
        cube.position.set(x, y, z);
        g.add(cube);

        if (idx === 7) {
          const innerTi = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.42, 0.42, 4, 0.05), mat.titanium);
          innerTi.position.set(x, y, z);
          const seam = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 16, 32), mat.coreEmber);
          seam.position.set(x - 0.1, y - 0.1, z - 0.1);
          seam.rotation.set(Math.PI / 4, Math.PI / 4, 0);
          g.add(innerTi, seam);
        }
      });
      g.rotation.set(0.32, 0.48, 0.08);
      break;
    }

    case 'browser': {
      // Frosted sapphire optical prism: faceted bipyramid sapphire crystal cradled in titanium caliper rings
      coreColor = 0x38bdf8;
      const baseCradle = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.085, 28, 64), mat.obsidian);
      baseCradle.rotation.x = Math.PI / 2 - 0.35;
      const meridianRing = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.055, 24, 64), mat.titanium);
      meridianRing.rotation.y = 0.45;

      const prismTop = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.85, 6), mat.sapphireGlass);
      prismTop.position.y = 0.425;
      const prismBot = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.85, 6), mat.sapphireGlass);
      prismBot.rotation.x = Math.PI;
      prismBot.position.y = -0.425;

      const girdle = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.12, 6), mat.titanium);
      const innerCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), mat.coreAzure);
      const orbitRing = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.025, 16, 48), mat.coreCyan);
      orbitRing.rotation.set(1.1, 0.3, 0);

      g.add(baseCradle, meridianRing, girdle, innerCore, orbitRing, prismTop, prismBot);
      g.rotation.set(0.18, 0.25, -0.15);
      break;
    }

    case 'storage': {
      // Precision vault drive: chamfered NVMe/drive vault chassis + heatsink ribs + exposed sapphire platter window
      coreColor = 0x22f3c4;
      const body = new THREE.Mesh(new RoundedBoxGeometry(1.42, 1.82, 0.36, 5, 0.09), mat.obsidian);
      const frame = new THREE.Mesh(new RoundedBoxGeometry(1.5, 1.9, 0.22, 5, 0.09), mat.gunmetal);
      frame.position.z = -0.04;

      // Top brushed titanium cooling ribs
      for (let i = -2; i <= 2; i++) {
        const rib = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.45, 0.12, 3, 0.025), mat.titanium);
        rib.position.set(i * 0.22, 0.6, 0.16);
        g.add(rib);
      }

      // Exposed platter vault chamber
      const platterWell = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.12, 56), mat.obsidian);
      platterWell.rotation.x = Math.PI / 2;
      platterWell.position.set(0, -0.22, 0.15);

      const platterDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.06, 56), mat.titanium);
      platterDisc.rotation.x = Math.PI / 2;
      platterDisc.position.set(0, -0.22, 0.19);

      const platterHub = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 20, 48), mat.coreCyan);
      platterHub.position.set(0, -0.22, 0.23);

      const bezelRing = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.045, 20, 56), mat.titanium);
      bezelRing.position.set(0, -0.22, 0.21);

      const windowGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.04, 56), mat.sapphireGlass);
      windowGlass.rotation.x = Math.PI / 2;
      windowGlass.position.set(0, -0.22, 0.26);

      const statusBar = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.075, 0.08, 3, 0.02), mat.coreEmber);
      statusBar.position.set(0, -0.82, 0.18);

      g.add(frame, body, platterWell, platterDisc, platterHub, bezelRing, windowGlass, statusBar);
      g.rotation.set(-0.18, 0.34, 0.05);
      break;
    }

    case 'optimizer': {
      // Alloy cryo-fin module: high-density heatsink stack + titanium vapor baseplate + sapphire coolant manifold
      coreColor = 0x22f3c4;
      const basePlate = new THREE.Mesh(new RoundedBoxGeometry(1.64, 0.26, 1.32, 4, 0.06), mat.obsidian);
      basePlate.position.y = -0.58;
      const copperBase = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.14, 1.12, 3, 0.04), mat.copperAlloy);
      copperBase.position.y = -0.44;
      g.add(basePlate, copperBase);

      for (let i = -3; i <= 3; i++) {
        const fin = new THREE.Mesh(
          new RoundedBoxGeometry(0.085, 0.86, 1.16, 3, 0.02),
          i % 2 === 0 ? mat.titanium : mat.gunmetal
        );
        fin.position.set(i * 0.21, 0.06, 0);
        g.add(fin);
      }

      // Twin cryo heatpipes curving through fins
      const curve1 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.78, -0.4, -0.35),
        new THREE.Vector3(-0.75, 0.58, -0.2),
        new THREE.Vector3(0.0, 0.72, 0),
        new THREE.Vector3(0.75, 0.58, 0.2),
        new THREE.Vector3(0.78, -0.4, 0.35)
      ]);
      const pipe = new THREE.Mesh(new THREE.TubeGeometry(curve1, 48, 0.085, 20, false), mat.coreCyan);
      const sleeve = new THREE.Mesh(new THREE.TubeGeometry(curve1, 48, 0.125, 20, false), mat.sapphireGlass);

      const topBridge = new THREE.Mesh(new RoundedBoxGeometry(1.58, 0.14, 0.44, 4, 0.04), mat.titanium);
      topBridge.position.y = 0.54;
      g.add(pipe, sleeve, topBridge);
      g.rotation.set(0.24, -0.42, 0);
      break;
    }

    case 'ram': {
      // Machined memory piston: knurled obsidian actuator cylinder + brushed titanium piston rod & compression head
      coreColor = 0xff6418;
      const baseFoot = new THREE.Mesh(new RoundedBoxGeometry(1.24, 0.22, 1.24, 4, 0.06), mat.obsidian);
      baseFoot.position.y = -0.78;
      const baseCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, 0.32, 48), mat.gunmetal);
      baseCollar.position.y = -0.56;

      // Central pressurized core
      const coreRod = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.92, 36), mat.coreEmber);
      coreRod.position.y = -0.05;
      const sapphireSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.82, 48), mat.sapphireGlass);
      sapphireSleeve.position.y = -0.05;

      // Titanium compression head & upper collar
      const pistonHead = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.52, 0.28, 48), mat.titanium);
      pistonHead.position.y = 0.52;
      const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.05, 20, 48), mat.obsidian);
      crownRing.rotation.x = Math.PI / 2;
      crownRing.position.y = 0.66;
      const topPlunger = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.24, 48), mat.titanium);
      topPlunger.position.y = 0.78;

      // Twin side damper struts
      for (const sx of [-0.52, 0.52]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.22, 24), mat.titanium);
        rod.position.set(sx, -0.08, 0);
        const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 6), mat.obsidian);
        nut.position.set(sx, 0.52, 0);
        g.add(rod, nut);
      }

      g.add(baseFoot, baseCollar, coreRod, sapphireSleeve, pistonHead, crownRing, topPlunger);
      g.rotation.set(0.2, 0.38, -0.1);
      break;
    }

    case 'debloaters': {
      // Modular switch matrix: 2x2 chamfered obsidian switches in titanium bezel + glowing toggle bars
      coreColor = 0x22f3c4;
      const frame = new THREE.Mesh(new RoundedBoxGeometry(1.75, 1.75, 0.3, 5, 0.09), mat.obsidian);
      const rim = new THREE.Mesh(new RoundedBoxGeometry(1.84, 1.84, 0.18, 5, 0.09), mat.titanium);
      rim.position.z = -0.05;
      g.add(rim, frame);

      const cells = [
        [-0.42, 0.42, true],
        [0.42, 0.42, false],
        [-0.42, -0.42, true],
        [0.42, -0.42, true]
      ];
      for (const [cx, cy, isOn] of cells) {
        const socket = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.68, 0.16, 4, 0.05), mat.gunmetal);
        socket.position.set(cx, cy, 0.12);
        const lever = new THREE.Mesh(
          new RoundedBoxGeometry(0.32, 0.46, 0.24, 4, 0.05),
          isOn ? mat.titanium : mat.obsidian
        );
        lever.position.set(cx, cy + (isOn ? 0.06 : -0.06), 0.24);
        lever.rotation.x = isOn ? -0.35 : 0.35;

        const led = new THREE.Mesh(
          new RoundedBoxGeometry(0.28, 0.08, 0.06, 2, 0.015),
          isOn ? mat.coreCyan : mat.coreEmber
        );
        led.position.set(cx, cy - 0.22, 0.22);
        g.add(socket, lever, led);
      }
      g.rotation.set(0.25, -0.35, 0.06);
      break;
    }

    case 'gaming': {
      // Twin-chamber afterburner core: dual vector thruster chambers + titanium bridge + molten ember/cyan cores
      coreColor = 0xff6418;
      const bridge = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.62, 0.72, 4, 0.08), mat.obsidian);
      const bridgePlate = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.78, 0.82, 4, 0.07), mat.titanium);
      g.add(bridge, bridgePlate);

      for (const sx of [-0.52, 0.52]) {
        const outerBell = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.38, 0.92, 48, 1, true), mat.obsidian);
        outerBell.rotation.x = Math.PI / 2;
        outerBell.position.set(sx, 0, 0.05);

        const frontLip = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.065, 24, 48), mat.titanium);
        frontLip.position.set(sx, 0, 0.5);

        const innerIris = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 20, 48), mat.gunmetal);
        innerIris.position.set(sx, 0, 0.32);

        const coreGlow = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.14, 0.55, 32),
          sx < 0 ? mat.coreEmber : mat.coreCyan
        );
        coreGlow.rotation.x = Math.PI / 2;
        coreGlow.position.set(sx, 0, 0.15);

        const sapphireCap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 32, 24), mat.sapphireGlass);
        sapphireCap.position.set(sx, 0, 0.36);
        g.add(outerBell, frontLip, innerIris, coreGlow, sapphireCap);
      }
      g.rotation.set(0.28, -0.38, 0.08);
      break;
    }

    case 'apps': {
      // Titanium cartridge dock: machined slot cradle + docked bevel cartridge + sapphire latch + glowing pins
      coreColor = 0x38bdf8;
      const dockBase = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.68, 1.05, 5, 0.08), mat.obsidian);
      dockBase.position.y = -0.42;
      const dockLip = new THREE.Mesh(new RoundedBoxGeometry(1.64, 0.18, 1.12, 4, 0.05), mat.titanium);
      dockLip.position.y = -0.12;

      const cartridge = new THREE.Mesh(new RoundedBoxGeometry(1.16, 1.15, 0.38, 5, 0.07), mat.titanium);
      cartridge.position.set(0, 0.34, 0);

      const cartridgePlate = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.72, 0.42, 4, 0.04), mat.obsidian);
      cartridgePlate.position.set(0, 0.38, 0.02);

      const sapphireLatch = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.24, 0.46, 3, 0.03), mat.sapphireGlass);
      sapphireLatch.position.set(0, 0.66, 0.02);

      for (let i = -2; i <= 2; i++) {
        const pin = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.16, 0.44, 2, 0.015), mat.coreAzure);
        pin.position.set(i * 0.19, -0.02, 0.04);
        g.add(pin);
      }

      const dockLed = new THREE.Mesh(new RoundedBoxGeometry(0.75, 0.07, 0.1, 2, 0.02), mat.coreCyan);
      dockLed.position.set(0, -0.44, 0.52);

      g.add(dockBase, dockLip, cartridge, cartridgePlate, sapphireLatch, dockLed);
      g.rotation.set(0.22, -0.36, 0);
      break;
    }

    case 'winget': {
      // Precision upgrade bay: open titanium gantry frame + ascending glowing module cube + sapphire guide rails
      coreColor = 0x22f3c4;
      const basePad = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.22, 1.32, 4, 0.06), mat.obsidian);
      basePad.position.y = -0.76;

      for (const sx of [-0.64, 0.64]) {
        const pillar = new THREE.Mesh(new RoundedBoxGeometry(0.18, 1.56, 0.24, 4, 0.04), mat.titanium);
        pillar.position.set(sx, 0.02, 0);
        const rail = new THREE.Mesh(new RoundedBoxGeometry(0.08, 1.38, 0.12, 2, 0.02), mat.sapphireGlass);
        rail.position.set(sx * 0.8, 0.04, 0.12);
        g.add(pillar, rail);
      }

      const arch = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.2, 0.34, 4, 0.05), mat.gunmetal);
      arch.position.y = 0.82;

      const payloadCube = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.76, 0.76, 5, 0.08), mat.obsidian);
      payloadCube.position.y = 0.18;
      const payloadRim = new THREE.Mesh(new RoundedBoxGeometry(0.82, 0.22, 0.82, 4, 0.04), mat.titanium);
      payloadRim.position.y = 0.18;
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mat.coreCyan);
      beacon.position.y = 0.18;
      const beamPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.08, 32), mat.coreCyan);
      beamPlate.position.y = -0.6;

      g.add(basePad, arch, payloadCube, payloadRim, beacon, beamPlate);
      g.rotation.set(0.2, 0.38, 0);
      break;
    }

    case 'scheduler': {
      // Chronometer gear dial: beveled toothed titanium gear + obsidian dial + 12 index pins + sapphire crystal + hands
      coreColor = 0xf59e0b;
      const gearShape = makeGearShape(0.96, 0.68, 16, 0.13);
      const gearGeo = new THREE.ExtrudeGeometry(gearShape, {
        depth: 0.18,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.025,
        bevelSegments: 3
      });
      gearGeo.center();
      const gear = new THREE.Mesh(gearGeo, mat.titanium);

      const dialBase = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.16, 56), mat.obsidian);
      dialBase.rotation.x = Math.PI / 2;
      dialBase.position.z = 0.01;

      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const tick = new THREE.Mesh(
          new RoundedBoxGeometry(i % 3 === 0 ? 0.055 : 0.03, i % 3 === 0 ? 0.14 : 0.09, 0.05, 2, 0.01),
          i % 3 === 0 ? mat.coreAmber : mat.titanium
        );
        tick.position.set(Math.cos(a) * 0.54, Math.sin(a) * 0.54, 0.11);
        tick.rotation.z = a - Math.PI / 2;
        g.add(tick);
      }

      const handHour = new THREE.Mesh(new RoundedBoxGeometry(0.065, 0.36, 0.04, 2, 0.01), mat.titanium);
      handHour.position.set(0, 0.15, 0.15);
      const handMin = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.46, 0.04, 2, 0.01), mat.coreAmber);
      handMin.rotation.z = -1.05;
      handMin.position.set(0.18, 0.1, 0.17);
      const pinCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 24), mat.coreAmber);
      pinCenter.rotation.x = Math.PI / 2;
      pinCenter.position.z = 0.15;

      const crystal = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.05, 56), mat.sapphireGlass);
      crystal.rotation.x = Math.PI / 2;
      crystal.position.z = 0.22;

      g.add(gear, dialBase, handHour, handMin, pinCenter, crystal);
      g.rotation.set(0.22, -0.28, 0);
      break;
    }

    case 'network': {
      // Glass fiber-optic relay: tri-node obsidian/titanium turrets linked by glowing curved sapphire optical conduits
      coreColor = 0x22f3c4;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.18, 6), mat.obsidian);
      base.position.y = -0.52;
      g.add(base);

      const nodePositions = [
        new THREE.Vector3(0, 0.42, -0.52),
        new THREE.Vector3(-0.62, -0.1, 0.42),
        new THREE.Vector3(0.62, -0.1, 0.42)
      ];

      nodePositions.forEach((pos, idx) => {
        const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.48, 32), mat.titanium);
        turret.position.set(pos.x, pos.y - 0.14, pos.z);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 28, 20), idx === 0 ? mat.coreCyan : mat.coreAzure);
        cap.position.set(pos.x, pos.y + 0.12, pos.z);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.25, 28, 20), mat.sapphireGlass);
        dome.position.set(pos.x, pos.y + 0.12, pos.z);
        g.add(turret, cap, dome);
      });

      const pairs = [[0, 1], [1, 2], [2, 0]];
      for (const [a, b] of pairs) {
        const mid = nodePositions[a].clone().add(nodePositions[b]).multiplyScalar(0.5);
        mid.y += 0.36;
        const curve = new THREE.CatmullRomCurve3([nodePositions[a], mid, nodePositions[b]]);
        const fiber = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.045, 16, false), mat.coreCyan);
        const jacket = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.082, 16, false), mat.sapphireGlass);
        g.add(fiber, jacket);
      }
      g.rotation.set(0.28, 0.2, 0);
      break;
    }

    case 'speedtest': {
      // Machined chrono turbine: 270 deg tachymeter ring + rotor fins + swept needle + sapphire face
      coreColor = 0x22f3c4;
      const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.13, 28, 72), mat.obsidian);
      const cyanArc = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.048, 20, 64, Math.PI * 1.35), mat.coreCyan);
      cyanArc.rotation.z = Math.PI * 0.78;
      cyanArc.position.z = 0.09;

      const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.24, 48), mat.titanium);
      rotorHub.rotation.x = Math.PI / 2;

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const vane = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.085, 0.1, 3, 0.02), mat.gunmetal);
        vane.position.set(Math.cos(a) * 0.42, Math.sin(a) * 0.42, -0.02);
        vane.rotation.z = a + 0.35;
        g.add(vane);
      }

      const needlePivot = new THREE.Group();
      needlePivot.rotation.z = -0.65;
      const needle = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.78, 16), mat.coreEmber);
      needle.position.y = 0.32;
      needle.position.z = 0.16;
      needlePivot.add(needle);

      const centerCap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 28, 20), mat.titanium);
      centerCap.position.z = 0.16;
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.04, 64), mat.sapphireGlass);
      glass.rotation.x = Math.PI / 2;
      glass.position.z = 0.22;

      g.add(shroud, cyanArc, rotorHub, needlePivot, centerCap, glass);
      g.rotation.set(0.22, -0.26, 0);
      break;
    }

    case 'dns': {
      // Geodesic titanium vault sphere: geodesic wireframe struts + vertex armor nodes + sapphire sphere + emerald core
      coreColor = 0x22f3c4;
      const icoGeo = new THREE.IcosahedronGeometry(0.88, 1);
      const wireGeo = new THREE.WireframeGeometry(icoGeo);
      const posAttr = wireGeo.getAttribute('position');
      const seen = new Set();

      // Convert geodesic edges into real solid metallic cylinders for true PBR reflections
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < posAttr.count; i += 2) {
        const p1 = new THREE.Vector3().fromBufferAttribute(posAttr, i);
        const p2 = new THREE.Vector3().fromBufferAttribute(posAttr, i + 1);
        const key = [
          p1.x.toFixed(2) + ',' + p1.y.toFixed(2) + ',' + p1.z.toFixed(2),
          p2.x.toFixed(2) + ',' + p2.y.toFixed(2) + ',' + p2.z.toFixed(2)
        ].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        const dir = p2.clone().sub(p1);
        const len = dir.length();
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, len, 10), mat.titanium);
        strut.position.copy(p1).add(p2).multiplyScalar(0.5);
        strut.quaternion.setFromUnitVectors(up, dir.normalize());
        g.add(strut);
      }
      icoGeo.dispose();
      wireGeo.dispose();

      // Solid chamfered vertex hubs
      const baseIco = new THREE.IcosahedronGeometry(0.88, 1);
      const vAttr = baseIco.getAttribute('position');
      const vSeen = new Set();
      for (let i = 0; i < vAttr.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(vAttr, i);
        const vk = v.x.toFixed(2) + ',' + v.y.toFixed(2) + ',' + v.z.toFixed(2);
        if (vSeen.has(vk)) continue;
        vSeen.add(vk);
        const hub = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 12), mat.obsidian);
        hub.position.copy(v);
        g.add(hub);
      }
      baseIco.dispose();

      const vaultSphere = new THREE.Mesh(new THREE.SphereGeometry(0.68, 44, 32), mat.sapphireGlass);
      const innerCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 1), mat.coreCyan);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.032, 16, 48), mat.coreAzure);
      ring.rotation.set(0.6, 0.4, 0);
      g.add(innerCore, ring, vaultSphere);
      g.rotation.set(0.2, 0.35, 0);
      break;
    }

    case 'checkpoints': {
      // Glass chrono-capsule: machined top/bottom titanium locking collars + frosted sapphire containment tube + glowing hourglass core
      coreColor = 0x22f3c4;
      const capPoints = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.68, 0.0),
        new THREE.Vector2(0.72, 0.14),
        new THREE.Vector2(0.62, 0.28),
        new THREE.Vector2(0.42, 0.34),
        new THREE.Vector2(0.0, 0.34)
      ];
      const capGeo = new THREE.LatheGeometry(capPoints, 56);

      const botCap = new THREE.Mesh(capGeo, mat.titanium);
      botCap.position.y = -0.88;
      const topCap = new THREE.Mesh(capGeo, mat.titanium);
      topCap.rotation.x = Math.PI;
      topCap.position.y = 0.88;

      const botCollar = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.055, 20, 56), mat.obsidian);
      botCollar.rotation.x = Math.PI / 2;
      botCollar.position.y = -0.56;
      const topCollar = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.055, 20, 56), mat.obsidian);
      topCollar.rotation.x = Math.PI / 2;
      topCollar.position.y = 0.56;

      // Twin titanium locking struts
      for (const sx of [-0.62, 0.62]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.18, 20), mat.gunmetal);
        strut.position.set(sx, 0, 0);
        g.add(strut);
      }

      // Inner chrono hourglass prism
      const coneUp = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.42, 32), mat.coreCyan);
      coneUp.rotation.x = Math.PI;
      coneUp.position.y = 0.22;
      const coneDown = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.42, 32), mat.coreEmber);
      coneDown.position.y = -0.22;
      const waistRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 16, 40), mat.titanium);
      waistRing.rotation.x = Math.PI / 2;

      const glassTube = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.12, 56, 1, true), mat.sapphireGlass);
      g.add(botCap, topCap, botCollar, topCollar, coneUp, coneDown, waistRing, glassTube);
      g.rotation.set(0.18, -0.3, -0.14);
      break;
    }

    default:
      break;
  }

  // Normalize bounding box cleanly to fill studio frame (~1.92 units max span)
  const box = new THREE.Box3().setFromObject(g);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = 1.92 / maxDim;
  g.scale.setScalar(scale);
  g.position.set(-center.x * scale, -center.y * scale, -center.z * scale);

  return { group: g, coreColor };
}

function disposeObjectTree(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
  });
}

async function runStudioBake() {
  const width = 1024;
  const height = 1024;
  const renderer = new THREE.WebGPURenderer({
    alpha: true,
    antialias: true
  });
  await renderer.init();
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x000000, 0);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = null;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.88;
  roomEnv.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
      else obj.material.dispose();
    }
  });

  // 3-point softbox studio rig
  const keyLight = new THREE.DirectionalLight(0xf8fbff, 2.6);
  keyLight.position.set(4.0, 5.8, 4.8);
  const rimCool = new THREE.DirectionalLight(0x7dd3fc, 1.85);
  rimCool.position.set(-4.8, 2.4, -3.8);
  const rimWarm = new THREE.DirectionalLight(0xffb478, 1.35);
  rimWarm.position.set(3.8, -1.6, -4.2);
  const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.72);
  fillLight.position.set(-2.6, -3.5, 4.2);
  const coreBounce = new THREE.PointLight(0x22f3c4, 2.0, 5.5, 2.0);
  coreBounce.position.set(0, 0.15, 0.85);
  scene.add(keyLight, rimCool, rimWarm, fillLight, coreBounce);

  const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 40);
  camera.position.set(1.55, 1.25, 4.05);
  camera.lookAt(0, 0, 0);

  const maps = {
    metal: createBrushedMetalMaps(256),
    carbon: createCarbonWeaveMaps(256)
  };
  const materials = createMaterials(maps);

  const capturePngFrame = () =>
    new Promise((resolve, reject) => {
      requestAnimationFrame(() => {
        try {
          renderer.render(scene, camera);
          renderer.domElement.toBlob((blob) => {
            if (!blob) reject(new Error('toBlob returned null PNG frame'));
            else resolve(blob);
          }, 'image/png');
        } catch (err) {
          reject(err);
        }
      });
    });

  for (const iconName of ICON_LIST) {
    const { group, coreColor } = buildArtifact(iconName, materials);
    coreBounce.color.setHex(coreColor);
    scene.add(group);

    // Warmup frame + final capture frame for WebGPU/PMREM shader stability
    renderer.render(scene, camera);
    const pngBlob = await capturePngFrame();
    const res = await fetch('/frame/' + encodeURIComponent(iconName), {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: pngBlob
    });
    if (!res.ok) {
      throw new Error('Upload failed for ' + iconName + ': ' + res.status);
    }

    scene.remove(group);
    disposeObjectTree(group);
  }

  Object.values(materials).forEach(m => m.dispose());
  maps.metal.normalMap.dispose();
  maps.metal.roughnessMap.dispose();
  maps.carbon.normalMap.dispose();
  maps.carbon.roughnessMap.dispose();
  scene.environment = null;
  envTarget.dispose();
  pmrem.dispose();
  await renderer.dispose();
}

runStudioBake()
  .then(() => fetch('/done', { method: 'POST' }))
  .catch((err) =>
    fetch('/error', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: String(err && err.stack ? err.stack : err)
    })
  );
`;
}

async function runElectronProcessMain() {
  const require = createRequire(import.meta.url);
  const { app, BrowserWindow } = require('electron');
  const urlArg = process.argv.find((a) => a.startsWith('--url='));
  const targetUrl = urlArg ? urlArg.slice('--url='.length) : '';
  if (!targetUrl) {
    process.exit(2);
  }

  app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
  app.commandLine.appendSwitch('disable-gpu-program-cache');

  await app.whenReady();
  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  win.webContents.on('console-message', (_e, level, msg) => {
    if (level >= 2) {
      console.error('[studio-baker console]', msg);
    }
  });

  await win.loadURL(targetUrl);
}

async function runNodeCoordinator() {
  const require = createRequire(import.meta.url);
  const electronPath = require('electron');
  const sharp = require('sharp');

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];
  let bakerFinished = false;
  let bakerError = null;
  let resolveDone;
  const donePromise = new Promise((resolve) => {
    resolveDone = resolve;
  });

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = reqUrl.pathname;

      if (req.method === 'GET' && pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(getBakerHtml());
        return;
      }

      if (req.method === 'GET' && pathname === '/studio-baker.mjs') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(getStudioBakerClientModule());
        return;
      }

      if (req.method === 'GET' && pathname.startsWith('/three/')) {
        const rel = pathname.slice('/three/'.length);
        const abs = path.resolve(THREE_DIR, rel);
        if (!abs.startsWith(THREE_DIR + path.sep) || !fs.existsSync(abs)) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(abs).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        fs.createReadStream(abs).pipe(res);
        return;
      }

      if (req.method === 'POST' && pathname.startsWith('/frame/')) {
        const iconName = decodeURIComponent(pathname.slice('/frame/'.length));
        if (!ICON_NAMES.includes(iconName)) {
          res.writeHead(400);
          res.end('Invalid icon name');
          return;
        }

        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const pngBuf = Buffer.concat(chunks);

        const stats = await sharp(pngBuf).stats();
        const alphaChannel = stats.channels?.[3];
        if (!alphaChannel || alphaChannel.max === 0) {
          throw new Error(`Captured empty transparent frame for "${iconName}"`);
        }

        const outFile = path.join(OUT_DIR, `${iconName}.avif`);
        const avifBuf = await sharp(pngBuf)
          .resize(512, 512, { kernel: sharp.kernel.lanczos3 })
          .avif({
            quality: 84,
            effort: 6,
            chromaSubsampling: '4:4:4',
            bitdepth: 10
          })
          .toBuffer();

        fs.writeFileSync(outFile, avifBuf);
        const meta = await sharp(avifBuf).metadata();
        results.push({
          name: iconName,
          bytes: avifBuf.length,
          width: meta.width,
          height: meta.height,
          bitsPerSample: meta.bitsPerSample,
          hasAlpha: meta.hasAlpha
        });
        console.log(
          `[bake:icons3d] ${iconName}.avif -> ${meta.width}x${meta.height}, ${meta.bitsPerSample}-bit, alpha=${meta.hasAlpha}, ${(avifBuf.length / 1024).toFixed(1)} KB`
        );

        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
        return;
      }

      if (req.method === 'POST' && pathname === '/done') {
        bakerFinished = true;
        res.writeHead(200);
        res.end('ok');
        resolveDone();
        return;
      }

      if (req.method === 'POST' && pathname === '/error') {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        bakerError = Buffer.concat(chunks).toString('utf8');
        res.writeHead(200);
        res.end('ok');
        resolveDone();
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    } catch (err) {
      bakerError = err?.stack || String(err);
      res.writeHead(500);
      res.end('error');
      resolveDone();
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const bakerUrl = `http://127.0.0.1:${port}/`;

  const child = spawn(electronPath, [__filename, '--electron-studio', `--url=${bakerUrl}`], {
    stdio: ['ignore', 'pipe', 'pipe']
  });

  child.stderr.on('data', (d) => {
    const s = d.toString('utf8').trim();
    if (s && !s.includes('Passthrough is not supported')) {
      // Suppress harmless Chromium ANGLE stderr noise; surface real errors
      if (/Error|FATAL|Exception/i.test(s)) console.error('[electron]', s);
    }
  });

  const timeout = setTimeout(() => {
    if (!bakerFinished && !bakerError) {
      bakerError = 'Timed out waiting for headless Electron studio baker (90s).';
      resolveDone();
    }
  }, 90000);

  child.on('exit', (code) => {
    if (!bakerFinished && !bakerError && code !== 0) {
      bakerError = `Electron studio baker exited unexpectedly with code ${code}`;
      resolveDone();
    }
  });

  await donePromise;
  clearTimeout(timeout);
  try { child.kill(); } catch {}
  server.close();

  if (bakerError) {
    throw new Error(bakerError);
  }
  if (results.length !== ICON_NAMES.length) {
    throw new Error(`Expected ${ICON_NAMES.length} baked icons, got ${results.length}`);
  }

  const totalBytes = results.reduce((sum, r) => sum + r.bytes, 0);
  console.log(
    `[bake:icons3d] Baked all ${results.length} studio 512x512 10-bit 4:4:4 AVIF icons (${(totalBytes / 1024).toFixed(1)} KB total).`
  );
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isEntrypoint) {
  if (process.versions?.electron && process.argv.includes('--electron-studio')) {
    runElectronProcessMain().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  } else {
    runNodeCoordinator().catch((err) => {
      console.error('[bake:icons3d] FAILED:', err);
      process.exit(1);
    });
  }
}
