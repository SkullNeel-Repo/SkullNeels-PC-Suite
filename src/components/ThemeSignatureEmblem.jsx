import React, { useId } from 'react';
import { getThemeSignature } from '../themes/themeSignatures.mjs';

/**
 * Hand-crafted miniature collector SVG emblems — one unmistakable iconic mark per theme.
 * Scales crisply from 14px (header/sidebar crest) up to 40px (Theme Studio cards).
 */
export default React.memo(function ThemeSignatureEmblem({
  themeId = 'forged-carbon',
  size = 18,
  className = ''
}) {
  const reactId = useId();
  const sig = getThemeSignature(themeId);
  const uid = `em-${sig.id}-${reactId.replace(/:/g, '')}`;

  const renderArtwork = () => {
    switch (sig.id) {
      /* 1. White & Ruby Red — Faceted Emerald-Cut Pigeon-Blood Ruby Gemstone */
      case 'white-ruby':
        return (
          <g>
            <defs>
              <linearGradient id={`${uid}-ruby`} x1="15%" y1="10%" x2="85%" y2="90%">
                <stop offset="0%" stopColor="#ff6b8b" />
                <stop offset="38%" stopColor="#e11d48" />
                <stop offset="78%" stopColor="#9f1239" />
                <stop offset="100%" stopColor="#58081e" />
              </linearGradient>
              <linearGradient id={`${uid}-table`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ffe4e6" stopOpacity="0.9" />
                <stop offset="50%" stopColor="#fb7185" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#881337" stopOpacity="0.8" />
              </linearGradient>
            </defs>
            {/* Platinum prong setting */}
            <polygon points="16,2 27,9 27,23 16,30 5,23 5,9" fill="none" stroke="#64748b" strokeWidth="1.35" />
            {/* Faceted Ruby Cut */}
            <polygon points="16,3.5 25.5,9.8 25.5,22.2 16,28.5 6.5,22.2 6.5,9.8" fill={`url(#${uid}-ruby)`} stroke="#fda4af" strokeWidth="0.7" />
            {/* Crown facet ribs */}
            <path d="M16 3.5 L16 8.5 M25.5 9.8 L21.5 12.2 M25.5 22.2 L21.5 19.8 M16 28.5 L16 23.5 M6.5 22.2 L10.5 19.8 M6.5 9.8 L10.5 12.2" stroke="#ffe4e6" strokeOpacity="0.55" strokeWidth="0.7" />
            {/* Inner emerald-cut table */}
            <polygon points="16,8.5 21.5,12.2 21.5,19.8 16,23.5 10.5,19.8 10.5,12.2" fill={`url(#${uid}-table)`} stroke="#ffffff" strokeOpacity="0.7" strokeWidth="0.6" />
            {/* Diamond-bright specular star */}
            <path d="M12.5 9.5 L13.4 11.4 L15.3 12.2 L13.4 13 L12.5 14.9 L11.6 13 L9.7 12.2 L11.6 11.4 Z" fill="#ffffff" />
          </g>
        );

      /* 2. Spider-Man Symbiote — Razor Stark-White Symbiote Spider Crest */
      case 'spiderman-symbiote':
        return (
          <g>
            <circle cx="16" cy="16" r="14" fill="#07070c" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.2" />
            {/* Symbiote sharp-swept white spider */}
            <path
              d="M16 7.5 L18 11.2 L17.3 14.5 L19.2 19.5 L16 25 L12.8 19.5 L14.7 14.5 L14 11.2 Z"
              fill="#ffffff"
            />
            {/* Sweeping venom-style angular legs */}
            <path
              d="M14.2 12 L9.5 6.8 L6.2 9.8 M13.8 14 L7.4 11.4 L5.2 15.6 M14 16.2 L7.6 17.8 L6.4 22.6 M14.6 18.2 L9.8 22.4 L10.2 26.2 M17.8 12 L22.5 6.8 L25.8 9.8 M18.2 14 L24.6 11.4 L26.8 15.6 M18 16.2 L24.4 17.8 L25.6 22.6 M17.4 18.2 L22.2 22.4 L21.8 26.2"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.55"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );

      /* 3. Spider-Man Classic — Scarlet Suit Web & Chest Spider Emblem */
      case 'spiderman-classic':
        return (
          <g>
            <circle cx="16" cy="16" r="14" fill="#b91c1c" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.2" />
            {/* Tensile web spokes */}
            <path d="M16 2 V30 M2 16 H30 M6.2 6.2 L25.8 25.8 M25.8 6.2 L6.2 25.8" stroke="#0b1736" strokeOpacity="0.48" strokeWidth="0.8" />
            <circle cx="16" cy="16" r="9.5" fill="none" stroke="#0b1736" strokeOpacity="0.45" strokeWidth="0.75" />
            {/* Classic black-and-white outlined chest spider */}
            <path
              d="M16 9 L17.6 12.2 L17 15 L18.5 19.2 L16 23.2 L13.5 19.2 L15 15 L14.4 12.2 Z"
              fill="#070d1f"
              stroke="#ffffff"
              strokeWidth="0.65"
            />
            <path
              d="M14.4 12.6 L10.2 8.5 L8.2 11.4 M14.2 14.5 L8.8 13.4 L7.5 16.8 M14.4 16.4 L9.2 18.2 L8.8 21.8 M15 18.2 L11.4 21.8 L11.8 24.8 M17.6 12.6 L21.8 8.5 L23.8 11.4 M17.8 14.5 L23.2 13.4 L24.5 16.8 M17.6 16.4 L22.8 18.2 L23.2 21.8 M17 18.2 L20.6 21.8 L20.2 24.8"
              fill="none"
              stroke="#070d1f"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );

      /* 4. Across The Spider-Verse — Chromatic Glitch Spray Spider */
      case 'spiderman-spiderverse':
        return (
          <g>
            <circle cx="16" cy="16" r="14" fill="#090912" stroke="#00e5ff" strokeOpacity="0.75" strokeWidth="1.15" />
            {/* Cyan chromatic offset shadow */}
            <g transform="translate(1.2, -0.7)" opacity="0.85">
              <path d="M16 9 L18 13 L16 22.8 L14 13 Z" fill="#00e5ff" />
              <path d="M14 13 L8.5 9 M14 15.5 L7.5 16 M14.5 18 L9.5 22.5 M18 13 L23.5 9 M18 15.5 L24.5 16 M17.5 18 L22.5 22.5" stroke="#00e5ff" strokeWidth="1.5" strokeLinecap="round" />
            </g>
            {/* Spray Red primary spider */}
            <g transform="translate(-0.7, 0.5)">
              <path d="M16 9 L18.2 13.2 L16 23.2 L13.8 13.2 Z" fill="#ff1744" />
              <path d="M14 13 L8.5 9 M14 15.5 L7.5 16 M14.5 18 L9.5 22.5 M18 13 L23.5 9 M18 15.5 L24.5 16 M17.5 18 L22.5 22.5" stroke="#ff1744" strokeWidth="1.6" strokeLinecap="round" />
            </g>
          </g>
        );

      /* 5. Iron Man Mark 85 — Glowing Arc Reactor Heart + Gold Containment Ring */
      case 'ironman-mark85':
        return (
          <g>
            <defs>
              <radialGradient id={`${uid}-arc`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="45%" stopColor="#7df9ff" />
                <stop offset="85%" stopColor="#0284c7" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#0c4a6e" stopOpacity="0" />
              </radialGradient>
            </defs>
            {/* Crimson & Gold Armored Bezel */}
            <polygon points="16,1.8 28.5,8.8 28.5,23.2 16,30.2 3.5,23.2 3.5,8.8" fill="#5c0a0e" stroke="#e5be48" strokeWidth="1.5" />
            {/* Arc Reactor outer turbine segments */}
            <circle cx="16" cy="16" r="10.2" fill="#062236" stroke="#7df9ff" strokeWidth="1.2" strokeDasharray="3.5 2.2" />
            {/* Iconic Mark 85 Inverted Triangle / Shield Heart */}
            <polygon points="7.8,10.8 24.2,10.8 16,25.2" fill={`url(#${uid}-arc)`} stroke="#e0faff" strokeWidth="1.15" strokeLinejoin="round" />
            <polygon points="11.5,12.8 20.5,12.8 16,20.8" fill="#ffffff" fillOpacity="0.92" />
          </g>
        );

      /* 6. J.A.R.V.I.S. Holographic HUD — Rotating Reticle Core */
      case 'ironman-jarvis':
        return (
          <g>
            <circle cx="16" cy="16" r="13.5" fill="#031424" stroke="#00e5ff" strokeOpacity="0.5" strokeWidth="1" />
            <circle cx="16" cy="16" r="10.5" fill="none" stroke="#00e5ff" strokeWidth="1.4" strokeDasharray="10 4 4 4" />
            <circle cx="16" cy="16" r="6.8" fill="none" stroke="#ffb703" strokeWidth="1.3" strokeDasharray="7 3" />
            <circle cx="16" cy="16" r="2.6" fill="#00e5ff" />
            <path d="M16 3 V6.5 M16 25.5 V29 M3 16 H6.5 M25.5 16 H29" stroke="#ffb703" strokeWidth="1.2" strokeLinecap="round" />
          </g>
        );

      /* 7. Titanium Stark Workshop — CAD Repulsor Schematic Crest */
      case 'ironman-stark':
        return (
          <g>
            <circle cx="16" cy="16" r="13.5" fill="#18151a" stroke="#e5be65" strokeWidth="1.3" />
            <circle cx="16" cy="16" r="9.2" fill="none" stroke="#38bdf8" strokeWidth="1.1" strokeDasharray="3 2" />
            <path d="M16 4.5 V27.5 M4.5 16 H27.5" stroke="#38bdf8" strokeOpacity="0.55" strokeWidth="0.8" />
            <polygon points="16,9.5 21.6,12.8 21.6,19.2 16,22.5 10.4,19.2 10.4,12.8" fill="#dc2626" fillOpacity="0.85" stroke="#fde68a" strokeWidth="1" />
            <circle cx="16" cy="16" r="2.8" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1" />
          </g>
        );

      /* 8. Doomsday: Latverian Steel — Riveted Armor Mask & Emerald Rune */
      case 'doomsday-latveria':
        return (
          <g>
            <polygon points="16,2.2 27.5,8.2 25.5,23.5 16,29.8 6.5,23.5 4.5,8.2" fill="#232c28" stroke="#cbd5e1" strokeWidth="1.4" />
            {/* Rivets */}
            <circle cx="9.2" cy="9.8" r="1.1" fill="#e2e8f0" />
            <circle cx="22.8" cy="9.8" r="1.1" fill="#e2e8f0" />
            <circle cx="9.6" cy="22.2" r="1.1" fill="#e2e8f0" />
            <circle cx="22.4" cy="22.2" r="1.1" fill="#e2e8f0" />
            {/* Glowing Emerald Eye Slits & Arcane Rune */}
            <path d="M9.8 14.2 L14.5 15.2 L10.6 16.4 Z M22.2 14.2 L17.5 15.2 L21.4 16.4 Z" fill="#34d399" />
            <path d="M12.5 20.5 H19.5 M14 23 H18" stroke="#10b981" strokeWidth="1.3" strokeLinecap="round" />
          </g>
        );

      /* 9. Doomsday: Volcanic Basalt — Fractured Magma Core */
      case 'doomsday-volcanic':
        return (
          <g>
            <polygon points="16,2 28,10 24.5,26 16,30 7.5,26 4,10" fill="#181110" stroke="#a8a29e" strokeWidth="1.3" />
            {/* Glowing Molten Fissures */}
            <path
              d="M16 3.5 L14.5 11.5 L20.5 15 L15.2 21.5 L17.2 28.2 M8 12.5 L14.5 11.5 M24.2 11.8 L20.5 15 M9.5 23.5 L15.2 21.5"
              fill="none"
              stroke="#ef4444"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="16" cy="15.2" r="3.1" fill="#fb923c" />
            <circle cx="16" cy="15.2" r="1.5" fill="#fef08a" />
          </g>
        );

      /* 10. Doomsday: Tungsten Citadel — Bolted Blast Shield & Hazard Core */
      case 'doomsday-bunker':
        return (
          <g>
            <polygon points="16,2.5 28,9.2 28,22.8 16,29.5 4,22.8 4,9.2" fill="#151726" stroke="#94a3b8" strokeWidth="1.35" />
            <path d="M8.5 12 L16 7.8 L23.5 12" fill="none" stroke="#f59e0b" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M8.5 20 L16 24.2 L23.5 20" fill="none" stroke="#f59e0b" strokeWidth="1.6" strokeLinecap="round" />
            <polygon points="16,11.2 20.8,16 16,20.8 11.2,16" fill="#a855f7" stroke="#f5d0fe" strokeWidth="0.9" />
          </g>
        );

      /* 11. Matrix Ghost Kernel Root — Phosphor Wireframe Matrix Node */
      case 'matrix':
        return (
          <g>
            <rect x="3" y="3" width="26" height="26" rx="4" fill="#010904" stroke="#22ff66" strokeWidth="1.35" />
            <path d="M9 7 V25 M16 5 V27 M23 7 V25" stroke="#22ff66" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="2 2" />
            <rect x="10.5" y="10.5" width="11" height="11" fill="none" stroke="#22ff66" strokeWidth="1.4" />
            <rect x="14" y="14" width="4" height="4" fill="#86efac" />
          </g>
        );

      /* 12. Cyberpunk Night-City Neon — Cyber Deck Circuit Chip */
      case 'cyberpunk':
        return (
          <g>
            <polygon points="8,3 24,3 29,8 29,24 24,29 8,29 3,24 3,8" fill="#110524" stroke="#00f0ff" strokeWidth="1.3" />
            <path d="M8 10 H24 L19 16 H25 L11 24 L14 17 H8 Z" fill="#ff2a85" stroke="#ffd1e8" strokeWidth="0.7" strokeLinejoin="round" />
            <circle cx="8.5" cy="23.5" r="1.4" fill="#00f0ff" />
            <circle cx="23.5" cy="8.5" r="1.4" fill="#00f0ff" />
          </g>
        );

      /* 13. Rose-Bronze & Smoked Obsidian — Horology Tourbillon Gear */
      case 'gold-bronze':
        return (
          <g>
            <circle cx="16" cy="16" r="13.2" fill="#120c09" stroke="#d99352" strokeWidth="1.35" />
            <circle cx="16" cy="16" r="9.2" fill="none" stroke="#fae0c3" strokeWidth="1.5" strokeDasharray="2.5 2.3" />
            <path d="M16 6.8 V25.2 M6.8 16 H25.2 M9.5 9.5 L22.5 22.5 M22.5 9.5 L9.5 22.5" stroke="#d99352" strokeWidth="1.1" />
            <circle cx="16" cy="16" r="3.4" fill="#fae0c3" stroke="#784414" strokeWidth="1.1" />
          </g>
        );

      /* 14. Sovereign Jet & Electrum — 24K Electrum Crown Star */
      case 'gold-sovereign':
        return (
          <g>
            <rect x="3" y="3" width="26" height="26" rx="6" fill="#050507" stroke="#e5be48" strokeWidth="1.4" />
            <rect x="5.8" y="5.8" width="20.4" height="20.4" rx="4" fill="none" stroke="#fff4cc" strokeOpacity="0.45" strokeWidth="0.75" />
            <path d="M16 7 L18.4 13.6 L25 16 L18.4 18.4 L16 25 L13.6 18.4 L7 16 L13.6 13.6 Z" fill="#f5d469" stroke="#fff4cc" strokeWidth="0.7" />
          </g>
        );

      /* 15. Crisp Clear Frost & Milk — Faceted Ice-Sapphire Prism */
      case 'glass-clear-milk':
        return (
          <g>
            <polygon points="16,2.5 27.5,9.2 27.5,22.8 16,29.5 4.5,22.8 4.5,9.2" fill="#e0f2fe" stroke="#0284c7" strokeWidth="1.4" />
            <path d="M16 3.5 V28.5 M5.2 9.8 L26.8 22.2 M26.8 9.8 L5.2 22.2" stroke="#0284c7" strokeWidth="1.15" />
            <polygon points="16,9.5 21.5,12.8 21.5,19.2 16,22.5 10.5,19.2 10.5,12.8" fill="#ffffff" fillOpacity="0.88" stroke="#38bdf8" strokeWidth="1" />
          </g>
        );

      /* 16. Smoked Crystal & Satin Milk — Faceted Moonstone Crystal */
      case 'glass-smoked-satin':
        return (
          <g>
            <polygon points="16,2.5 27,16 16,29.5 5,16" fill="#17273f" stroke="#bae6fd" strokeWidth="1.35" />
            <polygon points="16,6.8 22.8,16 16,25.2 9.2,16" fill="#7dd3fc" fillOpacity="0.32" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="0.9" />
            <path d="M16 2.5 V29.5 M5 16 H27" stroke="#e2e8f0" strokeOpacity="0.4" strokeWidth="0.8" />
          </g>
        );

      /* 17. Mica Clear & Frosted Milk — Iridescent Mica Mineral Planes */
      case 'glass-mica-milk':
        return (
          <g>
            <polygon points="14,3 25,8.5 25,20.5 14,26 3,20.5 3,8.5" fill="#dbeafe" stroke="#1d4ed8" strokeWidth="1.25" />
            <polygon points="18,6 29,11.5 29,23.5 18,29 7,23.5 7,11.5" fill="#ffffff" fillOpacity="0.72" stroke="#2563eb" strokeWidth="1.25" />
            <circle cx="18" cy="17.5" r="3" fill="#2563eb" />
          </g>
        );

      /* 18. Forged Carbon (Default) — Precision Hex Aero-Turbine */
      case 'forged-carbon':
      default:
        return (
          <g>
            <polygon points="16,2.4 27.6,9.2 27.6,22.8 16,29.6 4.4,22.8 4.4,9.2" fill="#111622" stroke="#94a3b8" strokeWidth="1.35" />
            <circle cx="16" cy="16" r="7.4" fill="none" stroke="#ff661a" strokeWidth="1.4" strokeDasharray="5 2.5" />
            <circle cx="16" cy="16" r="3.2" fill="#ff661a" />
            <circle cx="16" cy="16" r="1.3" fill="#fff3e0" />
          </g>
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      data-theme-emblem={sig.id}
      className={`shrink-0 select-none ${className}`}
    >
      {renderArtwork()}
    </svg>
  );
});
