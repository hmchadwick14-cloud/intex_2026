# INTEX Development Server Startup Script
# Stops any server already running on the app's port, sets the database settings,
# asks for the database password if it isn't set, and starts the dev server.
# Run it from the project folder:  .\start-dev.ps1

# Set PostgreSQL connection variables (keeps any values already set in this terminal)
if (-not $env:PGHOST) { $env:PGHOST = "localhost" }
if (-not $env:PGPORT) { $env:PGPORT = "5432" }
if (-not $env:PGUSER) { $env:PGUSER = "postgres" }
if (-not $env:PGDATABASE) { $env:PGDATABASE = "srca_test" }
$appPort = if ($env:PORT) { [int]$env:PORT } else { 8080 }

# Ask for the database password once per terminal (it is not saved anywhere)
$passFile = Join-Path $env:APPDATA 'postgresql\pgpass.conf'
if (-not $env:PGPASSWORD -and -not (Test-Path $passFile)) {
  $secure = Read-Host "Postgres password for $env:PGUSER" -AsSecureString
  $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}

# Generate SESSION_SECRET if not already set
if (-not $env:SESSION_SECRET -or $env:SESSION_SECRET.Length -lt 32) {
  $bytes = New-Object byte[] 48
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $env:SESSION_SECRET = [Convert]::ToBase64String($bytes)
}

# Stop an older copy of the server that is still using the port, so the new code can start
$listeners = Get-NetTCPConnection -LocalPort $appPort -State Listen -ErrorAction SilentlyContinue
foreach ($listener in $listeners) {
  $old = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
  if ($old -and $old.ProcessName -eq 'node') {
    Write-Host "Stopping the server already running on port $appPort (PID $($old.Id))..." -ForegroundColor Cyan
    Stop-Process -Id $old.Id -Force
    Start-Sleep -Milliseconds 500
  } elseif ($old) {
    Write-Host "Port $appPort is used by $($old.ProcessName) (PID $($old.Id)). Close it, or set `$env:PORT to another port." -ForegroundColor Red
    exit 1
  }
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
Write-Host "Open http://localhost:$appPort   Press Ctrl+C to stop the server" -ForegroundColor Cyan
Write-Host ""

# Start the server
$env:PORT = "$appPort"
npm start
