import React, { useId, useState, useEffect } from 'react';

const BRAND_MATCHERS = [
  { key: 'chrome', re: /\b(google\s*chrome|chrome)\b/i },
  { key: 'firefox', re: /\b(mozilla\s*firefox|firefox)\b/i },
  { key: 'brave', re: /\bbrave\b/i },
  { key: 'vivaldi', re: /\bvivaldi\b/i },
  { key: 'operagx', re: /\bopera\b/i },
  { key: 'edge', re: /\bmicrosoft\s*edge\b/i },
  { key: 'vlc', re: /\bvlc\b/i },
  { key: 'mpv', re: /\bmpv\b/i },
  { key: 'potplayer', re: /\bpotplayer\b/i },
  { key: 'foobar2000', re: /\bfoobar2000\b/i },
  { key: 'obs', re: /\bobs\s*studio\b/i },
  { key: 'musicbee', re: /\bmusicbee\b/i },
  { key: 'steam', re: /\bsteam\b/i },
  { key: 'epicgames', re: /\bepic\s*games\b/i },
  { key: 'valorant', re: /\b(valorant|riot\s*client|riot\s*vanguard)\b/i },
  { key: 'discord', re: /\bdiscord\b/i },
  { key: 'battlenet', re: /\bbattle\.?net\b/i },
  { key: 'eaapp', re: /\b(ea\s*app|ea\s*desktop)\b/i },
  { key: 'ubisoft', re: /\bubisoft\b/i },
  { key: 'afterburner', re: /\bafterburner\b/i },
  { key: 'playnite', re: /\bplaynite\b/i },
  { key: 'winrar', re: /\bwinrar\b/i },
  { key: 'sevenzip', re: /\b7-?zip\b/i },
  { key: 'notepadpp', re: /notepad\+\+/i },
  { key: 'everything', re: /\beverything\b/i },
  { key: 'powertoys', re: /\bpowertoys\b/i },
  { key: 'cpuz', re: /\bcpu-?z\b/i },
  { key: 'hwinfo', re: /\bhwinfo\b/i },
  { key: 'crystaldisk', re: /\bcrystaldisk\b/i },
  { key: 'vscode', re: /\bvisual\s*studio\s*code\b/i },
  { key: 'git', re: /\bgit\b/i },
  { key: 'nvidia', re: /\b(nvidia|geforce|physx|cuda)\b/i },
  { key: 'amd', re: /\b(amd\s*software|radeon|adrenalin|ryzen\s*master)\b/i },
  { key: 'amd_chipset', re: /\bamd\s*chipset\b/i },
  { key: 'intel', re: /\bintel\b/i },
  { key: 'asus', re: /\b(asus|armoury|aura)\b/i },
  { key: 'msi', re: /\bmsi\b/i },
  { key: 'asrock', re: /\basrock\b/i },
  { key: 'realtek', re: /\brealtek\b/i },
  { key: 'corsair', re: /\b(corsair|icue)\b/i },
  { key: 'lianli', re: /\b(lian\s*li|l-?connect)\b/i },
  { key: 'openrgb', re: /\bopenrgb\b/i },
  { key: 'gigabyte', re: /\b(gigabyte|aorus|gcc|control\s*center)\b/i },
  { key: 'logitech', re: /\blogitech\b/i },
  { key: 'razer', re: /\brazer\b/i },
  { key: 'steelseries', re: /\bsteelseries\b/i },
  { key: 'wooting', re: /\b(wooting|wootility)\b/i },
  { key: 'dotnet', re: /(\.net|dotnet)/i },
  { key: 'vcredist', re: /(visual\s*c\+\+|vc\+\+|redistributable)/i },
  { key: 'directx', re: /\bdirectx\b/i },
  { key: 'windowsterminal', re: /\bwindows\s*terminal\b/i },
  { key: 'spotify', re: /\bspotify\b/i },
  { key: 'libreoffice', re: /\blibreoffice\b/i },
  { key: 'onlyoffice', re: /\bonlyoffice\b/i },
  { key: 'acrobat', re: /\b(acrobat|adobe\s*acrobat)\b/i },
  { key: 'notion', re: /\bnotion\b/i },
  { key: 'obsidian', re: /\bobsidian\b/i },
  { key: 'thunderbird', re: /\bthunderbird\b/i },
  { key: 'bitwarden', re: /\bbitwarden\b/i },
  { key: 'pdf24', re: /\bpdf24\b/i },
  { key: 'teams', re: /\bmicrosoft\s*teams\b/i },
  { key: 'zoom', re: /\bzoom\b/i },
  { key: 'slack', re: /\bslack\b/i },
  { key: 'rustdesk', re: /\brustdesk\b/i },
  { key: 'audacity', re: /\baudacity\b/i },
  { key: 'handbrake', re: /\bhandbrake\b/i },
  { key: 'davinci', re: /\b(davinci|blackmagic)\b/i },
  { key: 'kdenlive', re: /\bkdenlive\b/i },
  { key: 'shotcut', re: /\bshotcut\b/i },
  { key: 'blender', re: /\bblender\b/i },
  { key: 'figma', re: /\bfigma\b/i },
  { key: 'gimp', re: /\bgimp\b/i },
  { key: 'krita', re: /\bkrita\b/i },
  { key: 'inkscape', re: /\binkscape\b/i },
  { key: 'sharex', re: /\bsharex\b/i },
  { key: 'docker', re: /\bdocker\b/i },
  { key: 'python', re: /\bpython\b/i },
  { key: 'nodejs', re: /\b(node\.?js|openjs)\b/i },
  { key: 'postman', re: /\bpostman\b/i },
  { key: 'putty', re: /\bputty\b/i },
  { key: 'fluxer', re: /\bfluxer\b/i },
  { key: 'streamlabs', re: /\bstreamlabs\b/i },
  { key: 'meldstudio', re: /\bmeld\s*studio\b/i },
  { key: 'elgato', re: /\belgato\b/i },
  { key: 'thermaltake', re: /\b(thermaltake|tt\s*rgb)\b/i },
  { key: 'nzxt', re: /\bnzxt\b/i },
  { key: 'signalrgb', re: /\bsignalrgb\b/i },
  { key: 'fancontrol', re: /\bfancontrol\b/i },
  { key: 'coolermaster', re: /\b(cooler\s*master|masterplus)\b/i },
  { key: 'hyte', re: /\bhyte\b/i },
  { key: 'hyperx', re: /\bhyperx\b/i },
  { key: 'glorious', re: /\bglorious\b/i },
  { key: 'pulsar', re: /\bpulsar\b/i },
  { key: 'keychron', re: /\bkeychron\b/i },
  { key: 'moza', re: /\bmoza\b/i },
  { key: 'telegram', re: /\btelegram\b/i },
  { key: 'signal', re: /\bsignal\s*desktop\b/i },
  { key: 'teamspeak', re: /\bteamspeak\b/i },
  { key: 'streamerbot', re: /\bstreamer\.?bot\b/i },
  { key: 'chatterino', re: /\bchatterino\b/i },
  { key: 'voicemeeter', re: /\b(voicemeeter|vb-?audio)\b/i },
  { key: 'rode', re: /\br[oø]de\b/i },
  { key: 'reaper', re: /\breaper\b/i },
  { key: 'medal', re: /\bmedal\b/i },
  { key: 'gog', re: /\bgog\b/i },
  { key: 'heroic', re: /\bheroic\b/i },
  { key: 'parsec', re: /\bparsec\b/i },
  { key: 'moonlight', re: /\bmoonlight\b/i },
  { key: 'sunshine', re: /\bsunshine\b/i },
  { key: 'wiztree', re: /\bwiztree\b/i },
  { key: 'gpuz', re: /\bgpu-?z\b/i },
  { key: 'rufus', re: /\brufus\b/i },
  { key: 'localsend', re: /\blocalsend\b/i },
  { key: 'qbittorrent', re: /\bqbittorrent\b/i },
  { key: 'tailscale', re: /\btailscale\b/i },
  { key: 'cloudflare', re: /\bcloudflare\b/i },
  { key: 'proton', re: /\bproton\s*vpn\b/i },
  { key: 'mullvad', re: /\bmullvad\b/i },
  { key: 'capcut', re: /\bcapcut\b/i },
  { key: 'canva', re: /\bcanva\b/i },
  { key: 'github', re: /\bgithub\b/i },
  { key: 'wireshark', re: /\bwireshark\b/i },
  { key: 'librewolf', re: /\blibrewolf\b/i },
  { key: 'zenbrowser', re: /\bzen\s*browser\b/i },
  { key: 'sumatrapdf', re: /\bsumatra\s*pdf\b/i },
  { key: 'keepassxc', re: /\bkeepassxc\b/i },
  { key: 'onepassword', re: /\b1password\b/i },
  { key: 'googledrive', re: /\bgoogle\s*drive\b/i },
  { key: 'dropbox', re: /\bdropbox\b/i },
  { key: 'anki', re: /\banki\b/i },
  { key: 'calibre', re: /\bcalibre\b/i },
  { key: 'zotero', re: /\bzotero\b/i },
  { key: 'anydesk', re: /\banydesk\b/i },
  { key: 'xsplit', re: /\bxsplit\b/i },
  { key: 'prismlive', re: /\bprism\s*live\b/i },
  { key: 'equalizerapo', re: /\bequalizer\s*apo\b/i },
  { key: 'soundswitch', re: /\bsoundswitch\b/i },
  { key: 'eartrumpet', re: /\beartrumpet\b/i },
  { key: 'aimp', re: /\baimp\b/i },
  { key: 'stremio', re: /\bstremio\b/i },
  { key: 'plex', re: /\bplex\b/i },
  { key: 'jellyfin', re: /\bjellyfin\b/i },
  { key: 'paintnet', re: /\bpaint\.net\b/i },
  { key: 'darktable', re: /\bdarktable\b/i },
  { key: 'jetbrains', re: /\bjetbrains\b/i },
  { key: 'sublime', re: /\bsublime\s*text\b/i },
  { key: 'bruno', re: /\bbruno\b/i },
  { key: 'dbeaver', re: /\bdbeaver\b/i },
  { key: 'winscp', re: /\bwinscp\b/i },
  { key: 'filezilla', re: /\bfilezilla\b/i },
  { key: 'vortex', re: /\bvortex\b/i },
  { key: 'prismlauncher', re: /\bprism\s*launcher\b/i },
  { key: 'modrinth', re: /\bmodrinth\b/i },
  { key: 'windirstat', re: /\bwindirstat\b/i },
  { key: 'ventoy', re: /\bventoy\b/i },
  { key: 'autohotkey', re: /\bautohotkey\b/i },
  { key: 'tourbox', re: /\btourbox\b/i },
  { key: 'riseupvpn', re: /\briseup\s*vpn\b/i },
  { key: 'psiphon', re: /\bpsiphon\b/i },
  { key: 'wireguard', re: /\bwireguard\b/i },
  { key: 'openvpn', re: /\bopenvpn\b/i },
  { key: 'hideme', re: /\bhide\.?me\b/i },
  { key: 'windscribe', re: /\bwindscribe\b/i },
  { key: 'privadovpn', re: /\bprivado\s*vpn\b/i },
  { key: 'adguardvpn', re: /\badguard\s*vpn\b/i },
  { key: 'tunnelbear', re: /\btunnelbear\b/i },
  { key: 'zerotier', re: /\bzerotier\b/i },
  { key: 'cyberghost', re: /\bcyberghost\b/i },
  { key: 'pia', re: /\bprivate\s*internet\s*access\b/i },
  { key: 'nordvpn', re: /\bnord\s*vpn\b/i },
  { key: 'surfshark', re: /\bsurfshark\b/i },
  { key: 'expressvpn', re: /\bexpress\s*vpn\b/i },
  { key: 'ivpn', re: /\bivpn\b/i },
  { key: 'airvpn', re: /\b(airvpn|eddie\s*-?\s*vpn)\b/i },
  { key: 'arc', re: /\barc(\s*browser)?\b/i },
  { key: 'waterfox', re: /\bwaterfox\b/i }
];

export function resolveBrandKey(name = '', publisher = '', explicitKey = '') {
  if (explicitKey) return explicitKey;
  const haystack = `${name || ''} ${publisher || ''}`.trim();
  if (!haystack) return '';
  for (const m of BRAND_MATCHERS) {
    if (m.re.test(haystack)) return m.key;
  }
  return '';
}

function renderBrandSvg(key, uid = '') {
  const ffGradId = `ffG-${uid}`;
  const edgeGradId = `edgeG-${uid}`;
  switch (key) {
    case 'chrome':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="15" fill="#1e293b" />
          <path d="M18 3a15 15 0 0 1 13.4 8.2H18Z" fill="#EA4335" />
          <path d="M31.4 11.2A15 15 0 0 1 18 33l6.5-11.2L18 11.2Z" fill="#FBBC05" />
          <path d="M18 33A15 15 0 0 1 4.6 11.2L11.5 21.8 18 33Z" fill="#34A853" />
          <circle cx="18" cy="18" r="6.8" fill="#ffffff" />
          <circle cx="18" cy="18" r="5" fill="#4285F4" />
        </svg>
      );
    case 'firefox':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id={ffGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FF980E" />
              <stop offset="65%" stopColor="#FF5319" />
              <stop offset="100%" stopColor="#D61F69" />
            </linearGradient>
          </defs>
          <circle cx="18" cy="18" r="14.5" fill={`url(#${ffGradId})`} />
          <circle cx="19" cy="18.5" r="7.2" fill="#4E2A8E" />
          <path d="M8 14c2.8-5.5 10-8.5 15.5-5.5-4.5 0-6.8 2.8-5.2 6 3 1 5.2 3.8 4.4 7-1 3.7-5 5.4-8.8 4-3.7-1.4-7-6-5.9-11.5Z" fill="#FFD13B" opacity="0.92" />
        </svg>
      );
    case 'brave':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M18 3 31 8l-2.6 14.5L18 33 7.6 22.5 5 8Z" fill="#FB542B" />
          <path d="M18 7.2 26 11l-1.8 10.2L18 27.8l-6.2-6.6L10 11Z" fill="#FFF3ED" />
          <path d="M18 11.2 22.5 14 21 20.5 18 23l-3-2.5L13.5 14Z" fill="#FF7654" />
        </svg>
      );
    case 'vivaldi':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#EF3939" />
          <path d="M10.5 11.5 18 26.5l7.5-15c.7-1.4-.3-3-1.8-3-1.1 0-2 .7-2.4 1.7l-3.3 7.4-3.3-7.4c-.4-1-1.3-1.7-2.4-1.7-1.5 0-2.5 1.6-1.8 3Z" fill="#ffffff" />
        </svg>
      );
    case 'operagx':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#14111D" stroke="#FA1E4E" strokeWidth="2.5" />
          <ellipse cx="18" cy="18" rx="8.2" ry="11.2" fill="none" stroke="#FA1E4E" strokeWidth="3.6" />
          <path d="M23 11.5c2.2 2 3.2 4.3 3.2 6.5s-1 4.5-3.2 6.5" fill="none" stroke="#FF6B93" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'edge':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id={edgeGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0C59A4" />
              <stop offset="60%" stopColor="#0089D6" />
              <stop offset="100%" stopColor="#35D07F" />
            </linearGradient>
          </defs>
          <path d="M29.5 23.2c-2.6 5.2-8.2 8.8-14.2 8.3-6.6-.6-11.8-6.4-11.3-13.2.5-7 6.5-12.8 14-12.8 7 0 13 4.8 13.5 11.3.2 2.2-1.4 3.4-4 3.4H16.2c.5 3.6 3.5 6 7 6 2.5 0 4.5-.8 6.3-3Z" fill={`url(#${edgeGradId})`} />
        </svg>
      );
    case 'vlc':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M15.2 5h5.6l6.7 23H8.5Z" fill="#FF6B00" />
          <path d="M13 12.5h10l1.4 4.8H11.6Zm-2.5 8.5h15l1.3 4.5H9.2Z" fill="#FFFFFF" />
          <rect x="6" y="27.5" width="24" height="4" rx="1.5" fill="#E65100" />
        </svg>
      );
    case 'mpv':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#5A287D" />
          <circle cx="18" cy="18" r="9.5" fill="#8C48B8" />
          <path d="M15 13v10l9-5Z" fill="#FFFFFF" />
        </svg>
      );
    case 'potplayer':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="7" fill="#FACC15" />
          <circle cx="18" cy="18" r="8.5" fill="#18181B" />
          <path d="M15.5 13.5v9l7.5-4.5Z" fill="#FACC15" />
        </svg>
      );
    case 'foobar2000':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#1E293B" stroke="#94A3B8" strokeWidth="1.5" />
          <path d="M12 22c0-4 2.5-8 6-9.5 3.5 1.5 6 5.5 6 9.5l-6 4.5Z" fill="#E2E8F0" />
          <circle cx="15.5" cy="17.5" r="1.4" fill="#0F172A" />
          <circle cx="20.5" cy="17.5" r="1.4" fill="#0F172A" />
        </svg>
      );
    case 'obs':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#18181B" stroke="#52525B" strokeWidth="1.8" />
          <circle cx="18" cy="11.5" r="4.5" fill="#FFFFFF" />
          <circle cx="12.5" cy="21" r="4.5" fill="#FFFFFF" />
          <circle cx="23.5" cy="21" r="4.5" fill="#FFFFFF" />
          <circle cx="18" cy="18" r="4.2" fill="#18181B" />
        </svg>
      );
    case 'musicbee':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="8" fill="#F59E0B" />
          <path d="M18 9 26 14v8l-8 5-8-5v-8Z" fill="#18181B" />
          <circle cx="18" cy="18" r="3.5" fill="#FBBF24" />
        </svg>
      );
    case 'steam':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="15" fill="#1B2838" />
          <circle cx="22.5" cy="13.5" r="5" fill="none" stroke="#E2E8F0" strokeWidth="2.4" />
          <circle cx="22.5" cy="13.5" r="2.2" fill="#E2E8F0" />
          <circle cx="13" cy="23.5" r="3.6" fill="#E2E8F0" />
          <path d="M13 23.5 21 15.5" stroke="#E2E8F0" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M4.5 18.5 12.5 22.5" stroke="#66C0F4" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );
    case 'epicgames':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M7 5h22v19l-11 7L7 24Z" fill="#2A2A2A" stroke="#E5E7EB" strokeWidth="1.6" />
          <path d="M12.5 10.5h11v2.6h-7.8v2.7h6.6v2.5h-6.6v2.8h8v2.6h-11.2Z" fill="#FFFFFF" />
        </svg>
      );
    case 'valorant':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="7" fill="#FF4655" />
          <path d="M8 11v7.5L14.5 26H19L8 11Zm20 0-8.2 10.2h4.6L28 16.8V11Z" fill="#0F1923" />
        </svg>
      );
    case 'discord':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#5865F2" />
          <path d="M24.2 11.4a13 13 0 0 0-3.3-1l-.4.8a11.5 11.5 0 0 0-5 0l-.4-.8a13 13 0 0 0-3.3 1C9.7 14.5 9.1 17.5 9.4 20.5a13 13 0 0 0 4 2l.9-1.2a8 8 0 0 1-1.3-.6l.3-.2a9.2 9.2 0 0 0 9.4 0l.3.2c-.4.2-.8.4-1.3.6l.9 1.2a13 13 0 0 0 4-2c.4-3.4-.5-6.4-2.4-9.1Z" fill="#FFFFFF" />
          <circle cx="14.6" cy="17.4" r="1.6" fill="#5865F2" />
          <circle cx="21.4" cy="17.4" r="1.6" fill="#5865F2" />
        </svg>
      );
    case 'battlenet':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#0C2D57" />
          <ellipse cx="18" cy="18" rx="11" ry="4.8" transform="rotate(-25 18 18)" fill="none" stroke="#00AEFF" strokeWidth="2.2" />
          <ellipse cx="18" cy="18" rx="11" ry="4.8" transform="rotate(35 18 18)" fill="none" stroke="#38BDF8" strokeWidth="2.2" />
          <circle cx="18" cy="18" r="3" fill="#FFFFFF" />
        </svg>
      );
    case 'eaapp':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#FF4747" />
          <path d="M10.5 14h6.8v2.2h-4.5v1.6h4v2h-4v1.8h4.8l2-7.6h3l2.6 9.8h-2.5l-.5-2h-3.6l-.5 2H10.5Z" fill="#FFFFFF" />
        </svg>
      );
    case 'ubisoft':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#0070FF" />
          <path d="M18 7a11 11 0 1 0 9.5 16.5c-2.2 1.2-5 1-6.8-.6a6.2 6.2 0 1 1 2.2-10.2" fill="none" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case 'afterburner':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#18181B" stroke="#EF4444" strokeWidth="2.2" />
          <path d="M9.5 23.5a9.5 9.5 0 1 1 17 0" fill="none" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M18 18 24.5 12" stroke="#EF4444" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="18" cy="18" r="2.2" fill="#FFFFFF" />
        </svg>
      );
    case 'playnite':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="7" fill="#3B82F6" />
          <path d="M13 10.5v15l12-7.5Z" fill="#FFFFFF" />
        </svg>
      );
    case 'winrar':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="8" y="5" width="20" height="8" rx="1.5" fill="#A855F7" />
          <rect x="8" y="14" width="20" height="8" rx="1.5" fill="#3B82F6" />
          <rect x="8" y="23" width="20" height="8" rx="1.5" fill="#22C55E" />
          <rect x="15" y="4" width="6" height="28" fill="#FACC15" opacity="0.92" />
        </svg>
      );
    case 'sevenzip':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="5" width="28" height="26" rx="5" fill="#0F172A" stroke="#64748B" strokeWidth="1.5" />
          <rect x="6" y="7" width="12" height="22" rx="3" fill="#FFFFFF" />
          <path d="M8.5 11.5h7l-4.5 13h-2.5l4-10.5h-4Z" fill="#0F172A" />
          <text x="20.5" y="22.5" fill="#F8FAFC" fontSize="10.5" fontWeight="bold" fontFamily="monospace">Z</text>
        </svg>
      );
    case 'notepadpp':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="6" y="4" width="24" height="28" rx="4" fill="#90E07E" />
          <path d="M12 12h12v3H12Zm0 6h12v3H12Zm0 6h8v3h-8Z" fill="#14532D" />
          <circle cx="24" cy="25" r="5" fill="#22C55E" stroke="#14532D" strokeWidth="1.5" />
        </svg>
      );
    case 'everything':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="16" cy="16" r="10" fill="#F97316" stroke="#FDBA74" strokeWidth="2" />
          <circle cx="16" cy="16" r="5.5" fill="#FFF7ED" />
          <path d="m23.5 23.5 7 7" stroke="#F97316" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case 'powertoys':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="13" height="13" rx="3" fill="#38BDF8" />
          <rect x="19" y="4" width="13" height="13" rx="3" fill="#818CF8" />
          <rect x="4" y="19" width="13" height="13" rx="3" fill="#34D399" />
          <rect x="19" y="19" width="13" height="13" rx="3" fill="#FBBF24" />
        </svg>
      );
    case 'cpuz':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="6" fill="#7C3AED" />
          <rect x="9" y="9" width="18" height="18" rx="3" fill="#1E1B4B" stroke="#C4B5FD" strokeWidth="1.5" />
          <text x="11" y="21" fill="#F5F3FF" fontSize="8.5" fontWeight="bold" fontFamily="monospace">CPU</text>
        </svg>
      );
    case 'hwinfo':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="6" fill="#0369A1" />
          <path d="M10 10v16m8-16v16m8-16v16M10 18h8" stroke="#E0F2FE" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'crystaldisk':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#0EA5E9" />
          <circle cx="18" cy="18" r="5" fill="#E0F2FE" />
          <path d="M18 4a14 14 0 0 1 12 7L18 18Z" fill="#38BDF8" />
        </svg>
      );
    case 'vscode':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M25.5 4.5 13 16 7.5 11.8 5 13.4v9.2l2.5 1.6L13 20l12.5 11.5 5.5-2.5V7Z" fill="#007ACC" />
          <path d="M25.5 10.5v15L17.5 18Z" fill="#1F9CF0" />
        </svg>
      );
    case 'git':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="6.5" y="6.5" width="23" height="23" rx="4" transform="rotate(45 18 18)" fill="#F05032" />
          <circle cx="18" cy="13" r="2.2" fill="#FFFFFF" />
          <circle cx="18" cy="23" r="2.2" fill="#FFFFFF" />
          <circle cx="23" cy="18" r="2.2" fill="#FFFFFF" />
          <path d="M18 13v10m0-8 5 3" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );
    case 'nvidia':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#76B900" />
          <path d="M16 11.5c5.8-.5 10.5 2.5 11.5 6.5-1.4 4.2-6.2 7-11.5 6.5-4.8-.5-8.5-3.4-9-6.8 1.5-2.8 4.8-4.5 9-4.5 3.6 0 6.5 1.8 7 4.2-.8 2-3 3.4-5.5 3.4-2.2 0-4-1.2-4.2-2.8" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'amd':
    case 'amd_chipset':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="6" fill="#ED1C24" />
          <path d="M9 9h18v18l-6-6v-6h-6Zm0 18v-9l6 6h6Z" fill="#FFFFFF" />
        </svg>
      );
    case 'intel':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="5" width="30" height="26" rx="6" fill="#0068B5" />
          <rect x="8" y="13" width="3" height="10" rx="1" fill="#FFFFFF" />
          <rect x="8" y="9" width="3" height="2.6" rx="1" fill="#38BDF8" />
          <text x="13" y="23" fill="#FFFFFF" fontSize="10" fontWeight="bold" fontFamily="sans-serif">intel</text>
        </svg>
      );
    case 'asus':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="6" width="30" height="24" rx="5" fill="#18181B" stroke="#E11D48" strokeWidth="1.8" />
          <path d="M9 22 14.5 13l3.5 6.5h7.5L18.5 13 13 22Z" fill="#F43F5E" />
        </svg>
      );
    case 'msi':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="5" width="30" height="26" rx="6" fill="#B91C1C" />
          <path d="M8 23V13l4.5 6 4.5-6v10M21 13h7v4.5h-5v5.5h5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'asrock':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="5" width="30" height="26" rx="6" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.8" />
          <path d="M10 24 18 10l8 14h-4l-4-7-4 7Z" fill="#38BDF8" />
        </svg>
      );
    case 'realtek':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#0284C7" />
          <path d="M11 22c2.5-6 11.5-6 14 0m-11 2c1.8-3.5 6.2-3.5 8 0" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="18" cy="13" r="2.2" fill="#FFFFFF" />
        </svg>
      );
    case 'corsair':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="7" fill="#18181B" stroke="#FACC15" strokeWidth="1.8" />
          <path d="M11 25c2-5 2-10 0-15 6 2 10 5 11 11-3.5-1-7-1-11 4Zm7-15c4 2 6.5 5 7 9.5" fill="#FACC15" />
        </svg>
      );
    case 'lianli':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="6" fill="#0F172A" stroke="#06B6D4" strokeWidth="2" />
          <path d="M11 10v15h9M22 10v15h4" fill="none" stroke="#22D3EE" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'openrgb':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="13.5" fill="none" stroke="#EC4899" strokeWidth="3.5" strokeDasharray="22 65" />
          <circle cx="18" cy="18" r="13.5" fill="none" stroke="#38BDF8" strokeWidth="3.5" strokeDasharray="22 65" strokeDashoffset="-28" />
          <circle cx="18" cy="18" r="13.5" fill="none" stroke="#22C55E" strokeWidth="3.5" strokeDasharray="22 65" strokeDashoffset="-56" />
          <circle cx="18" cy="18" r="5.5" fill="#F8FAFC" />
        </svg>
      );
    case 'gigabyte':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#0B132B" stroke="#F97316" strokeWidth="1.8" />
          <path d="M24 14a7.5 7.5 0 1 0 1 8.5h-6v-3.2h9.2v6" fill="none" stroke="#FF6B00" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'logitech':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#00B8FC" />
          <path d="M23 13a6.5 6.5 0 1 0 0 10v-4.5h-5" fill="none" stroke="#090D16" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'razer':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#0A140A" stroke="#44D62C" strokeWidth="2" />
          <path d="M18 9c4 2 6 6 3 9s-6 3-3 8m-6-13c1 4 4 5 4 9m12-9c-1 4-4 5-4 9" fill="none" stroke="#44D62C" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'steelseries':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#18181B" stroke="#F97316" strokeWidth="2" />
          <circle cx="18" cy="18" r="5" fill="#FFFFFF" />
          <circle cx="18" cy="9.5" r="2.2" fill="#F97316" />
          <circle cx="10.5" cy="22.5" r="2.2" fill="#F97316" />
          <circle cx="25.5" cy="22.5" r="2.2" fill="#F97316" />
        </svg>
      );
    case 'wooting':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="6" fill="#18181B" stroke="#FACC15" strokeWidth="2" />
          <path d="M9 12 13 24l5-8 5 8 4-12" fill="none" stroke="#FACC15" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'dotnet':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#512BD4" />
          <text x="6.5" y="22.5" fill="#FFFFFF" fontSize="11.5" fontWeight="bold" fontFamily="monospace">.NET</text>
        </svg>
      );
    case 'vcredist':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#68217A" />
          <text x="6.5" y="22" fill="#FFFFFF" fontSize="11" fontWeight="bold" fontFamily="monospace">VC++</text>
        </svg>
      );
    case 'directx':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#0E7490" />
          <path d="m9 11 18 14m0-14L9 25" stroke="#67E8F9" strokeWidth="3.2" strokeLinecap="round" />
          <text x="12" y="22" fill="#FFFFFF" fontSize="10" fontWeight="bold" fontFamily="monospace">DX</text>
        </svg>
      );
    case 'windowsterminal':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="5" width="30" height="26" rx="5" fill="#1E293B" stroke="#64748B" strokeWidth="1.5" />
          <path d="m10 14 5 4-5 4m7 0h8" fill="none" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'spotify':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#1DB954" />
          <path d="M10.5 14.5c4.8-1.4 10.6-1 15 1.3M11.5 18.8c4-1 8.8-.8 12.2 1.2m-11 3c3-.7 6.6-.5 9.4 1" fill="none" stroke="#111827" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'libreoffice':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M7 4h14l8 8v20H7Z" fill="#F8FAFC" />
          <path d="M21 4h8v8Z" fill="#18A303" />
          <path d="M10.5 17h15M10.5 21.5h15M10.5 26h10" stroke="#18A303" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'onlyoffice':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M18 5 30 10.5l-12 5.5-12-5.5Z" fill="#FF6F3D" />
          <path d="M18 14.5 30 20l-12 5.5L6 20Z" fill="#8BB825" />
          <path d="M18 22 30 27.5 18 33 6 27.5Z" fill="#46A1DE" />
        </svg>
      );
    case 'acrobat':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="6" fill="#DC2626" />
          <path d="M18 9c-1.8 7-5.5 13.5-8.5 15.5s1 3.5 3.5 1.5c3.2-2.5 10.5-4.5 13-3.5s1-3-1.5-4.5C21 15.5 19.5 12 18 9Z" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" />
        </svg>
      );
    case 'notion':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="5" y="5" width="26" height="26" rx="4" fill="#FFFFFF" stroke="#111827" strokeWidth="2" />
          <path d="M12 25V11h2.8l6.8 9.2V11H24v14h-2.8l-6.8-9.2V25Z" fill="#111827" />
        </svg>
      );
    case 'obsidian':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M19 3 9 13l3 16 8 4 7-9-3-14Z" fill="#7C3AED" />
          <path d="M19 3 14 19l6 14 7-9-3-14Z" fill="#A855F7" opacity="0.85" />
        </svg>
      );
    case 'thunderbird':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#0284C7" />
          <path d="M9 14c4-5 12-5 17 0-2 5-5 8-8.5 11.5C13 22 10.5 18.5 9 14Z" fill="#E0F2FE" />
          <path d="M10 15h16l-8 6Z" fill="#0369A1" />
        </svg>
      );
    case 'bitwarden':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M6 6h24v13c0 7-5.5 11.5-12 14C11.5 30.5 6 26 6 19Z" fill="#175DDC" />
          <path d="M18 9.5V29c4.5-2 8.5-5.5 8.5-10.5V9.5Z" fill="#FFFFFF" />
        </svg>
      );
    case 'pdf24':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="5" width="28" height="26" rx="6" fill="#0EA5E9" />
          <text x="6.5" y="22.5" fill="#FFFFFF" fontSize="10.5" fontWeight="bold" fontFamily="monospace">PDF24</text>
        </svg>
      );
    case 'teams':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="6" width="28" height="24" rx="6" fill="#464EB8" />
          <circle cx="24.5" cy="12" r="2.8" fill="#A5B4FC" />
          <rect x="7.5" y="10" width="14" height="14" rx="3" fill="#6264A7" />
          <path d="M11 14h7m-3.5 0v7" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'zoom':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="8" fill="#2D8CFF" />
          <rect x="8" y="12.5" width="13.5" height="11" rx="2.5" fill="#FFFFFF" />
          <path d="M23 15.5 28.5 12v12L23 20.5Z" fill="#FFFFFF" />
        </svg>
      );
    case 'slack':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="7" fill="#1E1B2E" />
          <path d="M15 9v9M21 18v9M9 21h9M18 15h9" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
          <circle cx="11.5" cy="14" r="2.2" fill="#36C5F0" />
          <circle cx="22" cy="11.5" r="2.2" fill="#2EB67D" />
          <circle cx="24.5" cy="22" r="2.2" fill="#ECB22E" />
          <circle cx="14" cy="24.5" r="2.2" fill="#E01E5A" />
        </svg>
      );
    case 'rustdesk':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#0F172A" stroke="#38BDF8" strokeWidth="2.4" />
          <path d="M12 12h12l-6 6 6 6H12l6-6Z" fill="#38BDF8" />
        </svg>
      );
    case 'audacity':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M8 21a10 10 0 0 1 20 0" fill="none" stroke="#2563EB" strokeWidth="3.2" strokeLinecap="round" />
          <rect x="6" y="18" width="5" height="9" rx="2.5" fill="#1D4ED8" />
          <rect x="25" y="18" width="5" height="9" rx="2.5" fill="#1D4ED8" />
          <path d="M12 22c1.5-5 3 4 4.5-3 1.5 7 3-5 4.5 2 1-4 2 2 3 0" fill="none" stroke="#F97316" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'handbrake':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="7" fill="#0F172A" stroke="#F59E0B" strokeWidth="1.8" />
          <circle cx="14" cy="22" r="5.5" fill="#FACC15" />
          <path d="M19 10 26 26h-6.5l-4-11Z" fill="#EF4444" />
        </svg>
      );
    case 'davinci':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#18181B" stroke="#E2E8F0" strokeWidth="1.5" />
          <circle cx="18" cy="11.5" r="4.2" fill="#EF4444" />
          <circle cx="12.5" cy="21.5" r="4.2" fill="#22C55E" />
          <circle cx="23.5" cy="21.5" r="4.2" fill="#3B82F6" />
        </svg>
      );
    case 'kdenlive':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="5" width="28" height="26" rx="6" fill="#1E293B" />
          <path d="M18 8v20M11 14h5m-7 4h7m-5 4h5" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M21 12v12l8-6Z" fill="#EF4444" />
        </svg>
      );
    case 'shotcut':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="6" fill="#0369A1" />
          <rect x="9" y="10" width="7" height="16" rx="1.5" fill="#111827" />
          <rect x="18" y="10" width="9" height="16" rx="1.5" fill="#38BDF8" />
        </svg>
      );
    case 'blender':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="20" cy="20" r="9.5" fill="#EA7600" />
          <circle cx="20" cy="20" r="4.2" fill="#FFFFFF" />
          <circle cx="20" cy="20" r="2.1" fill="#265787" />
          <path d="M7 18h9m-6-6 9 1m-9 11 5-4" stroke="#EA7600" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'figma':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="3" width="28" height="30" rx="7" fill="#1E1E1E" />
          <circle cx="14.5" cy="10.5" r="3.5" fill="#F24E1E" />
          <circle cx="21.5" cy="10.5" r="3.5" fill="#FF7262" />
          <circle cx="14.5" cy="17.5" r="3.5" fill="#A259FF" />
          <circle cx="21.5" cy="17.5" r="3.5" fill="#1ABCFE" />
          <circle cx="14.5" cy="24.5" r="3.5" fill="#0ACF83" />
        </svg>
      );
    case 'gimp':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <ellipse cx="18" cy="19" rx="13" ry="10" fill="#78716C" />
          <circle cx="14" cy="17" r="2.2" fill="#FFFFFF" />
          <circle cx="21" cy="17" r="2.2" fill="#FFFFFF" />
          <circle cx="26" cy="21" r="2.8" fill="#18181B" />
          <path d="M8 14 14 9l4 5Z" fill="#57534E" />
        </svg>
      );
    case 'krita':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#EC4899" />
          <path d="M8 23c5-10 15-10 20 0-5 7-15 7-20 0Z" fill="#38BDF8" opacity="0.85" />
          <path d="m9 9 11 11 4-2-11-11Z" fill="#18181B" />
        </svg>
      );
    case 'inkscape':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M18 4 31 19l-7 3 4 5-10 5-10-5 4-5-7-3Z" fill="#F8FAFC" stroke="#0F172A" strokeWidth="1.5" />
          <path d="M18 7 24 14h-12Z" fill="#0F172A" />
        </svg>
      );
    case 'sharex':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#0F172A" stroke="#38BDF8" strokeWidth="2.2" />
          <path d="M11 12h14l-14 12h14" fill="none" stroke="#38BDF8" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'docker':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="7" fill="#0DB7ED" />
          <path d="M8 19h19c-.5 5.5-5 9-10 9s-9.5-3.5-9-9Z" fill="#FFFFFF" />
          <rect x="11" y="13" width="3.5" height="3.5" fill="#FFFFFF" />
          <rect x="15.5" y="13" width="3.5" height="3.5" fill="#FFFFFF" />
          <rect x="20" y="13" width="3.5" height="3.5" fill="#FFFFFF" />
          <rect x="15.5" y="9" width="3.5" height="3.5" fill="#FFFFFF" />
        </svg>
      );
    case 'python':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M18 4c-5 0-6 2.5-6 5v3h7v2H9c-3 0-5 2.5-5 6s2 6 5 6h3v-4c0-2.5 2-4.5 4.5-4.5h6c2 0 3.5-1.5 3.5-3.5V9c0-2.5-2-5-8-5Z" fill="#3776AB" />
          <path d="M18 32c5 0 6-2.5 6-5v-3h-7v-2h10c3 0 5-2.5 5-6s-2-6-5-6h-3v4c0 2.5-2 4.5-4.5 4.5h-6c-2 0-3.5 1.5-3.5 3.5v5c0 2.5 2 5 8 5Z" fill="#FFD43B" />
        </svg>
      );
    case 'nodejs':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M18 4 30 11v14l-12 7L6 25V11Z" fill="#3C873A" />
          <text x="10.5" y="21.5" fill="#FFFFFF" fontSize="10" fontWeight="bold" fontFamily="monospace">JS</text>
        </svg>
      );
    case 'postman':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#FF6C37" />
          <path d="m12 22 12-10-4 12-4-3-4 1Z" fill="#FFFFFF" />
        </svg>
      );
    case 'putty':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="6" width="16" height="13" rx="2.5" fill="#38BDF8" />
          <rect x="16" y="17" width="16" height="13" rx="2.5" fill="#FACC15" />
          <path d="m14 14 8 8" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'fluxer':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#18122B" stroke="#8B5CF6" strokeWidth="1.8" />
          <path d="M11 26V10h14v4H15.5v3.5H23V21h-7.5v5Z" fill="#C4B5FD" />
          <circle cx="24" cy="24" r="3" fill="#22D3EE" />
        </svg>
      );
    case 'streamlabs':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#0B1618" stroke="#31C48D" strokeWidth="1.8" />
          <path d="M11 19c0-5 4-9 9.5-9 3.2 0 5.5 1.8 5.5 4.4 0 2.8-2.4 4.2-5 4.2-1.8 0-3-.8-3.6-1.8.8 3.2-1.2 6.8-5.4 7.2-.6-1.5-1-3.2-1-5Z" fill="#80F5D2" />
          <circle cx="21.5" cy="14" r="1.4" fill="#0B1618" />
        </svg>
      );
    case 'meldstudio':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#111827" stroke="#A78BFA" strokeWidth="1.8" />
          <path d="M8 24V12l5 6 5-6 5 6 5-6v12" fill="none" stroke="#C4B5FD" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'elgato':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#090D16" stroke="#38BDF8" strokeWidth="1.8" />
          <path d="M10 22c0-5.5 4-9.5 9.5-9.5 3.6 0 6.5 1.8 6.5 4.5s-2.4 4.5-6 4.5c-2.2 0-4-1.2-4-2.8" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="13" cy="24" r="2.2" fill="#38BDF8" />
        </svg>
      );
    case 'thermaltake':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#111827" stroke="#EF4444" strokeWidth="1.8" />
          <path d="M8 12h9v3h-3v10h-3V15H8Zm11 0h9v3h-3v10h-3V15h-3Z" fill="#FFFFFF" />
          <rect x="8" y="27" width="20" height="2" rx="1" fill="#EF4444" />
        </svg>
      );
    case 'nzxt':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#4C1D95" />
          <text x="5.5" y="22" fill="#FFFFFF" fontSize="9.5" fontWeight="bold" fontFamily="sans-serif" letterSpacing="0.5">NZXT</text>
        </svg>
      );
    case 'signalrgb':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#0F172A" stroke="#38BDF8" strokeWidth="2.2" />
          <circle cx="18" cy="18" r="9" fill="none" stroke="#F43F5E" strokeWidth="2.2" strokeDasharray="16 40" />
          <circle cx="18" cy="18" r="9" fill="none" stroke="#22C55E" strokeWidth="2.2" strokeDasharray="16 40" strokeDashoffset="-19" />
          <circle cx="18" cy="18" r="9" fill="none" stroke="#FACC15" strokeWidth="2.2" strokeDasharray="16 40" strokeDashoffset="-38" />
          <circle cx="18" cy="18" r="3" fill="#FFFFFF" />
        </svg>
      );
    case 'fancontrol':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#0F172A" stroke="#22D3EE" strokeWidth="2" />
          <path d="M18 18c-1-6 4-10 7-7s-1 8-7 7Zm0 0c6-1 10 4 7 7s-8-1-7-7Zm0 0c1 6-4 10-7 7s1-8 7-7Zm0 0c-6 1-10-4-7-7s8 1 7 7Z" fill="#38BDF8" />
          <circle cx="18" cy="18" r="2.8" fill="#FFFFFF" />
        </svg>
      );
    case 'coolermaster':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M18 4 31 11v14L18 32 5 25V11Z" fill="#4C1D95" stroke="#C084FC" strokeWidth="1.8" />
          <text x="9.5" y="21.5" fill="#FFFFFF" fontSize="10" fontWeight="bold" fontFamily="sans-serif">CM</text>
        </svg>
      );
    case 'hyte':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="6" fill="#09090B" stroke="#F43F5E" strokeWidth="1.8" />
          <path d="M10 11v14M18 11v14M10 18h8M22 11h4v14" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'hyperx':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#18181B" stroke="#EF4444" strokeWidth="1.8" />
          <path d="M9 11v14M17 11v14M9 18h8M21 11l7 14M28 11l-7 14" stroke="#EF4444" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'glorious':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#111827" stroke="#F59E0B" strokeWidth="2" />
          <path d="M23 14a6.5 6.5 0 1 0 1 7h-5v-2.8h8" fill="none" stroke="#FBBF24" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'pulsar':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.8" />
          <circle cx="18" cy="18" r="6.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" />
          <circle cx="18" cy="18" r="2.2" fill="#38BDF8" />
        </svg>
      );
    case 'keychron':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="6" width="30" height="24" rx="5" fill="#1F2937" stroke="#F97316" strokeWidth="1.8" />
          <rect x="7" y="10" width="5" height="5" rx="1" fill="#F8FAFC" />
          <rect x="14" y="10" width="5" height="5" rx="1" fill="#F8FAFC" />
          <rect x="21" y="10" width="8" height="5" rx="1" fill="#F97316" />
          <rect x="7" y="19" width="22" height="5" rx="1" fill="#E5E7EB" />
        </svg>
      );
    case 'moza':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#111827" stroke="#38BDF8" strokeWidth="2" />
          <path d="M9 22l4-10 5 7 5-7 4 10" fill="none" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'telegram':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#229ED9" />
          <path d="M26 11 9 17.5l5.5 2L22.5 14l-6 6.8V25l3-2.8 4.2 3.1Z" fill="#FFFFFF" />
        </svg>
      );
    case 'signal':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="13.5" fill="#3A76F0" stroke="#FFFFFF" strokeWidth="1.8" strokeDasharray="4 2" />
          <path d="M12 18a6 6 0 1 1 2.2 4.6L11 23.5l1-3.2A6 6 0 0 1 12 18Z" fill="#FFFFFF" />
        </svg>
      );
    case 'teamspeak':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#1E3A5F" stroke="#60A5FA" strokeWidth="1.8" />
          <path d="M10 21a8 8 0 0 1 16 0" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="18" cy="21" r="4" fill="#60A5FA" />
        </svg>
      );
    case 'streamerbot':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="6" width="28" height="24" rx="7" fill="#1E1B4B" stroke="#818CF8" strokeWidth="1.8" />
          <circle cx="13.5" cy="18" r="2.8" fill="#38BDF8" />
          <circle cx="22.5" cy="18" r="2.8" fill="#38BDF8" />
          <path d="M14 24h8" stroke="#A5B4FC" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'chatterino':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="26" rx="7" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.8" />
          <path d="M9 12h18M9 17h14M9 22h10" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'voicemeeter':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#0F172A" stroke="#10B981" strokeWidth="1.8" />
          <path d="M11 25V11m7 14V14m7 11V9" stroke="#34D399" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="11" cy="17" r="2.5" fill="#F8FAFC" />
          <circle cx="18" cy="20" r="2.5" fill="#F8FAFC" />
          <circle cx="25" cy="14" r="2.5" fill="#F8FAFC" />
        </svg>
      );
    case 'rode':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#18181B" stroke="#EAB308" strokeWidth="1.8" />
          <rect x="14" y="8" width="8" height="12" rx="4" fill="#FACC15" />
          <path d="M11 18a7 7 0 0 0 14 0m-7 7v4" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'reaper':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#18181B" stroke="#22C55E" strokeWidth="2" />
          <path d="M9 18h4l3-7 4 14 3-7h4" fill="none" stroke="#4ADE80" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'medal':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#111827" stroke="#FACC15" strokeWidth="1.8" />
          <path d="M9 24V12l9 7 9-7v12" fill="none" stroke="#FACC15" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'gog':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#6D28D9" />
          <text x="6.5" y="22.5" fill="#FFFFFF" fontSize="11" fontWeight="bold" fontFamily="sans-serif">GOG</text>
        </svg>
      );
    case 'heroic':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M18 3 30 8l-2 16-10 9-10-9-2-16Z" fill="#0EA5E9" />
          <path d="M13 11v14m10-14v14M13 18h10" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'parsec':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#1E1B4B" stroke="#E11D48" strokeWidth="2" />
          <path d="M11 23V12h8a4.5 4.5 0 0 1 0 9h-8" fill="none" stroke="#FB7185" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'moonlight':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.8" />
          <path d="M21 9a9 9 0 1 0 6 15.5A7.5 7.5 0 0 1 21 9Z" fill="#E0F2FE" />
        </svg>
      );
    case 'sunshine':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#451A03" stroke="#F59E0B" strokeWidth="1.8" />
          <circle cx="18" cy="18" r="6" fill="#FBBF24" />
          <path d="M18 6v4m0 16v4M6 18h4m16 0h4" stroke="#FDE047" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'wiztree':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="15" height="17" rx="2.5" fill="#2563EB" />
          <rect x="21" y="4" width="11" height="10" rx="2" fill="#22C55E" />
          <rect x="21" y="16" width="11" height="16" rx="2" fill="#F59E0B" />
          <rect x="4" y="23" width="15" height="9" rx="2" fill="#EF4444" />
        </svg>
      );
    case 'gpuz':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="6" width="30" height="24" rx="5" fill="#18181B" stroke="#22C55E" strokeWidth="1.8" />
          <text x="6.5" y="21.5" fill="#4ADE80" fontSize="9.5" fontWeight="bold" fontFamily="monospace">GPUZ</text>
        </svg>
      );
    case 'rufus':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="8" y="4" width="20" height="28" rx="4" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.8" />
          <rect x="12" y="8" width="12" height="12" rx="1.5" fill="#38BDF8" />
          <path d="M12 25h12" stroke="#F8FAFC" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'localsend':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#0F766E" />
          <path d="M11 22l7-12 7 12m-11-3h8" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'qbittorrent':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#2563EB" />
          <text x="8" y="22.5" fill="#FFFFFF" fontSize="11.5" fontWeight="bold" fontFamily="sans-serif">qb</text>
        </svg>
      );
    case 'tailscale':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#18181B" />
          <circle cx="11" cy="12" r="2.2" fill="#475569" />
          <circle cx="18" cy="12" r="2.2" fill="#475569" />
          <circle cx="25" cy="12" r="2.2" fill="#475569" />
          <circle cx="11" cy="18" r="2.2" fill="#F8FAFC" />
          <circle cx="18" cy="18" r="2.2" fill="#F8FAFC" />
          <circle cx="25" cy="18" r="2.2" fill="#F8FAFC" />
          <circle cx="18" cy="24" r="2.2" fill="#F8FAFC" />
        </svg>
      );
    case 'cloudflare':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#0F172A" stroke="#F97316" strokeWidth="1.8" />
          <path d="M9 22h18a4 4 0 0 0 0-8h-1a6 6 0 0 0-11.5-1.5A4.5 4.5 0 0 0 9 22Z" fill="#F97316" />
        </svg>
      );
    case 'proton':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#312E81" />
          <path d="M10 11h16l-8 15Z" fill="#22D3EE" />
          <path d="M10 11h8l-4 7.5Z" fill="#A78BFA" />
        </svg>
      );
    case 'mullvad':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14" fill="#192E45" stroke="#FACC15" strokeWidth="2" />
          <circle cx="18" cy="18" r="7" fill="#FACC15" />
          <circle cx="15" cy="16" r="1.5" fill="#192E45" />
          <circle cx="21" cy="16" r="1.5" fill="#192E45" />
        </svg>
      );
    case 'capcut':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#111827" stroke="#E5E7EB" strokeWidth="1.6" />
          <path d="M9 12l18 12M9 24l18-12" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case 'canva':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#00C4CC" />
          <path d="M23 13.5c-1.5-2-5.5-2-7.5 1s-1.5 7 1.5 8.5c2.2 1 4.8.2 6-1.5" fill="none" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case 'github':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#18181B" stroke="#E5E7EB" strokeWidth="1.5" />
          <path d="M18 9a9 9 0 0 0-2.8 17.5c.4.1.6-.2.6-.4v-1.7c-2.5.5-3-1.1-3-1.1-.4-1-1-1.3-1-1.3-.8-.5.1-.5.1-.5.9.1 1.4.9 1.4.9.8 1.4 2.1 1 2.6.8.1-.6.3-1 .6-1.2-2-.2-4.1-1-4.1-4.4 0-1 .3-1.8.9-2.4-.1-.2-.4-1.1.1-2.3 0 0 .8-.2 2.5.9a8.5 8.5 0 0 1 4.5 0c1.7-1.1 2.5-.9 2.5-.9.5 1.2.2 2.1.1 2.3.6.6.9 1.4.9 2.4 0 3.4-2.1 4.2-4.1 4.4.3.3.6.8.6 1.7v2.5c0 .2.2.5.6.4A9 9 0 0 0 18 9Z" fill="#FFFFFF" />
        </svg>
      );
    case 'wireshark':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#0284C7" />
          <path d="M7 24h6c0-7 4-12 10-13-2 4-1.5 9 1.5 13H29" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'librewolf':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#00ACFF" />
          <path d="M10.5 11.5 15 14h6l4.5-2.5-1.2 6.5 2.2 2.5-4 1.5L18 26.5 13.5 22l-4-1.5 2.2-2.5Z" fill="#0F172A" />
          <path d="M14.2 17.5h2.2l-.8 1.5Zm7.6 0h-2.2l.8 1.5Z" fill="#38BDF8" />
          <path d="M16.5 21.8h3L18 23.8Z" fill="#FFFFFF" />
        </svg>
      );
    case 'zenbrowser':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#18181B" />
          <circle cx="18" cy="18" r="10.5" fill="none" stroke="#F76F53" strokeWidth="2.6" />
          <circle cx="18" cy="18" r="6.5" fill="none" stroke="#FFFFFF" strokeWidth="2.2" />
          <circle cx="18" cy="18" r="2.8" fill="#F76F53" />
        </svg>
      );
    case 'sumatrapdf':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="6" y="4" width="24" height="28" rx="4" fill="#FACC15" />
          <rect x="6" y="4" width="5.5" height="28" rx="2" fill="#B91C1C" />
          <path d="M15 12h11M15 17h11M15 22h7" stroke="#78350F" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'keepassxc':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#6CAC4D" />
          <circle cx="18" cy="18" r="10.5" fill="none" stroke="#FFFFFF" strokeWidth="1.6" opacity="0.6" />
          <circle cx="18" cy="13.5" r="4" fill="none" stroke="#FFFFFF" strokeWidth="2.5" />
          <path d="M18 17.5v8.5m0-3h3.2m-3.2 2.5h2.4" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'onepassword':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#0572EC" />
          <circle cx="18" cy="18" r="9" fill="#FFFFFF" />
          <rect x="15.5" y="10.5" width="5" height="15" rx="2.5" fill="#0A2D4D" />
          <path d="M15.5 16h2v4h-2Z" fill="#0572EC" />
        </svg>
      );
    case 'googledrive':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M13.5 6h9l9.5 16.5-4.5 7.5-9.5-16.5Z" fill="#FBBC04" />
          <path d="M13.5 6 4 22.5 8.5 30 18 13.5Z" fill="#34A853" />
          <path d="M8.5 30h19l4.5-7.5H13Z" fill="#4285F4" />
        </svg>
      );
    case 'dropbox':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M11.5 6 4 11l7.5 5 6.5-4.5Zm13 0L18 11.5l6.5 4.5 7.5-5ZM4 21l7.5 5 6.5-4.5-6.5-5Zm28 0-7.5-4.5-6.5 5 6.5 4.5ZM18 23.2l-6.5 4.5L18 32l6.5-4.3Z" fill="#0061FF" />
        </svg>
      );
    case 'anki':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#1E293B" stroke="#38BDF8" strokeWidth="1.6" />
          <path d="m18 7 3.2 6.8 7.5 1-5.5 5.2 1.4 7.4L18 23.8l-6.6 3.6 1.4-7.4-5.5-5.2 7.5-1Z" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      );
    case 'calibre':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="5" y="5" width="7" height="26" rx="1.8" fill="#B91C1C" />
          <rect x="13.5" y="8" width="7" height="23" rx="1.8" fill="#16A34A" />
          <path d="m22 9 7 1.8-4.5 20.2-7-1.6Z" fill="#2563EB" />
          <rect x="5" y="29" width="26" height="3" rx="1" fill="#FDE047" />
        </svg>
      );
    case 'zotero':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="3" width="28" height="30" rx="6" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.2" />
          <path d="M10 9.5h16v3.6L15.6 23H26v3.8H10v-3.6L20.4 13.3H10Z" fill="#CC2936" />
        </svg>
      );
    case 'anydesk':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="7" fill="#EF443B" />
          <path d="m14.5 10.5 7.5 7.5-7.5 7.5L7 18Z" fill="#FFFFFF" />
          <path d="m21.5 10.5 7.5 7.5-7.5 7.5-2.2-2.2 5.3-5.3-5.3-5.3Z" fill="#FFFFFF" opacity="0.88" />
        </svg>
      );
    case 'xsplit':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="7" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.8" />
          <path d="M9 9h5.8l3.2 5.2L21.2 9H27l-6.2 9L27 27h-5.8L18 21.8 14.8 27H9l6.2-9Z" fill="#38BDF8" />
        </svg>
      );
    case 'prismlive':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#111827" />
          <path d="M18 6 30 28H6Z" fill="none" stroke="#FACC15" strokeWidth="2.8" strokeLinejoin="round" />
          <path d="M18 11 25.5 25H10.5Z" fill="#F43F5E" opacity="0.85" />
          <path d="M18 15 22 23h-8Z" fill="#38BDF8" />
        </svg>
      );
    case 'equalizerapo':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#0F172A" stroke="#22D3EE" strokeWidth="1.6" />
          <rect x="8" y="18" width="3.5" height="9" rx="1" fill="#38BDF8" />
          <rect x="13.5" y="10" width="3.5" height="17" rx="1" fill="#22C55E" />
          <rect x="19" y="14" width="3.5" height="13" rx="1" fill="#FACC15" />
          <rect x="24.5" y="9" width="3.5" height="18" rx="1" fill="#F43F5E" />
        </svg>
      );
    case 'soundswitch':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#0F172A" stroke="#06B6D4" strokeWidth="1.8" />
          <path d="M10 14h14l-3.5-3.5M26 22H12l3.5 3.5" fill="none" stroke="#22D3EE" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'eartrumpet':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="7" fill="#1E293B" />
          <path d="M7 15h4.5l6.5-5v16l-6.5-5H7Z" fill="#38BDF8" />
          <path d="M21 14c1.6 1.5 2.5 2.8 2.5 4s-.9 2.5-2.5 4m3.8-7c2.4 2.2 3.7 4.4 3.7 7s-1.3 4.8-3.7 7" fill="none" stroke="#F8FAFC" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'aimp':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#F97316" />
          <circle cx="18" cy="18" r="10.2" fill="#18181B" />
          <path d="M15 12v12l10-6Z" fill="#FDBA74" />
        </svg>
      );
    case 'stremio':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="7" y="7" width="22" height="22" rx="4" transform="rotate(45 18 18)" fill="#7B5BF5" />
          <path d="M15 12.5v11l9.5-5.5Z" fill="#FFFFFF" />
        </svg>
      );
    case 'plex':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="7" fill="#1F2326" />
          <path d="M12 8h6.5L26 18l-7.5 10H12l7.5-10Z" fill="#E5A00D" />
        </svg>
      );
    case 'jellyfin':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#111827" />
          <path d="M18 6c4.5 0 11 12.5 11 16.5S24.5 29 18 29 7 26.5 7 22.5 13.5 6 18 6Z" fill="none" stroke="#AA5CC3" strokeWidth="3.2" />
          <path d="M18 13c2.2 0 5 5.5 5 7.5s-2.2 3-5 3-5-1-5-3 2.8-7.5 5-7.5Z" fill="#00A4DC" />
        </svg>
      );
    case 'paintnet':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="7" fill="#0F172A" />
          <path d="M7 22C11 9 19 6 28 8c-1 8-6 15-16 17Z" fill="#38BDF8" />
          <path d="m11 26 9-9 4 4-9 9Z" fill="#EF4444" />
          <circle cx="24" cy="24" r="4" fill="#FACC15" />
        </svg>
      );
    case 'darktable':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#18181B" />
          <path d="M18 4a14 14 0 0 1 11 5.5L18 16Z" fill="#EF4444" />
          <path d="M29 9.5a14 14 0 0 1 2.2 12L20 18Z" fill="#F97316" />
          <path d="M31.2 21.5A14 14 0 0 1 20 31.8L18 20Z" fill="#FACC15" />
          <path d="M20 31.8A14 14 0 0 1 6.5 26L16 19Z" fill="#22C55E" />
          <path d="M6.5 26A14 14 0 0 1 5.2 13L16 17Z" fill="#38BDF8" />
          <path d="M5.2 13A14 14 0 0 1 18 4v11Z" fill="#A855F7" />
          <circle cx="18" cy="18" r="4.2" fill="#18181B" />
        </svg>
      );
    case 'jetbrains':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M5 7 23 4l8 16-14 12Z" fill="#FF318C" />
          <path d="M23 4 31 20 14 19Z" fill="#FE8803" />
          <rect x="8.5" y="9" width="19" height="19" rx="2" fill="#000000" />
          <rect x="11.5" y="23" width="9" height="2" fill="#FFFFFF" />
          <text x="11.2" y="18.5" fill="#FFFFFF" fontSize="8" fontWeight="bold" fontFamily="monospace">JB</text>
        </svg>
      );
    case 'sublime':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="7" fill="#292929" />
          <path d="M9 12.5 27 7v5.5L9 18Zm0 11L27 18v5.5L9 29Z" fill="#FF9800" />
          <path d="M9 12.5 27 18v5.5L9 18Z" fill="#FFB74D" opacity="0.92" />
        </svg>
      );
    case 'bruno':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#F4AA41" />
          <path d="M10 11c2-2 5 0 6 2h4c1-2 4-4 6-2 1.8 1.8 1.5 6-.5 8 0 4.5-3.3 8-7.5 8s-7.5-3.5-7.5-8c-2-2-2.3-6.2-.5-8Z" fill="#5C3A21" />
          <circle cx="14.5" cy="18" r="1.7" fill="#FFFFFF" />
          <circle cx="21.5" cy="18" r="1.7" fill="#FFFFFF" />
          <ellipse cx="18" cy="21.8" rx="2.4" ry="1.6" fill="#18181B" />
        </svg>
      );
    case 'dbeaver':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#3D2B1F" stroke="#D97706" strokeWidth="1.5" />
          <circle cx="12" cy="12" r="3" fill="#A16207" />
          <circle cx="24" cy="12" r="3" fill="#A16207" />
          <ellipse cx="18" cy="20" rx="9" ry="7.8" fill="#B45309" />
          <circle cx="14.8" cy="18" r="1.5" fill="#18181B" />
          <circle cx="21.2" cy="18" r="1.5" fill="#18181B" />
          <rect x="16" y="23" width="1.8" height="3" rx="0.5" fill="#FFFFFF" />
          <rect x="18.2" y="23" width="1.8" height="3" rx="0.5" fill="#FFFFFF" />
        </svg>
      );
    case 'winscp':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.6" />
          <path d="M9 13h14l-3.5-3.5M27 23H13l3.5 3.5" fill="none" stroke="#38BDF8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="26" cy="13" r="2.2" fill="#22C55E" />
          <circle cx="10" cy="23" r="2.2" fill="#FACC15" />
        </svg>
      );
    case 'filezilla':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="7" fill="#BF0000" />
          <path d="M9 26V10h13l-1 4h-8v3h8l-1 4h-7v5Zm11 0 5-7h-5v-3h10l-5.5 7.5H29V26Z" fill="#FFFFFF" />
        </svg>
      );
    case 'vortex':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#18181B" stroke="#D98F40" strokeWidth="1.6" />
          <path d="M18 7a11 11 0 1 1-9.5 16.5M18 12a6 6 0 1 1-5 9.2" fill="none" stroke="#D98F40" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="18" cy="18" r="2.5" fill="#FBBF24" />
        </svg>
      );
    case 'prismlauncher':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M18 4 30 11v14l-12 7L6 25V11Z" fill="#22C55E" />
          <path d="M18 4 30 11 18 18 6 11Z" fill="#86EFAC" />
          <path d="M18 18 30 11v14l-12 7Z" fill="#3B82F6" />
          <path d="M18 18 6 11v14l12 7Z" fill="#F59E0B" />
        </svg>
      );
    case 'modrinth':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#1BD96A" />
          <path d="M12 22.5v-6a6 6 0 0 1 12 0v6" fill="none" stroke="#0B1610" strokeWidth="3" strokeLinecap="round" />
          <path d="M18 10v13.5m0 0-3-3m3 3 3-3" fill="none" stroke="#0B1610" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'windirstat':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="4" width="30" height="28" rx="6" fill="#0F172A" />
          <circle cx="12" cy="14" r="5" fill="#2563EB" />
          <circle cx="24" cy="14" r="5" fill="#22C55E" />
          <circle cx="18" cy="24" r="5" fill="#EF4444" />
          <path d="M12 14 24 14 18 24Z" fill="none" stroke="#FACC15" strokeWidth="2" />
        </svg>
      );
    case 'ventoy':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#16A34A" />
          <path d="M9.5 11h5.2l3.3 10.5L21.3 11h5.2L20.5 26h-5Z" fill="#FFFFFF" />
        </svg>
      );
    case 'autohotkey':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="4" y="4" width="28" height="28" rx="6" fill="#334433" stroke="#70B77E" strokeWidth="2" />
          <path d="M11 10v16M25 10v16M11 18h14" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );
    case 'tourbox':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#18181B" stroke="#94A3B8" strokeWidth="1.6" />
          <circle cx="14" cy="15" r="5" fill="#334155" stroke="#E2E8F0" strokeWidth="1.8" />
          <circle cx="24" cy="14" r="3" fill="#38BDF8" />
          <rect x="10" y="23" width="16" height="4" rx="2" fill="#E2E8F0" />
        </svg>
      );
    case 'riseupvpn':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#111827" stroke="#EF4444" strokeWidth="1.6" />
          <path d="M18 7c3.2 4 6 8.5 6 12.5a6 6 0 1 1-12 0C12 15.5 14.8 11 18 7Z" fill="#EF4444" />
          <path d="m14 20 4-6 4 6-4-1.6Z" fill="#111827" />
        </svg>
      );
    case 'psiphon':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#D92D20" />
          <path d="M12 26V10h7.2a5.5 5.5 0 0 1 0 11H16v5Z" fill="#FFFFFF" />
          <circle cx="20" cy="15.5" r="2.2" fill="#D92D20" />
        </svg>
      );
    case 'wireguard':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#88171A" />
          <circle cx="18" cy="18" r="9.5" fill="none" stroke="#FFFFFF" strokeWidth="2.8" strokeDasharray="44 18" />
          <path d="M14 14.5c2.5-2.5 7.5-1.5 8 2 .5 3-3.5 3.5-3.5 6.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="18.5" cy="25.5" r="1.6" fill="#FFFFFF" />
        </svg>
      );
    case 'openvpn':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#1E293B" />
          <circle cx="18" cy="16.5" r="8.5" fill="none" stroke="#EA7E20" strokeWidth="3" />
          <circle cx="18" cy="16.5" r="3" fill="#EA7E20" />
          <path d="m16.2 18.5-2.2 9h8l-2.2-9Z" fill="#EA7E20" />
        </svg>
      );
    case 'hideme':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#0F172A" stroke="#00C4B4" strokeWidth="1.6" />
          <path d="M18 7 28 11v8c0 5.8-4.2 9.4-10 11-5.8-1.6-10-5.2-10-11v-8Z" fill="#00C4B4" />
          <path d="M12.5 18.5c2.5-3.5 8.5-3.5 11 0-2.5 3.5-8.5 3.5-11 0Z" fill="#0F172A" />
          <circle cx="18" cy="18.5" r="1.8" fill="#FFFFFF" />
        </svg>
      );
    case 'windscribe':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#006AFF" />
          <path d="M7.5 12.5 12 24.5l6-9.5 6 9.5 4.5-12" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'privadovpn':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M18 4 30 8.5v9c0 6.5-5 11.2-12 14C11 28.7 6 24 6 17.5v-9Z" fill="#4338CA" />
          <circle cx="18" cy="16" r="3.4" fill="#FFFFFF" />
          <path d="m16.4 18.5-.9 6h5l-.9-6Z" fill="#FFFFFF" />
        </svg>
      );
    case 'adguardvpn':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M18 4 30 8.5v9c0 6.5-5 11.2-12 14C11 28.7 6 24 6 17.5v-9Z" fill="#67B279" />
          <path d="m12.5 18 3.6 3.8 7.4-7.6" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'tunnelbear':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#5C3D2E" />
          <circle cx="11.5" cy="12" r="3.5" fill="#C69C6D" />
          <circle cx="24.5" cy="12" r="3.5" fill="#C69C6D" />
          <circle cx="18" cy="19.5" r="8.5" fill="#D4A373" />
          <ellipse cx="18" cy="22" rx="4" ry="2.8" fill="#FDE68A" />
          <circle cx="14.5" cy="17.8" r="1.4" fill="#18181B" />
          <circle cx="21.5" cy="17.8" r="1.4" fill="#18181B" />
          <circle cx="18" cy="21" r="1.4" fill="#18181B" />
        </svg>
      );
    case 'zerotier':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#18181B" />
          <path d="M9 10h18M18 10v16" stroke="#FFB441" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="18" cy="19.5" r="5.5" fill="none" stroke="#FFB441" strokeWidth="2.8" />
        </svg>
      );
    case 'cyberghost':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#FFCC00" />
          <path d="M18 8a7 7 0 0 0-7 7v12l3.5-2.5 3.5 2.5 3.5-2.5L25 27V15a7 7 0 0 0-7-7Z" fill="#18181B" />
          <circle cx="15.5" cy="15.5" r="1.5" fill="#FFCC00" />
          <circle cx="20.5" cy="15.5" r="1.5" fill="#FFCC00" />
        </svg>
      );
    case 'pia':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#4BB749" />
          <path d="M12.5 16v-3.2a5.5 5.5 0 0 1 11 0V16" fill="none" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
          <rect x="9.5" y="15.5" width="17" height="12.5" rx="3" fill="#FFFFFF" />
          <circle cx="15" cy="21" r="1.6" fill="#4BB749" />
          <circle cx="21" cy="21" r="1.6" fill="#4BB749" />
        </svg>
      );
    case 'nordvpn':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#4687FF" />
          <path d="M6.5 25a12.5 12.5 0 1 1 23 0L23 15.5l-2.5 3.8-2.5-5.3-3.5 6-2-3Z" fill="#FFFFFF" />
        </svg>
      );
    case 'surfshark':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#111D21" stroke="#2DD4BF" strokeWidth="1.5" />
          <path d="M10 24c2.5-8.5 9-14 15-15-2.2 4.5-1.2 10 1.5 15-5-2-11-2-16.5 0Z" fill="#2DD4BF" />
        </svg>
      );
    case 'expressvpn':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#DA3940" />
          <path d="M18 9 28 24H8Z" fill="none" stroke="#FFFFFF" strokeWidth="2.8" strokeLinejoin="round" />
          <path d="m14 21 4-6.5 4 6.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'ivpn':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#1F2937" stroke="#EF4444" strokeWidth="1.8" />
          <rect x="9.5" y="10" width="4" height="16" rx="1" fill="#EF4444" />
          <path d="m15.5 10 5.5 16 5.5-16h-4L21 17.5 19.5 10Z" fill="#FFFFFF" />
        </svg>
      );
    case 'airvpn':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#0284C7" />
          <path d="M9 21.5h17.5a3.5 3.5 0 0 0-.5-7 5.5 5.5 0 0 0-10.5-1.2A4 4 0 0 0 9 21.5Z" fill="#FFFFFF" />
          <path d="M13 24.5h10" stroke="#BAE6FD" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'arc':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <rect x="3" y="3" width="30" height="30" rx="8" fill="#1E1B4B" stroke="#818CF8" strokeWidth="1.6" />
          <path d="M9 24c1-11 6-16 9-16s8 5 9 16" fill="none" stroke="#F472B6" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M13 24c.8-6 3-9.5 5-9.5s4.2 3.5 5 9.5" fill="none" stroke="#60A5FA" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'waterfox':
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="18" cy="18" r="14.5" fill="#0284C7" />
          <path d="M9 19c0-5.5 4.2-9.8 9.8-9.8 2.8 0 5.3 1.1 7.1 3-3.2-.6-5.5 1-5.5 3.8 0 2.5 2.2 4.2 5 4.2 1 0 1.9-.2 2.7-.6-1.4 4.8-5.6 8.2-10.6 8.2C12.7 27.8 9 23.9 9 19Z" fill="#E0F2FE" />
          <circle cx="17.5" cy="19.2" r="4.5" fill="#0C4A6E" />
        </svg>
      );
    default:
      return null;
  }
}

export default React.memo(function AppBrandLogo({
  iconKey = '',
  name = '',
  publisher = '',
  iconUrl = '',
  size = 40,
  className = ''
}) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [iconUrl]);

  const brandKey = resolveBrandKey(name, publisher, iconKey);
  const svgNode = renderBrandSvg(brandKey, uid);
  const monogram = (name || 'AP')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || 'AP';

  const showImg = Boolean(iconUrl) && !imgFailed;

  return (
    <div
      style={{ width: size, height: size }}
      className={`rounded-xl flex items-center justify-center shrink-0 overflow-hidden border border-white/15 bg-black/50 p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.45)] ${className}`}
    >
      {showImg ? (
        <img
          src={iconUrl}
          alt=""
          loading="eager"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      ) : svgNode ? (
        svgNode
      ) : (
        <span className="font-mono font-extrabold text-xs tracking-wider text-[#ff7a33]">
          {monogram}
        </span>
      )}
    </div>
  );
});
