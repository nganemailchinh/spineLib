# =====================================================================
#  Hoan-Thien.ps1  -  DON DEP sau khi tai xong
#  1) Giai nen moi file .zip trong thu vien.
#     - Zip nam ngay thu muc goc se bung vao thu muc ten sach cua zip.
#     - Zip nam trong thu muc con se bung ngay vao thu muc cha cua zip.
#  2) Xoa tat ca video .mp4 sau khi giai nen.
#  3) Sua ten bo duoi Google export neu co.
#  4) GOP thu muc long nhau:  a > b > cac file   ==>   a > cac file
#
#  CHI CHAY KHI DA TAI XONG HET (dung chay khi Tai-Spine.ps1 con dang tai).
#  Neu bi tat may giua chung, chay lai file nay de tiep tuc don dep.
#  Cach dung: bam doi "Hoan-Thien.bat".
# =====================================================================

param(
    [string]$Path = "",
    [switch]$Auto
)

$ErrorActionPreference = "Stop"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PathFile  = Join-Path $ScriptDir "duong-dan.txt"

# ---------- Xac dinh thu muc can don dep ----------
if (-not $Path) {
    if (Test-Path -LiteralPath $PathFile) {
        try { $Path = ([System.IO.File]::ReadAllText($PathFile)).Trim() } catch { $Path = "" }
    }
}
if (-not $Path) { $Path = Join-Path $ScriptDir "SpineSource" }

if (-not (Test-Path -LiteralPath $Path)) {
    Write-Host "Khong thay thu muc: $Path" -ForegroundColor Red
    if (-not $Auto) { Read-Host "Nhan Enter de thoat" }
    exit 1
}

$RootPath = (Get-Item -LiteralPath $Path).FullName
$RootPath = $RootPath.TrimEnd([char[]]@('\', '/'))
$DriveRoot = ([System.IO.Path]::GetPathRoot($RootPath)).TrimEnd([char[]]@('\', '/'))
if ($RootPath.Equals($DriveRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    Write-Host "Khong duoc chay don dep tren goc o dia: $RootPath" -ForegroundColor Red
    if (-not $Auto) { Read-Host "Nhan Enter de thoat" }
    exit 1
}

Write-Host "Thu muc se don dep: $RootPath" -ForegroundColor Cyan
if (-not $Auto) {
    Write-Host "LUU Y: Buoc nay se giai nen .zip, xoa .zip da giai nen xong, xoa tat ca .mp4, va gop thu muc long nhau." -ForegroundColor Yellow
    Write-Host "Neu bi tat may giua chung, ngay mai chay lai tool nay; cac zip da xong se khong lam lai." -ForegroundColor Yellow
    Write-Host "Chi chay khi da TAI XONG HET. Neu con dang tai, hay dong lai." -ForegroundColor Yellow
    $c = Read-Host "Tiep tuc don dep? Go 'y' de dong y"
    if ($c.Trim().ToLower() -ne 'y') {
        Write-Host "Da huy."
        Read-Host "Nhan Enter de thoat"
        exit 0
    }
}

$script:Stats = [ordered]@{
    ZipsDone         = 0
    ZipsFailed       = 0
    Mp4Deleted       = 0
    Mp4Bytes         = [int64]0
    FlattenedFolders = 0
    RenamedItems     = 0
    CollisionRenamed = 0
    EmptyRemoved     = 0
    MovedItems       = 0
    TempRemoved      = 0
    IdenticalSkipped = 0
}

# ---------- Ham tro giup ----------
# Bo duoi Google export dang: -YYYYMMDDTHHMMSSZ[-so][-so]
function Clean-Name([string]$name) {
    return ($name -replace '-\d{8}T\d{6}Z(-\d+)*$', '').Trim()
}

function Format-Size([int64]$bytes) {
    if ($bytes -ge 1GB) { return ("{0:N2} GB" -f ($bytes / 1GB)) }
    if ($bytes -ge 1MB) { return ("{0:N2} MB" -f ($bytes / 1MB)) }
    if ($bytes -ge 1KB) { return ("{0:N2} KB" -f ($bytes / 1KB)) }
    return "$bytes B"
}

function Normalize-Path([string]$value) {
    return ([System.IO.Path]::GetFullPath($value)).TrimEnd([char[]]@('\', '/'))
}

function Get-ShortPath([string]$fullPath) {
    $norm = Normalize-Path $fullPath
    if ($norm.Equals($RootPath, [System.StringComparison]::OrdinalIgnoreCase)) { return "." }
    if ($norm.StartsWith($RootPath + "\", [System.StringComparison]::OrdinalIgnoreCase)) {
        return $norm.Substring($RootPath.Length + 1)
    }
    return $fullPath
}

function Get-UniqueDestination([string]$targetPath, [bool]$isDirectory) {
    if (-not (Test-Path -LiteralPath $targetPath)) { return $targetPath }

    $parent = Split-Path -Parent $targetPath
    $leaf   = Split-Path -Leaf $targetPath
    if ($isDirectory) {
        $base = $leaf
        $ext  = ""
    } else {
        $base = [System.IO.Path]::GetFileNameWithoutExtension($leaf)
        $ext  = [System.IO.Path]::GetExtension($leaf)
    }

    for ($i = 2; $i -lt 10000; $i++) {
        $candidate = Join-Path $parent ("{0} ({1}){2}" -f $base, $i, $ext)
        if (-not (Test-Path -LiteralPath $candidate)) { return $candidate }
    }

    throw "Khong tao duoc ten khong trung cho: $targetPath"
}

function Test-SameFile([System.IO.FileInfo]$source, [System.IO.FileInfo]$target) {
    if ($source.Length -ne $target.Length) { return $false }

    try {
        $sourceHash = (Get-FileHash -LiteralPath $source.FullName -Algorithm SHA256).Hash
        $targetHash = (Get-FileHash -LiteralPath $target.FullName -Algorithm SHA256).Hash
        return $sourceHash -eq $targetHash
    } catch {
        return $false
    }
}

function Move-ItemSafe([System.IO.FileSystemInfo]$item, [string]$destinationFolder) {
    New-Item -ItemType Directory -Force -Path $destinationFolder | Out-Null

    $target = Join-Path $destinationFolder $item.Name
    if (Test-Path -LiteralPath $target) {
        $targetItem = Get-Item -LiteralPath $target -Force
        if ($item.PSIsContainer -and $targetItem.PSIsContainer) {
            $children = @(Get-ChildItem -LiteralPath $item.FullName -Force -ErrorAction SilentlyContinue)
            foreach ($child in $children) {
                Move-ItemSafe $child $target
            }
            Remove-Item -LiteralPath $item.FullName -Recurse -Force -ErrorAction SilentlyContinue
            return
        }

        if ((-not $item.PSIsContainer) -and (-not $targetItem.PSIsContainer)) {
            if (Test-SameFile ([System.IO.FileInfo]$item) ([System.IO.FileInfo]$targetItem)) {
                Remove-Item -LiteralPath $item.FullName -Force
                $script:Stats["IdenticalSkipped"]++
                return
            }
        }

        $target = Get-UniqueDestination $target ([bool]$item.PSIsContainer)
        $script:Stats["CollisionRenamed"]++
    }

    Move-Item -LiteralPath $item.FullName -Destination $target -Force
    $script:Stats["MovedItems"]++
}

function Remove-MacJunk([string]$folder) {
    if (-not (Test-Path -LiteralPath $folder)) { return }

    $macDirs = @(Get-ChildItem -LiteralPath $folder -Recurse -Force -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq "__MACOSX" })
    foreach ($d in $macDirs) {
        Remove-Item -LiteralPath $d.FullName -Recurse -Force -ErrorAction SilentlyContinue
    }

    $dsFiles = @(Get-ChildItem -LiteralPath $folder -Recurse -Force -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq ".DS_Store" })
    foreach ($f in $dsFiles) {
        Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue
    }
}

function Remove-LeftoverExtractFolders() {
    $temps = @(Get-ChildItem -LiteralPath $RootPath -Recurse -Force -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like "._extract_*" } |
        Sort-Object { $_.FullName.Length } -Descending)

    if ($temps.Count -eq 0) { return }

    Write-Host ""
    Write-Host "Dang don thu muc tam con sot tu lan chay truoc..." -ForegroundColor Cyan
    foreach ($temp in $temps) {
        try {
            Remove-Item -LiteralPath $temp.FullName -Recurse -Force
            $script:Stats["TempRemoved"]++
            Write-Host ("   Xoa tam: {0}" -f (Get-ShortPath $temp.FullName)) -ForegroundColor Gray
        } catch {
            Write-Host ("   [LOI] Khong xoa duoc thu muc tam {0}: {1}" -f (Get-ShortPath $temp.FullName), $_.Exception.Message) -ForegroundColor Red
        }
    }
}

function Get-EffectiveExtractRoot([string]$tempFolder) {
    $current = $tempFolder

    while ($true) {
        Remove-MacJunk $current
        $children = @(Get-ChildItem -LiteralPath $current -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -ne "__MACOSX" -and $_.Name -ne ".DS_Store" })
        $dirs  = @($children | Where-Object { $_.PSIsContainer })
        $files = @($children | Where-Object { -not $_.PSIsContainer })

        if ($dirs.Count -eq 1 -and $files.Count -eq 0) {
            $current = $dirs[0].FullName
            continue
        }
        break
    }

    return $current
}

function Get-ZipDestination([System.IO.FileInfo]$zip) {
    $parent = $zip.Directory.FullName.TrimEnd([char[]]@('\', '/'))

    if ((Normalize-Path $parent).Equals($RootPath, [System.StringComparison]::OrdinalIgnoreCase)) {
        $baseNoExt = [System.IO.Path]::GetFileNameWithoutExtension($zip.Name)
        $cleanBase = Clean-Name $baseNoExt
        if (-not $cleanBase) { $cleanBase = $baseNoExt }
        $cleanBase = $cleanBase.Trim().TrimEnd([char[]]@('.'))
        if (-not $cleanBase) { $cleanBase = "Extracted" }

        $outDir = Join-Path $RootPath $cleanBase
        New-Item -ItemType Directory -Force -Path $outDir | Out-Null
        return $outDir
    }

    return $parent
}

function Expand-ZipClean([System.IO.FileInfo]$zip) {
    $destination = Get-ZipDestination $zip
    $temp = Join-Path $zip.Directory.FullName ("._extract_" + [System.Guid]::NewGuid().ToString("N"))

    Write-Host ("   Giai nen: {0}  ->  {1}" -f (Get-ShortPath $zip.FullName), (Get-ShortPath $destination)) -ForegroundColor Gray

    try {
        New-Item -ItemType Directory -Force -Path $temp | Out-Null
        Expand-Archive -LiteralPath $zip.FullName -DestinationPath $temp -Force

        $sourceRoot = Get-EffectiveExtractRoot $temp
        $items = @(Get-ChildItem -LiteralPath $sourceRoot -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -ne "__MACOSX" -and $_.Name -ne ".DS_Store" })

        foreach ($item in $items) {
            Move-ItemSafe $item $destination
        }

        Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $zip.FullName -Force
        $script:Stats["ZipsDone"]++
        return $true
    } catch {
        Write-Host ("   [LOI] Khong giai nen duoc {0}: {1}" -f (Get-ShortPath $zip.FullName), $_.Exception.Message) -ForegroundColor Red
        Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
        $script:Stats["ZipsFailed"]++
        return $false
    }
}

function Rename-GoogleExportTopItems() {
    Write-Host ""
    Write-Host "Dang kiem tra / sua ten thu muc va file goc..." -ForegroundColor Cyan

    $items = @(Get-ChildItem -LiteralPath $RootPath -Force -ErrorAction SilentlyContinue)
    foreach ($item in $items) {
        $base = if ($item.PSIsContainer) { $item.Name } else { [System.IO.Path]::GetFileNameWithoutExtension($item.Name) }
        $ext  = if ($item.PSIsContainer) { "" } else { [System.IO.Path]::GetExtension($item.Name) }
        $newBase = Clean-Name $base
        if (-not $newBase -or $newBase -eq $base) { continue }

        $newName = "$newBase$ext"
        $newPath = Join-Path $RootPath $newName
        if (Test-Path -LiteralPath $newPath) {
            Write-Host ("   (Bo qua doi ten '{0}' vi da co '{1}')" -f $item.Name, $newName) -ForegroundColor DarkYellow
            continue
        }

        Rename-Item -LiteralPath $item.FullName -NewName $newName
        Write-Host ("   Doi ten: {0}  ->  {1}" -f $item.Name, $newName) -ForegroundColor Gray
        $script:Stats["RenamedItems"]++
    }
}

function Remove-Mp4Files() {
    Write-Host ""
    Write-Host "Dang xoa video .mp4..." -ForegroundColor Cyan

    $mp4s = @(Get-ChildItem -LiteralPath $RootPath -Recurse -Force -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Extension -ieq ".mp4" })

    if ($mp4s.Count -eq 0) {
        Write-Host "   Khong co file .mp4 nao." -ForegroundColor Gray
        return
    }

    foreach ($mp4 in $mp4s) {
        try {
            $script:Stats["Mp4Bytes"] = [int64]$script:Stats["Mp4Bytes"] + [int64]$mp4.Length
            Remove-Item -LiteralPath $mp4.FullName -Force
            $script:Stats["Mp4Deleted"]++
            Write-Host ("   Xoa: {0}" -f (Get-ShortPath $mp4.FullName)) -ForegroundColor Gray
        } catch {
            Write-Host ("   [LOI] Khong xoa duoc {0}: {1}" -f (Get-ShortPath $mp4.FullName), $_.Exception.Message) -ForegroundColor Red
        }
    }
}

function Flatten-Redundant([string]$folder) {
    while (Test-Path -LiteralPath $folder) {
        $children = @(Get-ChildItem -LiteralPath $folder -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -ne "__MACOSX" -and $_.Name -ne ".DS_Store" })
        $dirs  = @($children | Where-Object { $_.PSIsContainer })
        $files = @($children | Where-Object { -not $_.PSIsContainer })

        if ($dirs.Count -ne 1 -or $files.Count -ne 0) { break }

        $inner = $dirs[0]
        $innerItems = @(Get-ChildItem -LiteralPath $inner.FullName -Force -ErrorAction SilentlyContinue)
        Write-Host ("   Gop: {0} <= {1}" -f (Get-ShortPath $folder), $inner.Name) -ForegroundColor Gray

        foreach ($item in $innerItems) {
            Move-ItemSafe $item $folder
        }

        Remove-Item -LiteralPath $inner.FullName -Recurse -Force -ErrorAction SilentlyContinue
        $script:Stats["FlattenedFolders"]++
    }
}

function Flatten-TopFolders() {
    Write-Host ""
    Write-Host "Dang gop thu muc long nhau (a>b>file thanh a>file)..." -ForegroundColor Cyan

    $topDirs = @(Get-ChildItem -LiteralPath $RootPath -Directory -Force -ErrorAction SilentlyContinue)
    if ($topDirs.Count -eq 0) {
        Write-Host "   Khong co thu muc con nao de gop." -ForegroundColor Gray
        return
    }

    foreach ($dir in $topDirs) {
        Flatten-Redundant $dir.FullName
    }
}

function Remove-EmptyFolders() {
    $dirs = @(Get-ChildItem -LiteralPath $RootPath -Directory -Recurse -Force -ErrorAction SilentlyContinue |
        Sort-Object { $_.FullName.Length } -Descending)

    foreach ($dir in $dirs) {
        try {
            $children = @(Get-ChildItem -LiteralPath $dir.FullName -Force -ErrorAction SilentlyContinue)
            if ($children.Count -eq 0) {
                Remove-Item -LiteralPath $dir.FullName -Force
                $script:Stats["EmptyRemoved"]++
            }
        } catch {}
    }
}

# ---------- Buoc 1: Giai nen ZIP (quet de quy) ----------
Remove-LeftoverExtractFolders

Write-Host ""
Write-Host "Dang tim va giai nen file .zip trong toan bo thu vien..." -ForegroundColor Cyan

$failedZipPaths = @{}
$zipPass = 0
while ($true) {
    $zips = @(Get-ChildItem -LiteralPath $RootPath -Recurse -Force -File -ErrorAction SilentlyContinue |
        Where-Object {
            $_.Extension -ieq ".zip" -and
            $_.FullName -notmatch '\\\._extract_' -and
            -not $failedZipPaths.ContainsKey((Normalize-Path $_.FullName))
        } |
        Sort-Object { $_.FullName.Length })

    if ($zips.Count -eq 0) { break }

    $zipPass++
    if ($zipPass -gt 20) {
        Write-Host "   Dung lai vi co qua nhieu lop zip long nhau." -ForegroundColor DarkYellow
        break
    }

    Write-Host ("   Luot {0}: tim thay {1} file .zip" -f $zipPass, $zips.Count) -ForegroundColor Gray
    $successThisPass = 0

    foreach ($zip in $zips) {
        if (Expand-ZipClean $zip) {
            $successThisPass++
        } else {
            $failedZipPaths[(Normalize-Path $zip.FullName)] = $true
        }
    }

    if ($successThisPass -eq 0) { break }
}

if ($script:Stats["ZipsDone"] -eq 0 -and $script:Stats["ZipsFailed"] -eq 0) {
    Write-Host "   Khong co file .zip nao." -ForegroundColor Gray
}

# ---------- Buoc 2: Xoa video mp4 ----------
Remove-Mp4Files

# ---------- Buoc 3: Sua ten thu muc/file goc bi dinh duoi Google export ----------
Rename-GoogleExportTopItems

# ---------- Buoc 4: Gop thu muc long nhau ----------
Flatten-TopFolders

# ---------- Buoc 5: Don rac nho ----------
Remove-MacJunk $RootPath
Remove-EmptyFolders

Write-Host ""
Write-Host "======================================================================="
Write-Host "DON DEP XONG! Thu vien da gon gang hon." -ForegroundColor Green
Write-Host ("Zip da giai nen       : {0}" -f $script:Stats["ZipsDone"]) -ForegroundColor Green
if ($script:Stats["ZipsFailed"] -gt 0) {
    Write-Host ("Zip bi loi            : {0}" -f $script:Stats["ZipsFailed"]) -ForegroundColor Red
}
Write-Host ("Video .mp4 da xoa     : {0} ({1})" -f $script:Stats["Mp4Deleted"], (Format-Size ([int64]$script:Stats["Mp4Bytes"]))) -ForegroundColor Green
Write-Host ("Thu muc da gop        : {0}" -f $script:Stats["FlattenedFolders"]) -ForegroundColor Green
Write-Host ("Ten da sua            : {0}" -f $script:Stats["RenamedItems"]) -ForegroundColor Green
if ($script:Stats["CollisionRenamed"] -gt 0) {
    Write-Host ("Muc bi trung da doi ten: {0}" -f $script:Stats["CollisionRenamed"]) -ForegroundColor DarkYellow
}
if ($script:Stats["IdenticalSkipped"] -gt 0) {
    Write-Host ("File trung giong nhau bo qua: {0}" -f $script:Stats["IdenticalSkipped"]) -ForegroundColor Green
}
if ($script:Stats["EmptyRemoved"] -gt 0) {
    Write-Host ("Thu muc rong da xoa   : {0}" -f $script:Stats["EmptyRemoved"]) -ForegroundColor Green
}
if ($script:Stats["TempRemoved"] -gt 0) {
    Write-Host ("Thu muc tam da xoa    : {0}" -f $script:Stats["TempRemoved"]) -ForegroundColor Green
}
Write-Host ""

if (-not $Auto) {
    Read-Host "Nhan Enter de dong"
}
