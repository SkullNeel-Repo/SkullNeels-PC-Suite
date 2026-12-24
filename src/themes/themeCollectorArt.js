import artForgedCarbon from '../assets/images/theme_art_forged_carbon_1797248475488.avif';
import artWhiteRuby from '../assets/images/theme_art_white_ruby_1797251724839.avif';
import artGoldBronze from '../assets/images/preview_theme_goldbronze_static_1797245635412.avif';
import artGoldSovereign from '../assets/images/theme_art_gold_sovereign_1797248478470.avif';
import artGlassFrosted from '../assets/images/theme_art_glass_frosted_prism_1797251725967.avif';
import artGlassSmoked from '../assets/images/theme_art_glass_smoked_satin_1797251726265.avif';
import artGlassMicaMilk from '../assets/images/glass_mica_milk_plate_1798150531449.avif';
import artDoom from '../assets/images/preview_theme_doom_static_1797245635993.avif';
import artDoomVolcanic from '../assets/images/theme_art_doomsday_volcanic_1797248476951.avif';
import artDoomBunker from '../assets/images/theme_art_doomsday_bunker_1797251723742.avif';
import artMatrix from '../assets/images/preview_theme_matrix_animated_1797245636414.avif';
import artCyberpunk from '../assets/images/theme_art_cyberpunk_1797248474540.avif';
import artSpiderClassic from '../assets/images/theme_art_spiderman_classic_1797248476575.avif';
import artSpiderSymbiote from '../assets/images/theme_art_spiderman_symbiote_1797248477696.avif';
import artSpiderverse from '../assets/images/preview_theme_spiderverse_animated_1797245633410.avif';
import artIronman from '../assets/images/preview_theme_ironman_static_1797245632098.avif';
import artIronmanJarvis from '../assets/images/theme_art_ironman_jarvis_1797251722172.avif';
import artIronmanStark from '../assets/images/theme_art_ironman_stark_1797251723922.avif';

import emitForgedCarbon from '../assets/images/emit/emit_forged_carbon.avif';
import emitWhiteRuby from '../assets/images/emit/emit_white_ruby.avif';
import emitGoldBronze from '../assets/images/emit/emit_gold_bronze.avif';
import emitGoldSovereign from '../assets/images/emit/emit_gold_sovereign.avif';
import emitGlassFrosted from '../assets/images/emit/emit_glass_frosted_prism.avif';
import emitGlassSmoked from '../assets/images/emit/emit_glass_smoked_satin.avif';
import emitGlassMicaMilk from '../assets/images/emit/emit_glass_mica_milk.avif';
import emitDoom from '../assets/images/emit/emit_doomsday_latveria.avif';
import emitDoomVolcanic from '../assets/images/emit/emit_doomsday_volcanic.avif';
import emitDoomBunker from '../assets/images/emit/emit_doomsday_bunker.avif';
import emitMatrix from '../assets/images/emit/emit_matrix.avif';
import emitCyberpunk from '../assets/images/emit/emit_cyberpunk.avif';
import emitSpiderClassic from '../assets/images/emit/emit_spiderman_classic.avif';
import emitSpiderSymbiote from '../assets/images/emit/emit_spiderman_symbiote.avif';
import emitSpiderverse from '../assets/images/emit/emit_spiderverse.avif';
import emitIronman from '../assets/images/emit/emit_ironman_mark85.avif';
import emitIronmanJarvis from '../assets/images/emit/emit_ironman_jarvis.avif';
import emitIronmanStark from '../assets/images/emit/emit_ironman_stark.avif';

import { getThemeCollectorConfig } from './themeCollectorConfig.mjs';

const ART_ASSET_MAP = {
  'theme_art_forged_carbon_1797248475488.avif': artForgedCarbon,
  'theme_art_white_ruby_1797251724839.avif': artWhiteRuby,
  'preview_theme_goldbronze_static_1797245635412.avif': artGoldBronze,
  'theme_art_gold_sovereign_1797248478470.avif': artGoldSovereign,
  'theme_art_glass_frosted_prism_1797251725967.avif': artGlassFrosted,
  'theme_art_glass_smoked_satin_1797251726265.avif': artGlassSmoked,
  'glass_mica_milk_plate_1798150531449.avif': artGlassMicaMilk,
  'preview_theme_doom_static_1797245635993.avif': artDoom,
  'theme_art_doomsday_volcanic_1797248476951.avif': artDoomVolcanic,
  'theme_art_doomsday_bunker_1797251723742.avif': artDoomBunker,
  'preview_theme_matrix_animated_1797245636414.avif': artMatrix,
  'theme_art_cyberpunk_1797248474540.avif': artCyberpunk,
  'theme_art_spiderman_classic_1797248476575.avif': artSpiderClassic,
  'theme_art_spiderman_symbiote_1797248477696.avif': artSpiderSymbiote,
  'preview_theme_spiderverse_animated_1797245633410.avif': artSpiderverse,
  'preview_theme_ironman_static_1797245632098.avif': artIronman,
  'theme_art_ironman_jarvis_1797251722172.avif': artIronmanJarvis,
  'theme_art_ironman_stark_1797251723922.avif': artIronmanStark
};

const EMIT_ASSET_MAP = {
  'emit/emit_forged_carbon.avif': emitForgedCarbon,
  'emit/emit_white_ruby.avif': emitWhiteRuby,
  'emit/emit_gold_bronze.avif': emitGoldBronze,
  'emit/emit_gold_sovereign.avif': emitGoldSovereign,
  'emit/emit_glass_frosted_prism.avif': emitGlassFrosted,
  'emit/emit_glass_smoked_satin.avif': emitGlassSmoked,
  'emit/emit_glass_mica_milk.avif': emitGlassMicaMilk,
  'emit/emit_doomsday_latveria.avif': emitDoom,
  'emit/emit_doomsday_volcanic.avif': emitDoomVolcanic,
  'emit/emit_doomsday_bunker.avif': emitDoomBunker,
  'emit/emit_matrix.avif': emitMatrix,
  'emit/emit_cyberpunk.avif': emitCyberpunk,
  'emit/emit_spiderman_classic.avif': emitSpiderClassic,
  'emit/emit_spiderman_symbiote.avif': emitSpiderSymbiote,
  'emit/emit_spiderverse.avif': emitSpiderverse,
  'emit/emit_ironman_mark85.avif': emitIronman,
  'emit/emit_ironman_jarvis.avif': emitIronmanJarvis,
  'emit/emit_ironman_stark.avif': emitIronmanStark
};

const decodedUrls = new Set();

export function getThemeCollectorArtUrl(themeId) {
  const cfg = getThemeCollectorConfig(themeId);
  if (!cfg?.artFile) return null;
  return ART_ASSET_MAP[cfg.artFile] || null;
}

export function getThemeCollectorEmissionUrl(themeId) {
  const cfg = getThemeCollectorConfig(themeId);
  if (!cfg?.emitFile) return null;
  return EMIT_ASSET_MAP[cfg.emitFile] || null;
}

/**
 * Decodes both collector plate & pixel-exact emission map off-thread so theme switching
 * paints immediately without blank image flash or main-thread decode stutter.
 */
export function preloadThemeArtAssets(themeId) {
  if (typeof Image === 'undefined') return;
  const urls = [getThemeCollectorArtUrl(themeId), getThemeCollectorEmissionUrl(themeId)];
  for (const url of urls) {
    if (!url || decodedUrls.has(url)) continue;
    decodedUrls.add(url);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    } catch {}
  }
}
