# INTEX Development Server Startup Script
# This script sets up all required environment variables and starts the dev server

# Set PostgreSQL connection variables
if ([string]::IsNullOrWhiteSpace($env:PGHOST) -or $env:PGHOST -in @('True', 'False')) { $env:PGHOST = 'localhost' }
if ([string]::IsNullOrWhiteSpace($env:PGPORT) -or $env:PGPORT -notmatch '^\d+$' -or [int]$env:PGPORT -lt 1 -or [int]$env:PGPORT -gt 65535) { $env:PGPORT = '5432' }
if ([string]::IsNullOrWhiteSpace($env:PGUSER) -or $env:PGUSER -in @('True', 'False')) { $env:PGUSER = 'postgres' }
if ([string]::IsNullOrWhiteSpace($env:PGDATABASE) -or $env:PGDATABASE -in @('True', 'False')) { $env:PGDATABASE = 'srca_test' }
$env:PGPASSFILE = Join-Path $env:APPDATA 'postgresql\pgpass.conf'

# Generate SESSION_SECRET if not already set
if (-not $env:SESSION_SECRET -or $env:SESSION_SECRET.Length -lt 32) {
  Write-Host "Generating SESSION_SECRET..." -ForegroundColor Cyan
  $bytes = New-Object byte[] 48
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $env:SESSION_SECRET = [Convert]::ToBase64String($bytes)
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "INTEX Development Server" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "Database Configuration:" -ForegroundColor Yellow
Write-Host "  Host: $env:PGHOST"
Write-Host "  Port: $env:PGPORT"
Write-Host "  User: $env:PGUSER"
Write-Host "  Database: $env:PGDATABASE"
Write-Host ""
Write-Host "Press Ctrl+C to stop the server" -ForegroundColor Cyan
Write-Host ""

# Start the server
npm start
