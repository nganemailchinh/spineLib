# =====================================================================
#  Tai-Spine.ps1
#  Tai toan bo thu muc "Spine Source" tren Google Drive ve may.
#  - Cho NHAP DUONG DAN luu (nho lai cho lan sau).
#  - Tai TUAN TU tung thu muc con: xong cai nay moi qua cai khac.
#  - RESUME nhieu ngay: tat may / mat mang -> chay lai la tai tiep,
#    file da tai xong se tu dong bo qua (so sanh dung luong).
#  - Tai xong het se hoi co muon DON DEP (giai nen zip, xoa mp4, gop thu muc long nhau) khong.
#
#  Cach dung: bam doi vao "Tai-Spine.bat" (khong chay truc tiep file .ps1).
# =====================================================================

$ErrorActionPreference = "Stop"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

# ------------------------- CAU HINH (co the sua) ---------------------
$ScriptDir  = Split-Path -Parent $MyInvocation.MyCommand.Path
$Rclone     = Join-Path $ScriptDir "rclone.exe"
$ConfigFile = Join-Path $ScriptDir "rclone.conf"
$PathFile   = Join-Path $ScriptDir "duong-dan.txt"      # noi nho duong dan da chon
$Remote     = "gdrive"                                  # ten remote da tao o buoc cai dat
$RootId     = "1TfmOOyCvgyn1pz2XcykigA5i-i0wJ0Hs"       # ID thu muc "Spine Source"
$LogDir     = Join-Path $ScriptDir "logs"
# ---------------------------------------------------------------------

function Fail($msg) {
    Write-Host ""
    Write-Host $msg -ForegroundColor Red
    Read-Host "Nhan Enter de thoat"
    exit 1
}

if (-not (Test-Path $Rclone)) {
    Fail "KHONG THAY rclone.exe. Hay tai tai https://rclone.org/downloads/ (ban Windows 64-bit) va chep rclone.exe vao cung thu muc voi file nay."
}
if (-not (Test-Path $ConfigFile)) {
    Fail "CHUA DANG NHAP GOOGLE. Hay bam doi 'Cai-Dat-rclone.bat' truoc de tao rclone.conf, roi chay lai."
}

# ---------- Hoi / nho DUONG DAN luu file tai ve ----------
$defaultDest = Join-Path $ScriptDir "SpineSource"
$savedDest   = ""
if (Test-Path $PathFile) {
    try { $savedDest = ([System.IO.File]::ReadAllText($PathFile)).Trim() } catch { $savedDest = "" }
}
$current = if ($savedDest) { $savedDest } else { $defaultDest }

Write-Host ""
Write-Host "Thu muc se luu file tai ve:" -ForegroundColor Cyan
Write-Host "   $current"
Write-Host "Bam Enter de dung duong dan tren, HOAC go duong dan khac (vd: D:\SpineSource) roi Enter:"
$typed = Read-Host "Duong dan"
if ($typed.Trim()) { $current = $typed.Trim().Trim('"') }
$Dest = $current

try {
    [System.IO.File]::WriteAllText($PathFile, $Dest, (New-Object System.Text.UTF8Encoding($false)))
} catch {}

New-Item -ItemType Directory -Force -Path $Dest   | Out-Null
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

# ---------- Cac tham so chung cho moi lenh rclone ----------
$Common = @(
    "--config", $ConfigFile,
    "--drive-root-folder-id", $RootId,
    "--drive-acknowledge-abuse",   # cho phep tai ca file lon bi Google canh bao
    "--fast-list",                 # liet ke nhanh, it goi API hon (do thu muc lon)
    "--size-only",                 # NHAN DIEN file da co: chi so sanh dung luong -> resume chinh xac
    "--transfers", "4",            # so file tai song song (giam xuong 1 neu hay bi chan)
    "--checkers", "8",
    "--tpslimit", "10",            # gioi han so lenh/giay -> tranh loi "rate limit"
    "--retries", "10",
    "--low-level-retries", "20",
    "--multi-thread-streams", "4"  # tai file lon bang nhieu luong cho nhanh
)

Write-Host ""
Write-Host "Dang lay danh sach thu muc con trong Spine Source..." -ForegroundColor Cyan
$folders = & $Rclone lsf "${Remote}:" --dirs-only --config $ConfigFile --drive-root-folder-id $RootId
if ($LASTEXITCODE -ne 0) {
    Fail "Khong ket noi duoc Google Drive. Kiem tra: da dang nhap dung tai khoan chua? Con mang khong? (chi tiet xem HUONG-DAN.md)"
}
$folders = $folders | ForEach-Object { $_.TrimEnd('/') } | Where-Object { $_ -ne "" }
if (-not $folders) {
    Fail "Khong thay thu muc con nao. Kiem tra lai ID thu muc hoac quyen truy cap tai khoan."
}

$total  = @($folders).Count
$index  = 0
$failed = @()
$startAll = Get-Date

Write-Host ""
Write-Host "Tim thay $total thu muc. Bat dau tai TUAN TU..." -ForegroundColor Green
Write-Host "Che do RESUME: file da tai xong se tu dong bo qua. Tat/mo lai luc nao cung duoc." -ForegroundColor Green
Write-Host "Noi luu: $Dest"
Write-Host "======================================================================="

foreach ($f in $folders) {
    $index++
    $stamp = Get-Date -Format "HH:mm:ss"
    Write-Host ""
    Write-Host "[$index/$total] ($stamp) DANG TAI: $f" -ForegroundColor Yellow

    $target   = Join-Path $Dest $f
    $safeName = ($f -replace '[\\/:*?"<>|]', '_')
    $log      = Join-Path $LogDir ("{0:00}_{1}.log" -f $index, $safeName)

    & $Rclone copy "${Remote}:$f" $target @Common -P --log-file $log --log-level INFO

    if ($LASTEXITCODE -eq 0) {
        Write-Host "[$index/$total] XONG: $f" -ForegroundColor Green
    } else {
        Write-Host "[$index/$total] LOI (ma $LASTEXITCODE): $f  -> xem log: $log" -ForegroundColor Red
        $failed += $f
    }
}

# Quet them cac file le nam ngay o thu muc goc (neu co), khong di vao thu muc con
Write-Host ""
Write-Host "Dang quet cac file le o thu muc goc..." -ForegroundColor Cyan
& $Rclone copy "${Remote}:" $Dest @Common --max-depth 1 -P --log-file (Join-Path $LogDir "00_root-files.log") --log-level INFO

$elapsed = (Get-Date) - $startAll
Write-Host ""
Write-Host "======================================================================="
if ($failed.Count -eq 0) {
    Write-Host ("HOAN TAT! Tat ca {0} thu muc da tai xong. (Thoi gian lan nay: {1:hh\:mm\:ss})" -f $total, $elapsed) -ForegroundColor Green
    Write-Host ""
    $ans = Read-Host "Ban co muon DON DEP ngay bay gio (giai nen zip, xoa mp4, gop thu muc long nhau)? Enter = Co, go 'k' = Khong"
    if ($ans.Trim().ToLower() -ne 'k') {
        $fin = Join-Path $ScriptDir "Hoan-Thien.ps1"
        if (Test-Path $fin) {
            & powershell -NoProfile -ExecutionPolicy Bypass -File $fin -Path $Dest -Auto
        } else {
            Write-Host "Khong thay file Hoan-Thien.ps1 de don dep." -ForegroundColor Red
        }
    } else {
        Write-Host "Bo qua don dep. Khi nao muon, bam doi 'Hoan-Thien.bat'." -ForegroundColor Yellow
    }
} else {
    Write-Host "XONG lan nay nhung con $($failed.Count) thu muc chua tai duoc:" -ForegroundColor Red
    $failed | ForEach-Object { Write-Host "   - $_" -ForegroundColor Red }
    Write-Host ""
    Write-Host "=> Chi can CHAY LAI file nay (co the ngay mai). No se bo qua file da tai va tai tiep phan con thieu." -ForegroundColor Yellow
    Write-Host "   (Neu loi 'quota exceeded' thi doi vai tieng hoac hom sau chay lai.)" -ForegroundColor Yellow
    Write-Host "   LUU Y: Chi bam DON DEP (Hoan-Thien.bat) khi da tai XONG HET." -ForegroundColor Yellow
}
Write-Host ""
Read-Host "Nhan Enter de dong"
