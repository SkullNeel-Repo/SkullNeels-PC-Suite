/**
 * Concept A (Forged Horology & Machined Aerospace) PBR Material Synthesizer
 * Translates any entry in THEME_3D_PROFILES into authentic Three.js WebGPU materials.
 */

import {
  Color,
  DoubleSide,
  LineBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Vector2
} from 'three/webgpu';
import { getTheme3DProfile } from '../../themes/theme3dProfiles.mjs';

export function createThemeStageMaterials(themeId, textureBank, { chassisNeutralOverride = false } = {}) {
  const profile = getTheme3DProfile(themeId);
  const texMode = profile.textureMode || 'brushed';
  const texPair = textureBank.bank[texMode] || textureBank.bank.brushed;
  const brushedPair = textureBank.bank.brushed;

  const normalScaleVal =
    texMode === 'basalt' ? 0.65
    : texMode === 'ceramic' || texMode === 'mirror' ? 0.06
    : texMode === 'frost' ? 0.22
    : 0.42;

  const isPhosphorWire = profile.wireframeMode === 'phosphor';
  const isHoloTheme = profile.wireframeMode === 'holo';

  // Neutral studio steel mode used ONLY by build-time 2-layer icon baker so runtime
  // Icon3D CSS/theme filters can shift the baked silver/steel chassis across all 18 themes.
  const chassisColor = chassisNeutralOverride
    ? new Color('#8b99ad')
    : new Color(profile.chassisColor);
  const chassisTransparent = !chassisNeutralOverride && typeof profile.chassisOpacity === 'number' && profile.chassisOpacity < 1.0;

  const chassis = new MeshPhysicalMaterial({
    color: chassisColor,
    metalness: chassisNeutralOverride ? 0.72 : profile.chassisMetalness,
    roughness: chassisNeutralOverride ? 0.30 : profile.chassisRoughness,
    clearcoat: chassisNeutralOverride ? 0.68 : profile.chassisClearcoat,
    clearcoatRoughness: chassisNeutralOverride ? 0.12 : (profile.chassisClearcoatRoughness ?? 0.14),
    iridescence: chassisNeutralOverride ? 0.0 : (profile.chassisIridescence || 0),
    iridescenceIOR: 1.42,
    normalMap: (chassisNeutralOverride ? brushedPair : texPair).normalMap,
    normalScale: new Vector2(normalScaleVal, normalScaleVal),
    roughnessMap: (chassisNeutralOverride ? brushedPair : texPair).roughnessMap,
    envMapIntensity: chassisNeutralOverride ? 1.45 : 1.35,
    transparent: chassisTransparent || (!chassisNeutralOverride && isPhosphorWire),
    opacity: !chassisNeutralOverride && isPhosphorWire
      ? 0.88
      : (chassisNeutralOverride ? 1.0 : (profile.chassisOpacity ?? 1.0))
  });

  const trim = new MeshPhysicalMaterial({
    color: new Color(chassisNeutralOverride ? '#e2e8f0' : profile.trimColor),
    metalness: chassisNeutralOverride ? 0.94 : profile.trimMetalness,
    roughness: chassisNeutralOverride ? 0.18 : profile.trimRoughness,
    clearcoat: 0.40,
    clearcoatRoughness: 0.08,
    iridescence: chassisNeutralOverride ? 0.0 : (profile.chassisIridescence ? profile.chassisIridescence * 0.75 : 0),
    normalMap: brushedPair.normalMap,
    normalScale: new Vector2(0.28, 0.28),
    roughnessMap: brushedPair.roughnessMap,
    envMapIntensity: 1.58,
    emissive: !chassisNeutralOverride && (isPhosphorWire || isHoloTheme)
      ? new Color(profile.trimColor)
      : new Color(0x000000),
    emissiveIntensity: !chassisNeutralOverride && isPhosphorWire ? 0.38 : (!chassisNeutralOverride && isHoloTheme ? 0.45 : 0)
  });

  const secondaryMetal = new MeshPhysicalMaterial({
    color: new Color(chassisNeutralOverride ? '#475569' : profile.secondaryMetalColor),
    metalness: chassisNeutralOverride ? 0.82 : profile.secondaryMetalness,
    roughness: chassisNeutralOverride ? 0.28 : profile.secondaryRoughness,
    clearcoat: 0.28,
    normalMap: brushedPair.normalMap,
    normalScale: new Vector2(0.24, 0.24),
    envMapIntensity: 1.38
  });

  const cavityDark = new MeshStandardMaterial({
    color: new Color(0x05070c),
    metalness: 0.10,
    roughness: 0.92
  });

  const glass = new MeshPhysicalMaterial({
    color: new Color(chassisNeutralOverride ? '#bae6fd' : profile.glassColor),
    metalness: 0.05,
    roughness: profile.glassRoughness,
    transparent: true,
    opacity: profile.glassOpacity,
    ior: profile.glassIor || 1.56,
    reflectivity: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    iridescence: profile.chassisIridescence ? profile.chassisIridescence * 0.4 : 0,
    envMapIntensity: 1.60,
    depthWrite: false,
    side: DoubleSide
  });

  const corePrimary = new MeshStandardMaterial({
    color: new Color(chassisNeutralOverride ? '#ffffff' : profile.coreColor),
    emissive: new Color(chassisNeutralOverride ? '#d8dee9' : profile.coreEmissive),
    emissiveIntensity: chassisNeutralOverride ? 0.48 : profile.coreIntensity,
    metalness: 0.16,
    roughness: 0.18
  });

  const coreSecondary = new MeshStandardMaterial({
    color: new Color(chassisNeutralOverride ? '#e2e8f0' : profile.secondaryColor),
    emissive: new Color(chassisNeutralOverride ? '#cbd5e1' : profile.secondaryEmissive),
    emissiveIntensity: chassisNeutralOverride ? 0.36 : profile.secondaryIntensity,
    metalness: 0.18,
    roughness: 0.22
  });

  const wireMat = new LineBasicMaterial({
    color: new Color(profile.wireframeColor || profile.coreColor),
    transparent: true,
    opacity: isPhosphorWire ? 0.96 : (isHoloTheme ? 0.78 : 0.40)
  });

  const list = [chassis, trim, secondaryMetal, cavityDark, glass, corePrimary, coreSecondary, wireMat];

  return {
    themeId: profile.id,
    profile,
    chassis,
    trim,
    secondaryMetal,
    cavityDark,
    glass,
    corePrimary,
    coreSecondary,
    wireMat,
    isPhosphorWire,
    isHoloTheme,
    isConceptA: true,
    isConceptB: false,
    isConceptC: false,
    dispose() {
      for (const m of list) {
        m.dispose();
      }
    }
  };
}
