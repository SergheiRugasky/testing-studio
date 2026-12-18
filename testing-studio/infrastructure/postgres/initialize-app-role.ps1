$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $passwordFile = Join-Path $PSScriptRoot '.env.app'
    if (!(Test-Path $passwordFile)) {
        "TESTING_STUDIO_APP_PASSWORD=$([guid]::NewGuid().ToString('N'))" |
            Set-Content -Path $passwordFile -Encoding Ascii
    }

    $entry = (Get-Content -Raw $passwordFile).Trim()
    if ($entry -notmatch '^TESTING_STUDIO_APP_PASSWORD=([0-9a-f]{32})$') {
        throw 'Invalid local application credential file.'
    }
    $password = $Matches[1]

    $sql = @"
BEGIN;
SELECT 'CREATE ROLE testing_studio_app LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'testing_studio_app')
\gexec
ALTER ROLE testing_studio_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '$password';
GRANT CONNECT ON DATABASE testing_studio TO testing_studio_app;
CREATE SCHEMA IF NOT EXISTS studio AUTHORIZATION testing_studio_app;
COMMIT;
"@
    $sql | docker compose exec -T postgres psql -U testing_studio_admin -d testing_studio -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'Application role provisioning failed.' }

    $env:ConnectionStrings__TestingStudio = "Host=127.0.0.1;Port=5433;Database=testing_studio;Username=testing_studio_app;Password=$password"
    Write-Host 'Application database connection configured for this PowerShell session.'
}
finally {
    Pop-Location
}
