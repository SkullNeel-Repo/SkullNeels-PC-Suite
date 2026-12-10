import React, { useEffect, useRef, useState } from 'react';
import {
  WebGPURenderer,
  AgXToneMapping,
  PMREMGenerator,
  Scene,
  PerspectiveCamera,
  DirectionalLight,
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
import { ActionStageOverlayHud, readThemeStageColors } from './ActionStageCommon';
import ActionStageLiteFallback from './ActionStageLiteFallback';

async function disposeThreeResources(ctx) {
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

const SOFTWARE_RENDERER_RE = /\b(swiftshader|microsoft basic render driver|llvmpipe|softpipe|software adapter|mesa offscreen|angle \(google, vulkan .* swiftshader)\b/i;

async function isSoftwareGpuRenderer() {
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
      textureBank: null,
      materials: null,
      resizeObserver: null
    };

    const boot = async () => {
      try {
        if (await isSoftwareGpuRenderer()) {
          if (!disposed) setGpuUnavailable(true);
          return;
        }
        if (disposed) return;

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

        const profile = getTheme3DProfile(themeId);
        const width = Math.max(240, host.clientWidth || 560);
        const height = Math.max(120, host.clientHeight || 180);

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.0));
        renderer.setSize(width, height, false);
        renderer.toneMapping = AgXToneMapping;
        renderer.toneMappingExposure = profile.exposure || 1.12;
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
        scene.environmentIntensity = profile.envIntensity ?? 0.95;
        roomEnv.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => m.dispose());
          }
        });

        const camera = new PerspectiveCamera(33, width / height, 0.1, 40);
        camera.position.set(0, 0.30, 4.35);
        camera.lookAt(0, 0, 0);

        const textureBank = createTextureBank();
        ctx.textureBank = textureBank;
        const materials = createThemeStageMaterials(themeId, textureBank);
        ctx.materials = materials;

        const keyLight = new DirectionalLight(new Color(profile.keyColor), profile.keyIntensity);
        keyLight.position.set(3.8, 5.2, 4.5);
        const accentRim = new DirectionalLight(new Color(profile.rimAColor), profile.rimAIntensity);
        accentRim.position.set(-4.5, 2.0, -3.5);
        const secondaryRim = new DirectionalLight(new Color(profile.rimBColor), profile.rimBIntensity);
        secondaryRim.position.set(4.2, -1.5, -3.5);
        const coreGlowLight = new PointLight(new Color(profile.coreColor), 1.9, 7.0, 1.8);
        coreGlowLight.position.set(0, 0.1, 1.4);
        scene.add(keyLight, accentRim, secondaryRim, coreGlowLight);

        const rig = buildActionRig(resolvedType, materials);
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
          coreGlowLight.color.set(
            st.phase === 'settling' ? profile.secondaryColor : profile.coreColor
          );

          const isSettling = st.phase === 'settling' || st.phase === 'completed';
          const settle01 = isSettling && st.settleStartTime
            ? Math.min(1, (now - st.settleStartTime) / 1200)
            : (st.phase === 'completed' ? 1 : 0);

          const liveMotionFactor = reducedMotion ? 0 : (1 - settle01 * 0.85);
          camera.position.x = Math.sin(elapsedSec * 0.48) * 0.14 * liveMotionFactor;
          camera.position.y = 0.30 + Math.cos(elapsedSec * 0.38) * 0.06 * liveMotionFactor;
          camera.lookAt(0, 0, 0);

          coreGlowLight.intensity = isSettling
            ? 2.25 - settle01 * 0.45
            : 1.85 + Math.sin(elapsedSec * 2.6) * 0.35 * (reducedMotion ? 0 : 1);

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

  return (
    <div
      data-stage-type={resolvedType}
      data-stage-theme={themeId}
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
