/**
 * Precision Literal 3D Hardware & Tool Geometry Helpers (Concept A)
 * Shared cleanly between the live ActionStage3D renderer and the build-time AVIF studio baker.
 */

import {
  Box3,
  CylinderGeometry,
  ConeGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  LineSegments,
  Mesh,
  Path,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export { RoundedBoxGeometry };

export function extrudeShape(
  shape,
  { depth = 0.14, bevelThickness = 0.025, bevelSize = 0.02, bevelSegments = 3, center = true } = {}
) {
  const geo = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 24
  });
  if (center) geo.center();
  return geo;
}

export function makeGearShape(outerR, innerR, teeth, toothDepth) {
  const shape = new Shape();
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
  if (innerR > 0.02) {
    const hole = new Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return shape;
}

export function makeShieldShape(scale = 1.0) {
  const s = new Shape();
  s.moveTo(0, 0.96 * scale);
  s.lineTo(0.76 * scale, 0.72 * scale);
  s.quadraticCurveTo(0.84 * scale, -0.25 * scale, 0, -0.98 * scale);
  s.quadraticCurveTo(-0.84 * scale, -0.25 * scale, -0.76 * scale, 0.72 * scale);
  s.closePath();
  return s;
}

export function makeSpannerShape() {
  const s = new Shape();
  s.moveTo(-0.15, -0.82);
  s.lineTo(0.15, -0.82);
  s.lineTo(0.18, 0.16);
  s.lineTo(0.44, 0.42);
  s.lineTo(0.44, 0.84);
  s.lineTo(0.20, 0.90);
  s.lineTo(0.16, 0.50);
  s.lineTo(-0.16, 0.50);
  s.lineTo(-0.20, 0.90);
  s.lineTo(-0.44, 0.84);
  s.lineTo(-0.44, 0.42);
  s.lineTo(-0.18, 0.16);
  s.closePath();
  return s;
}

export function makeStadiumLinkShape(outerW = 0.82, outerH = 0.44, thickness = 0.14) {
  const s = new Shape();
  const rw = outerW / 2;
  const rh = outerH / 2;
  const r = rh;
  const straight = Math.max(0.02, rw - r);
  s.moveTo(-straight, -rh);
  s.lineTo(straight, -rh);
  s.absarc(straight, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(-straight, rh);
  s.absarc(-straight, 0, r, Math.PI / 2, Math.PI * 1.5, false);

  const hole = new Path();
  const ir = Math.max(0.04, r - thickness);
  hole.moveTo(-straight, -ir);
  hole.lineTo(straight, -ir);
  hole.absarc(straight, 0, ir, -Math.PI / 2, Math.PI / 2, false);
  hole.lineTo(-straight, ir);
  hole.absarc(-straight, 0, ir, Math.PI / 2, Math.PI * 1.5, false);
  s.holes.push(hole);
  return s;
}

export function makeArrowShape(width = 0.44, height = 0.50) {
  const s = new Shape();
  const hw = width / 2;
  const hh = height / 2;
  s.moveTo(0, hh);
  s.lineTo(hw, 0.04);
  s.lineTo(hw * 0.45, 0.04);
  s.lineTo(hw * 0.45, -hh);
  s.lineTo(-hw * 0.45, -hh);
  s.lineTo(-hw * 0.45, 0.04);
  s.lineTo(-hw, 0.04);
  s.closePath();
  return s;
}

export function makeDocumentShape(w = 0.86, h = 1.12, fold = 0.24) {
  const s = new Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw, -hh);
  s.lineTo(hw, -hh);
  s.lineTo(hw, hh - fold);
  s.lineTo(hw - fold, hh);
  s.lineTo(-hw, hh);
  s.closePath();
  return s;
}

export function makeControllerBodyShape() {
  const s = new Shape();
  s.moveTo(-0.56, 0.34);
  s.quadraticCurveTo(0, 0.42, 0.56, 0.34);
  s.quadraticCurveTo(0.86, 0.28, 0.98, -0.22);
  s.quadraticCurveTo(1.06, -0.64, 0.76, -0.70);
  s.quadraticCurveTo(0.56, -0.72, 0.38, -0.32);
  s.lineTo(-0.38, -0.32);
  s.quadraticCurveTo(-0.56, -0.72, -0.76, -0.70);
  s.quadraticCurveTo(-1.06, -0.64, -0.98, -0.22);
  s.quadraticCurveTo(-0.86, 0.28, -0.56, 0.34);
  s.closePath();
  return s;
}

export function makeKeyBowShape() {
  const s = new Shape();
  s.absarc(0, 0, 0.34, 0, Math.PI * 2, false);
  const hole = new Path();
  hole.absarc(0, 0, 0.14, 0, Math.PI * 2, true);
  s.holes.push(hole);
  return s;
}

export function makeScissorBladeShape() {
  const s = new Shape();
  s.moveTo(-0.08, -0.05);
  s.lineTo(0.86, 0.02);
  s.lineTo(0.94, 0.07);
  s.lineTo(0.70, 0.14);
  s.lineTo(-0.10, 0.10);
  s.closePath();
  return s;
}

export function makeSparkStarShape(outerR = 0.24, innerR = 0.07) {
  const s = new Shape();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

export function addWireOverlay(mesh, lineMaterial, thresholdAngle = 22) {
  if (!mesh || !mesh.geometry) return null;
  const edges = new EdgesGeometry(mesh.geometry, thresholdAngle);
  const lines = new LineSegments(edges, lineMaterial);
  lines.scale.setScalar(1.003);
  mesh.add(lines);
  return lines;
}

/**
 * Concept A part factory. Tags `userData.partRole` so the build-time 2-layer baker
 * cleanly separates `-chassis.avif` (structural metal) from Z-occluded `-core.avif`.
 */
export function createConceptPart(geometry, mat, role = 'body') {
  const material =
    role === 'cavity' ? (mat.cavityDark || mat.secondaryMetal)
    : role === 'heroCore' ? mat.corePrimary
    : role === 'heroTrim' ? mat.coreSecondary
    : role === 'trim' ? mat.trim
    : role === 'secondary' ? mat.secondaryMetal
    : role === 'glass' ? mat.glass
    : mat.chassis;

  const mesh = new Mesh(geometry, material);
  mesh.userData.partRole = role;
  if ((mat.isPhosphorWire || mat.isHoloTheme) && role !== 'cavity') {
    addWireOverlay(mesh, mat.wireMat, 22);
  }
  return mesh;
}

export function buildTrimmingShears(mat) {
  const shears = new Group();
  const bladeGeo = extrudeShape(makeScissorBladeShape(), {
    depth: 0.04,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    center: false
  });

  const topBladePivot = new Group();
  const bladeA = createConceptPart(bladeGeo, mat, 'trim');
  const shankA = createConceptPart(new RoundedBoxGeometry(0.36, 0.075, 0.05, 2, 0.01), mat, 'trim');
  shankA.position.set(-0.20, 0.06, 0.02);
  const loopA = createConceptPart(new TorusGeometry(0.16, 0.045, 14, 28), mat, 'heroTrim');
  loopA.position.set(-0.48, 0.14, 0.02);
  topBladePivot.add(bladeA, shankA, loopA);
  topBladePivot.rotation.z = 0.24;

  const botBladePivot = new Group();
  const bladeB = createConceptPart(bladeGeo, mat, 'trim');
  bladeB.scale.y = -1;
  bladeB.position.z = -0.045;
  const shankB = createConceptPart(new RoundedBoxGeometry(0.36, 0.075, 0.05, 2, 0.01), mat, 'trim');
  shankB.position.set(-0.20, -0.06, -0.025);
  const loopB = createConceptPart(new TorusGeometry(0.16, 0.045, 14, 28), mat, 'heroTrim');
  loopB.position.set(-0.48, -0.14, -0.025);
  botBladePivot.add(bladeB, shankB, loopB);
  botBladePivot.rotation.z = -0.24;

  const pivotScrew = createConceptPart(new CylinderGeometry(0.065, 0.065, 0.14, 18), mat, 'heroCore');
  pivotScrew.rotation.x = Math.PI / 2;

  shears.add(topBladePivot, botBladePivot, pivotScrew);
  shears.userData = { topBladePivot, botBladePivot };
  return shears;
}

export function buildNitroPod(mat, isPrimary = true) {
  const pod = new Group();
  const bottle = createConceptPart(
    new CylinderGeometry(0.135, 0.135, 0.50, 22),
    mat,
    isPrimary ? 'heroTrim' : 'heroCore'
  );
  bottle.rotation.x = Math.PI / 2;

  const frontDome = createConceptPart(new SphereGeometry(0.135, 18, 12), mat, 'trim');
  frontDome.position.z = 0.25;

  for (const cz of [-0.11, 0.11]) {
    const band = createConceptPart(new CylinderGeometry(0.15, 0.15, 0.055, 22), mat, 'body');
    band.rotation.x = Math.PI / 2;
    band.position.z = cz;
    pod.add(band);
  }

  const nozzle = createConceptPart(new CylinderGeometry(0.095, 0.145, 0.13, 20), mat, 'trim');
  nozzle.rotation.x = -Math.PI / 2;
  nozzle.position.z = -0.29;

  const outerFlame = createConceptPart(
    new ConeGeometry(0.16, 0.62, 18),
    mat,
    isPrimary ? 'heroCore' : 'heroTrim'
  );
  outerFlame.rotation.x = -Math.PI / 2;
  outerFlame.position.z = -0.62;

  const innerCore = createConceptPart(
    new ConeGeometry(0.085, 0.36, 14),
    mat,
    isPrimary ? 'heroTrim' : 'heroCore'
  );
  innerCore.rotation.x = -Math.PI / 2;
  innerCore.position.z = -0.50;

  pod.add(bottle, frontDome, nozzle, outerFlame, innerCore);
  pod.userData = { outerFlame, innerCore };
  return pod;
}

export function buildBroomAssembly(mat) {
  const broom = new Group();
  const handle = createConceptPart(new CylinderGeometry(0.048, 0.054, 1.18, 22), mat, 'trim');
  handle.position.y = 0.50;
  const grip = createConceptPart(new CylinderGeometry(0.072, 0.072, 0.26, 22), mat, 'body');
  grip.position.y = 1.00;
  const collar = createConceptPart(new RoundedBoxGeometry(0.46, 0.16, 0.18, 3, 0.03), mat, 'trim');
  collar.position.y = -0.06;

  for (let i = -2; i <= 2; i++) {
    const tuft = createConceptPart(
      new RoundedBoxGeometry(0.15, 0.50, 0.14, 2, 0.025),
      mat,
      Math.abs(i) === 1 ? 'heroTrim' : 'heroCore'
    );
    tuft.position.set(i * 0.14, -0.36, 0);
    tuft.rotation.z = i * 0.095;
    broom.add(tuft);
  }
  const tieBand = createConceptPart(new RoundedBoxGeometry(0.76, 0.075, 0.20, 2, 0.02), mat, 'trim');
  tieBand.position.y = -0.24;

  broom.add(handle, grip, collar, tieBand);
  return broom;
}

export function buildDustpanScoop(mat) {
  const pan = new Group();
  const bed = createConceptPart(new RoundedBoxGeometry(0.92, 0.06, 0.84, 2, 0.015), mat, 'trim');
  const innerDustBed = createConceptPart(new RoundedBoxGeometry(0.78, 0.04, 0.72, 1, 0.01), mat, 'cavity');
  innerDustBed.position.set(0, 0.035, 0.02);

  const backWall = createConceptPart(new RoundedBoxGeometry(0.92, 0.34, 0.07, 2, 0.015), mat, 'body');
  backWall.position.set(0, 0.16, -0.40);
  const wallL = createConceptPart(new RoundedBoxGeometry(0.07, 0.28, 0.80, 2, 0.015), mat, 'body');
  wallL.position.set(-0.44, 0.14, 0);
  const wallR = createConceptPart(new RoundedBoxGeometry(0.07, 0.28, 0.80, 2, 0.015), mat, 'body');
  wallR.position.set(0.44, 0.14, 0);

  const lip = createConceptPart(new RoundedBoxGeometry(0.92, 0.045, 0.10, 2, 0.01), mat, 'heroTrim');
  lip.position.set(0, 0.015, 0.44);

  const panHandle = createConceptPart(new CylinderGeometry(0.045, 0.05, 0.78, 18), mat, 'trim');
  panHandle.position.set(0, 0.48, -0.60);
  panHandle.rotation.x = 0.62;

  pan.add(bed, innerDustBed, backWall, wallL, wallR, lip, panHandle);
  return pan;
}

export function normalizeIconGroup(group, targetSpan = 1.92) {
  const box = new Box3().setFromObject(group);
  const center = new Vector3();
  const size = new Vector3();
  box.getCenter(center);
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = targetSpan / maxDim;
  group.scale.setScalar(scale);
  group.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
  return group;
}
