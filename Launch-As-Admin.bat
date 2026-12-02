@echo off
title "SkullNeel's PC Suite (Elevated)"
cd /d "%~dp0"
if not exist "dist\index.html" (
    echo Building UI assets...
    call npm run build
)
set "SUITE_DIR=%~dp0"
powershell -NoProfile -Command "Start-Process -FilePath 'cmd.exe' -ArgumentList '/c npx electron .' -WorkingDirectory $env:SUITE_DIR -Verb RunAs"
