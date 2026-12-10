import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, X, Layers, Camera, Palette } from 'lucide-react';
import {
  STUDIO_FINISHES,
  CAMERA_PRESETS,
  buildHardwareRigAssembly
} from './rigSceneBuilder';

const _camPosTarget = new THREE.Vector3();
const _orbitTarget = new THREE.Vector3();

function detectSoftwareWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const unmasked = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const basic = String(gl.getParameter(gl.RENDERER) || '');
    const gpu = `${unmasked} ${basic}`;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|Subzero|llvmpipe|softpipe|Software|Basic Render|Mesa/i.test(gpu);
  } catch {
    return true;
  }
}

export default function HardwareStudio3DModal({ isOpen, onClose, initialFinish = 'forged-carbon', sysStats }) {
  const mountRef = useRef(null);
  const controllerRef = useRef(null);

  const [exploded, setExploded] = useState(0);
  const [finishId, setFinishId] = useState(STUDIO_FINISHES[initialFinish] ? initialFinish : 'forged-carbon');
  const [cameraPreset, setCameraPreset] = useState('hero');
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const explodedTargetRef = useRef(0);
  const finishRef = useRef(finishId);
  const sysStatsRef = useRef(sysStats);

  useEffect(() => {
    sysStatsRef.current = sysStats;
  }, [sysStats]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      } else if ((e.key === 'h' || e.key === 'H') && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !mountRef.current) return undefined;
    const container = mountRef.current;
    const isSoftwareGl = detectSoftwareWebGL();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance'
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const activeFinish = STUDIO_FINISHES[finishRef.current] || STUDIO_FINISHES['forged-carbon'];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(activeFinish.bgHex);
    scene.fog = new THREE.FogExp2(activeFinish.bgHex, 0.042);

    // Mandatory studio environment map on every device (including software WebGL)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(...CAMERA_PRESETS.hero.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.hero.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 14;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.update();

    // Warm key light + Cool Hemisphere fill + Rim backlight (Studio 3-point rig)
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
    keyLight.position.set(5.5, 8.2, 5.0);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 22;
      keyLight.shadow.camera.left = -5.5;
      keyLight.shadow.camera.right = 5.5;
      keyLight.shadow.camera.top = 5.5;
      keyLight.shadow.camera.bottom = -5.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0x9bc4f0, 0x171d29, 0.92);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.85);
    rimLight.position.set(-6.0, 4.5, -5.5);
    scene.add(rimLight);

    // Subtle grounded studio stage floor offset below y = 0 to prevent Z-fighting
    const floorGeo = new THREE.CircleGeometry(18, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f141e,
      roughness: 0.86,
      metalness: 0.12
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.02;
    floorMesh.receiveShadow = !isSoftwareGl;
    scene.add(floorMesh);

    const rig = buildHardwareRigAssembly(
      finishRef.current,
      renderer.capabilities.getMaxAnisotropy(),
      !isSoftwareGl
    );
    scene.add(rig.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let currentExploded = explodedTargetRef.current;
    rig.setExplodedAmount(currentExploded);

    let activeCameraGoal = null;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let inRender = false;
    let lastTimestamp = performance.now();
    let disposed = false;

    const afterDraw = (cb) => {
      const gl = renderer.getContext();
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame((now) => {
        if (disposed) return;
        inRender = true;
        renderDirty = false;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
        lastTimestamp = now;

        let needsMoreFrames = false;

        // Smooth exponential damping for exploded-view separation
        if (Math.abs(currentExploded - explodedTargetRef.current) > 0.002) {
          currentExploded = isSoftwareGl
            ? explodedTargetRef.current
            : THREE.MathUtils.damp(currentExploded, explodedTargetRef.current, 7, dt);
          rig.setExplodedAmount(currentExploded);
          if (!isSoftwareGl && Math.abs(currentExploded - explodedTargetRef.current) > 0.002) {
            needsMoreFrames = true;
          }
        }

        // Smooth camera preset transition (cancelled on user OrbitControls interaction)
        if (activeCameraGoal) {
          _camPosTarget.set(...activeCameraGoal.position);
          _orbitTarget.set(...activeCameraGoal.target);
          if (isSoftwareGl) {
            camera.position.copy(_camPosTarget);
            controls.target.copy(_orbitTarget);
            activeCameraGoal = null;
          } else {
            const alpha = 1 - Math.exp(-6.5 * dt);
            camera.position.lerp(_camPosTarget, alpha);
            controls.target.lerp(_orbitTarget, alpha);
            if (camera.position.distanceToSquared(_camPosTarget) < 0.001 && controls.target.distanceToSquared(_orbitTarget) < 0.001) {
              camera.position.copy(_camPosTarget);
              controls.target.copy(_orbitTarget);
              activeCameraGoal = null;
            } else {
              needsMoreFrames = true;
            }
          }
        }

        const cpuLoad = Number(sysStatsRef.current?.cpuUsage || 32);
        const loadMultiplier = 0.75 + (Math.min(100, Math.max(0, cpuLoad)) / 100) * 1.4;
        if (!isSoftwareGl) {
          rig.advanceFans(dt, loadMultiplier);
          needsMoreFrames = true;
        }

        controls.update();
        renderer.render(scene, camera);
        inRender = false;

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMoreFrames) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const handleControlStart = () => {
      activeCameraGoal = null;
    };
    const handleControlChange = () => {
      if (inRender) return;
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    const handleResize = () => {
      if (!mountRef.current || disposed) return;
      const w = mountRef.current.clientWidth || window.innerWidth;
      const h = mountRef.current.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', handleResize);

    controllerRef.current = {
      setExplode(val) {
        explodedTargetRef.current = val;
        requestRender();
      },
      setFinish(nextId) {
        finishRef.current = nextId;
        const f = rig.applyFinish(nextId);
        scene.background.setHex(f.bgHex);
        scene.fog.color.setHex(f.bgHex);
        requestRender();
      },
      setCameraPreset(presetKey) {
        const preset = CAMERA_PRESETS[presetKey];
        if (!preset) return;
        activeCameraGoal = preset;
        requestRender();
      }
    };

    requestRender();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      rig.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      controllerRef.current = null;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleExplodeChange = (val) => {
    setExploded(val);
    controllerRef.current?.setExplode(val / 100);
  };

  const handleFinishChange = (id) => {
    setFinishId(id);
    controllerRef.current?.setFinish(id);
  };

  const handlePresetChange = (key) => {
    setCameraPreset(key);
    controllerRef.current?.setCameraPreset(key);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interactive 3D Hardware Rig Studio"
      data-testid="hardware-studio-3d"
      data-finish={finishId}
      data-exploded={exploded}
      className="fixed inset-0 z-50 w-screen h-screen bg-[#0b0f17] overflow-hidden"
    >
      {/* Dedicated isolated WebGL canvas container (no React children inside) */}
      <div ref={mountRef} className="w-full h-full" data-testid="hardware-studio-canvas-host" />

      {/* Minimal Top-Left Spec Badge (solid/rgba surface — zero backdrop-filter over WebGL) */}
      <div className="fixed top-4 left-4 z-10 flex items-center gap-3 px-3.5 py-2 rounded-xl bg-[#0c121e]/92 border border-white/15 shadow-lg">
        <div>
          <div className="text-xs font-extrabold tracking-wider uppercase text-white">
            3D Hardware Rig Studio
          </div>
          <div className="text-[10.5px] font-mono text-slate-300">
            CPU {sysStats?.cpuUsage ?? 34}% · GPU {sysStats?.gpuTemp ?? 58}°C · RAM {sysStats?.memUsagePercent ?? 46}%
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close 3D Hardware Rig Studio"
          className="p-1.5 rounded-lg bg-[#1a2232] hover:bg-[#253046] border border-white/15 text-slate-200 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Unified Collapsible Bottom Control Dock (zero backdrop-filter over WebGL, zero side clutter) */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-10 transition-transform duration-300 ${
          dockCollapsed ? 'bottom-0 translate-y-[calc(100%-36px)]' : 'bottom-5 translate-y-0'
        }`}
        style={{ width: 'min(920px, 94vw)' }}
      >
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((prev) => !prev)}
            aria-expanded={!dockCollapsed}
            className="flex items-center gap-1.5 px-3.5 py-1 rounded-t-xl bg-[#0e1523]/95 border border-b-0 border-white/20 text-[11px] font-mono font-bold text-slate-200 hover:text-white cursor-pointer"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{dockCollapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}</span>
          </button>
        </div>

        <div className="rounded-2xl bg-[#0c121e]/95 border border-white/20 px-4 py-3 shadow-2xl flex flex-wrap items-center justify-between gap-4">
          {/* Exploded View Slider */}
          <div className="flex items-center gap-2.5 min-w-[200px] flex-1">
            <Layers className="w-4 h-4 text-[#ff7a33] shrink-0" />
            <label htmlFor="studio-explode-slider" className="text-[11px] font-mono font-bold text-slate-200 whitespace-nowrap">
              Explode {exploded}%
            </label>
            <input
              id="studio-explode-slider"
              type="range"
              min={0}
              max={100}
              value={exploded}
              onChange={(e) => handleExplodeChange(Number(e.target.value))}
              className="w-full accent-[#ff5500] cursor-pointer"
            />
          </div>

          {/* Finish Swatches */}
          <div className="flex items-center gap-1.5" role="group" aria-label="Chassis material finish">
            <Palette className="w-3.5 h-3.5 text-cyan-300 shrink-0 mr-0.5" />
            {Object.values(STUDIO_FINISHES).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => handleFinishChange(f.id)}
                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono font-bold border cursor-pointer transition ${
                  finishId === f.id
                    ? 'bg-[#ff5500]/25 border-[#ff7a33] text-white'
                    : 'bg-[#161f30] border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Camera View Presets */}
          <div className="flex items-center gap-1.5" role="group" aria-label="Camera angle presets">
            <Camera className="w-3.5 h-3.5 text-emerald-300 shrink-0 mr-0.5" />
            {Object.entries(CAMERA_PRESETS).map(([key, preset]) => (
              <button
                key={key}
                type="button"
                onClick={() => handlePresetChange(key)}
                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono font-bold border cursor-pointer transition ${
                  cameraPreset === key
                    ? 'bg-cyan-500/25 border-cyan-300 text-white'
                    : 'bg-[#161f30] border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
