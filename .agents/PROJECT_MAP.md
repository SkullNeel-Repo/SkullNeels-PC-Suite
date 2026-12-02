# SkullNeel's PC Suite — Project Map

> Read this index first instead of scanning the repository.
> Files marked **[>35 KB]** require symbol grep + targeted line-range reads.

## Key Directories & Modules
- **`electron/`** — Main process, preload bridges, tray, HUD overlay, Windows branding:
  - `main.js` (23.4 KB, 541 L): Window lifecycle, single-instance lock, IPC setup, monitor demand.
  - `preload.js` (10.0 KB, 161 L): `contextBridge` exposing `window.electronAPI`.
  - `tray.js` (30.9 KB, 806 L): System tray menu, widget lifecycle, persisted settings.
  - `overlay.js` (8.6 KB, 254 L) + `overlay.html` (7.1 KB) + `tray-widget.html` (5.4 KB): HUD windows.
  - `hud-layout.js` (5.6 KB), `hud-theme.js` (4.8 KB), `hud-preload.js` (0.7 KB), `win-branding.js` (10.7 KB: AUMID sync via `sn_telemetry.exe`).
- **`electron/engines/`** — System, cleaning, network, telemetry & optimizer backends:
  - `telemetry_native.cs` **[>35 KB | 73.8 KB]**: User-mode C# helper (PE metadata, ETW, NVML, WMI/ACPI, MAHM, `--trim-ram`, `--notify-shell-change`).
  - `network.js` **[>35 KB | 63.8 KB, 1545 L]**: Adapter info, socket/firewall repair, ping, process kill/block.
  - `uninstaller.js` **[>35 KB | 62.5 KB, 1504 L]**: Revo-style installed app enumeration & leftover scan/clean.
  - `cleaner.js` **[>35 KB | 55.9 KB, 1460 L]**: General, system & browser cleanup targets + conflict detection.
  - `optimizer.js` **[>35 KB | 42.3 KB]**: Startup items, services, native `--trim-ram` RAM flush, debloater, Gaming Ultra.
  - `speedtest.js` **[>35 KB | 43.9 KB, 1185 L]**: Multi-endpoint speedtest engine (`CLOUDFLARE_PROVIDER`, `LIBRESPEED_FALLBACK_POOL`, `validateCustomSpeedtestEndpoint`), upload hard-stop, & history.
  - `dns.js` (24.5 KB, 594 L) & `dns-verifier.js` (30.7 KB, 870 L): Presets, SSRF-guarded NextDNS sync, `buildSetDnsScript`, & OS-stub-resolver DNS leak audit (`classifyLeakVerdict`, `mapAsnToProvider`).
  - `scheduler.js` (32.9 KB, 799 L), `tools.js` (21.7 KB: opt-in `revealWifiKey`), `system-info.js` (24.4 KB, 747 L: `PersistentPsWorker`, `isPrivateOrRestrictedHost`).
  - `telemetry-service.js` (20.8 KB): Compiles (`/win32icon`), SHA-256-verifies & runs `sn_telemetry.exe` (`runOneShot`, daemon).
  - `anticheat-guard.js` (5.0 KB): Centralized anti-cheat, launcher, service, path & registry protection guard (`PROTECTED_*_REGEX`, `isProtected*`, `PS_PROTECTED_*_PATTERN`).
  - `restore-point.js` (6.6 KB, 183 L), `bandwidth.js` (7.3 KB, 241 L: `LiveBandwidthMonitor`), `hardware.js` (4.8 KB, 140 L).
- **`electron/native/`** — Prebuilt helper binary & integrity hashes:
  - `sn_telemetry.exe` (225.5 KB, icon + PE metadata), `sn_telemetry.sha256` (64-char binary SHA-256), `sn_telemetry.src.sha256` (64-char source cache SHA-256).
- **`src/`** — React 19 + Tailwind v4 renderer:
  - `index.css` **[>35 KB | 44.8 KB, 905 L]**: Global styles & 18-theme CSS token overrides.
  - `App.jsx` (16.6 KB, 406 L): Shell, ErrorBoundary, lazy tab router (`navigateTo`).
  - `themes/themes.js` (14.2 KB, 451 L): `APP_THEMES` (18 themes, light/glass/dark metadata).
  - `context/`: `ActionModalContext.jsx` (9.3 KB), `ThemeContext.jsx` (2.0 KB).
  - `utils/`: `actionDiagnostics.js` (7.5 KB), `actionHelpers.js` (5.7 KB), `tabDataCache.js` (0.7 KB).
- **`src/tabs/`** — Feature views & hubs:
  - `NetworkTroubleshootTab.jsx` **[>35 KB | 72.8 KB, 1486 L]**
  - `DNSChangerTab.jsx` **[>35 KB | 71.5 KB, 1517 L]**
  - `AdvancedToolsTab.jsx` **[>35 KB | 65.7 KB]** (includes opt-in Wi-Fi key UI embedded in `NetworkTroubleshootTab.jsx`)
  - `SpeedtestTab.jsx` **[>35 KB | 50.4 KB, 1088 L]**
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
  - `ANTI_CHEAT_POLICY.md` & `SIGNING.md`: Non-negotiable user-mode standard + Certum/SignPath signing & Microsoft WDSI guide.
  - `scripts/verify-anticheat-policy.js` (`npm run verify:ac`): Static policy gate across `electron/`, `src/`, `build/`.
  - `scripts/sign-windows.js` & `scripts/verify-signatures.ps1`: `afterPack` + `signtoolOptions.sign` multi-binary SHA-256/RFC 3161 signing, post-sign `sn_telemetry.sha256` sync, and Authenticode verification.
  - `tests/stage0-anticheat.test.js`, `tests/stage1-security.test.js`, `tests/stage2-av-signing.test.js`, `tests/stage3-network-engines.test.js` (`npm test`): Anti-cheat, LPE/SHA-256, sandbox/CSP, AV/signing, and Stage 3 network engine tests.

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
- **Stage 1 (LPE, SHA-256, Sandbox & CSP Hardening)**: Defaulted `scheduler.js` maintenance task to `RunLevel Limited` with fullscreen/protected-game trim skip and ProgramData ACL enforcement (`verifyProtectedAcl`); enforced 64-char SHA-256 + `verifyBinaryIntegrity` in `telemetry-service.js` banning `%LOCALAPPDATA%` when packaged/elevated; wired `build:native` into `package.json` `dist*` scripts; enabled `sandbox: true` in `main.js`, removed `'unsafe-inline'` from `script-src` in `index.html`, hardened `runPowerShellFile` in `system-info.js`, and added `tests/stage1-security.test.js`.
- **Stage 2 (AV Heuristic Elimination & Windows Signing Pipeline)**: Added PE assembly metadata and `/win32icon` (`public/favicon.ico`) to `sn_telemetry.exe` plus `--trim-ram` and `--notify-shell-change` one-shot CLI modes in `telemetry_native.cs` / `telemetry-service.js` (`runOneShot`); eliminated runtime `Add-Type` P/Invoke from `optimizer.js` (`flushRamWorkingSet`) and `win-branding.js` (`registerWindowsAumidAndRefreshAsync`); replaced bulk `key=clear` Wi-Fi dumping in `tools.js` with opt-in `tools:revealWifiKey(ssid)` XML export + per-row Reveal/Copy UI; wired `scripts/sign-windows.js` (`afterPack` + `win.signtoolOptions.sign` with post-sign `sn_telemetry.sha256` sync), `scripts/verify-signatures.ps1`, `SIGNING.md`, `windows_setup_builder.bat`, and `tests/stage2-av-signing.test.js`.
- **Stage 3 (PS Deadlock, OS-Resolver DNS Leak Test, NIC Fix & Multi-Endpoint Speedtest)**: Fixed `PersistentPsWorker.handleCrash()` queue drop deadlock in `system-info.js` and added shared `isPrivateOrRestrictedHost`/`classifyIpScope`; replaced Node HTTPS DoH check in `dns-verifier.js` with genuine OS-stub DNS-echo probes (`bash.ws`, `test.nextdns.io`, `whoami.ds.akahelp.net`), ASN mapping, `AllowFallbackToUdp` reporting, 5 strict leak verdicts, and egress table in `DNSChangerTab.jsx`; hardened `dns.js` (`isValidDohUrl` SSRF rejection, `syncNextDnsLinkedIp` timeout abort, secondary IPv6 `index=2`); fixed `bandwidth.js` NIC-switch spike via `adapterLabel` tracking; added `ulDurationMs + 2500` upload hard-stop, LibreSpeed fallback pool (`<= 3s` probe), custom HTTPS endpoint + LAN opt-in, IPC `speedtest:getProviders`, selector UI in `SpeedtestTab.jsx`, and `tests/stage3-network-engines.test.js`.
