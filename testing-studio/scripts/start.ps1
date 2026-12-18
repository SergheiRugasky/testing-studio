$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$index = Join-Path $root 'src\testing-studio-ui\dist\testing-studio-ui\browser\index.html'
if (-not (Test-Path $index)) {
    throw 'Angular assets missing. Execute scripts\install.ps1 first.'
}

Push-Location (Join-Path $root 'src\TestingStudio.Api')
try {
    Write-Host 'Open http://127.0.0.1:5187 when the API starts.'
    dotnet run --no-launch-profile
    if ($LASTEXITCODE -ne 0) { throw 'Testing Studio exited with an error.' }
}
finally { Pop-Location }
