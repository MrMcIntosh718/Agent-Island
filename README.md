# Local AI Command Center
 
A separate local React/TypeScript workspace for structured responses, conversation recovery, handoffs, approvals and evidence tracking. **Development preview; production release is not approved.**
 
Use **Browse files** for approved-project folders and read-only text previews. The composer supports `/` command and `@` file-path autocomplete with Up/Down, Tab/Enter and Escape. References insert paths only, not file contents.
 
## Run
 
Requirements: Node.js 24 or newer, npm, and the existing LM Studio installations for optional integrations. Existing installations and configurations are not replaced.
 
From this directory:
 
```powershell
npm run build
npm run start
```
 
Open **http://127.0.0.1:4317**. Dependencies are already installed in the delivered workspace. `start-local.cmd` runs the existing production build without installing anything. `npm run dev` serves source through Vite on the same backend port; it is not a separate public dev server.
 
```powershell
npm run check
npm test -- --reporter=default --reporter=json --outputFile=docs/test-results.json
npm run test:http
npm audit
```
 
`test:http` needs the build and uses port 4321 and a disposable isolated database. It sends no model inference requests. It is an HTTP-process test, not browser automation.
 
Stop this application with Ctrl+C in its server terminal. An authenticated `POST /api/shutdown` also cancels app-owned jobs, closes SQLite and stops the backend. It does not stop the local service. Shutdown is covered by the HTTP smoke test.
 
Default app data: `.data/command-center.sqlite`. An absolute `COMMAND_CENTER_DATA_DIR` and optional `COMMAND_CENTER_PORT` may be supplied to this app process. Do not use an unauthorized or unrelated application directory for storage. No data relocation or startup registration has been performed.
 
## Current validation
 
- TypeScript and Vite build verified; inspect the generated reports for the latest run.
- Automated application tests use isolated fixtures. The Windows temporary-junction acceptance case is skipped where the OS sandbox denies junction creation.
- HTTP-process smoke coverage includes startup, authentication, persistence, export, locked execution and safe shutdown.
- Agent Island Phases 1–5 have Playwright evidence in `docs/phase-*-playwright.json`. Native direct Gemma chat/task, shared history, persistence and the HD-2D world are verified. Agent delegation and physical Explorer mouse drag remain separate production acceptance items.
- Historical API diagnostic: 10/10 HTTP 200 and canonical artifact unchanged. Current authorized Gemma 16384-context load and native conversational verification are recorded in `docs/phase-4-native-playwright.json`.
 
See [the user guide](docs/USER-GUIDE.md), [architecture](docs/ARCHITECTURE.md), [integration capability report](docs/INTEGRATION-CAPABILITIES.md), [security report](docs/SECURITY-VALIDATION.md), and [development handoff](docs/development-handoff.md).
 
## Agent Island
 
Select a project and open **World**. See [Agent Island architecture, controls and startup](docs/AGENT-ISLAND.md), [asset license manifest](docs/ASSET-LICENSES.md) and [production validation](docs/AGENT-ISLAND-VALIDATION.md).
