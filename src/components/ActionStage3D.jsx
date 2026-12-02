import React, { useEffect, useRef, useState } from 'react';
import {
  WebGPURenderer,
  AgXToneMapping,
  PMREMGenerator,
  Scene,
  PerspectiveCamera,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  DirectionalLight,
  PointLight,
  DataTexture,
  RGBAFormat,
  RepeatWrapping,
  Vector2,
  Vector3,
  Color,
  TorusGeometry,
  CylinderGeometry,
  SphereGeometry,
  OctahedronGeometry,
  IcosahedronGeometry,
  BoxGeometry,
  ConeGeometry,
  PlaneGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  DoubleSide
} from 'three/webgpu';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { useTheme } from '../context/ThemeContext';
import { ACTION_STAGE_SCENES, resolveActionStageType } from '../utils/actionStageRegistry.mjs';
import { ActionStageOverlayHud, readThemeStageColors } from './ActionStageCommon';
import ActionStageLiteFallback from './ActionStageLiteFallback';

function createProceduralBrushedTextures() {
  const size = 128;
  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const rowWave = Math.sin(y * 0.65) * 0.5 + Math.cos(y * 1.9) * 0.25;
    for (let x = 0; x < size; x++) {
      const val = Math.max(0, Math.min(1, 0.5 + rowWave * 0.32 + Math.sin(x * 0.14 + y * 0.3) * 0.15));
      h[y * size + x] = val;
      const r = Math.round(140 + val * 90);
      const p = (y * size + x) * 4;
      roughData[p] = r;
      roughData[p + 1] = r;
      roughData[p + 2] = r;
      roughData[p + 3] = 255;
    }
  }

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (h[y * size + xp] - h[y * size + xm]) * 2.1;
      const dy = (h[yp * size + x] - h[ym * size + x]) * 2.1;
      const inv = 1 / Math.hypot(-dx, -dy, 1.0);
      const p = (y * size + x) * 4;
      normalData[p] = Math.round(((-dx) * inv * 0.5 + 0.5) * 255);
      normalData[p + 1] = Math.round(((-dy) * inv * 0.5 + 0.5) * 255);
      normalData[p + 2] = Math.round((1.0 * inv * 0.5 + 0.5) * 255);
      normalData[p + 3] = 255;
    }
  }

  const normalMap = new DataTexture(normalData, size, size, RGBAFormat);
  normalMap.wrapS = RepeatWrapping;
  normalMap.wrapT = RepeatWrapping;
  normalMap.repeat.set(3, 3);
  normalMap.needsUpdate = true;

  const roughnessMap = new DataTexture(roughData, size, size, RGBAFormat);
  roughnessMap.wrapS = RepeatWrapping;
  roughnessMap.wrapT = RepeatWrapping;
  roughnessMap.repeat.set(3, 3);
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

function createStageMaterials(maps, accentColor, secondaryColor) {
  const obsidian = new MeshPhysicalMaterial({
    color: 0x161c28,
    metalness: 0.84,
    roughness: 0.3,
    clearcoat: 0.45,
    clearcoatRoughness: 0.18,
    normalMap: maps.normalMap,
    normalScale: new Vector2(0.32, 0.32),
    roughnessMap: maps.roughnessMap,
    envMapIntensity: 1.25
  });

  const titanium = new MeshPhysicalMaterial({
    color: 0xd9e2ec,
    metalness: 0.96,
    roughness: 0.22,
    clearcoat: 0.22,
    clearcoatRoughness: 0.14,
    normalMap: maps.normalMap,
    normalScale: new Vector2(0.4, 0.4),
    roughnessMap: maps.roughnessMap,
    envMapIntensity: 1.45
  });

  const gunmetal = new MeshPhysicalMaterial({
    color: 0x4f5d74,
    metalness: 0.9,
    roughness: 0.27,
    clearcoat: 0.24,
    normalMap: maps.normalMap,
    normalScale: new Vector2(0.32, 0.32),
    envMapIntensity: 1.3
  });

  const sapphire = new MeshPhysicalMaterial({
    color: 0x67d4ff,
    metalness: 0.04,
    roughness: 0.08,
    transparent: true,
    opacity: 0.22,
    ior: 1.54,
    reflectivity: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.55,
    depthWrite: false,
    side: DoubleSide
  });

  const coreAccent = new MeshStandardMaterial({
    color: new Color(accentColor),
    emissive: new Color(accentColor),
    emissiveIntensity: 1.85,
    metalness: 0.15,
    roughness: 0.2
  });

  const coreSecondary = new MeshStandardMaterial({
    color: new Color(secondaryColor),
    emissive: new Color(secondaryColor),
    emissiveIntensity: 1.75,
    metalness: 0.15,
    roughness: 0.2
  });

  return { obsidian, titanium, gunmetal, sapphire, coreAccent, coreSecondary };
}

function mbpsToNormalized(mbps) {
  const notches = [0, 10, 50, 100, 250, 500, 1000, 2500];
  const v = Math.max(0, Number(mbps) || 0);
  if (v <= 0) return 0;
  for (let i = 1; i < notches.length; i++) {
    if (v <= notches[i]) {
      const prev = notches[i - 1];
      const span = notches[i] - prev;
      return ((i - 1) + (v - prev) / span) / (notches.length - 1);
    }
  }
  return 1;
}

/**
 * Constructs one of the 10 bespoke Forged Mechanical Precision 3D stage rigs and returns its per-frame updater.
 */
function buildActionSceneRig(actionType, mat) {
  const root = new Group();
  let updateFn = () => {};

  switch (actionType) {
    case 'ram_trim': {
      // Cryo-Compression Chamber: titanium pistons compress glowing blocks inward as RAM ring unwinds
      const baseFoot = new Mesh(new CylinderGeometry(1.1, 1.2, 0.16, 48), mat.obsidian);
      baseFoot.position.y = -0.92;
      const topCrown = new Mesh(new CylinderGeometry(0.95, 0.95, 0.14, 48), mat.obsidian);
      topCrown.position.y = 0.92;
      const sleeve = new Mesh(new CylinderGeometry(0.76, 0.76, 1.58, 48, 1, true), mat.sapphire);

      const upperPiston = new Mesh(new CylinderGeometry(0.64, 0.62, 0.24, 48), mat.titanium);
      const lowerPiston = new Mesh(new CylinderGeometry(0.62, 0.64, 0.24, 48), mat.titanium);
      const coreChamber = new Mesh(new CylinderGeometry(0.28, 0.28, 0.86, 32), mat.coreAccent);

      const ringGeo = new TorusGeometry(1.18, 0.048, 16, 64);
      const ramRing = new Mesh(ringGeo, mat.coreSecondary);
      ramRing.rotation.x = Math.PI * 0.42;

      const blocks = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const blk = new Mesh(new RoundedBoxGeometry(0.22, 0.22, 0.22, 3, 0.03), mat.coreSecondary);
        blk.userData = { angle: a, yBias: (i % 2 === 0 ? 0.14 : -0.14) };
        blocks.push(blk);
        root.add(blk);
      }
      for (const sx of [-0.88, 0.88]) {
        const strut = new Mesh(new CylinderGeometry(0.045, 0.045, 1.82, 16), mat.titanium);
        strut.position.x = sx;
        root.add(strut);
      }
      root.add(baseFoot, topCrown, sleeve, upperPiston, lowerPiston, coreChamber, ramRing);

      updateFn = (t, { progress01, settle01, isSettling }) => {
        const stroke = isSettling
          ? 0.24 + settle01 * 0.22
          : 0.48 - Math.abs(Math.sin(t * 3.1)) * 0.26;
        upperPiston.position.y = stroke;
        lowerPiston.position.y = -stroke;

        const blockRadius = isSettling ? (0.48 - settle01 * 0.14) : (0.52 - Math.abs(Math.sin(t * 3.1)) * 0.18);
        blocks.forEach((b) => {
          const a = b.userData.angle + t * (isSettling ? 0.4 : 1.3);
          b.position.set(Math.cos(a) * blockRadius, b.userData.yBias * (isSettling ? 0.4 : 1), Math.sin(a) * blockRadius);
          b.rotation.y = -a;
          const s = isSettling ? 1.0 - settle01 * 0.28 : 1.0;
          b.scale.setScalar(s);
        });

        const unwindScale = Math.max(0.45, 1.08 - progress01 * 0.42);
        ramRing.scale.setScalar(unwindScale);
        ramRing.rotation.z = t * (isSettling ? 0.35 : 1.8);
        coreChamber.scale.set(1, isSettling ? 0.65 : 0.72 + Math.sin(t * 6) * 0.12, 1);
        root.rotation.y = Math.sin(t * 0.5) * 0.28;
      };
      break;
    }

    case 'clean': {
      // Magnetic Flux Purge: vortex pulls carbon debris shards into an incineration core
      const stator = new Mesh(new TorusGeometry(1.12, 0.13, 28, 72), mat.obsidian);
      const innerRim = new Mesh(new TorusGeometry(0.95, 0.04, 18, 64), mat.titanium);
      const core = new Mesh(new IcosahedronGeometry(0.32, 1), mat.coreAccent);
      const fluxRing = new Mesh(new TorusGeometry(0.64, 0.032, 16, 48), mat.coreSecondary);
      fluxRing.rotation.x = 1.05;
      root.add(stator, innerRim, core, fluxRing);

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const coil = new Mesh(new RoundedBoxGeometry(0.22, 0.26, 0.32, 3, 0.03), mat.titanium);
        coil.position.set(Math.cos(a) * 1.12, Math.sin(a) * 1.12, 0);
        coil.rotation.z = a;
        root.add(coil);
      }

      const shards = [];
      const shardGeo = new OctahedronGeometry(0.085, 0);
      for (let i = 0; i < 20; i++) {
        const shard = new Mesh(shardGeo, i % 3 === 0 ? mat.coreSecondary : mat.gunmetal);
        shard.userData = {
          phase: (i / 20) * Math.PI * 2,
          speed: 1.6 + (i % 5) * 0.35,
          zOff: ((i % 4) - 1.5) * 0.18
        };
        shards.push(shard);
        root.add(shard);
      }

      updateFn = (t, { settle01, isSettling }) => {
        stator.rotation.z = t * 0.35;
        fluxRing.rotation.y = t * 1.8;
        fluxRing.rotation.z = t * 1.2;
        core.rotation.set(t * 1.4, t * 1.9, 0);
        const pulse = isSettling ? 1.0 - settle01 * 0.18 : 1.0 + Math.sin(t * 7) * 0.12;
        core.scale.setScalar(pulse);

        shards.forEach((s) => {
          if (isSettling) {
            const collapse = Math.max(0, 1 - settle01 * 1.25);
            const r = 0.85 * collapse;
            const a = s.userData.phase + t * 3.8;
            s.position.set(Math.cos(a) * r, Math.sin(a) * r, s.userData.zOff * collapse);
            s.scale.setScalar(collapse);
          } else {
            const cycle = ((t * 0.55 + s.userData.phase / (Math.PI * 2)) % 1);
            const r = 1.45 * (1 - cycle) + 0.22;
            const a = s.userData.phase + t * s.userData.speed + cycle * 4.2;
            s.position.set(Math.cos(a) * r, Math.sin(a) * r, s.userData.zOff * (1 - cycle));
            s.rotation.set(t * 3, a, t * 2);
            s.scale.setScalar(Math.min(1, (1 - cycle) * 1.35));
          }
        });
        root.rotation.x = 0.22;
        root.rotation.y = Math.sin(t * 0.6) * 0.22;
      };
      break;
    }

    case 'dism': {
      // Monolith Compaction: loose WinSxS cubes detach and re-lock tighter
      const core = new Mesh(new BoxGeometry(0.66, 0.66, 0.66), mat.coreSecondary);
      root.add(core);
      const cubes = [];
      const cubeGeo = new RoundedBoxGeometry(0.46, 0.46, 0.46, 4, 0.05);
      for (let x = -1; x <= 1; x++) {
        for (let y = -1; y <= 1; y++) {
          for (let z = -1; z <= 1; z++) {
            if (x === 0 && y === 0 && z === 0) continue;
            const isTi = (Math.abs(x) + Math.abs(y) + Math.abs(z)) === 3;
            const mesh = new Mesh(cubeGeo, isTi ? mat.titanium : mat.obsidian);
            mesh.userData = {
              bx: x * 0.49,
              by: y * 0.49,
              bz: z * 0.49,
              seed: (x * 7 + y * 13 + z * 19)
            };
            cubes.push(mesh);
            root.add(mesh);
          }
        }
      }

      updateFn = (t, { progress01, settle01, isSettling }) => {
        const looseness = isSettling
          ? (1 - settle01) * 0.32
          : 0.14 + (1 - progress01 * 0.6) * (0.28 + Math.sin(t * 2.5) * 0.1);
        cubes.forEach((c) => {
          const d = 1 + looseness * (0.65 + 0.35 * Math.sin(t * 3.0 + c.userData.seed));
          c.position.set(c.userData.bx * d, c.userData.by * d, c.userData.bz * d);
          const rotAmt = isSettling ? (1 - settle01) * 0.2 : looseness * 0.4;
          c.rotation.set(rotAmt * Math.sin(c.userData.seed), rotAmt * Math.cos(c.userData.seed), 0);
        });
        root.rotation.set(0.38, t * (isSettling ? 0.25 : 0.65), 0.1);
      };
      break;
    }

    case 'browser': {
      // Prism Phase-Purge: rotating glass prism vaporizes cache spheres
      const gimbal = new Mesh(new TorusGeometry(1.08, 0.055, 20, 64), mat.titanium);
      const prismGroup = new Group();
      const topCone = new Mesh(new ConeGeometry(0.58, 0.78, 6), mat.sapphire);
      topCone.position.y = 0.39;
      const botCone = new Mesh(new ConeGeometry(0.58, 0.78, 6), mat.sapphire);
      botCone.rotation.x = Math.PI;
      botCone.position.y = -0.39;
      const girdle = new Mesh(new CylinderGeometry(0.6, 0.6, 0.1, 6), mat.titanium);
      const core = new Mesh(new OctahedronGeometry(0.24, 0), mat.coreSecondary);
      prismGroup.add(topCone, botCone, girdle, core);

      const orbs = [];
      const orbGeo = new SphereGeometry(0.11, 20, 16);
      for (let i = 0; i < 14; i++) {
        const orb = new Mesh(orbGeo, i % 2 === 0 ? mat.coreAccent : mat.coreSecondary);
        orb.userData = { angle: (i / 14) * Math.PI * 2, elev: ((i % 5) - 2) * 0.22 };
        orbs.push(orb);
        root.add(orb);
      }
      root.add(gimbal, prismGroup);

      updateFn = (t, { settle01, isSettling }) => {
        prismGroup.rotation.y = t * (isSettling ? 0.6 : 2.1);
        prismGroup.rotation.z = Math.sin(t * 1.4) * 0.14;
        gimbal.rotation.set(Math.PI * 0.35 + Math.sin(t) * 0.15, t * 0.8, 0);

        orbs.forEach((o, idx) => {
          if (isSettling) {
            const vanish = Math.max(0, 1 - settle01 * 1.4);
            const a = o.userData.angle + t * 3.2;
            const r = 0.65 * vanish;
            o.position.set(Math.cos(a) * r, o.userData.elev * vanish, Math.sin(a) * r);
            o.scale.setScalar(vanish);
          } else {
            const phase = ((t * 0.45 + idx / 14) % 1);
            const r = 1.38 - phase * 1.1;
            const a = o.userData.angle + t * 1.9;
            o.position.set(Math.cos(a) * r, o.userData.elev * (1 - phase * 0.7), Math.sin(a) * r);
            o.scale.setScalar(Math.max(0.05, 1 - phase * 0.85));
          }
        });
      };
      break;
    }

    case 'speedtest': {
      // Torque Gyro-Turbine: 3D metallic rotor + needle driven by live Mbps, shifting Cyan Down -> Accent Up
      const shroud = new Mesh(new TorusGeometry(1.12, 0.14, 28, 72), mat.obsidian);
      const track = new Mesh(new TorusGeometry(0.95, 0.045, 20, 64, Math.PI * 1.5), mat.gunmetal);
      track.rotation.z = Math.PI * 0.75;
      track.position.z = 0.08;

      const rotorGroup = new Group();
      const hub = new Mesh(new CylinderGeometry(0.28, 0.32, 0.24, 40), mat.titanium);
      hub.rotation.x = Math.PI / 2;
      rotorGroup.add(hub);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const blade = new Mesh(new RoundedBoxGeometry(0.62, 0.085, 0.08, 2, 0.015), mat.titanium);
        blade.position.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, -0.02);
        blade.rotation.z = a + 0.32;
        rotorGroup.add(blade);
      }

      const needlePivot = new Group();
      const needle = new Mesh(new ConeGeometry(0.075, 0.92, 14), mat.coreSecondary);
      needle.position.set(0, 0.38, 0.18);
      needlePivot.add(needle);

      const cap = new Mesh(new SphereGeometry(0.18, 24, 20), mat.coreSecondary);
      cap.position.z = 0.18;
      const glass = new Mesh(new CylinderGeometry(1.02, 1.02, 0.04, 64), mat.sapphire);
      glass.rotation.x = Math.PI / 2;
      glass.position.z = 0.24;

      root.add(shroud, track, rotorGroup, needlePivot, cap, glass);

      updateFn = (t, { speedMbps, stage, settle01, isSettling, accentColor, secondaryColor }, dt) => {
        const norm = isSettling ? (1 - settle01) * 0.35 : mbpsToNormalized(speedMbps);
        const rpm = isSettling ? (1 - settle01) * 2.5 : (1.2 + norm * 14.0);
        rotorGroup.rotation.z -= rpm * dt;

        // 270 deg sweep: +135 deg (left bottom) to -135 deg (right bottom)
        const targetAngle = (135 - norm * 270) * (Math.PI / 180);
        needlePivot.rotation.z += (targetAngle - needlePivot.rotation.z) * Math.min(1, dt * 10);

        const isUpload = stage === 'upload';
        const targetMatColor = isUpload ? accentColor : secondaryColor;
        mat.coreSecondary.color.set(targetMatColor);
        mat.coreSecondary.emissive.set(targetMatColor);

        root.rotation.x = 0.16;
        root.rotation.y = Math.sin(t * 0.45) * 0.18;
      };
      break;
    }

    case 'dns': {
      // Armor Vault Lock: 3D radar rings snap hexagonal armor plates shut on SECURE_DOH_VERIFIED
      const innerCore = new Mesh(new OctahedronGeometry(0.36, 1), mat.coreSecondary);
      const radarOuter = new Mesh(new TorusGeometry(1.22, 0.036, 18, 64), mat.coreSecondary);
      const radarInner = new Mesh(new TorusGeometry(1.02, 0.03, 18, 64), mat.coreAccent);
      root.add(innerCore, radarOuter, radarInner);

      const plates = [];
      const plateGeo = new CylinderGeometry(0.42, 0.42, 0.14, 6);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const plate = new Mesh(plateGeo, i % 2 === 0 ? mat.titanium : mat.obsidian);
        plate.userData = { angle: a };
        plates.push(plate);
        root.add(plate);
      }

      let snapProgress = 0;
      updateFn = (t, { settle01, isSettling, outcomeCode }, dt) => {
        const shouldSnap = isSettling || outcomeCode === 'SECURE_DOH_VERIFIED';
        if (shouldSnap) {
          snapProgress = isSettling
            ? Math.max(snapProgress, Math.min(1, settle01 * 1.25))
            : Math.min(1, snapProgress + dt * 2.8);
        } else {
          snapProgress = Math.max(0, snapProgress - dt * 2.5);
        }
        const openRatio = 1 - snapProgress;

        radarOuter.rotation.set(openRatio * (0.7 + Math.sin(t * 2) * 0.3), t * (shouldSnap ? 0.35 : 1.7), 0);
        radarInner.rotation.set(openRatio * (-0.8), -t * (shouldSnap ? 0.4 : 2.1), openRatio * 0.5);

        plates.forEach((p, idx) => {
          const a = p.userData.angle + (shouldSnap ? 0 : t * 0.6);
          const radius = 0.48 + openRatio * 0.48;
          p.position.set(
            Math.cos(a) * radius,
            Math.sin(idx * 1.05) * (0.14 + openRatio * 0.24),
            Math.sin(a) * radius
          );
          p.lookAt(0, 0, 0);
          p.rotateX(Math.PI / 2);
        });

        innerCore.rotation.y = t * 1.1;
        root.rotation.x = 0.25;
      };
      break;
    }

    case 'network': {
      // Conduit Pulse Flush: light pulses shoot through 3D copper/glass channels
      const leftBlock = new Mesh(new RoundedBoxGeometry(0.42, 0.92, 0.72, 4, 0.06), mat.obsidian);
      leftBlock.position.x = -1.15;
      const rightBlock = new Mesh(new RoundedBoxGeometry(0.42, 0.92, 0.72, 4, 0.06), mat.obsidian);
      rightBlock.position.x = 1.15;
      root.add(leftBlock, rightBlock);

      const curves = [-0.36, 0, 0.36].map((yOff, idx) => {
        const zOff = idx === 1 ? 0.22 : -0.18;
        const c = new CatmullRomCurve3([
          new Vector3(-1.05, yOff, zOff),
          new Vector3(-0.35, yOff * 1.45, zOff * 1.3),
          new Vector3(0.35, yOff * 1.45, zOff * 1.3),
          new Vector3(1.05, yOff, zOff)
        ]);
        const jacket = new Mesh(new TubeGeometry(c, 40, 0.085, 16, false), mat.sapphire);
        const coreLine = new Mesh(new TubeGeometry(c, 40, 0.03, 12, false), mat.titanium);
        root.add(jacket, coreLine);
        return c;
      });

      const pulses = [];
      const pulseGeo = new SphereGeometry(0.085, 18, 14);
      for (let i = 0; i < 9; i++) {
        const pulse = new Mesh(pulseGeo, i % 2 === 0 ? mat.coreSecondary : mat.coreAccent);
        pulse.userData = { curveIdx: i % 3, offset: (i / 9) };
        pulses.push(pulse);
        root.add(pulse);
      }

      updateFn = (t, { settle01, isSettling }) => {
        pulses.forEach((p) => {
          const speed = isSettling ? 0.45 : 1.15;
          const u = (t * speed + p.userData.offset) % 1;
          const pos = curves[p.userData.curveIdx].getPointAt(u);
          p.position.copy(pos);
          const s = isSettling ? Math.max(0.2, 1 - settle01 * 0.8) : 1.0;
          p.scale.setScalar(s);
        });
        root.rotation.set(0.26, Math.sin(t * 0.55) * 0.25, 0);
      };
      break;
    }

    case 'gaming': {
      // Hyper-Core Unpark: radial titanium vents open around spinning core
      const core = new Mesh(new OctahedronGeometry(0.42, 2), mat.coreAccent);
      const coreRing = new Mesh(new TorusGeometry(0.62, 0.045, 16, 48), mat.coreSecondary);
      const backHub = new Mesh(new CylinderGeometry(0.84, 0.94, 0.28, 48), mat.obsidian);
      backHub.rotation.x = Math.PI / 2;
      backHub.position.z = -0.32;
      root.add(core, coreRing, backHub);

      const vents = [];
      const ventGeo = new RoundedBoxGeometry(0.28, 0.68, 0.09, 3, 0.02);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const pivot = new Group();
        pivot.rotation.z = a;
        const blade = new Mesh(ventGeo, i % 2 === 0 ? mat.titanium : mat.gunmetal);
        blade.position.y = 0.72;
        pivot.add(blade);
        vents.push(blade);
        root.add(pivot);
      }

      updateFn = (t, { progress01, settle01, isSettling }) => {
        core.rotation.set(t * 2.2, t * 2.8, 0);
        coreRing.rotation.set(t * 1.4, -t * 1.9, 0);
        const flare = isSettling
          ? 0.58
          : 0.18 + progress01 * 0.38 + Math.sin(t * 4.2) * 0.08;
        vents.forEach((v, idx) => {
          v.rotation.x = -flare;
          v.position.y = 0.68 + flare * 0.22;
          if (idx % 2 === 0) v.rotation.y = flare * 0.25;
        });
        root.rotation.set(0.22, Math.sin(t * 0.6) * 0.25, 0);
      };
      break;
    }

    case 'apps': {
      // Cartridge Slot / Laser Sweep: module upgrade / leftover scan plane
      const dock = new Mesh(new RoundedBoxGeometry(1.72, 0.34, 0.96, 4, 0.06), mat.obsidian);
      dock.position.y = -0.68;
      root.add(dock);

      const cartridges = [];
      for (let i = -1; i <= 1; i++) {
        const cart = new Mesh(
          new RoundedBoxGeometry(0.42, 0.96, 0.58, 4, 0.05),
          i === 0 ? mat.titanium : mat.gunmetal
        );
        cart.position.set(i * 0.52, -0.08, 0);
        cartridges.push(cart);
        root.add(cart);
      }

      const laserPlane = new Mesh(new PlaneGeometry(1.92, 0.88), mat.sapphire);
      laserPlane.rotation.x = Math.PI / 2;
      const laserEdge = new Mesh(new RoundedBoxGeometry(1.94, 0.035, 0.9, 2, 0.01), mat.coreSecondary);
      root.add(laserPlane, laserEdge);

      updateFn = (t, { settle01, isSettling }) => {
        const sweepY = isSettling ? -0.46 : Math.sin(t * 3.2) * 0.54;
        laserPlane.position.y = sweepY;
        laserEdge.position.y = sweepY;
        const opacityScale = isSettling ? Math.max(0.05, 1 - settle01) : 1;
        laserEdge.scale.set(1, opacityScale, 1);

        cartridges.forEach((c, idx) => {
          c.position.y = isSettling ? -0.14 : -0.06 + Math.sin(t * 2.4 + idx) * 0.08;
        });
        root.rotation.set(0.26, -0.35 + Math.sin(t * 0.5) * 0.16, 0);
      };
      break;
    }

    case 'checkpoint':
    default: {
      // Time-Lock Seal: counter-rotating metallic chrono rings lock shut
      const ringA = new Mesh(new TorusGeometry(1.06, 0.085, 24, 64), mat.titanium);
      const ringB = new Mesh(new TorusGeometry(0.84, 0.068, 22, 64), mat.gunmetal);
      const ringC = new Mesh(new TorusGeometry(0.62, 0.052, 18, 56), mat.obsidian);
      const capsule = new Mesh(new CylinderGeometry(0.44, 0.44, 0.92, 48), mat.sapphire);
      const core = new Mesh(new OctahedronGeometry(0.28, 1), mat.coreSecondary);
      root.add(ringA, ringB, ringC, capsule, core);

      updateFn = (t, { settle01, isSettling }) => {
        if (isSettling) {
          const rem = Math.max(0, 1 - settle01 * 1.25);
          ringA.rotation.set(rem * 0.7, rem * 0.5, 0);
          ringB.rotation.set(rem * -0.8, rem * 0.7, 0);
          ringC.rotation.set(0, rem * -0.9, rem * 0.6);
        } else {
          ringA.rotation.set(t * 1.1, t * 0.8, 0.25);
          ringB.rotation.set(-t * 1.4, t * 1.2, -0.35);
          ringC.rotation.set(t * 1.8, -t * 1.5, 0.4);
        }
        core.rotation.y = t * 1.3;
        root.rotation.x = 0.2;
      };
      break;
    }
  }

  return { root, update: updateFn };
}

async function disposeThreeResources(ctx) {
  if (!ctx) return;
  if (ctx.rafId) {
    cancelAnimationFrame(ctx.rafId);
    ctx.rafId = 0;
  }
  if (ctx.resizeObserver) {
    try { ctx.resizeObserver.disconnect(); } catch {}
    ctx.resizeObserver = null;
  }

  if (ctx.scene) {
    ctx.scene.traverse((obj) => {
      if (obj.geometry) {
        try { obj.geometry.dispose(); } catch {}
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          for (const key of ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'alphaMap']) {
            if (m[key]) {
              try { m[key].dispose(); } catch {}
            }
          }
          try { m.dispose(); } catch {}
        }
      }
    });
    ctx.scene.environment = null;
  }

  if (ctx.textures) {
    try { ctx.textures.normalMap?.dispose?.(); } catch {}
    try { ctx.textures.roughnessMap?.dispose?.(); } catch {}
  }
  if (ctx.envTarget) {
    try { ctx.envTarget.dispose(); } catch {}
  }
  if (ctx.pmremGenerator) {
    try { ctx.pmremGenerator.dispose(); } catch {}
  }

  if (ctx.renderer) {
    const gl = ctx.renderer.backend?.gl;
    if (gl && typeof gl.getExtension === 'function') {
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {}
    }
    try {
      await ctx.renderer.dispose();
    } catch {}
    try {
      ctx.renderer.domElement?.remove?.();
    } catch {}
  }
}

export default function ActionStage3D({
  actionType = 'clean',
  phase = 'running',
  progressPct = 0,
  speedMbps = 0,
  stage = 'running',
  outcomeCode = '',
  metricValue = null,
  metricUnit = '',
  metricLabel = '',
  metricDecimals = 0,
  statusLabel = '',
  compact = false,
  reducedMotion = false,
  className = ''
}) {
  const { themeId } = useTheme();
  const containerRef = useRef(null);
  const [gpuUnavailable, setGpuUnavailable] = useState(false);
  const [backendLabel, setBackendLabel] = useState('WebGPU');

  const resolvedType = resolveActionStageType({ actionType });
  const liveStateRef = useRef({
    progressPct,
    speedMbps,
    stage,
    outcomeCode,
    phase,
    settleStartTime: phase === 'settling' ? performance.now() : null,
    colors: readThemeStageColors()
  });

  useEffect(() => {
    const prevPhase = liveStateRef.current.phase;
    liveStateRef.current.progressPct = progressPct;
    liveStateRef.current.speedMbps = speedMbps;
    liveStateRef.current.stage = stage;
    liveStateRef.current.outcomeCode = outcomeCode;
    liveStateRef.current.phase = phase;
    if (phase === 'settling' && prevPhase !== 'settling') {
      liveStateRef.current.settleStartTime = performance.now();
    } else if (phase !== 'settling') {
      liveStateRef.current.settleStartTime = null;
    }
  }, [progressPct, speedMbps, stage, outcomeCode, phase]);

  useEffect(() => {
    liveStateRef.current.colors = readThemeStageColors();
  }, [themeId]);

  useEffect(() => {
    const host = containerRef.current;
    if (!host || gpuUnavailable) return undefined;

    let disposed = false;
    const ctx = {
      rafId: 0,
      renderer: null,
      scene: null,
      envTarget: null,
      pmremGenerator: null,
      textures: null,
      resizeObserver: null
    };

    const boot = async () => {
      try {
        const renderer = new WebGPURenderer({
          alpha: true,
          antialias: true
        });
        ctx.renderer = renderer;

        await renderer.init();
        if (disposed) {
          await disposeThreeResources(ctx);
          return;
        }

        const isWebGpu = Boolean(renderer.backend?.isWebGPUBackend);
        setBackendLabel(isWebGpu ? 'WebGPU' : 'WebGL2');

        const width = Math.max(240, host.clientWidth || 560);
        const height = Math.max(120, host.clientHeight || 180);

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.0));
        renderer.setSize(width, height, false);
        renderer.toneMapping = AgXToneMapping;
        renderer.toneMappingExposure = 1.12;
        renderer.setClearColor(0x000000, 0);

        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';
        host.appendChild(renderer.domElement);

        const scene = new Scene();
        scene.background = null;
        ctx.scene = scene;

        const pmremGenerator = new PMREMGenerator(renderer);
        ctx.pmremGenerator = pmremGenerator;
        const roomEnv = new RoomEnvironment();
        const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
        ctx.envTarget = envTarget;
        scene.environment = envTarget.texture;
        scene.environmentIntensity = 0.95;
        roomEnv.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => m.dispose());
          }
        });

        const camera = new PerspectiveCamera(34, width / height, 0.1, 40);
        camera.position.set(0, 0.35, 4.35);
        camera.lookAt(0, 0, 0);

        const colors = readThemeStageColors();
        const textures = createProceduralBrushedTextures();
        ctx.textures = textures;
        const materials = createStageMaterials(textures, colors.accent, colors.secondary);

        const keyLight = new DirectionalLight(0xf8fbff, 2.6);
        keyLight.position.set(3.8, 5.2, 4.5);
        const accentRim = new DirectionalLight(new Color(colors.accent), 2.1);
        accentRim.position.set(-4.5, 2.0, -3.5);
        const secondaryRim = new DirectionalLight(new Color(colors.secondary), 1.9);
        secondaryRim.position.set(4.2, -1.5, -3.5);
        const coreGlowLight = new PointLight(new Color(colors.accent), 2.2, 6.0, 2.0);
        coreGlowLight.position.set(0, 0.1, 1.2);
        scene.add(keyLight, accentRim, secondaryRim, coreGlowLight);

        const rig = buildActionSceneRig(resolvedType, materials);
        scene.add(rig.root);

        if (typeof ResizeObserver === 'function') {
          ctx.resizeObserver = new ResizeObserver((entries) => {
            if (disposed || !ctx.renderer) return;
            const rect = entries[0]?.contentRect;
            if (!rect || rect.width < 10 || rect.height < 10) return;
            camera.aspect = rect.width / rect.height;
            camera.updateProjectionMatrix();
            ctx.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.0));
            ctx.renderer.setSize(rect.width, rect.height, false);
          });
          ctx.resizeObserver.observe(host);
        }

        const startTime = performance.now();
        let lastFrameTime = startTime;

        const animate = (now) => {
          if (disposed) return;
          const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
          lastFrameTime = now;
          const elapsedSec = (now - startTime) / 1000;
          const st = liveStateRef.current;

          const liveColors = st.colors || readThemeStageColors();
          accentRim.color.set(liveColors.accent);
          secondaryRim.color.set(liveColors.secondary);
          coreGlowLight.color.set(st.phase === 'settling' ? liveColors.secondary : liveColors.accent);
          materials.coreAccent.color.set(liveColors.accent);
          materials.coreAccent.emissive.set(liveColors.accent);
          if (resolvedType !== 'speedtest') {
            materials.coreSecondary.color.set(liveColors.secondary);
            materials.coreSecondary.emissive.set(liveColors.secondary);
          }

          const isSettling = st.phase === 'settling' || st.phase === 'completed';
          const settle01 = isSettling && st.settleStartTime
            ? Math.min(1, (now - st.settleStartTime) / 1200)
            : (st.phase === 'completed' ? 1 : 0);

          rig.update(
            elapsedSec,
            {
              progress01: Math.max(0, Math.min(1, Number(st.progressPct || 0) / 100)),
              speedMbps: Number(st.speedMbps || 0),
              stage: st.stage,
              outcomeCode: st.outcomeCode,
              isSettling,
              settle01,
              accentColor: liveColors.accent,
              secondaryColor: liveColors.secondary
            },
            dt
          );

          renderer.render(scene, camera);
          ctx.rafId = requestAnimationFrame(animate);
        };

        ctx.rafId = requestAnimationFrame(animate);
      } catch {
        if (!disposed) {
          setGpuUnavailable(true);
        }
        await disposeThreeResources(ctx);
      }
    };

    boot();

    return () => {
      disposed = true;
      disposeThreeResources(ctx);
    };
  }, [resolvedType, gpuUnavailable]);

  if (gpuUnavailable) {
    return (
      <ActionStageLiteFallback
        actionType={resolvedType}
        phase={phase}
        progressPct={progressPct}
        metricValue={metricValue}
        metricUnit={metricUnit}
        metricLabel={metricLabel}
        metricDecimals={metricDecimals}
        statusLabel={statusLabel}
        compact={compact}
        reducedMotion={reducedMotion}
        className={className}
      />
    );
  }

  return (
    <div
      data-stage-type={resolvedType}
      data-stage-backend={backendLabel.toLowerCase()}
      data-scene-name={ACTION_STAGE_SCENES[resolvedType]?.name || ''}
      className={`action-stage-oled relative w-full ${compact ? 'h-36' : 'h-44 sm:h-48'} rounded-2xl bg-black border border-white/[0.12] overflow-hidden select-none shadow-[inset_0_0_32px_rgba(0,0,0,0.95)] ${className}`}
    >
      <div ref={containerRef} className="w-full h-full relative z-[1]" />
      <ActionStageOverlayHud
        actionType={resolvedType}
        phase={phase}
        progressPct={progressPct}
        metricValue={metricValue}
        metricUnit={metricUnit}
        metricLabel={metricLabel}
        metricDecimals={metricDecimals}
        statusLabel={statusLabel}
        backendLabel={`${backendLabel} · AgX`}
        compact={compact}
        reducedMotion={reducedMotion}
      />
    </div>
  );
}
