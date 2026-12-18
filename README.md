# Testing Studio

A local autonomous Playwright test-engineering playground. The Node engine
orchestrates tool-denied AI agents and validates structured test proposals;
the Angular UI and .NET API provide local execution, inspection and export.

## Repository layout

- `feniks-playground/` — Node orchestration engine v0.5 and synthetic fixture.
- `testing-studio/` — Angular/.NET application v0.3.
- `docs/IMPROVEMENT-PLAN.md` — roadmap and acceptance gates.
- `CHANGELOG.md` — repository-level changes.

Generated tests, runtime evidence and local provider settings are not tracked.
No actual target application or provider credentials are included.

## Windows setup (PowerShell)

From the repository root, with Git, a supported Node version (Node 26 recommended
for Angular 22), .NET 10 SDK and approved access to the package registry:

```powershell
Set-Location feniks-playground
npm ci
npm run ai:unit
npm run browser:install
npm run ai:test -- --self-test
Set-Location ../testing-studio
.\scripts\install.ps1
.\scripts\start.ps1
```

Open http://127.0.0.1:5187. Self-test requires Chromium but no AI model.
Use the approved package/browser installation policy.

## Optional AI configuration

Install and authenticate an authorized OpenCode-compatible CLI independently.
Inspect available models locally with `opencode models`. In PowerShell, before
starting the API or invoking the engine, configure your actual authorized IDs:

```powershell
$env:FENIKS_MODEL = 'provider/generation-model'
$env:FENIKS_REVIEW_MODEL = 'provider/review-model'
$env:TestingStudio__Models__0 = $env:FENIKS_MODEL
$env:TestingStudio__Models__1 = $env:FENIKS_REVIEW_MODEL
```

Replace the example IDs. If using just one model, omit the second model and
review environment variables. CLI flags override the respective environment
variables. The API accepts only configured model IDs. The API's model selection
is passed explicitly to the engine. Without a configured model, an AI run is
rejected; the deterministic self-test remains available. Keep provider settings
out of Git. Do not copy employer credentials, data or proprietary configuration.

## Linux

The corresponding commands are `npm ci`, `npm run ai:unit`,
`npm run browser:install`, and `npm run ai:test -- --self-test` in the engine.
In the UI directory run `npm ci`, `npm run test:report`,
`npm run test:workspace`, and `npm run build`. From the Studio project
run `dotnet build TestingStudio.sln` and
`dotnet run --no-build --project tests/TestingStudio.EngineTests`.
Then change to `src/TestingStudio.Api` and run `dotnet run --no-launch-profile`.
Use shell export commands for the same environment variables. Linux integration
and clean-checkout installation still require target-machine verification.

## Safety and development

This is not an OS sandbox. Keep the synthetic fixture, permission preflight,
tool-denied agents and bounded validation gates. Do not expose the API outside
loopback or run it against real systems without suitable isolation and approval.

Keep local run artifacts in the engine's ignored artifacts directory. Work on
feature branches by roadmap item. CI is a follow-up milestone, not installed yet.
Review staged changes before every push; Git ignore rules are not a secret scanner.

## IMP-01: choosing a test output directory

Before starting Studio, configure the local approved output root (optional;
the default root is the engine's parent directory). For example:

```powershell
$env:TestingStudio__OutputRoots__0 = 'C:\Devel\Playground'
New-Item -ItemType Directory -Force 'C:\Devel\Playground\MyTests' | Out-Null
```

With additional explicitly approved roots, set `TestingStudio__OutputRoots__1`
and so on. Setting this list replaces the default. Do not select a whole disk
or real source repository as an output root. Create a dedicated test folder.
In Chrome or Edge, click Browse… in New run or Playwright source. The browser
opens its native directory picker and grants a directory handle, not an absolute
filesystem path. Select a folder and confirm write permission. Studio shows the
folder name and timestamp subdirectory; after successful engine validation it
copies the approved generated project through the browser handle. Keep the tab
open until export completes. The browser remembers its picker location, but a
new page session requires selecting the folder again.

Alternatively type an absolute directory and click Check path to use the
existing API-approved-root exporter. Reset uses the internal export directory.
A selected destination is never merged with an existing run directory. Browser
selection relies on user-granted permission instead of API path allowlisting,
since browsers do not disclose the absolute path.
The engine retains canonical data and validation in its own artifacts.
A failed external copy does not invalidate already accepted tests; a partial
new external directory may remain and is never automatically deleted or reused.
Do not modify/relink destinations while jobs are active. This is a local trusted
operator tool, not a race-proof filesystem sandbox. Mapped network drives,
UNC paths, junctions and links are not supported through Studio.
