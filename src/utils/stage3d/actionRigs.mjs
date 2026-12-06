/**
 * 30 Dedicated Literal Concept A 3D Action Animations (Zero Duplicates)
 * Every category, subcategory, and executable action renders its matching physical
 * hardware/tool choreography using live THEME_3D_PROFILES materials.
 */

import {
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  OctahedronGeometry,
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
  buildTrimmingShears,
  buildNitroPod,
  buildBroomAssembly,
  buildDustpanScoop,
  createConceptPart
} from './primitives.mjs';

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

function createUprightDimmStick(mat) {
  const g = new Group();
  const pcb = createConceptPart(new RoundedBoxGeometry(1.56, 0.56, 0.06, 2, 0.015), mat, 'body');
  const spreader = createConceptPart(new RoundedBoxGeometry(1.58, 0.24, 0.12, 3, 0.025), mat, 'trim');
  spreader.position.y = 0.16;
  g.add(pcb, spreader);

  for (let i = -2.5; i <= 2.5; i += 1) {
    const ic = createConceptPart(new RoundedBoxGeometry(0.18, 0.16, 0.09, 2, 0.01), mat, 'secondary');
    ic.position.set(i * 0.24, -0.06, 0.02);
    g.add(ic);
  }
  for (let i = 0; i < 12; i++) {
    if (i === 6) continue;
    const pin = createConceptPart(new RoundedBoxGeometry(0.065, 0.10, 0.075, 1, 0.005), mat, 'heroTrim');
    pin.position.set(-0.68 + i * 0.124, -0.27, 0);
    g.add(pin);
  }
  return g;
}

export function buildActionRig(animId, mat) {
  const root = new Group();
  let updateFn = () => {};

  switch (animId) {
    // 1. RAM_TRIM — Twin DDR5 RAM Sticks + Metallic Trimming Shears Snipping Excess Blocks
    case 'ram_trim': {
      const slotBase = createConceptPart(new RoundedBoxGeometry(1.88, 0.16, 0.78, 4, 0.04), mat, 'body');
      slotBase.position.y = -0.68;
      root.add(slotBase);

      const dimm1 = createUprightDimmStick(mat);
      dimm1.position.set(0, -0.26, 0.16);
      const dimm2 = createUprightDimmStick(mat);
      dimm2.position.set(0, -0.18, -0.18);
      root.add(dimm1, dimm2);

      const cleanRail = createConceptPart(new RoundedBoxGeometry(1.52, 0.07, 0.10, 2, 0.015), mat, 'heroTrim');
      cleanRail.position.set(0, 0.06, 0.16);
      root.add(cleanRail);

      const bloatBlocks = [];
      for (let i = 0; i < 6; i++) {
        const blk = createConceptPart(new RoundedBoxGeometry(0.20, 0.24, 0.30, 3, 0.03), mat, 'heroCore');
        blk.userData = { baseX: -0.58 + i * 0.23, phase: i * 0.25 };
        blk.position.set(blk.userData.baseX, 0.26, 0);
        bloatBlocks.push(blk);
        root.add(blk);
      }

      const shears = buildTrimmingShears(mat);
      shears.scale.setScalar(0.86);
      shears.position.set(-0.72, 0.30, 0.30);
      shears.rotation.set(0.16, -0.14, -0.28);
      root.add(shears);

      updateFn = (t, { isSettling }) => {
        const sweep = isSettling ? 1.0 : ((t * 0.62) % 1);
        shears.position.x = isSettling ? 0.66 : (-0.72 + sweep * 1.44);
        const snip = isSettling ? 0.08 : Math.abs(Math.sin(t * 7.5)) * 0.38;
        shears.userData.topBladePivot.rotation.z = 0.08 + snip;
        shears.userData.botBladePivot.rotation.z = -0.08 - snip * 0.7;

        bloatBlocks.forEach((b, idx) => {
          const threshold = idx / bloatBlocks.length;
          const trimmed = isSettling || sweep > threshold + 0.06;
          if (trimmed) {
            const drop = isSettling ? 1.0 : Math.min(1, (sweep - threshold) * 2.4);
            b.position.y = 0.26 + drop * 0.44;
            b.rotation.set(drop * 2.0, drop * 1.5, drop * 2.2);
            b.scale.setScalar(Math.max(0.01, 1 - drop * 1.1));
          } else {
            b.position.y = 0.24 + Math.sin(t * 4 + idx) * 0.025;
            b.rotation.set(0, 0, 0);
            b.scale.setScalar(1.0);
          }
        });
        cleanRail.scale.x = isSettling ? 1.0 : Math.max(0.15, sweep);
        root.rotation.set(0.20, -0.26 + Math.sin(t * 0.45) * 0.14, 0);
      };
      break;
    }

    // 2. CLEAN — Floor Sweep Broom Sweeping Scattered Junk Into Open Aluminum Wedge Dustpan
    case 'clean': {
      const floor = createConceptPart(new RoundedBoxGeometry(2.14, 0.08, 1.24, 3, 0.025), mat, 'body');
      floor.position.y = -0.68;

      const dustpan = buildDustpanScoop(mat);
      dustpan.scale.setScalar(0.84);
      dustpan.position.set(0.68, -0.60, 0);
      dustpan.rotation.set(0, -Math.PI * 0.45, 0);

      const broomPivot = new Group();
      broomPivot.position.set(-0.24, 0.64, 0.04);
      const broom = buildBroomAssembly(mat);
      broom.scale.setScalar(0.86);
      broom.position.y = -0.82;
      broomPivot.add(broom);

      const junk = [];
      const junkGeo = new RoundedBoxGeometry(0.13, 0.13, 0.13, 2, 0.02);
      for (let i = 0; i < 8; i++) {
        const j = createConceptPart(junkGeo, mat, i % 2 === 0 ? 'heroCore' : 'heroTrim');
        j.userData = { offset: i / 8, z: ((i % 3) - 1) * 0.18 };
        junk.push(j);
        root.add(j);
      }

      const cleanStar = createConceptPart(extrudeShape(makeSparkStarShape(0.24, 0.065), { depth: 0.05 }), mat, 'heroTrim');
      cleanStar.position.set(-0.56, 0.08, 0.30);
      root.add(floor, dustpan, broomPivot, cleanStar);

      updateFn = (t, { settle01, isSettling }) => {
        if (isSettling) {
          broomPivot.rotation.z = -0.32 * (1 - settle01);
          cleanStar.scale.setScalar(0.6 + settle01 * 0.7);
          cleanStar.rotation.z = settle01 * Math.PI * 0.5;
          junk.forEach((j) => {
            j.scale.setScalar(Math.max(0.01, 1 - settle01 * 1.5));
            j.position.set(0.66, -0.52, j.userData.z * (1 - settle01));
          });
        } else {
          cleanStar.scale.setScalar(0.01);
          const swing = Math.sin(t * 4.2);
          broomPivot.rotation.z = -0.18 + swing * 0.40;
          junk.forEach((j) => {
            const p = (t * 0.68 + j.userData.offset) % 1;
            const x = -0.78 + p * 1.44;
            const arcY = p > 0.78 ? Math.sin((p - 0.78) / 0.22 * Math.PI) * 0.14 : 0;
            j.position.set(x, -0.56 + arcY, j.userData.z * (1 - p * 0.75));
            j.rotation.set(t * 3, t * 2, p * 4);
            j.scale.setScalar(p > 0.90 ? Math.max(0.02, (1 - p) * 10) : 1);
          });
        }
        root.rotation.set(0.20, -0.22, 0);
      };
      break;
    }

    // 3. UNINSTALLER — Hollow Open Trash Bin + Disintegrating 3D App Tile & Dust Dump -> Sealed Star
    case 'uninstaller': {
      const bin = createConceptPart(new CylinderGeometry(0.58, 0.42, 0.88, 26), mat, 'body');
      bin.position.y = -0.46;
      const binHollow = createConceptPart(new CylinderGeometry(0.49, 0.45, 0.06, 26), mat, 'cavity');
      binHollow.position.y = -0.02;
      const binRim = createConceptPart(new TorusGeometry(0.58, 0.065, 16, 36), mat, 'trim');
      binRim.rotation.x = Math.PI / 2;
      binRim.position.y = -0.02;

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const rib = createConceptPart(new RoundedBoxGeometry(0.055, 0.70, 0.055, 2, 0.01), mat, 'trim');
        rib.position.set(Math.cos(a) * 0.50, -0.46, Math.sin(a) * 0.50);
        rib.rotation.y = -a;
        root.add(rib);
      }

      const lidPivot = new Group();
      lidPivot.position.set(-0.56, 0.04, 0);
      const lid = createConceptPart(new CylinderGeometry(0.58, 0.58, 0.08, 28), mat, 'trim');
      lid.position.set(0.56, 0.03, 0);
      const lidHandle = createConceptPart(new RoundedBoxGeometry(0.24, 0.08, 0.14, 2, 0.015), mat, 'heroTrim');
      lidHandle.position.set(0.56, 0.09, 0);
      lidPivot.add(lid, lidHandle);

      const appGroup = new Group();
      const appCube = createConceptPart(new RoundedBoxGeometry(0.52, 0.52, 0.46, 3, 0.05), mat, 'heroCore');
      appGroup.add(appCube);
      for (const [tx, ty] of [[-0.11, 0.11], [0.11, 0.11], [-0.11, -0.11], [0.11, -0.11]]) {
        const micro = createConceptPart(new RoundedBoxGeometry(0.14, 0.14, 0.08, 2, 0.015), mat, 'trim');
        micro.position.set(tx, ty, 0.25);
        appGroup.add(micro);
      }
      appGroup.position.y = 0.62;

      const scanRing = createConceptPart(new TorusGeometry(0.48, 0.032, 12, 36), mat, 'heroTrim');
      scanRing.rotation.x = Math.PI / 2;

      const dust = [];
      const dustGeo = new RoundedBoxGeometry(0.11, 0.11, 0.11, 1, 0.015);
      for (let i = 0; i < 22; i++) {
        const d = createConceptPart(dustGeo, mat, i % 2 === 0 ? 'heroCore' : 'heroTrim');
        d.userData = {
          phase: i / 22,
          rx: ((i % 5) - 2) * 0.13,
          rz: (((i * 3) % 5) - 2) * 0.13
        };
        dust.push(d);
        root.add(d);
      }

      const purgedStar = createConceptPart(extrudeShape(makeSparkStarShape(0.28, 0.08), { depth: 0.06 }), mat, 'heroTrim');
      purgedStar.position.set(0, 0.36, 0.24);
      root.add(bin, binHollow, binRim, lidPivot, appGroup, scanRing, purgedStar);

      updateFn = (t, { settle01, isSettling }) => {
        if (isSettling) {
          lidPivot.rotation.z = 1.08 * (1 - settle01);
          appGroup.scale.setScalar(Math.max(0.01, 1 - settle01 * 1.6));
          appGroup.position.y = 0.62 - settle01 * 0.68;
          scanRing.scale.setScalar(Math.max(0.01, 1 - settle01));
          purgedStar.scale.setScalar(0.15 + settle01 * 0.95);
          purgedStar.rotation.z = settle01 * Math.PI * 0.4;
          dust.forEach((d) => {
            d.scale.setScalar(Math.max(0.01, 1 - settle01 * 1.8));
            d.position.set(d.userData.rx * 0.4, -0.18, d.userData.rz * 0.4);
          });
        } else {
          purgedStar.scale.setScalar(0.01);
          const cycle = (t * 0.55) % 1;
          lidPivot.rotation.z = 1.08;
          scanRing.position.y = 0.86 - cycle * 0.68;
          scanRing.scale.setScalar(1.0 + Math.sin(t * 10) * 0.06);
          appGroup.scale.setScalar(Math.max(0.24, 1 - cycle * 0.72));
          appGroup.position.y = 0.62 - cycle * 0.28;
          appGroup.rotation.set(0.2 + Math.sin(t * 1.2) * 0.15, -0.3 + t * 0.6, 0.1);
          dust.forEach((d) => {
            const p = (t * 0.95 + d.userData.phase) % 1;
            d.position.set(
              d.userData.rx * (1 - p * 0.72),
              0.52 - p * 0.68,
              d.userData.rz * (1 - p * 0.72)
            );
            d.rotation.set(t * 4, p * 6, 0);
            d.scale.setScalar(1 - p * 0.55);
          });
        }
        root.rotation.set(0.24, -0.26, 0);
      };
      break;
    }

    // 4. GAMING — Sculpted Pro Game Controller Firing Twin Strapped Rear Nitro Tanks & Plasma Exhaust (-Z)
    case 'gaming': {
      const ctrlGroup = new Group();
      const ctrlBody = createConceptPart(
        extrudeShape(makeControllerBodyShape(), { depth: 0.30, bevelThickness: 0.055, bevelSize: 0.045 }),
        mat,
        'body'
      );
      const dpadH = createConceptPart(new RoundedBoxGeometry(0.28, 0.09, 0.12, 2, 0.02), mat, 'trim');
      dpadH.position.set(-0.50, 0.06, 0.19);
      const dpadV = createConceptPart(new RoundedBoxGeometry(0.09, 0.28, 0.12, 2, 0.02), mat, 'trim');
      dpadV.position.set(-0.50, 0.06, 0.19);
      ctrlGroup.add(ctrlBody, dpadH, dpadV);

      for (const [tx, ty] of [[-0.22, -0.14], [0.24, -0.14]]) {
        const s = createConceptPart(new CylinderGeometry(0.12, 0.09, 0.15, 18), mat, 'trim');
        s.rotation.x = Math.PI / 2;
        s.position.set(tx, ty, 0.20);
        ctrlGroup.add(s);
      }
      for (const [bx, by, role] of [
        [0.52, 0.15, 'heroCore'],
        [0.64, 0.03, 'heroTrim'],
        [0.52, -0.09, 'heroTrim'],
        [0.40, 0.03, 'heroCore']
      ]) {
        const b = createConceptPart(new SphereGeometry(0.058, 12, 10), mat, role);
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

        const ring = createConceptPart(new TorusGeometry(0.18, 0.025, 12, 28), mat, 'heroTrim');
        pod.add(ring);
        shockRings.push(ring);
        ctrlGroup.add(pod);
      }

      root.add(ctrlGroup);

      updateFn = (t, { progress01, settle01, isSettling }) => {
        const boost = isSettling ? 0.55 + settle01 * 0.2 : 0.90 + progress01 * 0.45 + Math.sin(t * 14) * 0.15;
        pods.forEach((pod, idx) => {
          const w = 1.0 + Math.sin(t * 20 + idx) * 0.12;
          pod.userData.outerFlame.scale.set(w, boost, w);
          pod.userData.innerCore.scale.set(1.0, boost * 0.9, 1.0);
        });
        shockRings.forEach((r, idx) => {
          const p = isSettling ? 0.22 : ((t * 2.2 + idx * 0.5) % 1);
          r.position.set(0, 0, -0.46 - p * 0.48);
          r.scale.setScalar(0.70 + p * 0.80);
        });
        ctrlGroup.rotation.set(
          0.30 + Math.sin(t * 3.0) * 0.06,
          -0.44 + Math.sin(t * 1.4) * 0.14,
          0.08 + Math.sin(t * 2.5) * 0.05
        );
      };
      break;
    }

    // 5. DISM — Framed 4-Pane Windows OS Matrix + Calibration Gear Detaching Bloat Slivers
    case 'dism': {
      const backingFrame = createConceptPart(new RoundedBoxGeometry(1.48, 1.48, 0.14, 4, 0.05), mat, 'secondary');
      backingFrame.position.z = -0.10;
      const gear = createConceptPart(extrudeShape(makeGearShape(0.66, 0.32, 12, 0.11), { depth: 0.14 }), mat, 'trim');
      gear.position.set(0.50, -0.38, -0.22);
      root.add(backingFrame, gear);

      const panes = [];
      const bloatSlivers = [];
      const coords = [[-0.36, 0.36], [0.36, 0.36], [-0.36, -0.36], [0.36, -0.36]];
      coords.forEach(([x, y], idx) => {
        const pane = createConceptPart(
          new RoundedBoxGeometry(0.58, 0.58, 0.18, 4, 0.04),
          mat,
          idx === 1 || idx === 3 ? 'heroTrim' : 'trim'
        );
        pane.userData = { bx: x, by: y };
        panes.push(pane);

        const sliver = createConceptPart(new RoundedBoxGeometry(0.22, 0.22, 0.14, 2, 0.02), mat, 'heroCore');
        sliver.userData = { bx: x * 1.65, by: y * 1.65, idx };
        bloatSlivers.push(sliver);
        root.add(pane, sliver);
      });

      updateFn = (t, { progress01, settle01, isSettling }) => {
        gear.rotation.z = t * (isSettling ? 0.3 : 1.5);
        const gap = isSettling ? 0.88 : 1.08 - progress01 * 0.14 + Math.sin(t * 2.8) * 0.07;
        panes.forEach((p) => {
          p.position.set(p.userData.bx * gap, p.userData.by * gap, 0.08);
        });
        bloatSlivers.forEach((s) => {
          if (isSettling) {
            const v = Math.max(0.01, 1 - settle01 * 1.4);
            s.scale.setScalar(v);
            s.position.set(s.userData.bx * (1 + settle01 * 0.6), s.userData.by * (1 + settle01 * 0.6), 0.22);
          } else {
            const p = (t * 0.65 + s.userData.idx * 0.25) % 1;
            s.position.set(s.userData.bx * (0.85 + p * 0.6), s.userData.by * (0.85 + p * 0.6), p * 0.35);
            s.scale.setScalar(1 - p * 0.78);
            s.rotation.set(t * 2, t * 3, 0);
          }
        });
        root.rotation.set(0.18, 0.26 + Math.sin(t * 0.5) * 0.14, 0);
      };
      break;
    }

    // 6. BROWSER — 3D Desktop Browser Frame + Squeegee Wiper Clearing Cookie & Cache Discs
    case 'browser': {
      const winBody = createConceptPart(new RoundedBoxGeometry(1.76, 1.36, 0.18, 4, 0.06), mat, 'body');
      const titleBar = createConceptPart(new RoundedBoxGeometry(1.76, 0.28, 0.22, 3, 0.04), mat, 'trim');
      titleBar.position.y = 0.54;
      const wiper = createConceptPart(new RoundedBoxGeometry(0.14, 0.88, 0.16, 3, 0.02), mat, 'heroTrim');
      wiper.position.set(0, -0.10, 0.18);
      root.add(winBody, titleBar, wiper);

      const cookies = [];
      const cookieGeo = new CylinderGeometry(0.16, 0.16, 0.07, 20, 1, false, 0.4, Math.PI * 1.65);
      for (let i = 0; i < 6; i++) {
        const c = createConceptPart(cookieGeo, mat, 'heroCore');
        c.rotation.x = Math.PI / 2;
        c.userData = { cx: -0.58 + (i % 3) * 0.54, cy: i < 3 ? 0.10 : -0.34, phase: i / 6 };
        cookies.push(c);
        root.add(c);
      }

      updateFn = (t, { settle01, isSettling }) => {
        const sx = isSettling ? 0.72 : Math.sin(t * 2.6) * 0.72;
        wiper.position.x = sx;
        wiper.rotation.z = isSettling ? 0 : Math.cos(t * 2.6) * 0.14;
        cookies.forEach((c) => {
          if (isSettling) {
            c.scale.setScalar(Math.max(0.01, 1 - settle01 * 1.5));
          } else {
            const dist = Math.abs(sx - c.userData.cx);
            const pop = dist < 0.26 ? 0.18 : 1.0;
            c.position.set(c.userData.cx, c.userData.cy, 0.14);
            c.scale.setScalar(pop);
          }
        });
        root.rotation.set(0.16, -0.22 + Math.sin(t * 0.5) * 0.12, 0);
      };
      break;
    }

    // 7. SPEEDTEST — Graduated 270-Deg Speedometer Dial + Needle + Down/Up Arrows
    case 'speedtest': {
      const bezel = createConceptPart(new TorusGeometry(0.96, 0.12, 22, 60), mat, 'body');
      const arc = createConceptPart(new TorusGeometry(0.78, 0.05, 16, 52, Math.PI * 1.45), mat, 'heroTrim');
      arc.rotation.z = Math.PI * 0.78;
      arc.position.z = 0.08;
      root.add(bezel, arc);

      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * 1.25 - (i / 8) * Math.PI * 1.5;
        const tick = createConceptPart(new RoundedBoxGeometry(0.055, 0.14, 0.05, 1, 0.01), mat, i >= 6 ? 'heroCore' : 'trim');
        tick.position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.10);
        tick.rotation.z = a - Math.PI / 2;
        root.add(tick);
      }

      const needlePivot = new Group();
      const needle = createConceptPart(new ConeGeometry(0.08, 0.74, 14), mat, 'heroCore');
      needle.position.set(0, 0.28, 0.16);
      needlePivot.add(needle);
      const hub = createConceptPart(new SphereGeometry(0.16, 20, 16), mat, 'trim');
      hub.position.z = 0.16;

      const arrowDown = createConceptPart(extrudeShape(makeArrowShape(0.30, 0.34), { depth: 0.07 }), mat, 'heroTrim');
      arrowDown.rotation.z = Math.PI;
      arrowDown.position.set(-0.24, -0.56, 0.20);
      const arrowUp = createConceptPart(extrudeShape(makeArrowShape(0.30, 0.34), { depth: 0.07 }), mat, 'heroCore');
      arrowUp.position.set(0.24, -0.56, 0.20);
      root.add(needlePivot, hub, arrowDown, arrowUp);

      updateFn = (t, { speedMbps, stage, settle01, isSettling }, dt) => {
        const simSpeed = speedMbps > 0 ? speedMbps : (480 + Math.sin(t * 2.4) * 380);
        const norm = isSettling ? (1 - settle01) * 0.18 : mbpsToNormalized(simSpeed);
        const targetAngle = (135 - norm * 270) * (Math.PI / 180);
        needlePivot.rotation.z += (targetAngle - needlePivot.rotation.z) * Math.min(1, dt * 10);
        const isUp = stage === 'upload';
        arrowDown.scale.setScalar(!isUp && !isSettling ? 1.18 + Math.sin(t * 8) * 0.1 : 0.85);
        arrowUp.scale.setScalar(isUp && !isSettling ? 1.18 + Math.sin(t * 8) * 0.1 : 0.85);
        root.rotation.set(0.16, Math.sin(t * 0.45) * 0.16, 0);
      };
      break;
    }

    // 8. DNS — Dark Crystal Globe + Bright Meridians Wrapped & Sealed by Armored DoH Shield
    case 'dns': {
      const globe = new Mesh(new SphereGeometry(0.68, 32, 24), mat.glass);
      const globeCore = createConceptPart(new SphereGeometry(0.52, 24, 18), mat, 'body');
      const eq = createConceptPart(new TorusGeometry(0.70, 0.045, 12, 44), mat, 'heroTrim');
      eq.rotation.x = Math.PI / 2;
      const m1 = createConceptPart(new TorusGeometry(0.70, 0.04, 12, 44), mat, 'trim');

      const shield = createConceptPart(extrudeShape(makeShieldShape(0.62), { depth: 0.14 }), mat, 'heroCore');
      const shackle = createConceptPart(new TorusGeometry(0.24, 0.06, 14, 28, Math.PI), mat, 'trim');

      root.add(globe, globeCore, eq, m1, shield, shackle);

      let snap = 0;
      updateFn = (t, { settle01, isSettling, outcomeCode }, dt) => {
        const shouldSnap = isSettling || outcomeCode === 'SECURE_DOH_VERIFIED';
        snap = shouldSnap
          ? (isSettling ? Math.max(snap, Math.min(1, settle01 * 1.25)) : Math.min(1, snap + dt * 2.8))
          : Math.max(0, snap - dt * 2.5);

        m1.rotation.y = t * (shouldSnap ? 0.25 : 1.4);
        shield.position.set(0, -0.05, 0.82 - snap * 0.34);
        shackle.position.set(0, 0.56 - snap * 0.16, 0.82 - snap * 0.34);
        root.rotation.set(0.18, -0.20 + Math.sin(t * 0.45) * 0.14, 0);
      };
      break;
    }

    // 9. NETWORK (5-Step Stack Repair) — Forged Wrench Ratcheting Across 5 TCP/IP Bars
    case 'network': {
      const bars = [];
      for (let i = -2; i <= 2; i++) {
        const bar = createConceptPart(new RoundedBoxGeometry(1.42, 0.15, 0.28, 3, 0.03), mat, i % 2 === 0 ? 'heroTrim' : 'heroCore');
        bar.position.set(0, i * 0.26, -0.14);
        bars.push(bar);
        root.add(bar);
      }

      const spanner = createConceptPart(extrudeShape(makeSpannerShape(), { depth: 0.14 }), mat, 'trim');
      spanner.position.set(0, 0, 0.24);
      root.add(spanner);

      updateFn = (t, { isSettling }) => {
        const activeRow = Math.floor(((t * 1.8) % 5));
        bars.forEach((b, idx) => {
          const pulse = isSettling ? 1.0 : (idx <= activeRow ? 1.06 : 0.88);
          b.scale.set(pulse, 1, 1);
        });
        spanner.rotation.z = isSettling ? -0.45 : -0.45 + Math.sin(t * 5.2) * 0.35;
        spanner.position.y = isSettling ? 0 : Math.sin(t * 1.6) * 0.32;
        root.rotation.set(0.18, -0.24 + Math.sin(t * 0.5) * 0.12, 0);
      };
      break;
    }

    // 10. WINGET — Opened 2-Flap Package Crate Lifting Upgrade Arrow & Locking Seal
    case 'winget': {
      const crate = createConceptPart(new RoundedBoxGeometry(1.12, 0.88, 0.96, 4, 0.05), mat, 'body');
      crate.position.y = -0.32;
      const crateInner = createConceptPart(new RoundedBoxGeometry(0.94, 0.08, 0.78, 1, 0.01), mat, 'cavity');
      crateInner.position.y = 0.11;
      const flapL = createConceptPart(new RoundedBoxGeometry(0.46, 0.06, 0.88, 2, 0.015), mat, 'trim');
      flapL.position.set(-0.68, 0.22, 0);
      flapL.rotation.z = -0.52;
      const flapR = createConceptPart(new RoundedBoxGeometry(0.46, 0.06, 0.88, 2, 0.015), mat, 'trim');
      flapR.position.set(0.68, 0.22, 0);
      flapR.rotation.z = 0.52;

      const arrow = createConceptPart(extrudeShape(makeArrowShape(0.66, 0.80), { depth: 0.16 }), mat, 'heroCore');
      const sealStar = createConceptPart(extrudeShape(makeSparkStarShape(0.28, 0.08), { depth: 0.06 }), mat, 'heroTrim');
      root.add(crate, crateInner, flapL, flapR, arrow, sealStar);

      updateFn = (t, { isSettling }) => {
        const lift = isSettling ? 0.48 : 0.16 + (Math.sin(t * 2.8) * 0.5 + 0.5) * 0.34;
        arrow.position.set(0, lift, 0.10);
        sealStar.position.set(0.56, 0.44, 0.26);
        sealStar.scale.setScalar(isSettling ? 1.15 : 0.65 + Math.sin(t * 4) * 0.12);
        flapL.rotation.z = isSettling ? -0.15 : -0.52;
        flapR.rotation.z = isSettling ? 0.15 : 0.52;
        root.rotation.set(0.22, -0.30 + Math.sin(t * 0.5) * 0.10, 0);
      };
      break;
    }

    // 11. CHECKPOINT — Seamless Rewind Arrow (↺) Sweeping Around Analog System Clock Disc
    case 'checkpoint': {
      const clockDisc = createConceptPart(new CylinderGeometry(0.58, 0.58, 0.18, 36), mat, 'body');
      clockDisc.rotation.x = Math.PI / 2;
      const handH = createConceptPart(new RoundedBoxGeometry(0.075, 0.28, 0.07, 2, 0.015), mat, 'trim');
      handH.position.set(0, 0.10, 0.12);
      const handM = createConceptPart(new RoundedBoxGeometry(0.06, 0.25, 0.07, 2, 0.015), mat, 'heroTrim');
      handM.position.set(0.11, 0, 0.13);
      handM.rotation.z = -Math.PI / 2;

      const startA = -Math.PI * 0.62;
      const sweepA = Math.PI * 1.50;
      const endA = startA + sweepA;
      const rewindGroup = new Group();
      const rewindArc = createConceptPart(new TorusGeometry(0.86, 0.095, 18, 48, sweepA), mat, 'heroCore');
      rewindArc.rotation.z = startA;
      const tip = createConceptPart(new ConeGeometry(0.23, 0.38, 16), mat, 'heroCore');
      tip.position.set(Math.cos(endA) * 0.86, Math.sin(endA) * 0.86, 0);
      tip.rotation.z = endA;
      rewindGroup.add(rewindArc, tip);

      const snapshotPlate = new Mesh(new CylinderGeometry(0.58, 0.58, 0.06, 36), mat.glass);
      snapshotPlate.rotation.x = Math.PI / 2;

      root.add(clockDisc, handH, handM, rewindGroup, snapshotPlate);

      updateFn = (t, { isSettling }) => {
        rewindGroup.rotation.z = isSettling ? 0 : t * 1.65;
        snapshotPlate.position.z = isSettling ? 0.18 : 0.18 + Math.sin(t * 3.0) * 0.22;
        root.rotation.set(0.18, -0.24 + Math.sin(t * 0.45) * 0.12, 0);
      };
      break;
    }

    // 12. COCKPIT TELEMETRY — Dual Gauges + Live EKG Waveform
    case 'cockpit_telemetry': {
      const body = createConceptPart(new RoundedBoxGeometry(1.74, 1.20, 0.30, 5, 0.07), mat, 'body');
      const needleL = createConceptPart(new ConeGeometry(0.04, 0.28, 10), mat, 'heroCore');
      needleL.position.set(-0.44, 0.14, 0.22);
      const needleR = createConceptPart(new ConeGeometry(0.04, 0.28, 10), mat, 'heroTrim');
      needleR.position.set(0.44, 0.14, 0.22);
      const ekg = createConceptPart(new RoundedBoxGeometry(1.24, 0.10, 0.08, 2, 0.02), mat, 'heroCore');
      ekg.position.set(0, -0.28, 0.22);
      root.add(body, needleL, needleR, ekg);
      updateFn = (t, { isSettling }) => {
        needleL.rotation.z = isSettling ? -0.5 : Math.sin(t * 3.5) * 0.9;
        needleR.rotation.z = isSettling ? -0.4 : Math.cos(t * 2.8) * 0.9;
        ekg.scale.x = isSettling ? 1.0 : 0.75 + Math.abs(Math.sin(t * 6)) * 0.35;
        root.rotation.set(0.18, -0.22, 0);
      };
      break;
    }

    // 13. CLEANER HUB — Bristled Brush & Open Dustpan
    case 'cleaner_vortex_hub': {
      const pan = buildDustpanScoop(mat);
      pan.scale.setScalar(0.90);
      pan.rotation.set(0.24, 0.32, 0);
      pan.position.set(0.22, -0.36, 0.08);
      const broom = buildBroomAssembly(mat);
      broom.scale.setScalar(0.84);
      broom.position.set(-0.28, 0.24, 0.22);
      root.add(pan, broom);
      updateFn = (t, { isSettling }) => {
        broom.rotation.z = isSettling ? 0.32 : 0.32 + Math.sin(t * 4.0) * 0.28;
        root.rotation.set(0.18, -0.22, 0);
      };
      break;
    }

    // 14. STORAGE ARRAY — Spinning HDD Platter + Sweeping Actuator Arm
    case 'storage_array': {
      const hdd = createConceptPart(new RoundedBoxGeometry(1.32, 1.56, 0.28, 4, 0.06), mat, 'body');
      const platter = createConceptPart(new CylinderGeometry(0.50, 0.50, 0.08, 36), mat, 'trim');
      platter.rotation.x = Math.PI / 2;
      platter.position.set(0, 0.14, 0.18);
      const arm = createConceptPart(new RoundedBoxGeometry(0.54, 0.08, 0.10, 2, 0.02), mat, 'heroCore');
      arm.position.set(0.28, -0.22, 0.24);
      root.add(hdd, platter, arm);
      updateFn = (t, { isSettling }) => {
        platter.rotation.y = t * (isSettling ? 0.5 : 3.2);
        arm.rotation.z = isSettling ? 0.45 : 0.45 + Math.sin(t * 5.0) * 0.32;
        root.rotation.set(0.18, -0.26, 0);
      };
      break;
    }

    // 15. LARGE FILES SHRED — Oversized File + Magnifier Lens + Laser Slicer
    case 'largefiles_shred': {
      const doc = createConceptPart(extrudeShape(makeDocumentShape(1.02, 1.32, 0.28), { depth: 0.26 }), mat, 'body');
      const mag = createConceptPart(new TorusGeometry(0.42, 0.07, 16, 36), mat, 'heroTrim');
      const slicer = createConceptPart(new RoundedBoxGeometry(1.36, 0.06, 0.44, 2, 0.01), mat, 'heroCore');
      root.add(doc, mag, slicer);
      updateFn = (t, { settle01, isSettling }) => {
        mag.position.set(Math.sin(t * 2.2) * 0.35, Math.cos(t * 1.8) * 0.35, 0.28);
        slicer.position.y = isSettling ? -0.68 : Math.sin(t * 3.4) * 0.58;
        doc.scale.setScalar(isSettling ? Math.max(0.28, 1 - settle01 * 0.72) : 1.0);
        root.rotation.set(0.16, -0.24, 0);
      };
      break;
    }

    // 16. DUPLICATES DEDUPE — Twin Matching Documents & "=" Hash Beam
    case 'duplicates_dedupe': {
      const docGeo = extrudeShape(makeDocumentShape(0.84, 1.12, 0.22), { depth: 0.14 });
      const docL = createConceptPart(docGeo, mat, 'trim');
      const docR = createConceptPart(docGeo, mat, 'heroTrim');
      const eq = createConceptPart(new RoundedBoxGeometry(0.68, 0.12, 0.12, 2, 0.02), mat, 'heroCore');
      root.add(docL, docR, eq);
      updateFn = (t, { settle01, isSettling }) => {
        const sep = isSettling ? (1 - settle01) * 0.42 : 0.42 + Math.sin(t * 2.4) * 0.14;
        docL.position.set(-sep, 0, -0.06);
        docR.position.set(sep, 0, 0.08);
        docR.scale.setScalar(isSettling ? Math.max(0.02, 1 - settle01 * 1.3) : 1.0);
        eq.scale.setScalar(isSettling ? Math.max(0.1, 1 - settle01) : 1.0);
        root.rotation.set(0.16, -0.24, 0);
      };
      break;
    }

    // 17. SHORTCUTS REPAIR — Open Folder + Welding Broken Forged Chain Link
    case 'shortcuts_repair': {
      const folder = createConceptPart(new RoundedBoxGeometry(1.36, 0.92, 0.16, 4, 0.04), mat, 'body');
      const linkGeo = extrudeShape(makeStadiumLinkShape(0.68, 0.38, 0.11), { depth: 0.12 });
      const linkL = createConceptPart(linkGeo, mat, 'trim');
      const linkR = createConceptPart(linkGeo, mat, 'heroTrim');
      const spark = createConceptPart(new OctahedronGeometry(0.18, 0), mat, 'heroCore');
      root.add(folder, linkL, linkR, spark);
      updateFn = (t, { isSettling }) => {
        const gap = isSettling ? 0.20 : 0.26 + Math.sin(t * 3.5) * 0.14;
        linkL.position.set(-gap, -0.10, 0.26);
        linkL.rotation.z = 0.55;
        linkR.position.set(gap, 0.10, 0.26);
        linkR.rotation.z = 0.55;
        spark.position.set(0, 0, 0.34);
        spark.scale.setScalar(isSettling ? 0.4 : 0.8 + Math.abs(Math.sin(t * 8)) * 0.5);
        root.rotation.set(0.16, -0.24, 0);
      };
      break;
    }

    // 18. OPTIMIZER HUB — CPU Processor Lid + Turbo Boost Arrow
    case 'optimizer_cryo': {
      const pcb = createConceptPart(new RoundedBoxGeometry(1.50, 1.50, 0.14, 4, 0.04), mat, 'body');
      const ihs = createConceptPart(new RoundedBoxGeometry(1.12, 1.12, 0.18, 5, 0.06), mat, 'trim');
      ihs.position.z = 0.10;
      const arrow = createConceptPart(extrudeShape(makeArrowShape(0.48, 0.56), { depth: 0.12 }), mat, 'heroCore');
      root.add(pcb, ihs, arrow);
      updateFn = (t, { isSettling }) => {
        arrow.position.set(0, isSettling ? 0.22 : Math.sin(t * 3.2) * 0.24, 0.34);
        root.rotation.set(0.24, -0.30 + Math.sin(t * 0.5) * 0.14, 0);
      };
      break;
    }

    // 19. STARTUP IGNITION — Power Core Gate + Launch Arrow
    case 'startup_ignition': {
      const disc = createConceptPart(new CylinderGeometry(0.76, 0.86, 0.22, 36), mat, 'body');
      disc.rotation.x = Math.PI / 2;
      const powerArc = createConceptPart(new TorusGeometry(0.46, 0.09, 16, 40, Math.PI * 1.56), mat, 'heroCore');
      powerArc.rotation.z = Math.PI * 0.72;
      powerArc.position.z = 0.18;
      const stem = createConceptPart(new RoundedBoxGeometry(0.16, 0.52, 0.16, 3, 0.03), mat, 'heroTrim');
      stem.position.set(0, 0.34, 0.18);
      root.add(disc, powerArc, stem);
      updateFn = (t, { isSettling }) => {
        const s = isSettling ? 1.0 : 0.94 + Math.sin(t * 4.5) * 0.08;
        powerArc.scale.setScalar(s);
        root.rotation.set(0.20, -0.24, 0);
      };
      break;
    }

    // 20. SERVICES GRID — Interlocking Service Gears + Toggle Switch Rail
    case 'services_grid': {
      const g1 = createConceptPart(extrudeShape(makeGearShape(0.66, 0.30, 12, 0.12), { depth: 0.14 }), mat, 'trim');
      g1.position.set(-0.28, 0.22, -0.06);
      const g2 = createConceptPart(extrudeShape(makeGearShape(0.44, 0.18, 8, 0.10), { depth: 0.14 }), mat, 'heroTrim');
      g2.position.set(0.50, 0.42, -0.06);
      const toggleKnob = createConceptPart(new SphereGeometry(0.15, 16, 14), mat, 'heroCore');
      const toggleRail = createConceptPart(new RoundedBoxGeometry(1.12, 0.26, 0.16, 4, 0.08), mat, 'body');
      toggleRail.position.set(0.10, -0.42, 0.18);
      root.add(g1, g2, toggleRail, toggleKnob);
      updateFn = (t, { isSettling }) => {
        const spd = isSettling ? 0.2 : 1.4;
        g1.rotation.z = t * spd;
        g2.rotation.z = -t * spd * 1.5;
        toggleKnob.position.set(isSettling ? 0.46 : Math.sin(t * 3.0) * 0.36, -0.42, 0.28);
        root.rotation.set(0.18, -0.24, 0);
      };
      break;
    }

    // 21. DEBLOAT SWITCHBOARD — OS Board Ejecting Telemetry Antenna Module
    case 'debloat_switchboard': {
      const board = createConceptPart(new RoundedBoxGeometry(1.56, 1.32, 0.18, 4, 0.05), mat, 'body');
      const dish = createConceptPart(new ConeGeometry(0.32, 0.28, 20, 1, true), mat, 'heroCore');
      dish.rotation.x = Math.PI;
      const chip = createConceptPart(new RoundedBoxGeometry(0.44, 0.34, 0.20, 3, 0.03), mat, 'heroTrim');
      chip.position.y = -0.22;
      const bloat = new Group();
      bloat.add(dish, chip);
      root.add(board, bloat);
      updateFn = (t, { settle01, isSettling }) => {
        const lift = isSettling ? settle01 * 0.95 : (Math.sin(t * 2.6) * 0.5 + 0.5) * 0.55;
        bloat.position.set(0.24, 0.20 + lift, 0.32 + lift * 0.4);
        bloat.scale.setScalar(isSettling ? Math.max(0.05, 1 - settle01) : 1.0);
        root.rotation.set(0.20, -0.28, 0);
      };
      break;
    }

    // 22. APPS HUB — 2x2 Calibrated Bento App Tiles
    case 'apps_cartridge': {
      const tiles = [];
      const geo = new RoundedBoxGeometry(0.62, 0.62, 0.20, 4, 0.06);
      [[-0.38, 0.38, 'trim'], [0.38, 0.38, 'heroCore'], [-0.38, -0.38, 'body'], [0.38, -0.38, 'heroTrim']].forEach(([x, y, r], idx) => {
        const tile = createConceptPart(geo, mat, r);
        tile.position.set(x, y, 0);
        tile.userData = { idx };
        tiles.push(tile);
        root.add(tile);
      });
      updateFn = (t, { isSettling }) => {
        tiles.forEach((tile) => {
          tile.position.z = isSettling ? 0 : Math.sin(t * 3.2 + tile.userData.idx) * 0.14;
        });
        root.rotation.set(0.18, -0.26, 0);
      };
      break;
    }

    // 23. SCHEDULER CHRONO — Calendar Tile + Analog Chronometer Hands
    case 'scheduler_chrono': {
      const cal = createConceptPart(new RoundedBoxGeometry(1.36, 1.32, 0.24, 4, 0.06), mat, 'body');
      const hdr = createConceptPart(new RoundedBoxGeometry(1.36, 0.34, 0.28, 3, 0.04), mat, 'heroCore');
      hdr.position.y = 0.48;
      const clock = createConceptPart(new TorusGeometry(0.42, 0.055, 14, 36), mat, 'trim');
      clock.position.set(0.24, -0.20, 0.20);
      const hand = createConceptPart(new RoundedBoxGeometry(0.05, 0.28, 0.04, 2, 0.01), mat, 'heroTrim');
      hand.position.y = 0.12;
      const pivot = new Group();
      pivot.position.set(0.24, -0.20, 0.24);
      pivot.add(hand);
      root.add(cal, hdr, clock, pivot);
      updateFn = (t, { isSettling }) => {
        pivot.rotation.z = -t * (isSettling ? 0.3 : 2.8);
        root.rotation.set(0.18, -0.26, 0);
      };
      break;
    }

    // 24. NETWORK HUB — Dual-Antenna Router Pulsing Packet Bridge
    case 'network_relay_hub': {
      const router = createConceptPart(new RoundedBoxGeometry(1.54, 0.40, 0.86, 4, 0.06), mat, 'body');
      router.position.y = -0.34;
      const antL = createConceptPart(new CylinderGeometry(0.055, 0.08, 1.02, 16), mat, 'trim');
      antL.position.set(-0.54, 0.32, -0.20);
      const antR = antL.clone();
      antR.position.x = 0.54;
      const wave = createConceptPart(new TorusGeometry(0.36, 0.04, 14, 36, Math.PI * 0.8), mat, 'heroCore');
      wave.rotation.z = Math.PI * 0.1;
      wave.position.y = 0.24;
      root.add(router, antL, antR, wave);
      updateFn = (t, { isSettling }) => {
        wave.scale.setScalar(isSettling ? 1.0 : 0.85 + (Math.sin(t * 5) * 0.5 + 0.5) * 0.35);
        root.rotation.set(0.20, -0.28, 0);
      };
      break;
    }

    // 25. SOCKETS GUARD — RJ45 Port Plate + Firewall Gate + Live Traffic Bars
    case 'sockets_guard': {
      const plate = createConceptPart(new RoundedBoxGeometry(1.48, 1.48, 0.24, 5, 0.06), mat, 'body');
      const gate = createConceptPart(new RoundedBoxGeometry(0.86, 0.78, 0.22, 3, 0.03), mat, 'trim');
      const bars = [0, 1, 2].map((i) => {
        const b = createConceptPart(new RoundedBoxGeometry(0.12, 0.34 + i * 0.14, 0.12, 2, 0.02), mat, 'heroCore');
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
        root.rotation.set(0.18, -0.26, 0);
      };
      break;
    }

    // 26. WIFI CIPHER — Wi-Fi Arcs + Turning Physical Key
    case 'wifi_cipher': {
      const arcs = [0.44, 0.72, 1.00].map((r, idx) => {
        const a = createConceptPart(new TorusGeometry(r, 0.07, 16, 40, Math.PI * 0.72), mat, idx === 0 ? 'heroTrim' : 'trim');
        a.rotation.z = Math.PI * 0.14;
        a.position.set(-0.08, -0.24, -0.08);
        root.add(a);
        return a;
      });
      const key = new Group();
      const keyBow = createConceptPart(extrudeShape(makeKeyBowShape(), { depth: 0.10 }), mat, 'heroCore');
      const keyBlade = createConceptPart(new RoundedBoxGeometry(0.72, 0.12, 0.08, 2, 0.015), mat, 'heroCore');
      keyBlade.position.x = 0.56;
      key.add(keyBow, keyBlade);
      key.position.set(-0.08, -0.22, 0.30);
      root.add(key);
      updateFn = (t, { isSettling }) => {
        key.rotation.z = isSettling ? -0.38 : -0.38 + Math.sin(t * 3.0) * 0.28;
        arcs.forEach((a, idx) => {
          a.scale.setScalar(isSettling ? 1.0 : 0.92 + Math.sin(t * 4.5 - idx) * 0.12);
        });
        root.rotation.set(0.16, -0.24, 0);
      };
      break;
    }

    // 27. SECURITY BASTION — Armored Shield + Locking Padlock Shackle
    case 'security_bastion': {
      const shield = createConceptPart(extrudeShape(makeShieldShape(0.95), { depth: 0.22 }), mat, 'body');
      const lockBody = createConceptPart(new RoundedBoxGeometry(0.68, 0.54, 0.22, 4, 0.05), mat, 'heroCore');
      lockBody.position.set(0, -0.14, 0.24);
      const shackle = createConceptPart(new TorusGeometry(0.24, 0.065, 16, 32, Math.PI), mat, 'trim');
      root.add(shield, lockBody, shackle);
      updateFn = (t, { isSettling }) => {
        shackle.position.set(0, isSettling ? 0.14 : 0.28 + Math.sin(t * 2.5) * 0.12, 0.24);
        root.rotation.set(0.16, -0.24, 0);
      };
      break;
    }

    // 28. LEDGER ROLLBACK — Bound Config Ledger Book + Undo Arrow
    case 'ledger_rollback': {
      const book = createConceptPart(new RoundedBoxGeometry(1.16, 1.44, 0.34, 4, 0.05), mat, 'body');
      const spine = createConceptPart(new RoundedBoxGeometry(0.24, 1.46, 0.38, 3, 0.04), mat, 'trim');
      spine.position.x = -0.48;
      const undoArc = createConceptPart(new TorusGeometry(0.46, 0.075, 16, 36, Math.PI * 1.25), mat, 'heroCore');
      undoArc.position.set(0.14, 0.08, 0.30);
      root.add(book, spine, undoArc);
      updateFn = (t, { isSettling }) => {
        undoArc.rotation.z = isSettling ? 0.35 : -t * 2.2;
        root.rotation.set(0.20, -0.30, 0);
      };
      break;
    }

    // 29. DIAGNOSTIC EXPORT — Clipboard + Redacted Lines + Export Arrow
    case 'diag_export': {
      const board = createConceptPart(new RoundedBoxGeometry(1.20, 1.54, 0.16, 4, 0.05), mat, 'body');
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
        root.rotation.set(0.18, -0.26, 0);
      };
      break;
    }

    // 30. SUITE UPDATE — Shielded Installer Window + Download Arrow -> Checksum Tray
    case 'suite_update':
    default: {
      const shield = createConceptPart(extrudeShape(makeShieldShape(0.88), { depth: 0.22 }), mat, 'body');
      const downArrow = createConceptPart(extrudeShape(makeArrowShape(0.64, 0.78), { depth: 0.16 }), mat, 'heroCore');
      downArrow.rotation.z = Math.PI;
      const tray = createConceptPart(new RoundedBoxGeometry(0.92, 0.14, 0.20, 3, 0.03), mat, 'heroTrim');
      tray.position.set(0, -0.46, 0.20);
      root.add(shield, downArrow, tray);
      updateFn = (t, { isSettling }) => {
        downArrow.position.set(0, isSettling ? 0.02 : 0.16 + Math.sin(t * 3.0) * 0.14, 0.22);
        root.rotation.set(0.16, -0.24, 0);
      };
      break;
    }
  }

  return { root, update: updateFn };
}
