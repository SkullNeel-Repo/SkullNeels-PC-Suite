/**
 * Build-Time 2-Layer 3D Studio Icon Baker (Concept A — Forged Horology & Machined Aerospace)
 *
 * Bakes all unique 1:1 category, subcategory & action icons (currently 42 / 84 AVIFs) using headless Electron
 * (Three.js WebGPURenderer + AgXToneMapping + RoomEnvironment + micro-brushed textures)
 * into 2 theme-reactive layers encoded as crisp 512x512 10-bit 4:4:4 transparent AVIFs:
 *   - src/assets/icons-3d/<id>-chassis.avif : neutral studio steel structural hardware
 *   - src/assets/icons-3d/<id>-core.avif    : Z-occluded luminous 3D core mask for 18-theme tinting
 *
 * Usage: npm run bake:icons3d
 */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'src', 'assets', 'icons-3d');
const OUT_DIR_128 = path.join(ROOT, 'src', 'assets', 'icons-3d-128');
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');

export const ICON_NAMES = [
  'overview',
  'cleaner',
  'general',
  'system',
  'browser',
  'storage',
  'largefiles',
  'duplicates',
  'shortcuts',
  'optimizer',
  'ram',
  'startup',
  'services',
  'debloaters',
  'gaming',
  'apps',
  'uninstaller',
  'winget',
  'scheduler',
  'network',
  'sockets',
  'repair',
  'wifi',
  'speedtest',
  'security',
  'dns',
  'checkpoints',
  'ledger_rollback',
  'diag_export',
  'suite_update',
  'cpu_chip',
  'gpu_card',
  'motherboard',
  'chassis_power',
  'health_score',
  'rig_studio_3d',
  'smart_drive',
  'triage_scorer',
  'semantic_match',
  'extensions',
  'crash_doctor',
  'settings'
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
  <title>Forged Horology 2-Layer Studio Baker</title>
  <script type="importmap">
  {
    "imports": {
      "three": "/three/build/three.webgpu.js",
      "three/webgpu": "/three/build/three.webgpu.js",
      "three/tsl": "/three/build/three.tsl.js",
      "three/addons/": "/three/examples/jsm/",
      "three/examples/jsm/": "/three/examples/jsm/"
    }
  }
  </script>
  <style>
    html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
    canvas { display: block; width: 1024px; height: 1024px; }
  </style>
</head>
<body>
  <script type="module" src="/bake-client.mjs"></script>
</body>
</html>`;
}

function getStudioBakerClientModule() {
  return `
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createTextureBank } from '/src/utils/stage3d/textures.mjs';
import { createThemeStageMaterials } from '/src/utils/stage3d/materials.mjs';
import { ALL_BAKED_ICON_IDS as BAKED_ICON_IDS, buildBakeIconRig } from '/scripts/bake-3d-icons-rigs.mjs';

function disposeObjectTree(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry) {
      try { obj.geometry.dispose(); } catch {}
    }
  });
}

async function canvasToBlob(canvas) {
  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('canvas.toBlob returned null'));
    }, 'image/png');
  });
}

async function main() {
  const size = 1024;
  const renderer = new THREE.WebGPURenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true
  });
  await renderer.init();
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setClearColor(0x000000, 0);

  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = null;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 1.05;
  roomEnv.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m) => m.dispose());
    }
  });

  const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 40);
  camera.position.set(0, 0.20, 4.35);
  camera.lookAt(0, 0, 0);

  // Neutral studio studio-softbox rig so baked silver/steel chassis & white core retain clean PBR depth
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.75);
  keyLight.position.set(3.5, 5.4, 4.8);
  const rimCool = new THREE.PointLight(0xe2e8f0, 2.05, 16, 1.5);
  rimCool.position.set(3.0, -1.9, 2.8);
  const rimBack = new THREE.PointLight(0xf1f5f9, 1.90, 16, 1.5);
  rimBack.position.set(-2.9, 2.2, 2.6);
  const fillBottom = new THREE.DirectionalLight(0xcbd5e1, 0.90);
  fillBottom.position.set(0, -4.0, 2.5);
  scene.add(keyLight, rimCool, rimBack, fillBottom);

  const textureBank = createTextureBank();
  const mat = createThemeStageMaterials('forged-carbon', textureBank, { chassisNeutralOverride: true });
  const holdoutMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true });

  for (const iconId of BAKED_ICON_IDS) {
    const group = buildBakeIconRig(iconId, mat);
    scene.add(group);

    // Record original materials so we can flip between Chassis and Z-Occluded Core cleanly
    const entries = [];
    group.traverse((obj) => {
      if (obj.isMesh && obj.userData?.partRole) {
        entries.push({ obj, role: obj.userData.partRole, origMat: obj.material });
      }
    });

    // PASS 1: Chassis Hardware Layer (hero cores hidden)
    for (const { obj, role, origMat } of entries) {
      obj.material = origMat;
      obj.visible = !(role === 'heroCore' || role === 'heroTrim');
    }
    await renderer.render(scene, camera);
    const chassisBlob = await canvasToBlob(renderer.domElement);
    const chassisRes = await fetch('/upload/' + encodeURIComponent(iconId + '-chassis'), {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: chassisBlob
    });
    if (!chassisRes.ok) throw new Error('Chassis upload failed for ' + iconId);

    // PASS 2: Depth-Occluded Neutral Core Layer (solid chassis acts as Z-holdout; glass hidden)
    for (const { obj, role, origMat } of entries) {
      if (role === 'heroCore' || role === 'heroTrim') {
        obj.visible = true;
        obj.material = origMat;
      } else if (role === 'glass') {
        obj.visible = false;
      } else {
        obj.visible = true;
        obj.material = holdoutMat;
      }
    }
    await renderer.render(scene, camera);
    const coreBlob = await canvasToBlob(renderer.domElement);
    const coreRes = await fetch('/upload/' + encodeURIComponent(iconId + '-core'), {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: coreBlob
    });
    if (!coreRes.ok) throw new Error('Core upload failed for ' + iconId);

    scene.remove(group);
    disposeObjectTree(group);
  }

  holdoutMat.dispose();
  mat.dispose();
  textureBank.dispose();
  envTarget.dispose();
  pmrem.dispose();
  renderer.dispose();

  await fetch('/done', { method: 'POST', body: JSON.stringify({ ok: true, count: BAKED_ICON_IDS.length }) });
}

main().catch(async (err) => {
  console.error(err);
  await fetch('/fail', { method: 'POST', body: String(err && err.stack ? err.stack : err) });
});
`;
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const uploaded = new Map();
    let resolveDone;
    let rejectDone;
    const finishedPromise = new Promise((res, rej) => {
      resolveDone = res;
      rejectDone = rej;
    });

    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url, 'http://127.0.0.1');
      const pathname = decodeURIComponent(reqUrl.pathname);

      if (pathname === '/baker.html') {
        res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'] });
        res.end(getBakerHtml());
        return;
      }
      if (pathname === '/bake-client.mjs') {
        res.writeHead(200, { 'Content-Type': MIME_TYPES['.mjs'] });
        res.end(getStudioBakerClientModule());
        return;
      }

      if (pathname.startsWith('/upload/') && req.method === 'POST') {
        const layerName = pathname.slice('/upload/'.length);
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          uploaded.set(layerName, Buffer.concat(chunks));
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('{"ok":true}');
        });
        return;
      }

      if (pathname === '/done' && req.method === 'POST') {
        res.writeHead(200);
        res.end('ok');
        resolveDone(uploaded);
        return;
      }

      if (pathname === '/fail' && req.method === 'POST') {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          res.writeHead(500);
          res.end('fail');
          rejectDone(new Error(Buffer.concat(chunks).toString('utf8')));
        });
        return;
      }

      if (pathname.startsWith('/three/') || pathname.startsWith('/src/') || pathname.startsWith('/scripts/')) {
        const baseDir = pathname.startsWith('/three/')
          ? THREE_DIR
          : pathname.startsWith('/src/')
          ? path.join(ROOT, 'src')
          : path.join(ROOT, 'scripts');
        const rel = pathname.replace(/^\/(three|src|scripts)\//, '');
        const full = path.normalize(path.join(baseDir, rel));
        if (!full.startsWith(baseDir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(full);
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        fs.createReadStream(full).pipe(res);
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, finishedPromise });
    });
  });
}

async function runBake() {
  const sharp = require('sharp');
  const electronBinary = require('electron');

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { server, port, finishedPromise } = await startStaticServer();

  const runnerCode = `
    const { app, BrowserWindow } = require('electron');
    app.commandLine.appendSwitch('enable-unsafe-webgpu');
    app.whenReady().then(() => {
      const win = new BrowserWindow({
        width: 1024,
        height: 1024,
        show: false,
        transparent: true,
        frame: false,
        backgroundColor: '#00000000',
        webPreferences: {
          backgroundThrottling: false,
          contextIsolation: true,
          nodeIntegration: false
        }
      });
      win.loadURL('http://127.0.0.1:${port}/baker.html');
    });
    app.on('window-all-closed', () => app.quit());
  `;

  const tmpRunner = path.join(os.tmpdir(), `sn-bake-icons-runner-${process.pid}.cjs`);
  fs.writeFileSync(tmpRunner, runnerCode, 'utf8');

  let child = null;
  try {
    child = spawn(electronBinary, [tmpRunner], { stdio: 'inherit' });
    const childExitPromise = new Promise((_, rej) => {
      child.once('exit', (code) => rej(new Error(`Electron baker exited cleanly/early (${code}) before signaling /done`)));
    });

    const timeoutPromise = new Promise((_, rej) =>
      setTimeout(() => rej(new Error('3D icon bake timed out after 90s')), 90000)
    );

    const pngMap = await Promise.race([finishedPromise, childExitPromise, timeoutPromise]);

    // Remove obsolete single-layer .avif files so OUT_DIR only holds current 2-layer AVIFs
    const expectedFiles = new Set();
    for (const id of ICON_NAMES) {
      expectedFiles.add(`${id}-chassis.avif`);
      expectedFiles.add(`${id}-core.avif`);
    }
    for (const existing of fs.readdirSync(OUT_DIR)) {
      if (existing.endsWith('.avif') && !expectedFiles.has(existing)) {
        fs.unlinkSync(path.join(OUT_DIR, existing));
      }
    }

    fs.mkdirSync(OUT_DIR_128, { recursive: true });
    let totalBytes = 0;
    let total128Bytes = 0;
    for (const id of ICON_NAMES) {
      for (const layer of ['chassis', 'core']) {
        const key = `${id}-${layer}`;
        const rawPng = pngMap.get(key);
        if (!rawPng) throw new Error(`Missing rendered layer ${key}`);

        const avifBuf = await sharp(rawPng)
          .resize(512, 512, { kernel: sharp.kernel.lanczos3 })
          .toColorspace('srgb')
          .avif({
            quality: layer === 'chassis' ? 74 : 76,
            effort: 6,
            chromaSubsampling: '4:4:4',
            bitdepth: 10
          })
          .toBuffer();

        const outFile = path.join(OUT_DIR, `${key}.avif`);
        fs.writeFileSync(outFile, avifBuf);
        totalBytes += avifBuf.length;

        const avif128Buf = await sharp(rawPng)
          .resize(128, 128, { kernel: sharp.kernel.lanczos3 })
          .toColorspace('srgb')
          .avif({
            quality: layer === 'chassis' ? 72 : 74,
            effort: 4,
            chromaSubsampling: '4:4:4',
            bitdepth: 10
          })
          .toBuffer();

        const outFile128 = path.join(OUT_DIR_128, `${key}.avif`);
        fs.writeFileSync(outFile128, avif128Buf);
        total128Bytes += avif128Buf.length;
      }
      console.log(`[bake:icons3d] Baked ${id} (512 + 128 chassis + core)`);
    }

    console.log(`[bake:icons3d] Completed ${ICON_NAMES.length} 2-layer icons (${ICON_NAMES.length * 2} AVIFs). 512px: ${(totalBytes / 1024).toFixed(1)} KB, 128px UI tier: ${(total128Bytes / 1024).toFixed(1)} KB`);
  } finally {
    try { child?.kill(); } catch {}
    server.close();
    try { if (fs.existsSync(tmpRunner)) fs.unlinkSync(tmpRunner); } catch {}
  }
}

runBake().catch((err) => {
  console.error('[bake:icons3d] FAILED:', err);
  process.exit(1);
});
