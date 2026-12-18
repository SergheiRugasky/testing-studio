# Testing Studio — v0.3

Standalone local Angular 22 + ASP.NET Core 10 interface for the existing
feniks-playground v0.5 engine. No database or separate service is required.

## Install on Windows

From the repository root, install the engine first (see the root README).
The API and engine reside in sibling projects.

Requirements:
- .NET 10 SDK.
- Node 26 or another Angular 22 supported Node
  version. Angular dependencies are installed through the approved npm registry.
- Existing Feniks playground v0.5 with Playwright and its Chromium browser.
- Feniks/OpenCode CLI installed and available on PATH.

Run:

    Set-Location testing-studio
    .\scripts\install.ps1
    .\scripts\start.ps1

Open http://127.0.0.1:5187. Start serves the compiled Angular frontend from the
same loopback-only API; no CORS, extra server or Docker is required.

If the engine is in another location, set the path before start:

    $env:TestingStudio__EnginePath = 'C:\path\to\feniks-playground'

The default is ../../../feniks-playground relative to the API project. Configure the allowed model IDs locally with TestingStudio__Models__0,
TestingStudio__Models__1, etc., before startup (see the root README).
The tracked model list is deliberately empty. Use authorized models only.

## Development mode

Terminal 1:

    dotnet run --project src/TestingStudio.Api --no-launch-profile

Terminal 2:

    Set-Location src/testing-studio-ui
    npm start

Open http://127.0.0.1:4200. Angular's proxy forwards API and SignalR traffic to
the local API. Build the production frontend again after changes.

## What's new in v0.3

- Architecture stage and dedicated business-step/dependency view.
- Output folder on New run and Playwright source; choose a name under
  feniks-playground/artifacts/exports. Each run gets a timestamped subfolder.
- Export project replaces the single-spec export. The source view displays the
  individual scenario specs together for inspection; files on disk are separate.
- Existing historical v0.4 summaries remain readable and can be re-exported
  using deterministic grouping, with no AI invocation.
- The full-width navy/blue design and existing execution controls remain.

## Upgrade

Stop Studio (Ctrl+C). Back up local artifacts and settings, then update the
checkout using Git. Reinstall dependencies from the lockfiles and rerun the
installation checks before restarting Studio.

## Features

- Browse existing runs, plan/test definitions, reviews, mutation and baseline results.
- Select an approved generation/review model; run the controlled engine.
- Run reference self-test (no AI), export a spec, replay or watch headed replay.
- One active managed job; live bounded process output over SignalR with polling fallback.
- Cancel managed execution (best-effort process-tree termination).
- Download a portable, offline HTML report with escaped test data and optional spec.
- Read-only artifact store and filesystem persistence; no database required.

The API cannot accept an arbitrary shell command, executable, path or URL.
It invokes only fixed Node entry points using structured arguments. A single
job is managed in memory, and final execution evidence remains in the engine's
artifacts/runs tree. Only accepted runs can be replayed or exported. An
unverifiable process termination blocks new jobs until the operator inspects
the process tree and restarts Studio. Job state is not persisted across restarts.

## Structure

    testing-studio/
      TestingStudio.sln
      src/
        TestingStudio.Application/   # contracts and command policy
        TestingStudio.Infrastructure/# artifact store and process runner
        TestingStudio.Api/           # REST, SignalR, static hosting
        testing-studio-ui/           # standalone Angular project
      tests/
        TestingStudio.EngineTests/  # dependency-free backend checks
      scripts/                       # install and start
      docs/                          # API contract
      README.md
      AGENTS.md

The Angular project contains its own pure HTML-export tests. The generated run
artifacts remain in feniks-playground; Studio does not copy or migrate them.

## Safety and verification

This is a local MVP, not a production service or an OS-level sandbox.
It binds only to 127.0.0.1, restricts host/origin and requires a custom
header for state-changing API calls. Do not expose it on a LAN or configure a
reverse proxy for remote access. The current OS user is trusted. Do not
give it access to a real corporate source repository or production data.
The existing engine's permission checks remain required.

Run UI report and workspace tests using npm run test:report and
npm run test:workspace from the UI directory. Backend checks use
dotnet run --project tests/TestingStudio.EngineTests. The installation script runs
both UI test groups and both builds.

For v0.3, the six workspace tests and three report tests passed using Node.
The Angular production build also passed. The packaging environment lacks the
.NET SDK and a working Chromium executable; the updated backend build and
live browser integration must be verified on the target machine. No credentials, generated binaries or node_modules
are packaged.
