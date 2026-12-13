Push-Location $PSScriptRoot
try {
    $env:NODE_ENV = "development"
    Write-Host "Starting InsightBoard Backend Server..." -ForegroundColor Green
    node server.js
} finally {
    Pop-Location
}
