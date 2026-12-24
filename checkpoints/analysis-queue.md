# Analysis queue — Agent Island
 
## Source selection (2026-12-23)
The canonical D: Agent Island Plan.md defines Phases 1–5 and no later numbered phases. Its checkpoints/handoff.md is newer and agrees with implementation. The slightly newer Command Center outputs/Plan.md defines complementary milestones A–I, not conflicting numbered phases. Downloads contains duplicate design documents and older staging; D: is canonical. The current task explicitly asks to continue through the plan, so implement numbered Phases 4–5 and remaining independent A–I acceptance work within scope.
 
## Native LM Studio runtime — BLOCKED
Three read-only attempts: localhost:1235/v1/models, 127.0.0.1:1235/api/v0/models, [::1]:1235/v1/models each failed ECONNREFUSED; no listener on 1235. Native inference, real-task acceptance, original verification and concurrent native performance remain open. Continue controlled HTTP/SSE fixture tests without altering LM Studio settings, installing or loading models. Native installation is present and locked pending verified 3/3, approval transport and confinement. No bypass.
 
## Baseline
Build passed, Vitest 44/44, HTTP smoke 13/13, Phase 1 Playwright 51 FPS and Phase 2–3 Playwright 13/13 on current code. Native roster OFFLINE/LOCKED. Browser screenshots in app/docs. Physical GPU 60 FPS still unverified. No installs needed.
 
## Native runtime recovery — RESOLVED
User approved lms server start --port 1235, shortcut creation, graceful final app restart, and loading already-installed google/gemma-4-12b-qat at 16384 context. Both read-only model endpoints returned 200, native status confirmed loaded context 16384, LM Studio actual Playwright chat/task succeeded. Native task result 42, 100% after review. The native server/model remain available.
 
## Production milestone C — BLOCKED
Three independent checks: (1) installed 1.64.0 ACP/CLI help confirms transport/extension options but no accepted confinement; (2) native recipe validation 4/5: orchestrator, fast-check and writer valid, coder invalid because missing title; (3) current app 403 permission-confinement gate confirmed in actual HTTP and browser tests. Existing local developer shell tools are not sandboxed by a working directory. Native 0/3 and actual delegated task remain awaiting separately authorized safe verification environment/transport. No changes to recipes or permissions. No Docker/Podman executable discovered. Installed WSL existence does not establish safe configured confinement.
 
## New integrity and confinement evidence (2026-12-23)
- D:\goose-recipes\subrecipes\coder.yaml is 3 bytes, SHA256 6BDF66B5BF2A44E658BEA2EE86695AB150A06E600BF67CD5CCE245AD54962C61. Historical accepted copy was 3,484 bytes, SHA256 342F4E1F7E44EDE9945D36ED5F0FA1EC423988C07EB01239299DAD5227F1704E. Root coder.yaml is 0 bytes. Orchestrator and validate-recipes.ps1 retain historical matching hashes. Search for coder YAML backups across D:\goose-recipes, D:\Projects&Ideas, user Codex documents and Downloads found only these two damaged files. Existing recipe not overwritten; recovery needs known-good copy and explicit approval if replacing it.
- Container approach unavailable: Docker/Podman commands absent; `wsl --list --quiet` returned Wsl/REGDB_E_CLASSNOTREG. ACP and CLI advertised capabilities but did not establish confinement. A separate safe native run environment and approval transport remain required.
- Native Gemma conversational task and concurrent rendering passed without additional delegation; this does not constitute full fidelity (0/3).
 
## Physical Explorer drag — partial acceptance
Chromium native file chooser and native filesystem-path drag through DevTools were verified for both file and folder, including exact relative path and local-only preview. Existing attachment/security fixtures additionally passed. The Windows computer-use skill exposes a drag within one returned target window, not a verified cross-window Explorer-to-browser drag. Physical Explorer mouse gesture is untested; browser-level native-path behavior is verified. No user files were dragged or transmitted.
 
## Background visibility testing: headless tab switch, headed tab switch and headed CDP minimize did not expose document.hidden. Playwright bundled Chromium arguments disable background throttling and occlusion handling; fourth approach removes those flags and disables focus emulation. Actual restart/offline and WebGL recovery checks already pass independently.
