/**
 * 30 Bespoke Concept A Literal 3D Hardware & Tool Icon Sculptures (Build-Time Studio Baker)
 * Every icon maps 1:1 to a category, subcategory, or executable action in SkullNeel's PC Suite.
 */

import {
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3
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
  createConceptPart,
  normalizeIconGroup
} from '../src/utils/stage3d/primitives.mjs';

export const BAKED_ICON_IDS = [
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
  'suite_update'
];

export const EXTRA_BAKED_ICON_IDS = [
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

export const ALL_BAKED_ICON_IDS = [...BAKED_ICON_IDS, ...EXTRA_BAKED_ICON_IDS];

function buildDimmModule(mat) {
  const dimm = new Group();
  const pcb = createConceptPart(new RoundedBoxGeometry(1.56, 0.56, 0.06, 2, 0.015), mat, 'body');
  dimm.add(pcb);

  const spreader = createConceptPart(new RoundedBoxGeometry(1.58, 0.24, 0.12, 3, 0.025), mat, 'trim');
  spreader.position.y = 0.16;
  dimm.add(spreader);

  for (let i = -2.5; i <= 2.5; i += 1) {
    const ic = createConceptPart(new RoundedBoxGeometry(0.18, 0.16, 0.09, 2, 0.01), mat, 'secondary');
    ic.position.set(i * 0.24, -0.06, 0.02);
    dimm.add(ic);
  }

  for (let i = 0; i < 12; i++) {
    if (i === 6) continue;
    const px = -0.68 + i * 0.124;
    const pin = createConceptPart(new RoundedBoxGeometry(0.065, 0.10, 0.075, 1, 0.005), mat, 'heroTrim');
    pin.position.set(px, -0.27, 0);
    dimm.add(pin);
  }
  return dimm;
}

export function buildBakeIconRig(iconId, mat) {
  const g = new Group();

  switch (iconId) {
    // 1. OVERVIEW — Cockpit Instrument Dashboard Console + Dual Gauges + EKG Wave
    case 'overview': {
      const consoleBody = createConceptPart(new RoundedBoxGeometry(1.76, 1.24, 0.34, 5, 0.08), mat, 'body');
      const bezel = createConceptPart(new RoundedBoxGeometry(1.62, 1.08, 0.20, 4, 0.05), mat, 'trim');
      bezel.position.z = 0.10;

      for (const [dx, isPrimary] of [[-0.44, true], [0.44, false]]) {
        const dialRim = createConceptPart(new TorusGeometry(0.30, 0.045, 16, 40), mat, 'trim');
        dialRim.position.set(dx, 0.14, 0.22);
        const arc = createConceptPart(
          new TorusGeometry(0.22, 0.03, 12, 32, Math.PI * 1.35),
          mat,
          isPrimary ? 'heroCore' : 'heroTrim'
        );
        arc.position.set(dx, 0.14, 0.23);
        arc.rotation.z = Math.PI * 0.82;
        const needle = createConceptPart(new ConeGeometry(0.035, 0.22, 10), mat, 'heroCore');
        needle.position.set(dx + 0.05, 0.19, 0.24);
        needle.rotation.z = -0.65;
        g.add(dialRim, arc, needle);
      }

      const ekgCurve = new CatmullRomCurve3([
        new Vector3(-0.62, -0.30, 0.24),
        new Vector3(-0.28, -0.30, 0.24),
        new Vector3(-0.14, -0.14, 0.24),
        new Vector3(0.02, -0.42, 0.24),
        new Vector3(0.18, -0.20, 0.24),
        new Vector3(0.32, -0.30, 0.24),
        new Vector3(0.62, -0.30, 0.24)
      ]);
      const ekgWave = createConceptPart(new TubeGeometry(ekgCurve, 32, 0.035, 10, false), mat, 'heroCore');
      const screenGlass = createConceptPart(new RoundedBoxGeometry(1.52, 0.98, 0.04, 3, 0.02), mat, 'glass');
      screenGlass.position.z = 0.26;

      g.add(consoleBody, bezel, ekgWave, screenGlass);
      g.rotation.set(0.18, -0.26, 0);
      break;
    }

    // 2. CLEANER HUB — Bristled Hand Whisk & Angled Open Dustpan + Glowing Dust Shards
    case 'cleaner': {
      const dustpan = buildDustpanScoop(mat);
      dustpan.rotation.set(0.28, 0.35, 0);
      dustpan.position.set(0.18, -0.34, 0.08);

      for (const [dx, dy, dz, r] of [
        [0.06, -0.24, 0.20, 'heroCore'],
        [0.26, -0.26, 0.14, 'heroTrim'],
        [-0.04, -0.22, 0.04, 'heroCore']
      ]) {
        const d = createConceptPart(new RoundedBoxGeometry(0.16, 0.16, 0.16, 2, 0.02), mat, r);
        d.position.set(dx, dy, dz);
        d.rotation.set(0.3, 0.5, 0.2);
        g.add(d);
      }

      const broom = buildBroomAssembly(mat);
      broom.scale.setScalar(0.84);
      broom.rotation.set(0.16, -0.15, 0.42);
      broom.position.set(-0.34, 0.16, 0.24);

      g.add(dustpan, broom);
      g.rotation.set(0.20, -0.24, 0);
      break;
    }

    // 3. GENERAL CLEAN — Tall Sweeping Floor Broom Sweeping Wide Sparkling Swath Arc
    case 'general': {
      const broom = buildBroomAssembly(mat);
      broom.rotation.set(0.08, -0.15, -0.36);
      broom.position.set(-0.08, 0.16, 0.08);

      const sweepCurve = new CatmullRomCurve3([
        new Vector3(-0.84, -0.64, 0.20),
        new Vector3(0.0, -0.76, 0.28),
        new Vector3(0.82, -0.52, 0.10)
      ]);
      const sweepArc = createConceptPart(new TubeGeometry(sweepCurve, 28, 0.056, 12, false), mat, 'heroTrim');

      const sparkGeo = extrudeShape(makeSparkStarShape(0.24, 0.065), { depth: 0.05 });
      const sp1 = createConceptPart(sparkGeo, mat, 'heroCore');
      sp1.position.set(-0.68, -0.22, 0.22);
      const sp2 = createConceptPart(sparkGeo, mat, 'heroTrim');
      sp2.scale.setScalar(0.76);
      sp2.position.set(0.72, 0.24, 0.20);

      g.add(broom, sweepArc, sp1, sp2);
      g.rotation.set(0.16, -0.24, 0);
      break;
    }

    // 4. SYSTEM (Windows OS & DISM WinSxS) — 4-Pane Windows Emblem + Component Gear
    case 'system': {
      const gear = createConceptPart(
        extrudeShape(makeGearShape(0.66, 0.34, 12, 0.11), { depth: 0.16 }),
        mat,
        'trim'
      );
      gear.position.set(0.48, -0.38, -0.22);

      const paneGroup = new Group();
      const paneGeo = new RoundedBoxGeometry(0.62, 0.62, 0.18, 4, 0.04);
      const positions = [
        [-0.36, 0.36, 'body'],
        [0.36, 0.36, 'heroTrim'],
        [-0.36, -0.36, 'trim'],
        [0.36, -0.36, 'heroCore']
      ];
      for (const [px, py, role] of positions) {
        const pane = createConceptPart(paneGeo, mat, role);
        pane.position.set(px, py, 0.12);
        paneGroup.add(pane);
      }
      paneGroup.rotation.y = -0.22;

      g.add(gear, paneGroup);
      g.rotation.set(0.16, 0.24, 0);
      break;
    }

    // 5. BROWSER — 3D Browser Window Frame + Bite Cookie + Wiper Squeegee
    case 'browser': {
      const winBody = createConceptPart(new RoundedBoxGeometry(1.68, 1.32, 0.20, 4, 0.06), mat, 'body');
      const titleBar = createConceptPart(new RoundedBoxGeometry(1.68, 0.30, 0.24, 3, 0.04), mat, 'trim');
      titleBar.position.y = 0.52;

      for (let i = 0; i < 3; i++) {
        const dot = createConceptPart(new SphereGeometry(0.06, 14, 10), mat, i === 0 ? 'heroCore' : 'heroTrim');
        dot.position.set(-0.62 + i * 0.16, 0.52, 0.14);
        g.add(dot);
      }

      const cookie = createConceptPart(
        new CylinderGeometry(0.38, 0.38, 0.12, 28, 1, false, 0.5, Math.PI * 1.65),
        mat,
        'heroCore'
      );
      cookie.rotation.x = Math.PI / 2;
      cookie.position.set(-0.18, -0.14, 0.18);

      const wiper = createConceptPart(new RoundedBoxGeometry(0.92, 0.14, 0.16, 3, 0.03), mat, 'heroTrim');
      wiper.position.set(0.30, -0.12, 0.26);
      wiper.rotation.z = 0.65;
      const wiperHandle = createConceptPart(new CylinderGeometry(0.055, 0.055, 0.44, 16), mat, 'trim');
      wiperHandle.position.set(0.46, -0.34, 0.26);
      wiperHandle.rotation.z = -0.92;

      g.add(winBody, titleBar, cookie, wiper, wiperHandle);
      g.rotation.set(0.18, -0.26, 0);
      break;
    }

    // 6. STORAGE HUB — Cutaway M.2 NVMe SSD + Hard Drive Platter Stack
    case 'storage': {
      const hddCase = createConceptPart(new RoundedBoxGeometry(1.28, 1.54, 0.28, 4, 0.06), mat, 'body');
      hddCase.position.set(-0.14, -0.06, -0.10);
      const platter = createConceptPart(new CylinderGeometry(0.48, 0.48, 0.07, 44), mat, 'trim');
      platter.rotation.x = Math.PI / 2;
      platter.position.set(-0.14, 0.16, 0.08);
      const spindle = createConceptPart(new CylinderGeometry(0.12, 0.12, 0.12, 24), mat, 'heroCore');
      spindle.rotation.x = Math.PI / 2;
      spindle.position.set(-0.14, 0.16, 0.11);

      const nvme = createConceptPart(new RoundedBoxGeometry(1.26, 0.44, 0.12, 3, 0.025), mat, 'trim');
      nvme.position.set(0.22, -0.44, 0.22);
      nvme.rotation.z = -0.22;
      const nvmeChip = createConceptPart(new RoundedBoxGeometry(0.42, 0.28, 0.14, 2, 0.02), mat, 'heroTrim');
      nvmeChip.position.set(0.16, -0.42, 0.24);
      nvmeChip.rotation.z = -0.22;
      const m2Pins = createConceptPart(new RoundedBoxGeometry(0.14, 0.34, 0.13, 2, 0.01), mat, 'heroCore');
      m2Pins.position.set(-0.38, -0.30, 0.22);
      m2Pins.rotation.z = -0.22;

      g.add(hddCase, platter, spindle, nvme, nvmeChip, m2Pins);
      g.rotation.set(0.18, -0.28, 0);
      break;
    }

    // 7. LARGE FILES — Giant Heavyweight File Slab + Magnifying Glass
    case 'largefiles': {
      const bigFileGeo = extrudeShape(makeDocumentShape(1.06, 1.38, 0.30), { depth: 0.28, bevelThickness: 0.03, bevelSize: 0.025 });
      const bigFile = createConceptPart(bigFileGeo, mat, 'body');
      bigFile.position.set(-0.14, 0.04, -0.06);

      const bar = createConceptPart(new RoundedBoxGeometry(0.72, 0.14, 0.32, 2, 0.02), mat, 'heroCore');
      bar.position.set(-0.14, -0.18, -0.02);

      const smallFile = createConceptPart(extrudeShape(makeDocumentShape(0.42, 0.54, 0.12), { depth: 0.10 }), mat, 'secondary');
      smallFile.position.set(-0.76, -0.48, 0.18);

      const magRim = createConceptPart(new TorusGeometry(0.40, 0.065, 18, 44), mat, 'trim');
      magRim.position.set(0.44, 0.16, 0.30);
      const magLens = createConceptPart(new CylinderGeometry(0.36, 0.36, 0.05, 36), mat, 'glass');
      magLens.rotation.x = Math.PI / 2;
      magLens.position.set(0.44, 0.16, 0.30);
      const magHandle = createConceptPart(new CylinderGeometry(0.065, 0.075, 0.62, 18), mat, 'heroTrim');
      magHandle.position.set(0.80, -0.20, 0.30);
      magHandle.rotation.z = 0.78;

      g.add(bigFile, bar, smallFile, magRim, magLens, magHandle);
      g.rotation.set(0.16, -0.26, 0);
      break;
    }

    // 8. DUPLICATES — Two Identical Overlapping File Sheets + Glowing "=" Parity Bars
    case 'duplicates': {
      const docGeo = extrudeShape(makeDocumentShape(0.86, 1.14, 0.22), { depth: 0.14 });
      const docBack = createConceptPart(docGeo, mat, 'body');
      docBack.position.set(-0.34, 0.20, -0.22);

      const docFront = createConceptPart(docGeo, mat, 'trim');
      docFront.position.set(0.34, -0.18, 0.16);

      const eqTop = createConceptPart(new RoundedBoxGeometry(0.54, 0.11, 0.10, 2, 0.02), mat, 'heroCore');
      eqTop.position.set(0.34, -0.06, 0.28);
      const eqBot = createConceptPart(new RoundedBoxGeometry(0.54, 0.11, 0.10, 2, 0.02), mat, 'heroCore');
      eqBot.position.set(0.34, -0.28, 0.28);

      g.add(docBack, docFront, eqTop, eqBot);
      g.rotation.set(0.16, -0.28, 0);
      break;
    }

    // 9. SHORTCUTS — Open Folder + Broken Forged Chain Link + Repair Spark
    case 'shortcuts': {
      const folderBack = createConceptPart(new RoundedBoxGeometry(1.36, 0.96, 0.14, 4, 0.04), mat, 'body');
      folderBack.position.set(0, 0.10, -0.14);
      const folderTab = createConceptPart(new RoundedBoxGeometry(0.52, 0.20, 0.14, 3, 0.03), mat, 'trim');
      folderTab.position.set(-0.38, 0.60, -0.14);
      const folderFront = createConceptPart(new RoundedBoxGeometry(1.36, 0.78, 0.14, 4, 0.04), mat, 'secondary');
      folderFront.position.set(0, -0.06, 0.08);
      folderFront.rotation.x = 0.26;

      const linkGeo = extrudeShape(makeStadiumLinkShape(0.68, 0.38, 0.11), { depth: 0.12 });
      const linkL = createConceptPart(linkGeo, mat, 'trim');
      linkL.position.set(-0.36, -0.28, 0.34);
      linkL.rotation.z = 0.58;
      const linkR = createConceptPart(linkGeo, mat, 'heroTrim');
      linkR.position.set(0.36, 0.14, 0.36);
      linkR.rotation.z = 0.58;

      const weldSpark = createConceptPart(extrudeShape(makeSparkStarShape(0.20, 0.06), { depth: 0.06 }), mat, 'heroCore');
      weldSpark.position.set(0.0, -0.06, 0.42);

      g.add(folderBack, folderTab, folderFront, linkL, linkR, weldSpark);
      g.rotation.set(0.16, -0.26, 0);
      break;
    }

    // 10. OPTIMIZER HUB — Desktop CPU Processor Chip + Upward Turbo Boost Arrow
    case 'optimizer': {
      const pcb = createConceptPart(new RoundedBoxGeometry(1.52, 1.52, 0.14, 4, 0.04), mat, 'body');
      const ihs = createConceptPart(new RoundedBoxGeometry(1.14, 1.14, 0.18, 5, 0.06), mat, 'trim');
      ihs.position.z = 0.10;
      const dieWindow = createConceptPart(new RoundedBoxGeometry(0.54, 0.54, 0.22, 3, 0.03), mat, 'heroCore');
      dieWindow.position.z = 0.12;

      for (let i = -2; i <= 2; i++) {
        const padT = createConceptPart(new RoundedBoxGeometry(0.12, 0.10, 0.16, 1, 0.01), mat, 'heroTrim');
        padT.position.set(i * 0.24, 0.68, 0.02);
        const padB = padT.clone();
        padB.position.y = -0.68;
        g.add(padT, padB);
      }

      const arrow = createConceptPart(extrudeShape(makeArrowShape(0.46, 0.52), { depth: 0.10 }), mat, 'heroTrim');
      arrow.position.set(0.56, 0.48, 0.28);

      g.add(pcb, ihs, dieWindow, arrow);
      g.rotation.set(0.26, -0.32, 0);
      break;
    }

    // 11. RAM WORKING SET TRIM — Realistic DDR5 RAM Stick + Metallic Trimming Shears
    case 'ram': {
      const dimm1 = buildDimmModule(mat);
      dimm1.position.set(-0.08, -0.22, 0.12);
      dimm1.rotation.z = -0.04;

      const dimm2 = buildDimmModule(mat);
      dimm2.position.set(0.08, -0.06, -0.20);
      dimm2.rotation.z = -0.04;

      const shears = buildTrimmingShears(mat);
      shears.scale.setScalar(0.92);
      shears.position.set(0.04, 0.44, 0.30);
      shears.rotation.set(0.18, -0.18, -0.34);

      for (const [bx, by, bz] of [[0.32, 0.28, 0.08], [0.58, 0.34, 0.02]]) {
        const bloat = createConceptPart(new RoundedBoxGeometry(0.19, 0.22, 0.16, 2, 0.025), mat, 'heroCore');
        bloat.position.set(bx, by, bz);
        bloat.rotation.z = 0.22;
        g.add(bloat);
      }

      g.add(dimm2, dimm1, shears);
      g.rotation.set(0.22, -0.28, 0);
      break;
    }

    // 12. STARTUP — Illuminated Power Button (⏻) + Launch Chevron
    case 'startup': {
      const baseDeck = createConceptPart(new CylinderGeometry(0.76, 0.86, 0.24, 40), mat, 'body');
      baseDeck.rotation.x = Math.PI / 2;

      const powerArc = createConceptPart(
        new TorusGeometry(0.46, 0.09, 18, 44, Math.PI * 1.56),
        mat,
        'heroCore'
      );
      powerArc.rotation.z = Math.PI * 0.72;
      powerArc.position.z = 0.18;

      const powerStem = createConceptPart(new RoundedBoxGeometry(0.16, 0.52, 0.16, 3, 0.03), mat, 'heroTrim');
      powerStem.position.set(0, 0.34, 0.18);

      const launchArrow = createConceptPart(extrudeShape(makeArrowShape(0.42, 0.42), { depth: 0.10 }), mat, 'trim');
      launchArrow.position.set(0.56, 0.54, 0.22);

      g.add(baseDeck, powerArc, powerStem, launchArrow);
      g.rotation.set(0.20, -0.26, 0);
      break;
    }

    // 13. SERVICES — Twin Interlocking Gears + Stacked Service Toggle Cards
    case 'services': {
      const bigGear = createConceptPart(extrudeShape(makeGearShape(0.68, 0.32, 12, 0.12), { depth: 0.16 }), mat, 'trim');
      bigGear.position.set(-0.30, 0.26, -0.14);
      const smallGear = createConceptPart(extrudeShape(makeGearShape(0.44, 0.18, 8, 0.10), { depth: 0.16 }), mat, 'secondary');
      smallGear.position.set(0.50, 0.46, -0.10);

      for (let i = 0; i < 2; i++) {
        const y = -0.12 - i * 0.42;
        const card = createConceptPart(new RoundedBoxGeometry(1.38, 0.32, 0.18, 3, 0.04), mat, 'body');
        card.position.set(0.10, y, 0.16);
        const knob = createConceptPart(new SphereGeometry(0.11, 18, 14), mat, i === 0 ? 'heroCore' : 'heroTrim');
        knob.position.set(i === 0 ? 0.52 : -0.32, y, 0.26);
        g.add(card, knob);
      }

      g.add(bigGear, smallGear);
      g.rotation.set(0.18, -0.26, 0);
      break;
    }

    // 14. DEBLOATERS — OS Circuit Board + Extracted Telemetry Bloat Module
    case 'debloaters': {
      const board = createConceptPart(new RoundedBoxGeometry(1.56, 1.32, 0.18, 4, 0.05), mat, 'body');
      for (const y of [-0.36, 0, 0.36]) {
        const rail = createConceptPart(new RoundedBoxGeometry(1.18, 0.06, 0.20, 2, 0.01), mat, 'trim');
        rail.position.y = y;
        g.add(rail);
      }

      const bloatGroup = new Group();
      const dish = createConceptPart(new ConeGeometry(0.32, 0.28, 24, 1, true), mat, 'heroCore');
      dish.rotation.x = Math.PI;
      const chip = createConceptPart(new RoundedBoxGeometry(0.44, 0.34, 0.20, 3, 0.03), mat, 'heroTrim');
      chip.position.y = -0.22;
      bloatGroup.add(dish, chip);
      bloatGroup.position.set(0.28, 0.34, 0.38);
      bloatGroup.rotation.z = -0.24;

      g.add(board, bloatGroup);
      g.rotation.set(0.22, -0.30, 0);
      break;
    }

    // 15. GAMING ULTRA — Sculpted Pro Game Controller + Twin Strapped Rear Nitro Tanks & Flames
    case 'gaming': {
      const ctrlBody = createConceptPart(
        extrudeShape(makeControllerBodyShape(), { depth: 0.32, bevelThickness: 0.06, bevelSize: 0.05 }),
        mat,
        'body'
      );

      const dpadH = createConceptPart(new RoundedBoxGeometry(0.30, 0.10, 0.12, 2, 0.02), mat, 'trim');
      dpadH.position.set(-0.52, 0.06, 0.20);
      const dpadV = createConceptPart(new RoundedBoxGeometry(0.10, 0.30, 0.12, 2, 0.02), mat, 'trim');
      dpadV.position.set(-0.52, 0.06, 0.20);

      for (const [tx, ty] of [[-0.22, -0.14], [0.24, -0.14]]) {
        const stick = createConceptPart(new CylinderGeometry(0.13, 0.10, 0.16, 20), mat, 'trim');
        stick.rotation.x = Math.PI / 2;
        stick.position.set(tx, ty, 0.22);
        g.add(stick);
      }

      for (const [bx, by, role] of [
        [0.52, 0.16, 'heroCore'],
        [0.64, 0.04, 'heroTrim'],
        [0.52, -0.08, 'heroTrim'],
        [0.40, 0.04, 'heroCore']
      ]) {
        const btn = createConceptPart(new SphereGeometry(0.06, 14, 10), mat, role);
        btn.position.set(bx, by, 0.22);
        g.add(btn);
      }

      for (const sx of [-0.46, 0.46]) {
        const pod = buildNitroPod(mat, sx < 0);
        pod.position.set(sx, 0.34, -0.18);
        pod.rotation.set(0.28, sx > 0 ? -0.18 : 0.18, 0);
        g.add(pod);
      }

      g.add(ctrlBody, dpadH, dpadV);
      g.rotation.set(0.30, -0.44, 0.08);
      break;
    }

    // 16. APPS HUB — 2x2 Bento App Tile Grid + Installer Gear Badge
    case 'apps': {
      const tileGeo = new RoundedBoxGeometry(0.64, 0.64, 0.22, 4, 0.06);
      for (const [tx, ty, role] of [
        [-0.38, 0.38, 'trim'],
        [0.38, 0.38, 'heroCore'],
        [-0.38, -0.38, 'body'],
        [0.38, -0.38, 'trim']
      ]) {
        const tile = createConceptPart(tileGeo, mat, role);
        tile.position.set(tx, ty, 0);
        g.add(tile);
      }
      const gearBadge = createConceptPart(
        extrudeShape(makeGearShape(0.38, 0.16, 8, 0.07), { depth: 0.14 }),
        mat,
        'heroTrim'
      );
      gearBadge.position.set(0.42, -0.34, 0.24);
      g.add(gearBadge);
      g.rotation.set(0.18, -0.28, 0);
      break;
    }

    // 17. REVO DEEP UNINSTALLER — Hollow Open Steel Trash Bin + Disintegrating App Box & Dust Dump
    case 'uninstaller': {
      const binBody = createConceptPart(new CylinderGeometry(0.56, 0.42, 0.90, 26), mat, 'body');
      binBody.position.y = -0.40;
      const binHollow = createConceptPart(new CylinderGeometry(0.47, 0.44, 0.06, 26), mat, 'cavity');
      binHollow.position.y = 0.04;
      const binRim = createConceptPart(new TorusGeometry(0.56, 0.068, 16, 38), mat, 'trim');
      binRim.rotation.x = Math.PI / 2;
      binRim.position.y = 0.06;

      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const rib = createConceptPart(new RoundedBoxGeometry(0.055, 0.72, 0.055, 2, 0.01), mat, 'trim');
        rib.position.set(Math.cos(a) * 0.48, -0.40, Math.sin(a) * 0.48);
        rib.rotation.y = -a;
        g.add(rib);
      }

      const lid = createConceptPart(new CylinderGeometry(0.55, 0.55, 0.075, 28), mat, 'trim');
      lid.position.set(-0.46, 0.44, -0.24);
      lid.rotation.z = 1.05;

      const appGroup = new Group();
      const appCube = createConceptPart(new RoundedBoxGeometry(0.46, 0.46, 0.42, 3, 0.04), mat, 'heroCore');
      appGroup.add(appCube);
      for (const [tx, ty] of [[-0.10, 0.10], [0.10, 0.10], [-0.10, -0.10], [0.10, -0.10]]) {
        const microTile = createConceptPart(new RoundedBoxGeometry(0.13, 0.13, 0.08, 2, 0.015), mat, 'trim');
        microTile.position.set(tx, ty, 0.22);
        appGroup.add(microTile);
      }
      appGroup.position.set(0.12, 0.62, 0.04);
      appGroup.rotation.set(0.28, -0.32, 0.16);

      const dustVoxels = [
        [-0.18, 0.34, 0.14, 0.14, 'heroCore'],
        [0.08, 0.28, 0.20, 0.13, 'heroTrim'],
        [0.24, 0.36, -0.02, 0.11, 'heroCore'],
        [-0.04, 0.20, 0.08, 0.12, 'heroTrim'],
        [-0.22, 0.14, -0.06, 0.09, 'heroCore'],
        [0.16, 0.12, 0.16, 0.10, 'heroCore'],
        [0.02, 0.08, -0.10, 0.11, 'heroTrim'],
        [0.28, 0.24, 0.08, 0.08, 'heroTrim'],
        [-0.12, 0.06, 0.24, 0.09, 'heroCore'],
        [0.20, 0.48, 0.18, 0.08, 'heroTrim']
      ];
      for (const [sx, sy, sz, size, role] of dustVoxels) {
        const shard = createConceptPart(new RoundedBoxGeometry(size, size, size, 1, 0.01), mat, role);
        shard.position.set(sx, sy, sz);
        shard.rotation.set(sx * 4, sy * 5, sz * 3);
        g.add(shard);
      }

      g.add(binBody, binHollow, binRim, lid, appGroup);
      g.rotation.set(0.24, -0.26, 0);
      break;
    }

    // 18. WINGET STABLE UPDATES — Opened Package Delivery Crate + Rising Update Arrow
    case 'winget': {
      const crate = createConceptPart(new RoundedBoxGeometry(1.10, 0.88, 0.96, 4, 0.05), mat, 'body');
      crate.position.y = -0.28;
      const crateInner = createConceptPart(new RoundedBoxGeometry(0.92, 0.08, 0.78, 1, 0.01), mat, 'cavity');
      crateInner.position.y = 0.15;

      const flapL = createConceptPart(new RoundedBoxGeometry(0.46, 0.06, 0.88, 2, 0.015), mat, 'trim');
      flapL.position.set(-0.68, 0.28, 0);
      flapL.rotation.z = -0.52;
      const flapR = createConceptPart(new RoundedBoxGeometry(0.46, 0.06, 0.88, 2, 0.015), mat, 'trim');
      flapR.position.set(0.68, 0.28, 0);
      flapR.rotation.z = 0.52;

      const label = createConceptPart(new RoundedBoxGeometry(0.48, 0.26, 0.06, 2, 0.015), mat, 'heroTrim');
      label.position.set(-0.18, -0.32, 0.49);

      const arrow = createConceptPart(extrudeShape(makeArrowShape(0.66, 0.82), { depth: 0.16 }), mat, 'heroCore');
      arrow.position.set(0, 0.44, 0.06);

      g.add(crate, crateInner, flapL, flapR, label, arrow);
      g.rotation.set(0.22, -0.32, 0);
      break;
    }

    // 19. SCHEDULER — Desk Calendar Tile + Analog Chronometer Clock Face
    case 'scheduler': {
      const calBody = createConceptPart(new RoundedBoxGeometry(1.36, 1.32, 0.24, 4, 0.06), mat, 'body');
      const calHeader = createConceptPart(new RoundedBoxGeometry(1.36, 0.36, 0.28, 3, 0.04), mat, 'heroCore');
      calHeader.position.y = 0.48;

      for (const rx of [-0.36, 0.36]) {
        const ring = createConceptPart(new TorusGeometry(0.11, 0.035, 12, 24), mat, 'trim');
        ring.position.set(rx, 0.70, 0.04);
        g.add(ring);
      }

      const clockRim = createConceptPart(new TorusGeometry(0.44, 0.06, 16, 40), mat, 'trim');
      clockRim.position.set(0.26, -0.20, 0.20);
      const hand1 = createConceptPart(new RoundedBoxGeometry(0.055, 0.26, 0.04, 2, 0.01), mat, 'heroTrim');
      hand1.position.set(0.26, -0.09, 0.24);
      const hand2 = createConceptPart(new RoundedBoxGeometry(0.045, 0.22, 0.04, 2, 0.01), mat, 'heroCore');
      hand2.position.set(0.35, -0.20, 0.25);
      hand2.rotation.z = -1.3;

      g.add(calBody, calHeader, clockRim, hand1, hand2);
      g.rotation.set(0.18, -0.28, 0);
      break;
    }

    // 20. NETWORK HUB — Dual-Antenna Router + RJ45 Port LEDs + Signal Wave
    case 'network': {
      const routerBody = createConceptPart(new RoundedBoxGeometry(1.56, 0.42, 0.88, 4, 0.06), mat, 'body');
      routerBody.position.y = -0.34;

      for (const [ax, rot] of [[-0.56, 0.14], [0.56, -0.14]]) {
        const ant = createConceptPart(new CylinderGeometry(0.055, 0.08, 1.04, 18), mat, 'trim');
        ant.position.set(ax, 0.32, -0.20);
        ant.rotation.z = rot;
        const tip = createConceptPart(new SphereGeometry(0.09, 14, 12), mat, 'heroCore');
        tip.position.set(ax - rot * 0.5, 0.82, -0.20);
        g.add(ant, tip);
      }

      for (let i = -1.5; i <= 1.5; i += 1) {
        const led = createConceptPart(new RoundedBoxGeometry(0.16, 0.10, 0.08, 2, 0.015), mat, i > 0 ? 'heroTrim' : 'heroCore');
        led.position.set(i * 0.28, -0.34, 0.44);
        g.add(led);
      }

      const wave = createConceptPart(new TorusGeometry(0.36, 0.04, 14, 36, Math.PI * 0.8), mat, 'heroTrim');
      wave.rotation.z = Math.PI * 0.1;
      wave.position.set(0, 0.22, 0);

      g.add(routerBody, wave);
      g.rotation.set(0.22, -0.30, 0);
      break;
    }

    // 21. SOCKETS — RJ45 Ethernet Wall Jack Socket + Traffic Bars
    case 'sockets': {
      const faceplate = createConceptPart(new RoundedBoxGeometry(1.48, 1.48, 0.24, 5, 0.06), mat, 'body');
      const portMain = createConceptPart(new RoundedBoxGeometry(0.74, 0.54, 0.16, 2, 0.02), mat, 'cavity');
      portMain.position.set(0, -0.06, 0.12);
      const portNotch = createConceptPart(new RoundedBoxGeometry(0.34, 0.22, 0.16, 2, 0.02), mat, 'cavity');
      portNotch.position.set(0, 0.26, 0.12);

      for (let i = -2; i <= 2; i++) {
        const pin = createConceptPart(new RoundedBoxGeometry(0.055, 0.22, 0.18, 1, 0.005), mat, 'heroTrim');
        pin.position.set(i * 0.11, -0.14, 0.15);
        g.add(pin);
      }

      for (let i = 0; i < 3; i++) {
        const bar = createConceptPart(new RoundedBoxGeometry(0.12, 0.26 + i * 0.16, 0.12, 2, 0.02), mat, 'heroCore');
        bar.position.set(0.48 + i * 0.16, -0.38 + (i * 0.08), 0.26);
        g.add(bar);
      }

      g.add(faceplate, portMain, portNotch);
      g.rotation.set(0.18, -0.28, 0);
      break;
    }

    // 22. REPAIR (5-Step Network Stack) — Forged Wrench + Screwdriver over 5-Bar Network Stack
    case 'repair': {
      for (let i = -2; i <= 2; i++) {
        const bar = createConceptPart(
          new RoundedBoxGeometry(1.36, 0.14, 0.28, 3, 0.03),
          mat,
          i === 0 ? 'heroCore' : 'body'
        );
        bar.position.set(0, i * 0.26, -0.14);
        g.add(bar);
      }

      const spanner = createConceptPart(extrudeShape(makeSpannerShape(), { depth: 0.14 }), mat, 'trim');
      spanner.position.set(-0.08, 0, 0.18);
      spanner.rotation.z = -0.55;

      const driverShaft = createConceptPart(new CylinderGeometry(0.045, 0.035, 1.15, 16), mat, 'trim');
      driverShaft.position.set(0.10, -0.05, 0.30);
      driverShaft.rotation.z = 0.65;
      const driverGrip = createConceptPart(new CylinderGeometry(0.13, 0.11, 0.56, 20), mat, 'heroTrim');
      driverGrip.position.set(-0.34, -0.38, 0.30);
      driverGrip.rotation.z = 0.65;

      g.add(spanner, driverShaft, driverGrip);
      g.rotation.set(0.18, -0.24, 0);
      break;
    }

    // 23. WIFI — Tiered 3D Wi-Fi Signal Arcs + Physical Brass/Titanium Door Key
    case 'wifi': {
      [0.44, 0.72, 1.00].forEach((r, idx) => {
        const arc = createConceptPart(
          new TorusGeometry(r, 0.072, 18, 44, Math.PI * 0.72),
          mat,
          idx === 0 ? 'heroTrim' : (idx === 1 ? 'trim' : 'body')
        );
        arc.rotation.z = Math.PI * 0.14;
        arc.position.set(-0.10, -0.26, -0.08);
        g.add(arc);
      });
      const dot = createConceptPart(new SphereGeometry(0.14, 20, 16), mat, 'heroTrim');
      dot.position.set(-0.10, -0.34, -0.04);

      const keyGroup = new Group();
      const bow = createConceptPart(extrudeShape(makeKeyBowShape(), { depth: 0.10 }), mat, 'heroCore');
      const blade = createConceptPart(new RoundedBoxGeometry(0.76, 0.12, 0.08, 2, 0.015), mat, 'heroCore');
      blade.position.x = 0.62;
      const tooth1 = createConceptPart(new RoundedBoxGeometry(0.10, 0.16, 0.08, 2, 0.01), mat, 'heroCore');
      tooth1.position.set(0.78, -0.11, 0);
      const tooth2 = createConceptPart(new RoundedBoxGeometry(0.10, 0.12, 0.08, 2, 0.01), mat, 'heroCore');
      tooth2.position.set(0.94, -0.09, 0);
      keyGroup.add(bow, blade, tooth1, tooth2);
      keyGroup.position.set(-0.08, -0.22, 0.30);
      keyGroup.rotation.z = -0.38;

      g.add(dot, keyGroup);
      g.rotation.set(0.16, -0.24, 0);
      break;
    }

    // 24. SPEEDTEST — 270-Degree Graduated Speedometer + Needle + Down/Up Arrows
    case 'speedtest': {
      const bezel = createConceptPart(new TorusGeometry(0.92, 0.12, 24, 60), mat, 'body');
      const gaugeArc = createConceptPart(new TorusGeometry(0.74, 0.055, 16, 52, Math.PI * 1.45), mat, 'heroTrim');
      gaugeArc.rotation.z = Math.PI * 0.78;
      gaugeArc.position.z = 0.08;

      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * 1.25 - (i / 8) * Math.PI * 1.5;
        const tick = createConceptPart(new RoundedBoxGeometry(0.055, 0.14, 0.05, 1, 0.01), mat, i >= 6 ? 'heroCore' : 'trim');
        tick.position.set(Math.cos(a) * 0.60, Math.sin(a) * 0.60, 0.10);
        tick.rotation.z = a - Math.PI / 2;
        g.add(tick);
      }

      const needlePivot = new Group();
      needlePivot.rotation.z = -0.72;
      const needle = createConceptPart(new ConeGeometry(0.08, 0.72, 14), mat, 'heroCore');
      needle.position.set(0, 0.28, 0.16);
      needlePivot.add(needle);
      const hub = createConceptPart(new SphereGeometry(0.16, 20, 16), mat, 'trim');
      hub.position.z = 0.16;

      const arrowDown = createConceptPart(extrudeShape(makeArrowShape(0.32, 0.36), { depth: 0.08 }), mat, 'heroTrim');
      arrowDown.rotation.z = Math.PI;
      arrowDown.position.set(-0.24, -0.58, 0.22);
      const arrowUp = createConceptPart(extrudeShape(makeArrowShape(0.32, 0.36), { depth: 0.08 }), mat, 'heroCore');
      arrowUp.position.set(0.24, -0.58, 0.22);

      g.add(bezel, gaugeArc, needlePivot, hub, arrowDown, arrowUp);
      g.rotation.set(0.18, -0.24, 0);
      break;
    }

    // 25. SECURITY HUB — Curved Armored Shield + Solid Padlock
    case 'security': {
      const shield = createConceptPart(extrudeShape(makeShieldShape(0.95), { depth: 0.22 }), mat, 'body');
      const shieldRim = createConceptPart(extrudeShape(makeShieldShape(0.76), { depth: 0.14 }), mat, 'trim');
      shieldRim.position.z = 0.08;

      const shackle = createConceptPart(new TorusGeometry(0.24, 0.065, 16, 32, Math.PI), mat, 'trim');
      shackle.position.set(0, 0.16, 0.24);
      const lockBody = createConceptPart(new RoundedBoxGeometry(0.68, 0.56, 0.22, 4, 0.05), mat, 'heroCore');
      lockBody.position.set(0, -0.14, 0.26);

      g.add(shield, shieldRim, shackle, lockBody);
      g.rotation.set(0.16, -0.24, 0);
      break;
    }

    // 26. DNS & DOH SHIELD — Dark Crystal Internet Globe + Bright Meridians + Encrypted Shield
    case 'dns': {
      const globe = createConceptPart(new SphereGeometry(0.68, 36, 26), mat, 'glass');
      const globeCore = createConceptPart(new SphereGeometry(0.54, 28, 20), mat, 'body');

      const eq = createConceptPart(new TorusGeometry(0.70, 0.048, 14, 48), mat, 'heroTrim');
      eq.rotation.x = Math.PI / 2;
      const m1 = createConceptPart(new TorusGeometry(0.70, 0.042, 14, 48), mat, 'trim');
      const m2 = createConceptPart(new TorusGeometry(0.70, 0.042, 14, 48), mat, 'trim');
      m2.rotation.y = Math.PI / 2;

      const dohShield = createConceptPart(extrudeShape(makeShieldShape(0.50), { depth: 0.14 }), mat, 'heroCore');
      dohShield.position.set(0.42, -0.30, 0.48);
      const miniLock = createConceptPart(new TorusGeometry(0.14, 0.045, 12, 24, Math.PI), mat, 'trim');
      miniLock.position.set(0.42, -0.10, 0.56);

      g.add(globe, globeCore, eq, m1, m2, dohShield, miniLock);
      g.rotation.set(0.20, -0.26, 0);
      break;
    }

    // 27. CHECKPOINTS — Seamless Rewind Arrow (↺) Encircling Analog System Clock Face
    case 'checkpoints': {
      const clockDisc = createConceptPart(new CylinderGeometry(0.58, 0.58, 0.20, 36), mat, 'body');
      clockDisc.rotation.x = Math.PI / 2;
      const clockBezel = createConceptPart(new TorusGeometry(0.58, 0.05, 14, 40), mat, 'trim');
      clockBezel.position.z = 0.06;

      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const tick = createConceptPart(new RoundedBoxGeometry(0.055, 0.11, 0.04, 1, 0.01), mat, 'heroTrim');
        tick.position.set(Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0.12);
        tick.rotation.z = a - Math.PI / 2;
        g.add(tick);
      }

      const handH = createConceptPart(new RoundedBoxGeometry(0.075, 0.28, 0.07, 2, 0.015), mat, 'trim');
      handH.position.set(0, 0.10, 0.13);
      const handM = createConceptPart(new RoundedBoxGeometry(0.06, 0.26, 0.07, 2, 0.015), mat, 'heroTrim');
      handM.position.set(0.11, 0, 0.14);
      handM.rotation.z = -Math.PI / 2;

      const startA = -Math.PI * 0.62;
      const sweepA = Math.PI * 1.50;
      const endA = startA + sweepA;
      const rewindArc = createConceptPart(
        new TorusGeometry(0.86, 0.095, 18, 48, sweepA),
        mat,
        'heroCore'
      );
      rewindArc.rotation.z = startA;
      const arrowHead = createConceptPart(new ConeGeometry(0.24, 0.40, 16), mat, 'heroCore');
      arrowHead.position.set(Math.cos(endA) * 0.86, Math.sin(endA) * 0.86, 0);
      arrowHead.rotation.z = endA;

      g.add(clockDisc, clockBezel, handH, handM, rewindArc, arrowHead);
      g.rotation.set(0.18, -0.24, 0);
      break;
    }

    // 28. LEDGER ROLLBACK — Bound Config Ledger Book + Curved Undo Arrow (↶)
    case 'ledger_rollback': {
      const bookCover = createConceptPart(new RoundedBoxGeometry(1.16, 1.44, 0.34, 4, 0.05), mat, 'body');
      const spine = createConceptPart(new RoundedBoxGeometry(0.24, 1.46, 0.38, 3, 0.04), mat, 'trim');
      spine.position.x = -0.48;
      const pageBlock = createConceptPart(new RoundedBoxGeometry(0.94, 1.28, 0.26, 2, 0.02), mat, 'secondary');
      pageBlock.position.set(0.12, 0, 0.02);

      const undoArc = createConceptPart(new TorusGeometry(0.46, 0.075, 16, 36, Math.PI * 1.25), mat, 'heroCore');
      undoArc.position.set(0.14, 0.08, 0.30);
      undoArc.rotation.z = 0.35;
      const undoTip = createConceptPart(new ConeGeometry(0.16, 0.30, 14), mat, 'heroCore');
      undoTip.position.set(-0.24, 0.34, 0.30);
      undoTip.rotation.z = 1.95;

      g.add(bookCover, spine, pageBlock, undoArc, undoTip);
      g.rotation.set(0.20, -0.32, 0);
      break;
    }

    // 29. DIAGNOSTIC EXPORT — Rig Clipboard + Waveform + Outward Export Arrow
    case 'diag_export': {
      const board = createConceptPart(new RoundedBoxGeometry(1.20, 1.54, 0.16, 4, 0.05), mat, 'body');
      const clip = createConceptPart(new RoundedBoxGeometry(0.56, 0.22, 0.22, 3, 0.03), mat, 'trim');
      clip.position.set(0, 0.74, 0.06);

      const sheet = createConceptPart(new RoundedBoxGeometry(0.96, 1.22, 0.08, 2, 0.02), mat, 'secondary');
      sheet.position.set(0, -0.04, 0.10);

      for (let i = 0; i < 3; i++) {
        const line = createConceptPart(new RoundedBoxGeometry(0.68 - i * 0.12, 0.09, 0.06, 2, 0.01), mat, 'trim');
        line.position.set(-0.08, 0.28 - i * 0.24, 0.16);
        g.add(line);
      }

      const exportArrow = createConceptPart(extrudeShape(makeArrowShape(0.46, 0.56), { depth: 0.14 }), mat, 'heroCore');
      exportArrow.position.set(0.44, -0.38, 0.28);
      exportArrow.rotation.z = -0.78;

      g.add(board, clip, sheet, exportArrow);
      g.rotation.set(0.18, -0.26, 0);
      break;
    }

    // 31. CPU CHIP — Machined Desktop Processor IHS + Silicon Core Die + Gold Pin Perimeter
    case 'cpu_chip': {
      const substrate = createConceptPart(new RoundedBoxGeometry(1.48, 1.48, 0.16, 4, 0.04), mat, 'secondary');
      const ihs = createConceptPart(new RoundedBoxGeometry(1.16, 1.16, 0.24, 4, 0.06), mat, 'body');
      ihs.position.z = 0.14;
      const coreFrame = createConceptPart(new RoundedBoxGeometry(0.64, 0.64, 0.10, 3, 0.03), mat, 'trim');
      coreFrame.position.z = 0.26;
      const coreDie = createConceptPart(new RoundedBoxGeometry(0.46, 0.46, 0.12, 3, 0.025), mat, 'heroCore');
      coreDie.position.z = 0.29;
      g.add(substrate, ihs, coreFrame, coreDie);

      for (let i = -2; i <= 2; i++) {
        const offset = i * 0.24;
        const pinTop = createConceptPart(new RoundedBoxGeometry(0.08, 0.20, 0.09, 2, 0.015), mat, 'heroTrim');
        pinTop.position.set(offset, 0.80, -0.02);
        const pinBot = createConceptPart(new RoundedBoxGeometry(0.08, 0.20, 0.09, 2, 0.015), mat, 'heroTrim');
        pinBot.position.set(offset, -0.80, -0.02);
        const pinLeft = createConceptPart(new RoundedBoxGeometry(0.20, 0.08, 0.09, 2, 0.015), mat, 'heroTrim');
        pinLeft.position.set(-0.80, offset, -0.02);
        const pinRight = createConceptPart(new RoundedBoxGeometry(0.20, 0.08, 0.09, 2, 0.015), mat, 'heroTrim');
        pinRight.position.set(0.80, offset, -0.02);
        g.add(pinTop, pinBot, pinLeft, pinRight);
      }
      g.rotation.set(0.24, -0.28, 0.08);
      break;
    }

    // 32. GPU CARD — Flagship Dual-Fan Graphics Card Shroud + Luminous Edge Bar + PCIe Pins
    case 'gpu_card': {
      const shroud = createConceptPart(new RoundedBoxGeometry(1.88, 0.94, 0.34, 5, 0.08), mat, 'body');
      const backplate = createConceptPart(new RoundedBoxGeometry(1.82, 0.88, 0.12, 3, 0.03), mat, 'secondary');
      backplate.position.z = -0.16;
      const edgeBar = createConceptPart(new RoundedBoxGeometry(1.36, 0.09, 0.10, 2, 0.02), mat, 'heroCore');
      edgeBar.position.set(0.05, 0.44, 0.14);
      const bracket = createConceptPart(new RoundedBoxGeometry(0.10, 1.12, 0.32, 2, 0.02), mat, 'trim');
      bracket.position.set(-0.96, -0.04, 0);
      const pcieSlot = createConceptPart(new RoundedBoxGeometry(0.96, 0.14, 0.08, 2, 0.015), mat, 'heroTrim');
      pcieSlot.position.set(-0.14, -0.52, -0.04);
      g.add(shroud, backplate, edgeBar, bracket, pcieSlot);

      for (const fx of [-0.38, 0.42]) {
        const ring = createConceptPart(new TorusGeometry(0.32, 0.045, 16, 36), mat, 'trim');
        ring.position.set(fx, -0.02, 0.18);
        const well = createConceptPart(new CylinderGeometry(0.29, 0.29, 0.06, 24), mat, 'secondary');
        well.rotation.x = Math.PI / 2;
        well.position.set(fx, -0.02, 0.15);
        const hub = createConceptPart(new CylinderGeometry(0.11, 0.11, 0.10, 20), mat, 'heroCore');
        hub.rotation.x = Math.PI / 2;
        hub.position.set(fx, -0.02, 0.20);
        g.add(ring, well, hub);
        for (let b = 0; b < 7; b++) {
          const a = (b / 7) * Math.PI * 2;
          const blade = createConceptPart(new RoundedBoxGeometry(0.18, 0.06, 0.03, 1, 0.008), mat, 'trim');
          blade.position.set(fx + Math.cos(a) * 0.18, -0.02 + Math.sin(a) * 0.18, 0.19);
          blade.rotation.z = a + 0.35;
          g.add(blade);
        }
      }
      g.rotation.set(0.22, -0.30, 0.04);
      break;
    }

    // 33. MOTHERBOARD — Workstation ATX Board + VRM Armor + Socket Core + DIMM & PCIe Rails
    case 'motherboard': {
      const pcb = createConceptPart(new RoundedBoxGeometry(1.56, 1.66, 0.14, 4, 0.04), mat, 'secondary');
      const ioArmor = createConceptPart(new RoundedBoxGeometry(0.32, 0.84, 0.24, 3, 0.04), mat, 'body');
      ioArmor.position.set(-0.56, 0.30, 0.14);
      const topVrm = createConceptPart(new RoundedBoxGeometry(0.68, 0.22, 0.22, 3, 0.03), mat, 'body');
      topVrm.position.set(-0.02, 0.64, 0.14);
      const socketFrame = createConceptPart(new RoundedBoxGeometry(0.56, 0.56, 0.14, 3, 0.03), mat, 'trim');
      socketFrame.position.set(-0.08, 0.14, 0.12);
      const socketCore = createConceptPart(new RoundedBoxGeometry(0.34, 0.34, 0.16, 2, 0.02), mat, 'heroCore');
      socketCore.position.set(-0.08, 0.14, 0.16);
      const chipset = createConceptPart(new RoundedBoxGeometry(0.48, 0.44, 0.18, 3, 0.04), mat, 'body');
      chipset.position.set(0.40, -0.46, 0.14);
      const chipsetGlow = createConceptPart(new OctahedronGeometry(0.14, 0), mat, 'heroCore');
      chipsetGlow.position.set(0.40, -0.46, 0.26);
      g.add(pcb, ioArmor, topVrm, socketFrame, socketCore, chipset, chipsetGlow);

      for (let i = 0; i < 3; i++) {
        const dimmSlot = createConceptPart(new RoundedBoxGeometry(0.08, 0.72, 0.14, 2, 0.015), mat, 'heroTrim');
        dimmSlot.position.set(0.38 + i * 0.14, 0.16, 0.14);
        g.add(dimmSlot);
      }
      for (let i = 0; i < 2; i++) {
        const pcie = createConceptPart(new RoundedBoxGeometry(0.86, 0.10, 0.14, 2, 0.015), mat, 'trim');
        pcie.position.set(-0.26, -0.34 - i * 0.24, 0.13);
        g.add(pcie);
      }
      g.rotation.set(0.24, -0.28, 0.04);
      break;
    }

    // 34. CHASSIS & POWER — Armored Power Cell & Energy Core Prism
    case 'chassis_power': {
      const shell = createConceptPart(new RoundedBoxGeometry(1.52, 1.06, 0.56, 5, 0.10), mat, 'body');
      const terminal = createConceptPart(new RoundedBoxGeometry(0.22, 0.48, 0.38, 3, 0.05), mat, 'trim');
      terminal.position.set(0.82, 0, 0);
      const bezel = createConceptPart(new RoundedBoxGeometry(1.16, 0.72, 0.18, 3, 0.05), mat, 'secondary');
      bezel.position.z = 0.24;
      // Sculpted 3D lightning core (two angled prisms)
      const boltTop = createConceptPart(new ConeGeometry(0.22, 0.56, 4), mat, 'heroCore');
      boltTop.position.set(-0.06, 0.12, 0.36);
      boltTop.rotation.z = -0.34;
      const boltBot = createConceptPart(new ConeGeometry(0.22, 0.56, 4), mat, 'heroCore');
      boltBot.position.set(0.08, -0.12, 0.36);
      boltBot.rotation.z = Math.PI - 0.34;
      const meterBar = createConceptPart(new RoundedBoxGeometry(0.96, 0.08, 0.08, 2, 0.02), mat, 'heroTrim');
      meterBar.position.set(0, -0.44, 0.28);
      g.add(shell, terminal, bezel, boltTop, boltBot, meterBar);
      g.rotation.set(0.20, -0.26, 0);
      break;
    }

    // 35. HEALTH SCORE — Precision Vitality Medallion + Luminous Core Star + Calibrated Halo
    case 'health_score': {
      const outerRing = createConceptPart(new TorusGeometry(0.80, 0.12, 20, 48), mat, 'body');
      const innerBezel = createConceptPart(new TorusGeometry(0.60, 0.05, 14, 40), mat, 'trim');
      innerBezel.position.z = 0.05;
      const backPlate = createConceptPart(new CylinderGeometry(0.64, 0.68, 0.18, 36), mat, 'secondary');
      backPlate.rotation.x = Math.PI / 2;
      backPlate.position.z = -0.06;
      const progressArc = createConceptPart(new TorusGeometry(0.80, 0.075, 16, 44, Math.PI * 1.45), mat, 'heroTrim');
      progressArc.position.z = 0.11;
      progressArc.rotation.z = -Math.PI * 0.2;
      const star = createConceptPart(extrudeShape(makeSparkStarShape(0.46, 0.19), { depth: 0.20 }), mat, 'heroCore');
      star.position.z = 0.10;
      g.add(outerRing, innerBezel, backPlate, progressArc, star);
      g.rotation.set(0.18, -0.24, 0);
      break;
    }

    // 36. 3D RIG STUDIO — Spatial Isometric Machined Cube + Suspended Luminous Core Octahedron
    case 'rig_studio_3d': {
      const s = 0.56;
      const barR = 0.085;
      const barLen = s * 2 + barR;
      const edges = [
        [0, -s, -s, 0, 0, Math.PI / 2],
        [0, s, -s, 0, 0, Math.PI / 2],
        [0, -s, s, 0, 0, Math.PI / 2],
        [0, s, s, 0, 0, Math.PI / 2],
        [-s, 0, -s, 0, 0, 0],
        [s, 0, -s, 0, 0, 0],
        [-s, 0, s, 0, 0, 0],
        [s, 0, s, 0, 0, 0],
        [-s, -s, 0, Math.PI / 2, 0, 0],
        [s, -s, 0, Math.PI / 2, 0, 0],
        [-s, s, 0, Math.PI / 2, 0, 0],
        [s, s, 0, Math.PI / 2, 0, 0]
      ];
      for (const [x, y, z, rx, ry, rz] of edges) {
        const strut = createConceptPart(new CylinderGeometry(barR, barR, barLen, 14), mat, 'body');
        strut.position.set(x, y, z);
        strut.rotation.set(rx, ry, rz);
        g.add(strut);
      }
      for (const sx of [-s, s]) {
        for (const sy of [-s, s]) {
          for (const sz of [-s, s]) {
            const node = createConceptPart(new SphereGeometry(0.115, 16, 14), mat, 'trim');
            node.position.set(sx, sy, sz);
            g.add(node);
          }
        }
      }
      const coreCrystal = createConceptPart(new OctahedronGeometry(0.42, 0), mat, 'heroCore');
      const orbitRing = createConceptPart(new TorusGeometry(0.56, 0.04, 14, 36), mat, 'heroTrim');
      orbitRing.rotation.set(Math.PI / 3, Math.PI / 5, 0);
      g.add(coreCrystal, orbitRing);
      g.rotation.set(0.42, -0.58, 0.08);
      break;
    }

    // 37. SMART DRIVE — Finned NVMe M.2 Silicon Blade + Telemetry Pulse Core + Gold Fingers
    case 'smart_drive': {
      const blade = createConceptPart(new RoundedBoxGeometry(1.80, 0.78, 0.16, 4, 0.04), mat, 'secondary');
      const heatsink = createConceptPart(new RoundedBoxGeometry(1.42, 0.66, 0.22, 4, 0.05), mat, 'body');
      heatsink.position.set(-0.08, 0, 0.10);
      for (let i = -2; i <= 2; i++) {
        const rib = createConceptPart(new RoundedBoxGeometry(1.30, 0.06, 0.08, 2, 0.015), mat, 'trim');
        rib.position.set(-0.08, i * 0.12, 0.22);
        g.add(rib);
      }
      const controllerCore = createConceptPart(new RoundedBoxGeometry(0.36, 0.36, 0.16, 3, 0.03), mat, 'heroCore');
      controllerCore.position.set(0.28, 0, 0.22);
      const statusBar = createConceptPart(new RoundedBoxGeometry(0.64, 0.09, 0.09, 2, 0.02), mat, 'heroCore');
      statusBar.position.set(-0.34, 0, 0.24);
      for (let i = -2; i <= 2; i++) {
        const pin = createConceptPart(new RoundedBoxGeometry(0.18, 0.08, 0.08, 1, 0.01), mat, 'heroTrim');
        pin.position.set(0.92, i * 0.13, -0.02);
        g.add(pin);
      }
      g.add(blade, heatsink, controllerCore, statusBar);
      g.rotation.set(0.24, -0.28, 0.18);
      break;
    }

    // 38. TRIAGE SCORER — Precision Calibrated Balance Beam + Twin Pans + Luminous Fulcrum Prism
    case 'triage_scorer': {
      const base = createConceptPart(new CylinderGeometry(0.54, 0.66, 0.18, 32), mat, 'body');
      base.position.y = -0.70;
      const pillar = createConceptPart(new CylinderGeometry(0.11, 0.15, 1.32, 20), mat, 'body');
      pillar.position.y = -0.04;
      const beam = createConceptPart(new RoundedBoxGeometry(1.62, 0.14, 0.16, 3, 0.04), mat, 'trim');
      beam.position.y = 0.44;
      const fulcrum = createConceptPart(new OctahedronGeometry(0.24, 0), mat, 'heroCore');
      fulcrum.position.set(0, 0.62, 0.08);

      for (const sx of [-0.68, 0.68]) {
        const stem = createConceptPart(new CylinderGeometry(0.035, 0.035, 0.56, 12), mat, 'trim');
        stem.position.set(sx, 0.14, 0);
        const pan = createConceptPart(new CylinderGeometry(0.32, 0.20, 0.14, 24), mat, 'body');
        pan.position.set(sx, -0.16, 0);
        const panCore = createConceptPart(new CylinderGeometry(0.24, 0.24, 0.06, 24), mat, 'heroTrim');
        panCore.position.set(sx, -0.08, 0);
        g.add(stem, pan, panCore);
      }
      g.add(base, pillar, beam, fulcrum);
      g.rotation.set(0.18, -0.22, 0);
      break;
    }

    // 39. SEMANTIC MATCH — Optical Vector Magnifier Lens + Machined Handle + Luminous 4-Point Star
    case 'semantic_match': {
      const lensRing = createConceptPart(new TorusGeometry(0.62, 0.13, 20, 44), mat, 'body');
      lensRing.position.set(-0.16, 0.18, 0);
      const innerRim = createConceptPart(new TorusGeometry(0.49, 0.04, 14, 36), mat, 'trim');
      innerRim.position.set(-0.16, 0.18, 0.07);
      const lensBack = createConceptPart(new CylinderGeometry(0.50, 0.50, 0.08, 32), mat, 'secondary');
      lensBack.rotation.x = Math.PI / 2;
      lensBack.position.set(-0.16, 0.18, -0.05);
      const collar = createConceptPart(new CylinderGeometry(0.13, 0.15, 0.22, 16), mat, 'trim');
      collar.position.set(0.30, -0.28, 0);
      collar.rotation.z = Math.PI / 4;
      const handle = createConceptPart(new CylinderGeometry(0.12, 0.16, 0.78, 18), mat, 'body');
      handle.position.set(0.62, -0.60, 0);
      handle.rotation.z = Math.PI / 4;
      const star = createConceptPart(extrudeShape(makeSparkStarShape(0.34, 0.14), { depth: 0.18 }), mat, 'heroCore');
      star.position.set(-0.16, 0.18, 0.10);
      g.add(lensRing, innerRim, lensBack, collar, handle, star);
      g.rotation.set(0.18, -0.26, 0);
      break;
    }

    // 40. EXTENSIONS — Chamfered Interlocking Expansion Cartridge + Glowing Energy Core
    case 'extensions': {
      const bodyBlock = createConceptPart(new RoundedBoxGeometry(1.18, 1.18, 0.34, 5, 0.09), mat, 'body');
      const topLobe = createConceptPart(new CylinderGeometry(0.24, 0.24, 0.32, 24), mat, 'body');
      topLobe.rotation.x = Math.PI / 2;
      topLobe.position.set(0, 0.68, 0);
      const rightLobe = createConceptPart(new CylinderGeometry(0.24, 0.24, 0.32, 24), mat, 'body');
      rightLobe.rotation.x = Math.PI / 2;
      rightLobe.position.set(0.68, 0, 0);
      const coreWell = createConceptPart(new RoundedBoxGeometry(0.68, 0.68, 0.14, 3, 0.05), mat, 'secondary');
      coreWell.position.z = 0.14;
      const coreDiamond = createConceptPart(new OctahedronGeometry(0.30, 0), mat, 'heroCore');
      coreDiamond.position.z = 0.24;
      const accentRing = createConceptPart(new TorusGeometry(0.38, 0.04, 14, 32), mat, 'heroTrim');
      accentRing.position.z = 0.20;
      g.add(bodyBlock, topLobe, rightLobe, coreWell, coreDiamond, accentRing);
      g.rotation.set(0.20, -0.28, 0.06);
      break;
    }

    // 41. CRASH DOCTOR — Armored Diagnostic Cross + Glowing EKG Pulse Wave
    case 'crash_doctor': {
      const vBar = createConceptPart(new RoundedBoxGeometry(0.58, 1.58, 0.32, 4, 0.08), mat, 'body');
      const hBar = createConceptPart(new RoundedBoxGeometry(1.58, 0.58, 0.32, 4, 0.08), mat, 'body');
      const bezel = createConceptPart(new RoundedBoxGeometry(1.18, 0.42, 0.16, 3, 0.05), mat, 'secondary');
      bezel.position.z = 0.14;
      const pulsePts = [
        new Vector3(-0.62, 0, 0.26),
        new Vector3(-0.28, 0, 0.26),
        new Vector3(-0.12, 0.36, 0.28),
        new Vector3(0.08, -0.34, 0.28),
        new Vector3(0.24, 0.16, 0.26),
        new Vector3(0.38, 0, 0.26),
        new Vector3(0.62, 0, 0.26)
      ];
      const pulseCurve = new CatmullRomCurve3(pulsePts);
      const pulseTube = createConceptPart(new TubeGeometry(pulseCurve, 36, 0.065, 12, false), mat, 'heroCore');
      const centerOrb = createConceptPart(new SphereGeometry(0.14, 18, 16), mat, 'heroTrim');
      centerOrb.position.set(0, 0, 0.18);
      g.add(vBar, hBar, bezel, pulseTube, centerOrb);
      g.rotation.set(0.18, -0.24, 0);
      break;
    }

    // 42. SETTINGS — Machined 10-Tooth Aerospace Precision Cogwheel + Luminous Bearing Core
    case 'settings': {
      const gearBody = createConceptPart(
        extrudeShape(makeGearShape(0.84, 0.62, 10, 0.28), { depth: 0.34, bevelThickness: 0.05, bevelSize: 0.04 }),
        mat,
        'body'
      );
      const raceRing = createConceptPart(new TorusGeometry(0.46, 0.055, 16, 36), mat, 'trim');
      raceRing.position.z = 0.20;
      const coreRing = createConceptPart(new TorusGeometry(0.30, 0.075, 16, 36), mat, 'heroCore');
      coreRing.position.z = 0.22;
      const axle = createConceptPart(new SphereGeometry(0.18, 20, 16), mat, 'heroCore');
      axle.position.z = 0.20;
      g.add(gearBody, raceRing, coreRing, axle);
      g.rotation.set(0.22, -0.26, 0);
      break;
    }

    // 30. SUITE UPDATE — Shielded Installer Window + Downward Download Arrow (↓) + Seal
    case 'suite_update':
    default: {
      const appShield = createConceptPart(extrudeShape(makeShieldShape(0.88), { depth: 0.22 }), mat, 'body');
      const downArrow = createConceptPart(extrudeShape(makeArrowShape(0.64, 0.78), { depth: 0.16 }), mat, 'heroCore');
      downArrow.rotation.z = Math.PI;
      downArrow.position.set(0, 0.08, 0.20);

      const tray = createConceptPart(new RoundedBoxGeometry(0.92, 0.14, 0.20, 3, 0.03), mat, 'heroTrim');
      tray.position.set(0, -0.46, 0.20);

      g.add(appShield, downArrow, tray);
      g.rotation.set(0.16, -0.24, 0);
      break;
    }
  }

  return normalizeIconGroup(g, 1.92);
}
