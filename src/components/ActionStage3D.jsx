import React, { useEffect, useRef, useState } from 'react';
import {
  WebGPURenderer,
  AgXToneMapping,
  PMREMGenerator,
  Scene,
  PerspectiveCamera,
  DirectionalLight,
  HemisphereLight,
  PointLight,
  Color
} from 'three/webgpu';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useTheme } from '../context/ThemeContext';
import { getTheme3DProfile } from '../themes/theme3dProfiles.mjs';
import { ACTION_STAGE_SCENES, resolveActionStageType } from '../utils/actionStageRegistry.mjs';
import { createTextureBank } from '../utils/stage3d/textures.mjs';
import { createThemeStageMaterials } from '../utils/stage3d/materials.mjs';
import { buildActionRig } from '../utils/stage3d/actionRigs.mjs';
import {
  buildStudioStageEnvironment,
  computeStageBackdropStyle
} from '../utils/stage3d/stageEnvironment.mjs';
import { ActionStageOverlayHud, readThemeStageColors } from './ActionStageCommon';
import ActionStageLiteFallback from './ActionStageLiteFallback';

async function disposeThreeResources(ctx) {
  if (ctx.rafId) {
    cancelAnimationFrame(ctx.rafId);
    ctx.rafId = 0;
  }
  if (ctx.timeoutId) {
    clearTimeout(ctx.timeoutId);
    ctx.timeoutId = 0;
  }
  if (ctx.resizeObserver) {
    try { ctx.resizeObserver.disconnect(); } catch {}
    ctx.resizeObserver = null;
  }
  if (ctx.pendingSync && ctx.renderer?.backend?.gl) {
    try {
      ctx.renderer.backend.gl.deleteSync(ctx.pendingSync);
    } catch {}
    ctx.pendingSync = null;
  }

  if (ctx.stageEnv) {
    try { ctx.stageEnv.dispose?.(); } catch {}
    ctx.stageEnv = null;
  }

  if (ctx.scene) {
    ctx.scene.traverse((obj) => {
      if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
        try { obj.dispose(); } catch {}
      }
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
    ctx.scene = null;
  }

  if (ctx.materials) {
    try { ctx.materials.dispose?.(); } catch {}
    ctx.materials = null;
  }
  if (ctx.textureBank) {
    try { ctx.textureBank.dispose?.(); } catch {}
    ctx.textureBank = null;
  }
  if (ctx.envTarget) {
    try { ctx.envTarget.dispose(); } catch {}
    ctx.envTarget = null;
  }
  if (ctx.pmremGenerator) {
    try { ctx.pmremGenerator.dispose(); } catch {}
    ctx.pmremGenerator = null;
  }

  if (ctx.renderer) {
    const renderer = ctx.renderer;
    const gl = renderer.backend?.gl;
    const domElement = renderer.domElement;
    if (domElement && ctx.onContextLost) {
      try { domElement.removeEventListener('webglcontextlost', ctx.onContextLost); } catch {}
      ctx.onContextLost = null;
    }
    try {
      await renderer.dispose();
    } catch {}
    if (gl && typeof gl.getExtension === 'function') {
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {}
    }
    try {
      domElement?.remove?.();
    } catch {}
    ctx.renderer = null;
  }
}

const SOFTWARE_RENDERER_RE = /\b(swiftshader|subzero|microsoft basic render driver|llvmpipe|softpipe|software adapter|mesa offscreen|angle \(google, vulkan .* swiftshader)\b/i;

let cachedIsSoftwareGpuPromise = null;
function isSoftwareGpuRenderer() {
  if (!cachedIsSoftwareGpuPromise) {
    cachedIsSoftwareGpuPromise = (async () => {
      try {
        if (typeof navigator !== 'undefined' && navigator.gpu?.requestAdapter) {
          const adapter = await navigator.gpu.requestAdapter().catch(() => null);
          if (adapter && adapter.isFallbackAdapter) return true;
          const desc = adapter?.info?.description || adapter?.info?.device || '';
          if (desc && SOFTWARE_RENDERER_RE.test(desc)) return true;
          if (adapter) return false;
        }
      } catch {}

      try {
        if (typeof document !== 'undefined') {
          const probeCanvas = document.createElement('canvas');
          const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
          if (!gl) return true;
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          const rendererStr = dbg
            ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
            : String(gl.getParameter(gl.RENDERER) || '');
          try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
          if (SOFTWARE_RENDERER_RE.test(rendererStr)) return true;
        }
      } catch {}

      return false;
    })();
  }
  return cachedIsSoftwareGpuPromise;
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
  const profile = getTheme3DProfile(themeId);
  const isSettlingNow = phase === 'settling' || phase === 'completed';

  const reducedMotionRef = useRef(reducedMotion);
  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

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
      timeoutId: 0,
      pendingSync: null,
      onContextLost: null,
      renderer: null,
      scene: null,
      stageEnv: null,
      envTarget: null,
      pmremGenerator: null,
      textureBank: null,
      materials: null,
      resizeObserver: null
    };

    let onVisibilityChange = null;

    const boot = async () => {
      try {
        const isSoftwareGl = await isSoftwareGpuRenderer();
        if (disposed) return;

        const renderer = new WebGPURenderer({
          alpha: true,
          antialias: !isSoftwareGl,
          forceWebGL: isSoftwareGl
        });
        ctx.renderer = renderer;

        await renderer.init();
        if (disposed) {
          await disposeThreeResources(ctx);
          return;
        }

        const isWebGpu = Boolean(renderer.backend?.isWebGPUBackend);
        setBackendLabel(isWebGpu ? 'WebGPU' : 'WebGL2');

        const handleContextLost = (ev) => {
          if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
          if (!disposed) setGpuUnavailable(true);
        };
        ctx.onContextLost = handleContextLost;
        renderer.domElement?.addEventListener?.('webglcontextlost', handleContextLost, false);

        const gpuDevice = renderer.backend?.device;
        if (gpuDevice?.lost && typeof gpuDevice.lost.then === 'function') {
          gpuDevice.lost.then(() => {
            if (!disposed) setGpuUnavailable(true);
          }).catch(() => {});
        }

        const activeProfile = getTheme3DProfile(themeId);
        const width = Math.max(240, host.clientWidth || 560);
        const height = Math.max(120, host.clientHeight || 190);
        const targetDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2.0);

        renderer.setPixelRatio(targetDpr);
        renderer.setSize(width, height, false);
        renderer.toneMapping = AgXToneMapping;
        renderer.toneMappingExposure = (activeProfile.exposure || 1.12) * 1.05;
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
        scene.environmentIntensity = (activeProfile.envIntensity ?? 1.0) * 1.1;
        roomEnv.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => m.dispose());
          }
        });

        const camera = new PerspectiveCamera(30, width / height, 0.1, 40);
        camera.position.set(0, 0.34, 3.55);
        camera.lookAt(0, 0.02, 0);

        const textureBank = createTextureBank();
        ctx.textureBank = textureBank;
        const materials = createThemeStageMaterials(themeId, textureBank);
        ctx.materials = materials;

        // Balanced Warm Key + Cool Hemisphere Fill + Theme Dual Rim + Dynamic Core Bounce
        const keyLight = new DirectionalLight(
          new Color(activeProfile.keyColor || '#fff2df'),
          (activeProfile.keyIntensity || 2.3) * 1.1
        );
        keyLight.position.set(3.8, 5.4, 4.4);

        const hemiLight = new HemisphereLight(
          new Color(activeProfile.isLight ? '#eef6ff' : '#a8ccf8'),
          new Color(activeProfile.isLight ? '#cbd5e1' : '#141a29'),
          activeProfile.isLight ? 1.15 : 0.92
        );

        const accentRim = new DirectionalLight(
          new Color(activeProfile.rimAColor || activeProfile.coreColor),
          (activeProfile.rimAIntensity || 1.65) * 1.08
        );
        accentRim.position.set(-4.6, 2.2, -3.2);

        const secondaryRim = new DirectionalLight(
          new Color(activeProfile.rimBColor || activeProfile.secondaryColor),
          (activeProfile.rimBIntensity || 1.35) * 1.08
        );
        secondaryRim.position.set(4.5, -1.2, -3.2);

        const coreGlowLight = new PointLight(new Color(activeProfile.coreColor), 2.1, 7.5, 1.7);
        coreGlowLight.position.set(0, 0.18, 1.5);

        const floorBounceLight = new PointLight(new Color(activeProfile.secondaryColor), 0.72, 5.5, 2.0);
        floorBounceLight.position.set(0, -1.15, 0.9);

        scene.add(keyLight, hemiLight, accentRim, secondaryRim, coreGlowLight, floorBounceLight);

        // Grounded precision studio turntable pedestal, telemetry calipers, instanced motes & shockwave
        const stageEnv = buildStudioStageEnvironment(materials, { isSoftwareGl });
        ctx.stageEnv = stageEnv;
        scene.add(stageEnv.root);

        const rig = buildActionRig(resolvedType, materials);
        scene.add(rig.root);

        if (typeof ResizeObserver === 'function') {
          ctx.resizeObserver = new ResizeObserver((entries) => {
            if (disposed || !ctx.renderer) return;
            const rect = entries[0]?.contentRect;
            if (!rect || rect.width < 10 || rect.height < 10) return;
            camera.aspect = rect.width / rect.height;
            camera.updateProjectionMatrix();
            ctx.renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2.0));
            ctx.renderer.setSize(rect.width, rect.height, false);
          });
          ctx.resizeObserver.observe(host);
        }

        const startTime = performance.now();
        let lastFrameTime = startTime;
        let camX = 0;
        let camY = 0.34;
        let camZ = 3.55;

        const scheduleAfterDraw = (cb) => {
          const gl = renderer.backend?.gl;
          if (gl && typeof gl.fenceSync === 'function') {
            const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            ctx.pendingSync = sync || null;
            gl.flush();
            const poll = () => {
              if (disposed || document.hidden) {
                if (ctx.pendingSync) {
                  try { gl.deleteSync(ctx.pendingSync); } catch {}
                  ctx.pendingSync = null;
                }
                return;
              }
              const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
              if (status === gl.UNSIGNALED) {
                ctx.timeoutId = window.setTimeout(poll, 5);
              } else {
                if (sync) {
                  try { gl.deleteSync(sync); } catch {}
                  if (ctx.pendingSync === sync) ctx.pendingSync = null;
                }
                ctx.timeoutId = window.setTimeout(cb, 80);
              }
            };
            ctx.timeoutId = window.setTimeout(poll, 5);
          } else {
            ctx.timeoutId = window.setTimeout(cb, 80);
          }
        };

        const animate = (nowArg) => {
          ctx.rafId = 0;
          if (disposed || document.hidden) return;
          const now = typeof nowArg === 'number' ? nowArg : performance.now();
          const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
          lastFrameTime = now;
          const elapsedSec = (now - startTime) / 1000;
          const st = liveStateRef.current;
          const isReduced = Boolean(reducedMotionRef.current);

          const liveColors = st.colors || readThemeStageColors();
          const isSettling = st.phase === 'settling' || st.phase === 'completed';
          const settle01 = isSettling && st.settleStartTime
            ? Math.min(1, (now - st.settleStartTime) / 1200)
            : (st.phase === 'completed' ? 1 : 0);
          const progress01 = Math.max(0, Math.min(1, Number(st.progressPct || 0) / 100));

          coreGlowLight.color.set(
            isSettling ? activeProfile.secondaryColor : activeProfile.coreColor
          );
          coreGlowLight.intensity = isSettling
            ? 2.45 - settle01 * 0.48
            : 2.05 + Math.sin(elapsedSec * 2.8) * 0.36 * (isReduced ? 0 : 1);

          const liveMotionFactor = isReduced ? 0 : (1 - settle01 * 0.85);
          const targetCamX = Math.sin(elapsedSec * 0.52) * 0.24 * liveMotionFactor;
          const targetCamY = 0.34 + Math.cos(elapsedSec * 0.42) * 0.06 * liveMotionFactor;
          const targetCamZ = isSettling ? 3.55 - settle01 * 0.27 : 3.55;
          const dampAlpha = 1 - Math.exp(-5.0 * dt);
          camX += (targetCamX - camX) * dampAlpha;
          camY += (targetCamY - camY) * dampAlpha;
          camZ += (targetCamZ - camZ) * dampAlpha;
          camera.position.set(camX, camY, camZ);
          camera.lookAt(0, 0.02, 0);

          const rigState = {
            progress01,
            speedMbps: Number(st.speedMbps || 0),
            stage: st.stage,
            outcomeCode: st.outcomeCode,
            isSettling,
            settle01,
            accentColor: liveColors.accent,
            secondaryColor: liveColors.secondary
          };

          stageEnv.update(elapsedSec, rigState, dt);
          rig.update(elapsedSec, rigState, dt);

          renderer.render(scene, camera);

          if (isSoftwareGl) {
            scheduleAfterDraw(() => animate(performance.now()));
          } else {
            ctx.rafId = requestAnimationFrame(animate);
          }
        };

        onVisibilityChange = () => {
          if (disposed) return;
          if (document.hidden) {
            if (ctx.rafId) {
              cancelAnimationFrame(ctx.rafId);
              ctx.rafId = 0;
            }
            if (ctx.timeoutId) {
              clearTimeout(ctx.timeoutId);
              ctx.timeoutId = 0;
            }
          } else if (!ctx.rafId && !ctx.timeoutId) {
            lastFrameTime = performance.now();
            ctx.rafId = requestAnimationFrame(animate);
          }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);

        if (!document.hidden) {
          ctx.rafId = requestAnimationFrame(animate);
        }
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
      if (onVisibilityChange) {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      disposeThreeResources(ctx);
    };
  }, [resolvedType, themeId, gpuUnavailable]);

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

  const backdropStyle = computeStageBackdropStyle(profile, isSettlingNow);

  return (
    <div
      data-stage-type={resolvedType}
      data-stage-theme={themeId}
      data-stage-backend={backendLabel.toLowerCase()}
      data-scene-name={ACTION_STAGE_SCENES[resolvedType]?.name || ''}
      style={{
        background: backdropStyle.background,
        borderColor: backdropStyle.borderColor,
        boxShadow: backdropStyle.boxShadow
      }}
      className={`action-stage-oled relative w-full ${compact ? 'h-40' : 'h-48 sm:h-52'} rounded-2xl border overflow-hidden select-none ${className}`}
    >
      {/* Subtle architectural perspective grid etched into stage background */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          opacity: profile.isLight ? 0.22 : 0.24,
          backgroundImage: profile.isLight
            ? 'radial-gradient(rgba(15,23,42,0.16) 1px, transparent 1px)'
            : 'radial-gradient(rgba(255,255,255,0.15) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
          maskImage: 'radial-gradient(ellipse 76% 74% at 50% 54%, black 22%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 76% 74% at 50% 54%, black 22%, transparent 100%)'
        }}
      />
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
        backendLabel={backendLabel}
        compact={compact}
        reducedMotion={reducedMotion}
        isLight={Boolean(profile.isLight)}
      />
    </div>
  );
}
