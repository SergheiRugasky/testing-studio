$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    throw 'Install the .NET 10 SDK before continuing.'
}
if (-not ((dotnet --list-sdks) -match '^10\.')) {
    throw 'The .NET 10 SDK was not found.'
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw 'Install a supported Node.js version before continuing.'
}

Push-Location (Join-Path $root 'src\testing-studio-ui')
try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
    npm run test:report
    if ($LASTEXITCODE -ne 0) { throw 'HTML report tests failed.' }
    npm run test:workspace
    if ($LASTEXITCODE -ne 0) { throw 'Workspace tests failed.' }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Angular build failed.' }
}
finally { Pop-Location }

Push-Location $root
try {
    dotnet build TestingStudio.sln
    if ($LASTEXITCODE -ne 0) { throw '.NET build failed.' }
    dotnet run --no-build --project tests/TestingStudio.EngineTests
    if ($LASTEXITCODE -ne 0) { throw 'Backend checks failed.' }
}
finally { Pop-Location }

Write-Host 'Installation and local checks completed.'
