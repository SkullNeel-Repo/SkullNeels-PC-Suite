import * as THREE from 'three';

export const STUDIO_FINISHES = {
  'forged-carbon': {
    id: 'forged-carbon',
    label: 'Forged Carbon',
    bgHex: 0x0b0f17,
    chassisHex: 0x1b212e,
    shroudHex: 0x2f3848,
    pcbHex: 0x121923,
    accentHex: 0xff6b2b,
    secondaryHex: 0x22f3c4,
    copperHex: 0xc87444
  },
  'glass-smoked-satin': {
    id: 'glass-smoked-satin',
    label: 'Smoked Satin',
    bgHex: 0x0d1728,
    chassisHex: 0x1e2f48,
    shroudHex: 0x455c7a,
    pcbHex: 0x132238,
    accentHex: 0x7dd3fc,
    secondaryHex: 0xbae6fd,
    copperHex: 0xd49468
  },
  'brushed-titanium': {
    id: 'brushed-titanium',
    label: 'Brushed Titanium',
    bgHex: 0x12161e,
    chassisHex: 0x2b323f,
    shroudHex: 0x8e99aa,
    pcbHex: 0x19202b,
    accentHex: 0x38bdf8,
    secondaryHex: 0xf59e0b,
    copperHex: 0xd98a54
  }
};

export const CAMERA_PRESETS = {
  hero: { label: 'Hero 3/4', position: [5.4, 3.8, 5.8], target: [0, 1.05, 0] },
  top: { label: 'PCB Layout', position: [0.1, 7.6, 2.2], target: [0, 0.7, 0] },
  gpu: { label: 'GPU Shroud', position: [3.6, 1.8, 4.4], target: [0.1, 0.85, 0.85] },
  thermal: { label: 'Thermal Core', position: [-3.9, 3.2, 3.8], target: [-0.35, 1.45, -0.35] }
};

function createRoundedRectShape(width, depth, radius) {
  const w = width / 2;
  const h = depth / 2;
  const r = Math.min(radius, w, h);
  const shape = new THREE.Shape();
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);
  return shape;
}

export function createProceduralPcbTextures(maxAnisotropy) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  ctx.fillStyle = '#131b26';
  ctx.fillRect(0, 0, size, size);

  // Subtle circuit bus traces
  ctx.strokeStyle = '#1f2e42';
  ctx.lineWidth = 2;
  for (let i = 16; i < size; i += 24) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size * 0.42, i);
    ctx.lineTo(size * 0.48, i + 12);
    ctx.lineTo(size, i + 12);
    ctx.stroke();
  }

  // Gold solder pads and copper micro-vias
  ctx.fillStyle = '#b48a4e';
  for (let x = 28; x < size - 20; x += 44) {
    for (let y = 28; y < size - 20; y += 44) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bump/roughness map (grayscale linear)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);
  bCtx.strokeStyle = '#c8c8c8';
  bCtx.lineWidth = 2.5;
  for (let i = 16; i < size; i += 24) {
    bCtx.beginPath();
    bCtx.moveTo(0, i);
    bCtx.lineTo(size * 0.42, i);
    bCtx.lineTo(size * 0.48, i + 12);
    bCtx.lineTo(size, i + 12);
    bCtx.stroke();
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.anisotropy = maxAnisotropy;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.anisotropy = maxAnisotropy;

  return { colorTex, bumpTex };
}

export function createBrushedMetalTexture(maxAnisotropy) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 1) {
    const v = 104 + ((y * 37) % 44);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildFanRotorGroup(radius, bladeCount, bladeMat, hubMat) {
  const rotor = new THREE.Group();
  const hubPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(radius * 0.36, 0.0),
    new THREE.Vector2(radius * 0.34, 0.09),
    new THREE.Vector2(radius * 0.24, 0.13),
    new THREE.Vector2(0.0, 0.13)
  ];
  const hubGeo = new THREE.LatheGeometry(hubPoints, 24);
  const hubMesh = new THREE.Mesh(hubGeo, hubMat);
  rotor.add(hubMesh);

  const bladeGeo = new THREE.BoxGeometry(radius * 0.62, 0.025, radius * 0.22);
  for (let i = 0; i < bladeCount; i += 1) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(Math.cos(angle) * radius * 0.56, 0.055, Math.sin(angle) * radius * 0.56);
    blade.rotation.y = -angle;
    blade.rotation.x = 0.42;
    rotor.add(blade);
  }
  return rotor;
}

/**
 * Builds the composite multi-part 3D workstation rig grounded at y = 0.
 * Returns handles for live finishes, exploded-view damping, fan spin, and clean disposal.
 */
export function buildHardwareRigAssembly(finishId = 'forged-carbon', maxAnisotropy = 4, castShadows = true) {
  const finish = STUDIO_FINISHES[finishId] || STUDIO_FINISHES['forged-carbon'];
  const root = new THREE.Group();
  root.name = 'HardwareRigRoot';

  const { colorTex: pcbColorTex, bumpTex: pcbBumpTex } = createProceduralPcbTextures(maxAnisotropy);
  const brushedTex = createBrushedMetalTexture(maxAnisotropy);
  const shadowTex = createContactShadowTexture();

  // Shared PBR Materials with deliberate roughness (>= 0.25) & metalness contrast across adjacent parts
  const materials = {
    chassis: new THREE.MeshPhysicalMaterial({
      color: finish.chassisHex,
      roughness: 0.62,
      metalness: 0.32,
      bumpMap: brushedTex,
      bumpScale: 0.012,
      clearcoat: 0.25,
      clearcoatRoughness: 0.45
    }),
    shroudMetal: new THREE.MeshPhysicalMaterial({
      color: finish.shroudHex,
      roughness: 0.24,
      metalness: 0.9,
      bumpMap: brushedTex,
      bumpScale: 0.008,
      anisotropy: 0.65
    }),
    mattePolymer: new THREE.MeshStandardMaterial({
      color: 0x161b24,
      roughness: 0.78,
      metalness: 0.1
    }),
    pcb: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pcbColorTex,
      bumpMap: pcbBumpTex,
      bumpScale: 0.015,
      roughness: 0.74,
      metalness: 0.12
    }),
    copper: new THREE.MeshStandardMaterial({
      color: finish.copperHex,
      roughness: 0.22,
      metalness: 0.94
    }),
    finAluminum: new THREE.MeshStandardMaterial({
      color: 0x9aa6b8,
      roughness: 0.28,
      metalness: 0.88
    }),
    accentEmissive: new THREE.MeshStandardMaterial({
      color: finish.accentHex,
      emissive: finish.accentHex,
      emissiveIntensity: 1.35,
      roughness: 0.25,
      metalness: 0.2
    }),
    secondaryEmissive: new THREE.MeshStandardMaterial({
      color: finish.secondaryHex,
      emissive: finish.secondaryHex,
      emissiveIntensity: 1.1,
      roughness: 0.28,
      metalness: 0.15
    })
  };

  // Soft radial contact shadow plane grounded directly beneath the chassis
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.52,
    depthWrite: false
  });
  const contactShadow = new THREE.Mesh(new THREE.CircleGeometry(4.4, 48), contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.004;
  root.add(contactShadow);

  // 1. Grounded Chassis Plinth (bottom-center flush at y = 0)
  const plinthGroup = new THREE.Group();
  plinthGroup.name = 'ChassisPlinth';
  const plinthShape = createRoundedRectShape(4.6, 4.1, 0.28);
  const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 3
  });
  plinthGeo.rotateX(-Math.PI / 2);
  const plinthMesh = new THREE.Mesh(plinthGeo, materials.chassis);
  plinthMesh.position.y = 0.04;
  plinthMesh.castShadow = castShadows;
  plinthMesh.receiveShadow = castShadows;
  plinthGroup.add(plinthMesh);

  // Rubber isolation feet at corners (grounded at y = 0)
  const footGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.06, 20);
  const footOffsets = [
    [-1.95, 0.03, -1.7],
    [1.95, 0.03, -1.7],
    [-1.95, 0.03, 1.7],
    [1.95, 0.03, 1.7]
  ];
  for (const [fx, fy, fz] of footOffsets) {
    const foot = new THREE.Mesh(footGeo, materials.mattePolymer);
    foot.position.set(fx, fy, fz);
    plinthGroup.add(foot);
  }
  root.add(plinthGroup);

  // 2. Motherboard & VRM Deck Layer
  const boardGroup = new THREE.Group();
  boardGroup.name = 'MotherboardLayer';
  const pcbMesh = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.1, 3.6), materials.pcb);
  pcbMesh.position.y = 0.35;
  pcbMesh.castShadow = castShadows;
  pcbMesh.receiveShadow = castShadows;
  boardGroup.add(pcbMesh);

  // Rear I/O Armor Shroud (beveled extrude)
  const ioShape = createRoundedRectShape(0.68, 2.25, 0.08);
  const ioGeo = new THREE.ExtrudeGeometry(ioShape, {
    depth: 0.52,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  ioGeo.rotateX(-Math.PI / 2);
  const ioMesh = new THREE.Mesh(ioGeo, materials.shroudMetal);
  ioMesh.position.set(-1.62, 0.43, -0.45);
  ioMesh.castShadow = castShadows;
  boardGroup.add(ioMesh);

  // Top VRM Heatsink with accent strip
  const vrmBlock = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.34, 0.42), materials.shroudMetal);
  vrmBlock.position.set(-0.22, 0.57, -1.48);
  vrmBlock.castShadow = castShadows;
  boardGroup.add(vrmBlock);

  const vrmStrip = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.05, 0.07), materials.accentEmissive);
  vrmStrip.position.set(-0.22, 0.76, -1.48);
  boardGroup.add(vrmStrip);

  // Chipset Heatsink Plate
  const chipsetPlate = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.95), materials.shroudMetal);
  chipsetPlate.position.set(1.25, 0.47, 1.08);
  boardGroup.add(chipsetPlate);
  root.add(boardGroup);

  // 3. NVMe M.2 Shield Layer (explodable)
  const nvmeGroup = new THREE.Group();
  nvmeGroup.name = 'NvmeShieldLayer';
  const nvmeBase = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.06, 0.34), materials.mattePolymer);
  nvmeBase.position.set(-0.35, 0.44, 0.38);
  const nvmeCap = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.09, 0.32), materials.shroudMetal);
  nvmeCap.position.set(-0.35, 0.51, 0.38);
  const nvmeLed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.025, 0.04), materials.secondaryEmissive);
  nvmeLed.position.set(-0.35, 0.565, 0.38);
  nvmeGroup.add(nvmeBase, nvmeCap, nvmeLed);
  root.add(nvmeGroup);

  // 4. CPU Cooler Tower Assembly (Coldplate + 4 TubeGeometry Copper Heatpipes + 28 InstancedMesh Fins + Lathe Shroud + Fan)
  const cpuGroup = new THREE.Group();
  cpuGroup.name = 'CpuCoolerLayer';
  cpuGroup.position.set(-0.42, 0.4, -0.45);

  // Copper coldplate
  const coldplate = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.92), materials.copper);
  coldplate.position.y = 0.07;
  coldplate.castShadow = castShadows;
  cpuGroup.add(coldplate);

  // 4 curved copper heatpipes via TubeGeometry
  const pipeOffsets = [-0.28, -0.1, 0.1, 0.28];
  for (const oz of pipeOffsets) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.36, 1.62, oz),
      new THREE.Vector3(-0.4, 0.72, oz),
      new THREE.Vector3(-0.22, 0.12, oz),
      new THREE.Vector3(0.22, 0.12, oz),
      new THREE.Vector3(0.4, 0.72, oz),
      new THREE.Vector3(0.36, 1.62, oz)
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.045, 10, false);
    const tubeMesh = new THREE.Mesh(tubeGeo, materials.copper);
    tubeMesh.castShadow = castShadows;
    cpuGroup.add(tubeMesh);
  }

  // 28 aluminum heatsink fins via a single InstancedMesh
  const finCount = 28;
  const finGeo = new THREE.BoxGeometry(1.16, 0.018, 1.02);
  const finInstanced = new THREE.InstancedMesh(finGeo, materials.finAluminum, finCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < finCount; i += 1) {
    dummy.position.set(0, 0.44 + i * 0.041, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    finInstanced.setMatrixAt(i, dummy.matrix);
  }
  finInstanced.instanceMatrix.needsUpdate = true;
  finInstanced.computeBoundingSphere();
  finInstanced.castShadow = castShadows;
  finInstanced.receiveShadow = castShadows;
  cpuGroup.add(finInstanced);

  // Lathe-turned aluminum top cap + glowing core ring
  const capPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.48, 0.0),
    new THREE.Vector2(0.45, 0.12),
    new THREE.Vector2(0.26, 0.16),
    new THREE.Vector2(0.0, 0.16)
  ];
  const capGeo = new THREE.LatheGeometry(capPoints, 32);
  const capMesh = new THREE.Mesh(capGeo, materials.shroudMetal);
  capMesh.position.y = 1.6;
  capMesh.castShadow = castShadows;
  cpuGroup.add(capMesh);

  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.025, 12, 36), materials.accentEmissive);
  coreRing.rotation.x = Math.PI / 2;
  coreRing.position.y = 1.75;
  cpuGroup.add(coreRing);

  // Side intake fan on CPU tower
  const cpuFanFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.96, 0.96), materials.mattePolymer);
  cpuFanFrame.position.set(0.68, 1.02, 0);
  cpuGroup.add(cpuFanFrame);
  const cpuFanRotor = buildFanRotorGroup(0.41, 7, materials.shroudMetal, materials.chassis);
  cpuFanRotor.rotation.z = -Math.PI / 2;
  cpuFanRotor.position.set(0.74, 1.02, 0);
  cpuGroup.add(cpuFanRotor);
  root.add(cpuGroup);

  // 5. DDR5 Memory Bank (4 DIMM Modules)
  const ramGroup = new THREE.Group();
  ramGroup.name = 'MemoryBankLayer';
  ramGroup.position.set(1.06, 0.4, -0.45);
  const dimmBodyGeo = new THREE.BoxGeometry(0.11, 0.62, 1.52);
  const dimmTopGeo = new THREE.BoxGeometry(0.09, 0.06, 1.48);
  for (let i = 0; i < 4; i += 1) {
    const x = -0.27 + i * 0.18;
    const body = new THREE.Mesh(dimmBodyGeo, materials.shroudMetal);
    body.position.set(x, 0.32, 0);
    body.castShadow = castShadows;
    const lightBar = new THREE.Mesh(dimmTopGeo, materials.secondaryEmissive);
    lightBar.position.set(x, 0.65, 0);
    ramGroup.add(body, lightBar);
  }
  root.add(ramGroup);

  // 6. Discrete GPU Assembly (Beveled Shroud + Matte Backplate + Dual Rotors + Telemetry Edge Bar)
  const gpuGroup = new THREE.Group();
  gpuGroup.name = 'GpuAssemblyLayer';
  gpuGroup.position.set(-0.15, 0.42, 0.96);

  const gpuShroudShape = createRoundedRectShape(3.05, 0.68, 0.1);
  const gpuShroudGeo = new THREE.ExtrudeGeometry(gpuShroudShape, {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.035,
    bevelSegments: 3
  });
  gpuShroudGeo.rotateX(-Math.PI / 2);
  const gpuShroudMesh = new THREE.Mesh(gpuShroudGeo, materials.shroudMetal);
  gpuShroudMesh.position.y = 0.06;
  gpuShroudMesh.castShadow = castShadows;
  gpuShroudMesh.receiveShadow = castShadows;
  gpuGroup.add(gpuShroudMesh);

  // Matte polymer backplate (roughness 0.78 vs 0.24 shroud)
  const backplate = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.06, 0.64), materials.mattePolymer);
  backplate.position.y = 0.84;
  backplate.castShadow = castShadows;
  gpuGroup.add(backplate);

  // Telemetry accent edge strip
  const gpuAccentBar = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.06, 0.05), materials.accentEmissive);
  gpuAccentBar.position.set(0, 0.78, 0.365);
  gpuGroup.add(gpuAccentBar);

  // Dual GPU cooling fans recessed along front face
  const gpuFan1 = buildFanRotorGroup(0.28, 9, materials.mattePolymer, materials.shroudMetal);
  gpuFan1.rotation.x = Math.PI / 2;
  gpuFan1.position.set(-0.74, 0.42, 0.38);
  const gpuFan2 = buildFanRotorGroup(0.28, 9, materials.mattePolymer, materials.shroudMetal);
  gpuFan2.rotation.x = Math.PI / 2;
  gpuFan2.position.set(0.74, 0.42, 0.38);
  gpuGroup.add(gpuFan1, gpuFan2);
  root.add(gpuGroup);

  const explodeLayers = [
    { group: boardGroup, base: new THREE.Vector3(0, 0, 0), offset: new THREE.Vector3(0, 0.32, 0) },
    { group: nvmeGroup, base: new THREE.Vector3(0, 0, 0), offset: new THREE.Vector3(0, 0.92, 0.15) },
    { group: cpuGroup, base: cpuGroup.position.clone(), offset: new THREE.Vector3(-0.35, 1.35, -0.35) },
    { group: ramGroup, base: ramGroup.position.clone(), offset: new THREE.Vector3(0.55, 1.05, -0.25) },
    { group: gpuGroup, base: gpuGroup.position.clone(), offset: new THREE.Vector3(0, 1.15, 0.95) }
  ];

  const fanRotors = [
    { rotor: cpuFanRotor, axis: 'x', speed: 2.8 },
    { rotor: gpuFan1, axis: 'z', speed: -3.4 },
    { rotor: gpuFan2, axis: 'z', speed: -3.4 }
  ];

  function applyFinish(nextFinishId) {
    const f = STUDIO_FINISHES[nextFinishId] || STUDIO_FINISHES['forged-carbon'];
    materials.chassis.color.setHex(f.chassisHex);
    materials.shroudMetal.color.setHex(f.shroudHex);
    materials.copper.color.setHex(f.copperHex);
    materials.accentEmissive.color.setHex(f.accentHex);
    materials.accentEmissive.emissive.setHex(f.accentHex);
    materials.secondaryEmissive.color.setHex(f.secondaryHex);
    materials.secondaryEmissive.emissive.setHex(f.secondaryHex);
    return f;
  }

  function setExplodedAmount(factor) {
    const t = THREE.MathUtils.clamp(factor, 0, 1);
    for (const layer of explodeLayers) {
      layer.group.position.set(
        layer.base.x + layer.offset.x * t,
        layer.base.y + layer.offset.y * t,
        layer.base.z + layer.offset.z * t
      );
    }
  }

  function advanceFans(dt, loadMultiplier = 1) {
    for (const item of fanRotors) {
      item.rotor.rotation[item.axis] += item.speed * loadMultiplier * dt;
    }
  }

  function dispose() {
    root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    pcbColorTex.dispose();
    pcbBumpTex.dispose();
    brushedTex.dispose();
    shadowTex.dispose();
  }

  return {
    root,
    applyFinish,
    setExplodedAmount,
    advanceFans,
    dispose
  };
}
