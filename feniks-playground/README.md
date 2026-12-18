# Feniks Testing Playground

A standalone, disposable proof of concept for autonomous test orchestration.
It is **not** connected to any real application repositories or APIs.
Everything required by this project lives in this single root, except the already
installed authorized Feniks/OpenCode executable and standard Node.js dependencies.

## Start here (PowerShell)

From the repository root:

    Set-Location feniks-playground
    npm ci
    npm run ai:unit
    npm run browser:install
    npm run ai:test -- --self-test

For AI generation, configure an authorized OpenCode model locally (see the root
README), then run `npm run ai:test`. Node 22 or newer and the pinned Playwright
dependency are required; AI runs also require OpenCode on PATH. Use your
approved package registry and browser installation policy. The project does
not change global OpenCode settings.

## Structure

    feniks-playground/
      README.md
      AGENTS.md                   # persistent development and safety rules
      package.json                # npm commands and dependencies
      opencode.json               # four project agents; tool permissions
      playwright.config.mjs       # browser smoke-test configuration
      fixtures/
        expert-register.html      # one local synthetic application
      src/
        cli.mjs                   # command entry point
        workflow.mjs              # stage control and bounded revision loop
        feniks.mjs                # adapter, JSON events, permission preflight
        policy.mjs                # validation, fixed mutations, reference cases
        browser.mjs               # trusted Playwright action interpreter
        architecture.mjs          # business blocks and common operations
        export.mjs                # accepted-run validation and lookup
        project-export.mjs        # deterministic multi-file project exporter
        replay.mjs                # replay/export command (no AI)
      tests/
        engine/                   # unit tests of the orchestrator
        browser/                  # direct Playwright smoke tests
      artifacts/                  # created at runtime, ignored by Git
        runs/                     # per-run intermediates and diagnostic output
        exports/                  # selected named output folders and run versions
        playwright/               # smoke-test output

No old experiments, copies of test suites, authentication state, logs, backups,
node_modules, or generated reports are shipped. No files outside the project are
needed from earlier experiments.

## Commands

| Command | Purpose |
| --- | --- |
| npm run ai:unit | Unit tests for the orchestration engine (no browser or AI) |
| npm run test:browser | Direct Playwright smoke test |
| npm run ai:test -- --self-test | Reference suite: seven cases, eight mutations, no AI |
| npm run ai:test | Autonomous workflow against the synthetic application |
| npm run ai:export | Export the latest accepted AI suite as a organized Playwright project |
| npm run ai:replay | Execute the latest accepted AI suite with Playwright |
| npm run ai:replay -- --headed | Watch the browser execute the actual accepted suite |
| npm run ai:test -- --review-model "provider/review-model" | Optional independent review model |

Generation uses FENIKS_MODEL or --model; review uses FENIKS_REVIEW_MODEL or --review-model, falling back to the generation model.
You can also set `--model <id>`. The optional `--requirement <text>` is context
for our fixed synthetic fixture, not support for arbitrary application tests.

## Execution

1. Check the effective Feniks agent permissions and stop on unexpected permissions.
2. The Planner returns one executable specification: 4–8 independent cases,
   each with primary coverage, exact actions and expected results.
3. The engine validates the specification and derives the display plan, test
   definitions and reusable business blocks. No separate Generator or Architect
   model call is needed.
4. Execute the candidate against the correct fixture and all eight mutations.
   Each assigned case must detect its own defect through an assertion failure.
5. For a missed mutation or diagnosed test defect, the Healer receives the
   previous specification and measured evidence, returns only affected cases,
   and cannot change their primary coverage or any other case. Application
   defects, uncertain diagnoses and infrastructure errors stop the run.
6. Once all objective checks pass, independently review the executable
   specification. Local review issues repair only the named cases; suite-wide
   issues can revise the complete specification. The reviewer receives the same
   permitted actions and input values; unrepresentable coverage stops for a
   contract change instead of repeating an impossible repair. At most three candidate
   attempts are allowed in total. The accepted project must pass exported
   Playwright execution before publication.

A successful first attempt requires two model calls (Planner and Reviewer).
The canonical specification is saved as specification.json on acceptance;
plan.json, suite.json and architecture.json remain compatible with existing
reporting and export.

The terminal identifies the current stage and prints a heartbeat during Feniks
calls (timeout: five minutes each). Candidate review issues and measured mutation
failures are visible. All raw output is placed in a single timestamped run folder
under artifacts/runs; the terminal gives its path. On rejected suites, the
summary reports the last evaluated candidate rather than misleading 0/0 totals.
There is no reporting UI in this stage. Engine outputs can be consumed later by
an independent interface.

## Export and replay

New runs produce an organized project in artifacts/runs/<RUN-ID>/playwright-project.
After its baseline Playwright execution passes, a clean copy is published to
artifacts/exports/<OUTPUT-FOLDER>/<RUN-ID>. Default folder is default.
Each scenario has its own Txx.spec.ts and JSON data file. Generated projects
include only the necessary fixture, page object, common step, workflow and
assertion files, a Playwright config, package.json, README and manifest.json.
Generic utilities are not generated unless required by a supported adapter.

The engine derives business-block boundaries from consecutive actions followed
by assertions. Every original action appears in order exactly once. The trusted
compiler maps repeated fill/click pairs into parameterized operations and
add-multiple workflows without interpreting model code, paths or selectors.
The architecture and operation consumers are recorded in the run summary.

    npm run ai:test -- --self-test --output-folder reference
    npm run ai:test -- --output-folder expert-tests
    npm run ai:export -- --output-folder expert-tests

Existing accepted v0.4 runs can be exported using deterministic grouping (no
new AI call). Old monolithic exports remain untouched. Existing runs exported
on demand can be executed with ai:replay; export-only does not run a browser.

    npm run ai:replay -- --run "<RUN-ID>" --headed --slow-mo 1000

Replay defaults to the latest accepted AI run; select a self-test by its exact
timestamp. It runs the canonical organized baseline project, no Feniks calls.
Headed replay defaults to 600ms slow motion; headless to zero (0–3000ms).

    npx --no-install playwright test --config artifacts/exports/expert-tests/<RUN-ID>/playwright.config.ts

Output folder is a simple 1–64 character name under artifacts/exports (letters,
numbers, dash, underscore; reserved device names forbidden). Absolute paths,
traversal and linked export directories are rejected. Each run has its own
timestamp folder; existing modified or unexpected source files are rejected,
not overwritten. The model never chooses disk paths. Copy a published project
elsewhere to maintain it independently; install its pinned Playwright dependency
and Chromium there if necessary.

## Isolation and scope

The four active project agents have deny-by-default tool permissions. The
preflight checks the effective rules; it allows only the previously observed
OpenCode tool-output directory exception. The host plugin, global
policy and provider are outside our control. Do not weaken the preflight or
grant shell/unsafe browser execution. This is not an operating-system sandbox.
For unattended native agent execution or access to real repositories, use an
approved isolated VM or other appropriate OS boundary first.

For this proof of concept, model responses are data. Only fixed JSON actions
and predefined synthetic input values are accepted. No arbitrary model-produced
JavaScript, shell commands, selectors, URLs, file uploads, or application edits
are executed. The trusted Playwright runner loads one local fixture into a fresh
browser context; network requests are blocked and Chromium sandboxing requested.
The fixed mutation variants are generated by trusted code. They are intentionally
defective and never modify the original fixture.

The native Playwright Test MCP is deliberately disabled in this project. The
original native tools require wider permissions; they are not used in the
current controlled loop. The custom Planner, Reviewer, Analyst and Healer roles provide the
controlled text-only workflow. Native MCP testing and
general-purpose application adapters belong to later stages.

Passing the fixed mutations does not guarantee comprehensive testing. Human
decisions are still needed for new requirements and real application defects.

## Verification

Run the engine tests and the recorded failure regression independently of Feniks:

    npm run ai:unit
    npm run test:browser -- --grep "recorded failure"

The browser regression uses two recorded synthetic candidates and actual baseline
and mutation execution, with scripted agent responses. It requires installed
Playwright Chromium. A live model run remains a separate acceptance check.

## External exports (IMP-01)

The Studio API can supply a prevalidated absolute destination and approved
root to the controlled exporter. Both are required together. The engine
validates containment, directory identity, collision and writability again
before publication. The destination is never included in the agent prompts.
External publication creates a new run directory exclusively, without
merging or overwriting prior files. Direct CLI named-folder export remains
unchanged. Studio-generated run IDs can be specified with --run-id; IDs must
match the timestamp pattern, and an existing canonical run is rejected.
