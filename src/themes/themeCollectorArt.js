import artForgedCarbon from '../assets/images/theme_art_forged_carbon_1797248475488.jpg';
import artWhiteRuby from '../assets/images/theme_art_white_ruby_1797251724839.jpg';
import artGoldBronze from '../assets/images/preview_theme_goldbronze_static_1797245635412.jpg';
import artGoldSovereign from '../assets/images/theme_art_gold_sovereign_1797248478470.jpg';
import artGlassFrosted from '../assets/images/theme_art_glass_frosted_prism_1797251725967.jpg';
import artGlassSmoked from '../assets/images/theme_art_glass_smoked_satin_1797251726265.jpg';
import artDoom from '../assets/images/preview_theme_doom_static_1797245635993.jpg';
import artDoomVolcanic from '../assets/images/theme_art_doomsday_volcanic_1797248476951.jpg';
import artDoomBunker from '../assets/images/theme_art_doomsday_bunker_1797251723742.jpg';
import artMatrix from '../assets/images/preview_theme_matrix_animated_1797245636414.jpg';
import artCyberpunk from '../assets/images/theme_art_cyberpunk_1797248474540.jpg';
import artSpiderClassic from '../assets/images/theme_art_spiderman_classic_1797248476575.jpg';
import artSpiderSymbiote from '../assets/images/theme_art_spiderman_symbiote_1797248477696.jpg';
import artSpiderverse from '../assets/images/preview_theme_spiderverse_animated_1797245633410.jpg';
import artIronman from '../assets/images/preview_theme_ironman_static_1797245632098.jpg';
import artIronmanJarvis from '../assets/images/theme_art_ironman_jarvis_1797251722172.jpg';
import artIronmanStark from '../assets/images/theme_art_ironman_stark_1797251723922.jpg';
import { getThemeCollectorConfig } from './themeCollectorConfig.mjs';

const ART_ASSET_MAP = {
  'theme_art_forged_carbon_1797248475488.jpg': artForgedCarbon,
  'theme_art_white_ruby_1797251724839.jpg': artWhiteRuby,
  'preview_theme_goldbronze_static_1797245635412.jpg': artGoldBronze,
  'theme_art_gold_sovereign_1797248478470.jpg': artGoldSovereign,
  'theme_art_glass_frosted_prism_1797251725967.jpg': artGlassFrosted,
  'theme_art_glass_smoked_satin_1797251726265.jpg': artGlassSmoked,
  'preview_theme_doom_static_1797245635993.jpg': artDoom,
  'theme_art_doomsday_volcanic_1797248476951.jpg': artDoomVolcanic,
  'theme_art_doomsday_bunker_1797251723742.jpg': artDoomBunker,
  'preview_theme_matrix_animated_1797245636414.jpg': artMatrix,
  'theme_art_cyberpunk_1797248474540.jpg': artCyberpunk,
  'theme_art_spiderman_classic_1797248476575.jpg': artSpiderClassic,
  'theme_art_spiderman_symbiote_1797248477696.jpg': artSpiderSymbiote,
  'preview_theme_spiderverse_animated_1797245633410.jpg': artSpiderverse,
  'preview_theme_ironman_static_1797245632098.jpg': artIronman,
  'theme_art_ironman_jarvis_1797251722172.jpg': artIronmanJarvis,
  'theme_art_ironman_stark_1797251723922.jpg': artIronmanStark
};

export function getThemeCollectorArtUrl(themeId) {
  const cfg = getThemeCollectorConfig(themeId);
  if (!cfg?.artFile) return null;
  return ART_ASSET_MAP[cfg.artFile] || null;
}
