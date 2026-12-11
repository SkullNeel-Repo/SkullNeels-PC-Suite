; SkullNeel's PC Suite — NSIS Custom Installer Hooks
; Stops running app and native telemetry binaries cleanly before overwriting files
; without terminating detached PowerShell updater handoff processes.

!macro customCheckAppRunning
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}" /F'
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /IM "sn_telemetry.exe" /F'
  Sleep 600
!macroend
