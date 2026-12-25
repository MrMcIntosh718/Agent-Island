# Goose removal proposal

## Current state

Goose execution is disabled by the backend. `POST /api/integrations/goose/run` returns HTTP 403, and the existing acceptance test verifies that the request creates no run. No Goose npm package is declared in `package.json`.

## Project dependencies to review before removal

- `server/goose.ts` discovers the Goose executable and implements the read-only capability probe.
- `server/app.ts` imports discovery/probe logic, returns Goose status, accepts the executable setting, records probe evidence, and exposes the hard-locked run endpoint.
- `shared/world.ts` includes Goose in the agent catalog and island placement. `server/world.ts` consumes the shared agent catalog without a Goose-specific branch.
- `src/App.tsx`, `src/components/World.tsx`, and `src/components/ValidationDashboard.tsx` display Goose health, identity, or validation status.
- `shared/integration-status.ts`, `server/evidence.ts`, and `server/context.ts` describe Goose capability, lock, and release evidence.
- `launch-local.ps1` checks that Goose is disabled during startup validation.
- Tests in `tests/acceptance.test.ts`, `tests/files.test.ts`, `tests/attachments.test.ts`, and `tests/security.test.ts` cover disabled execution, executable discovery, approval, and confinement behavior. Keep the generic approval and filesystem tests even if Goose-specific references are removed.
- `docs/USER-GUIDE.md`, `docs/SECURITY-VALIDATION.md`, `docs/agent-island-checkpoint.json`, phase evidence JSON files, and HTTP smoke evidence contain Goose status or historical results.

## Proposed removal sequence

1. After explicit approval, remove Goose executable discovery/probe UI and its stored setting/probe fields.
2. Remove Goose-only island identity and replace Goose-specific health/evidence labels with a generic optional-agent integration status.
3. Keep the run endpoint returning a stable disabled response until clients are migrated, then remove it in a separately reviewed change.
4. Retain approval, project-root confinement, traversal/symlink denial, and generic integration tests. Remove only tests that assert Goose-specific discovery or labeling.
5. Update user and security documentation, regenerate current evidence, run the complete suite and build, and review the resulting diff before any commit.

No Goose file, setting, executable, recipe, or external configuration was removed or changed for this proposal. The installed executable and any external recipes are outside this project’s repository scope.
