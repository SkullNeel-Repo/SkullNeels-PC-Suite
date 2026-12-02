---
trigger: glob
globs: "electron/**/*.js, build/**, scripts/**, index.html, package.json"
description: "Enforces Electron sandbox, strict CSP, IPC schema validation, anti-cheat guards, and binary integrity."
---

# Electron & Packaging Security Rules

- **WebPreferences Hardening**: Every `BrowserWindow` must enforce `sandbox: true`, `contextIsolation: true`, and `nodeIntegration: false`. Never call `setIgnoreMouseEvents(..., { forward: true })`.
- **Strict Content Security Policy**: Keep `script-src` free of `'unsafe-inline'` and untrusted remote origins in `index.html` and HTML overlay/widget surfaces.
- **IPC Schema & Preload Parity**: Validate all `ipcMain.handle` / `ipcMain.on` payloads via `electron/ipc-validator.js` and maintain strict 1:1 channel parity with `electron/preload.js`. Never expose raw `ipcRenderer` or Node APIs to the renderer.
- **Anti-Cheat Guard Enforcement**: Route destructive file deletions, process termination, firewall/network resets, and uninstaller cleanup through `anticheat-guard.js`. Never weaken OS security (`bcdedit`, HVCI, VBS, Secure Boot, Defender exclusions) or auto-flush RAM during active games.
- **No Untrusted Elevated Paths**: Never compile or execute elevated binaries or scripts from user-writable `%LOCALAPPDATA%` or `%TEMP%`.
- **Binary Integrity**: Always verify `electron/native/sn_telemetry.exe` against its exact 64-char lowercase hex SHA-256 digest in `electron/native/sn_telemetry.sha256` before execution; never use truncated checksums.
