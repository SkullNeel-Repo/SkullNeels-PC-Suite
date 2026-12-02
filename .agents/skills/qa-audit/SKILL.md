---
name: qa-audit
description: >-
  Executes the 6-layer Master QA & Auto-Fix pipeline (static/AST checks, security
  and anti-cheat audit, unit tests, isolated Electron smoke test, Windows NSIS
  packaging check, and `/git-sync-gate`). Use for full QA audits or release checks.
---

# Master QA & Auto-Fix Pipeline

Run all 6 layers sequentially. Fix root causes on any failure, add a regression test for every bug fixed, and repeat failed layers up to 3 full cycles before finishing.

## Layer 1 — Static, AST, Native & Dependency Checks
1. **JS/MJS Syntax**: Run `node --check` on every `.js` and `.mjs` file outside `node_modules/`, `dist/`, and `release/`.
2. **PowerShell AST**: Parse every `.ps1` file (if any exist) with `[System.Management.Automation.Language.Parser]::ParseFile($path, [ref]$null, [ref]$errs)` and assert zero parse errors.
3. **C# & SHA-256**: Run `/native-build-check` (if `telemetry_native.cs` changed or to verify binary/hash integrity).
4. **Asset & Dependency Audit**: Confirm `public/favicon.ico` and `public/logo.png` exist, run `npm run build`, verify `dist/` assets, and run `npm audit --omit=dev`.

## Layer 2 — Security, IPC Parity & Anti-Cheat Audit
- Check `package.json` for `verify:ac` and `audit:all`; run `npm run verify:ac` and `npm run audit:all` (flag any missing script if not yet implemented).
- Verify `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, strict CSP (no `'unsafe-inline'` in `script-src`), and 1:1 IPC preload/main parity.

## Layer 3 — Full Unit & Integration Suite
- Run `npm test` (all files in `tests/`). Require 100% pass rate with zero skipped or relaxed assertions.

## Layer 4 — Live Isolated Electron Runtime Smoke Test
- Run `npm run test:smoke` (using an isolated temp `userData` / profile).
- Confirm clean launch & exit, zero console/uncaught/CSP errors, zero React `ErrorBoundary` fallbacks, and zero lingering `sn_telemetry.exe` or `powershell.exe` zombie processes.

## Layer 5 — Windows NSIS Packaging Verification
- Run `npm run dist:installer`.
- Verify `release/win-unpacked/resources/app.asar.unpacked` contains `public/favicon.ico`, `public/logo.png`, `electron/native/sn_telemetry.exe`, and matching 64-char `electron/native/sn_telemetry.sha256`.
- Clean temporary `release/` build artifacts if untracked so workspace stays clean.

## Layer 6 — Auto-Fix Loop, `/git-sync-gate` & Scorecard
- On any Layer 1–5 failure: fix the root cause, add a regression test in `tests/`, and re-run up to 3 cycles.
- When green, execute `/git-sync-gate` and output a **Release Readiness Scorecard** showing PASS/FAIL/MISSING per layer with exact test counts, SHA-256 hash, and synced commit hash.
