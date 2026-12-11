; SkullNeel's PC Suite — NSIS Custom Installer Hooks
; Compatibility: Clean in-place upgrades from v1.2.0 through v1.4.4 -> v2.0.0+ (interactive & /S silent mode).
; Anti-Cheat & Updater Safety:
;   - Image-only process stop (never tree-kill) so detached PowerShell updater handoffs are NEVER terminated.
;   - Preserves %LOCALAPPDATA%\SkullNeelsPCSuite user settings, DNS profiles, game profiles, and config ledger.

!macro customCheckAppRunning
  ; Stop only the Suite Electron process and its user-mode telemetry helper by exact image name.
  ; Never terminate parent or child process trees here because v1.4.x/v2.0.0 1-click updates spawn
  ; this installer from a detached PowerShell handoff that waits for NSIS exit to relaunch the Suite.
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}" /F'
  Pop $0
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /IM "sn_telemetry.exe" /F'
  Pop $0
  Sleep 500
!macroend

!macro customUnInit
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}" /F'
  Pop $0
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /IM "sn_telemetry.exe" /F'
  Pop $0
  Sleep 400
!macroend
