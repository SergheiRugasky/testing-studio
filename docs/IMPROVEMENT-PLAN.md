# Testing Studio — Improvement Plan

**Plan version:** 0.3 (sanitized repository copy)
**Date:** 2026-12-18
**Baseline:** Feniks Playground v0.5 / Testing Studio v0.3
**Status:** Proposed roadmap; no implementation or approval implied.

**Revision history:** v0.1 — initial roadmap. v0.2 — added IMP-08 through IMP-12 after the first observed v0.5 AI run failed its combined review/mutation gate. v0.3 — added IMP-13 for personal Git version control and CI.

## 1. Goal

Build a self-contained, autonomous test engineering system that generates, organizes, reviews, executes and improves Playwright tests. Humans define project conventions and safety boundaries, inspect evidence and approve durable learning policies. Feniks performs the repeatable test engineering work.

The system must be transparent: a successful run must be explainable, reproducible and comparable with previous runs. More tests, more tokens or more agent calls are not automatically better.

## 2. Current baseline and gaps

- Standalone Angular interface, local .NET API and separate Node/Feniks engine.
- Seven tool-denied project agents: Planner, Plan Reviewer, Generator, Suite Architect, Code Reviewer, Failure Analyst and Healer.
- Controlled synthetic fixture; structured test definitions, deterministic exporter, baseline and eight fixed mutation checks.
- Organized exported Playwright project: scenario specs, JSON data, page object, common steps, workflows, assertions, fixtures and manifest.
- New-run output setting is only a name under artifacts/exports, not a real filesystem folder picker.
- Terminal/live job output exists, and model response JSONL is retained per run, but exact rendered prompts, per-call provenance and a unified diagnostic view are missing.
- Run artifacts are persisted as files; no queryable database or durable cross-run learning.
- The previous delivery passed engine/UI unit checks, Angular build and Playwright test discovery. Full .NET compilation, actual browser execution and live Feniks operation require local verification.

## 3. Roadmap

Versions below are proposed milestone identifiers, not commitments or released versions.

**Progress:** IMP-13 source baseline committed and user reports push complete (remote not independently verified); CI deferred. IMP-00 local baseline verification not yet confirmed. IMP-01 implementation is on a feature branch; Node unit and Angular checks passed in packaging, Windows native picker, .NET build, permission behavior and live export acceptance remain pending. The Windows picker and custom explorer were rejected and removed. V4 uses the browser-native picker, browser-granted directory access and the existing API path alternative. Local acceptance remains pending.

| ID | Priority | Milestone | Outcome | Depends on |
|---|---|---|---|---|
| IMP-00 | P0 | Baseline verification | Installed combined package and reproducible reference run | — |
| IMP-01 | P0 | Real output folder selection | Choose an existing directory on disk safely | IMP-00 |
| IMP-02 | P0 | Agent debugger and trace capture | Inspect exact sent prompts, responses, decisions and timings | IMP-00 |
| IMP-03 | P0 | Local database and import | Persistent run, call, test, mutation and version history | IMP-02 trace contract |
| IMP-04 | P1 | Comparison and quality metrics | Compare models, prompts and quality over equivalent tasks | IMP-02, IMP-03 |
| IMP-05 | P1 | Learning Mediator | Build reviewed, evidence-based reusable learning rules | IMP-02, IMP-03 |
| IMP-06 | P1 | Controlled learning experiments | Measure learned guidance vs fixed baseline; promote/rollback | IMP-04, IMP-05 |
| IMP-07 | P2 | Project profiles and wider coverage | More fixtures/adapters and project-specific conventions | IMP-00–06, IMP-08–12 |
| IMP-08 | P0 | Plan feasibility validation | Catch test data and expectations that cannot distinguish required behaviours | IMP-00 |
| IMP-09 | P0 | Controlled plan revision | Fix a defective approved plan when supported by evidence | IMP-08 |
| IMP-10 | P0 | Conflict and circular-healing detection | Stop or escalate contradictory decisions instead of repeating them | IMP-02, IMP-09 |
| IMP-11 | P1 | Agent effectiveness | Measure contribution, redundancy and expensive calls | IMP-02, IMP-03, IMP-04 |
| IMP-12 | P1 | Targeted healing | Preserve valid scenarios and revise only affected cases and dependencies | IMP-08–10 |
| IMP-13 | P0 | Personal Git repository and CI | Establish a private, portable, sanitized source repository before further feature development | Source ownership and pre-push review |

### IMP-00 — Baseline verification

- Install engine v0.5 and Studio v0.3 on the Windows machine.
- Run all engine/UI tests, .NET build and checks, reference self-test and one real Feniks run.
- Verify generated Playwright tests actually execute; inspect their folder structure and replay.
- Preserve the original baseline prompts, fixture, mutations, architecture schema and resulting artifacts for later comparisons.

Acceptance: versions and environment recorded, reference tests pass, actual exported Playwright suite executes, one AI run has inspectable evidence. Record any failure instead of weakening acceptance gates.

### IMP-01 — Real filesystem output folder selection

Problem: entering a simple folder name under artifacts/exports is not choosing a directory on disk.

Requirements:
- Add Browse… to New run and Export project. Open the browser-native directory picker in Chrome/Edge; provide a validated typed-path fallback. Do not send the destination to Feniks. No browser uploads of folder contents.
- Show the selected directory name and run subfolder for browser selection (absolute paths are not disclosed by the browser); show the full resolved path for typed destinations. Remember the last successful destination per project, with an explicit Reset.
- Use API-mediated, operator-approved output roots. Recommended initial root: the approved playground root. Allow explicitly approved additional local roots later/if configured. Decide whether unrestricted disk selection is wanted; default remains restricted.
- Check canonical path/containment, junctions/symlinks/reparse points, permissions, reserved Windows names, inaccessible folders, path collisions and cancellation. Never run shell commands supplied by the UI or model.
- Always create a timestamped run subdirectory within the selected destination. Do not overwrite edited or unrelated files. Repeated export to the same unchanged destination may be idempotent.
- Retain the canonical run artifacts inside the engine; publish a separate copy of the validated project to the selected destination. Persist destination and status, but do not expose credentials or unrestricted filesystem browsing.

Acceptance: select the approved playground root\MyTests in the actual picker, generate or export, inspect the resulting directory and rerun the standalone project. Cancellation produces no export. Reject traversal, unauthorized destinations, symlinks/junctions and unsafe overwrites. Test browser picker and actual export explicitly.

### IMP-02 — Agent debugger and trace capture

Add an **Execution / Agent Debugger** workspace panel. Normal mode retains concise progress. Debug mode shows a live timeline with a selectable agent call, attempts and a detail inspector. This is diagnostic information, not a reconstruction of private model reasoning.

Capture at the trusted invocation boundary, before each model call:
- Run ID, stage, attempt, call ID and parent/trigger call ID.
- Agent name, model ID, provider label as available, prompt template ID/version/hash.
- Exact rendered prompt sent by our application, including supplied context, plan, candidate, schema and feedback. If sensitive values are redacted, label that fact; the retained view is not then an exact byte-for-byte prompt.
- Start/end timestamps, wall-clock duration, result/exit code, timeout/cancellation, reported token breakdown (input, output, reasoning count if supplied, cache read/write, total), reported cost/currency if available. Missing values are null, not zero.
- Raw returned event stream and stderr as untrusted text; parsed structured output, schema validation result, review findings, exact error messages, rejection/healing reason.
- Input/output artifact references and version hashes. Distinguish the app-supplied prompt from wrapper/provider hidden system prompts which we cannot inspect.

Interface:
- Timeline by stage and attempt with running/completed/failed status and elapsed time.
- Select an invocation; tabs Prompt, Response, Parsed JSON, Validation, Usage and Logs.
- Copy prompt/response, search and filter by model, role, status and attempt; compare prompt versions.
- Follow the reason a healer was called, see what changed, and navigate to affected scenarios/mutation results.
- Persist the trace through cancellation, malformed output and restart where possible; distinguish interrupted calls from failed ones. Normal-mode traces still record essential metadata; detailed prompt/raw capture must be explicitly configurable.
- Sensitive diagnostic capture must be opt-in for real projects. Never send credentials, corporate personal data or unauthorized source to models; redact secrets in logs; define retention and access. No rendering raw model HTML.

Acceptance: inspect a completed, failed and cancelled invocation. Verify the prompt recorded matches the dispatched application prompt (or is explicitly marked redacted); view the actual response and validation errors. The trace must explain every extra call without depending on console scroll-back. Reopening Studio retrieves historical diagnostic records.

### IMP-03 — Database and persistent run history

Recommendation: **SQLite with EF Core in the local .NET API**, not PostgreSQL at this stage. One local operator, small structured datasets, no separate database service. Put a configurable database file under Studio's ignored runtime data directory, e.g. testing-studio/data/testing-studio.db. Never package the live database with source. Later, consider PostgreSQL if genuinely multi-user or centralized.

Keep the engine independent of the UI/database. The engine writes versioned JSON/JSONL trace and summary artifacts with stable IDs. The API imports/upserts records transactionally (including terminal-only runs), and reads queryable history from SQLite. Keep raw prompts, large responses, specs, test data, screenshots/traces and logs as files with relative artifact references and integrity hashes; store indexed metadata and small structured fields in DB. Define a trace schema before adding persistence. This avoids Node and .NET having competing database writers.

Proposed entities (indicative, refine during implementation):

| Entity | Important fields |
|---|---|
| Projects / ProjectProfiles | ID, name, adapter/fixture, conventions version, approved output roots |
| Runs | Run ID, project/profile, requirement/hash, model configuration, start/end UTC, status, failure reason, engine version, output location, trace schema version |
| AgentCalls | Run ID, call ID, role, stage, attempt, model, template/version/hash, prompt/response artifact refs, status, duration, input/output/reasoning/cache/total tokens, cost and currency when reported |
| Attempts | Plan/suite/architecture revision, parent attempt, validation status, rejection cause, artifact refs |
| TestCases / TestExecutions | Run/case ID, objective, primary coverage, attempt, steps, result, execution duration, error category, final versus measured candidate |
| MutationResults | Run/candidate, mutation ID, responsible case, detected/missed/not run, duration, evidence |
| Exports | Run ID, output root/path, manifest hash, created time, project validation result |
| PromptTemplates | Stable ID, version, text/hash, scope, status, change reason, creation time |
| LearningRules / LearningEvidence | Rule version, category, applicability, evidence links, provenance, status, reviewer, expiry |
| Experiments | Dataset/fixture/version, control and treatment configurations, seed/repetitions where available, metrics, outcome, promotion decision |

Implementation requirements:
- EF migrations, transactions, indexes on run date/model/project/status and foreign keys.
- Import existing v0.4/v0.5 run artifacts idempotently; partial/corrupt/missing records are flagged, not fabricated. Track schema version and import errors. Distinguish accepted suite, most recent attempt and last measured attempt.
- Support run history after restarts, bounded trace streaming, filters and pagination.
- Backup/restore: database-consistent backup plus corresponding immutable artifacts; document data location and retention. Deletion must be explicit and scoped; no arbitrary recursive disk deletion.
- Do not persist secrets, raw auth state or unrelated files. DB unavailable: make data-loss risk visible and preserve engine artifacts; do not silently discard metrics.

Acceptance: import existing runs, run again via CLI and Studio, reimport without duplicates, restart API, query correct per-call and run totals. Simulate failed/cancelled runs and missing token metrics. Backup and restore produce equivalent history.

### IMP-04 — Metrics and comparison

Add a separate comparison/analytics area, not another cluttered panel in the main execution workspace.

Metrics:
- End-to-end wall time, per-agent elapsed time, validation/browser/export duration, time spent in retries; distinguish overlapping calls from sums of durations.
- Agent/model invocation count, tokens by role and type, reported cost if available. Zero reported cost is not proof of unlimited or free company usage.
- Planned/generated/executed/accepted scenario counts, distinct primary behaviours, redundant coverage, tests per required behaviour.
- Baseline pass/fail, detected/total mutations, misses, project-export validation, infrastructure errors, retry/heal counts, assertion failures versus execution failures.
- Common operation consumers, repeated operation count where measurable, total source size, architectural validation failures, test stability across repeat runs.
- Compare cost/time per accepted run and per covered behaviour only where measured. Preserve failed runs and the denominator; do not reward selecting fewer tests at the expense of coverage.

Filter by fixture/profile, requirement, mutation set, prompt/rule version, models, generation/review model assignments and time range. Show comparable cohorts only, include sample counts and uncertainty. Establish fixed baseline and repeat runs. Existing fixed eight mutants are a smoke gate, not comprehensive evidence of semantic quality.

### IMP-05 — Learning Mediator (eighth agent)

YES: add a specialized, tool-denied agent called **lab-learning-mediator** (or Learning Mediator). Its job is meta-level improvement across runs rather than healing a single test suite. It can identify repeated mistakes and suggest durable guidance for the Planner, Architect, Generator and Reviewer.

Important distinction: this is **external, versioned learning memory**, not automatic fine-tuning or changing model weights. Existing models remain unchanged; our engine retrieves approved lessons and supplies them as bounded context in later calls.

Inputs selected by trusted code (not arbitrary database/file access):
- Comparable accepted and rejected runs, original prompt/template versions, plans, generated actions and architecture, review findings.
- Actual baseline/mutation/export results, failure classifications, runtime metrics and repeated defects.
- Current approved architecture rules and existing learning entries.
- Explicit distinction between a test defect, application defect and infrastructure failure.

Mediator outputs structured JSON proposals, not code:
- rule ID, title, target roles, project/adapter scope, applicability conditions,
  concise instruction, observed problem, rationale, evidence run/call/test IDs,
  expected measurable effect, potential downside, confidence label, evaluation idea.
- proposals to consolidate, retire or supersede stale/contradictory rules.
- each rule must trace to evidence and must add value over existing conventions.
- no executable scripts, paths, command arguments, configuration changes, permission changes or unconstrained instructions.

Example proposal (illustrative, not a measured improvement):

    Problem: assertions that normalize whitespace miss trim-related defects.
    Guidance: for exact stored text, use raw text equality, not normalized text.
    Target: Generator and Code Reviewer.
    Scope: text-storage assertions for the expert fixture.
    Evidence: links to actual surviving trim mutations and subsequent correction.
    Evaluation: detect held-out whitespace variants, retain baseline passes and
                measure additional time/tokens.

The mediator must distinguish established requirements from suggestions. It cannot change business requirements, disable checks, skip tests, reduce required coverage, weaken isolation, unlock tools or approve its own proposal. It should prefer succinct scoped rules rather than growing prompts indefinitely.

Invocation policy:
- Manual Learn from selected runs initially, with preview of supplied evidence.
- Later, bounded periodic/batch invocation when enough new evidence accumulates (not on every routine call).
- Proposals stored as Draft. Validate schema and evidence references; optionally use an independent model to critique the proposal. Human approves initial rules for trial; only independently measured improvements can be promoted.
- Version every rule, support disable/rollback and record rule version present in each prompt. Limit rule count/token budget and resolve precedence: fixed safety policy > project requirements > architecture convention > experimental learned advice.
- Display proposed, trial, promoted, rejected and retired rules in a dedicated Learning area. Show evidence, experimental results and reasons.

Acceptance: given fixture-specific historical failures, mediator outputs traceable candidate rules; no rule becomes active silently. A subsequent experimental generation receives the exact approved/trial rule set with version and evidence. Invalid references and unsafe proposals are rejected.

### IMP-06 — Evaluate before promoting learning

Build a reproducible experiment harness:
1. Freeze a control profile (model, prompts, requirements, fixture, mutation set, budget and architecture version).
2. Choose a treatment profile with the proposed guidance as the only intentional change.
3. Run comparable repeated control/treatment trials; keep task and configuration versions. Record provider nondeterminism, settings/seed when available.
4. Evaluate on separate, held-out example fixtures/scenarios and mutations not shown in the lesson evidence. Avoid memorizing only the known eight injected defects.
5. Apply hard gates: no loss of required coverage, baseline success, mutation effectiveness, architecture and isolation. Inspect flaky-test and application-defect handling.
6. Compare efficiency, redundancy, maintainability, time and token use; report sample counts and variability. Require useful measurable improvement without regressions or declare inconclusive/reject.
7. Promote only after approval under a versioned rubric; preserve immutable prior profiles, revert at any time.

Start with manual promotion, not unattended prompt rewriting. Later consider controlled automated promotion with explicit policy and thresholds, only after sufficient evidence. If a mediator proposal harms quality or grows prompt costs without benefit, retire it. Actual model fine-tuning is a distinct, optional future experiment requiring authorized data, model access and evaluation; not necessary for this roadmap.

### IMP-07 — Extensibility (later)

- Project profiles: selectable architecture conventions, output policy, models and adapter.
- Additional isolated synthetic fixtures (forms, search, validation, pagination, multi-step flows), then approved real target applications in separate OS isolation and with explicit access rules.
- Expand safe operation vocabulary and utility templates only with demonstrated use cases.
- Independent hold-out mutations, reproducibility checks, flaky-test tracking and efficient execution.
- Optional PostgreSQL/multi-user mode, CI adapters and dedicated portable reports later, only when required. Keep reporting separate from engine logic.

### 3.1 Generalized failure pattern

A final-list assertion for a palindromic sequence such as Alice, Bob, Alice
cannot detect a prepend-instead-of-append defect. Changing the sequence can
fix the mutation gap but violate a rigid approved plan. The workflow needs
feasibility checks and controlled plan revisions, with bounded retries.
This synthetic example is retained; operational logs, model IDs, run IDs and
measurements are local evidence and are not included in the repository.

### IMP-08 — Plan feasibility validation

- Treat plans as structured, executable contracts rather than only prose expectations. Add validated input sequences, preconditions, explicit expected outcomes and required behavioural coverage where the adapter supports them.
- Detect self-contradictory or nondiscriminating examples before approving implementation. For insertion order, use a distinguishing sequence of distinct values or non-palindromic duplicate-containing values; duplicate coverage must remain explicit when combined.
- Apply trusted adapter-specific feasibility checks independently of the AI review. Check expected outcomes against the specification and validate proposed evidence against relevant known mutations where practical. Do not tailor all tests to the fixed mutation set or disclose held-out cases.
- If a plan cannot demonstrate a required behaviour, return a structured rejection and revise the plan within a bounded budget. Do not weaken assertions or drop coverage.
- Acceptance: reproduce the Alice, Bob, Alice counterexample; reject a final-only order assertion for that sequence against a reversal/prepend mutation; accept an appropriate distinguishing experiment with duplicate coverage preserved. A symmetric sequence with meaningful intermediate order assertions must not be rejected solely for symmetry.

### IMP-09 — Controlled plan revision

- Make plan versions immutable. Keep requirement/coverage commitments separate from revisable example inputs and expected values. Record revision reason, evidence, parent version and impacted scenarios.
- Add a classification step when a mutation survives or reviews conflict: plan defect, implementation defect, application defect, infrastructure error, or uncertain. Use deterministic checks where possible and structured model analysis only where useful.
- When evidence indicates a plan defect, route to bounded targeted plan repair and independent plan review; update the affected suite and downstream architecture together. For unchanged requirements, example data/sequence can evolve. Business requirement changes still require operator approval.
- Never automatically relax a final assertion, mutation gate, security rule or required coverage. Preserve earlier evidence; review against the active plan version, not a stale one.
- Acceptance: the synthetic T03 plan can be revised to a non-palindromic order/duplicate example, re-approved, healed and revalidated instead of forcing the original impossible final-only assertion.

### IMP-10 — Detect conflicting decisions and circular healing

- Record normalized hashes of plan, candidate, architecture and findings at each attempt; track repeated failed mutation signatures and reason codes.
- Detect oscillation: e.g. candidate A satisfies review but misses order, candidate B detects order but violates stale plan, candidate A-like failure returns. Compare retained evidence, not just status flags.
- Route evidence to a bounded conflict-resolution policy (plan revision, scoped implementation repair, independent assessment, or human escalation). Do not increase retries indefinitely or resolve disagreement by accepting one gate and ignoring another.
- Show a diagnostic conflict timeline linking individual findings and attempted corrections. Separate observed failure from inferred root cause.
- Acceptance: a simulated A/B/A conflict does not repeat identical healing calls until exhaustion; it either reaches a legitimate revised and fully validated candidate or stops with a specific conflict reason.

### IMP-11 — Individual agent effectiveness and unnecessary calls

- Extend comparison metrics with per-role invocation count, duration and token usage; rejected versus accepted outputs, novel actionable findings, duplicated findings, correction success and outcomes following each role. Store the role, model, input scope and prompt/rule version.
- Distinguish model wall time, total run time, non-model overhead and repeated-review time. Show sample sizes and comparable cohorts.
- Experiment with scoped reviews, reviewer model assignment, prompt length and reuse of validated unaffected artifacts. Do not remove independent review merely because it was slow in one run.
- Evaluate contribution using controlled variants and identical hard acceptance gates, including hold-out tests and stability. Cost/time savings must not trade away detection, quality or safety.
- Acceptance: measure the per-role timing breakdown and identify disproportionately expensive review calls; compare an independently evaluated scoped-review experiment before adopting it.

### IMP-12 — Targeted healing and preserving successful portions

- Pass the exact failing case(s), affected requirements, evidence and relevant shared components to Healer. Request a typed, scoped patch rather than regenerating the entire suite.
- Retain immutable IDs, steps, data, coverage and validated architecture for unaffected scenarios. Reject unrequested modifications; if a shared operation genuinely changes, calculate dependent cases from the manifest and explicitly expand the repair scope.
- Recheck scoped changes and dependencies, rerun affected baseline/mutations quickly, then run all independent approval, full-suite baseline/mutation and actual exported project gates before final acceptance. Reuse earlier review evidence only when its input and dependencies are demonstrably unchanged.
- Track changed case count, retry success, repeated token/time cost and regression rate. Preserve full predecessor artifacts; enable rollback of candidate revisions.
- Acceptance: a T03-only failure results in an authorized repair to T03 and necessary dependencies, with the other five unaffected scenarios byte-identical where possible. Final suite still passes all original acceptance gates; deliberately injected collateral change is rejected.

These five improvements feed evidence into IMP-05 (Learning Mediator), but are not dependent on the mediator. They should be enforced by trusted orchestration rather than relying solely on learned advice.

### IMP-13 — Personal Git repository and CI

Repository name: testing-studio. Destination: a private personal Git repository. This source baseline does not attest that a remote push has occurred.

Proposed layout:

    testing-studio/                  # Git repository root
      feniks-playground/             # independent Node engine
      testing-studio/                # Angular UI and .NET API
      docs/                          # versioned improvement plan and design notes
      .github/workflows/             # CI, if the remote is GitHub
      .gitignore
      README.md
      CHANGELOG.md

Steps:
- Establish the source-only baseline from Feniks Playground v0.5 / Testing Studio v0.3. Preserve local installations and run history; do not initialize Git in the whole Playground parent or any corporate repository.
- Review ownership and sharing authorization. A private personal repository is not a substitute for authorization to transfer corporate information.
- Inspect the initial staged files and all tracked configuration. Keep provider-specific model identifiers in ignored local configuration or environment variables and retain generic examples in tracked files. Keep the synthetic fixture and tool-denied project agent definitions; review them for confidential content.
- Exclude node_modules, .angular, dist, bin, obj, .vs, logs, artifacts and exports, test-results, databases and WAL/SHM files, auth state, .env files, credentials, local settings and corporate data. Keep package lockfiles and generic configuration templates.
- Review the full roadmap for shareable content: historical model/run identifiers and diagnostic artifacts belong to local evidence, not the personal repository unless explicitly authorized. Commit only a sanitized copy of the roadmap.
- Confirm the exact private remote and current branch/history, ensure it is the user's personal destination, and authenticate locally through Git credential management or GitHub CLI. Never request or store access tokens in chat or tracked files. If the remote has existing content, clone/inspect it and integrate via a branch; do not force-push or overwrite history.
- Create a baseline commit and tag after checks, then use feature branches for each IMP item; keep concise commit messages, changelog, versioned docs and reproducible dependency lockfiles.
- Add CI after baseline: engine unit tests, UI unit tests and Angular build, .NET build and automated checks, browser smoke tests with Chromium where supported. No live corporate CLI/model calls, corporate secrets or diagnostic artifacts in personal CI. Set explicit resource/time limits for jobs.
- Document Windows and Linux setup, local provider/model configuration and migration of local run artifacts. Test a clean clone and setup on both environments.

Acceptance: the sanitized repository contains only authorized source, synthetic fixtures, generic templates and documentation. Verify the private remote, staged file list and secret scan; review the first commit and tag. Push succeeds without force, a clean clone builds/tests, and no existing local runtime artifacts or proprietary configuration are uploaded. Record the remote and commit SHA locally after actual push. CI must report its actual checks; do not claim remote or CI success until verified.

## 4. Target architecture and learning flow

    User / Testing Studio (Angular)
             |
        local ASP.NET API
         |            |
      SQLite       managed jobs / import
         |            |
     metrics &       Feniks engine (Node)
     learning        |  Plan -> review -> generate -> architect -> review
     metadata        |  -> baseline/mutations -> export -> real Playwright
         |            |
         +---- versioned artifact store ----+
                      |
            selected historical evidence
                      |
            Learning Mediator (tool-denied)
                      |
                 proposed rules
                      |
         schema/evidence validation + trial
                      |
         independent benchmark + approval
                      |
              versioned rule registry
                      |
          bounded context for future calls

The mediator is not an orchestrator with shell access. The trusted engine remains in control of execution, file I/O, guardrails, deterministic validation and promotion.

## 5. Cross-cutting engineering rules

- Keep feniks-playground and testing-studio separate; provide a single consolidated source release ZIP and installation instructions for each milestone.
- Update README, changelog, versioned contracts, tests and this roadmap status. No scattered patches or duplicated implementations in active folders.
- Source in src/tests/docs; run data in ignored artifacts/data; no credentials, binaries, dependencies or run data in release archives.
- All model output is untrusted. Keep tool-denied agents, bounded retries/input/output, allowlisted typed actions, network-blocked synthetic tests, explicit output paths and no shell interpolation. OS isolation is still required for untrusted agents or real repositories.
- Preserve exact assertions, primary coverage and mutation gates. Never hide a failed check or count an absent measurement as zero/pass. Infrastructure and application defects are not test-healing opportunities.
- Verify frontend build, backend build/analyzers, unit tests, real Playwright and local Feniks when possible; state unavailable checks explicitly. No newly introduced warnings.
- Include objective acceptance criteria and rollback/migration notes before marking a milestone complete.

## 6. Decisions to confirm

| Decision | Recommendation |
|---|---|
| Output roots | Start with the approved playground root; explicit additional approved local roots rather than arbitrary unrestricted disk access |
| DB | SQLite + EF Core local API, artifact-based ingest, PostgreSQL only if multi-user becomes necessary |
| Debug retention | Keep full application prompts/responses for synthetic runs; opt-in and redact for sensitive real data; define retention limits |
| Learning scope | Project-specific first, promote general rules only after cross-fixture evidence |
| Rule promotion | Human-approved trials and independent evaluation initially |
| Model allocation | Separate configurable learner model (default review model) and bounded budgets |
| Benchmark | Fixed baseline with held-out fixtures/mutations; choose repetitions/thresholds after observing variance |

## 7. Immediate implementation order

1. Prepare and review the private Git baseline (IMP-13). Confirm baseline v0.5/v0.3 on the user's Windows machine (IMP-00) before tagging and pushing; local provider configuration and run evidence remain local.
2. Fix actual folder selection (IMP-01).
3. Implement trace contract and debugger (IMP-02), in particular capturing prompts before dispatch.
4. Address plan feasibility, controlled plan revision and circular-healing detection (IMP-08/09/10) before expanding autonomous experiments.
5. Add SQLite persistence and history import (IMP-03).
6. Add metric comparisons and agent effectiveness measurements (IMP-04/11).
7. Implement targeted healing (IMP-12) and verify that unaffected scenarios are preserved.
8. Implement Learning Mediator, proposal registry and controlled trials (IMP-05/06), using multiple validated runs as evidence.

Do not implement the mediator as blind self-prompt rewriting before the diagnostic and evidence foundations exist. The aim is sustained measurable learning, not merely adding another agent.
