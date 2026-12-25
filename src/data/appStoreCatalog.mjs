export const APPSTORE_CATALOG = {
  "version": "2.1.0",
  "personas": [
    {
      "id": "all",
      "label": "All Profiles",
      "description": "Every software suite, driver & utility across all fields"
    },
    {
      "id": "everyday",
      "label": "Basic PC User",
      "description": "Essential browsers, media players, PDF viewer, cloud & archives"
    },
    {
      "id": "office_business",
      "label": "Employee & Business",
      "description": "Office suites, meetings, team chat, notes, security & remote desktop"
    },
    {
      "id": "gamer",
      "label": "Gamer & Esports",
      "description": "Launchers, voice chat, GPU tuning, drivers & RGB peripheral suites"
    },
    {
      "id": "streamer",
      "label": "Streamer & Creator",
      "description": "OBS broadcasting, mic audio processing, clip tools & overlays"
    },
    {
      "id": "editor_designer",
      "label": "Editor & Designer",
      "description": "Video editing, 3D modeling, UI/UX Figma, vector & image studios"
    },
    {
      "id": "developer",
      "label": "Coder & IT Pro",
      "description": "Code editors, Git, Docker, Python/Node runtimes, APIs & terminals"
    }
  ],
  "categories": [
    {
      "id": "all",
      "label": "All Apps",
      "description": "Complete curated software, driver & runtime library"
    },
    {
      "id": "browsers",
      "label": "Browsers",
      "description": "Fast, private, and workspace-ready web browsers"
    },
    {
      "id": "office_business",
      "label": "Office & Business",
      "description": "Documents, spreadsheets, PDF, email, notes & password security"
    },
    {
      "id": "communication",
      "label": "Meetings & Chat",
      "description": "Video conferencing, team collaboration, voice & remote support"
    },
    {
      "id": "streaming_creator",
      "label": "Streaming & Audio",
      "description": "OBS, Streamlabs, Meld, Elgato, chat bots, audio routing & broadcast addons"
    },
    {
      "id": "media_players",
      "label": "Media Players",
      "description": "HDR video players, audiophile music, media centers & transcoding"
    },
    {
      "id": "creative_design",
      "label": "Design & Editing",
      "description": "Video editors, 3D studio, Figma UI/UX, raster & vector design"
    },
    {
      "id": "developer_tools",
      "label": "Coder & DevOps",
      "description": "IDEs, version control, containers, runtimes, APIs & SSH tools"
    },
    {
      "id": "gaming_tools",
      "label": "Gaming Tools",
      "description": "Esports launchers, library hubs, undervolting & frame overlays"
    },
    {
      "id": "tools",
      "label": "PC Utilities",
      "description": "Archivers, instant file search, window tiling & sensor diagnostics"
    },
    {
      "id": "vpn",
      "label": "VPN",
      "description": "Verified Free, Free + Account, Trial & Paid VPN clients and mesh tunnels"
    },
    {
      "id": "gpu_drivers",
      "label": "GPU Drivers",
      "description": "Official NVIDIA, AMD Radeon & Intel Arc WHQL packages"
    },
    {
      "id": "mobo_drivers",
      "label": "Motherboard Drivers",
      "description": "Chipset, audio, LAN & board vendor driver hubs"
    },
    {
      "id": "peripheral_drivers",
      "label": "Peripheral & RGB",
      "description": "Corsair, Thermaltake, Lian Li, NZXT, SignalRGB, FanControl, GCC & gaming gear suites"
    }
  ],
  "runtimePacks": [
    {
      "id": "dotnet_all",
      "name": ".NET Desktop Runtimes & Framework",
      "subtitle": ".NET 6, .NET 8 LTS, .NET 9 & .NET Framework 4.8.1",
      "iconKey": "dotnet",
      "description": "Installs every mandatory Microsoft .NET Desktop Runtime needed by modern Windows apps, launchers, and utilities.",
      "supportsCustomPath": false,
      "packages": [
        {
          "name": ".NET Desktop Runtime 8 (LTS)",
          "wingetId": "Microsoft.DotNet.DesktopRuntime.8",
          "fallbackUrl": "https://dotnet.microsoft.com/en-us/download/dotnet/8.0"
        },
        {
          "name": ".NET Desktop Runtime 9",
          "wingetId": "Microsoft.DotNet.DesktopRuntime.9",
          "fallbackUrl": "https://dotnet.microsoft.com/en-us/download/dotnet/9.0"
        },
        {
          "name": ".NET Desktop Runtime 6",
          "wingetId": "Microsoft.DotNet.DesktopRuntime.6",
          "fallbackUrl": "https://dotnet.microsoft.com/en-us/download/dotnet/6.0"
        },
        {
          "name": ".NET Framework 4.8.1",
          "wingetId": "Microsoft.DotNet.Framework.DeveloperPack_4",
          "fallbackUrl": "https://dotnet.microsoft.com/en-us/download/dotnet-framework/net481"
        }
      ]
    },
    {
      "id": "vcredist_all",
      "name": "Visual C++ Redistributables (All Versions)",
      "subtitle": "2005, 2008, 2010, 2012, 2013 & 2015–2022 (x86 + x64)",
      "iconKey": "vcredist",
      "description": "Installs every legacy and modern Microsoft VC++ runtime library required to eliminate MSVCP/VCRUNTIME DLL missing errors in games.",
      "supportsCustomPath": false,
      "packages": [
        {
          "name": "VC++ 2015–2022 Redistributable (x64)",
          "wingetId": "Microsoft.VCRedist.2015+.x64",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2015–2022 Redistributable (x86)",
          "wingetId": "Microsoft.VCRedist.2015+.x86",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2013 Redistributable (x64)",
          "wingetId": "Microsoft.VCRedist.2013.x64",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2013 Redistributable (x86)",
          "wingetId": "Microsoft.VCRedist.2013.x86",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2012 Redistributable (x64)",
          "wingetId": "Microsoft.VCRedist.2012.x64",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2012 Redistributable (x86)",
          "wingetId": "Microsoft.VCRedist.2012.x86",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2010 Redistributable (x64)",
          "wingetId": "Microsoft.VCRedist.2010.x64",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2010 Redistributable (x86)",
          "wingetId": "Microsoft.VCRedist.2010.x86",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2008 Redistributable (x64)",
          "wingetId": "Microsoft.VCRedist.2008.x64",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2008 Redistributable (x86)",
          "wingetId": "Microsoft.VCRedist.2008.x86",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2005 Redistributable (x64)",
          "wingetId": "Microsoft.VCRedist.2005.x64",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        },
        {
          "name": "VC++ 2005 Redistributable (x86)",
          "wingetId": "Microsoft.VCRedist.2005.x86",
          "fallbackUrl": "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist"
        }
      ]
    },
    {
      "id": "directx_all",
      "name": "DirectX 11 & DirectX 12 Runtime",
      "subtitle": "DirectX End-User Runtime (DX9/10/11) + DX12 Ultimate Core",
      "iconKey": "directx",
      "description": "Installs legacy DirectX 9/10/11 shader & XAudio/XInput runtime components cleanly onto Windows while verifying native DirectX 12 support.",
      "supportsCustomPath": false,
      "packages": [
        {
          "name": "DirectX End-User Runtime (DX9 / DX10 / DX11)",
          "wingetId": "Microsoft.DirectX",
          "fallbackUrl": "https://www.microsoft.com/en-us/download/details.aspx?id=35"
        }
      ]
    }
  ],
  "apps": [
    {
      "id": "google-chrome",
      "name": "Google Chrome",
      "publisher": "Google",
      "category": "browsers",
      "roles": [
        "everyday",
        "office_business",
        "gamer",
        "streamer",
        "editor_designer",
        "developer"
      ],
      "wingetId": "Google.Chrome",
      "iconKey": "chrome",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.google.com/chrome/",
      "description": "Fast, hardware-accelerated browser with profiles, cloud sync & broad enterprise support.",
      "matchPatterns": [
        "google chrome"
      ],
      "tags": [
        "browser",
        "chromium",
        "web",
        "basic pc",
        "work",
        "devtools"
      ]
    },
    {
      "id": "mozilla-firefox",
      "name": "Mozilla Firefox",
      "publisher": "Mozilla",
      "category": "browsers",
      "roles": [
        "everyday",
        "office_business",
        "developer"
      ],
      "wingetId": "Mozilla.Firefox",
      "iconKey": "firefox",
      "versionHint": "Release",
      "supportsCustomPath": true,
      "officialUrl": "https://www.mozilla.org/firefox/new/",
      "description": "Privacy-first Quantum browser with multi-account containers and CSS grid inspector.",
      "matchPatterns": [
        "mozilla firefox"
      ],
      "tags": [
        "browser",
        "privacy",
        "gecko",
        "basic pc",
        "coder"
      ]
    },
    {
      "id": "brave-browser",
      "name": "Brave Browser",
      "publisher": "Brave Software",
      "category": "browsers",
      "roles": [
        "everyday",
        "office_business",
        "gamer"
      ],
      "wingetId": "Brave.Brave",
      "iconKey": "brave",
      "versionHint": "Release",
      "supportsCustomPath": true,
      "officialUrl": "https://brave.com/download/",
      "description": "Chromium performance with native ad, tracker & fingerprint blocking out of the box.",
      "matchPatterns": [
        "brave"
      ],
      "tags": [
        "browser",
        "privacy",
        "adblock",
        "basic pc"
      ]
    },
    {
      "id": "vivaldi-browser",
      "name": "Vivaldi",
      "publisher": "Vivaldi Technologies",
      "category": "browsers",
      "roles": [
        "office_business",
        "editor_designer",
        "developer"
      ],
      "wingetId": "Vivaldi.Vivaldi",
      "iconKey": "vivaldi",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://vivaldi.com/download/",
      "description": "Power-user workspaces, split-screen tab tiling, web panels & workflow shortcuts.",
      "matchPatterns": [
        "vivaldi"
      ],
      "tags": [
        "browser",
        "productivity",
        "entrepreneur",
        "business",
        "designer"
      ]
    },
    {
      "id": "opera-gx",
      "name": "Opera GX",
      "publisher": "Opera Software",
      "category": "browsers",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "Opera.OperaGX",
      "iconKey": "operagx",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.opera.com/gx",
      "description": "Gaming browser with RAM, CPU & bandwidth limiters plus Twitch/Discord sidebar.",
      "matchPatterns": [
        "opera gx"
      ],
      "tags": [
        "browser",
        "gaming",
        "streamer"
      ]
    },
    {
      "id": "microsoft-edge",
      "name": "Microsoft Edge",
      "publisher": "Microsoft",
      "category": "browsers",
      "roles": [
        "everyday",
        "office_business"
      ],
      "wingetId": "Microsoft.Edge",
      "iconKey": "edge",
      "versionHint": "Stable",
      "supportsCustomPath": false,
      "officialUrl": "https://www.microsoft.com/edge",
      "description": "Enterprise-ready Windows browser with Workspaces, PDF annotation & sleeping tabs.",
      "matchPatterns": [
        "microsoft edge"
      ],
      "tags": [
        "browser",
        "microsoft",
        "employee",
        "office",
        "business"
      ]
    },
    {
      "id": "libreoffice",
      "name": "LibreOffice",
      "publisher": "The Document Foundation",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business"
      ],
      "wingetId": "TheDocumentFoundation.LibreOffice",
      "iconKey": "libreoffice",
      "versionHint": "Fresh",
      "supportsCustomPath": true,
      "officialUrl": "https://www.libreoffice.org/download/",
      "description": "Complete free offline Writer, Calc spreadsheets & Impress presentations suite.",
      "matchPatterns": [
        "libreoffice"
      ],
      "tags": [
        "office",
        "word",
        "excel",
        "business",
        "employee",
        "entrepreneur",
        "documents"
      ]
    },
    {
      "id": "onlyoffice-desktop",
      "name": "ONLYOFFICE Desktop Editors",
      "publisher": "Ascensio System",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business"
      ],
      "wingetId": "ONLYOFFICE.DesktopEditors",
      "iconKey": "onlyoffice",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.onlyoffice.com/download-desktop.aspx",
      "description": "100% DOCX/XLSX/PPTX compatible office suite with sleek MS Office layout & PDF editor.",
      "matchPatterns": [
        "onlyoffice"
      ],
      "tags": [
        "office",
        "docx",
        "xlsx",
        "employer",
        "businessman",
        "employee"
      ]
    },
    {
      "id": "adobe-acrobat-reader",
      "name": "Adobe Acrobat Reader DC",
      "publisher": "Adobe Inc.",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business"
      ],
      "wingetId": "Adobe.Acrobat.Reader.64-bit",
      "iconKey": "acrobat",
      "versionHint": "64-bit",
      "supportsCustomPath": false,
      "officialUrl": "https://get.adobe.com/reader/",
      "description": "Official PDF reader, contract e-signature filler & form highlighter for business workflows.",
      "matchPatterns": [
        "adobe acrobat reader",
        "acrobat reader"
      ],
      "tags": [
        "pdf",
        "contracts",
        "office",
        "business",
        "basic pc"
      ]
    },
    {
      "id": "notion",
      "name": "Notion",
      "publisher": "Notion Labs",
      "category": "office_business",
      "roles": [
        "office_business",
        "editor_designer",
        "developer"
      ],
      "wingetId": "Notion.Notion",
      "iconKey": "notion",
      "versionHint": "Desktop",
      "supportsCustomPath": true,
      "officialUrl": "https://www.notion.so/desktop",
      "description": "All-in-one company wiki, project Kanban boards, CRM databases & daily planning docs.",
      "matchPatterns": [
        "notion"
      ],
      "tags": [
        "notes",
        "project management",
        "entrepreneur",
        "employer",
        "businessman",
        "startup"
      ]
    },
    {
      "id": "obsidian",
      "name": "Obsidian",
      "publisher": "Dynalist Inc.",
      "category": "office_business",
      "roles": [
        "office_business",
        "developer",
        "editor_designer"
      ],
      "wingetId": "Obsidian.Obsidian",
      "iconKey": "obsidian",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://obsidian.md/download",
      "description": "Local-first Markdown knowledge base, graph notes & private technical documentation vault.",
      "matchPatterns": [
        "obsidian"
      ],
      "tags": [
        "notes",
        "markdown",
        "knowledge",
        "research",
        "coder"
      ]
    },
    {
      "id": "mozilla-thunderbird",
      "name": "Mozilla Thunderbird",
      "publisher": "Mozilla",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business"
      ],
      "wingetId": "Mozilla.Thunderbird",
      "iconKey": "thunderbird",
      "versionHint": "Supernova",
      "supportsCustomPath": true,
      "officialUrl": "https://www.thunderbird.net/",
      "description": "Multi-account IMAP/Exchange desktop email client, calendar & encrypted mail manager.",
      "matchPatterns": [
        "thunderbird"
      ],
      "tags": [
        "email",
        "mail",
        "calendar",
        "business",
        "employer"
      ]
    },
    {
      "id": "bitwarden",
      "name": "Bitwarden",
      "publisher": "Bitwarden Inc.",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business",
        "developer",
        "gamer"
      ],
      "wingetId": "Bitwarden.Bitwarden",
      "iconKey": "bitwarden",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://bitwarden.com/download/",
      "description": "Zero-knowledge audited password vault, 2FA TOTP & passkey autofill across teams.",
      "matchPatterns": [
        "bitwarden"
      ],
      "tags": [
        "security",
        "password manager",
        "2fa",
        "business",
        "basic pc"
      ]
    },
    {
      "id": "pdf24-creator",
      "name": "PDF24 Creator",
      "publisher": "geek software GmbH",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business"
      ],
      "wingetId": "geeksoftwareGmbH.PDF24Creator",
      "iconKey": "pdf24",
      "versionHint": "Offline",
      "supportsCustomPath": true,
      "officialUrl": "https://tools.pdf24.org/en/creator",
      "description": "100% private offline PDF merger, compressor, OCR converter & splitter without uploads.",
      "matchPatterns": [
        "pdf24"
      ],
      "tags": [
        "pdf",
        "merge",
        "compress",
        "office",
        "employee"
      ]
    },
    {
      "id": "microsoft-teams",
      "name": "Microsoft Teams",
      "publisher": "Microsoft",
      "category": "communication",
      "roles": [
        "office_business"
      ],
      "wingetId": "Microsoft.Teams",
      "iconKey": "teams",
      "versionHint": "Work / School",
      "supportsCustomPath": false,
      "officialUrl": "https://www.microsoft.com/en-us/microsoft-teams/download-app",
      "description": "Enterprise video meetings, company channels, file co-authoring & screen sharing.",
      "matchPatterns": [
        "microsoft teams"
      ],
      "tags": [
        "meetings",
        "corporate",
        "employee",
        "employer",
        "work"
      ]
    },
    {
      "id": "zoom-workplace",
      "name": "Zoom Workplace",
      "publisher": "Zoom Video Communications",
      "category": "communication",
      "roles": [
        "everyday",
        "office_business",
        "streamer"
      ],
      "wingetId": "Zoom.Zoom",
      "iconKey": "zoom",
      "versionHint": "64-bit",
      "supportsCustomPath": false,
      "officialUrl": "https://zoom.us/download",
      "description": "HD client calls, webinars, whiteboard collaboration & breakout meeting rooms.",
      "matchPatterns": [
        "zoom"
      ],
      "tags": [
        "meetings",
        "video call",
        "businessman",
        "entrepreneur",
        "remote"
      ]
    },
    {
      "id": "slack",
      "name": "Slack",
      "publisher": "Slack Technologies",
      "category": "communication",
      "roles": [
        "office_business",
        "developer",
        "editor_designer"
      ],
      "wingetId": "SlackTechnologies.Slack",
      "iconKey": "slack",
      "versionHint": "Desktop",
      "supportsCustomPath": true,
      "officialUrl": "https://slack.com/downloads/windows",
      "description": "Real-time team messaging, engineering CI alerts, huddles & workspace integrations.",
      "matchPatterns": [
        "slack"
      ],
      "tags": [
        "team chat",
        "work",
        "startup",
        "employee",
        "developer"
      ]
    },
    {
      "id": "discord",
      "name": "Discord",
      "publisher": "Discord Inc.",
      "category": "communication",
      "roles": [
        "gamer",
        "streamer",
        "developer",
        "everyday"
      ],
      "wingetId": "Discord.Discord",
      "iconKey": "discord",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://discord.com/download",
      "description": "Low-latency voice rooms, HD screen sharing, creator servers & squad chat.",
      "matchPatterns": [
        "discord"
      ],
      "tags": [
        "voice",
        "chat",
        "gaming",
        "community",
        "streamer"
      ]
    },
    {
      "id": "rustdesk",
      "name": "RustDesk Remote Desktop",
      "publisher": "RustDesk",
      "category": "communication",
      "roles": [
        "office_business",
        "developer",
        "everyday"
      ],
      "wingetId": "RustDesk.RustDesk",
      "iconKey": "rustdesk",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://rustdesk.com/",
      "description": "Fast open-source remote desktop support & unattended team PC access.",
      "matchPatterns": [
        "rustdesk"
      ],
      "tags": [
        "remote desktop",
        "support",
        "it",
        "business"
      ]
    },
    {
      "id": "vlc-media-player",
      "name": "VLC Media Player",
      "publisher": "VideoLAN",
      "category": "media_players",
      "roles": [
        "everyday",
        "editor_designer",
        "streamer"
      ],
      "wingetId": "VideoLAN.VLC",
      "iconKey": "vlc",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.videolan.org/vlc/",
      "description": "Plays virtually any audio/video codec and HDR stream without extra codec packs.",
      "matchPatterns": [
        "vlc media player"
      ],
      "tags": [
        "video",
        "audio",
        "codec",
        "basic pc"
      ]
    },
    {
      "id": "mpv-net",
      "name": "mpv.net",
      "publisher": "mpv.net",
      "category": "media_players",
      "roles": [
        "everyday",
        "editor_designer"
      ],
      "wingetId": "mpv.net",
      "iconKey": "mpv",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://github.com/mpvnet-player/mpv.net/releases",
      "description": "Ultra-light GPU hardware-accelerated media player based on mpv.",
      "matchPatterns": [
        "mpv.net",
        "mpv"
      ],
      "tags": [
        "video",
        "lightweight",
        "gpu"
      ]
    },
    {
      "id": "potplayer",
      "name": "PotPlayer",
      "publisher": "Kakao Corp.",
      "category": "media_players",
      "roles": [
        "everyday",
        "editor_designer"
      ],
      "wingetId": "Daum.PotPlayer",
      "iconKey": "potplayer",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://potplayer.daum.net/",
      "description": "High-performance DXVA/CUDA video player for 4K/8K HDR playback.",
      "matchPatterns": [
        "potplayer"
      ],
      "tags": [
        "video",
        "hdr",
        "dxva"
      ]
    },
    {
      "id": "foobar2000",
      "name": "foobar2000",
      "publisher": "Peter Pawlowski",
      "category": "media_players",
      "roles": [
        "everyday",
        "streamer"
      ],
      "wingetId": "PeterPawlowski.foobar2000",
      "iconKey": "foobar2000",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.foobar2000.org/download",
      "description": "Bit-perfect audiophile player with WASAPI/ASIO support.",
      "matchPatterns": [
        "foobar2000"
      ],
      "tags": [
        "audio",
        "flac",
        "audiophile"
      ]
    },
    {
      "id": "musicbee",
      "name": "MusicBee",
      "publisher": "Steven Mayall",
      "category": "media_players",
      "roles": [
        "everyday"
      ],
      "wingetId": "MusicBee.MusicBee",
      "iconKey": "musicbee",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://getmusicbee.com/downloads/",
      "description": "Fast desktop music library manager with lossless WASAPI output.",
      "matchPatterns": [
        "musicbee"
      ],
      "tags": [
        "music",
        "library"
      ]
    },
    {
      "id": "spotify",
      "name": "Spotify",
      "publisher": "Spotify AB",
      "category": "media_players",
      "roles": [
        "everyday",
        "gamer",
        "streamer",
        "office_business"
      ],
      "wingetId": "Spotify.Spotify",
      "iconKey": "spotify",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "officialUrl": "https://www.spotify.com/download/windows/",
      "description": "Music, podcasts, and focus playlists synced across desktop and mobile.",
      "matchPatterns": [
        "spotify"
      ],
      "tags": [
        "music",
        "podcasts",
        "audio"
      ]
    },
    {
      "id": "obs-studio",
      "name": "OBS Studio",
      "publisher": "OBS Project",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "editor_designer",
        "gamer"
      ],
      "wingetId": "OBSProject.OBSStudio",
      "iconKey": "obs",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://obsproject.com/download",
      "description": "NVENC/AV1 hardware screen recording, replay buffer & pro Twitch/YouTube streaming.",
      "matchPatterns": [
        "obs studio"
      ],
      "tags": [
        "streaming",
        "recording",
        "clips",
        "twitch",
        "youtube",
        "creator"
      ]
    },
    {
      "id": "audacity",
      "name": "Audacity",
      "publisher": "Muse Group",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "editor_designer"
      ],
      "wingetId": "Audacity.Audacity",
      "iconKey": "audacity",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.audacityteam.org/download/",
      "description": "Multi-track audio recorder, noise removal, podcast mastering & VST plugin editor.",
      "matchPatterns": [
        "audacity"
      ],
      "tags": [
        "audio",
        "podcast",
        "voiceover",
        "streamer",
        "editor"
      ]
    },
    {
      "id": "handbrake",
      "name": "HandBrake",
      "publisher": "HandBrake Team",
      "category": "media_players",
      "roles": [
        "streamer",
        "editor_designer"
      ],
      "wingetId": "HandBrake.HandBrake",
      "iconKey": "handbrake",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://handbrake.fr/downloads.php",
      "description": "Hardware-accelerated AV1/HEVC/MP4 video transcoder & lossless clip compressor.",
      "matchPatterns": [
        "handbrake"
      ],
      "tags": [
        "video",
        "compress",
        "converter",
        "editor"
      ]
    },
    {
      "id": "davinci-resolve",
      "name": "DaVinci Resolve",
      "publisher": "Blackmagic Design",
      "category": "creative_design",
      "roles": [
        "editor_designer",
        "streamer"
      ],
      "wingetId": null,
      "iconKey": "davinci",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.blackmagicdesign.com/products/davinciresolve",
      "description": "Hollywood-grade timeline NLE video editing, Fusion VFX, Fairlight audio & color grading.",
      "matchPatterns": [
        "davinci resolve"
      ],
      "tags": [
        "video editor",
        "color grading",
        "vfx",
        "editor",
        "4k"
      ]
    },
    {
      "id": "kdenlive",
      "name": "Kdenlive",
      "publisher": "KDE",
      "category": "creative_design",
      "roles": [
        "editor_designer",
        "streamer"
      ],
      "wingetId": "KDE.Kdenlive",
      "iconKey": "kdenlive",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://kdenlive.org/en/download/",
      "description": "Open-source multi-track non-linear video editor with proxies & keyframes.",
      "matchPatterns": [
        "kdenlive"
      ],
      "tags": [
        "video editor",
        "youtube",
        "editor"
      ]
    },
    {
      "id": "shotcut",
      "name": "Shotcut",
      "publisher": "Meltytech",
      "category": "creative_design",
      "roles": [
        "editor_designer",
        "streamer",
        "everyday"
      ],
      "wingetId": "Meltytech.Shotcut",
      "iconKey": "shotcut",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.shotcut.org/download/",
      "description": "Lightweight native timeline video editor with NVENC export & zero watermarks.",
      "matchPatterns": [
        "shotcut"
      ],
      "tags": [
        "video editor",
        "montage",
        "clips"
      ]
    },
    {
      "id": "blender",
      "name": "Blender",
      "publisher": "Blender Foundation",
      "category": "creative_design",
      "roles": [
        "editor_designer"
      ],
      "wingetId": "BlenderFoundation.Blender",
      "iconKey": "blender",
      "versionHint": "LTS / Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.blender.org/download/",
      "description": "Complete 3D modeling, Cycles/OptiX raytracing, sculpting & VFX motion suite.",
      "matchPatterns": [
        "blender"
      ],
      "tags": [
        "3d",
        "rendering",
        "animation",
        "designer"
      ]
    },
    {
      "id": "figma",
      "name": "Figma Desktop",
      "publisher": "Figma Inc.",
      "category": "creative_design",
      "roles": [
        "editor_designer",
        "developer",
        "office_business"
      ],
      "wingetId": "Figma.Figma",
      "iconKey": "figma",
      "versionHint": "Desktop",
      "supportsCustomPath": false,
      "officialUrl": "https://www.figma.com/downloads/",
      "description": "Collaborative UI/UX product design, interactive prototypes & FigJam whiteboards.",
      "matchPatterns": [
        "figma"
      ],
      "tags": [
        "ui",
        "ux",
        "prototype",
        "designer",
        "wireframe"
      ]
    },
    {
      "id": "gimp",
      "name": "GIMP",
      "publisher": "GIMP Team",
      "category": "creative_design",
      "roles": [
        "editor_designer",
        "streamer",
        "everyday"
      ],
      "wingetId": "GIMP.GIMP",
      "iconKey": "gimp",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.gimp.org/downloads/",
      "description": "Full-featured photo retouching, thumbnail compositor & PSD/RAW layer editor.",
      "matchPatterns": [
        "gimp"
      ],
      "tags": [
        "photo",
        "image",
        "thumbnails",
        "designer",
        "editor"
      ]
    },
    {
      "id": "krita",
      "name": "Krita",
      "publisher": "Krita Foundation",
      "category": "creative_design",
      "roles": [
        "editor_designer"
      ],
      "wingetId": "KDE.Krita",
      "iconKey": "krita",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://krita.org/en/download/",
      "description": "Professional digital painting, stylus brush engine & 2D concept illustration studio.",
      "matchPatterns": [
        "krita"
      ],
      "tags": [
        "illustration",
        "painting",
        "art",
        "designer"
      ]
    },
    {
      "id": "inkscape",
      "name": "Inkscape",
      "publisher": "Inkscape Project",
      "category": "creative_design",
      "roles": [
        "editor_designer",
        "developer"
      ],
      "wingetId": "Inkscape.Inkscape",
      "iconKey": "inkscape",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://inkscape.org/release/",
      "description": "Precision SVG vector graphics editor for logos, print assets & UI icons.",
      "matchPatterns": [
        "inkscape"
      ],
      "tags": [
        "vector",
        "svg",
        "logo",
        "designer"
      ]
    },
    {
      "id": "sharex",
      "name": "ShareX",
      "publisher": "ShareX Team",
      "category": "creative_design",
      "roles": [
        "everyday",
        "streamer",
        "editor_designer",
        "developer",
        "office_business"
      ],
      "wingetId": "ShareX.ShareX",
      "iconKey": "sharex",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://getsharex.com/",
      "description": "Instant annotated screenshots, GIF capture, OCR text grabber & color picker.",
      "matchPatterns": [
        "sharex"
      ],
      "tags": [
        "screenshot",
        "ocr",
        "gif",
        "capture",
        "utility"
      ]
    },
    {
      "id": "vs-code",
      "name": "Visual Studio Code",
      "publisher": "Microsoft",
      "category": "developer_tools",
      "roles": [
        "developer",
        "editor_designer"
      ],
      "wingetId": "Microsoft.VisualStudioCode",
      "iconKey": "vscode",
      "versionHint": "User Setup",
      "supportsCustomPath": true,
      "officialUrl": "https://code.visualstudio.com/download",
      "description": "Extensible code editor with IntelliSense, built-in terminal, Git & remote containers.",
      "matchPatterns": [
        "visual studio code"
      ],
      "tags": [
        "dev",
        "editor",
        "ide",
        "coder",
        "programming"
      ]
    },
    {
      "id": "git-scm",
      "name": "Git for Windows",
      "publisher": "The Git Development Community",
      "category": "developer_tools",
      "roles": [
        "developer"
      ],
      "wingetId": "Git.Git",
      "iconKey": "git",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://git-scm.com/download/win",
      "description": "Distributed version control CLI, Git Bash & Windows Credential Manager.",
      "matchPatterns": [
        "git"
      ],
      "tags": [
        "dev",
        "cli",
        "version-control",
        "coder"
      ]
    },
    {
      "id": "docker-desktop",
      "name": "Docker Desktop",
      "publisher": "Docker Inc.",
      "category": "developer_tools",
      "roles": [
        "developer"
      ],
      "wingetId": "Docker.DockerDesktop",
      "iconKey": "docker",
      "versionHint": "WSL 2",
      "supportsCustomPath": true,
      "interactiveInstall": true,
      "officialUrl": "https://www.docker.com/products/docker-desktop/",
      "description": "Local container runtime, Compose stacks & Kubernetes workstation on WSL 2.",
      "matchPatterns": [
        "docker desktop"
      ],
      "tags": [
        "containers",
        "devops",
        "wsl2",
        "coder"
      ]
    },
    {
      "id": "python-3",
      "name": "Python 3.12",
      "publisher": "Python Software Foundation",
      "category": "developer_tools",
      "roles": [
        "developer"
      ],
      "wingetId": "Python.Python.3.12",
      "iconKey": "python",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.python.org/downloads/windows/",
      "description": "Official Python interpreter, pip package manager & IDLE for automation and AI scripts.",
      "matchPatterns": [
        "python 3"
      ],
      "tags": [
        "python",
        "ai",
        "scripting",
        "coder"
      ]
    },
    {
      "id": "nodejs-lts",
      "name": "Node.js (LTS)",
      "publisher": "OpenJS Foundation",
      "category": "developer_tools",
      "roles": [
        "developer"
      ],
      "wingetId": "OpenJS.NodeJS.LTS",
      "iconKey": "nodejs",
      "versionHint": "LTS",
      "supportsCustomPath": true,
      "officialUrl": "https://nodejs.org/en/download",
      "description": "Long-Term Support JavaScript runtime with npm & corepack for web engineering.",
      "matchPatterns": [
        "node.js"
      ],
      "tags": [
        "javascript",
        "typescript",
        "npm",
        "coder"
      ]
    },
    {
      "id": "postman",
      "name": "Postman",
      "publisher": "Postman Inc.",
      "category": "developer_tools",
      "roles": [
        "developer"
      ],
      "wingetId": "Postman.Postman",
      "iconKey": "postman",
      "versionHint": "Desktop",
      "supportsCustomPath": false,
      "officialUrl": "https://www.postman.com/downloads/",
      "description": "REST, GraphQL & gRPC API test collections, environment secrets & mock servers.",
      "matchPatterns": [
        "postman"
      ],
      "tags": [
        "api",
        "rest",
        "graphql",
        "backend",
        "coder"
      ]
    },
    {
      "id": "windows-terminal",
      "name": "Windows Terminal",
      "publisher": "Microsoft",
      "category": "developer_tools",
      "roles": [
        "developer",
        "office_business"
      ],
      "wingetId": "Microsoft.WindowsTerminal",
      "iconKey": "windowsterminal",
      "versionHint": "Stable",
      "supportsCustomPath": false,
      "officialUrl": "https://aka.ms/terminal",
      "description": "GPU-rendered tabbed console for PowerShell, CMD, WSL & Git Bash.",
      "matchPatterns": [
        "windows terminal"
      ],
      "tags": [
        "terminal",
        "shell",
        "powershell",
        "wsl",
        "coder"
      ]
    },
    {
      "id": "notepad-plus-plus",
      "name": "Notepad++",
      "publisher": "Don Ho",
      "category": "developer_tools",
      "roles": [
        "developer",
        "everyday",
        "office_business"
      ],
      "wingetId": "Notepad++.Notepad++",
      "iconKey": "notepadpp",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://notepad-plus-plus.org/downloads/",
      "description": "Instant-launch syntax editor for configs, large CSVs, logs, JSON & scripts.",
      "matchPatterns": [
        "notepad++"
      ],
      "tags": [
        "editor",
        "code",
        "configs",
        "logs"
      ]
    },
    {
      "id": "putty",
      "name": "PuTTY",
      "publisher": "Simon Tatham",
      "category": "developer_tools",
      "roles": [
        "developer"
      ],
      "wingetId": "PuTTY.PuTTY",
      "iconKey": "putty",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.chiark.greenend.org.uk/~sgtatham/putty/latest.html",
      "description": "Classic lightweight SSH, Telnet & serial COM console for servers and routers.",
      "matchPatterns": [
        "putty"
      ],
      "tags": [
        "ssh",
        "server",
        "sysadmin",
        "coder"
      ]
    },
    {
      "id": "steam",
      "name": "Steam",
      "publisher": "Valve",
      "category": "gaming_tools",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "Valve.Steam",
      "iconKey": "steam",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "officialUrl": "https://store.steampowered.com/about/",
      "description": "Primary PC game platform with shader pre-caching & controller input.",
      "matchPatterns": [
        "steam"
      ],
      "tags": [
        "launcher",
        "games",
        "valve"
      ]
    },
    {
      "id": "epic-games",
      "name": "Epic Games Launcher",
      "publisher": "Epic Games",
      "category": "gaming_tools",
      "roles": [
        "gamer",
        "editor_designer"
      ],
      "wingetId": "EpicGames.EpicGamesLauncher",
      "iconKey": "epicgames",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "officialUrl": "https://store.epicgames.com/download",
      "description": "Epic storefront, Unreal Engine hub, and weekly PC releases.",
      "matchPatterns": [
        "epic games launcher"
      ],
      "tags": [
        "launcher",
        "games",
        "fortnite",
        "unreal engine"
      ]
    },
    {
      "id": "valorant",
      "name": "VALORANT & Riot Client",
      "publisher": "Riot Games",
      "category": "gaming_tools",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "RiotGames.Valorant.NA",
      "iconKey": "valorant",
      "versionHint": "Live",
      "supportsCustomPath": true,
      "interactiveInstall": true,
      "officialUrl": "https://playvalorant.com/en-us/download/",
      "description": "Tactical 5v5 shooter with Riot Client & Vanguard setup (Interactive installer).",
      "matchPatterns": [
        "valorant",
        "riot client"
      ],
      "tags": [
        "fps",
        "esports",
        "riot"
      ]
    },
    {
      "id": "battlenet",
      "name": "Battle.net",
      "publisher": "Blizzard Entertainment",
      "category": "gaming_tools",
      "roles": [
        "gamer"
      ],
      "wingetId": "Blizzard.BattleNet",
      "iconKey": "battlenet",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "officialUrl": "https://download.battle.net/en-us/desktop",
      "description": "Official launcher for Overwatch 2, Call of Duty, Diablo IV & WoW.",
      "matchPatterns": [
        "battle.net"
      ],
      "tags": [
        "launcher",
        "blizzard"
      ]
    },
    {
      "id": "ea-app",
      "name": "EA app",
      "publisher": "Electronic Arts",
      "category": "gaming_tools",
      "roles": [
        "gamer"
      ],
      "wingetId": "ElectronicArts.EADesktop",
      "iconKey": "eaapp",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "officialUrl": "https://www.ea.com/ea-app",
      "description": "EA PC desktop client for Apex Legends, Battlefield & FC.",
      "matchPatterns": [
        "ea app",
        "ea desktop"
      ],
      "tags": [
        "launcher",
        "ea"
      ]
    },
    {
      "id": "ubisoft-connect",
      "name": "Ubisoft Connect",
      "publisher": "Ubisoft",
      "category": "gaming_tools",
      "roles": [
        "gamer"
      ],
      "wingetId": "Ubisoft.Connect",
      "iconKey": "ubisoft",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "officialUrl": "https://www.ubisoft.com/en-us/ubisoft-connect",
      "description": "Ubisoft PC game library, cloud saves, and Rainbow Six Siege.",
      "matchPatterns": [
        "ubisoft connect"
      ],
      "tags": [
        "launcher",
        "ubisoft"
      ]
    },
    {
      "id": "msi-afterburner",
      "name": "MSI Afterburner",
      "publisher": "MSI / Guru3D",
      "category": "gaming_tools",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "Guru3D.Afterburner",
      "iconKey": "afterburner",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.msi.com/Landing/afterburner/graphics-cards",
      "description": "Industry-standard GPU fan curve, undervolt curve & RTSS frame overlay.",
      "matchPatterns": [
        "msi afterburner"
      ],
      "tags": [
        "gpu",
        "undervolt",
        "rtss"
      ]
    },
    {
      "id": "playnite",
      "name": "Playnite",
      "publisher": "Josef Nemec",
      "category": "gaming_tools",
      "roles": [
        "gamer"
      ],
      "wingetId": "Playnite.Playnite",
      "iconKey": "playnite",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://playnite.link/",
      "description": "Open-source unified launcher uniting Steam, Epic, GOG & Xbox libraries.",
      "matchPatterns": [
        "playnite"
      ],
      "tags": [
        "library",
        "open-source",
        "games"
      ]
    },
    {
      "id": "winrar",
      "name": "WinRAR",
      "publisher": "win.rar GmbH",
      "category": "tools",
      "roles": [
        "everyday",
        "office_business",
        "gamer",
        "developer"
      ],
      "wingetId": "RARLab.WinRAR",
      "iconKey": "winrar",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.win-rar.com/download.html",
      "description": "Fast RAR/ZIP archive manager with shell context integration.",
      "matchPatterns": [
        "winrar"
      ],
      "tags": [
        "archive",
        "zip",
        "rar",
        "basic pc"
      ]
    },
    {
      "id": "7zip",
      "name": "7-Zip",
      "publisher": "Igor Pavlov",
      "category": "tools",
      "roles": [
        "everyday",
        "office_business",
        "gamer",
        "developer"
      ],
      "wingetId": "7zip.7zip",
      "iconKey": "sevenzip",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.7-zip.org/download.html",
      "description": "Open-source high-compression archiver for 7z, ZIP, TAR & ISO.",
      "matchPatterns": [
        "7-zip"
      ],
      "tags": [
        "archive",
        "zip",
        "compression",
        "basic pc"
      ]
    },
    {
      "id": "everything-search",
      "name": "Everything Search",
      "publisher": "voidtools",
      "category": "tools",
      "roles": [
        "everyday",
        "office_business",
        "developer",
        "editor_designer"
      ],
      "wingetId": "voidtools.Everything",
      "iconKey": "everything",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.voidtools.com/",
      "description": "Instant NTFS filename & folder index search across all local drives.",
      "matchPatterns": [
        "everything"
      ],
      "tags": [
        "search",
        "files",
        "ntfs",
        "productivity"
      ]
    },
    {
      "id": "microsoft-powertoys",
      "name": "Microsoft PowerToys",
      "publisher": "Microsoft",
      "category": "tools",
      "roles": [
        "office_business",
        "developer",
        "editor_designer",
        "everyday"
      ],
      "wingetId": "Microsoft.PowerToys",
      "iconKey": "powertoys",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://learn.microsoft.com/en-us/windows/powertoys/",
      "description": "FancyZones window tiling, PowerToys Run, Color Picker, Text Extractor & Key Remapper.",
      "matchPatterns": [
        "powertoys"
      ],
      "tags": [
        "windows",
        "productivity",
        "tiling",
        "designer",
        "employee"
      ]
    },
    {
      "id": "cpu-z",
      "name": "CPU-Z",
      "publisher": "CPUID",
      "category": "tools",
      "roles": [
        "gamer",
        "developer"
      ],
      "wingetId": "CPUID.CPU-Z",
      "iconKey": "cpuz",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.cpuid.com/softwares/cpu-z.html",
      "description": "Precise CPU stepping, memory XMP/EXPO timings & PCIe link inspector.",
      "matchPatterns": [
        "cpu-z"
      ],
      "tags": [
        "cpu",
        "ram",
        "diagnostics"
      ]
    },
    {
      "id": "hwinfo",
      "name": "HWiNFO64",
      "publisher": "Martin Malik",
      "category": "tools",
      "roles": [
        "gamer",
        "developer",
        "editor_designer"
      ],
      "wingetId": "REALiX.HWiNFO",
      "iconKey": "hwinfo",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.hwinfo.com/download/",
      "description": "Detailed hardware sensors, VRM rails, clock speeds & thermal logs.",
      "matchPatterns": [
        "hwinfo"
      ],
      "tags": [
        "sensors",
        "thermals",
        "diagnostics"
      ]
    },
    {
      "id": "crystaldiskinfo",
      "name": "CrystalDiskInfo",
      "publisher": "hiyohiyo",
      "category": "tools",
      "roles": [
        "everyday",
        "gamer",
        "developer",
        "editor_designer"
      ],
      "wingetId": "CrystalDewWorld.CrystalDiskInfo",
      "iconKey": "crystaldisk",
      "versionHint": "Standard",
      "supportsCustomPath": true,
      "officialUrl": "https://crystalmark.info/en/software/crystaldiskinfo/",
      "description": "NVMe/SATA S.M.A.R.T. wear monitor and drive temperature utility.",
      "matchPatterns": [
        "crystaldiskinfo"
      ],
      "tags": [
        "ssd",
        "nvme",
        "smart"
      ]
    },
    {
      "id": "nvidia-app",
      "name": "NVIDIA App & Game Ready Driver Hub",
      "publisher": "NVIDIA Corporation",
      "category": "gpu_drivers",
      "roles": [
        "gamer",
        "streamer",
        "editor_designer"
      ],
      "wingetId": "Nvidia.NVIDIAApp",
      "iconKey": "nvidia",
      "versionHint": "WHQL",
      "supportsCustomPath": false,
      "interactiveInstall": true,
      "officialUrl": "https://www.nvidia.com/en-us/software/nvidia-app/",
      "description": "Official NVIDIA control app for Game Ready & Studio WHQL drivers, Reflex & ShadowPlay.",
      "matchPatterns": [
        "nvidia app",
        "nvidia geforce experience"
      ],
      "tags": [
        "gpu",
        "nvidia",
        "rtx",
        "driver",
        "studio"
      ]
    },
    {
      "id": "nvidia-geforce-drivers",
      "name": "NVIDIA GeForce Game Ready Drivers",
      "publisher": "NVIDIA Corporation",
      "category": "gpu_drivers",
      "roles": [
        "gamer",
        "streamer",
        "editor_designer"
      ],
      "wingetId": null,
      "iconKey": "nvidia",
      "versionHint": "Direct Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.nvidia.com/en-us/geforce/drivers/",
      "description": "Direct official WHQL Game Ready & Studio standalone GPU driver installer lookup.",
      "matchPatterns": [
        "nvidia graphics driver"
      ],
      "tags": [
        "gpu",
        "nvidia",
        "driver",
        "whql"
      ]
    },
    {
      "id": "amd-adrenalin",
      "name": "AMD Software: Adrenalin Edition",
      "publisher": "Advanced Micro Devices (AMD)",
      "category": "gpu_drivers",
      "roles": [
        "gamer",
        "streamer",
        "editor_designer"
      ],
      "wingetId": null,
      "iconKey": "amd",
      "versionHint": "Auto-Detect WHQL",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.amd.com/en/support/download/drivers.html",
      "description": "Official AMD Radeon RX GPU WHQL driver & Adrenalin Auto-Detect installer.",
      "matchPatterns": [
        "amd software",
        "amd radeon"
      ],
      "tags": [
        "gpu",
        "amd",
        "radeon",
        "adrenalin"
      ]
    },
    {
      "id": "intel-arc-driver",
      "name": "Intel Driver & Support Assistant (Arc GPU)",
      "publisher": "Intel Corporation",
      "category": "gpu_drivers",
      "roles": [
        "everyday",
        "gamer",
        "editor_designer"
      ],
      "wingetId": "Intel.IntelDriverAndSupportAssistant",
      "iconKey": "intel",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "interactiveInstall": true,
      "officialUrl": "https://www.intel.com/content/www/us/en/download/785597/intel-arc-iris-xe-graphics-windows.html",
      "description": "Official Intel Arc B/A-Series & Iris Xe WHQL GPU driver updater.",
      "matchPatterns": [
        "intel driver",
        "intel graphics"
      ],
      "tags": [
        "gpu",
        "intel",
        "arc",
        "driver"
      ]
    },
    {
      "id": "amd-chipset",
      "name": "AMD Ryzen Chipset Drivers (AM4 / AM5)",
      "publisher": "Advanced Micro Devices (AMD)",
      "category": "mobo_drivers",
      "roles": [
        "gamer",
        "developer",
        "editor_designer"
      ],
      "wingetId": null,
      "iconKey": "amd_chipset",
      "versionHint": "Official WHQL",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.amd.com/en/support/download/drivers.html",
      "description": "Essential Ryzen X3D PPM provisioning, PCIe, USB4 & PSP motherboard chipset drivers.",
      "matchPatterns": [
        "amd chipset"
      ],
      "tags": [
        "motherboard",
        "ryzen",
        "chipset"
      ]
    },
    {
      "id": "intel-chipset",
      "name": "Intel Chipset & MEI Drivers",
      "publisher": "Intel Corporation",
      "category": "mobo_drivers",
      "roles": [
        "everyday",
        "office_business",
        "gamer",
        "developer"
      ],
      "wingetId": "Intel.IntelDriverAndSupportAssistant",
      "iconKey": "intel",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "interactiveInstall": true,
      "officialUrl": "https://www.intel.com/content/www/us/en/support/detect.html",
      "description": "Official Intel INF chipset, Thermal Platform, Ethernet & Wi-Fi 7/6E board drivers.",
      "matchPatterns": [
        "intel driver & support",
        "intel management engine"
      ],
      "tags": [
        "motherboard",
        "intel",
        "chipset"
      ]
    },
    {
      "id": "asus-driverhub",
      "name": "ASUS Motherboard Drivers (ROG / TUF / Prime)",
      "publisher": "ASUSTeK Computer",
      "category": "mobo_drivers",
      "roles": [
        "gamer",
        "editor_designer"
      ],
      "wingetId": null,
      "iconKey": "asus",
      "versionHint": "Official Support",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.asus.com/support/download-center/",
      "description": "Clean motherboard LAN, Realtek Audio, Bluetooth & BIOS download portal for ASUS boards.",
      "matchPatterns": [
        "asus",
        "armoury crate"
      ],
      "tags": [
        "motherboard",
        "asus",
        "rog",
        "lan"
      ]
    },
    {
      "id": "msi-center",
      "name": "MSI Center & Motherboard Support",
      "publisher": "MSI",
      "category": "mobo_drivers",
      "roles": [
        "gamer",
        "editor_designer"
      ],
      "wingetId": null,
      "iconKey": "msi",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.msi.com/support/download",
      "description": "Official MSI MAG/MPG/MEG board BIOS, chipset, LAN & MSI Center packages.",
      "matchPatterns": [
        "msi center"
      ],
      "tags": [
        "motherboard",
        "msi",
        "bios"
      ]
    },
    {
      "id": "asrock-support",
      "name": "ASRock Motherboard Driver Center",
      "publisher": "ASRock Inc.",
      "category": "mobo_drivers",
      "roles": [
        "gamer"
      ],
      "wingetId": null,
      "iconKey": "asrock",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.asrock.com/support/index.asp?cat=Drivers",
      "description": "ASRock board audio, Killer/Realtek LAN, BIOS & App Shop driver downloads.",
      "matchPatterns": [
        "asrock"
      ],
      "tags": [
        "motherboard",
        "asrock",
        "bios"
      ]
    },
    {
      "id": "realtek-audio-lan",
      "name": "Realtek Ethernet & Audio Drivers",
      "publisher": "Realtek Semiconductor",
      "category": "mobo_drivers",
      "roles": [
        "everyday",
        "office_business",
        "gamer",
        "streamer"
      ],
      "wingetId": null,
      "iconKey": "realtek",
      "versionHint": "NDIS / UAD",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.realtek.com/Download/List?cate_id=584",
      "description": "Official RTL8125/8111 2.5GbE/1GbE PCIe LAN & Realtek Audio controller packages.",
      "matchPatterns": [
        "realtek high definition audio",
        "realtek ethernet"
      ],
      "tags": [
        "lan",
        "audio",
        "network"
      ]
    },
    {
      "id": "corsair-icue",
      "name": "Corsair iCUE 5",
      "publisher": "Corsair Memory",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "Corsair.iCUE.5",
      "iconKey": "corsair",
      "versionHint": "v5 Modular",
      "supportsCustomPath": true,
      "interactiveInstall": true,
      "officialUrl": "https://www.corsair.com/us/en/s/icue",
      "description": "Modular RGB lighting, AIO pump curves & Corsair peripheral DPI/macro suite.",
      "matchPatterns": [
        "corsair icue"
      ],
      "tags": [
        "rgb",
        "corsair",
        "fans",
        "aio"
      ]
    },
    {
      "id": "lianli-lconnect3",
      "name": "Lian Li L-Connect 3 (Stable Release)",
      "publisher": "LIAN LI",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": null,
      "iconKey": "lianli",
      "versionHint": "Stable Build",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://lian-li.com/l-connect3/",
      "description": "Official stable L-Connect 3 controller for UNI FAN SL/TL LCD, HydroShift AIO & Strimer Plus.",
      "matchPatterns": [
        "l-connect 3",
        "l-connect3",
        "lian li"
      ],
      "tags": [
        "lianli",
        "fans",
        "rgb",
        "stable"
      ]
    },
    {
      "id": "openrgb",
      "name": "OpenRGB",
      "publisher": "Adam Honse (CalcProgrammer1)",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "developer"
      ],
      "wingetId": "CalcProgrammer1.OpenRGB",
      "iconKey": "openrgb",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://openrgb.org/",
      "description": "Zero-bloat open-source unified RGB sync for motherboards, RAM, GPUs & fans without background services.",
      "matchPatterns": [
        "openrgb"
      ],
      "tags": [
        "rgb",
        "lightweight",
        "open-source"
      ]
    },
    {
      "id": "gigabyte-gcc",
      "name": "Gigabyte Control Center (GCC)",
      "publisher": "GIGABYTE",
      "category": "peripheral_drivers",
      "roles": [
        "gamer"
      ],
      "wingetId": null,
      "iconKey": "gigabyte",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.gigabyte.com/Consumer/Software/GIGABYTE-Control-Center/global/",
      "description": "Unified GIGABYTE / AORUS utility for RGB Fusion, fan curves, BIOS & GPU LCD firmware.",
      "matchPatterns": [
        "gigabyte control center",
        "gcc",
        "rgb fusion"
      ],
      "tags": [
        "gigabyte",
        "aorus",
        "rgb",
        "motherboard"
      ]
    },
    {
      "id": "logitech-ghub",
      "name": "Logitech G HUB",
      "publisher": "Logitech",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "streamer",
        "office_business"
      ],
      "wingetId": "Logitech.GHUB",
      "iconKey": "logitech",
      "versionHint": "Stable",
      "supportsCustomPath": false,
      "interactiveInstall": true,
      "officialUrl": "https://www.logitechg.com/en-us/innovation/g-hub.html",
      "description": "LIGHTSPEED 8KHz polling, onboard memory profiles & Blue VO!CE mic EQ tuning.",
      "matchPatterns": [
        "logitech g hub"
      ],
      "tags": [
        "mouse",
        "keyboard",
        "headset",
        "mic"
      ]
    },
    {
      "id": "razer-synapse",
      "name": "Razer Synapse",
      "publisher": "Razer Inc.",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "RazerInc.RazerInstaller",
      "iconKey": "razer",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "interactiveInstall": true,
      "officialUrl": "https://www.razer.com/synapse-4",
      "description": "Razer Chroma lighting, HyperPolling dongle calibration & macro profiles.",
      "matchPatterns": [
        "razer synapse",
        "razer central"
      ],
      "tags": [
        "mouse",
        "razer",
        "chroma"
      ]
    },
    {
      "id": "steelseries-gg",
      "name": "SteelSeries GG",
      "publisher": "SteelSeries",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "SteelSeries.GG",
      "iconKey": "steelseries",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://steelseries.com/gg",
      "description": "Sonar parametric game EQ, Rapid Trigger Apex Pro firmware & Moments capture.",
      "matchPatterns": [
        "steelseries gg"
      ],
      "tags": [
        "audio",
        "keyboard",
        "eq"
      ]
    },
    {
      "id": "wooting-wootility",
      "name": "Wooting Wootility",
      "publisher": "Wooting",
      "category": "peripheral_drivers",
      "roles": [
        "gamer"
      ],
      "wingetId": "Wooting.Wootility",
      "iconKey": "wooting",
      "versionHint": "Desktop",
      "supportsCustomPath": true,
      "officialUrl": "https://wooting.io/wootility",
      "description": "Rapid Trigger actuation, Tachyon Mode & SOCD/DKS profile flasher for Wooting keyboards.",
      "matchPatterns": [
        "wootility",
        "wooting"
      ],
      "tags": [
        "keyboard",
        "rapid-trigger",
        "esports"
      ]
    },
    {
      "id": "librewolf",
      "name": "LibreWolf",
      "publisher": "LibreWolf Community",
      "category": "browsers",
      "roles": [
        "everyday",
        "developer"
      ],
      "wingetId": "LibreWolf.LibreWolf",
      "iconKey": "librewolf",
      "versionHint": "Release",
      "supportsCustomPath": true,
      "officialUrl": "https://librewolf.net/",
      "description": "Hardened privacy-focused Firefox fork with uBlock Origin and zero telemetry out of the box.",
      "matchPatterns": [
        "librewolf"
      ],
      "tags": [
        "browser",
        "privacy",
        "firefox",
        "security",
        "open-source"
      ]
    },
    {
      "id": "zen-browser",
      "name": "Zen Browser",
      "publisher": "Zen Team",
      "category": "browsers",
      "roles": [
        "everyday",
        "office_business",
        "editor_designer",
        "developer"
      ],
      "wingetId": "Zen-Team.Zen-Browser",
      "iconKey": "zenbrowser",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://zen-browser.app/",
      "description": "Modern vertical-tabs workspace browser built on Gecko with split views and crisp focus mode.",
      "matchPatterns": [
        "zen browser"
      ],
      "tags": [
        "browser",
        "workspace",
        "vertical tabs",
        "productivity"
      ]
    },
    {
      "id": "sumatrapdf",
      "name": "SumatraPDF",
      "publisher": "Krzysztof Kowalczyk",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business",
        "developer"
      ],
      "wingetId": "SumatraPDF.SumatraPDF",
      "iconKey": "sumatrapdf",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.sumatrapdfreader.org/free-pdf-reader",
      "description": "Featherweight instant-open reader for PDF, EPUB, MOBI, CBZ & DjVu documents.",
      "matchPatterns": [
        "sumatrapdf"
      ],
      "tags": [
        "pdf",
        "ebook",
        "lightweight",
        "reader",
        "basic pc"
      ]
    },
    {
      "id": "keepassxc",
      "name": "KeePassXC",
      "publisher": "KeePassXC Team",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business",
        "developer"
      ],
      "wingetId": "KeePassXCTeam.KeePassXC",
      "iconKey": "keepassxc",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://keepassxc.org/download/",
      "description": "Offline open-source encrypted password vault with browser autofill & hardware key support.",
      "matchPatterns": [
        "keepassxc"
      ],
      "tags": [
        "password",
        "vault",
        "security",
        "offline",
        "open-source"
      ]
    },
    {
      "id": "1password",
      "name": "1Password",
      "publisher": "AgileBits Inc.",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business",
        "developer"
      ],
      "wingetId": "AgileBits.1Password",
      "iconKey": "onepassword",
      "versionHint": "Desktop",
      "supportsCustomPath": false,
      "officialUrl": "https://1password.com/downloads/windows",
      "description": "Team & personal password manager with passkeys, SSH agent & Watchtower breach alerts.",
      "matchPatterns": [
        "1password"
      ],
      "tags": [
        "password",
        "security",
        "passkey",
        "business",
        "vault"
      ]
    },
    {
      "id": "google-drive",
      "name": "Google Drive for Desktop",
      "publisher": "Google",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business",
        "editor_designer",
        "streamer"
      ],
      "wingetId": "Google.GoogleDrive",
      "iconKey": "googledrive",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "officialUrl": "https://www.google.com/drive/download/",
      "description": "Stream or mirror cloud files, Docs & shared drives directly inside Windows File Explorer.",
      "matchPatterns": [
        "google drive"
      ],
      "tags": [
        "cloud",
        "backup",
        "sync",
        "storage",
        "office"
      ]
    },
    {
      "id": "dropbox",
      "name": "Dropbox",
      "publisher": "Dropbox Inc.",
      "category": "office_business",
      "roles": [
        "everyday",
        "office_business",
        "editor_designer"
      ],
      "wingetId": "Dropbox.Dropbox",
      "iconKey": "dropbox",
      "versionHint": "Desktop",
      "supportsCustomPath": false,
      "officialUrl": "https://www.dropbox.com/install",
      "description": "Cross-device file sync, team sharing, version history & large client delivery folders.",
      "matchPatterns": [
        "dropbox"
      ],
      "tags": [
        "cloud",
        "sync",
        "backup",
        "business",
        "collaboration"
      ]
    },
    {
      "id": "anki",
      "name": "Anki",
      "publisher": "Ankitects",
      "category": "office_business",
      "roles": [
        "everyday",
        "developer"
      ],
      "wingetId": "Anki.Anki",
      "iconKey": "anki",
      "versionHint": "Qt6",
      "supportsCustomPath": true,
      "officialUrl": "https://apps.ankiweb.net/",
      "description": "Spaced-repetition flashcard studio for exams, languages, medical & technical learning.",
      "matchPatterns": [
        "anki"
      ],
      "tags": [
        "study",
        "education",
        "flashcards",
        "learning",
        "notes"
      ]
    },
    {
      "id": "calibre",
      "name": "Calibre",
      "publisher": "Kovid Goyal",
      "category": "office_business",
      "roles": [
        "everyday"
      ],
      "wingetId": "calibre.calibre",
      "iconKey": "calibre",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://calibre-ebook.com/download_windows",
      "description": "Complete e-book library manager, Kindle/Kobo sender & EPUB/PDF format converter.",
      "matchPatterns": [
        "calibre"
      ],
      "tags": [
        "ebook",
        "epub",
        "kindle",
        "library",
        "converter"
      ]
    },
    {
      "id": "zotero",
      "name": "Zotero",
      "publisher": "Corporation for Digital Scholarship",
      "category": "office_business",
      "roles": [
        "office_business",
        "everyday"
      ],
      "wingetId": "DigitalScholar.Zotero",
      "iconKey": "zotero",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.zotero.org/download/",
      "description": "Open-source research paper collector, PDF annotator & automatic citation generator.",
      "matchPatterns": [
        "zotero"
      ],
      "tags": [
        "research",
        "papers",
        "citations",
        "study",
        "academic"
      ]
    },
    {
      "id": "fluxer",
      "name": "Fluxer",
      "publisher": "Fluxer",
      "category": "communication",
      "roles": [
        "gamer",
        "streamer",
        "developer",
        "everyday"
      ],
      "wingetId": "Fluxer.Fluxer",
      "iconKey": "fluxer",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://fluxer.com/",
      "description": "Modern community chat, voice rooms & screen-sharing desktop client built for fast gaming & creator groups.",
      "matchPatterns": [
        "fluxer"
      ],
      "tags": [
        "fluxer",
        "chat",
        "voice",
        "community",
        "discord alternative",
        "gaming",
        "streamer"
      ]
    },
    {
      "id": "telegram-desktop",
      "name": "Telegram Desktop",
      "publisher": "Telegram FZ-LLC",
      "category": "communication",
      "roles": [
        "everyday",
        "office_business",
        "developer",
        "gamer"
      ],
      "wingetId": "Telegram.TelegramDesktop",
      "iconKey": "telegram",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://desktop.telegram.org/",
      "description": "Fast cloud-synced messaging, channels, large file transfers & voice chats.",
      "matchPatterns": [
        "telegram desktop",
        "telegram"
      ],
      "tags": [
        "chat",
        "messaging",
        "channels",
        "files",
        "basic pc"
      ]
    },
    {
      "id": "signal-desktop",
      "name": "Signal Desktop",
      "publisher": "Signal Messenger",
      "category": "communication",
      "roles": [
        "everyday",
        "office_business",
        "developer"
      ],
      "wingetId": "OpenWhisperSystems.Signal",
      "iconKey": "signal",
      "versionHint": "Stable",
      "supportsCustomPath": false,
      "officialUrl": "https://signal.org/download/",
      "description": "End-to-end encrypted private messaging, group calls & disappearing messages.",
      "matchPatterns": [
        "signal"
      ],
      "tags": [
        "privacy",
        "encrypted",
        "chat",
        "messaging",
        "security"
      ]
    },
    {
      "id": "teamspeak",
      "name": "TeamSpeak Client",
      "publisher": "TeamSpeak Systems",
      "category": "communication",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "TeamSpeakSystems.TeamSpeakClient",
      "iconKey": "teamspeak",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "officialUrl": "https://www.teamspeak.com/en/downloads/",
      "description": "Ultra-low-latency crystal-clear voice server client for esports squads & clans.",
      "matchPatterns": [
        "teamspeak"
      ],
      "tags": [
        "voice",
        "esports",
        "clans",
        "gaming",
        "low-latency"
      ]
    },
    {
      "id": "anydesk",
      "name": "AnyDesk",
      "publisher": "AnyDesk Software GmbH",
      "category": "communication",
      "roles": [
        "office_business",
        "developer",
        "everyday"
      ],
      "wingetId": "AnyDeskSoftwareGmbH.AnyDesk",
      "iconKey": "anydesk",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://anydesk.com/en/downloads/windows",
      "description": "Low-latency remote desktop access & IT support tool for quick troubleshooting.",
      "matchPatterns": [
        "anydesk"
      ],
      "tags": [
        "remote desktop",
        "support",
        "it",
        "business"
      ]
    },
    {
      "id": "streamlabs-desktop",
      "name": "Streamlabs Desktop",
      "publisher": "Streamlabs (Logitech)",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "gamer",
        "editor_designer"
      ],
      "wingetId": "Streamlabs.Streamlabs",
      "iconKey": "streamlabs",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://streamlabs.com/streamlabs-live-streaming-software",
      "description": "All-in-one live streaming studio with built-in alerts, overlays, multi-streaming & cloud scenes.",
      "matchPatterns": [
        "streamlabs",
        "streamlabs desktop",
        "streamlabs obs"
      ],
      "tags": [
        "streamlabs",
        "slobs",
        "obs",
        "streaming",
        "twitch",
        "youtube",
        "kick",
        "alerts",
        "overlays"
      ]
    },
    {
      "id": "meld-studio",
      "name": "Meld Studio",
      "publisher": "Meld Studio Inc.",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "gamer"
      ],
      "wingetId": "MeldStudio.MeldStudio",
      "iconKey": "meldstudio",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://meldstudio.co/",
      "description": "Next-gen GPU-accelerated multi-track streaming software built for Twitch, YouTube & Kick.",
      "matchPatterns": [
        "meld studio"
      ],
      "tags": [
        "streaming",
        "obs alternative",
        "multi-stream",
        "twitch",
        "kick",
        "creator"
      ]
    },
    {
      "id": "xsplit-broadcaster",
      "name": "XSplit Broadcaster",
      "publisher": "SplitmediaLabs",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "office_business"
      ],
      "wingetId": "XSplit.Broadcaster",
      "iconKey": "xsplit",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "officialUrl": "https://www.xsplit.com/broadcaster",
      "description": "Live video mixing, webinar production & presentation-ready streaming studio.",
      "matchPatterns": [
        "xsplit broadcaster",
        "xsplit"
      ],
      "tags": [
        "streaming",
        "broadcast",
        "webinar",
        "studio",
        "creator"
      ]
    },
    {
      "id": "prism-live-studio",
      "name": "PRISM Live Studio",
      "publisher": "NAVER Corp.",
      "category": "streaming_creator",
      "roles": [
        "streamer"
      ],
      "wingetId": null,
      "iconKey": "prismlive",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://prismlive.com/en_us/",
      "description": "Multi-platform live streaming studio with built-in beauty filters, stickers & chat overlay widgets.",
      "matchPatterns": [
        "prism live studio"
      ],
      "tags": [
        "streaming",
        "multi-stream",
        "creator",
        "obs alternative"
      ]
    },
    {
      "id": "elgato-stream-deck",
      "name": "Elgato Stream Deck",
      "publisher": "Elgato (Corsair)",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "editor_designer",
        "developer",
        "gamer"
      ],
      "wingetId": "Elgato.StreamDeck",
      "iconKey": "elgato",
      "versionHint": "Stable",
      "supportsCustomPath": false,
      "officialUrl": "https://www.elgato.com/us/en/s/downloads",
      "description": "Macro keypad controller, OBS scene switcher, marketplace plugins & creator workflow hub.",
      "matchPatterns": [
        "elgato stream deck",
        "stream deck"
      ],
      "tags": [
        "elgato",
        "stream deck",
        "obs addon",
        "macros",
        "plugins",
        "streamer"
      ]
    },
    {
      "id": "elgato-wave-link",
      "name": "Elgato Wave Link",
      "publisher": "Elgato (Corsair)",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "editor_designer",
        "gamer"
      ],
      "wingetId": "Elgato.WaveLink",
      "iconKey": "elgato",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "officialUrl": "https://www.elgato.com/us/en/s/downloads",
      "description": "Digital audio mixer with separate Stream/Monitor mixes & real-time VST plugin support.",
      "matchPatterns": [
        "elgato wave link",
        "wave link"
      ],
      "tags": [
        "elgato",
        "audio mixer",
        "vst",
        "mic",
        "streamer",
        "addon"
      ]
    },
    {
      "id": "elgato-camera-hub",
      "name": "Elgato Camera Hub",
      "publisher": "Elgato (Corsair)",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "office_business"
      ],
      "wingetId": "Elgato.CameraHub",
      "iconKey": "elgato",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "officialUrl": "https://www.elgato.com/us/en/s/downloads",
      "description": "DSLR/Facecam shutter, ISO, white balance & AI background blur controller for OBS/Zoom.",
      "matchPatterns": [
        "elgato camera hub",
        "camera hub"
      ],
      "tags": [
        "elgato",
        "webcam",
        "facecam",
        "camera",
        "streamer",
        "addon"
      ]
    },
    {
      "id": "elgato-control-center",
      "name": "Elgato Control Center",
      "publisher": "Elgato (Corsair)",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "editor_designer"
      ],
      "wingetId": "Elgato.ControlCenter",
      "iconKey": "elgato",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "officialUrl": "https://www.elgato.com/us/en/s/downloads",
      "description": "Wi-Fi lighting controller for Elgato Key Light brightness and color temperature scenes.",
      "matchPatterns": [
        "elgato control center"
      ],
      "tags": [
        "elgato",
        "key light",
        "lighting",
        "studio",
        "streamer"
      ]
    },
    {
      "id": "nvidia-broadcast",
      "name": "NVIDIA Broadcast",
      "publisher": "NVIDIA Corporation",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "office_business",
        "gamer"
      ],
      "wingetId": "Nvidia.Broadcast",
      "iconKey": "nvidia",
      "versionHint": "RTX AI",
      "supportsCustomPath": false,
      "interactiveInstall": true,
      "officialUrl": "https://www.nvidia.com/en-us/geforce/broadcasting/broadcast-app/",
      "description": "RTX AI mic noise removal, echo cancellation, eye contact & virtual green screen for streams.",
      "matchPatterns": [
        "nvidia broadcast"
      ],
      "tags": [
        "nvidia",
        "ai",
        "mic",
        "noise removal",
        "green screen",
        "obs addon",
        "streamer"
      ]
    },
    {
      "id": "streamer-bot",
      "name": "Streamer.bot",
      "publisher": "Streamer.bot",
      "category": "streaming_creator",
      "roles": [
        "streamer"
      ],
      "wingetId": "streamerbot.streamerbot",
      "iconKey": "streamerbot",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://streamer.bot/",
      "description": "Powerful local stream automation bot connecting OBS, Twitch, YouTube, Kick & alerts.",
      "matchPatterns": [
        "streamer.bot",
        "streamerbot"
      ],
      "tags": [
        "obs addon",
        "bot",
        "automation",
        "twitch",
        "youtube",
        "alerts",
        "streamer"
      ]
    },
    {
      "id": "chatterino",
      "name": "Chatterino",
      "publisher": "Chatterino Team",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "gamer"
      ],
      "wingetId": "ChatterinoTeam.Chatterino",
      "iconKey": "chatterino",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://chatterino.com/",
      "description": "Lightweight tabbed Twitch chat client with moderation tools & emote support.",
      "matchPatterns": [
        "chatterino"
      ],
      "tags": [
        "twitch",
        "chat",
        "moderation",
        "streamer",
        "addon"
      ]
    },
    {
      "id": "voicemeeter-potato",
      "name": "Voicemeeter Potato",
      "publisher": "VB-Audio Software",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "editor_designer"
      ],
      "wingetId": "VB-Audio.Voicemeeter.Potato",
      "iconKey": "voicemeeter",
      "versionHint": "Virtual Mixer",
      "supportsCustomPath": false,
      "officialUrl": "https://vb-audio.com/Voicemeeter/potato.htm",
      "description": "Multi-bus virtual audio mixing console to route Discord, game, music & mic separately to OBS.",
      "matchPatterns": [
        "voicemeeter"
      ],
      "tags": [
        "audio mixer",
        "routing",
        "obs addon",
        "mic",
        "streamer",
        "virtual cable"
      ]
    },
    {
      "id": "vb-cable",
      "name": "VB-Audio Virtual Cable",
      "publisher": "VB-Audio Software",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "editor_designer"
      ],
      "wingetId": null,
      "iconKey": "voicemeeter",
      "versionHint": "Official Driver",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://vb-audio.com/Cable/",
      "description": "Clean virtual audio cable driver for splitting browser, Spotify & voice apps inside OBS.",
      "matchPatterns": [
        "vb-audio virtual cable",
        "vb-cable"
      ],
      "tags": [
        "audio",
        "virtual cable",
        "routing",
        "obs addon",
        "streamer"
      ]
    },
    {
      "id": "equalizer-apo",
      "name": "Equalizer APO",
      "publisher": "Jonas Thedering",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "gamer",
        "everyday"
      ],
      "wingetId": null,
      "iconKey": "equalizerapo",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://sourceforge.net/projects/equalizerapo/",
      "description": "System-wide parametric EQ & VST host for headset tuning, mic compression & RNNoise.",
      "matchPatterns": [
        "equalizer apo"
      ],
      "tags": [
        "eq",
        "audio",
        "mic",
        "headset",
        "vst",
        "streamer",
        "addon"
      ]
    },
    {
      "id": "soundswitch",
      "name": "SoundSwitch",
      "publisher": "Antoine Aflalo",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "gamer",
        "office_business"
      ],
      "wingetId": "AntoineAflalo.SoundSwitch",
      "iconKey": "soundswitch",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://soundswitch.aaflalo.me/",
      "description": "Hotkey switcher to jump instantly between speakers, headset & studio mic profiles.",
      "matchPatterns": [
        "soundswitch"
      ],
      "tags": [
        "audio",
        "hotkey",
        "headset",
        "speakers",
        "streamer",
        "utility"
      ]
    },
    {
      "id": "eartrumpet",
      "name": "EarTrumpet",
      "publisher": "File-New-Project",
      "category": "streaming_creator",
      "roles": [
        "everyday",
        "gamer",
        "streamer"
      ],
      "wingetId": "File-New-Project.EarTrumpet",
      "iconKey": "eartrumpet",
      "versionHint": "Stable",
      "supportsCustomPath": false,
      "officialUrl": "https://eartrumpet.app/",
      "description": "Per-app Windows taskbar volume mixer with instant output-device dragging.",
      "matchPatterns": [
        "eartrumpet"
      ],
      "tags": [
        "volume",
        "mixer",
        "audio",
        "windows",
        "streamer"
      ]
    },
    {
      "id": "rode-central",
      "name": "RØDE Central",
      "publisher": "RØDE Microphones",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "editor_designer"
      ],
      "wingetId": "RODE.RODECentral",
      "iconKey": "rode",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "officialUrl": "https://rode.com/en/software/rode-central",
      "description": "Firmware, onboard APHEX processing & gain staging suite for PodMic USB, NT-USB+ & Wireless PRO.",
      "matchPatterns": [
        "rode central",
        "røde central"
      ],
      "tags": [
        "mic",
        "microphone",
        "podcast",
        "audio",
        "streamer",
        "peripheral"
      ]
    },
    {
      "id": "reaper-daw",
      "name": "REAPER DAW",
      "publisher": "Cockos Inc.",
      "category": "streaming_creator",
      "roles": [
        "streamer",
        "editor_designer"
      ],
      "wingetId": "Cockos.REAPER",
      "iconKey": "reaper",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.reaper.fm/download.php",
      "description": "Ultra-efficient pro digital audio workstation for podcast mastering, voice chains & VST mixing.",
      "matchPatterns": [
        "reaper"
      ],
      "tags": [
        "daw",
        "audio",
        "podcast",
        "mixing",
        "vst",
        "creator"
      ]
    },
    {
      "id": "medal-tv",
      "name": "Medal.tv",
      "publisher": "Medal B.V.",
      "category": "streaming_creator",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "MedalB.V.Medal",
      "iconKey": "medal",
      "versionHint": "Desktop",
      "supportsCustomPath": true,
      "officialUrl": "https://medal.tv/",
      "description": "Instant gaming clip recorder with hotkey highlights, editor & shareable cloud links.",
      "matchPatterns": [
        "medal"
      ],
      "tags": [
        "clips",
        "recording",
        "highlights",
        "gaming",
        "streamer"
      ]
    },
    {
      "id": "aimp",
      "name": "AIMP",
      "publisher": "AIMP DevTeam",
      "category": "media_players",
      "roles": [
        "everyday"
      ],
      "wingetId": "AIMP.AIMP",
      "iconKey": "aimp",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.aimp.ru/",
      "description": "Lightweight lossless audio player with 18-band EQ, tag editor & playlist tabs.",
      "matchPatterns": [
        "aimp"
      ],
      "tags": [
        "music",
        "audio",
        "flac",
        "eq",
        "lightweight"
      ]
    },
    {
      "id": "stremio",
      "name": "Stremio",
      "publisher": "Smart Code",
      "category": "media_players",
      "roles": [
        "everyday"
      ],
      "wingetId": "Stremio.Stremio",
      "iconKey": "stremio",
      "versionHint": "Desktop",
      "supportsCustomPath": true,
      "officialUrl": "https://www.stremio.com/downloads",
      "description": "Modern unified media center for organizing movies, series, podcasts & addons in 4K.",
      "matchPatterns": [
        "stremio"
      ],
      "tags": [
        "video",
        "media center",
        "streaming",
        "movies"
      ]
    },
    {
      "id": "plex-desktop",
      "name": "Plex Desktop",
      "publisher": "Plex Inc.",
      "category": "media_players",
      "roles": [
        "everyday"
      ],
      "wingetId": "Plex.Plex",
      "iconKey": "plex",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.plex.tv/media-server-downloads/#plex-app",
      "description": "Native desktop client for personal Plex media servers with direct-play HDR codecs.",
      "matchPatterns": [
        "plex"
      ],
      "tags": [
        "media center",
        "movies",
        "hdr",
        "server"
      ]
    },
    {
      "id": "jellyfin-server",
      "name": "Jellyfin Server",
      "publisher": "Jellyfin Project",
      "category": "media_players",
      "roles": [
        "everyday",
        "developer"
      ],
      "wingetId": "Jellyfin.Server",
      "iconKey": "jellyfin",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://jellyfin.org/downloads/windows/",
      "description": "100% free self-hosted home media server with zero subscriptions or telemetry.",
      "matchPatterns": [
        "jellyfin"
      ],
      "tags": [
        "media server",
        "self-hosted",
        "open-source",
        "video"
      ]
    },
    {
      "id": "capcut",
      "name": "CapCut Desktop",
      "publisher": "ByteDance",
      "category": "creative_design",
      "roles": [
        "editor_designer",
        "streamer",
        "everyday"
      ],
      "wingetId": "ByteDance.CapCut",
      "iconKey": "capcut",
      "versionHint": "Desktop",
      "supportsCustomPath": true,
      "officialUrl": "https://www.capcut.com/tools/desktop-video-editor",
      "description": "Fast timeline video editor for Shorts, Reels & TikTok clips with auto-captions.",
      "matchPatterns": [
        "capcut"
      ],
      "tags": [
        "video editor",
        "shorts",
        "reels",
        "tiktok",
        "captions",
        "creator"
      ]
    },
    {
      "id": "canva",
      "name": "Canva Desktop",
      "publisher": "Canva Pty Ltd",
      "category": "creative_design",
      "roles": [
        "office_business",
        "editor_designer",
        "streamer",
        "everyday"
      ],
      "wingetId": "Canva.Canva",
      "iconKey": "canva",
      "versionHint": "Desktop",
      "supportsCustomPath": false,
      "officialUrl": "https://www.canva.com/download/windows/",
      "description": "Drag-and-drop graphic studio for YouTube thumbnails, slide decks, banners & social posts.",
      "matchPatterns": [
        "canva"
      ],
      "tags": [
        "design",
        "thumbnails",
        "presentations",
        "social",
        "business"
      ]
    },
    {
      "id": "paintnet",
      "name": "Paint.NET",
      "publisher": "dotPDN LLC",
      "category": "creative_design",
      "roles": [
        "everyday",
        "editor_designer",
        "developer"
      ],
      "wingetId": "dotPDN.PaintDotNet",
      "iconKey": "paintnet",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.getpaint.net/download.html",
      "description": "Fast, clean layered raster image editor with huge community plugin library.",
      "matchPatterns": [
        "paint.net"
      ],
      "tags": [
        "photo",
        "image",
        "editor",
        "lightweight",
        "layers"
      ]
    },
    {
      "id": "darktable",
      "name": "darktable",
      "publisher": "darktable Team",
      "category": "creative_design",
      "roles": [
        "editor_designer"
      ],
      "wingetId": "darktable.darktable",
      "iconKey": "darktable",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.darktable.org/install/",
      "description": "Open-source Lightroom alternative for non-destructive RAW photography color grading.",
      "matchPatterns": [
        "darktable"
      ],
      "tags": [
        "raw",
        "photography",
        "lightroom",
        "color grading",
        "open-source"
      ]
    },
    {
      "id": "github-desktop",
      "name": "GitHub Desktop",
      "publisher": "GitHub Inc.",
      "category": "developer_tools",
      "roles": [
        "developer",
        "editor_designer"
      ],
      "wingetId": "GitHub.GitHubDesktop",
      "iconKey": "github",
      "versionHint": "Stable",
      "supportsCustomPath": false,
      "officialUrl": "https://desktop.github.com/",
      "description": "Visual Git commit, diff, branch & pull-request desktop client integrated with GitHub.",
      "matchPatterns": [
        "github desktop"
      ],
      "tags": [
        "git",
        "github",
        "version-control",
        "coder"
      ]
    },
    {
      "id": "jetbrains-toolbox",
      "name": "JetBrains Toolbox",
      "publisher": "JetBrains",
      "category": "developer_tools",
      "roles": [
        "developer"
      ],
      "wingetId": "JetBrains.Toolbox",
      "iconKey": "jetbrains",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "officialUrl": "https://www.jetbrains.com/toolbox-app/",
      "description": "Single updater & launcher for IntelliJ IDEA, WebStorm, PyCharm, Rider & CLion.",
      "matchPatterns": [
        "jetbrains toolbox"
      ],
      "tags": [
        "ide",
        "intellij",
        "pycharm",
        "webstorm",
        "coder"
      ]
    },
    {
      "id": "sublime-text-4",
      "name": "Sublime Text 4",
      "publisher": "Sublime HQ",
      "category": "developer_tools",
      "roles": [
        "developer",
        "office_business"
      ],
      "wingetId": "SublimeHQ.SublimeText.4",
      "iconKey": "sublime",
      "versionHint": "Build 4",
      "supportsCustomPath": true,
      "officialUrl": "https://www.sublimetext.com/download",
      "description": "Blazing-fast multi-cursor text & code editor with instant large-project search.",
      "matchPatterns": [
        "sublime text"
      ],
      "tags": [
        "editor",
        "code",
        "fast",
        "coder"
      ]
    },
    {
      "id": "bruno",
      "name": "Bruno API Client",
      "publisher": "Bruno",
      "category": "developer_tools",
      "roles": [
        "developer"
      ],
      "wingetId": "Bruno.Bruno",
      "iconKey": "bruno",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://www.usebruno.com/downloads",
      "description": "Offline, Git-friendly open-source REST & GraphQL API client without cloud lock-in.",
      "matchPatterns": [
        "bruno"
      ],
      "tags": [
        "api",
        "rest",
        "graphql",
        "postman alternative",
        "open-source"
      ]
    },
    {
      "id": "dbeaver-community",
      "name": "DBeaver Community",
      "publisher": "DBeaver Corp",
      "category": "developer_tools",
      "roles": [
        "developer"
      ],
      "wingetId": "DBeaver.DBeaver.Community",
      "iconKey": "dbeaver",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://dbeaver.io/download/",
      "description": "Universal SQL database GUI supporting PostgreSQL, MySQL, SQLite, SQL Server & DuckDB.",
      "matchPatterns": [
        "dbeaver"
      ],
      "tags": [
        "sql",
        "database",
        "postgres",
        "mysql",
        "sqlite",
        "coder"
      ]
    },
    {
      "id": "winscp",
      "name": "WinSCP",
      "publisher": "Martin Prikryl",
      "category": "developer_tools",
      "roles": [
        "developer",
        "office_business"
      ],
      "wingetId": "WinSCP.WinSCP",
      "iconKey": "winscp",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://winscp.net/eng/download.php",
      "description": "Secure SFTP, SCP, FTP & Amazon S3 file manager for Windows servers and homelabs.",
      "matchPatterns": [
        "winscp"
      ],
      "tags": [
        "sftp",
        "ftp",
        "ssh",
        "server",
        "sysadmin"
      ]
    },
    {
      "id": "filezilla",
      "name": "FileZilla Client",
      "publisher": "Tim Kosse",
      "category": "developer_tools",
      "roles": [
        "developer",
        "office_business"
      ],
      "wingetId": null,
      "iconKey": "filezilla",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://filezilla-project.org/download.php?type=client",
      "description": "Classic cross-platform FTP/SFTP/FTPS client for web hosting and server transfers.",
      "matchPatterns": [
        "filezilla"
      ],
      "tags": [
        "ftp",
        "sftp",
        "web",
        "server"
      ]
    },
    {
      "id": "wireshark",
      "name": "Wireshark",
      "publisher": "Wireshark Foundation",
      "category": "developer_tools",
      "roles": [
        "developer"
      ],
      "wingetId": "WiresharkFoundation.Wireshark",
      "iconKey": "wireshark",
      "versionHint": "64-bit",
      "supportsCustomPath": true,
      "officialUrl": "https://www.wireshark.org/download.html",
      "description": "Deep network packet analyzer for latency debugging, firewall audits & protocol inspection.",
      "matchPatterns": [
        "wireshark"
      ],
      "tags": [
        "network",
        "packets",
        "security",
        "sysadmin",
        "debug"
      ]
    },
    {
      "id": "gog-galaxy",
      "name": "GOG GALAXY",
      "publisher": "GOG.com",
      "category": "gaming_tools",
      "roles": [
        "gamer"
      ],
      "wingetId": "GOG.Galaxy",
      "iconKey": "gog",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "officialUrl": "https://www.gog.com/galaxy",
      "description": "DRM-free PC storefront and unified library hub with optional cloud saves & achievements.",
      "matchPatterns": [
        "gog galaxy"
      ],
      "tags": [
        "launcher",
        "drm-free",
        "games",
        "gog"
      ]
    },
    {
      "id": "heroic-games-launcher",
      "name": "Heroic Games Launcher",
      "publisher": "Heroic Team",
      "category": "gaming_tools",
      "roles": [
        "gamer"
      ],
      "wingetId": "HeroicGamesLauncher.HeroicGamesLauncher",
      "iconKey": "heroic",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://heroicgameslauncher.com/",
      "description": "Lightweight open-source launcher for Epic Games, GOG & Amazon Prime Gaming libraries.",
      "matchPatterns": [
        "heroic"
      ],
      "tags": [
        "launcher",
        "epic",
        "gog",
        "lightweight",
        "open-source"
      ]
    },
    {
      "id": "nexus-vortex",
      "name": "Vortex Mod Manager",
      "publisher": "Nexus Mods",
      "category": "gaming_tools",
      "roles": [
        "gamer"
      ],
      "wingetId": "NexusMods.Vortex",
      "iconKey": "vortex",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "officialUrl": "https://www.nexusmods.com/about/vortex/",
      "description": "Automated load-order and mod manager for Skyrim, Cyberpunk 2077, Fallout & Starfield.",
      "matchPatterns": [
        "vortex"
      ],
      "tags": [
        "mods",
        "nexus",
        "gaming",
        "skyrim",
        "cyberpunk"
      ]
    },
    {
      "id": "prism-launcher",
      "name": "Prism Launcher",
      "publisher": "Prism Launcher Team",
      "category": "gaming_tools",
      "roles": [
        "gamer"
      ],
      "wingetId": "PrismLauncher.PrismLauncher",
      "iconKey": "prismlauncher",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://prismlauncher.org/download/windows/",
      "description": "Clean open-source Minecraft launcher with isolated instances, Modrinth & CurseForge modpacks.",
      "matchPatterns": [
        "prism launcher"
      ],
      "tags": [
        "minecraft",
        "mods",
        "launcher",
        "gaming"
      ]
    },
    {
      "id": "modrinth-app",
      "name": "Modrinth App",
      "publisher": "Modrinth",
      "category": "gaming_tools",
      "roles": [
        "gamer"
      ],
      "wingetId": "Modrinth.ModrinthApp",
      "iconKey": "modrinth",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://modrinth.com/app",
      "description": "Fast, modern open-source modpack & shader launcher for Minecraft.",
      "matchPatterns": [
        "modrinth"
      ],
      "tags": [
        "minecraft",
        "mods",
        "shaders",
        "launcher"
      ]
    },
    {
      "id": "parsec",
      "name": "Parsec",
      "publisher": "Parsec Cloud (Unity)",
      "category": "gaming_tools",
      "roles": [
        "gamer",
        "editor_designer",
        "office_business"
      ],
      "wingetId": "Parsec.Parsec",
      "iconKey": "parsec",
      "versionHint": "Low-Latency",
      "supportsCustomPath": false,
      "officialUrl": "https://parsec.app/downloads",
      "description": "Ultra-low-latency 60+ FPS remote gaming, couch co-op & color-accurate remote workstation.",
      "matchPatterns": [
        "parsec"
      ],
      "tags": [
        "remote",
        "streaming",
        "co-op",
        "gaming",
        "low-latency"
      ]
    },
    {
      "id": "moonlight",
      "name": "Moonlight Game Streaming",
      "publisher": "Moonlight Project",
      "category": "gaming_tools",
      "roles": [
        "gamer"
      ],
      "wingetId": "MoonlightGameStreamingProject.Moonlight",
      "iconKey": "moonlight",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://moonlight-stream.org/",
      "description": "Open-source HDR 4K/120Hz remote game streaming client paired with Sunshine.",
      "matchPatterns": [
        "moonlight"
      ],
      "tags": [
        "streaming",
        "remote play",
        "hdr",
        "gaming",
        "open-source"
      ]
    },
    {
      "id": "sunshine",
      "name": "Sunshine Host",
      "publisher": "LizardByte",
      "category": "gaming_tools",
      "roles": [
        "gamer",
        "developer"
      ],
      "wingetId": "LizardByte.Sunshine",
      "iconKey": "sunshine",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://app.lizardbyte.dev/Sunshine/",
      "description": "Self-hosted low-latency AV1/HEVC game stream host for Moonlight clients across LAN/WAN.",
      "matchPatterns": [
        "sunshine"
      ],
      "tags": [
        "streaming",
        "host",
        "moonlight",
        "remote play",
        "open-source"
      ]
    },
    {
      "id": "wiztree",
      "name": "WizTree",
      "publisher": "Antibody Software",
      "category": "tools",
      "roles": [
        "everyday",
        "office_business",
        "gamer",
        "developer",
        "editor_designer"
      ],
      "wingetId": "AntibodySoftware.WizTree",
      "iconKey": "wiztree",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://diskanalyzer.com/download",
      "description": "Ultra-fast MFT-powered disk space treemap analyzer scanning multi-TB drives in seconds.",
      "matchPatterns": [
        "wiztree"
      ],
      "tags": [
        "disk",
        "storage",
        "space",
        "cleanup",
        "utility"
      ]
    },
    {
      "id": "windirstat",
      "name": "WinDirStat",
      "publisher": "WinDirStat Team",
      "category": "tools",
      "roles": [
        "everyday",
        "developer"
      ],
      "wingetId": "WinDirStat.WinDirStat",
      "iconKey": "windirstat",
      "versionHint": "v2 Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://windirstat.net/",
      "description": "Classic open-source visual disk usage & folder size explorer.",
      "matchPatterns": [
        "windirstat"
      ],
      "tags": [
        "disk",
        "storage",
        "open-source",
        "utility"
      ]
    },
    {
      "id": "gpu-z",
      "name": "TechPowerUp GPU-Z",
      "publisher": "TechPowerUp",
      "category": "tools",
      "roles": [
        "gamer",
        "developer",
        "editor_designer"
      ],
      "wingetId": "TechPowerUp.GPU-Z",
      "iconKey": "gpuz",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://www.techpowerup.com/gpuz/",
      "description": "Detailed GPU specs, PCIe link width/gen, ReBAR status, VRAM sensors & BIOS info.",
      "matchPatterns": [
        "gpu-z"
      ],
      "tags": [
        "gpu",
        "sensors",
        "rebar",
        "pcie",
        "diagnostics"
      ]
    },
    {
      "id": "crystaldiskmark",
      "name": "CrystalDiskMark",
      "publisher": "hiyohiyo",
      "category": "tools",
      "roles": [
        "gamer",
        "developer",
        "editor_designer"
      ],
      "wingetId": "CrystalDewWorld.CrystalDiskMark",
      "iconKey": "crystaldisk",
      "versionHint": "Standard",
      "supportsCustomPath": true,
      "officialUrl": "https://crystalmark.info/en/software/crystaldiskmark/",
      "description": "Trusted sequential & random 4K NVMe/SSD read/write speed benchmark utility.",
      "matchPatterns": [
        "crystaldiskmark"
      ],
      "tags": [
        "ssd",
        "nvme",
        "benchmark",
        "storage",
        "speed"
      ]
    },
    {
      "id": "rufus",
      "name": "Rufus",
      "publisher": "Pete Batard",
      "category": "tools",
      "roles": [
        "everyday",
        "developer",
        "office_business"
      ],
      "wingetId": "Rufus.Rufus",
      "iconKey": "rufus",
      "versionHint": "Portable / Clean",
      "supportsCustomPath": true,
      "officialUrl": "https://rufus.ie/en/",
      "description": "Fastest tool to flash bootable Windows 11 & Linux USB installation drives.",
      "matchPatterns": [
        "rufus"
      ],
      "tags": [
        "usb",
        "iso",
        "bootable",
        "windows",
        "linux"
      ]
    },
    {
      "id": "ventoy",
      "name": "Ventoy",
      "publisher": "Ventoy",
      "category": "tools",
      "roles": [
        "developer",
        "office_business"
      ],
      "wingetId": "Ventoy.Ventoy",
      "iconKey": "ventoy",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://www.ventoy.net/en/download.html",
      "description": "Create a single multi-boot USB stick — just drag and drop Windows/Linux ISO files onto it.",
      "matchPatterns": [
        "ventoy"
      ],
      "tags": [
        "usb",
        "iso",
        "multiboot",
        "sysadmin",
        "utility"
      ]
    },
    {
      "id": "localsend",
      "name": "LocalSend",
      "publisher": "Tien Do Nam",
      "category": "tools",
      "roles": [
        "everyday",
        "office_business",
        "editor_designer",
        "streamer",
        "developer"
      ],
      "wingetId": "LocalSend.LocalSend",
      "iconKey": "localsend",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://localsend.org/",
      "description": "Cross-platform AirDrop alternative — send files over local Wi-Fi with zero cloud or cables.",
      "matchPatterns": [
        "localsend"
      ],
      "tags": [
        "airdrop",
        "lan",
        "file transfer",
        "wifi",
        "privacy"
      ]
    },
    {
      "id": "qbittorrent",
      "name": "qBittorrent",
      "publisher": "qBittorrent Project",
      "category": "tools",
      "roles": [
        "everyday",
        "developer"
      ],
      "wingetId": "qBittorrent.qBittorrent",
      "iconKey": "qbittorrent",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://www.qbittorrent.org/download",
      "description": "Ad-free open-source BitTorrent client with bandwidth limits, RSS & VPN interface binding.",
      "matchPatterns": [
        "qbittorrent"
      ],
      "tags": [
        "torrent",
        "downloads",
        "open-source",
        "network"
      ]
    },
    {
      "id": "autohotkey",
      "name": "AutoHotkey v2",
      "publisher": "AutoHotkey Foundation",
      "category": "tools",
      "roles": [
        "developer",
        "office_business",
        "gamer"
      ],
      "wingetId": "AutoHotkey.AutoHotkey",
      "iconKey": "autohotkey",
      "versionHint": "v2",
      "supportsCustomPath": true,
      "officialUrl": "https://www.autohotkey.com/",
      "description": "Windows scripting & automation language for custom shortcuts, hotstrings & productivity macros.",
      "matchPatterns": [
        "autohotkey"
      ],
      "tags": [
        "automation",
        "macros",
        "hotkeys",
        "scripting",
        "productivity"
      ]
    },
    {
      "id": "tailscale",
      "name": "Tailscale",
      "publisher": "Tailscale Inc.",
      "category": "vpn",
      "roles": [
        "developer",
        "office_business",
        "gamer"
      ],
      "wingetId": "Tailscale.Tailscale",
      "iconKey": "tailscale",
      "versionHint": "WireGuard Mesh",
      "supportsCustomPath": false,
      "officialUrl": "https://tailscale.com/download/windows",
      "description": "Zero-config WireGuard mesh VPN via SSO login for homelab, remote desktop & LAN co-op.",
      "matchPatterns": [
        "tailscale"
      ],
      "tags": [
        "vpn",
        "wireguard",
        "mesh",
        "network",
        "homelab",
        "privacy"
      ],
      "pricingTier": "free_account",
      "pricingLabel": "FREE + ACCOUNT"
    },
    {
      "id": "cloudflare-warp",
      "name": "Cloudflare WARP",
      "publisher": "Cloudflare Inc.",
      "category": "vpn",
      "roles": [
        "everyday",
        "office_business",
        "gamer"
      ],
      "wingetId": "Cloudflare.Warp",
      "iconKey": "cloudflare",
      "versionHint": "1.1.1.1",
      "supportsCustomPath": false,
      "officialUrl": "https://one.one.one.one/",
      "description": "Fast encrypted 1.1.1.1 DNS & routing tunnel protecting public Wi-Fi. No account required.",
      "matchPatterns": [
        "cloudflare warp"
      ],
      "tags": [
        "dns",
        "vpn",
        "privacy",
        "network",
        "cloudflare"
      ],
      "pricingTier": "free",
      "pricingLabel": "FREE"
    },
    {
      "id": "proton-vpn",
      "name": "Proton VPN",
      "publisher": "Proton AG",
      "category": "vpn",
      "roles": [
        "everyday",
        "office_business",
        "developer"
      ],
      "wingetId": "Proton.ProtonVPN",
      "iconKey": "proton",
      "versionHint": "Stable",
      "supportsCustomPath": true,
      "officialUrl": "https://protonvpn.com/download-windows",
      "description": "Audited Swiss no-logs VPN with unlimited free tier (Proton account required) & WireGuard.",
      "matchPatterns": [
        "proton vpn",
        "protonvpn"
      ],
      "tags": [
        "vpn",
        "privacy",
        "security",
        "wireguard",
        "network"
      ],
      "pricingTier": "free_account",
      "pricingLabel": "FREE + ACCOUNT"
    },
    {
      "id": "mullvad-vpn",
      "name": "Mullvad VPN",
      "publisher": "Mullvad VPN AB",
      "category": "vpn",
      "roles": [
        "everyday",
        "developer"
      ],
      "wingetId": "MullvadVPN.MullvadVPN",
      "iconKey": "mullvad",
      "versionHint": "Audited",
      "supportsCustomPath": true,
      "officialUrl": "https://mullvad.net/en/download/vpn/windows",
      "description": "Flat-rate anonymous account-number VPN built on RAM-only servers and WireGuard.",
      "matchPatterns": [
        "mullvad vpn",
        "mullvad"
      ],
      "tags": [
        "vpn",
        "privacy",
        "anonymous",
        "wireguard",
        "security"
      ],
      "pricingTier": "paid",
      "pricingLabel": "PAID"
    },
    {
      "id": "thermaltake-tt-rgb-plus",
      "name": "Thermaltake TT RGB Plus",
      "publisher": "Thermaltake Technology",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": null,
      "iconKey": "thermaltake",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.thermaltake.com/downloads",
      "description": "Official Thermaltake ecosystem suite for SWAFAN/Riing fans, ToughLiquid AIO LCDs, PSU sensors & iTAKE gear.",
      "matchPatterns": [
        "tt rgb plus",
        "thermaltake",
        "itake"
      ],
      "tags": [
        "thermaltake",
        "tt",
        "rgb",
        "fans",
        "aio",
        "lcd",
        "cooling",
        "peripheral"
      ]
    },
    {
      "id": "nzxt-cam",
      "name": "NZXT CAM",
      "publisher": "NZXT Inc.",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "NZXT.CAM",
      "iconKey": "nzxt",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "officialUrl": "https://nzxt.com/software/cam",
      "description": "Kraken AIO LCD display customization, fan curve tuning, RGB channels & NZXT peripheral control.",
      "matchPatterns": [
        "nzxt cam"
      ],
      "tags": [
        "nzxt",
        "kraken",
        "aio",
        "rgb",
        "fans",
        "cooling",
        "lcd"
      ]
    },
    {
      "id": "signalrgb",
      "name": "SignalRGB",
      "publisher": "WhirlwindFX",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": "WhirlwindFX.SignalRgb",
      "iconKey": "signalrgb",
      "versionHint": "Unified RGB",
      "supportsCustomPath": false,
      "officialUrl": "https://signalrgb.com/",
      "description": "Unifies Corsair, Razer, Logitech, Thermaltake, Lian Li & motherboard RGB lighting into one canvas.",
      "matchPatterns": [
        "signalrgb"
      ],
      "tags": [
        "rgb",
        "sync",
        "corsair",
        "razer",
        "thermaltake",
        "cooling",
        "peripheral"
      ]
    },
    {
      "id": "fancontrol",
      "name": "FanControl",
      "publisher": "Remi Mercier",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "developer",
        "editor_designer"
      ],
      "wingetId": "Rem0o.FanControl",
      "iconKey": "fancontrol",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://getfancontrol.com/",
      "description": "Lightweight precision fan curve mixer combining CPU, GPU, coolant & case temperature curves.",
      "matchPatterns": [
        "fancontrol",
        "fan control"
      ],
      "tags": [
        "fans",
        "cooling",
        "curves",
        "thermals",
        "quiet",
        "lightweight"
      ]
    },
    {
      "id": "coolermaster-masterplus",
      "name": "Cooler Master MasterPlus+",
      "publisher": "Cooler Master",
      "category": "peripheral_drivers",
      "roles": [
        "gamer"
      ],
      "wingetId": null,
      "iconKey": "coolermaster",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.coolermaster.com/en-global/software/masterplus/",
      "description": "RGB lighting, fan/AIO curves & macro software for Cooler Master cases, coolers & keyboards.",
      "matchPatterns": [
        "masterplus",
        "cooler master"
      ],
      "tags": [
        "cooler master",
        "rgb",
        "fans",
        "aio",
        "peripheral"
      ]
    },
    {
      "id": "hyte-nexus",
      "name": "HYTE Nexus",
      "publisher": "HYTE",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": null,
      "iconKey": "hyte",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://hyte.com/nexus",
      "description": "Touchscreen widget dashboard & RGB/cooling control for HYTE Y70 Touch, THICC AIO & fans.",
      "matchPatterns": [
        "hyte nexus"
      ],
      "tags": [
        "hyte",
        "y70",
        "touchscreen",
        "aio",
        "rgb",
        "fans"
      ]
    },
    {
      "id": "asus-armoury-crate",
      "name": "ASUS Armoury Crate",
      "publisher": "ASUSTeK Computer",
      "category": "peripheral_drivers",
      "roles": [
        "gamer"
      ],
      "wingetId": "Asus.ArmouryCrate",
      "iconKey": "asus",
      "versionHint": "Official",
      "supportsCustomPath": false,
      "interactiveInstall": true,
      "officialUrl": "https://rog.asus.com/armoury-crate/",
      "description": "Official ROG/TUF utility for Aura Sync RGB, ROG mice/keyboards, Ryujin AIO LCDs & firmware.",
      "matchPatterns": [
        "armoury crate"
      ],
      "tags": [
        "asus",
        "rog",
        "tuf",
        "aura",
        "rgb",
        "peripheral",
        "mouse",
        "keyboard"
      ]
    },
    {
      "id": "g-helper",
      "name": "G-Helper (ASUS Lightweight)",
      "publisher": "seerge",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "developer"
      ],
      "wingetId": "seerge.g-helper",
      "iconKey": "asus",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://github.com/seerge/g-helper",
      "description": "Tiny zero-bloat Armoury Crate alternative for ASUS ROG/TUF/Zephyrus laptops (fans, GPU mode, battery limit).",
      "matchPatterns": [
        "g-helper",
        "ghelper"
      ],
      "tags": [
        "asus",
        "rog",
        "laptop",
        "lightweight",
        "armoury crate alternative",
        "fans"
      ]
    },
    {
      "id": "logitech-options-plus",
      "name": "Logitech Options+",
      "publisher": "Logitech",
      "category": "peripheral_drivers",
      "roles": [
        "office_business",
        "editor_designer",
        "developer",
        "everyday"
      ],
      "wingetId": "Logitech.OptionsPlus",
      "iconKey": "logitech",
      "versionHint": "Stable",
      "supportsCustomPath": false,
      "officialUrl": "https://www.logitech.com/en-us/software/logi-options-plus.html",
      "description": "Gesture customization, Flow multi-PC control & Smart Actions for MX Master mice & keyboards.",
      "matchPatterns": [
        "logi options+",
        "logitech options+"
      ],
      "tags": [
        "logitech",
        "mx master",
        "mouse",
        "keyboard",
        "office",
        "peripheral"
      ]
    },
    {
      "id": "hyperx-ngenuity",
      "name": "HyperX NGENUITY",
      "publisher": "HP / HyperX",
      "category": "peripheral_drivers",
      "roles": [
        "gamer",
        "streamer"
      ],
      "wingetId": null,
      "iconKey": "hyperx",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://row.hyperx.com/pages/ngenuity",
      "description": "Custom EQ, DPI, RGB & mic monitoring for HyperX Cloud headsets, QuadCast mics & keyboards.",
      "matchPatterns": [
        "hyperx ngenuity",
        "ngenuity"
      ],
      "tags": [
        "hyperx",
        "headset",
        "mic",
        "quadcast",
        "keyboard",
        "mouse",
        "peripheral"
      ]
    },
    {
      "id": "glorious-core",
      "name": "Glorious CORE",
      "publisher": "Glorious Gaming",
      "category": "peripheral_drivers",
      "roles": [
        "gamer"
      ],
      "wingetId": null,
      "iconKey": "glorious",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.gloriousgaming.com/pages/glorious-core",
      "description": "Polling rate, debounce, lift-off & RGB control for Glorious Model O/D mice and GMMK keyboards.",
      "matchPatterns": [
        "glorious core"
      ],
      "tags": [
        "glorious",
        "mouse",
        "keyboard",
        "gmmk",
        "esports",
        "peripheral"
      ]
    },
    {
      "id": "pulsar-gaming-software",
      "name": "Pulsar Gaming Software",
      "publisher": "Pulsar Gaming Gears",
      "category": "peripheral_drivers",
      "roles": [
        "gamer"
      ],
      "wingetId": null,
      "iconKey": "pulsar",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.pulsar.gg/pages/download",
      "description": "4K/8K dongle pairing, motion sync & firmware updater for Pulsar X2/Xlite esports mice.",
      "matchPatterns": [
        "pulsar",
        "fusion wireless"
      ],
      "tags": [
        "pulsar",
        "mouse",
        "esports",
        "4khz",
        "8khz",
        "peripheral"
      ]
    },
    {
      "id": "keychron-launcher",
      "name": "Keychron Launcher",
      "publisher": "Keychron",
      "category": "peripheral_drivers",
      "roles": [
        "office_business",
        "developer",
        "gamer"
      ],
      "wingetId": null,
      "iconKey": "keychron",
      "versionHint": "Web / Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://www.keychron.com/pages/how-to-use-keychron-launcher",
      "description": "Driverless QMK/VIA keymap remapper, macros & Hall-Effect actuation tool for Keychron keyboards.",
      "matchPatterns": [
        "keychron"
      ],
      "tags": [
        "keychron",
        "keyboard",
        "qmk",
        "via",
        "mechanical",
        "peripheral"
      ]
    },
    {
      "id": "moza-pit-house",
      "name": "MOZA Pit House",
      "publisher": "MOZA Racing",
      "category": "peripheral_drivers",
      "roles": [
        "gamer"
      ],
      "wingetId": null,
      "iconKey": "moza",
      "versionHint": "Official Portal",
      "supportsCustomPath": false,
      "vendorPortalOnly": true,
      "officialUrl": "https://mozaracing.com/pit-house",
      "description": "Direct-drive wheelbase force-feedback tuning, pedal curves & telemetry presets for sim racing.",
      "matchPatterns": [
        "moza pit house",
        "pit house"
      ],
      "tags": [
        "moza",
        "sim racing",
        "wheelbase",
        "pedals",
        "peripheral"
      ]
    },
    {
      "id": "tourbox-console",
      "name": "TourBox Console",
      "publisher": "TourBox Tech",
      "category": "peripheral_drivers",
      "roles": [
        "editor_designer",
        "streamer"
      ],
      "wingetId": "TourBox.TourBoxConsole",
      "iconKey": "tourbox",
      "versionHint": "Official",
      "supportsCustomPath": true,
      "officialUrl": "https://www.tourboxtech.com/en/downloads/",
      "description": "Hardware dial & knob controller presets for DaVinci Resolve, Photoshop, Premiere & Lightroom.",
      "matchPatterns": [
        "tourbox"
      ],
      "tags": [
        "tourbox",
        "dial",
        "editor",
        "color grading",
        "peripheral"
      ]
    },
    {
      "id": "riseup-vpn",
      "name": "RiseupVPN",
      "publisher": "LEAP Encryption Access Project",
      "category": "vpn",
      "pricingTier": "free",
      "pricingLabel": "FREE",
      "roles": [
        "everyday",
        "developer"
      ],
      "wingetId": "Riseup.RiseupVPN",
      "iconKey": "riseupvpn",
      "versionHint": "Open Source",
      "supportsCustomPath": true,
      "officialUrl": "https://riseup.net/en/windows",
      "description": "Open-source, no-account encrypted VPN maintained by the LEAP Encryption Access Project.",
      "matchPatterns": [
        "riseupvpn",
        "riseup vpn"
      ],
      "tags": [
        "vpn",
        "free",
        "open source",
        "privacy",
        "no account"
      ]
    },
    {
      "id": "psiphon",
      "name": "Psiphon",
      "publisher": "Psiphon Inc.",
      "category": "vpn",
      "pricingTier": "free",
      "pricingLabel": "FREE",
      "roles": [
        "everyday"
      ],
      "wingetId": null,
      "vendorPortalOnly": true,
      "iconKey": "psiphon",
      "versionHint": "Open Source",
      "supportsCustomPath": false,
      "officialUrl": "https://psiphon.ca/en/download.html",
      "description": "Open-source censorship-circumvention proxy/VPN. No account required (direct download; not on Winget).",
      "matchPatterns": [
        "psiphon"
      ],
      "tags": [
        "vpn",
        "free",
        "open source",
        "proxy",
        "no account"
      ]
    },
    {
      "id": "wireguard",
      "name": "WireGuard",
      "publisher": "WireGuard LLC",
      "category": "vpn",
      "pricingTier": "free",
      "pricingLabel": "FREE",
      "roles": [
        "developer",
        "office_business",
        "gamer"
      ],
      "wingetId": "WireGuard.WireGuard",
      "iconKey": "wireguard",
      "versionHint": "Open Source",
      "supportsCustomPath": false,
      "officialUrl": "https://www.wireguard.com/install/",
      "description": "Fast, minimal kernel-free/user-friendly bring-your-own-config WireGuard VPN tunnel client.",
      "matchPatterns": [
        "wireguard"
      ],
      "tags": [
        "vpn",
        "free",
        "wireguard",
        "byo",
        "open source"
      ]
    },
    {
      "id": "openvpn-connect",
      "name": "OpenVPN Connect",
      "publisher": "OpenVPN Inc.",
      "category": "vpn",
      "pricingTier": "free",
      "pricingLabel": "FREE",
      "roles": [
        "developer",
        "office_business"
      ],
      "wingetId": "OpenVPNTechnologies.OpenVPNConnect",
      "iconKey": "openvpn",
      "versionHint": "Official Client",
      "supportsCustomPath": true,
      "officialUrl": "https://openvpn.net/client/",
      "description": "Official OpenVPN desktop client for bring-your-own .ovpn server profiles and corporate gateways.",
      "matchPatterns": [
        "openvpn connect",
        "openvpn"
      ],
      "tags": [
        "vpn",
        "free",
        "openvpn",
        "byo",
        "business"
      ]
    },
    {
      "id": "hideme-vpn",
      "name": "hide.me VPN",
      "publisher": "eVenture Limited",
      "category": "vpn",
      "pricingTier": "free",
      "pricingLabel": "FREE",
      "roles": [
        "everyday",
        "office_business"
      ],
      "wingetId": "eVenture.HideMe",
      "iconKey": "hideme",
      "versionHint": "Freemium",
      "supportsCustomPath": true,
      "officialUrl": "https://hide.me",
      "description": "Zero-log VPN with a free tier that requires no signup or account; paid upgrades available.",
      "matchPatterns": [
        "hide.me vpn",
        "hide.me"
      ],
      "tags": [
        "vpn",
        "free",
        "privacy",
        "no account",
        "wireguard"
      ]
    },
    {
      "id": "windscribe",
      "name": "Windscribe",
      "publisher": "Windscribe Limited",
      "category": "vpn",
      "pricingTier": "free_account",
      "pricingLabel": "FREE + ACCOUNT",
      "roles": [
        "everyday",
        "office_business",
        "gamer"
      ],
      "wingetId": "Windscribe.Windscribe",
      "iconKey": "windscribe",
      "versionHint": "2–10 GB/mo Free",
      "supportsCustomPath": true,
      "officialUrl": "https://windscribe.com/",
      "description": "Privacy VPN & ad blocker with free account tier (2 GB/mo, or 10 GB/mo with verified email).",
      "matchPatterns": [
        "windscribe"
      ],
      "tags": [
        "vpn",
        "free",
        "account",
        "privacy",
        "adblock"
      ]
    },
    {
      "id": "privadovpn",
      "name": "PrivadoVPN",
      "publisher": "Privado Networks AG",
      "category": "vpn",
      "pricingTier": "free_account",
      "pricingLabel": "FREE + ACCOUNT",
      "roles": [
        "everyday",
        "office_business"
      ],
      "wingetId": "PrivadoNetworksAG.PrivadoVPN",
      "iconKey": "privadovpn",
      "versionHint": "10 GB/mo Free",
      "supportsCustomPath": true,
      "officialUrl": "https://privadovpn.com/",
      "description": "Swiss privacy VPN offering a 10 GB/month free tier when signed into a free account.",
      "matchPatterns": [
        "privadovpn",
        "privado vpn"
      ],
      "tags": [
        "vpn",
        "free",
        "account",
        "swiss",
        "privacy"
      ]
    },
    {
      "id": "adguard-vpn",
      "name": "AdGuard VPN",
      "publisher": "Adguard Software Limited",
      "category": "vpn",
      "pricingTier": "free_account",
      "pricingLabel": "FREE + ACCOUNT",
      "roles": [
        "everyday",
        "office_business"
      ],
      "wingetId": "AdGuard.AdGuardVPN",
      "iconKey": "adguardvpn",
      "versionHint": "Data-Capped Free",
      "supportsCustomPath": true,
      "officialUrl": "https://adguard-vpn.com/",
      "description": "Proprietary-protocol VPN with a data-capped free tier (AdGuard account required) & split tunneling.",
      "matchPatterns": [
        "adguard vpn"
      ],
      "tags": [
        "vpn",
        "free",
        "account",
        "adguard",
        "privacy"
      ]
    },
    {
      "id": "tunnelbear",
      "name": "TunnelBear",
      "publisher": "TunnelBear",
      "category": "vpn",
      "pricingTier": "free_account",
      "pricingLabel": "FREE + ACCOUNT",
      "roles": [
        "everyday"
      ],
      "wingetId": "TunnelBear.TunnelBear",
      "iconKey": "tunnelbear",
      "versionHint": "500 MB/mo Free",
      "supportsCustomPath": true,
      "officialUrl": "https://www.tunnelbear.com/",
      "description": "Beginner-friendly audited VPN with a 500 MB/month free tier (account required).",
      "matchPatterns": [
        "tunnelbear"
      ],
      "tags": [
        "vpn",
        "free",
        "account",
        "privacy",
        "easy"
      ]
    },
    {
      "id": "zerotier-one",
      "name": "ZeroTier One",
      "publisher": "ZeroTier, Inc.",
      "category": "vpn",
      "pricingTier": "free_account",
      "pricingLabel": "FREE + ACCOUNT",
      "roles": [
        "developer",
        "office_business",
        "gamer"
      ],
      "wingetId": "ZeroTier.ZeroTierOne",
      "iconKey": "zerotier",
      "versionHint": "Up to 25 Devices",
      "supportsCustomPath": false,
      "officialUrl": "https://www.zerotier.com/download",
      "description": "Software-defined virtual LAN & mesh VPN, free for up to 25 devices with a ZeroTier account.",
      "matchPatterns": [
        "zerotier one",
        "zerotier"
      ],
      "tags": [
        "vpn",
        "free",
        "account",
        "mesh",
        "lan",
        "homelab"
      ]
    },
    {
      "id": "cyberghost-vpn",
      "name": "CyberGhost VPN",
      "publisher": "CyberGhost S.R.L.",
      "category": "vpn",
      "pricingTier": "trial",
      "pricingLabel": "TRIAL",
      "roles": [
        "everyday",
        "gamer"
      ],
      "wingetId": "CyberGhost.CyberGhost",
      "iconKey": "cyberghost",
      "versionHint": "24-hr Desktop Trial",
      "supportsCustomPath": true,
      "officialUrl": "https://www.cyberghostvpn.com/download",
      "description": "No-logs streaming & gaming VPN with a 24-hour free desktop trial (no card required).",
      "matchPatterns": [
        "cyberghost"
      ],
      "tags": [
        "vpn",
        "trial",
        "privacy",
        "streaming",
        "gaming"
      ]
    },
    {
      "id": "private-internet-access",
      "name": "Private Internet Access",
      "publisher": "Private Internet Access, Inc.",
      "category": "vpn",
      "pricingTier": "trial",
      "pricingLabel": "TRIAL / PAID",
      "roles": [
        "everyday",
        "developer"
      ],
      "wingetId": "PrivateInternetAccess.PrivateInternetAccess",
      "iconKey": "pia",
      "versionHint": "7-day Mobile Trial",
      "supportsCustomPath": true,
      "officialUrl": "https://www.privateinternetaccess.com/",
      "description": "Open-source VPN client with 7-day mobile trial and 30-day money-back guarantee on desktop.",
      "matchPatterns": [
        "private internet access",
        "pia vpn"
      ],
      "tags": [
        "vpn",
        "trial",
        "paid",
        "open source",
        "privacy"
      ]
    },
    {
      "id": "nordvpn",
      "name": "NordVPN",
      "publisher": "Nord Security",
      "category": "vpn",
      "pricingTier": "paid",
      "pricingLabel": "PAID",
      "roles": [
        "everyday",
        "office_business",
        "gamer"
      ],
      "wingetId": "NordSecurity.NordVPN",
      "iconKey": "nordvpn",
      "versionHint": "Subscription",
      "supportsCustomPath": true,
      "officialUrl": "https://nordvpn.com/download/windows/",
      "description": "High-speed NordLynx (WireGuard) VPN with threat protection. Subscription required (30-day guarantee).",
      "matchPatterns": [
        "nordvpn"
      ],
      "tags": [
        "vpn",
        "paid",
        "privacy",
        "wireguard",
        "streaming"
      ]
    },
    {
      "id": "surfshark",
      "name": "Surfshark",
      "publisher": "Surfshark",
      "category": "vpn",
      "pricingTier": "paid",
      "pricingLabel": "PAID",
      "roles": [
        "everyday",
        "office_business",
        "gamer"
      ],
      "wingetId": "Surfshark.Surfshark",
      "iconKey": "surfshark",
      "versionHint": "Subscription",
      "supportsCustomPath": true,
      "officialUrl": "https://surfshark.com/",
      "description": "Unlimited-device VPN with CleanWeb ad blocking. Subscription required (30-day guarantee).",
      "matchPatterns": [
        "surfshark"
      ],
      "tags": [
        "vpn",
        "paid",
        "unlimited devices",
        "privacy",
        "adblock"
      ]
    },
    {
      "id": "expressvpn",
      "name": "ExpressVPN",
      "publisher": "Expressco Services, LLC",
      "category": "vpn",
      "pricingTier": "paid",
      "pricingLabel": "PAID",
      "roles": [
        "everyday",
        "office_business"
      ],
      "wingetId": "ExpressVPN.ExpressVPN",
      "iconKey": "expressvpn",
      "versionHint": "Subscription",
      "supportsCustomPath": true,
      "officialUrl": "https://www.expressvpn.com/",
      "description": "TrustedServer RAM-only VPN with Lightway protocol. Subscription required (30-day guarantee).",
      "matchPatterns": [
        "expressvpn"
      ],
      "tags": [
        "vpn",
        "paid",
        "privacy",
        "lightway",
        "streaming"
      ]
    },
    {
      "id": "ivpn",
      "name": "IVPN",
      "publisher": "IVPN Limited",
      "category": "vpn",
      "pricingTier": "paid",
      "pricingLabel": "PAID",
      "roles": [
        "everyday",
        "developer"
      ],
      "wingetId": "IVPN.IVPN",
      "iconKey": "ivpn",
      "versionHint": "Subscription",
      "supportsCustomPath": true,
      "officialUrl": "https://www.ivpn.net/apps-windows/",
      "description": "Privacy-focused open-source VPN with anonymous sign-up and multi-hop. No permanent free tier.",
      "matchPatterns": [
        "ivpn"
      ],
      "tags": [
        "vpn",
        "paid",
        "open source",
        "privacy",
        "wireguard"
      ]
    },
    {
      "id": "airvpn-eddie",
      "name": "AirVPN (Eddie)",
      "publisher": "AirVPN",
      "category": "vpn",
      "pricingTier": "paid",
      "pricingLabel": "PAID",
      "roles": [
        "developer",
        "everyday"
      ],
      "wingetId": "AirVPN.Eddie",
      "iconKey": "airvpn",
      "versionHint": "Subscription",
      "supportsCustomPath": true,
      "officialUrl": "https://airvpn.org/download",
      "description": "Open-source Eddie VPN client supporting OpenVPN & WireGuard with port forwarding. Paid subscription.",
      "matchPatterns": [
        "eddie",
        "airvpn"
      ],
      "tags": [
        "vpn",
        "paid",
        "open source",
        "wireguard",
        "openvpn"
      ]
    }
  ]
};
