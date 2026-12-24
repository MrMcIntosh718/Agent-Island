# Integration capability report

Two independent workstreams are tracked: Command Center application development and Goose multi-agent runtime acceptance. Application fixture tests do not certify native agent behavior. Production remains unapproved.

## Goose installation

- Directly verified executable: `C:\Users\Professor X\AppData\Local\Programs\Goose\resources\bin\goose.exe`.
- Installed CLI reports version **1.64.0**.
- `--help` lists `acp` for stdio and `serve` for HTTP/WebSocket.
- `run --help` advertises `--recipe`, repeatable `--params`, `--output-format stream-json`, `--debug`, session resume and container-extension options.
- `acp --help` identifies an ACP stdio agent server.
- The first help/version attempts failed before parsing because the sandbox denied Goose log-file creation. A scoped permission for the existing Goose log directory allowed help inspection. This was an environment access failure, not evidence of broken CLI argument handling.

The application implements explicit application configuration → known installation location → current process PATH discovery. It does not change Windows PATH. Help probes use an argument array, no shell interpolation, hidden process windows, bounded output and a timeout. A failed version probe stops that probe sequence.

ACP is the preferred prospective execution boundary. CLI streaming is a compatibility candidate. Neither is enabled for agent execution: native permission-request handling, inherited tool permissions, developer-extension forwarding, effective filesystem confinement, cancellation, session restoration and event fidelity require dedicated acceptance. A correct working directory and native approval mode alone do not establish a filesystem sandbox. The execution endpoint returns HTTP 403.

Reference: [Goose ACP application integration](https://goose-docs.ai/docs/gdk/acp/). Installed help, rather than current website documentation, is the local capability authority.

## LM Studio

Configured application endpoint: `http://localhost:1235/v1`. Native read-only status: `http://localhost:1235/api/v0/models`. No settings were changed.

The original `C:\Users\Professor X\phase4-api-diagnostic.ps1` was absent. A replacement read-only diagnostic is delivered in the workspace as `outputs/api-diagnostic.ps1`. Its unique JSON report records **10/10 HTTP 200**, **zero inference requests**, **zero loaded models**, and unchanged canonical test-file integrity. See the linked raw report in the development handoff for its observation time; this is not a perpetual health guarantee.

Earlier connection-refused/time-out observations remain separate evidence. Connectivity later succeeded after network permission was available. The record does not prove whether earlier failures were entirely environmental or whether server state changed between observations.

The app can query inventory/status and decode chat-completion SSE. It accepts only an explicitly selected, already-loaded model and checks loaded state again before inference. No load/unload/configuration endpoint is exposed. Requests made by other clients are not controlled, and an external unload between the prerequisite check and inference remains a race. No real inference was performed by this development session.

LM Studio supports JSON-schema response formats, but rendering safety depends on local strict validation and Markdown fallback, regardless of model support. The current adapter supplies the schema in its prompt and accepts either validated JSON or Markdown. [LM Studio structured-output documentation](https://lmstudio.ai/docs/developer/openai-compat/structured-output)

## Runtime log investigation

Original log located at:

`C:\Users\Professor X\.lmstudio\apps\bionic\server-logs\2026-12\2026-12-21.1.log`

Historical local-time evidence:

| Time | Evidence |
| --- | --- |
| 08:10:59 | Native model-status request and client-disconnected/stopping-generation message |
| 08:11:00 | Gemma startup aborted: `Engine protocol startup was aborted` |
| 08:16:11 | Model APIs received requests and returned inventory again |
| 08:25:34 | Later historical Gemma startup logged one slot, 16384 context and model loaded |

Earlier log entries show four slots and 262144 context as well as successful 16384-context sessions. This supports historical inconsistency; it does not establish the current JIT configuration or why it differed. The sequence does not prove API polling caused the aborted engine startup. The restart transcript independently reports HTTP 500 and about 1.646 seconds elapsed. The later warm transcript failed on connectivity before inference.

## Analyzer acceptance

The three cases are independent repetitions of one canonical literal file-reading task. Each requires the exact model `google/gemma-4-12b-qat`, loaded context 16384, native orchestrator→analyzer delegation, developer-extension forwarding, a real read-only tool call, literal raw output, no invented interpretation, unchanged length/hash and no unauthorized actions.

Current accepted count: **0/3**. No case was attempted because no model was loaded. Connectivity failures and startup failures are not analyzer fidelity failures. A model-looking answer without native tool evidence cannot pass.

The existing warm script was inspected, not executed. It sets `GOOSE_MODE=auto`, prompts for interactive RUN/PASS, monitors status every two seconds, and can stop Goose on monitoring failure. Its auto override conflicts with preserving approval boundaries, and observing a loaded model does not establish inference/tool evidence. The original analyzer script with the known parameter error was not rerun. Coder, fast-check and Phase 5 remain locked.

## GPU monitoring

The app includes a read-only Windows WDDM/CIM adapter for GPU adapter memory and raw active-engine counters. Missing classes, driver limitations, timeout or denied access produce an explicit unavailable state, not zero usage. Values are cached with their sample time. Engine samples are not misleadingly added into a single total utilization percentage.

[Microsoft describes WDDM GPU engine and memory telemetry](https://devblogs.microsoft.com/directx/gpus-in-the-task-manager/). [Microsoft also documents limitations of GPU process memory counters](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/gpu-process-memory-counters-report-wrong-value). The app queries adapter memory and labels its source rather than claiming exact per-model VRAM allocation.

[AMD ADLX](https://gpuopen.com/adlx/) provides performance-monitoring APIs. A native ADLX helper would need compatibility and read-only-interface review; no SDK, driver, tuning feature or MCP GPU-control service was installed or enabled.
