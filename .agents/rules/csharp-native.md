---
trigger: glob
globs: "electron/engines/telemetry_native.cs, electron/engines/telemetry-service.js"
description: "Enforces 100% user-mode C# telemetry APIs, minimal handle flags, PE metadata/icon, and build verification."
---

# C# Native Helper Rules (`sn_telemetry.exe`)

- **100% User-Mode APIs Only**: Use only documented user-mode interfaces (ETW via `Performance Log Users`, NVML, ACPI/WMI, read-only MAHM shared memory). Zero kernel drivers, `.sys`, `WinRing0`, DLL injection, `SetWindowsHookEx`, `ReadProcessMemory`, or `WriteProcessMemory`.
- **Minimal Process Handle Flags**: Request only `PROCESS_QUERY_LIMITED_INFORMATION` (or `PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION` solely for explicit user-triggered memory trims). Never use `PROCESS_ALL_ACCESS`.
- **Zero `Add-Type` / User-Writable Exec**: Never reintroduce PowerShell `Add-Type` P/Invoke compilation, and never compile or run elevated binaries from `%LOCALAPPDATA%` or `%TEMP%`.
- **PE Metadata & Icon Embedding**: Ensure `sn_telemetry.exe` embeds full PE assembly metadata (`AssemblyTitle`, `AssemblyProduct`, `AssemblyVersion`) and the application icon (`public/favicon.ico`) during compilation.
- **Mandatory Verification**: After any edit to `telemetry_native.cs` or `telemetry-service.js`, run `/native-build-check` to rebuild and verify the exact 64-char lowercase SHA-256 stamp.
