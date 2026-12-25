# SkullNeel's PC Suite

A **100% user-mode**, anti-cheat-safe Windows desktop optimization, maintenance, telemetry, and network diagnostic workstation built on **Electron 45**, **React 19**, **Tailwind CSS v4**, **Vite 8**, and a lightweight .NET user-mode helper (`sn_telemetry.exe`).

> **Zero Kernel Drivers · Zero Injection · Zero Global Input Hooks:** Every diagnostic, telemetry, and optimization feature adheres strictly to [`ANTI_CHEAT_POLICY.md`](ANTI_CHEAT_POLICY.md) and is statically gated by `npm run verify:ac`.

---

## Key Features & Workstations

### 1. Cockpit Overview, Rig Profile & Ctrl+K Command Palette
- **`Ctrl+K` Command Palette:** In-window keyboard shortcut (`Ctrl+K`, `↑`/`↓`, `Enter`, `Esc`) and compact Header trigger indexing every tab, subtab, and quick action (RAM trim, Quick Clean, Stats/Net HUD toggles, Gaming Ultra Mode, Flush DNS, DNS Leak Test, Theme Picker, Diagnostic Export, Suite Updates, and Config Ledger Rollback) with zero OS keyboard hooks.
- **Verified WMI/CIM Rig Specs (`rig-profile.js`):** Displays real CPU cores/threads/architecture, GPU vendor/driver (discrete vs. integrated), RAM capacity/type/MHz, storage media classification (`NVMe` / `SSD` vs. `HDD`), motherboard/BIOS details, and Desktop/Laptop power status — without fabricating cooler or fan RPM telemetry.
- **Sanitized Diagnostic Export (`diagnostics-export.js`):** Builds privacy-redacted Markdown or JSON reports (Clipboard or Save Dialog) covering app elevation, `ANTI_CHEAT_POLICY.md` flags, Rig Profile, active NIC/DNS/DoH/last DNS leak verdict, last 5 speedtests, applied tweaks, Gaming Ultra status, startup/scheduler counts, and Config Ledger counts. Automatically strips Wi-Fi keys, NextDNS profile IDs & Linked-IP secret URLs, Windows usernames (`C:\Users\<name>\` -> `C:\Users\<REDACTED>\`), last 3 MAC octets, and public IP (unless explicitly opted in).

### 2. System, OS & Browser Cleanup
- **Quick & Temp Clean:** Two-phase Analyze & Clean workflow across User `%TEMP%`, Windows Temp, Thumbnail Cache, Recent Items, Windows Logs, WER, Clipboard, Crash Dumps, and Recycle Bin with lock-safe skipping.
- **Windows OS Clean & DISM WinSxS Breakdown:** Cleans Windows Update Download Cache (checking active update locks), Delivery Optimization, Prefetch, Defender scan histories, Event Logs, and parses `Dism /AnalyzeComponentStore` into a 7-field breakdown with guarded `ResetBase` support.
- **Browser Cache Purge:** Supports Google Chrome, Microsoft Edge, Brave, and Mozilla Firefox with open-process conflict detection (`EBUSY` prevention) and granular Cache, History, and Cookies toggles.
- **Universal 4-Tier Safety & Clarity Badges:** Every cleaner, optimizer, service, network, and Winget entry exposes beginner-friendly explanations, side effects, and strict default-false safety invariants for non-`safe_recommended` items.

### 3. Storage Analyzer
- **Large Files Finder:** Scans local drives for oversized files with safe reveal-in-folder and permanent deletion.
- **Duplicate File Hunter:** Recursive size + MD5 deduplication with explicit file/depth truncation alerts.
- **Empty Dirs & Broken Shortcuts:** Bottom-up empty folder pruning and dead `.lnk` target detection.

### 4. PC Optimization, Debloater & Gaming Ultra Mode
- **RAM Working Set Trimmer (`sn_telemetry.exe --trim-ram`):** Least-privilege (`PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION`) trimming that skips protected anti-cheats, game launchers, foreground windows, and active gaming sessions, paired with rig-aware RAM trim guidance.
- **Drive Space & Boot Startup Manager:** Per-drive usage gauges plus full `HKCU`, `HKLM`, `WOW6432Node`, and `ProgramData` startup enumeration/removal.
- **Windows Services & 10 Kernel Tweaks:** Curated service/debloater optimization (including HDD `SysMain` caution and laptop/battery hibernation warnings) plus 1-click **Gaming Ultra Mode** (Ultimate Performance power scheme + unthrottled multimedia networking).

### 5. Apps, Stable-Only Winget Updater & Maintenance Scheduler
- **Revo-Style App Uninstaller:** Enumerates installed desktop/Store apps, runs native uninstallers, and scans leftover files and registry entries guarded by `anticheat-guard.js`.
- **App Updates (`winget-updater.js`):** Queries `winget.exe` excluding unstable tags (`alpha`/`beta`/`rc`/`preview`/`canary`/`nightly`/`dev`/`insiders`/`ptb`/`pre`), classifies packages into 4 categories with rig vendor matching, checks [`advisories/update-advisories.json`](advisories/update-advisories.json) (with 2.5s HTTPS feed fallback) to block batch/silent installs on `hold_off` versions, and guards running/pinned/low-disk (`<2 GB` on `C:`) packages.
- **Maintenance Scheduler:** Registers a `RunLevel Limited` Windows Scheduled Task that automatically skips RAM trimming whenever a fullscreen app or protected game is running.

### 6. Network, Speedtest, DNS & Atomic Rollback
- **Network & Socket Defense:** Active TCP connection inspector, opt-in user-mode `Microsoft-Windows-Kernel-Network` ETW per-app bandwidth table, 5-step network stack repair (`Flush DNS`, `Release/Renew IP`, `Winsock Reset`, `TCP/IP Reset`, `ARP Cache`), ping probe, and opt-in per-SSID XML Wi-Fi key reveal.
- **Multi-Endpoint Speedtest Bench:** Cloudflare primary benchmark with LibreSpeed fallback pool, hard-stopped upload timing, and custom HTTPS endpoint support (with explicit LAN opt-in).
- **DNS & DoH Shield:** Windows 11 Native DNS-over-HTTPS (Cloudflare, Google, Quad9, AdGuard, OpenDNS, Control D, NextDNS, and custom profiles), SSRF-guarded Linked-IP sync, and genuine OS-stub DNS leak audit (`bash.ws`, `test.nextdns.io`, `whoami.ds.akahelp.net`).
- **Restore Points & Atomic Config Ledger:** Creates Windows System Protection restore points and tracks original baselines before suite changes (`suite_config_ledger.json` + `.bak` atomic recovery) for 1-click per-item rollback or guarded **Revert All Suite Changes**.

### 7. Real-Time Telemetry HUDs, 18 Themes & Verified Self-Updater
- **User-Mode Telemetry & 4-Corner HUDs:** Present ETW 2,048-sample frame-time ring buffer (`RING_CAP=2048`: `FPS`, `1% Low`, `0.1% Low`, `Frame Time ms`), ACPI/NVML/MAHM sensors, customizable corner anchoring, opacity (`40%–100%`), metric checkboxes, `Alt+Shift+O` global hotkey, and `0%` CPU idle when hidden.
- **18 Bundled Offline Themes:** Instant live switching across dark, metallic, glass, and light themes (`Forged Carbon`, `White Ruby`, `Glass Clear Milk`, `Doomsday`, `Marvel Heroes`, etc.) with bundled `@fontsource/*` typography and strict offline CSP.
- **Stable-Only Self-Updater (`updater.js`):** Queries GitHub `releases/latest` (8s timeout, strictly rejecting drafts and pre-releases), delivers game-aware dual notifications (in-app header badge/banner + single AUMID-safe desktop notification deferred when `d3dFullscreen === true`), enforces an HTTPS host allowlist across redirects, verifies `*Setup*x64*.exe` against `SHA256SUMS.txt` via `crypto.timingSafeEqual` (deleting tampered files immediately), and shows Before/After changelogs via bundled [`CHANGELOG.json`](CHANGELOG.json).

---

## Anti-Cheat Safety & Policy Enforcement

All modules under `electron/`, `src/`, and `build/` must comply with [`ANTI_CHEAT_POLICY.md`](ANTI_CHEAT_POLICY.md):
- **User-Mode Only:** No `.sys` kernel drivers (`WinRing0`, `inpoutx64`, `PawnIO`), no `CreateService`/`sc create`, no `ReadProcessMemory`/`WriteProcessMemory`, no `SetWindowsHookEx` or DLL injection, and no `setIgnoreMouseEvents(..., { forward: true })`.
- **OS Security Preserved:** Zero `bcdedit` boot modifications, zero Defender exclusions (`Add-MpPreference` / `Set-MpPreference`), and zero registry cleaners.
- **Electron Hardening:** `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, strict IPC validation (`electron/ipc-validator.js`), and 64-char SHA-256 verification on `sn_telemetry.exe`.

Run the automated policy gate and unit/security test suite anytime:
```powershell
# Static anti-cheat & integrity policy gate
npm run verify:ac

# Full automated test suite (53 test suites)
npm test
```

---

## Windows Code Signing, Advisories & Packaging

- **Authenticode Signing & WDSI:** See [`SIGNING.md`](SIGNING.md) for configuring Certum (`WIN_CERT_SHA1`), PFX (`CSC_LINK` / `CSC_KEY_PASSWORD`), or SignPath CI signing, post-sign `sn_telemetry.sha256` synchronization (`scripts/sign-windows.js`), signature verification (`scripts/verify-signatures.ps1`), and Microsoft WDSI submission guidance.
- **Verifying Downloads & Windows SmartScreen:** Every GitHub Release publishes `SHA256SUMS.txt` and `sbom.cdx.json` with GitHub build provenance attestation. Before running an unsigned community build if SmartScreen prompts **"Windows protected your PC"**, verify the installer checksum matches `SHA256SUMS.txt`:
  ```powershell
  Get-FileHash .\SkullNeels-PC-Suite-Setup-2.3.2-x64.exe -Algorithm SHA256
  ```
- **Update Advisories Feed:** [`advisories/update-advisories.json`](advisories/update-advisories.json) ships bundled `hold_off` and `caution` package rules (schema v1) alongside remote advisory checks.

### Running & Building
```powershell
# Install dependencies
npm install

# Run renderer + native helper build + launch Electron
npm start

# Run Vite hot-reload dev mode
npm run dev

# Build Vite bundle + precompile sn_telemetry.exe + SHA-256 stamp
npm run build

# Build Windows x64 NSIS Setup installer or Portable executable (output in release/)
npm run dist:installer
npm run dist:portable
```

One-click launchers:
- **Standard Launch:** Double-click `Launch-App.bat`.
- **Administrator Launch:** Right-click `Launch-As-Admin.bat` -> **Run as Administrator**.

### Cutting a New Release (Single-Source SemVer Pipeline)

Version numbers across `package.json`, `package-lock.json`, `sn_telemetry.exe` PE metadata, UI badges, system tray, `CHANGELOG.json`, and GitHub Release installers stay synchronized automatically:

```powershell
# Preview next release without modifying files
npm run release:minor -- --dry-run

# Cut a patch, minor, or major release (auto-scaffolds notes from recent commits with --notes)
npm run release:patch -- --notes
npm run release:minor
npm run release:major
```

What the release pipeline executes:
1. Bumps `package.json` and `package-lock.json` to `X.Y.Z`.
2. Verifies `CHANGELOG.json` contains a non-empty entry for `X.Y.Z` (or scaffolds one from recent commits when `--notes` is passed; refuses empty notes).
3. Runs `npm run build:native` (injecting `X.Y.Z.0` into `telemetry_native.cs` and updating `sn_telemetry.exe` + `.sha256` stamps), `npm run verify:ac`, `npm test`, and `npm run audit:all`.
4. Commits `chore(release): vX.Y.Z`, creates annotated tag `vX.Y.Z`, and pushes `HEAD --follow-tags` so `.github/workflows/ci.yml` verifies tag consistency, builds `SkullNeels-PC-Suite-Setup-X.Y.Z-x64.exe` + `SHA256SUMS.txt`, and publishes the stable GitHub Release.
