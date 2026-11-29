@echo off
title "SkullNeel's PC Suite"
cd /d "%~dp0"
if not exist "dist\index.html" (
    echo Building UI assets...
    call npm run build
)
echo Starting SkullNeel's PC Suite...
call npx electron .
