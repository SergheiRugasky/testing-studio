# Project development rules

- Maintain one clean project root. Keep sources in src, the synthetic app in
  fixtures, orchestration unit tests in tests/engine, and browser tests in
  tests/browser.
- Put run output in the ignored artifacts directory. Do not accumulate patches,
  duplicate implementations, historical logs, or backups in the active project.
- Update the existing npm entry points and README when workflows change.
- Keep the orchestration engine independent of any future reporting interface.
- Do not use real corporate application data, credentials, or API endpoints.
- Never relax permissions, run model-generated code, weaken assertions, or mark
  a test skipped to make the workflow pass. Unknown cases should stop for review.
- Preserve the fixed fixture and explicit validation gates. Run unit tests before
  delivery, and report browser/Feniks verification separately when unavailable.
