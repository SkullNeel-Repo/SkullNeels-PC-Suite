# SkullNeel's PC Suite — Project Map

> Read this index first instead of scanning the repository.
> Files marked **[>35 KB]** require symbol grep + targeted line-range reads.

## Key Directories & Modules
- **`electron/`** — Main process, preload bridges, tray, HUD overlay, Windows branding:
  - `main.js` (22.7 KB, 488 L): Window lifecycle, single-instance lock, IPC setup, monitor demand.
  - `preload.js` (9.8 KB, 149 L): `contextBridge` exposing `window.electronAPI`.
  - `tray.js` (30.9 KB, 806 L): System tray menu, widget lifecycle, persisted settings.
  - `overlay.js` (8.6 KB, 254 L) + `overlay.html` (7.1 KB) + `tray-widget.html` (5.4 KB): HUD windows.
  - `hud-layout.js` (5.6 KB), `hud-theme.js` (4.8 KB), `hud-preload.js` (0.7 KB), `win-branding.js` (10.4 KB).
- **`electron/engines/`** — System, cleaning, network, telemetry & optimizer backends:
  - `telemetry_native.cs` **[>35 KB | 66.6 KB, 1489 L]**: User-mode C# helper (ETW, NVML, WMI/ACPI, MAHM).
  - `network.js` **[>35 KB | 63.8 KB, 1545 L]**: Adapter info, socket/firewall repair, ping, process kill/block.
  - `uninstaller.js` **[>35 KB | 62.5 KB, 1504 L]**: Revo-style installed app enumeration & leftover scan/clean.
  - `cleaner.js` **[>35 KB | 55.9 KB, 1460 L]**: General, system & browser cleanup targets + conflict detection.
  - `optimizer.js` **[>35 KB | 41.9 KB, 939 L]**: Startup items, services, RAM trim, debloater, Gaming Ultra.
  - `dns.js` (23.2 KB, 511 L) & `dns-verifier.js` (8.3 KB, 205 L): Presets, NextDNS sync, leak tests.
  - `speedtest.js` (23.0 KB, 616 L): Benchmark engine & history.
  - `scheduler.js` (16.8 KB, 432 L), `tools.js` (16.0 KB, 444 L), `system-info.js` (15.9 KB, 459 L).
  - `telemetry-service.js` (12.0 KB, 342 L): Compiles/spawns `sn_telemetry.exe` & parses JSON stream.
  - `anticheat-guard.js` (5.0 KB): Centralized anti-cheat, launcher, service, path & registry protection guard (`PROTECTED_*_REGEX`, `isProtected*`, `PS_PROTECTED_*_PATTERN`).
  - `restore-point.js` (6.6 KB, 183 L), `bandwidth.js` (6.3 KB, 193 L), `hardware.js` (4.8 KB, 140 L).
- **`electron/native/`** — Prebuilt helper binary & integrity hash:
  - `sn_telemetry.exe` (40.5 KB), `sn_telemetry.sha256` (checksum stamp).
- **`src/`** — React 19 + Tailwind v4 renderer:
  - `index.css` **[>35 KB | 44.8 KB, 905 L]**: Global styles & 18-theme CSS token overrides.
  - `App.jsx` (16.6 KB, 406 L): Shell, ErrorBoundary, lazy tab router (`navigateTo`).
  - `themes/themes.js` (14.2 KB, 451 L): `APP_THEMES` (18 themes, light/glass/dark metadata).
  - `context/`: `ActionModalContext.jsx` (9.3 KB), `ThemeContext.jsx` (2.0 KB).
  - `utils/`: `actionDiagnostics.js` (7.5 KB), `actionHelpers.js` (5.7 KB), `tabDataCache.js` (0.7 KB).
- **`src/tabs/`** — Feature views & hubs:
  - `NetworkTroubleshootTab.jsx` **[>35 KB | 72.8 KB, 1486 L]**
  - `DNSChangerTab.jsx` **[>35 KB | 64.0 KB, 1291 L]**
  - `AdvancedToolsTab.jsx` **[>35 KB | 60.3 KB, 1245 L]**
  - `SpeedtestTab.jsx` **[>35 KB | 41.4 KB, 832 L]**
  - `WindowsDebloaterTab.jsx` (26.7 KB), `SystemOverviewTab.jsx` (21.0 KB), `CheckpointsTab.jsx` (19.8 KB).
  - `BrowserCleanTab.jsx` (17.5 KB), `OptimisationTab.jsx` (15.3 KB), `SystemCleanTab.jsx` (14.3 KB).
  - `GeneralCleanTab.jsx` (11.7 KB), `CleanerHub.jsx` (2.4 KB), `SecurityHub.jsx` (2.1 KB).
- **`src/components/`** — Shared UI & modals:
  - `RevoUninstallerModal.jsx` **[>35 KB | 52.2 KB, 1045 L]**
  - `Header.jsx` (25.0 KB), `ActionExecutionModal.jsx` (23.2 KB), `ForgedIcon.jsx` (15.0 KB).
  - `Navigation.jsx` (13.2 KB), `ConflictModal.jsx` (8.8 KB), `CircularRamInstrument.jsx` (8.7 KB).
  - `ChronoGaugeCard.jsx` (7.8 KB), `ThemePickerModal.jsx` (7.0 KB), `LogDrawer.jsx` (4.7 KB).
  - `SafetyCheckpointModal.jsx` (4.2 KB), `SubTabBar.jsx` (1.8 KB).
- **`build/` & `public/` & Root** — `build/installer.nsh` (10.2 KB), `public/` (`favicon.ico`, `logo.png`, `forged-carbon.png`), `package.json`, `vite.config.mjs`, `index.html`, `Launch-*.bat`, `windows_setup_builder.bat`.
- **`scripts/` & `tests/` & Docs**:
  - `ANTI_CHEAT_POLICY.md`: Non-negotiable user-mode, handle, and system-integrity standard.
  - `scripts/verify-anticheat-policy.js` (`npm run verify:ac`): Static policy gate across `electron/`, `src/`, `build/`.
  - `tests/stage0-anticheat.test.js` (`npm test`): Unit & integration tests for anti-cheat guard and static verifier.

## NPM Scripts (`package.json`)
- `dev` / `dev:vite` — Vite dev server (`:5173`) + Electron
- `verify:ac` — `node scripts/verify-anticheat-policy.js`
- `test` — `node --test tests/*.test.js`
- `build` — `vite build && npm run build:native`
- `build:native` — `node electron/engines/telemetry-service.js --precompile`
- `dist:installer` / `dist:portable` / `dist` — Windows x64 NSIS/portable packaging

## Stage Log
- **Stage 0 (Bootstrap)**: Added `/AGENTS.md`, `.agents/PROJECT_MAP.md`, 3 glob rules (`.agents/rules/`), 3 skills (`.agents/skills/`), and temp-test `.gitignore` rules.
- **Stage 0 (Anti-Cheat Policy & Guard)**: Audited `cleaner.js`, `network.js`, `uninstaller.js`, `telemetry_native.cs`, `installer.nsh`; added `ANTI_CHEAT_POLICY.md`, centralized `electron/engines/anticheat-guard.js` across 5 engines (`optimizer`, `scheduler`, `cleaner`, `network`, `uninstaller`), added `scripts/verify-anticheat-policy.js` (`verify:ac`) and `tests/stage0-anticheat.test.js`.
