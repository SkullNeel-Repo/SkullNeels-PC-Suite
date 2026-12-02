---
trigger: glob
globs: "src/**/*.jsx, src/**/*.css, electron/*html, electron/hud-*.js"
description: "Enforces contrast across all 18 themes, semantic CSS tokens, plain-English safety labels, and offline assets."
---

# Frontend & 18-Theme Rules

- **18-Theme Contrast Safety**: Maintain readable foreground/background contrast, borders, badges, and focus states across all 18 themes in `src/themes/themes.js` — especially light (`white-ruby`) and glass (`glass-clear-milk`, `glass-mica-milk`) surfaces.
- **Semantic CSS Tokens**: Use theme-scoped CSS custom properties and semantic token classes in `src/index.css` and `electron/hud-theme.js` instead of brittle `!important` overrides or hardcoded dark-only colors.
- **Plain-English Safety Labels**: Display beginner-friendly explanations and `SafetyTierBadge` risk tiers for cleaner, optimizer, service, network, and debloater actions so users clearly understand impact before running changes.
- **Offline Assets & Strict CSP**: Avoid external CDN font or script links (`fonts.googleapis.com`, etc.) once offline fonts are bundled, and keep renderer/HUD markup CSP-compliant without inline `<script>` handlers.
