@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   TAI SPINE SOURCE - Bat dau tai (co the mat vai tieng)
echo ============================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Tai-Spine.ps1"
