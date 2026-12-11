/**
 * 30 Reworked Industrial-Grade Concept A 3D Action Animations (Zero Duplicates)
 * Every category, subcategory, and executable action renders a multi-part
 * precision hardware choreography with high-contrast PBR materials,
 * volumetric energy curtains, instanced particle fields, and smooth kinematics.
 */

import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry
} from 'three/webgpu';
import {
  RoundedBoxGeometry,
  extrudeShape,
  makeGearShape,
  makeShieldShape,
  makeSpannerShape,
  makeStadiumLinkShape,
  makeArrowShape,
  makeDocumentShape,
  makeControllerBodyShape,
  makeKeyBowShape,
  makeSparkStarShape,
  buildNitroPod,
  createConceptPart
} from './primitives.mjs';

const _rigDummy = new Object3D();

function mbpsToNormalized(mbps) {
  const notches = [0, 10, 50, 100, 250, 500, 1000, 2500];
  const v = Math.max(0, Number(mbps) || 0);
  if (v <= 0) return 0;
  for (let i = 1; i < notches.length; i++) {
    if (v <= notches[i]) {
      const prev = notches[i - 1];
      return ((i - 1) + (v - prev) / (notches[i] - prev)) / (notches.length - 1);
    }
  }
  return 1;
}

/**
 * High-detail DDR5 Memory DIMM Module:
 * Dark fiberglass PCB + 24K gold edge contacts + chamfered brushed aluminum heatspreader
 * + ribbed cooling fins + individual matte silicon DRAM dies + addressable top light-bar.
 */
function createPrecisionDdr5Module(mat, idx = 0) {
  const g = new Group();
  const pcbMat = mat.pcbDark || mat.secondaryMetal;
  const goldMat = mat.goldContact || mat.trim;

  // Dark fiberglass PCB substrate
  const pcb = new Mesh(new RoundedBoxGeometry(1.72, 0.56, 0.042, 2, 0.008), pcbMat);
  g.add(pcb);

  // 24K Gold edge contact fingers along bottom notch
  for (let i = 0; i < 14; i++) {
    if (i === 7) continue; // DDR5 keying notch
    const pin = new Mesh(new BoxGeometry(0.058, 0.095, 0.048), goldMat);
    pin.position.set(-0.75 + i * 0.115, -0.25, 0);
    g.add(pin);
  }

  // Sculpted upper brushed-metal heatspreader armor
  const spreader = createConceptPart(new RoundedBoxGeometry(1.76, 0.34, 0.096, 3, 0.022), mat, 'secondary');
  spreader.position.y = 0.09;
  g.add(spreader);

  // Diagonal machined titanium heatspreader trim ribs
  for (let r = -2; r <= 2; r++) {
    const fin = createConceptPart(new RoundedBoxGeometry(0.14, 0.24, 0.112, 2, 0.012), mat, 'trim');
    fin.position.set(r * 0.30, 0.10, 0);
    fin.rotation.z = -0.18;
    g.add(fin);
  }

  // Exposed lower matte DRAM IC chips along front face
  for (let c = -3; c <= 3; c++) {
    const die = new Mesh(new RoundedBoxGeometry(0.15, 0.13, 0.068, 1, 0.008), mat.cavityDark || pcbMat);
    die.position.set(c * 0.215, -0.12, 0.01);
    g.add(die);
  }

  // Addressable top luminous light-bar diffuser (shifts from primary -> secondary when reclaimed)
  const lightBar = new Mesh(new RoundedBoxGeometry(1.66, 0.062, 0.078, 2, 0.018), mat.corePrimary);
  lightBar.position.y = 0.285;
  g.add(lightBar);

  g.userData = { lightBar, channelIdx: idx };
  return g;
}

/**
 * Precision Cyclonic Aerospace Impeller Rotor (used in Clean & Cleaner Hub)
 */
function createTurbineImpeller(mat, bladeCount = 8, radius = 0.64) {
  const rotor = new Group();
  const hub = createConceptPart(new CylinderGeometry(0.18, 0.22, 0.24, 24), mat, 'trim');
  const nose = createConceptPart(new ConeGeometry(0.16, 0.22, 24), mat, 'heroCore');
  nose.position.y = 0.20;
  rotor.add(hub, nose);

  const bladeGeo = new RoundedBoxGeometry(radius * 0.78, 0.04, 0.19, 2, 0.01);
  for (let i = 0; i < bladeCount; i++) {
    const a = (i / bladeCount) * Math.PI * 2;
    const holder = new Group();
    holder.rotation.y = a;
    const blade = createConceptPart(bladeGeo, mat, i % 2 === 0 ? 'trim' : 'secondary');
    blade.position.set(radius * 0.48, 0, 0);
    blade.rotation.x = 0.48;
    blade.rotation.z = -0.08;
    holder.add(blade);
    rotor.add(holder);
  }
  return rotor;
}

export function buildActionRig(animId, mat) {
  const root = new Group();
  let updateFn = () => {};
  const pcbMat = mat.pcbDark || mat.secondaryMetal;
  const goldMat = mat.goldContact || mat.trim;
  const beamMat = mat.energyBeam || mat.corePrimary;
  const beamSecMat = mat.energySecondaryBeam || mat.coreSecondary;

  switch (animId) {
    // 1. RAM_TRIM — Quad-Channel DDR5 Precision Array + Volumetric Laser Reclamation Gate
    case 'ram_trim': {
      const assembly = new Group();
      assembly.position.y = -0.08;
      root.add(assembly);

      // Anodized motherboard DIMM carrier bay
      const bayBase = new Mesh(new RoundedBoxGeometry(2.16, 0.12, 1.08, 4, 0.03), pcbMat);
      bayBase.position.y = -0.58;
      const bayBezel = createConceptPart(new RoundedBoxGeometry(2.22, 0.055, 1.14, 3, 0.02), mat, 'trim');
      bayBezel.position.y = -0.63;
      assembly.add(bayBase, bayBezel);

      // 4 DDR5 Channels mounted in precision DIMM sockets with side retention latches
      const dimms = [];
      const zOffsets = [-0.34, -0.115, 0.115, 0.34];
      for (let i = 0; i < 4; i++) {
        const z = zOffsets[i];
        const slot = new Mesh(new RoundedBoxGeometry(1.80, 0.09, 0.10, 2, 0.012), mat.cavityDark || pcbMat);
        slot.position.set(0, -0.49, z);
        assembly.add(slot);

        for (const sx of [-0.94, 0.94]) {
          const latch = createConceptPart(new RoundedBoxGeometry(0.075, 0.18, 0.09, 2, 0.015), mat, 'trim');
          latch.position.set(sx, -0.45, z);
          latch.rotation.z = sx < 0 ? 0.16 : -0.16;
          assembly.add(latch);
        }

        const dimm = createPrecisionDdr5Module(mat, i);
        dimm.position.set(0, -0.18, z);
        dimms.push(dimm);
        assembly.add(dimm);
      }

      // Twin-Pylon Volumetric Laser Reclamation Gantry sweeping along X across all 4 DIMMs
      const gantry = new Group();
      const gantryArch = createConceptPart(new RoundedBoxGeometry(0.085, 0.085, 1.18, 3, 0.02), mat, 'trim');
      gantryArch.position.y = 0.56;
      const emitterBar = new Mesh(new RoundedBoxGeometry(0.05, 0.05, 1.04, 2, 0.012), mat.corePrimary);
      emitterBar.position.y = 0.50;
      const laserCurtain = new Mesh(new PlaneGeometry(1.04, 0.92), beamMat);
      laserCurtain.rotation.y = Math.PI / 2;
      laserCurtain.position.y = 0.04;
      gantry.add(gantryArch, emitterBar, laserCurtain);

      for (const sz of [-0.56, 0.56]) {
        const pylon = createConceptPart(new RoundedBoxGeometry(0.11, 0.98, 0.09, 2, 0.02), mat, 'secondary');
        pylon.position.set(0, 0.08, sz);
        const railPod = createConceptPart(new RoundedBoxGeometry(0.16, 0.12, 0.12, 2, 0.02), mat, 'heroTrim');
        railPod.position.set(0, -0.44, sz);
        gantry.add(pylon, railPod);
      }
      assembly.add(gantry);

      // 24 Instanced Fragmented Memory Page Blocks floating above DIMMs, reclaimed on sweep
      const pageCount = 24;
      const pageGeo = new RoundedBoxGeometry(0.12, 0.095, 0.12, 2, 0.015);
      const pagesInst = new InstancedMesh(pageGeo, mat.corePrimary, pageCount);
      pagesInst.frustumCulled = false;
      const pageMeta = [];
      for (let i = 0; i < pageCount; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        pageMeta.push({
          baseX: -0.70 + col * 0.28,
          baseY: 0.25 + ((i * 7) % 3) * 0.06,
          baseZ: zOffsets[row],
          threshold: (col + 0.5) / 6
        });
      }
      assembly.add(pagesInst);

      // 16 Reclaimed Golden/Cyan Spark Motes rising when laser gate passes
      const sparkCount = 16;
      const sparkGeo = new OctahedronGeometry(0.045, 0);
      const sparksInst = new InstancedMesh(sparkGeo, mat.coreSecondary, sparkCount);
      sparksInst.frustumCulled = false;
      assembly.add(sparksInst);

      let smoothSweep = 0;
      updateFn = (t, { isSettling, settle01 }, dt = 0.016) => {
        const targetSweep = isSettling ? 1.0 : ((t * 0.44) % 1);
        if (targetSweep < smoothSweep - 0.5) smoothSweep = targetSweep;
        else smoothSweep += (targetSweep - smoothSweep) * Math.min(1, dt * 10);

        const gateX = -0.92 + smoothSweep * 1.84;
        gantry.position.x = gateX;
        laserCurtain.scale.y = isSettling ? Math.max(0.02, 1 - settle01 * 1.2) : (0.94 + Math.sin(t * 14) * 0.06);
        emitterBar.material = isSettling ? mat.coreSecondary : mat.corePrimary;

        // Update DIMM light bars sequentially as the reclamation beam passes
        dimms.forEach((d, idx) => {
          const cleared = isSettling || smoothSweep > 0.2 + idx * 0.18;
          d.userData.lightBar.material = cleared ? mat.coreSecondary : mat.corePrimary;
        });

        // Update 24 fragmented memory page blocks
        for (let i = 0; i < pageCount; i++) {
          const p = pageMeta[i];
          const passed = isSettling || smoothSweep > p.threshold;
          if (passed) {
            const dissolve = isSettling ? Math.min(1, 0.35 + settle01 * 1.1) : Math.min(1, (smoothSweep - p.threshold) * 3.4);
            const s = Math.max(0.001, 1 - dissolve);
            _rigDummy.position.set(p.baseX + dissolve * 0.14, p.baseY + dissolve * 0.46, p.baseZ);
            _rigDummy.rotation.set(dissolve * 2.4, dissolve * 3.1, dissolve * 1.8);
            _rigDummy.scale.setScalar(s);
          } else {
            _rigDummy.position.set(p.baseX, p.baseY + Math.sin(t * 3.6 + i) * 0.03, p.baseZ);
            _rigDummy.rotation.set(0, Math.sin(t * 1.5 + i) * 0.12, 0);
            _rigDummy.scale.setScalar(1);
          }
          _rigDummy.updateMatrix();
          pagesInst.setMatrixAt(i, _rigDummy.matrix);
        }
        pagesInst.instanceMatrix.needsUpdate = true;

        // Rising reclaimed energy sparks trailing behind the laser gate
        for (let i = 0; i < sparkCount; i++) {
          const phase = (t * 1.25 + i / sparkCount) % 1;
          const sx = isSettling
            ? Math.cos(i * 0.8 + t) * (0.4 + settle01 * 0.9)
            : gateX - 0.08 - phase * 0.42;
          const sy = 0.08 + phase * 0.72;
          const sz = Math.sin(i * 2.1 + t * 2.2) * 0.42;
          const sc = isSettling ? Math.max(0.01, (1 - settle01) * 0.9) : Math.sin(phase * Math.PI);
          _rigDummy.position.set(sx, sy, sz);
          _rigDummy.rotation.set(t * 3 + i, t * 2, 0);
          _rigDummy.scale.setScalar(Math.max(0.01, sc));
          _rigDummy.updateMatrix();
          sparksInst.setMatrixAt(i, _rigDummy.matrix);
        }
        sparksInst.instanceMatrix.needsUpdate = true;

        assembly.rotation.set(0.24, -0.34 + Math.sin(t * 0.45) * 0.14, 0);
      };
      break;
    }

    // 2. CLEAN — Machined Cyclonic Cryo-Purge Turbine & Helical Debris Vaporizer (Zero Cartoon Broom!)
    case 'clean': {
      const chamber = new Group();
      chamber.position.y = -0.06;
      root.add(chamber);

      // Lower machined stator housing + intake bevel ring
      const baseHousing = createConceptPart(new CylinderGeometry(0.92, 1.02, 0.26, 36), mat, 'secondary');
      baseHousing.position.y = -0.50;
      const upperBezel = createConceptPart(new TorusGeometry(0.88, 0.068, 16, 48), mat, 'trim');
      upperBezel.rotation.x = Math.PI / 2;
      upperBezel.position.y = -0.36;
      const coreWell = new Mesh(new CylinderGeometry(0.76, 0.76, 0.12, 36), mat.cavityDark || pcbMat);
      coreWell.position.y = -0.40;
      chamber.add(baseHousing, upperBezel, coreWell);

      // 6 Architectural outer stabilizing fins around turbine ring
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const fin = createConceptPart(new RoundedBoxGeometry(0.14, 0.34, 0.08, 2, 0.015), mat, 'trim');
        fin.position.set(Math.cos(a) * 0.96, -0.44, Math.sin(a) * 0.96);
        fin.rotation.y = -a;
        chamber.add(fin);
      }

      // High-speed 8-blade swept aerospace impeller
      const impeller = createTurbineImpeller(mat, 8, 0.74);
      impeller.position.y = -0.34;
      chamber.add(impeller);

      // Translucent volumetric plasma vortex funnel
      const vortexCone = new Mesh(new ConeGeometry(0.84, 1.15, 32, 1, true), beamMat);
      vortexCone.rotation.x = Math.PI;
      vortexCone.position.y = 0.24;
      const innerVortex = new Mesh(new ConeGeometry(0.46, 0.95, 24, 1, true), beamSecMat);
      innerVortex.rotation.x = Math.PI;
      innerVortex.position.y = 0.18;
      chamber.add(vortexCone, innerVortex);

      // Counter-rotating precision containment rings hovering above the turbine
      const ringA = createConceptPart(new TorusGeometry(0.76, 0.028, 12, 48), mat, 'heroTrim');
      ringA.rotation.x = Math.PI / 2;
      ringA.position.y = 0.14;
      const ringB = createConceptPart(new TorusGeometry(0.56, 0.022, 12, 48), mat, 'trim');
      ringB.rotation.x = Math.PI / 2;
      ringB.position.y = 0.44;
      chamber.add(ringA, ringB);

      // 24 Instanced Junk/Cache Shards spiraling inward down the vortex into annihilation
      const shardCount = 24;
      const shardGeo = new OctahedronGeometry(0.075, 0);
      const shardsInst = new InstancedMesh(shardGeo, mat.corePrimary, shardCount);
      shardsInst.frustumCulled = false;
      chamber.add(shardsInst);

      // Completion Purity Crystal Prism (emerges smoothly on settle)
      const purityPrism = createConceptPart(new OctahedronGeometry(0.32, 0), mat, 'heroTrim');
      purityPrism.position.y = 0.22;
      purityPrism.scale.setScalar(0.001);
      chamber.add(purityPrism);

      let spinAngle = 0;
      updateFn = (t, { progress01, settle01, isSettling }, dt = 0.016) => {
        const angularVel = isSettling ? Math.max(0.4, 7.5 * (1 - settle01 * 0.9)) : (5.8 + progress01 * 3.8);
        spinAngle += angularVel * dt;
        impeller.rotation.y = spinAngle;

        ringA.rotation.z = -t * (isSettling ? 0.3 : 1.6);
        ringA.rotation.x = Math.PI / 2 + Math.sin(t * 1.4) * (isSettling ? 0.03 : 0.14);
        ringB.rotation.z = t * (isSettling ? 0.25 : 2.1);
        ringB.rotation.y = Math.cos(t * 1.2) * (isSettling ? 0.03 : 0.16);

        const coneScale = isSettling ? Math.max(0.01, 1 - settle01 * 1.3) : (0.94 + Math.sin(t * 7) * 0.08);
        vortexCone.scale.set(coneScale, coneScale, coneScale);
        vortexCone.rotation.y = t * 2.2;
        innerVortex.scale.set(coneScale, coneScale, coneScale);
        innerVortex.rotation.y = -t * 3.4;

        // Helical Archimedes spiral debris stream
        for (let i = 0; i < shardCount; i++) {
          const p = (t * 0.72 + i / shardCount) % 1;
          const invP = 1 - p;
          const r = 1.38 * Math.pow(invP, 0.72);
          const theta = p * Math.PI * 5.2 + i * 1.1;
          const y = 0.68 - p * 1.02;
          const s = isSettling
            ? Math.max(0.001, (1 - settle01 * 1.4) * invP)
            : Math.min(1, p * 4) * Math.max(0.04, invP);
          _rigDummy.position.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
          _rigDummy.rotation.set(t * 4 + i, theta, p * 5);
          _rigDummy.scale.setScalar(s);
          _rigDummy.updateMatrix();
          shardsInst.setMatrixAt(i, _rigDummy.matrix);
        }
        shardsInst.instanceMatrix.needsUpdate = true;

        // Purity crystal emerges on lock-on settle
        const prismScale = isSettling ? (0.1 + settle01 * 0.92) : 0.001;
        purityPrism.scale.setScalar(prismScale);
        purityPrism.rotation.y = t * 1.5;
        purityPrism.position.y = 0.16 + Math.sin(t * 3) * 0.04;

        chamber.rotation.set(0.22, Math.sin(t * 0.4) * 0.18, 0);
      };
      break;
    }

    // 3. UNINSTALLER — Electromagnetic Containment Vault + Iris Aperture + Voxel Disintegrator
    case 'uninstaller': {
      const vault = new Group();
      vault.position.y = -0.08;
      root.add(vault);

      const bin = createConceptPart(new CylinderGeometry(0.68, 0.56, 0.74, 32), mat, 'secondary');
      bin.position.y = -0.34;
      const binHollow = new Mesh(new CylinderGeometry(0.56, 0.52, 0.08, 32), mat.cavityDark || pcbMat);
      binHollow.position.y = 0.02;
      const binRim = createConceptPart(new TorusGeometry(0.68, 0.055, 16, 44), mat, 'trim');
      binRim.rotation.x = Math.PI / 2;
      binRim.position.y = 0.02;
      vault.add(bin, binHollow, binRim);

      // 8 Machined exterior cooling ribs
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rib = createConceptPart(new RoundedBoxGeometry(0.055, 0.64, 0.07, 2, 0.012), mat, 'trim');
        rib.position.set(Math.cos(a) * 0.64, -0.34, Math.sin(a) * 0.64);
        rib.rotation.y = -a;
        vault.add(rib);
      }

      // 6 Articulated Iris-Aperture Petals
      const petals = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const pivot = new Group();
        pivot.position.set(Math.cos(a) * 0.64, 0.04, Math.sin(a) * 0.64);
        pivot.rotation.y = -a;
        const blade = createConceptPart(new RoundedBoxGeometry(0.46, 0.045, 0.34, 2, 0.012), mat, 'trim');
        blade.position.x = -0.22;
        pivot.add(blade);
        petals.push(pivot);
        vault.add(pivot);
      }

      // Levitating 3D Software Package Monolith + Laser Disintegration Curtain
      const appGroup = new Group();
      const appCore = createConceptPart(new RoundedBoxGeometry(0.48, 0.48, 0.48, 3, 0.05), mat, 'heroCore');
      const appCage = createConceptPart(new RoundedBoxGeometry(0.54, 0.54, 0.54, 2, 0.03), mat, 'glass');
      appGroup.add(appCore, appCage);
      appGroup.position.y = 0.56;

      const scanRingA = new Mesh(new TorusGeometry(0.52, 0.028, 12, 40), mat.coreSecondary);
      scanRingA.rotation.x = Math.PI / 2;
      const beamColumn = new Mesh(new CylinderGeometry(0.44, 0.54, 0.72, 28, 1, true), beamMat);
      beamColumn.position.y = 0.32;
      vault.add(appGroup, scanRingA, beamColumn);

      // 24 Instanced Disintegrating Voxel Cubes draining into containment chamber
      const voxelCount = 24;
      const voxelGeo = new BoxGeometry(0.085, 0.085, 0.085);
      const voxels = new InstancedMesh(voxelGeo, mat.corePrimary, voxelCount);
      voxels.frustumCulled = false;
      vault.add(voxels);

      const purgedStar = createConceptPart(extrudeShape(makeSparkStarShape(0.28, 0.08), { depth: 0.06 }), mat, 'heroTrim');
      purgedStar.position.set(0, 0.32, 0.12);
      vault.add(purgedStar);

      updateFn = (t, { settle01, isSettling }) => {
        const irisOpen = isSettling ? (1 - settle01) * 1.15 : 1.15;
        petals.forEach((p) => { p.rotation.z = -irisOpen; });

        if (isSettling) {
          appGroup.scale.setScalar(Math.max(0.001, 1 - settle01 * 1.6));
          appGroup.position.y = 0.56 - settle01 * 0.62;
          scanRingA.scale.setScalar(Math.max(0.001, 1 - settle01));
          beamColumn.scale.setScalar(Math.max(0.001, 1 - settle01 * 1.4));
          purgedStar.scale.setScalar(0.12 + settle01 * 0.96);
          purgedStar.rotation.z = settle01 * Math.PI * 0.5;
          for (let i = 0; i < voxelCount; i++) {
            _rigDummy.position.set(0, -0.1, 0);
            _rigDummy.scale.setScalar(0.001);
            _rigDummy.updateMatrix();
            voxels.setMatrixAt(i, _rigDummy.matrix);
          }
          voxels.instanceMatrix.needsUpdate = true;
        } else {
          purgedStar.scale.setScalar(0.001);
          const cycle = (t * 0.52) % 1;
          beamColumn.scale.set(1, 1, 1);
          scanRingA.position.y = 0.82 - cycle * 0.66;
          scanRingA.scale.setScalar(1.0 + Math.sin(t * 10) * 0.05);
          appGroup.scale.setScalar(Math.max(0.30, 1 - cycle * 0.68));
          appGroup.position.y = 0.56 - cycle * 0.24;
          appGroup.rotation.set(0.22 + Math.sin(t * 1.3) * 0.16, t * 0.9, 0.12);

          for (let i = 0; i < voxelCount; i++) {
            const p = (t * 0.95 + i / voxelCount) % 1;
            const a = i * 1.37 + p * 3.5;
            const r = 0.36 * (1 - p * 0.72);
            _rigDummy.position.set(Math.cos(a) * r, 0.56 - p * 0.72, Math.sin(a) * r);
            _rigDummy.rotation.set(t * 4, p * 6, i);
            _rigDummy.scale.setScalar(Math.max(0.04, 1 - p * 0.68));
            _rigDummy.updateMatrix();
            voxels.setMatrixAt(i, _rigDummy.matrix);
          }
          voxels.instanceMatrix.needsUpdate = true;
        }
        vault.rotation.set(0.24, -0.26 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 4. GAMING — Sculpted Aerospace Controller + Twin Machined Plasma Afterburners & Shockwave Diamonds
    case 'gaming': {
      const ctrlGroup = new Group();
      const ctrlBody = createConceptPart(
        extrudeShape(makeControllerBodyShape(), { depth: 0.30, bevelThickness: 0.055, bevelSize: 0.045 }),
        mat,
        'secondary'
      );
      const centerPlate = new Mesh(new RoundedBoxGeometry(0.54, 0.34, 0.33, 3, 0.03), pcbMat);
      centerPlate.position.set(0, 0.10, 0.02);
      const dpadH = createConceptPart(new RoundedBoxGeometry(0.28, 0.09, 0.12, 2, 0.02), mat, 'trim');
      dpadH.position.set(-0.50, 0.06, 0.19);
      const dpadV = createConceptPart(new RoundedBoxGeometry(0.09, 0.28, 0.12, 2, 0.02), mat, 'trim');
      dpadV.position.set(-0.50, 0.06, 0.19);
      ctrlGroup.add(ctrlBody, centerPlate, dpadH, dpadV);

      for (const [tx, ty] of [[-0.22, -0.14], [0.24, -0.14]]) {
        const s = createConceptPart(new CylinderGeometry(0.12, 0.09, 0.15, 20), mat, 'trim');
        s.rotation.x = Math.PI / 2;
        s.position.set(tx, ty, 0.20);
        const capRing = new Mesh(new TorusGeometry(0.105, 0.016, 10, 24), mat.corePrimary);
        capRing.position.set(tx, ty, 0.28);
        ctrlGroup.add(s, capRing);
      }
      for (const [bx, by, role] of [
        [0.52, 0.15, 'heroCore'],
        [0.64, 0.03, 'heroTrim'],
        [0.52, -0.09, 'heroTrim'],
        [0.40, 0.03, 'heroCore']
      ]) {
        const b = createConceptPart(new SphereGeometry(0.058, 14, 12), mat, role);
        b.position.set(bx, by, 0.20);
        ctrlGroup.add(b);
      }

      const pods = [];
      const shockRings = [];
      for (const sx of [-0.46, 0.46]) {
        const pod = buildNitroPod(mat, sx < 0);
        pod.position.set(sx, 0.34, -0.18);
        pod.rotation.set(0.28, sx > 0 ? -0.18 : 0.18, 0);
        pods.push(pod);

        const auraCone = new Mesh(new ConeGeometry(0.26, 0.88, 20, 1, true), beamMat);
        auraCone.rotation.x = -Math.PI / 2;
        auraCone.position.z = -0.68;
        pod.add(auraCone);

        const ring = createConceptPart(new TorusGeometry(0.20, 0.026, 12, 32), mat, 'heroTrim');
        pod.add(ring);
        shockRings.push(ring);
        ctrlGroup.add(pod);
      }

      root.add(ctrlGroup);

      updateFn = (t, { progress01, settle01, isSettling }) => {
        const boost = isSettling ? 0.55 + settle01 * 0.18 : 0.95 + progress01 * 0.52 + Math.sin(t * 16) * 0.18;
        pods.forEach((pod, idx) => {
          const w = 1.0 + Math.sin(t * 22 + idx) * 0.14;
          pod.userData.outerFlame.scale.set(w, boost, w);
          pod.userData.innerCore.scale.set(1.0, boost * 0.92, 1.0);
        });
        shockRings.forEach((r, idx) => {
          const p = isSettling ? 0.24 : ((t * 2.4 + idx * 0.5) % 1);
          r.position.set(0, 0, -0.44 - p * 0.62);
          r.scale.setScalar(0.72 + p * 0.92);
        });
        ctrlGroup.rotation.set(
          0.26 + Math.sin(t * 3.0) * 0.06,
          -0.42 + Math.sin(t * 1.4) * 0.16,
          0.06 + Math.sin(t * 2.5) * 0.05
        );
      };
      break;
    }

    // 5. DISM — 4-Core Isometric Titanium OS Matrix + Planetary Calibration Gimbal
    case 'dism': {
      const backingFrame = new Mesh(new RoundedBoxGeometry(1.56, 1.56, 0.12, 4, 0.05), pcbMat);
      backingFrame.position.z = -0.14;
      const gimbalRing = createConceptPart(new TorusGeometry(1.02, 0.032, 14, 56), mat, 'trim');
      gimbalRing.position.z = -0.02;
      const gearA = createConceptPart(extrudeShape(makeGearShape(0.68, 0.34, 14, 0.10), { depth: 0.12 }), mat, 'trim');
      gearA.position.set(0.52, -0.36, -0.26);
      const gearB = createConceptPart(extrudeShape(makeGearShape(0.42, 0.18, 10, 0.09), { depth: 0.12 }), mat, 'secondary');
      gearB.position.set(-0.56, 0.42, -0.26);
      root.add(backingFrame, gimbalRing, gearA, gearB);

      const panes = [];
      const bloatSlivers = [];
      const coords = [[-0.36, 0.36], [0.36, 0.36], [-0.36, -0.36], [0.36, -0.36]];
      coords.forEach(([x, y], idx) => {
        const pane = createConceptPart(
          new RoundedBoxGeometry(0.58, 0.58, 0.18, 4, 0.045),
          mat,
          idx === 1 || idx === 2 ? 'heroTrim' : 'trim'
        );
        const capGlass = new Mesh(new RoundedBoxGeometry(0.52, 0.52, 0.04, 2, 0.015), mat.glass);
        capGlass.position.z = 0.11;
        pane.add(capGlass);
        pane.userData = { bx: x, by: y };
        panes.push(pane);

        const sliver = createConceptPart(new OctahedronGeometry(0.14, 0), mat, 'heroCore');
        sliver.userData = { bx: x * 1.75, by: y * 1.75, idx };
        bloatSlivers.push(sliver);
        root.add(pane, sliver);
      });

      const scanBeam = new Mesh(new PlaneGeometry(1.65, 0.14), beamMat);
      scanBeam.position.z = 0.24;
      root.add(scanBeam);

      updateFn = (t, { progress01, settle01, isSettling }) => {
        const spd = isSettling ? 0.3 : 1.5;
        gearA.rotation.z = t * spd;
        gearB.rotation.z = -t * spd * 1.4;
        gimbalRing.rotation.y = Math.sin(t * 0.7) * 0.28;
        scanBeam.position.y = isSettling ? 0 : Math.sin(t * 3.0) * 0.62;
        scanBeam.scale.y = isSettling ? Math.max(0.01, 1 - settle01 * 1.5) : 1.0;

        const gap = isSettling ? 0.88 : 1.10 - progress01 * 0.16 + Math.sin(t * 2.8) * 0.06;
        panes.forEach((p) => {
          p.position.set(p.userData.bx * gap, p.userData.by * gap, 0.08);
        });
        bloatSlivers.forEach((s) => {
          if (isSettling) {
            const v = Math.max(0.001, 1 - settle01 * 1.5);
            s.scale.setScalar(v);
            s.position.set(s.userData.bx * (1 + settle01 * 0.65), s.userData.by * (1 + settle01 * 0.65), 0.24);
          } else {
            const p = (t * 0.65 + s.userData.idx * 0.25) % 1;
            s.position.set(s.userData.bx * (0.85 + p * 0.68), s.userData.by * (0.85 + p * 0.68), p * 0.38);
            s.scale.setScalar(1 - p * 0.82);
            s.rotation.set(t * 2.4, t * 3.2, 0);
          }
        });
        root.rotation.set(0.18, 0.26 + Math.sin(t * 0.5) * 0.14, 0);
      };
      break;
    }

    // 6. BROWSER — Holographic Optical Viewport + Twin-Rail Laser Tracker Purifier
    case 'browser': {
      const frame = new Mesh(new RoundedBoxGeometry(1.94, 1.32, 0.14, 4, 0.05), pcbMat);
      const bezelTop = createConceptPart(new RoundedBoxGeometry(1.98, 0.24, 0.20, 3, 0.035), mat, 'trim');
      bezelTop.position.y = 0.54;
      const glassPane = new Mesh(new RoundedBoxGeometry(1.78, 0.94, 0.04, 2, 0.015), mat.glass);
      glassPane.position.set(0, -0.09, 0.09);

      // Three browser window telemetry dots in top-left title bar
      for (let i = 0; i < 3; i++) {
        const dot = createConceptPart(new SphereGeometry(0.042, 12, 10), mat, i === 0 ? 'heroCore' : 'heroTrim');
        dot.position.set(-0.78 + i * 0.14, 0.54, 0.11);
        root.add(dot);
      }

      // Precision laser scanner bar + additive sweep curtain
      const scannerGroup = new Group();
      const scannerRod = new Mesh(new RoundedBoxGeometry(0.065, 0.98, 0.12, 2, 0.015), mat.coreSecondary);
      const scannerCurtain = new Mesh(new PlaneGeometry(0.24, 0.96), beamMat);
      scannerCurtain.position.x = -0.10;
      scannerGroup.add(scannerRod, scannerCurtain);
      scannerGroup.position.set(0, -0.09, 0.18);
      root.add(frame, bezelTop, glassPane, scannerGroup);

      // 9 Hexagonal Cookie/Tracker Prisms vaporized as optical laser sweeps
      const trackers = [];
      const trackerGeo = new CylinderGeometry(0.13, 0.13, 0.065, 6);
      for (let i = 0; i < 9; i++) {
        const c = createConceptPart(trackerGeo, mat, i % 3 === 0 ? 'heroCore' : 'heroTrim');
        c.rotation.x = Math.PI / 2;
        c.userData = { cx: -0.64 + (i % 3) * 0.64, cy: 0.20 - Math.floor(i / 3) * 0.30 };
        trackers.push(c);
        root.add(c);
      }

      updateFn = (t, { settle01, isSettling }) => {
        const sx = isSettling ? 0.86 : Math.sin(t * 2.4) * 0.82;
        scannerGroup.position.x = sx;
        scannerCurtain.scale.x = isSettling ? Math.max(0.01, 1 - settle01 * 1.4) : 1.0;
        trackers.forEach((c, idx) => {
          if (isSettling) {
            c.scale.setScalar(Math.max(0.001, 1 - settle01 * 1.5));
          } else {
            const dist = Math.abs(sx - c.userData.cx);
            const dissolve = dist < 0.28 ? 0.16 : 1.0;
            c.position.set(c.userData.cx, c.userData.cy + Math.sin(t * 3 + idx) * 0.02, 0.15);
            c.rotation.z = t * 1.8 + idx;
            c.scale.setScalar(dissolve);
          }
        });
        root.rotation.set(0.16, -0.22 + Math.sin(t * 0.5) * 0.14, 0);
      };
      break;
    }

    // 7. SPEEDTEST — Machined 270-Deg Horological Fiber Chronograph + Bidirectional Telemetry Rails
    case 'speedtest': {
      const bezel = createConceptPart(new TorusGeometry(0.96, 0.11, 22, 64), mat, 'trim');
      const dialFace = new Mesh(new CylinderGeometry(0.90, 0.90, 0.12, 48), pcbMat);
      dialFace.rotation.x = Math.PI / 2;
      dialFace.position.z = -0.06;
      const arc = new Mesh(new TorusGeometry(0.76, 0.042, 14, 56, Math.PI * 1.48), mat.coreSecondary);
      arc.rotation.z = Math.PI * 0.76;
      arc.position.z = 0.07;
      const glassCover = new Mesh(new CylinderGeometry(0.88, 0.88, 0.03, 44), mat.glass);
      glassCover.rotation.x = Math.PI / 2;
      glassCover.position.z = 0.18;
      root.add(bezel, dialFace, arc, glassCover);

      for (let i = 0; i <= 16; i++) {
        const a = Math.PI * 1.25 - (i / 16) * Math.PI * 1.5;
        const isMajor = i % 2 === 0;
        const tick = createConceptPart(
          new RoundedBoxGeometry(isMajor ? 0.042 : 0.024, isMajor ? 0.14 : 0.08, 0.04, 1, 0.008),
          mat,
          i >= 12 ? 'heroCore' : 'trim'
        );
        tick.position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.09);
        tick.rotation.z = a - Math.PI / 2;
        root.add(tick);
      }

      const needlePivot = new Group();
      const needle = new Mesh(new ConeGeometry(0.065, 0.76, 14), mat.corePrimary);
      needle.position.set(0, 0.28, 0.13);
      const counterWeight = createConceptPart(new RoundedBoxGeometry(0.07, 0.20, 0.05, 2, 0.01), mat, 'trim');
      counterWeight.position.set(0, -0.14, 0.13);
      needlePivot.add(needle, counterWeight);
      const hub = createConceptPart(new SphereGeometry(0.14, 20, 16), mat, 'trim');
      hub.position.z = 0.14;

      const arrowDown = createConceptPart(extrudeShape(makeArrowShape(0.28, 0.32), { depth: 0.07 }), mat, 'heroTrim');
      arrowDown.rotation.z = Math.PI;
      arrowDown.position.set(-0.24, -0.52, 0.14);
      const arrowUp = createConceptPart(extrudeShape(makeArrowShape(0.28, 0.32), { depth: 0.07 }), mat, 'heroCore');
      arrowUp.position.set(0.24, -0.52, 0.14);
      root.add(needlePivot, hub, arrowDown, arrowUp);

      updateFn = (t, { speedMbps, stage, settle01, isSettling }, dt = 0.016) => {
        const simSpeed = speedMbps > 0 ? speedMbps : (520 + Math.sin(t * 2.4) * 410);
        const norm = isSettling ? (1 - settle01) * 0.16 : mbpsToNormalized(simSpeed);
        const targetAngle = (135 - norm * 270) * (Math.PI / 180);
        needlePivot.rotation.z += (targetAngle - needlePivot.rotation.z) * Math.min(1, dt * 10);
        const isUp = stage === 'upload';
        arrowDown.scale.setScalar(!isUp && !isSettling ? 1.18 + Math.sin(t * 8) * 0.1 : 0.84);
        arrowUp.scale.setScalar(isUp && !isSettling ? 1.18 + Math.sin(t * 8) * 0.1 : 0.84);
        root.rotation.set(0.16, Math.sin(t * 0.45) * 0.16, 0);
      };
      break;
    }

    // 8. DNS — Geodesic Crystal Earth Core + Tri-Meridian Relays + Armored DoH Cipher Shield
    case 'dns': {
      const globe = new Mesh(new SphereGeometry(0.66, 32, 24), mat.glass);
      const globeCore = new Mesh(new SphereGeometry(0.50, 24, 18), pcbMat);
      const eq = new Mesh(new TorusGeometry(0.72, 0.032, 12, 48), mat.coreSecondary);
      eq.rotation.x = Math.PI / 2;
      const m1 = createConceptPart(new TorusGeometry(0.76, 0.028, 12, 48), mat, 'trim');
      const m2 = createConceptPart(new TorusGeometry(0.84, 0.022, 12, 48), mat, 'heroTrim');
      m2.rotation.set(0.65, 0.4, 0);

      const shield = createConceptPart(extrudeShape(makeShieldShape(0.58), { depth: 0.14 }), mat, 'heroCore');
      const shieldFrame = createConceptPart(extrudeShape(makeShieldShape(0.64), { depth: 0.08 }), mat, 'trim');
      shieldFrame.position.z = -0.05;
      const shieldGroup = new Group();
      shieldGroup.add(shield, shieldFrame);

      const shackle = createConceptPart(new TorusGeometry(0.22, 0.055, 14, 28, Math.PI), mat, 'trim');
      const auraHalo = new Mesh(new TorusGeometry(0.92, 0.04, 12, 48), beamSecMat);
      auraHalo.rotation.x = Math.PI / 2;
      root.add(globe, globeCore, eq, m1, m2, shieldGroup, shackle, auraHalo);

      let snap = 0;
      updateFn = (t, { settle01, isSettling, outcomeCode }, dt = 0.016) => {
        const shouldSnap = isSettling || outcomeCode === 'SECURE_DOH_VERIFIED';
        snap = shouldSnap
          ? (isSettling ? Math.max(snap, Math.min(1, settle01 * 1.25)) : Math.min(1, snap + dt * 2.8))
          : Math.max(0, snap - dt * 2.5);

        m1.rotation.y = t * (shouldSnap ? 0.25 : 1.45);
        m2.rotation.z = -t * (shouldSnap ? 0.2 : 1.1);
        auraHalo.scale.setScalar(0.95 + Math.sin(t * 4) * 0.08);
        shieldGroup.position.set(0, -0.04, 0.84 - snap * 0.34);
        shackle.position.set(0, 0.54 - snap * 0.16, 0.84 - snap * 0.34);
        root.rotation.set(0.18, -0.20 + Math.sin(t * 0.45) * 0.14, 0);
      };
      break;
    }

    // 9. NETWORK (5-Step Stack Repair) — Forged Precision Wrench Ratcheting 5 Illuminated TCP/IP Layers
    case 'network': {
      const spine = new Mesh(new RoundedBoxGeometry(0.24, 1.38, 0.22, 3, 0.03), pcbMat);
      spine.position.z = -0.24;
      root.add(spine);

      const bars = [];
      for (let i = -2; i <= 2; i++) {
        const bar = createConceptPart(new RoundedBoxGeometry(1.52, 0.14, 0.26, 3, 0.03), mat, i % 2 === 0 ? 'heroTrim' : 'heroCore');
        bar.position.set(0, i * 0.26, -0.10);
        bars.push(bar);
        root.add(bar);
      }

      const spanner = createConceptPart(extrudeShape(makeSpannerShape(), { depth: 0.14 }), mat, 'trim');
      spanner.position.set(0, 0, 0.26);
      root.add(spanner);

      updateFn = (t, { isSettling }) => {
        const activeRow = Math.floor(((t * 1.8) % 5));
        bars.forEach((b, idx) => {
          const pulse = isSettling ? 1.0 : (idx <= activeRow ? 1.08 : 0.86);
          b.scale.set(pulse, 1, 1);
        });
        spanner.rotation.z = isSettling ? -0.45 : -0.45 + Math.sin(t * 5.2) * 0.35;
        spanner.position.y = isSettling ? 0 : Math.sin(t * 1.6) * 0.34;
        root.rotation.set(0.18, -0.24 + Math.sin(t * 0.5) * 0.12, 0);
      };
      break;
    }

    // 10. WINGET — Armored Package Vault Lifting Upgrade Beacon & Cryptographic Seal
    case 'winget': {
      const crate = createConceptPart(new RoundedBoxGeometry(1.16, 0.84, 0.96, 4, 0.05), mat, 'secondary');
      crate.position.y = -0.30;
      const crateInner = new Mesh(new RoundedBoxGeometry(0.96, 0.08, 0.78, 1, 0.01), mat.cavityDark || pcbMat);
      crateInner.position.y = 0.10;
      const flapL = createConceptPart(new RoundedBoxGeometry(0.48, 0.06, 0.88, 2, 0.015), mat, 'trim');
      flapL.position.set(-0.70, 0.20, 0);
      const flapR = createConceptPart(new RoundedBoxGeometry(0.48, 0.06, 0.88, 2, 0.015), mat, 'trim');
      flapR.position.set(0.70, 0.20, 0);

      const arrow = createConceptPart(extrudeShape(makeArrowShape(0.62, 0.76), { depth: 0.15 }), mat, 'heroCore');
      const liftBeam = new Mesh(new CylinderGeometry(0.42, 0.50, 0.86, 24, 1, true), beamMat);
      liftBeam.position.y = 0.34;
      const sealStar = createConceptPart(extrudeShape(makeSparkStarShape(0.26, 0.075), { depth: 0.06 }), mat, 'heroTrim');
      root.add(crate, crateInner, flapL, flapR, arrow, liftBeam, sealStar);

      updateFn = (t, { isSettling, settle01 }) => {
        const lift = isSettling ? 0.46 : 0.14 + (Math.sin(t * 2.8) * 0.5 + 0.5) * 0.34;
        arrow.position.set(0, lift, 0.08);
        liftBeam.scale.setScalar(isSettling ? Math.max(0.01, 1 - settle01 * 1.4) : 1.0);
        sealStar.position.set(0.58, 0.44, 0.24);
        sealStar.scale.setScalar(isSettling ? 1.15 : 0.65 + Math.sin(t * 4) * 0.12);
        flapL.rotation.z = isSettling ? -0.15 : -0.52;
        flapR.rotation.z = isSettling ? 0.15 : 0.52;
        root.rotation.set(0.22, -0.30 + Math.sin(t * 0.5) * 0.12, 0);
      };
      break;
    }

    // 11. CHECKPOINT — Horological Chrono-Rewind Seal & Sapphire Snapshot Disc
    case 'checkpoint': {
      const clockDisc = new Mesh(new CylinderGeometry(0.58, 0.58, 0.16, 36), pcbMat);
      clockDisc.rotation.x = Math.PI / 2;
      const rim = createConceptPart(new TorusGeometry(0.60, 0.045, 14, 44), mat, 'trim');
      const handH = createConceptPart(new RoundedBoxGeometry(0.07, 0.28, 0.06, 2, 0.015), mat, 'trim');
      handH.position.set(0, 0.10, 0.11);
      const handM = new Mesh(new RoundedBoxGeometry(0.055, 0.25, 0.06, 2, 0.015), mat.coreSecondary);
      handM.position.set(0.11, 0, 0.12);
      handM.rotation.z = -Math.PI / 2;

      const startA = -Math.PI * 0.62;
      const sweepA = Math.PI * 1.50;
      const endA = startA + sweepA;
      const rewindGroup = new Group();
      const rewindArc = new Mesh(new TorusGeometry(0.86, 0.082, 18, 48, sweepA), mat.corePrimary);
      rewindArc.rotation.z = startA;
      const tip = new Mesh(new ConeGeometry(0.21, 0.34, 16), mat.corePrimary);
      tip.position.set(Math.cos(endA) * 0.86, Math.sin(endA) * 0.86, 0);
      tip.rotation.z = endA;
      rewindGroup.add(rewindArc, tip);

      const snapshotPlate = new Mesh(new CylinderGeometry(0.58, 0.58, 0.05, 36), mat.glass);
      snapshotPlate.rotation.x = Math.PI / 2;
      root.add(clockDisc, rim, handH, handM, rewindGroup, snapshotPlate);

      updateFn = (t, { isSettling }) => {
        rewindGroup.rotation.z = isSettling ? 0 : t * 1.65;
        snapshotPlate.position.z = isSettling ? 0.18 : 0.18 + Math.sin(t * 3.0) * 0.22;
        root.rotation.set(0.18, -0.24 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 12. COCKPIT TELEMETRY — Dual Machined Analog Dials + Live Oscilloscope Waveform
    case 'cockpit_telemetry': {
      const body = new Mesh(new RoundedBoxGeometry(1.86, 1.18, 0.24, 5, 0.07), pcbMat);
      const frame = createConceptPart(new RoundedBoxGeometry(1.94, 1.26, 0.16, 4, 0.06), mat, 'trim');
      frame.position.z = -0.05;
      const ringL = createConceptPart(new TorusGeometry(0.32, 0.036, 12, 36), mat, 'trim');
      ringL.position.set(-0.46, 0.14, 0.14);
      const ringR = createConceptPart(new TorusGeometry(0.32, 0.036, 12, 36), mat, 'trim');
      ringR.position.set(0.46, 0.14, 0.14);
      const needleL = new Mesh(new ConeGeometry(0.038, 0.28, 10), mat.corePrimary);
      needleL.position.set(-0.46, 0.14, 0.18);
      const needleR = new Mesh(new ConeGeometry(0.038, 0.28, 10), mat.coreSecondary);
      needleR.position.set(0.46, 0.14, 0.18);

      const ekgBars = [];
      for (let i = 0; i < 9; i++) {
        const b = new Mesh(new RoundedBoxGeometry(0.10, 0.16, 0.06, 2, 0.015), i % 2 === 0 ? mat.corePrimary : mat.coreSecondary);
        b.position.set(-0.64 + i * 0.16, -0.32, 0.16);
        ekgBars.push(b);
        root.add(b);
      }
      root.add(body, frame, ringL, ringR, needleL, needleR);
      updateFn = (t, { isSettling }) => {
        needleL.rotation.z = isSettling ? -0.5 : Math.sin(t * 3.5) * 0.9;
        needleR.rotation.z = isSettling ? -0.4 : Math.cos(t * 2.8) * 0.9;
        ekgBars.forEach((b, idx) => {
          b.scale.y = isSettling ? 0.65 : (0.45 + Math.abs(Math.sin(t * 6.5 - idx * 0.55)) * 1.45);
        });
        root.rotation.set(0.16, -0.22 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 13. CLEANER HUB — Dual Counter-Rotating Cryo-Filter Impeller inside Sapphire Cylinder
    case 'cleaner_vortex_hub': {
      const cylinder = new Mesh(new CylinderGeometry(0.76, 0.76, 1.12, 36, 1, true), mat.glass);
      const capTop = createConceptPart(new TorusGeometry(0.78, 0.065, 16, 48), mat, 'trim');
      capTop.rotation.x = Math.PI / 2;
      capTop.position.y = 0.56;
      const capBot = createConceptPart(new TorusGeometry(0.78, 0.065, 16, 48), mat, 'trim');
      capBot.rotation.x = Math.PI / 2;
      capBot.position.y = -0.56;
      const rotorA = createTurbineImpeller(mat, 6, 0.58);
      rotorA.position.y = -0.18;
      const rotorB = createTurbineImpeller(mat, 6, 0.48);
      rotorB.position.y = 0.20;
      const plasmaCore = new Mesh(new CylinderGeometry(0.24, 0.24, 1.04, 24, 1, true), beamMat);
      root.add(cylinder, capTop, capBot, rotorA, rotorB, plasmaCore);

      updateFn = (t, { isSettling }) => {
        const spd = isSettling ? 0.8 : 4.8;
        rotorA.rotation.y = t * spd;
        rotorB.rotation.y = -t * spd * 1.3;
        plasmaCore.scale.x = isSettling ? 0.6 : 0.9 + Math.sin(t * 6) * 0.14;
        plasmaCore.scale.z = plasmaCore.scale.x;
        root.rotation.set(0.22, -0.24 + Math.sin(t * 0.45) * 0.14, 0);
      };
      break;
    }

    // 14. STORAGE ARRAY — Precision NVMe / Platter Drive Assembly + Optical Laser Actuator Arm
    case 'storage_array': {
      const chassis = new Mesh(new RoundedBoxGeometry(1.36, 1.54, 0.24, 4, 0.06), pcbMat);
      const bezel = createConceptPart(new RoundedBoxGeometry(1.42, 1.60, 0.16, 4, 0.06), mat, 'secondary');
      bezel.position.z = -0.05;
      const platter = createConceptPart(new CylinderGeometry(0.52, 0.52, 0.06, 44), mat, 'trim');
      platter.rotation.x = Math.PI / 2;
      platter.position.set(0, 0.16, 0.16);
      const spindle = new Mesh(new CylinderGeometry(0.14, 0.14, 0.09, 24), goldMat);
      spindle.rotation.x = Math.PI / 2;
      spindle.position.set(0, 0.16, 0.18);
      const scanArc = new Mesh(new TorusGeometry(0.42, 0.02, 10, 40, Math.PI * 1.1), mat.corePrimary);
      scanArc.position.set(0, 0.16, 0.21);

      const armPivot = new Group();
      armPivot.position.set(0.42, -0.44, 0.22);
      const arm = createConceptPart(new RoundedBoxGeometry(0.62, 0.075, 0.07, 2, 0.015), mat, 'heroCore');
      arm.position.set(-0.24, 0.16, 0);
      arm.rotation.z = -0.55;
      armPivot.add(arm);

      root.add(chassis, bezel, platter, spindle, scanArc, armPivot);
      updateFn = (t, { isSettling }) => {
        platter.rotation.y = t * (isSettling ? 0.6 : 4.2);
        scanArc.rotation.z = -t * (isSettling ? 0.4 : 3.2);
        armPivot.rotation.z = isSettling ? 0.12 : Math.sin(t * 5.2) * 0.28;
        root.rotation.set(0.18, -0.26 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 15. LARGE FILES SHRED — Oversized Data Monolith + Precision Optical Laser Slicer
    case 'largefiles_shred': {
      const doc = createConceptPart(extrudeShape(makeDocumentShape(1.02, 1.32, 0.28), { depth: 0.24 }), mat, 'secondary');
      const mag = createConceptPart(new TorusGeometry(0.42, 0.06, 16, 36), mat, 'heroTrim');
      const slicer = new Mesh(new RoundedBoxGeometry(1.48, 0.05, 0.36, 2, 0.01), mat.corePrimary);
      const sliceBeam = new Mesh(new PlaneGeometry(1.56, 0.24), beamMat);
      slicer.add(sliceBeam);
      root.add(doc, mag, slicer);
      updateFn = (t, { settle01, isSettling }) => {
        mag.position.set(Math.sin(t * 2.2) * 0.35, Math.cos(t * 1.8) * 0.35, 0.28);
        slicer.position.y = isSettling ? -0.68 : Math.sin(t * 3.4) * 0.58;
        doc.scale.setScalar(isSettling ? Math.max(0.28, 1 - settle01 * 0.72) : 1.0);
        root.rotation.set(0.16, -0.24 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 16. DUPLICATES DEDUPE — Twin SHA-256 Matching Data Slabs + Convergence Hash Beam
    case 'duplicates_dedupe': {
      const docGeo = extrudeShape(makeDocumentShape(0.84, 1.12, 0.22), { depth: 0.14 });
      const docL = createConceptPart(docGeo, mat, 'trim');
      const docR = createConceptPart(docGeo, mat, 'heroTrim');
      const eq = new Mesh(new RoundedBoxGeometry(0.76, 0.09, 0.10, 2, 0.02), mat.corePrimary);
      const beam = new Mesh(new CylinderGeometry(0.14, 0.14, 0.92, 18, 1, true), beamMat);
      beam.rotation.z = Math.PI / 2;
      root.add(docL, docR, eq, beam);
      updateFn = (t, { settle01, isSettling }) => {
        const sep = isSettling ? (1 - settle01) * 0.46 : 0.46 + Math.sin(t * 2.4) * 0.14;
        docL.position.set(-sep, 0, -0.06);
        docR.position.set(sep, 0, 0.08);
        docR.scale.setScalar(isSettling ? Math.max(0.01, 1 - settle01 * 1.3) : 1.0);
        eq.scale.setScalar(isSettling ? Math.max(0.05, 1 - settle01) : 1.0);
        beam.scale.setScalar(isSettling ? Math.max(0.01, 1 - settle01 * 1.4) : 1.0);
        root.rotation.set(0.16, -0.24 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 17. SHORTCUTS REPAIR — Machined Directory Module + Plasma-Welded Chain Links
    case 'shortcuts_repair': {
      const folder = new Mesh(new RoundedBoxGeometry(1.42, 0.94, 0.16, 4, 0.04), pcbMat);
      const folderTab = createConceptPart(new RoundedBoxGeometry(0.56, 0.18, 0.18, 2, 0.03), mat, 'trim');
      folderTab.position.set(-0.38, 0.50, 0);
      const linkGeo = extrudeShape(makeStadiumLinkShape(0.68, 0.38, 0.11), { depth: 0.12 });
      const linkL = createConceptPart(linkGeo, mat, 'trim');
      const linkR = createConceptPart(linkGeo, mat, 'heroTrim');
      const spark = new Mesh(new OctahedronGeometry(0.16, 0), mat.corePrimary);
      root.add(folder, folderTab, linkL, linkR, spark);
      updateFn = (t, { isSettling }) => {
        const gap = isSettling ? 0.18 : 0.26 + Math.sin(t * 3.5) * 0.14;
        linkL.position.set(-gap, -0.10, 0.26);
        linkL.rotation.z = 0.55;
        linkR.position.set(gap, 0.10, 0.26);
        linkR.rotation.z = 0.55;
        spark.position.set(0, 0, 0.34);
        spark.rotation.y = t * 5;
        spark.scale.setScalar(isSettling ? 0.35 : 0.75 + Math.abs(Math.sin(t * 8)) * 0.55);
        root.rotation.set(0.16, -0.24 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 18. OPTIMIZER HUB — Precision Ryzen/Core CPU Substrate + Nickel IHS + Overclock Surge Arrow
    case 'optimizer_cryo': {
      const pcb = new Mesh(new RoundedBoxGeometry(1.54, 1.54, 0.12, 4, 0.04), pcbMat);
      const goldPinRing = new Mesh(new RoundedBoxGeometry(1.42, 1.42, 0.05, 2, 0.02), goldMat);
      goldPinRing.position.z = -0.06;
      const ihs = createConceptPart(new RoundedBoxGeometry(1.12, 1.12, 0.18, 5, 0.06), mat, 'trim');
      ihs.position.z = 0.10;
      const dieHalo = new Mesh(new TorusGeometry(0.68, 0.024, 10, 44), mat.coreSecondary);
      dieHalo.position.z = 0.20;
      const arrow = createConceptPart(extrudeShape(makeArrowShape(0.46, 0.54), { depth: 0.12 }), mat, 'heroCore');
      root.add(pcb, goldPinRing, ihs, dieHalo, arrow);
      updateFn = (t, { isSettling }) => {
        arrow.position.set(0, isSettling ? 0.22 : Math.sin(t * 3.2) * 0.24, 0.34);
        dieHalo.rotation.z = t * (isSettling ? 0.3 : 1.6);
        root.rotation.set(0.24, -0.30 + Math.sin(t * 0.5) * 0.14, 0);
      };
      break;
    }

    // 19. STARTUP IGNITION — Machined Ignition Core Ring + Launch Core Stem
    case 'startup_ignition': {
      const disc = new Mesh(new CylinderGeometry(0.76, 0.86, 0.20, 36), pcbMat);
      disc.rotation.x = Math.PI / 2;
      const bezel = createConceptPart(new TorusGeometry(0.80, 0.05, 14, 48), mat, 'trim');
      const powerArc = new Mesh(new TorusGeometry(0.48, 0.085, 16, 44, Math.PI * 1.56), mat.corePrimary);
      powerArc.rotation.z = Math.PI * 0.72;
      powerArc.position.z = 0.16;
      const stem = new Mesh(new RoundedBoxGeometry(0.15, 0.52, 0.14, 3, 0.03), mat.coreSecondary);
      stem.position.set(0, 0.34, 0.16);
      root.add(disc, bezel, powerArc, stem);
      updateFn = (t, { isSettling }) => {
        const s = isSettling ? 1.0 : 0.94 + Math.sin(t * 4.5) * 0.08;
        powerArc.scale.setScalar(s);
        root.rotation.set(0.20, -0.24 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 20. SERVICES GRID — Interlocking Precision Planetary Gears + Illuminated Toggle Rail
    case 'services_grid': {
      const g1 = createConceptPart(extrudeShape(makeGearShape(0.66, 0.30, 12, 0.12), { depth: 0.14 }), mat, 'trim');
      g1.position.set(-0.28, 0.22, -0.06);
      const g2 = createConceptPart(extrudeShape(makeGearShape(0.44, 0.18, 8, 0.10), { depth: 0.14 }), mat, 'heroTrim');
      g2.position.set(0.50, 0.42, -0.06);
      const toggleKnob = new Mesh(new SphereGeometry(0.15, 18, 14), mat.corePrimary);
      const toggleRail = new Mesh(new RoundedBoxGeometry(1.14, 0.26, 0.16, 4, 0.08), pcbMat);
      toggleRail.position.set(0.10, -0.42, 0.18);
      root.add(g1, g2, toggleRail, toggleKnob);
      updateFn = (t, { isSettling }) => {
        const spd = isSettling ? 0.2 : 1.5;
        g1.rotation.z = t * spd;
        g2.rotation.z = -t * spd * 1.5;
        toggleKnob.position.set(isSettling ? 0.46 : Math.sin(t * 3.0) * 0.36, -0.42, 0.28);
        root.rotation.set(0.18, -0.24 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 21. DEBLOAT SWITCHBOARD — Dark OS Board Ejecting Telemetry Antenna & Bloat Silicon
    case 'debloat_switchboard': {
      const board = new Mesh(new RoundedBoxGeometry(1.56, 1.32, 0.16, 4, 0.05), pcbMat);
      const edgeFrame = createConceptPart(new RoundedBoxGeometry(1.62, 1.38, 0.10, 3, 0.04), mat, 'trim');
      edgeFrame.position.z = -0.05;
      const dish = createConceptPart(new ConeGeometry(0.32, 0.28, 22, 1, true), mat, 'heroCore');
      dish.rotation.x = Math.PI;
      const chip = createConceptPart(new RoundedBoxGeometry(0.44, 0.34, 0.20, 3, 0.03), mat, 'heroTrim');
      chip.position.y = -0.22;
      const bloat = new Group();
      bloat.add(dish, chip);
      root.add(board, edgeFrame, bloat);
      updateFn = (t, { settle01, isSettling }) => {
        const lift = isSettling ? settle01 * 0.95 : (Math.sin(t * 2.6) * 0.5 + 0.5) * 0.55;
        bloat.position.set(0.24, 0.20 + lift, 0.32 + lift * 0.4);
        bloat.scale.setScalar(isSettling ? Math.max(0.01, 1 - settle01) : 1.0);
        root.rotation.set(0.20, -0.28 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 22. APPS HUB — 2x2 Floating Precision App Cartridges
    case 'apps_cartridge': {
      const tiles = [];
      const geo = new RoundedBoxGeometry(0.62, 0.62, 0.20, 4, 0.06);
      [[-0.38, 0.38, 'trim'], [0.38, 0.38, 'heroCore'], [-0.38, -0.38, 'secondary'], [0.38, -0.38, 'heroTrim']].forEach(([x, y, r], idx) => {
        const tile = createConceptPart(geo, mat, r);
        tile.position.set(x, y, 0);
        tile.userData = { idx };
        tiles.push(tile);
        root.add(tile);
      });
      updateFn = (t, { isSettling }) => {
        tiles.forEach((tile) => {
          tile.position.z = isSettling ? 0 : Math.sin(t * 3.2 + tile.userData.idx) * 0.16;
        });
        root.rotation.set(0.18, -0.26 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 23. SCHEDULER CHRONO — Precision Automation Calendar + Rotating Chronometer Rotor
    case 'scheduler_chrono': {
      const cal = new Mesh(new RoundedBoxGeometry(1.36, 1.32, 0.22, 4, 0.06), pcbMat);
      const hdr = new Mesh(new RoundedBoxGeometry(1.38, 0.34, 0.26, 3, 0.04), mat.corePrimary);
      hdr.position.y = 0.48;
      const clock = createConceptPart(new TorusGeometry(0.42, 0.055, 14, 36), mat, 'trim');
      clock.position.set(0.24, -0.20, 0.20);
      const hand = new Mesh(new RoundedBoxGeometry(0.05, 0.28, 0.04, 2, 0.01), mat.coreSecondary);
      hand.position.y = 0.12;
      const pivot = new Group();
      pivot.position.set(0.24, -0.20, 0.24);
      pivot.add(hand);
      root.add(cal, hdr, clock, pivot);
      updateFn = (t, { isSettling }) => {
        pivot.rotation.z = -t * (isSettling ? 0.3 : 2.8);
        root.rotation.set(0.18, -0.26 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 24. NETWORK HUB — Dual-Antenna Aerospace Router + Pulsing Signal Wavefronts
    case 'network_relay_hub': {
      const router = new Mesh(new RoundedBoxGeometry(1.56, 0.38, 0.86, 4, 0.06), pcbMat);
      router.position.y = -0.34;
      const trimBar = new Mesh(new RoundedBoxGeometry(1.42, 0.055, 0.06, 2, 0.015), mat.coreSecondary);
      trimBar.position.set(0, -0.34, 0.44);
      const antL = createConceptPart(new CylinderGeometry(0.05, 0.075, 1.04, 16), mat, 'trim');
      antL.position.set(-0.56, 0.32, -0.20);
      const antR = antL.clone();
      antR.position.x = 0.56;
      const waveA = new Mesh(new TorusGeometry(0.36, 0.036, 14, 36, Math.PI * 0.8), mat.corePrimary);
      waveA.rotation.z = Math.PI * 0.1;
      waveA.position.y = 0.24;
      const waveB = new Mesh(new TorusGeometry(0.58, 0.028, 12, 40, Math.PI * 0.8), beamSecMat);
      waveB.rotation.z = Math.PI * 0.1;
      waveB.position.y = 0.24;
      root.add(router, trimBar, antL, antR, waveA, waveB);
      updateFn = (t, { isSettling }) => {
        waveA.scale.setScalar(isSettling ? 1.0 : 0.85 + (Math.sin(t * 5) * 0.5 + 0.5) * 0.32);
        waveB.scale.setScalar(isSettling ? 1.0 : 0.82 + (Math.sin(t * 5 - 1.2) * 0.5 + 0.5) * 0.36);
        root.rotation.set(0.20, -0.28 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 25. SOCKETS GUARD — Shielded RJ45 Port Matrix + Active Firewall Gate & Live Traffic Bars
    case 'sockets_guard': {
      const plate = new Mesh(new RoundedBoxGeometry(1.48, 1.48, 0.22, 5, 0.06), pcbMat);
      const gate = createConceptPart(new RoundedBoxGeometry(0.86, 0.78, 0.20, 3, 0.03), mat, 'trim');
      const bars = [0, 1, 2].map((i) => {
        const b = new Mesh(new RoundedBoxGeometry(0.12, 0.34 + i * 0.14, 0.12, 2, 0.02), mat.corePrimary);
        b.position.set(0.46 + i * 0.16, -0.36, 0.26);
        root.add(b);
        return b;
      });
      root.add(plate, gate);
      updateFn = (t, { isSettling }) => {
        gate.position.set(0, isSettling ? -0.02 : 0.26 + Math.sin(t * 2.5) * 0.22, 0.20);
        bars.forEach((b, idx) => {
          b.scale.y = isSettling ? 1.0 : 0.55 + Math.abs(Math.sin(t * 5 + idx)) * 0.75;
        });
        root.rotation.set(0.18, -0.26 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 26. WIFI CIPHER — Triple Harmonic Wi-Fi Arcs + Machined 24K Encryption Key
    case 'wifi_cipher': {
      const arcs = [0.44, 0.72, 1.00].map((r, idx) => {
        const a = createConceptPart(new TorusGeometry(r, 0.065, 16, 40, Math.PI * 0.72), mat, idx === 0 ? 'heroTrim' : 'trim');
        a.rotation.z = Math.PI * 0.14;
        a.position.set(-0.08, -0.24, -0.08);
        root.add(a);
        return a;
      });
      const key = new Group();
      const keyBow = new Mesh(extrudeShape(makeKeyBowShape(), { depth: 0.10 }), goldMat);
      const keyBlade = new Mesh(new RoundedBoxGeometry(0.72, 0.12, 0.08, 2, 0.015), goldMat);
      keyBlade.position.x = 0.56;
      key.add(keyBow, keyBlade);
      key.position.set(-0.08, -0.22, 0.30);
      root.add(key);
      updateFn = (t, { isSettling }) => {
        key.rotation.z = isSettling ? -0.38 : -0.38 + Math.sin(t * 3.0) * 0.28;
        arcs.forEach((a, idx) => {
          a.scale.setScalar(isSettling ? 1.0 : 0.92 + Math.sin(t * 4.5 - idx) * 0.12);
        });
        root.rotation.set(0.16, -0.24 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 27. SECURITY BASTION — Armored Titanium Shield + Electromagnetic Padlock Core
    case 'security_bastion': {
      const shield = createConceptPart(extrudeShape(makeShieldShape(0.95), { depth: 0.22 }), mat, 'secondary');
      const lockBody = new Mesh(new RoundedBoxGeometry(0.68, 0.54, 0.22, 4, 0.05), mat.corePrimary);
      lockBody.position.set(0, -0.14, 0.24);
      const shackle = createConceptPart(new TorusGeometry(0.24, 0.065, 16, 32, Math.PI), mat, 'trim');
      root.add(shield, lockBody, shackle);
      updateFn = (t, { isSettling }) => {
        shackle.position.set(0, isSettling ? 0.14 : 0.28 + Math.sin(t * 2.5) * 0.12, 0.24);
        root.rotation.set(0.16, -0.24 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 28. LEDGER ROLLBACK — Armored Snapshot Ledger + Luminous Rollback Torus
    case 'ledger_rollback': {
      const book = new Mesh(new RoundedBoxGeometry(1.16, 1.44, 0.32, 4, 0.05), pcbMat);
      const spine = createConceptPart(new RoundedBoxGeometry(0.24, 1.46, 0.36, 3, 0.04), mat, 'trim');
      spine.position.x = -0.48;
      const undoArc = new Mesh(new TorusGeometry(0.46, 0.07, 16, 36, Math.PI * 1.25), mat.corePrimary);
      undoArc.position.set(0.14, 0.08, 0.30);
      root.add(book, spine, undoArc);
      updateFn = (t, { isSettling }) => {
        undoArc.rotation.z = isSettling ? 0.35 : -t * 2.2;
        root.rotation.set(0.20, -0.30 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 29. DIAGNOSTIC EXPORT — Machined Telemetry Clipboard + Redacted Lines + Export Vector
    case 'diag_export': {
      const board = new Mesh(new RoundedBoxGeometry(1.20, 1.54, 0.16, 4, 0.05), pcbMat);
      const clip = createConceptPart(new RoundedBoxGeometry(0.56, 0.22, 0.22, 3, 0.03), mat, 'trim');
      clip.position.set(0, 0.74, 0.06);
      const sheet = createConceptPart(new RoundedBoxGeometry(0.96, 1.22, 0.08, 2, 0.02), mat, 'secondary');
      sheet.position.set(0, -0.04, 0.10);
      const arrow = createConceptPart(extrudeShape(makeArrowShape(0.46, 0.56), { depth: 0.14 }), mat, 'heroCore');
      arrow.rotation.z = -0.78;
      root.add(board, clip, sheet, arrow);
      updateFn = (t, { isSettling }) => {
        const slide = isSettling ? 0.42 : (Math.sin(t * 2.6) * 0.5 + 0.5) * 0.42;
        arrow.position.set(0.28 + slide * 0.25, -0.36 + slide * 0.25, 0.28);
        root.rotation.set(0.18, -0.26 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 30. SUITE UPDATE — Verified Shielded Installer Beacon + SHA-256 Dock Tray
    case 'suite_update':
    default: {
      const shield = createConceptPart(extrudeShape(makeShieldShape(0.88), { depth: 0.22 }), mat, 'secondary');
      const downArrow = createConceptPart(extrudeShape(makeArrowShape(0.62, 0.76), { depth: 0.16 }), mat, 'heroCore');
      downArrow.rotation.z = Math.PI;
      const tray = new Mesh(new RoundedBoxGeometry(0.96, 0.14, 0.20, 3, 0.03), mat.coreSecondary);
      tray.position.set(0, -0.46, 0.20);
      root.add(shield, downArrow, tray);
      updateFn = (t, { isSettling }) => {
        downArrow.position.set(0, isSettling ? 0.02 : 0.16 + Math.sin(t * 3.0) * 0.14, 0.22);
        root.rotation.set(0.16, -0.24 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }
  }

  return { root, update: updateFn };
}
