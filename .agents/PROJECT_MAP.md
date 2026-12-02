# SkullNeel's PC Suite — Project Map

> Read this index first instead of scanning the repository.
> Files marked **[>35 KB]** require symbol grep + targeted line-range reads.

## Key Directories & Modules
- **`electron/`** — Main process, preload bridges, tray, HUD overlay, Windows branding:
  - `main.js` (29.6 KB): Window lifecycle, single-instance lock, IPC setup (`ipcValidator.guard`), `globalShortcut`, monitor/ETW demand.
  - `ipc-validator.js` (20.8 KB): Strict IPC schema, PID, IP, Windows path, array & string validators (`guard`, `validateChannelArgs`) for 15 privileged channels.
  - `preload.js` (10.3 KB): `contextBridge` exposing `window.electronAPI`.
  - `tray.js` **[>35 KB | 35.8 KB]**: System tray menu, net HUD widget, granular HUD/ETW settings persistence.
  - `overlay.js` (8.1 KB) + `overlay.html` (14.7 KB) + `tray-widget.html` (7.9 KB): HUD windows (metrics/corners/shrink fix).
  - `hud-layout.js` (19.5 KB: `createHudWindowController`, 4-corner `computeHudPosition`, opacity/hotkey validation), `hud-theme.js` (5.6 KB), `hud-preload.js` (0.8 KB), `win-branding.js` (10.7 KB: AUMID sync via `sn_telemetry.exe`).
- **`electron/engines/`** — System, cleaning, network, telemetry & optimizer backends:
  - `telemetry_native.cs` **[>35 KB | 93.2 KB]**: User-mode C# helper (PE metadata, Present ETW + 1500-frame ring lows, `Kernel-Network` ETW `EtwAppBwTracker`, NVML, WMI/ACPI, MAHM, `--trim-ram`, `--notify-shell-change`).
  - `network.js` **[>35 KB | 63.8 KB, 1545 L]**: Adapter info, socket/firewall repair, ping, process kill/block.
  - `uninstaller.js` **[>35 KB | 62.5 KB, 1504 L]**: Revo-style installed app enumeration & leftover scan/clean.
  - `cleaner.js` **[>35 KB | 55.9 KB, 1460 L]**: General, system & browser cleanup targets + conflict detection.
  - `optimizer.js` **[>35 KB | 62.1 KB]**: Startup items (incl. `WOW6432Node` & `ProgramData`), services, native `--trim-ram` RAM flush, debloater (`0x80000002` NTFS restore), Gaming Ultra, ledger capture.
  - `speedtest.js` **[>35 KB | 43.9 KB, 1185 L]**: Multi-endpoint speedtest engine (`CLOUDFLARE_PROVIDER`, `LIBRESPEED_FALLBACK_POOL`, `validateCustomSpeedtestEndpoint`), upload hard-stop, & history.
  - `dns.js` (27.1 KB) & `dns-verifier.js` (30.7 KB, 870 L): Presets, SSRF-guarded NextDNS sync, `buildSetDnsScript`, ledger hooks, & OS-stub-resolver DNS leak audit (`classifyLeakVerdict`, `mapAsnToProvider`).
  - `config-ledger.js` (16.9 KB): Atomic JSON baseline ledger (`suite_config_ledger.json`, `.bak` recovery, immutable `originalState`, `revertLedgerEntry`, `revertAllSuiteChanges`).
  - `winget-updater.js` (15.0 KB): Strict `execFile('winget.exe')` outdated-app scanner (`parseWingetUpgradeOutput`), `anticheat-guard` protection, streaming progress & abort.
  - `scheduler.js` (32.9 KB, 799 L), `tools.js` (24.1 KB: recursive dedupe, bottom-up empty dirs, `revealWifiKey`), `system-info.js` (24.4 KB, 747 L: `PersistentPsWorker`, `isPrivateOrRestrictedHost`).
  - `telemetry-service.js` (23.3 KB): Compiles (`/win32icon`), SHA-256-verifies & runs `sn_telemetry.exe` (`runOneShot`, daemon, `ensureStandalonePrerequisites` `requiresRelogon`).
  - `anticheat-guard.js` (5.0 KB): Centralized anti-cheat, launcher, service, path & registry protection guard (`PROTECTED_*_REGEX`, `isProtected*`, `PS_PROTECTED_*_PATTERN`).
  - `app-paths.js` (5.0 KB): Canonical `SkullNeelsPCSuite` user-data path helpers (`getCanonicalUserDataDir`, `migrateLegacyUserData`, `getTelemetryBinDir`, `getMaintenanceDir`).
  - `restore-point.js` (7.7 KB), `bandwidth.js` (10.7 KB: `LiveBandwidthMonitor`, `parseAppBwLine`), `hardware.js` (8.6 KB: `LiveHardwareMonitor`, `FrameTimeRingBuffer`, `computeFrameTimeMetrics`).
- **`electron/native/`** — Prebuilt helper binary & integrity hashes:
  - `sn_telemetry.exe` (225.5 KB, icon + PE metadata), `sn_telemetry.sha256` (64-char binary SHA-256), `sn_telemetry.src.sha256` (64-char source cache SHA-256).
- **`src/`** — React 19 + Tailwind v4 renderer (offline `@fontsource/*` bundled in `main.jsx`):
  - `index.css` **[>35 KB | 44.3 KB, 900 L]**: Global styles, semantic design tokens (`--surface-card`, `--surface-well`, `--text-primary`, `--text-muted`, `--border-subtle`) & 18-theme overrides.
  - `App.jsx` (17.3 KB, 434 L): Shell, ErrorBoundary, ref-guarded startup init, lazy tab router (`navigateTo`).
  - `themes/themes.js` (14.2 KB, 451 L): `APP_THEMES` (18 themes, light/glass/dark metadata).
  - `context/`: `ActionModalContext.jsx` (9.3 KB), `ThemeContext.jsx` (2.0 KB).
  - `utils/`: `actionDiagnostics.js` (7.5 KB), `actionHelpers.js` (5.7 KB), `networkHelpers.js` (5.5 KB), `tabDataCache.js` (0.7 KB).
  - `hooks/`: `useNetworkTroubleshooter.js` (33.2 KB), `useDnsChanger.js` (21.5 KB), `useRevoUninstaller.js` (12.5 KB), `useStorageTools.js` (10.4 KB), `useSchedulerTool.js` (5.4 KB).
- **`src/tabs/`** — Feature views & hubs:
  - `CheckpointsTab.jsx` **[>35 KB | 41.4 KB]** (includes **Suite Config Ledger & Instant Rollback** + guarded **Revert All Suite Changes**)
  - `SpeedtestTab.jsx` **[>35 KB | 50.4 KB, 1088 L]**
  - `AdvancedToolsTab.jsx` (26.4 KB, 642 L, **App Updates (Winget)**, Uninstaller & opt-in Wi-Fi key UI), `WindowsDebloaterTab.jsx` (26.7 KB), `SystemOverviewTab.jsx` (21.0 KB).
  - `BrowserCleanTab.jsx` (17.5 KB), `OptimisationTab.jsx` (15.3 KB), `SystemCleanTab.jsx` (14.3 KB), `GeneralCleanTab.jsx` (11.7 KB).
  - `NetworkTroubleshootTab.jsx` (6.4 KB, 140 L), `DNSChangerTab.jsx` (5.1 KB, 118 L), `CleanerHub.jsx` (2.4 KB), `SecurityHub.jsx` (2.1 KB).
- **`src/components/`** — Shared UI, modals & extracted feature panels:
  - `Header.jsx` **[>35 KB | 39.7 KB]**, `ActionExecutionModal.jsx` (23.2 KB), `RevoUninstallerModal.jsx` (15.9 KB, 372 L), `ForgedIcon.jsx` (15.0 KB).
  - `Navigation.jsx` (13.2 KB), `ConflictModal.jsx` (8.8 KB), `CircularRamInstrument.jsx` (8.7 KB), `ChronoGaugeCard.jsx` (7.8 KB).
  - `ThemePickerModal.jsx` (7.0 KB), `LogDrawer.jsx` (4.7 KB), `SafetyCheckpointModal.jsx` (4.2 KB), `SubTabBar.jsx` (1.8 KB).
  - Extracted subcomponents: `dns/` (5 panels/modals), `network/` (`NetworkRepairPanel`, `AppBandwidthTable`, `SocketGuardPanel`), `tools/` (7 panels), `uninstaller/` (4 stage/console panels).
- **`build/`, `public/`, `.github/` & Root** — `build/installer.nsh` (10.2 KB), `public/` (`favicon.ico`, `logo.png`; `src/assets/forged-carbon.png` sole background texture), `.github/workflows/ci.yml` (3.6 KB), `package.json`, `vite.config.mjs`, `index.html`, `Launch-*.bat`, `windows_setup_builder.bat`.
- **`scripts/` & `tests/` & Docs**:
  - `ANTI_CHEAT_POLICY.md` & `SIGNING.md`: Non-negotiable user-mode standard + Certum/SignPath signing & Microsoft WDSI guide.
  - `scripts/verify-anticheat-policy.js` (`npm run verify:ac`): Static policy gate across `electron/`, `src/`, `build/`.
  - `scripts/sign-windows.js` & `scripts/verify-signatures.ps1`: `afterPack` + `signtoolOptions.sign` multi-binary SHA-256/RFC 3161 signing, post-sign `sn_telemetry.sha256` sync, and Authenticode verification.
  - `tests/stage0-anticheat.test.js` .. `tests/stage6-release-hardening.test.js` (`npm test`): Anti-cheat, LPE/SHA-256, sandbox/CSP, AV/signing, Stage 3 network, Stage 4 ledger/Winget, Stage 5 telemetry/HUD, and Stage 6 release-hardening tests.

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
- **Stage 4 (Config Ledger, Winget Updater & Maintenance Fixes)**: Added atomic `config-ledger.js` (`suite_config_ledger.json`, `.bak` recovery, immutable first-touch `originalState`, `getSuiteConfigLedger`, `revertLedgerEntry`, `revertAllSuiteChanges`), wired hooks into `optimizer.js`/`dns.js`, and added **Suite Config Ledger & Instant Rollback** + guarded **Revert All Suite Changes** (`ActionExecutionModal`) in `CheckpointsTab.jsx`. Fixed NTFS prior-value saving + `0x80000002` default revert and `WOW6432Node`/`ProgramData` startup enumeration/validation in `optimizer.js`, recursive `findDuplicateFiles()` + bottom-up `collectEmptyDirsAsync()` + truncation metadata in `tools.js`, `{ enabled: null, error }` propagation in `restore-point.js`, and `{ driverFree: true, addedToPerfLogUsers, requiresRelogon }` in `telemetry-service.js`. Added `winget-updater.js` (`execFile`, locale-independent column parser, ID validation, `anticheat-guard` refusal, `tools:wingetProgress`, abort), **App Updates (Winget)** subtab in `AdvancedToolsTab.jsx`, and `tests/stage4-maintenance-ledger.test.js`.
- **Stage 5 (ETW 1%/0.1% Lows, Opt-In Per-App Bandwidth, Granular HUD Ticks & 4-Corner Controls)**: Added 1,500-sample Present frame-time ring buffer (`avgFrameTimeMs`, `fps1Low`, `fps01Low`) with foreground-PID & >2s pause reset in `telemetry_native.cs` / `hardware.js` (`FrameTimeRingBuffer`, `computeFrameTimeMetrics`); added opt-in `Microsoft-Windows-Kernel-Network` ETW (`wantAppBw`, `APPBW|`, `parseAppBwLine`, `network:setAppBandwidthWatch`) + sortable table & `etwStatus === 5` advisory in `NetworkTroubleshootTab.jsx`; extracted shared `createHudWindowController` in `hud-layout.js` with 4-corner `computeHudPosition`, opacity (`0.4`–`1.0`), `globalShortcut` (`Alt+Shift+O`), `{ remeasure: true }` shrink fix, granular `statsHudMetrics`/`netHudMetrics` ticks + all-unticked auto-hide in `tray.js`/`overlay.js`/`Header.jsx`, removed `trayRefreshTimer` and `global.skullNeel*`, and added `tests/stage5-telemetry-hud.test.js`.
- **Stage 6 (Offline Fonts, Canonical App Paths, IPC Validator, Monolith Split & CI)**: Bundled `@fontsource/*` offline fonts in `main.jsx` & tightened `index.html` CSP (dropped external `https:` from `font-src`/`style-src`); removed duplicate `public/forged-carbon.png`, optimized `public/logo.png` & multi-res `public/favicon.ico`, fixed `Launch-As-Admin.bat` env quoting & `App.jsx` strict-mode init/no-op; added `electron/engines/app-paths.js` (`migrateLegacyUserData`) wired into `main.js`/engines and `electron/ipc-validator.js` (`guard`) across 15 privileged IPC channels; decomposed `NetworkTroubleshootTab`, `DNSChangerTab`, `AdvancedToolsTab` & `RevoUninstallerModal` into hooks/subcomponents + semantic CSS tokens across 18 themes in `index.css`; added `.github/workflows/ci.yml` and `tests/stage6-release-hardening.test.js`.
