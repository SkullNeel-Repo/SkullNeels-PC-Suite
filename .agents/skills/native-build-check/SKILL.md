---
name: native-build-check
description: >-
  Rebuilds the C# user-mode telemetry helper (`sn_telemetry.exe`), validates its
  exact 64-char SHA-256 stamp byte-for-byte, and runs `npm run verify:ac` when
  present. Use after any edit to `telemetry_native.cs` or `telemetry-service.js`.
---

# Native Build & Integrity Check

Verify `sn_telemetry.exe` compiles cleanly and matches its 64-char lowercase SHA-256 stamp.

## Steps

1. **Compile prebuilt helper**:
   ```powershell
   npm run build:native
   ```
2. **Verify binary & 64-char SHA-256 match**:
   ```powershell
   $exe = "electron/native/sn_telemetry.exe"
   $shaFile = "electron/native/sn_telemetry.sha256"
   if (!(Test-Path $exe) -or !(Test-Path $shaFile)) { throw "Missing native binary or sha256 stamp" }
   $actual = (Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant()
   $recorded = (Get-Content $shaFile -Raw).Trim()
   if ($recorded -notmatch '^[0-9a-f]{64}$') { throw "Invalid SHA-256 format (expected 64 lowercase hex chars): '$recorded'" }
   if ($actual -ne $recorded) { throw "SHA-256 mismatch: exe=$actual stamp=$recorded" }
   Write-Output "PASS: sn_telemetry.exe SHA-256 = $actual"
   ```
3. **Run anti-cheat verification (once present)**:
   Check `package.json` for `"verify:ac"` and, if defined, run:
   ```powershell
   npm run verify:ac
   ```
4. **Stop on any failure**: Never truncate checksums or ignore a failing build/hash check.
