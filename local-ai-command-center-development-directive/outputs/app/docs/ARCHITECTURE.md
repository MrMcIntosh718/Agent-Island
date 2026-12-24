# Local AI Command Center architecture

This application lives entirely under `outputs/app`. It does not share code, storage, ports, or configuration with AfterGlow. Production release is not approved.

## Runtime boundaries

```mermaid
flowchart TD
  Browser[React + TypeScript UI] -->|same-origin token-authenticated HTTP| API[Fastify on 127.0.0.1]
  API --> Contracts[Strict Zod contracts]
  API --> Policy[Backend approvals and action digests]
  API --> Queue[Single sequential inference queue]
  API --> DB[(SQLite WAL)]
  Queue --> Loaded[Read-only loaded-model prerequisite]
  Loaded --> LM[Existing LM Studio localhost:1235/v1]
  API --> Discovery[Goose discovery and help/version probe]
  Discovery --> Goose[Existing Goose 1.64.0 executable]
  API --> Telemetry[OS/process data and optional WDDM counters]
  API -. execution denied .-> Agent[Goose agent execution]
```

The backend binds only IPv4 loopback. Strict Host/Origin checks, an in-memory per-launch bearer token, JSON-only action routes, and CSP protect the browser boundary. The session bootstrap is same-origin; local programs running as the user are outside this threat boundary.

## Source map

| Path | Responsibility |
| --- | --- |
| `src/App.tsx` | Project navigation, conversation, state editor, approvals, activity and themes |
| `src/components/RichResponse.tsx` | Application-owned rich rendering and safe Markdown fallback |
| `src/components/ValidationDashboard.tsx` | Independent application/runtime evidence streams and read-only fidelity panel |
| `src/components/ui/` | Vendored shadcn-style Button and Radix Dialog components |
| `shared/contracts.ts` | Strict model blocks, commands, project manifest and handoff schemas |
| `shared/evidence.ts` | Six evidence statuses, provenance and canonical analyzer criteria |
| `server/app.ts` | Authenticated API, execution queue, command dispatch and backend checks |
| `server/commands.ts` | Registry, handoffs and atomic approval resolution |
| `server/store.ts`, `server/migrations.ts` | SQLite persistence and versioned upgrade from schema 1 to 2 |
| `server/goose.ts` | Explicit path → known location → current PATH discovery; bounded help probes |
| `server/lmstudio.ts` | Inventory, loaded model status and SSE decoding |
| `server/security.ts` | Canonical project directories and path confinement checks |
| `server/telemetry.ts` | Fixed read-only Windows CIM counter query with cache and unavailable states |
| `server/lock.ts` | Single application instance per data directory |
| `scripts/http-smoke.ts` | Isolated real-process HTTP acceptance test |
| `scripts/development-checkpoint.ts` | Records actual reports and saves this development handoff |

## Persistence

Node.js 24's built-in `node:sqlite` supplies SQLite without a third-party native SQLite binary. WAL and foreign keys are enabled. Schema 1 contains projects, messages, runs, events, checkpoints, approvals and settings. Migration 2 adds approval action digests, validation evidence and persistent checklist selections.

Projects store canonical approved directory roots. The application does not provide project file writes or shell tools. Conversation checkpoints also retain the project manifest, summary and checklist selections. Legacy message-only checkpoints remain readable. Restores create a recovery point for the current state before replacing it.

At startup, queued/running runs become `interrupted`; pending approvals expire. No interrupted work restarts automatically. A PID lock prevents a second application instance from opening the same data directory during ordinary operation. A stale PID that has been reused conservatively blocks startup for manual inspection.

Default data is `.data/` inside this dedicated app. `COMMAND_CENTER_DATA_DIR` can select an absolute alternative; no D: directory is provisioned automatically. Database backups should be made after clean shutdown, or through a future SQLite backup facility; copying a live `.sqlite` file alone can miss WAL contents.

Migration 3 adds project-scoped attachment batches. User selection creates bounded file snapshots; a digest binds their exact contents and selection metadata. Explicit preview confirmation marks a batch reviewed. Chat consumes it once in the same transaction that persists the queued user message. Reviewed content is sent as untrusted reference data; changes to the original file after preview cannot silently change what is sent. Valid reviewed drafts survive restart, while sent contents persist as conversation history. The manifest also has backwards-compatible `constraints` and `projectKnowledge` arrays, rendered in the Context dashboard and supplied to the model as project context.

## Model and agent execution

The application queue serializes its own inference requests. Explicit selection and two native loaded-model checks prevent deliberate JIT loading: once before acceptance and once before inference. No load, unload, model replacement, settings update or recipe-edit API is implemented. An external client can still change model state between a check and a request; this external race cannot be eliminated by this interface alone.

Model deltas are recorded in SQLite before polling to the browser. Completion, cancellation, partial-output failure and interruption are distinct states. Direct chat refuses model tool calls. Stream sizes, frame sizes and request duration are bounded. The structured schema is supplied as an instruction; grammar-constrained output is not required for safe rendering. Invalid JSON is treated as non-executable Markdown.

Goose supports ACP stdio and CLI streaming in the installed help output. The current backend intentionally provides capability discovery and a denied execution route. Help output does not certify native permission transport, project confinement, extension forwarding, cancellation or faithful event mapping. Those gates must pass before an execution adapter is enabled. No Goose agent sessions were launched by this implementation.

## Evidence and UI

Every validation result contains an identifier, status, source, observation time, log reference (or explicit absence), expected/actual results, historical/current classification and live/fixture/operator/artifact classification. Evidence is append-only through trusted backend routines; imported handoff evidence is stored as untrusted project context and is never promoted into authoritative validation records.

The UI polls application records every 1.5 seconds without overlapping polls. Native runtime status is not continuously polled during inference. The Validation tab has an idle-only probe. Model-provided metrics and timelines carry a provenance label; measured system panels and backend activity records have separate sources.

Raw HTML, remote model images, JavaScript callbacks and executable component definitions are unavailable. Only application-owned React components render validated data. Workflow diagrams use local SVG; Recharts receives bounded plain data and fixed application callbacks.

## Desktop direction

The current deliverable is a local browser interface with a Windows launch script. Optional Tauri v2 packaging would require a narrowly scoped sidecar capability, lifecycle tests, a production CSP, signing and Windows installer validation. No Rust/WebView/toolchain/system dependency was installed for packaging.
