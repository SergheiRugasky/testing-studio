# Testing Studio PostgreSQL

Standalone local PostgreSQL 17 instance. No application services, schema or
migrations are included. Docker Compose v2 with a running Docker engine is required.

## Start (PowerShell)

From the repository root:

```powershell
Set-Location .\testing-studio\infrastructure\postgres

if (!(Test-Path .env)) {
    "TESTING_STUDIO_DB_PASSWORD=$([guid]::NewGuid().ToString('N'))" |
        Set-Content -Path .env -Encoding Ascii
}

docker compose up -d --wait
docker compose ps
```

The generated password stays in the ignored local .env file. Keep that file
with the database volume: changing its value after initialisation does not
change the existing PostgreSQL password.

## Verify

```powershell
'SELECT current_database(), current_user;' |
    docker compose exec -T postgres sh -c 'PGPASSWORD=$POSTGRES_PASSWORD exec psql -h 127.0.0.1 -U testing_studio_admin -d testing_studio -v ON_ERROR_STOP=1'

Test-NetConnection 127.0.0.1 -Port 5433
```

Expected database: testing_studio. Expected user: testing_studio_admin.
Expected TCP test: succeeded.

| Setting | Value |
|---|---|
| Host | 127.0.0.1 |
| Port | 5433 |
| Database | testing_studio |
| Bootstrap administrator | testing_studio_admin |
| Password | Local .env file |
| Data volume | testing-studio-postgres_postgres-data |

The port is intentionally bound to loopback. The bootstrap administrator is for
initial configuration; a restricted application role will be added with the
database foundation. No existing PostgreSQL server or volume is used.

## Stop and restart

```powershell
docker compose down
docker compose up -d --wait
```

The named volume persists through this operation. Do not use
`docker compose down -v` unless intentionally deleting this database.
The PostgreSQL major version is pinned to 17; patch releases may change when
pulling the image again.

If port 5433 is occupied, stop and check the existing service rather than
reusing it or disabling the loopback binding.

## Application database foundation

With the container healthy, run from the Testing Studio directory:

```powershell
.\infrastructure\postgres\initialize-app-role.ps1
dotnet tool restore
dotnet build TestingStudio.sln
dotnet run --no-build --project tests/TestingStudio.EngineTests
```

The role script creates or configures a non-admin login and its dedicated
schema. The local .env.app file is ignored. The connection string is configured
only for the current PowerShell session; neither password is written into the
application's tracked configuration.

Generate the first migration with the actual EF tooling, once per source branch:

```powershell
dotnet ef migrations add InitialCreate --project src/TestingStudio.Infrastructure --startup-project src/TestingStudio.Api --context StudioDbContext --output-dir Persistence/Migrations
```

Review and commit the generated migration and snapshot. Do not generate another
InitialCreate if they already exist. Apply it explicitly as the application role:

```powershell
dotnet ef database update --project src/TestingStudio.Infrastructure --startup-project src/TestingStudio.Api --context StudioDbContext
dotnet ef migrations list --project src/TestingStudio.Infrastructure --startup-project src/TestingStudio.Api --context StudioDbContext
```

Verify that InitialCreate is applied and that the studio.runs table exists:

```powershell
"SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema = 'studio';" |
    docker compose -f infrastructure/postgres/compose.yaml --env-file infrastructure/postgres/.env exec -T postgres psql -U testing_studio_admin -d testing_studio -v ON_ERROR_STOP=1
```

Expected tables: studio.runs and studio.__ef_migrations_history. Confirm that
there are no imported runs yet. The EF model is registered only when configured;
the existing file-backed application still starts without a connection string.
Migration execution is not part of API startup. Run ingestion comes next.
