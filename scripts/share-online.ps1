<#
.SYNOPSIS
  Show (or start/stop) the automatic Public HTTPS Quick Tunnel + scannable QR code
  for CUni Exam so anyone on another PC or smartphone (4G/5G/WiFi) can scan and test immediately.

.USAGE
  .\scripts\share-online.ps1         # Ensure stack + tunnel are running, display QR code & copy URL
  .\scripts\share-online.ps1 -Stop   # Stop public tunnel cleanly (keeps local localhost:5173 running)
#>
param(
  [switch]$Stop
)

$ErrorActionPreference = 'Continue'
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
} catch {
  # Ignore if non-interactive host
}

$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot

try {
  if ($Stop) {
    Write-Host "Dang tat Public Tunnel (exam_mvp_tunnel)..." -ForegroundColor Yellow
    & docker compose stop tunnel 2>&1 | Out-Null
    Write-Host "Da tat chia se cong khai. Ban cuc bo van chay tai http://localhost:5173" -ForegroundColor Green
    exit 0
  }

  Write-Host "1/2 Dang dam bao he thong CUni Exam + Public Tunnel dang chay..." -ForegroundColor Cyan
  & docker compose up -d
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Khong the khoi dong Docker stack. Hay kiem tra Docker Desktop dang bat."
    exit 1
  }

  Write-Host "2/2 Dang lay duong link HTTPS cong khai & ma QR (HTTP/2)..." -ForegroundColor Cyan
  $publicUrl = $null
  for ($i = 0; $i -lt 45; $i++) {
    $rawUrl = (& docker exec exam_mvp_tunnel cat /shared/public_url.txt 2>$null | Out-String).Trim()
    if ($rawUrl -match '^https://[a-z0-9-]+\.trycloudflare\.com$') {
      $publicUrl = $rawUrl
      break
    }
    Start-Sleep -Seconds 1
  }

  $qrText = ""
  if ($publicUrl) {
    $qrText = (& docker exec exam_mvp_tunnel cat /shared/qr_ansi.txt 2>$null | Out-String)
  }

  $lanIp = (Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.InterfaceAlias -notmatch 'Loopback|vEthernet|WSL|Docker' -and $_.IPAddress -notmatch '^169\.254\.' -and $_.IPAddress -ne '127.0.0.1' } |
    Select-Object -First 1 -ExpandProperty IPAddress)

  Write-Host ""
  Write-Host "=================================================================" -ForegroundColor Green
  Write-Host "  CUni Exam - QUET MA QR DE MO TREN DIEN THOAI / MAY KHAC!" -ForegroundColor Green
  Write-Host "=================================================================" -ForegroundColor Green
  if ($publicUrl) {
    try {
      Set-Clipboard -Value $publicUrl
      $copiedNote = "(Da tu dong copy vao Clipboard!)"
    } catch {
      $copiedNote = ""
    }
    Write-Host "  Link HTTPS cong khai (4G/WiFi moi noi): $publicUrl $copiedNote" -ForegroundColor Yellow
  } else {
    Write-Host "  Chua thay URL trong 30s. Xem log: docker compose logs tunnel" -ForegroundColor Red
  }
  if ($lanIp) {
    Write-Host "  Link mang WiFi noi bo (LAN):            http://${lanIp}:5173" -ForegroundColor Cyan
  }
  Write-Host "  Link may chu hien tai:                  http://localhost:5173" -ForegroundColor Gray
  Write-Host "-----------------------------------------------------------------" -ForegroundColor DarkGray
  if ($qrText) {
    Write-Host $qrText
    Write-Host "-----------------------------------------------------------------" -ForegroundColor DarkGray
  }
  Write-Host "  Tai khoan demo: teacher@test.com / student@test.com (MK: 123456)" -ForegroundColor White
  Write-Host "  Meo: Co the bam nut 'QR' ngay tren thanh xanh trong web!" -ForegroundColor Cyan
  Write-Host "  De TAT chia se cong khai: .\scripts\share-online.ps1 -Stop" -ForegroundColor DarkYellow
  Write-Host "=================================================================" -ForegroundColor Green
  Write-Host ""
} finally {
  Pop-Location
}
