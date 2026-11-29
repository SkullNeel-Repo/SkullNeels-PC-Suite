@echo off
title "SkullNeel's PC Suite (Elevated)"
cd /d "%~dp0"
if not exist "dist\index.html" (
    echo Building UI assets...
    call npm run build
)
powershell -NoProfile -Command "Start-Process cmd.exe -ArgumentList '/c npx electron .' -WorkingDirectory '%~dp0' -Verb RunAs"
