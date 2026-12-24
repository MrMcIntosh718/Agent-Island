# Security validation and release assessment

**Production release is not approved.** The app can be used as a local development preview while Goose execution remains disabled. This report is not an independent penetration-test certification.

## Enforced boundaries

- IPv4 loopback binding; no public listener or wildcard CORS.
- Strict Host and Origin checks; per-launch bearer token; cross-site session-bootstrap denial; CSP, nosniff and no-referrer headers.
- Strict Zod schemas for commands, projects, handoffs, manifests, checklist updates and model response blocks. Unknown executable fields are rejected.
- Raw HTML and remote images are disabled in Markdown. Script links are rejected. Generated code is displayed/copied as text only.
- No model-generated tool requests execute in direct chat. No project shell, file-write, load-model, change-settings or recipe-edit endpoint exists.
- Backend approval records are project-scoped, expiring and single-use. Digests bind the exact ID, project, action type, serialized arguments and expiry. Restore approvals also bind checkpoint contents. The action executes inside the same SQLite transaction that consumes approval.
- Imports cannot grant project access, execute approval claims, configure Goose or promote imported evidence into authoritative validation records.
- Canonical existing paths are checked using `realpath`, then compared with `path.relative`, including sibling-prefix rejection. This is not a general shell sandbox or a race-free new-file writer; no such writer is enabled.
- Model jobs are sequential within the application. Explicit warm-model prerequisites prevent deliberate automatic JIT loading. Partial output, cancellation, interruption and completion have distinct records.
- PID lock and SQLite WAL support a single application writer. Pending approvals expire on restart; interrupted jobs never restart automatically.

## Acceptance evidence

Authoritative counts and individual assertions are in `test-results.json`; the attachment/context update reports **42 passed, 2 skipped**. Both skipped cases require temporary Windows junction creation denied by the sandbox. All automated model/agent fixtures are isolated from the real application database and labelled test fixtures in this report.

Attachments use server-created immutable text snapshots under existing project path guards. The backend requires an explicit preview digest acknowledgment before enqueueing their contents, rejects unreviewed/tampered/cross-project snapshots, consumes each reviewed batch once, and does not reread source files after review. Folder expansion, per-file content, total bytes and file counts are bounded; omissions/partial files are visible. Model context receives file contents as untrusted reference data and no executable tool access. Tests verify the provider request contains the reviewed original even when the disk file changes. This is fixture evidence; no live model inference was performed for browser verification.

The file-browser update adds authenticated, project-scoped GET endpoints. It rejects absolute paths, traversal, NTFS alternate streams, recognized private paths and link components; limits directory scans/results; and opens only regular supported text files read-only. Handle identity is compared with checked file metadata, and previews are bounded to 64 KB. This does not create a general race-free OS sandbox against a hostile same-user process. No project file editing or agent filesystem tools are enabled. Browser interaction verified browsing, preview, reference insertion and keyboard completion; broader application browser acceptance remains pending. See `FILE-BROWSER-RELEASE.md` for this update's scope.

Covered cases include approval replay, changed action arguments, changed checkpoint contents, direct API bypass, missing authentication, foreign host/origin, path traversal, malformed rich output, unknown model actions, malicious handoff fields, offline endpoints, missing Goose executable discovery, explicit model selection, no-unloaded-model inference, queue serialization, all twenty command handlers, database reopen persistence, checkpoint metadata/checklists and safe renderer output.

`http-smoke-results.json` records checks against a real isolated application child process: startup, static HTML/JavaScript/CSS, CSP presence, unauthenticated denial, project storage, checkpoint command/query, Markdown export, Goose execution denial, authenticated shutdown and lock cleanup. It performs no real model inference and is not browser testing. The raw report contains the final count.

The latest `dependency-audit.json` reports **zero known registry vulnerabilities** after updating the test runner to resolve the originally detected advisories. This is a time-specific dependency audit, not a guarantee of defect-free dependencies.

## Unverified acceptance and limitations

| Item | Status and consequence |
| --- | --- |
| Temporary Windows junction escape test | BLOCKED/SKIPPED: sandbox returned EPERM when creating the junction. Do not count it as a pass. |
| Browser visual and end-to-end behavior | BLOCKED: browser-session tooling failed. Static renderer tests and HTTP checks do not substitute for UI interaction acceptance. |
| Goose native permission transport | PENDING: prior native approval observation is partial evidence; no dedicated application test passed. |
| Goose tool confinement | PENDING: working directory and prompt instructions cannot restrict arbitrary developer shell tools. Execution stays locked. |
| Native analyzer fidelity | PENDING 0/3: no accepted delegation/tool-call artifacts. |
| Current model startup and JIT consistency | UNKNOWN: last API diagnostic had no loaded models; historical failures and later recovery remain separate. |
| GPU provider availability/accuracy | Platform/driver dependent; inspect actual telemetry response. Unavailable is never represented as zero. |
| Local same-user programs | Outside the authentication boundary; another process running as the user can access loopback bootstrap and user-readable storage. |
| Data at rest | Plain local SQLite; no new encryption scheme or credential vault is introduced. Avoid importing secrets into conversations. |
| External model clients | App sequencing cannot serialize or prevent unloads/settings changes initiated outside this application. |

Goose execution must not be enabled until permission flow, approved-directory confinement, reparse/race behavior, cancellation, output provenance and native-event mapping pass in the actual installed environment. Production release additionally needs successful browser acceptance and explicit operator approval. No Windows startup entries, desktop shortcuts, D: storage, Tauri toolchains or system dependencies were installed.
