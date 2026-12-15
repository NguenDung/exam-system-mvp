<#
.SYNOPSIS
    Back up the PostgreSQL database from the running Docker container to a gzipped SQL dump.
.DESCRIPTION
    Executes pg_dump inside the exam_mvp_postgres container, compresses the output
    using .NET System.IO.Compression.GZipStream (no external gzip binary required),
    writes ./backups/exam_mvp_YYYYMMDD_HHMMSS.sql.gz, and prunes backups older than
    the configured retention window.
#>
[CmdletBinding()]
param(
    [string]$ContainerName = $(if ($env:PG_CONTAINER) { $env:PG_CONTAINER } else { "exam_mvp_postgres" }),
    [string]$PgUser = $(if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { "postgres" }),
    [string]$PgDb = $(if ($env:POSTGRES_DB) { $env:POSTGRES_DB } else { "exam_mvp" }),
    [string]$BackupDir = $(if ($env:BACKUP_DIR) { $env:BACKUP_DIR } else { "./backups" }),
    [int]$RetentionDays = $(if ($env:BACKUP_RETENTION_DAYS) { [int]$env:BACKUP_RETENTION_DAYS } else { 14 })
)

$ErrorActionPreference = "Stop"

if ($RetentionDays -lt 1) {
    throw "RetentionDays must be >= 1 (got $RetentionDays)."
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw "docker CLI was not found on PATH."
}

$isRunning = (& docker inspect -f "{{.State.Running}}" $ContainerName 2>$null)
if ($LASTEXITCODE -ne 0 -or ($isRunning | Out-String).Trim() -ne "true") {
    throw "Container '$ContainerName' is not running. Start the stack before running a backup."
}

$resolvedBackupDir = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $BackupDir))
if (-not (Test-Path -LiteralPath $resolvedBackupDir)) {
    New-Item -ItemType Directory -Force -Path $resolvedBackupDir | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$fileName = "${PgDb}_${timestamp}.sql.gz"
$outputPath = Join-Path $resolvedBackupDir $fileName
$tempPath = "$outputPath.tmp"

Write-Host "[BACKUP] Starting pg_dump for database '$PgDb' from container '$ContainerName'..."

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = "docker"
$psi.Arguments = "exec $ContainerName pg_dump -U $PgUser -d $PgDb --clean --if-exists"
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true

$proc = New-Object System.Diagnostics.Process
$proc.StartInfo = $psi

$fileStream = $null
$gzipStream = $null
try {
    if (-not $proc.Start()) {
        throw "Failed to start docker exec pg_dump process."
    }

    $stderrTask = $proc.StandardError.ReadToEndAsync()

    $fileStream = [System.IO.File]::Create($tempPath)
    $gzipStream = New-Object System.IO.Compression.GZipStream($fileStream, [System.IO.Compression.CompressionLevel]::Optimal)
    $proc.StandardOutput.BaseStream.CopyTo($gzipStream)
    $gzipStream.Dispose()
    $gzipStream = $null
    $fileStream.Dispose()
    $fileStream = $null

    $proc.WaitForExit()
    $stderrOutput = $stderrTask.GetAwaiter().GetResult()

    if ($proc.ExitCode -ne 0) {
        if (Test-Path -LiteralPath $tempPath) {
            Remove-Item -LiteralPath $tempPath -Force
        }
        throw "pg_dump failed with exit code $($proc.ExitCode): $stderrOutput"
    }

    Move-Item -LiteralPath $tempPath -Destination $outputPath -Force
}
catch {
    if ($null -ne $gzipStream) { $gzipStream.Dispose() }
    if ($null -ne $fileStream) { $fileStream.Dispose() }
    if (Test-Path -LiteralPath $tempPath) {
        Remove-Item -LiteralPath $tempPath -Force -ErrorAction SilentlyContinue
    }
    throw
}
finally {
    $proc.Dispose()
}

$backupInfo = Get-Item -LiteralPath $outputPath
if ($backupInfo.Length -le 0) {
    Remove-Item -LiteralPath $outputPath -Force -ErrorAction SilentlyContinue
    throw "Generated backup file '$outputPath' is empty."
}

Write-Host "[BACKUP] Created $outputPath ($($backupInfo.Length) bytes)"

$cutoff = (Get-Date).AddDays(-$RetentionDays)
$expiredFiles = Get-ChildItem -LiteralPath $resolvedBackupDir -Filter "*.sql.gz" -File |
    Where-Object { $_.LastWriteTime -lt $cutoff }

$prunedCount = 0
foreach ($file in $expiredFiles) {
    Remove-Item -LiteralPath $file.FullName -Force
    $prunedCount++
}

Write-Host "[BACKUP] Retention policy ($RetentionDays days): pruned $prunedCount old backup file(s)."
