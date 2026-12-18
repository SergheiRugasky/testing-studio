# Testing Studio development rules

- Keep Testing Studio separate from feniks-playground; never duplicate the
  orchestration, validation or Playwright execution logic.
- Only allow predefined engine commands and configured models. No general shell,
  arbitrary paths, arbitrary code execution, or remote access.
- Keep the API loopback-only by default. Local application checks are not a VM
  or a replacement for OS-level isolation or production authentication.
- Keep Angular UI in its own project and the backend application contracts,
  infrastructure and HTTP transport separated.
- Keep tests of the studio independent from the AI-generated test suites.
- Source code belongs in src and tests; runtime artifacts belong to the engine.
  Do not accumulate generated reports, patches, authentication state or backups.
- Preserve test assertions, status and evidence in portable HTML reports. Treat
  all model output as untrusted text, never executable HTML.
- Build and verify frontend and backend before claiming a clean delivery.
