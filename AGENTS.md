# SkullNeel's PC Suite — Workspace Rules

## Project Identity
- **App**: `SkullNeel's PC Suite` (`package.json`: `skullneels-pc-suite`, v1.2.0)
- **Stack**: Electron 45 + React 19 + Vite 8 + Tailwind CSS v4 + C# `sn_telemetry.exe` user-mode telemetry helper (`csc.exe` / .NET 4.x).
- **Target**: Windows x64 (`highestAvailable`, NSIS & portable builds via `electron-builder`).

## Core Engineering Principles (Hardcoded)
1. **Think before you code or design.** Understand the full requirement, trace root causes, and plan the design and acceptance criteria before writing or changing a single line.
2. **Touch only what is required.** Make minimal, surgical changes strictly scoped to the goal; never modify, rewrite, or refactor unrelated working files or features.
3. **Test until Goal is completed.** Verify every change thoroughly (targeted unit tests, anti-cheat gate, build/lint, and real rendered/runtime checks) and keep fixing root causes until the user's goal is fully satisfied.

## Non-Negotiable Invariants (`ANTI_CHEAT_POLICY.md`)
1. **100% User-Mode Only**:
   - ZERO kernel drivers, `WinRing0`, `.sys` files, DLL injection, `SetWindowsHookEx`, `ReadProcessMemory`, `WriteProcessMemory`, or `PROCESS_ALL_ACCESS`.
   - ZERO `setIgnoreMouseEvents(..., { forward: true })` (never hook or intercept global game input).
   - Use only documented user-mode APIs: ETW (`Performance Log Users`), NVML, ACPI/WMI, read-only MAHM shared memory, `PROCESS_QUERY_LIMITED_INFORMATION`, or `PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION`.
2. **System & Gameplay Safety**:
   - ZERO OS security weakening (`bcdedit`, HVCI, VBS, Secure Boot, Windows Defender exclusions).
   - ZERO aggressive registry cleaners and ZERO automatic RAM flushing while a game is running.
   - ZERO elevated execution of user-writable binaries or scripts in `%LOCALAPPDATA%` or `%TEMP%`.
3. **Integrity & Verification**:
   - Never weaken or bypass tests, `verify:ac`, strict CSP, or `sandbox: true`.
   - Fix root causes rather than masking symptoms, and add a regression test for every bug fixed.
   - Never truncate SHA-256 digests (`sn_telemetry.sha256` must be full 64-char lowercase hex).
   - **App Guide (Lightbulb) Sync**: Whenever adding, removing, reordering, or renaming any tab, subtab, or major feature, always update `src/components/AppGuideModal.jsx` (`GUIDE_STEPS` order, group, tools, summary, and keywords) in the same change and keep `tests/app-guide-and-polish.test.js` green.

## Token & Quota Discipline
- **Read `.agents/PROJECT_MAP.md` first** on new sessions instead of scanning the full repo.
- **Large files (>35 KB)**: Never load whole files unnecessarily. Use search/grep (`Select-String`) + targeted line-range reads on:
  - `electron/engines/`: `telemetry_native.cs` (66.6 KB), `network.js` (63.8 KB), `uninstaller.js` (62.5 KB), `cleaner.js` (55.9 KB), `optimizer.js` (41.9 KB)
  - `src/`: `NetworkTroubleshootTab.jsx` (72.8 KB), `DNSChangerTab.jsx` (64.0 KB), `AdvancedToolsTab.jsx` (60.3 KB), `RevoUninstallerModal.jsx` (52.2 KB), `index.css` (44.8 KB), `SpeedtestTab.jsx` (41.4 KB)
- **Focused iteration**: While developing a stage, run only that stage's `node --test tests/<stage>.test.js`. Run full `npm test && npm run build` once at stage completion via `/git-sync-gate`.
- **Selective native rebuild**: Only run `npm run build:native` when `electron/engines/telemetry_native.cs` or `electron/engines/telemetry-service.js` changed.
- **No deprecated workflows**: Do not create `.agents/workflows/` files; use `.agents/skills/` and `.agents/rules/`.
