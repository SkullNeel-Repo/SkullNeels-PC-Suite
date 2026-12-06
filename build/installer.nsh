; SkullNeel's PC Suite — Smart Commercial NSIS Installer & Uninstaller Lifecycle
; - Auto-detects prior installs (HKLM/HKCU + UninstallString parent fallback + legacy local folder)
; - Auto-closes active main app & sn_telemetry.exe cleanly with zero popup unless OS blocks exit
; - Silently uninstalls old installation (preserving user data in %LOCALAPPDATA%\PCCleanerSuite)
;   and scrubs any leftover/conflicting binaries before fresh extraction
; - Repairs Windows 11 Start Menu indexing (NotContentIndexed), purges Electron.lnk collisions,
;   and registers AppUserModelId & Toast Notification settings cleanly

!macro _SN_CLOSE_RUNNING_PROCS
  DetailPrint "Checking for active ${PRODUCT_NAME} processes..."

  StrCpy $R1 0
  ${Do}
    IntOp $R1 $R1 + 1
    nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""`
    Pop $R0
    nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "IMAGENAME eq sn_telemetry.exe" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"sn_telemetry.exe\""`
    Pop $R2

    ${If} $R0 != 0
    ${AndIf} $R2 != 0
      ${ExitDo}
    ${EndIf}

    DetailPrint "Auto-closing active ${PRODUCT_NAME} & telemetry services..."
    ; Graceful close first, then image-only force kill WITHOUT /T so NSIS never kills its own process tree
    nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $R3
    Sleep 400
    nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}" /F`
    Pop $R3
    nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "sn_telemetry.exe" /F`
    Pop $R3
    Sleep 600

    ${If} $R1 >= 6
      ${ExitDo}
    ${EndIf}
  ${Loop}

  ; Final check after 6 attempts — retry prompt only if Windows refuses termination
  ${Do}
    nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""`
    Pop $R0
    nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "IMAGENAME eq sn_telemetry.exe" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"sn_telemetry.exe\""`
    Pop $R2

    ${If} $R0 != 0
    ${AndIf} $R2 != 0
      ${ExitDo}
    ${EndIf}

    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY +2
    Quit
    nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $R3
    Sleep 400
    nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}" /F`
    Pop $R3
    nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "sn_telemetry.exe" /F`
    Pop $R3
    Sleep 700
  ${Loop}
!macroend

!macro _SN_CLEAR_NOT_INDEXED FILE_PATH
  ${If} "${FILE_PATH}" != ""
  ${AndIf} ${FileExists} "${FILE_PATH}"
    System::Call 'kernel32::GetFileAttributesW(w "${FILE_PATH}") i .r0'
    ${If} $0 != -1
      IntOp $1 $0 & 0x2000 ; FILE_ATTRIBUTE_NOT_CONTENT_INDEXED
      ${If} $1 != 0
        IntOp $2 0x2000 ~
        IntOp $0 $0 & $2
        System::Call 'kernel32::SetFileAttributesW(w "${FILE_PATH}", i r0)'
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

!macro customCheckAppRunning
  !insertmacro _SN_CLOSE_RUNNING_PROCS
!macroend

!macro customHeader
  ; Skip synchronous whole-EXE CRC pass before creating the wizard window so setup opens promptly on double-click;
  ; the embedded 7z archive already verifies per-file CRC32 integrity during extraction.
  CRCCheck off
!macroend

!ifndef BUILD_UNINSTALLER
  !macro _SN_EXTRACT_FIRST_QUOTED OUT_VAR IN_STR
    StrCpy ${OUT_VAR} ""
    StrLen $R7 "${IN_STR}"
    ${If} $R7 > 2
      StrCpy $R8 "${IN_STR}" 1 0
      ${If} $R8 == '"'
        StrCpy $R9 1
        ${DoWhile} $R9 < $R7
          StrCpy $R8 "${IN_STR}" 1 $R9
          ${If} $R8 == '"'
            IntOp $R6 $R9 - 1
            StrCpy ${OUT_VAR} "${IN_STR}" $R6 1
            ${ExitDo}
          ${EndIf}
          IntOp $R9 $R9 + 1
        ${Loop}
      ${EndIf}
    ${EndIf}
  !macroend

  !macro _SN_SCRUB_STALE_DIR TARGET_DIR
    ${If} "${TARGET_DIR}" != ""
      ${If} ${FileExists} "${TARGET_DIR}\${APP_EXECUTABLE_FILENAME}"
      ${OrIf} ${FileExists} "${TARGET_DIR}\resources\app.asar"
      ${OrIf} ${FileExists} "${TARGET_DIR}\Uninstall ${PRODUCT_FILENAME}.exe"
        DetailPrint "Removing conflicting old files in ${TARGET_DIR}..."
        RMDir /r "${TARGET_DIR}\resources"
        RMDir /r "${TARGET_DIR}\locales"
        RMDir /r "${TARGET_DIR}\swiftshader"
        Delete "${TARGET_DIR}\${APP_EXECUTABLE_FILENAME}"
        Delete "${TARGET_DIR}\Uninstall ${PRODUCT_FILENAME}.exe"
        Delete "${TARGET_DIR}\uninstallerIcon.ico"
        Delete "${TARGET_DIR}\*.dll"
        Delete "${TARGET_DIR}\*.pak"
        Delete "${TARGET_DIR}\*.dat"
        Delete "${TARGET_DIR}\*.bin"
        Delete "${TARGET_DIR}\*.ico"
        Delete "${TARGET_DIR}\LICENSES*"
        Delete "${TARGET_DIR}\LICENSE*"
        Delete "${TARGET_DIR}\version"
      ${EndIf}
    ${EndIf}
  !macroend

  !macro _SN_CLEAN_UPGRADE_LEFTOVERS
    ; If a prior uninstaller returned non-zero, make sure active locks are killed cleanly and continue
    ${If} $R0 != 0
      !insertmacro _SN_CLOSE_RUNNING_PROCS
      ClearErrors
    ${EndIf}

    ; Scrub any leftover files from incomplete prior installs or manual copies in $INSTDIR
    !insertmacro _SN_SCRUB_STALE_DIR "$INSTDIR"

    ; Switch to CurrentUser temporarily to scrub stale per-user install copies & conflicting shortcuts
    SetShellVarContext current
    StrCpy $R4 "$LOCALAPPDATA\Programs\skullneels-pc-suite"
    ${If} $R4 != "$INSTDIR"
      !insertmacro _SN_SCRUB_STALE_DIR "$R4"
    ${EndIf}

    Delete "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
    ${If} ${FileExists} "$SMPROGRAMS\Electron.lnk"
      nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "try { $$w = New-Object -ComObject WScript.Shell; $$s = $$w.CreateShortcut('$SMPROGRAMS\Electron.lnk'); if ($$s.TargetPath -match 'node_modules\\electron' -or $$s.Description -eq 'Electron') { Remove-Item -LiteralPath '$SMPROGRAMS\Electron.lnk' -Force -ErrorAction SilentlyContinue } } catch {}"`
      Pop $R4
    ${EndIf}

    ${If} $installMode == "all"
      SetShellVarContext all
    ${EndIf}
  !macroend

  !macro customInit
    StrCpy $R1 ""
    ReadRegStr $R1 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $R1 == ""
      ReadRegStr $R2 HKLM "${UNINSTALL_REGISTRY_KEY}" UninstallString
      ${If} $R2 != ""
        !insertmacro _SN_EXTRACT_FIRST_QUOTED $R3 "$R2"
        ${If} $R3 != ""
          ${GetParent} "$R3" $R1
        ${EndIf}
      ${EndIf}
    ${EndIf}
    ${If} $R1 == ""
      ReadRegStr $R1 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${EndIf}
    ${If} $R1 != ""
    ${AndIf} ${FileExists} "$R1\*.*"
      StrCpy $INSTDIR "$R1"
    ${EndIf}
  !macroend

  !macro customUnInstallCheck
    !insertmacro _SN_CLEAN_UPGRADE_LEFTOVERS
  !macroend

  !macro customUnInstallCheckCurrentUser
    !insertmacro _SN_CLEAN_UPGRADE_LEFTOVERS
  !macroend

  !macro customInstall
    WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"

    ${IfNot} ${FileExists} "$newStartMenuLink"
      CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      ClearErrors
    ${EndIf}
    !insertmacro _SN_CLEAR_NOT_INDEXED "$newStartMenuLink"
    !insertmacro _SN_CLEAR_NOT_INDEXED "$newDesktopLink"
    ${If} ${FileExists} "$newStartMenuLink"
      WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
    ${EndIf}

    StrCpy $R0 "$INSTDIR\resources\app.asar.unpacked\dist\favicon.ico"
    ${IfNot} ${FileExists} "$R0"
      StrCpy $R0 "$INSTDIR\uninstallerIcon.ico"
    ${EndIf}
    ${IfNot} ${FileExists} "$R0"
      StrCpy $R0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ${EndIf}

    WriteRegStr HKCU "Software\Classes\AppUserModelId\${APP_ID}" "DisplayName" "${PRODUCT_NAME}"
    WriteRegStr HKCU "Software\Classes\AppUserModelId\${APP_ID}" "IconUri" "$R0"
    WriteRegStr HKCU "Software\Classes\AppUserModelId\${APP_ID}" "IconBackgroundColor" "FF07090D"
    WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Notifications\Settings\${APP_ID}" "ShowInActionCenter" 1
    WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Notifications\Settings\${APP_ID}" "Enabled" 1

    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Electron"
    nsExec::Exec `"$SYSDIR\schtasks.exe" /delete /tn "SkullNeelAppAutostart" /f`
    Pop $R4

    ; Clean up 7z-out staging and embedded archive during progress stage before Finish page appears
    RMDir /r "$PLUGINSDIR\7z-out"
    Delete "$PLUGINSDIR\app-*.7z"
    Delete "$PLUGINSDIR\app-*.zip"

    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  !macroend

  !macro customFinishPage
    Function _snFinishLeave
      HideWindow
      System::Call 'user32::ShowWindow(p $HWNDPARENT, i 0)'
    FunctionEnd

    !ifndef HIDE_RUN_AFTER_FINISH
      Function StartApp
        HideWindow
        System::Call 'user32::ShowWindow(p $HWNDPARENT, i 0)'
        ${if} ${isUpdated}
          StrCpy $1 "--updated"
        ${else}
          StrCpy $1 ""
        ${endif}
        ${If} ${FileExists} "$appExe"
          SetOutPath "$INSTDIR"
          ${If} $1 != ""
            Exec '"$appExe" $1'
          ${Else}
            Exec '"$appExe"'
          ${EndIf}
        ${Else}
          ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
        ${EndIf}
      FunctionEnd

      !define MUI_FINISHPAGE_RUN
      !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
    !endif

    !define MUI_PAGE_CUSTOMFUNCTION_LEAVE _snFinishLeave
    !insertmacro MUI_PAGE_FINISH
  !macroend
!else
  !macro customUnInstall
    !insertmacro _SN_CLOSE_RUNNING_PROCS

    nsExec::Exec `"$SYSDIR\schtasks.exe" /delete /tn "SkullNeelPCSuiteAutoStart" /f`
    Pop $R4
    nsExec::Exec `"$SYSDIR\schtasks.exe" /delete /tn "SkullNeelAppAutostart" /f`
    Pop $R4
    nsExec::Exec `"$SYSDIR\schtasks.exe" /delete /tn "SkullNeelMaintenance" /f`
    Pop $R4

    ${ifNot} ${isUpdated}
      DeleteRegKey HKCU "Software\Classes\AppUserModelId\${APP_ID}"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Electron"

      SetShellVarContext current
      Delete "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"
      Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endif}
    ${endif}

    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  !macroend
!endif
