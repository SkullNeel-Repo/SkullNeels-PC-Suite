# ANTI-CHEAT SAFETY & SYSTEM INTEGRITY POLICY

**Scope:** Non-negotiable engineering standard governing every module in **SkullNeel's PC Suite**, including `electron/`, `electron/engines/`, `electron/native/`, `build/installer.nsh`, `src/`, build/packaging scripts, and all future features.

No feature, optimization, telemetry collector, or UI overlay may violate any rule in this document.

---

## 1. 100% User-Mode Architecture (Zero Kernel Drivers)
- **Forbidden:** Bundling, installing, loading, signing, or communicating with any kernel-mode driver (`.sys`), including WinRing0, inpoutx64, PawnIO, custom MSR/PCI I/O drivers, or `CreateService` / `sc create` driver registrations.
- **Permitted Telemetry Only:**
  - Windows Event Tracing (ETW) in user mode via built-in `Performance Log Users` (`S-1-5-32-559`).
  - Official user-mode vendor APIs (e.g., NVML, ADL/ADLX, DXGI/PDH counters).
  - Read-only ACPI/WMI queries and optional read-only shared memory (`MAHMSharedMemory`) without injecting into third-party processes.

## 2. Zero Code Injection, Hooking, or Foreign Memory Access
- **Strictly Forbidden Win32/Native APIs:**
  - `ReadProcessMemory`, `WriteProcessMemory`, `NtReadVirtualMemory`, `NtWriteVirtualMemory`
  - `VirtualAllocEx`, `VirtualProtectEx`, `CreateRemoteThread`, `NtCreateThreadEx`, `QueueUserAPC`, `SetThreadContext`
  - `SetWindowsHookEx` / `SetWindowsHookExA` / `SetWindowsHookExW` (global keyboard/mouse hooks)
  - DirectX / Vulkan / OpenGL `Present` / `SwapBuffers` hooking, Detours/MinHook, or DLL injection of any kind.
- **HUD & Overlay Isolation:**
  - All overlays (`electron/overlay.js`, `electron/tray.js`, `electron/hud-layout.js`) MUST remain standalone transparent Electron `BrowserWindow`s with `sandbox: true`, `contextIsolation: true`, and `nodeIntegration: false`, and `setIgnoreMouseEvents(true)` strictly **WITHOUT** `{ forward: true }` global mouse-forwarding hooks.

## 3. Least-Privilege Process Handles & Memory Discipline
- Never call `OpenProcess` with `PROCESS_ALL_ACCESS` (`0x1F0FFF`) or any `PROCESS_VM_*` flag (`PROCESS_VM_READ`, `PROCESS_VM_WRITE`, `PROCESS_VM_OPERATION`).
- Working-set trimming (`EmptyWorkingSet`) MUST:
  - Request only `PROCESS_SET_QUOTA (0x0100) | PROCESS_QUERY_LIMITED_INFORMATION (0x1000)`.
  - Skip `PID <= 4`, the current process PID, the active foreground window PID, and every process/path matched by `electron/engines/anticheat-guard.js`.
  - Never execute automatically when **Gaming Ultra Mode** is activated or during scheduled gameplay (to avoid in-game page-fault stutter and anti-cheat handle scans).

## 4. Mandatory Centralized Anti-Cheat & Game Denylist
- `electron/engines/anticheat-guard.js` is the **single source of truth** for protected process names, service names, registry keys, and filesystem paths.
- Minimum mandatory protection list:
  - **Anti-Cheats:** Riot Vanguard (`vgc`, `vgk`, `vgtray`, `vanguard*`), FACEIT (`faceit*`), EasyAntiCheat (`easyanticheat*`, `eac*`), BattlEye (`beservice*`, `bedaisy*`, `beclient*`, `battleye*`), Ricochet, PunkBuster (`pnkbstr*`), nProtect / GameGuard, XIGNCODE (`xhunter*`, `wellbia*`), HoYoKProtect / mhyprot, SGuard / TenProtect, EQU8, NEAC, Akros, Esportal, Challengermode, FairFight.
  - **Game Launchers & Libraries:** Steam (`steam*`, `steamapps`), Riot Games, Epic Games, Battle.net, EA Desktop / Origin, Ubisoft Connect, GOG Galaxy, Xbox / GamingServices / WindowsApps.
  - **OS Core & Security:** `System`, `Registry`, `smss`, `csrss`, `wininit`, `services`, `lsass`, `lsaiso`, `dwm`, `audiodg`, `MsMpEng`, `NisSrv`, `SecurityHealth*`, `SmartScreen`.
- Every destructive or intrusive subsystem MUST enforce `anticheat-guard.js`:
  - `electron/engines/optimizer.js` (RAM trim, services, startup, Gaming Ultra Mode)
  - `electron/engines/scheduler.js` (silent maintenance script generation)
  - `electron/engines/cleaner.js` (temp/cache deletion)
  - `electron/engines/network.js` (process termination & firewall blocking)
  - `electron/engines/uninstaller.js` (leftover file/registry scanning & deletion)
  - `electron/engines/telemetry_native.cs` (read-only foreground/ETW telemetry only)

## 5. Zero OS Security or Boot Integrity Weakening
- **Strictly Forbidden Operations:**
  - Running `bcdedit` or modifying boot configuration (`hypervisorlaunchtype`, `vsmlaunchtype`, `testsigning`, `nointegritychecks`, `debug`).
  - Disabling or tampering with HVCI (Memory Integrity), VBS, Core Isolation, Kernel-mode Hardware-enforced Stack Protection, Secure Boot, or TPM.
  - Disabling Windows Defender real-time protection or adding Defender exclusions (`Add-MpPreference`, `Set-MpPreference`).
  - Shipping aggressive "Registry Cleaners" that scan/delete unrelated OS registry hives.

## 6. Zero-Idle Background Footprint & Clean Lifecycle
- Native telemetry (`sn_telemetry.exe`) MUST terminate completely when the main window is hidden/minimized and both overlays are disabled (`0%` idle CPU).
- `PersistentPsWorker` MUST auto-terminate after idle timeout so background tray mode holds `0 MB` PowerShell RAM.
- No hidden services, kernel hooks, or undocumented persistence mechanisms.

## 7. Binary Integrity & No Elevated User-Writable Execution
- Never compile or execute unsigned binaries or scripts stored in user-writable locations (`%LOCALAPPDATA%`, `%APPDATA%`, `%TEMP%`) under elevated Administrator privileges.
- `sn_telemetry.exe` MUST be verified against a full 64-character SHA-256 binary digest before launch when packaged or elevated.

## 8. Mandatory Automated Policy Gate
- `npm run verify:ac` (`scripts/verify-anticheat-policy.js`) MUST pass with exit code `0` before every Git commit, pull request, and release build.
- Rules **1, 2, and 5** have **zero exceptions**. Any failure blocks release.
