import artIronman from '../assets/images/preview_theme_ironman_static_1797245632098.jpg';
import artDoom from '../assets/images/preview_theme_doom_static_1797245635993.jpg';
import artSpiderverse from '../assets/images/preview_theme_spiderverse_animated_1797245633410.jpg';
import artGoldBronze from '../assets/images/preview_theme_goldbronze_static_1797245635412.jpg';
import artMatrix from '../assets/images/preview_theme_matrix_animated_1797245636414.jpg';
import { getThemeCollectorConfig } from './themeCollectorConfig.mjs';

const ART_ASSET_MAP = {
  'preview_theme_ironman_static_1797245632098.jpg': artIronman,
  'preview_theme_doom_static_1797245635993.jpg': artDoom,
  'preview_theme_spiderverse_animated_1797245633410.jpg': artSpiderverse,
  'preview_theme_goldbronze_static_1797245635412.jpg': artGoldBronze,
  'preview_theme_matrix_animated_1797245636414.jpg': artMatrix
};

export function getThemeCollectorArtUrl(themeId) {
  const cfg = getThemeCollectorConfig(themeId);
  if (!cfg?.artFile) return null;
  return ART_ASSET_MAP[cfg.artFile] || null;
}
