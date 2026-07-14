@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   THU VIEN SPINE - xem, tim, mo thu muc asset
echo ============================================================
echo.
node "%~dp0spine-library-browser\server.js"
echo.
pause
