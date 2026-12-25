/**
 * Full-Width Cinematic Studio Arena Environment for ActionStage3D
 * Eliminates pitch-black void framing by grounding every 3D rig on a machined
 * horological turntable pedestal with procedural radial contact shadow,
 * wide-span orbital telemetry rings, instanced volumetric data motes (1 draw call),
 * and a lock-on completion shockwave.
 */

import {
  AdditiveBlending,
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OctahedronGeometry,
  RGBAFormat,
  RingGeometry,
  TorusGeometry
} from 'three/webgpu';

const _dummy = new Object3D();
const _tmpColor = new Color();

/**
 * Pure deterministic stage backdrop CSS palette generator (works across all 18 dark & light themes).
 */
export function computeStageBackdropStyle(profile, isSettling = false) {
  const accent = profile?.coreColor || '#ff5500';
  const secondary = profile?.secondaryColor || '#22f3c4';
  const primaryGlow = isSettling ? secondary : accent;
  const edgeGlow = isSettling ? accent : secondary;
  const isLight = Boolean(profile?.isLight);

  return {
    background: isLight
      ? `radial-gradient(ellipse 68% 92% at 50% 56%, ${primaryGlow}24 0%, rgba(16, 22, 34, 0.94) 58%, rgba(9, 13, 22, 0.98) 100%), linear-gradient(120deg, ${edgeGlow}14 0%, transparent 40%, ${primaryGlow}14 100%)`
      : `radial-gradient(ellipse 68% 92% at 50% 56%, ${primaryGlow}2a 0%, rgba(8, 12, 20, 0.94) 56%, rgba(3, 5, 10, 0.98) 100%), linear-gradient(120deg, ${edgeGlow}16 0%, transparent 42%, ${primaryGlow}16 100%)`,
    borderColor: isSettling ? `${secondary}66` : `${accent}48`
  };
}

/**
 * Pure deterministic orbital coordinate helper for the instanced ambient energy stream.
 */
export function computeParticleOrbitPoint(idx, total, t, progress01, settle01, isSettling) {
  const safeTotal = Math.max(1, total);
  const seed = idx / safeTotal;
  const speed = isSettling ? 0.22 : (0.55 + progress01 * 0.65);
  const angle = seed * Math.PI * 2 + t * speed * (idx % 2 === 0 ? 1 : -0.82);

  // Wide elliptical sweep so particles fill the full ultrawide banner flanks cleanly
  const radiusX = isSettling
    ? 1.55 + (idx % 3) * 0.42
    : 1.25 + (idx % 5) * 0.56;
  const radiusZ = isSettling
    ? 0.72 + (idx % 3) * 0.22
    : 0.65 + (idx % 4) * 0.28;

  const x = Math.cos(angle) * radiusX;
  const z = Math.sin(angle) * radiusZ - 0.18;
  const bob = Math.sin(t * 2.1 + idx * 1.37) * (isSettling ? 0.08 * (1 - settle01 * 0.6) : 0.22);
  const y = -0.35 + ((idx % 7) / 6) * 1.05 + bob;
  const scale = isSettling
    ? Math.max(0.25, 0.95 - settle01 * 0.35)
    : 0.55 + ((idx * 17) % 10) * 0.065;

  return { x, y, z, scale, spin: angle * 1.4 };
}

/**
 * Procedural radial contact shadow DataTexture (zero DOM/canvas dependency).
 */
function createContactShadowTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const dist = Math.min(1, Math.hypot(dx, dy));
      const alpha = Math.pow(Math.max(0, 1 - dist), 2.15) * 0.68;
      const p = (y * size + x) * 4;
      data[p] = 2;
      data[p + 1] = 4;
      data[p + 2] = 9;
      data[p + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the grounded studio pedestal, wide-span holographic telemetry calipers,
 * 48 instanced floating data motes, and completion shockwave ring.
 */
export function buildStudioStageEnvironment(mat, { isSoftwareGl = false } = {}) {
  const root = new Group();
  const floorY = -0.84;
  const disposableExtras = [];

  // 1. Machined Obsidian/Titanium Pedestal Disc
  const deckGeo = new CylinderGeometry(2.15, 2.32, 0.08, 48);
  const deck = new Mesh(deckGeo, mat.stageFloor);
  deck.position.y = floorY - 0.04;
  root.add(deck);

  // Outer machined bevel bezel ring
  const outerBezelGeo = new TorusGeometry(2.18, 0.026, 12, 64);
  const outerBezel = new Mesh(outerBezelGeo, mat.trim);
  outerBezel.rotation.x = Math.PI / 2;
  outerBezel.position.y = floorY + 0.005;
  root.add(outerBezel);

  // Luminous inner energy ring embedded in the turntable
  const energyRingGeo = new TorusGeometry(1.52, 0.016, 10, 64);
  const energyRing = new Mesh(energyRingGeo, mat.corePrimary);
  energyRing.rotation.x = Math.PI / 2;
  energyRing.position.y = floorY + 0.012;
  root.add(energyRing);

  // 2. Soft Radial Contact Shadow Plane (offset >= 0.02 above deck to prevent Z-fighting)
  const shadowTex = createContactShadowTexture(64);
  const shadowMat = new MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72
  });
  disposableExtras.push(shadowTex, shadowMat);
  const shadowPlane = new Mesh(new CircleGeometry(1.48, 40), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = floorY + 0.022;
  root.add(shadowPlane);

  // 3. 36 Calibrated Horological Compass Ticks around the Pedestal (1 InstancedMesh draw call)
  const tickCount = 36;
  const tickGeo = new BoxGeometry(0.022, 0.012, 0.14);
  const tickInst = new InstancedMesh(tickGeo, mat.trim, tickCount);
  tickInst.frustumCulled = false;
  for (let i = 0; i < tickCount; i++) {
    const a = (i / tickCount) * Math.PI * 2;
    const isMajor = i % 3 === 0;
    const r = 1.88;
    _dummy.position.set(Math.cos(a) * r, floorY + 0.024, Math.sin(a) * r);
    _dummy.rotation.set(0, -a + Math.PI / 2, 0);
    _dummy.scale.set(isMajor ? 1.45 : 0.85, 1, isMajor ? 1.5 : 0.85);
    _dummy.updateMatrix();
    tickInst.setMatrixAt(i, _dummy.matrix);
  }
  tickInst.instanceMatrix.needsUpdate = true;
  root.add(tickInst);

  // 4. Wide-Span Orbital Telemetry Calipers (fills wide 16:4 stage flanks cleanly!)
  const orbitGroup = new Group();
  const wideArcA = new Mesh(new TorusGeometry(2.85, 0.012, 8, 72, Math.PI * 0.52), mat.holoRing);
  wideArcA.rotation.set(Math.PI * 0.44, 0.12, -Math.PI * 0.26);
  const wideArcB = new Mesh(new TorusGeometry(2.85, 0.012, 8, 72, Math.PI * 0.52), mat.holoRing);
  wideArcB.rotation.set(Math.PI * 0.44, 0.12, Math.PI * 0.74);

  const counterArc = new Mesh(new TorusGeometry(2.38, 0.009, 8, 64, Math.PI * 1.15), mat.energySecondaryBeam);
  counterArc.rotation.set(Math.PI * 0.52, -0.18, 0.4);
  orbitGroup.add(wideArcA, wideArcB, counterArc);
  orbitGroup.position.y = -0.12;
  root.add(orbitGroup);

  // Flanking precision telemetry wing pylons (anchors left & right wide composition without cluttering center)
  const wingGeo = new BoxGeometry(0.55, 0.018, 0.04);
  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      const bar = new Mesh(wingGeo, row === 1 ? mat.corePrimary : mat.holoRing);
      bar.position.set(side * (2.25 + row * 0.24), -0.42 + row * 0.26, -0.58 - row * 0.08);
      bar.scale.x = 1.0 - row * 0.22;
      root.add(bar);
    }
  }

  // 5. Instanced Volumetric Energy-Stream Motes (48 on GPU / 32 on software GL — 1 draw call)
  const moteCount = isSoftwareGl ? 32 : 48;
  const moteGeo = new OctahedronGeometry(0.036, 0);
  const moteMat = new MeshBasicMaterial({
    color: new Color(mat.profile.coreColor),
    transparent: true,
    opacity: 0.76,
    blending: AdditiveBlending,
    depthWrite: false
  });
  disposableExtras.push(moteMat);
  const motes = new InstancedMesh(moteGeo, moteMat, moteCount);
  motes.frustumCulled = false;
  root.add(motes);

  // 6. Lock-On Completion Radial Shockwave Ring
  const shockMat = new MeshBasicMaterial({
    color: new Color(mat.profile.secondaryColor),
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide
  });
  disposableExtras.push(shockMat);
  const shockRing = new Mesh(new RingGeometry(0.76, 0.96, 56), shockMat);
  shockRing.rotation.x = -Math.PI / 2;
  shockRing.position.y = floorY + 0.035;
  root.add(shockRing);

  const primaryCol = new Color(mat.profile.coreColor);
  const secondaryCol = new Color(mat.profile.secondaryColor);

  const update = (t, { progress01 = 0, settle01 = 0, isSettling = false } = {}, dt = 0.016) => {
    const safeDt = Math.min(0.05, Math.max(0.001, Number(dt) || 0.016));
    const rotRate = isSettling ? 0.14 * (1 - settle01 * 0.6) : (0.35 + progress01 * 0.28);
    orbitGroup.rotation.y += rotRate * safeDt;
    counterArc.rotation.z = -t * (isSettling ? 0.18 : 0.62);
    tickInst.rotation.y = t * (isSettling ? 0.04 : 0.16);

    // Smoothly tint energy motes from theme primary -> secondary on lock-on
    _tmpColor.copy(primaryCol).lerp(secondaryCol, isSettling ? settle01 : 0);
    moteMat.color.copy(_tmpColor);
    moteMat.opacity = isSettling ? Math.max(0.28, 0.78 - settle01 * 0.42) : 0.78;

    for (let i = 0; i < moteCount; i++) {
      const pt = computeParticleOrbitPoint(i, moteCount, t, progress01, settle01, isSettling);
      _dummy.position.set(pt.x, pt.y, pt.z);
      _dummy.rotation.set(pt.spin, pt.spin * 0.7, 0);
      _dummy.scale.setScalar(pt.scale);
      _dummy.updateMatrix();
      motes.setMatrixAt(i, _dummy.matrix);
    }
    motes.instanceMatrix.needsUpdate = true;

    // Expanding radial shockwave pulse during the 1.2s completion settle
    if (isSettling) {
      const s = 0.65 + settle01 * 2.55;
      shockRing.scale.setScalar(s);
      shockMat.opacity = Math.max(0, (1 - settle01) * 0.72);
      energyRing.material = mat.coreSecondary;
    } else {
      shockMat.opacity = 0;
      shockRing.scale.setScalar(0.65);
      energyRing.material = mat.corePrimary;
    }
  };

  return {
    root,
    update,
    dispose() {
      try { tickInst.dispose(); } catch {}
      try { motes.dispose(); } catch {}
      for (const item of disposableExtras) {
        try { item.dispose(); } catch {}
      }
    }
  };
}
