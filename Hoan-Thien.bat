@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   DON DEP SAU TAI  (giai nen zip, xoa mp4, gop thu muc)
echo   * Chi chay khi da TAI XONG HET *
echo ============================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Hoan-Thien.ps1"
