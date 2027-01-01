<#
.SYNOPSIS
  Sao lưu PostgreSQL định dạng custom kèm SHA-256 checksum và xoay vòng lưu trữ (ISO 27001 A.8.13).
.DESCRIPTION
  Không bao giờ in DATABASE_URL hoặc mật khẩu ra console.
.PARAMETER DatabaseUrl
  Chuỗi kết nối PostgreSQL. Mặc định đọc từ biến môi trường $env:DATABASE_URL.
.PARAMETER BackupDir
  Thư mục lưu file sao lưu. Mặc định: ./backups.
.PARAMETER RetentionDays
  Số ngày giữ bản sao lưu trước khi xóa tự động. Mặc định: 30.
#>
[CmdletBinding()]
param(
    [string]$DatabaseUrl = $env:DATABASE_URL,
    [string]$BackupDir = "./backups",
    [ValidateRange(0, 3650)]
    [int]$RetentionDays = 30
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    Write-Error "DATABASE_URL is required (pass -DatabaseUrl or set env var DATABASE_URL)."
    exit 1
}

if (-not (Get-Command "pg_dump" -ErrorAction SilentlyContinue)) {
    Write-Error "pg_dump command not found in PATH. Install PostgreSQL client tools first."
    exit 1
}

# Strip SQLAlchemy driver suffix silently for pg_dump compatibility
$pgUrl = $DatabaseUrl -replace '^postgresql\+(asyncpg|psycopg)://', 'postgresql://'

if (-not (Test-Path -Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
}

$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$backupFile = Join-Path -Path $BackupDir -ChildPath "vn_kts_${timestamp}.dump"
$checksumFile = "${backupFile}.sha256"

Write-Host "Starting PostgreSQL backup to $backupFile..."
& pg_dump --format=custom --no-owner --no-acl --file $backupFile $pgUrl
if ($LASTEXITCODE -ne 0) {
    Write-Error "pg_dump failed with exit code $LASTEXITCODE."
    exit $LASTEXITCODE
}

$hash = Get-FileHash -Path $backupFile -Algorithm SHA256
$leafName = Split-Path -Path $backupFile -Leaf
"$($hash.Hash.ToLowerInvariant())  $leafName" | Set-Content -Path $checksumFile -Encoding ascii

Write-Host "Backup created and SHA-256 checksum written to $checksumFile."

$cutoff = (Get-Date).ToUniversalTime().AddDays(-$RetentionDays)
$oldFiles = Get-ChildItem -Path $BackupDir -File | Where-Object {
    ($_.Name -like "vn_kts_*.dump" -or $_.Name -like "vn_kts_*.dump.sha256") -and $_.LastWriteTimeUtc -lt $cutoff
}

foreach ($file in $oldFiles) {
    Remove-Item -Path $file.FullName -Force
    Write-Host "Removed expired backup artifact: $($file.Name)"
}

Write-Host "Backup completed successfully."
