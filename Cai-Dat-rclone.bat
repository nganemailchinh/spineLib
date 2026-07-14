@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   CAI DAT RCLONE  (chi lam 1 lan de dang nhap Google)
echo ============================================================
echo.
if not exist "%~dp0rclone.exe" (
  echo [LOI] Chua co rclone.exe trong thu muc nay.
  echo.
  echo   1. Vao: https://rclone.org/downloads/
  echo   2. Tai ban "Windows - Intel/AMD - 64 Bit"
  echo   3. Giai nen, chep file rclone.exe vao CHINH thu muc nay
  echo   4. Chay lai file Cai-Dat-rclone.bat nay
  echo.
  pause
  exit /b 1
)

echo Lam theo cac buoc (xem chi tiet trong HUONG-DAN.md):
echo.
echo   n                -^> tao remote moi
echo   gdrive           -^> dat ten la  gdrive
echo   drive            -^> chon loai  "Google Drive"
echo   (Enter)          -^> bo trong client_id
echo   (Enter)          -^> bo trong client_secret
echo   2                -^> scope = chi doc (drive.readonly)
echo   (Enter)          -^> bo trong root_folder_id
echo   (Enter)          -^> bo trong service_account_file
echo   n                -^> khong sua nang cao (Edit advanced config)
echo   y                -^> Use web browser to authenticate = Yes
echo   ^>^> Trinh duyet se mo ra: DANG NHAP DUNG TAI KHOAN GOOGLE co thu muc nay ^<^<
echo   y                -^> xac nhan remote
echo   q                -^> thoat (Quit config)
echo.
pause
"%~dp0rclone.exe" config --config "%~dp0rclone.conf"
echo.
echo ============================================================
echo   Neu ban thay dong remote ten "gdrive" la DA XONG.
echo   Gio bam doi "Tai-Spine.bat" de bat dau tai.
echo ============================================================
pause
