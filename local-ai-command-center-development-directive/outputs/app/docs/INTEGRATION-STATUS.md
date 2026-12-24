# Integration release gate

Production readiness: **not approved**. This file preserves the historical operator baseline; see `INTEGRATION-CAPABILITIES.md`, the timestamped raw reports and the Validation dashboard for subsequent observations.

The following status was supplied by the operator during implementation. These are operator-reported observations, not checks executed or independently reproduced by this application.

| Component | Operator-reported status |
| --- | --- |
| Goose recipe syntax | VERIFIED |
| CLI argument handling | VERIFIED |
| Correct working directory | VERIFIED |
| Native approval enforcement | VERIFIED — observed |
| Idle API connectivity | VERIFIED — observed |
| Historical Gemma 16K loading | VERIFIED |
| Historical Qwen 16K loading | VERIFIED |
| Consistent JIT configuration | FAILED |
| Latest Gemma startup | FAILED |
| Analyzer fidelity | 0/3 passed |
| Production readiness | Not approved |

## Consequences

- Do not mark the Goose execution adapter verified from this table alone. Its permission transport, event mapping, and filesystem confinement require application-level tests.
- Historical model loading and idle connectivity do not establish current model startup or inference health.
- Do not change JIT settings, recipes, model assignments, context lengths, or existing Goose / LM Studio configuration in response to these failures.
- Keep model selection explicit. Endpoint discovery must not trigger inference or model management calls.
- Treat analyzer results as unverified until three defined cases pass against recorded evidence. Definitions were subsequently supplied: three independent repetitions of the same canonical literal-file reading test. See the read-only analyzer panel and integration capability report.
- Keep production readiness visibly unapproved until failures are resolved and the operator approves release.

## Locally observed by this implementation session

- Goose configuration directory exists; active provider is `lmstudio`, host is `http://127.0.0.1:1235`, and approval mode is enabled.
- Goose and `lms` were not discoverable on this shell's PATH. Installation versions and executable paths remain unresolved in this environment.
- The initial read-only `GET /v1/models` connection was refused. This observation is time-specific and does not contradict later operator-observed idle connectivity.
- No recipe was executed and no inference request was sent to the real endpoint during the initial audit.

Application tests use labelled fixtures and do not certify live Goose, LM Studio, JIT, or analyzer fidelity.
