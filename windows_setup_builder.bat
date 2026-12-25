@echo off
setlocal enabledelayedexpansion
title SkullNeel's PC Suite - Windows x64 Setup Installer Builder
color 0B

cd /d "%~dp0"

echo ============================================================================
echo   SKULLNEEL'S PC SUITE - WINDOWS x64 STANDALONE INSTALLER BUILDER
echo ============================================================================
echo.

:: Check Node.js & npm availability
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js was not found in PATH. Install Node.js LTS and retry.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)

where npm >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] npm was not found in PATH.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [1/6] Environment detected: Node %NODE_VER%
echo [1/6] Workspace: "%cd%"
echo.

:: Ensure dependencies and electron-builder are installed
if not exist "node_modules\.bin\electron-builder.cmd" (
    echo [2/6] Installing npm dependencies ^(electron-builder not yet installed^)...
    call npm ci
    if %ERRORLEVEL% NEQ 0 (
        echo [ERROR] npm ci failed. Check lockfile, network connection, or permissions.
        if /I not "%~1"=="--nopause" pause
        exit /b 1
    )
) else (
    echo [2/6] Dependencies verified ^(electron-builder ready^).
)
echo.

:: Close any previously built app instance in release\win-unpacked so files aren't locked
taskkill /IM "SkullNeel's PC Suite.exe" /F /T >nul 2>nul
taskkill /IM "sn_telemetry.exe" /F /T >nul 2>nul
if exist "release\win-unpacked" (
    echo [3/6] Cleaning previous win-unpacked staging folder...
    rmdir /s /q "release\win-unpacked" >nul 2>nul
) else (
    echo [3/6] Clean release staging directory ready.
)
echo.

:: Build production frontend bundle & native telemetry helper
echo [4/6] Compiling production UI bundle ^(vite build^) and native helper...
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Production build failed. Aborting setup compilation.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)
echo.

:: Run policy, static audit, and unit test gates before packaging
echo [5/6] Running verify:ac, audit:all, and unit tests...
call npm run verify:ac
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Anti-cheat policy verification failed. Aborting packaging.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)
call npm run audit:all
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Static suite audit failed. Aborting packaging.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)
call npm test
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Unit test suite failed. Aborting packaging.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)
echo.

:: Build standalone x64 Windows NSIS Installer
echo [6/6] Packaging standalone x64 Windows NSIS Setup Installer...
set SN_SIGNING_ACTIVE=0
if not "%WIN_CERT_SHA1%"=="" (
    echo [6/6] Code signing enabled via WIN_CERT_SHA1 ^(SHA-256 + RFC 3161^).
    set SN_SIGNING_ACTIVE=1
) else if not "%CSC_LINK%"=="" (
    echo [6/6] Code signing enabled via CSC_LINK ^(SHA-256 + RFC 3161^).
    set SN_SIGNING_ACTIVE=1
) else if not "%WIN_CSC_LINK%"=="" (
    echo [6/6] Code signing enabled via WIN_CSC_LINK ^(SHA-256 + RFC 3161^).
    set SN_SIGNING_ACTIVE=1
) else (
    echo [6/6] Unsigned local build ^(set WIN_CERT_SHA1 or CSC_LINK to sign^).
    set CSC_IDENTITY_AUTO_DISCOVERY=false
)
call "node_modules\.bin\electron-builder.cmd" --win nsis --x64 --publish never
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERROR] electron-builder failed to compile the x64 NSIS installer.
    echo [TIP] If Windows reported "Cannot create symbolic link", either:
    echo       1. Right-click this .bat and choose "Run as administrator", OR
    echo       2. Enable Windows Settings ^> System ^> For developers ^> Developer Mode.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)

if "%SN_SIGNING_ACTIVE%"=="1" (
    echo [VERIFY] Checking Authenticode signatures and post-sign SHA-256...
    powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\verify-signatures.ps1" -ReleaseDir "%cd%\release"
    if %ERRORLEVEL% NEQ 0 (
        echo [ERROR] Signature verification failed!
        if /I not "%~1"=="--nopause" pause
        exit /b 1
    )
)

echo.
echo ============================================================================
echo   BUILD SUCCESSFUL - x64 STANDALONE INSTALLER GENERATED
echo ============================================================================
for %%F in ("release\*Setup*x64*.exe") do (
    echo   Installer : "%%~fF"
    echo   Size      : %%~zF bytes
)
echo   Output Dir: "%cd%\release"
echo ============================================================================
echo.

if /I not "%~1"=="--nopause" (
    choice /C OE /N /M "Press [O] to open the release folder in Explorer, or [E] to exit: "
    if errorlevel 2 goto :done
    if errorlevel 1 start "" explorer.exe "%cd%\release"
)

:done
exit /b 0
