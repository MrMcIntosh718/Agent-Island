## Agent Island Phase 2–3 — implemented and verified (2026-12-23)

- Phase 2: authenticated `GET /api/world/agents` derives project run and approval state from SQLite, reads currently loaded LM Studio models, and reports Goose as locked or offline. The roster refreshes every five seconds and grays unavailable agents. An observed reconnect updates both the roster and the Command Center model selector.
- Playwright: 13 checks passed against the actual application server, isolated SQLite, and a controlled LM Studio HTTP/SSE fixture. Offline-to-online polling, sprite selection, streaming, working/completed states, and two-way history sync passed with no page errors. See `app/docs/phase-2-3-playwright.json` and `app/docs/phase-3-*.png`.
- Regression: TypeScript and Vite build pass; all 44 Vitest checks (including Windows junction cases) pass with a canonical Windows TEMP/TMP path; real HTTP smoke passes 13/13. The initial test run using the short-name TEMP alias failed seven assertions; rerunning with the canonical directory resolved them. `npm run build/check/start/test` use direct Node entry points because Windows CMD misinterprets the ampersand in the project path.
- Native LM Studio read-only status request timed out, so actual model inference remains unverified. No model was loaded during verification. Goose remains locked; original Command Center Phase 5 was not executed. Physical-GPU 60 FPS acceptance is unmeasured. Production is not approved.
- Resume point: Agent Island Phase 4 (task assignment and visible real work), following native runtime availability and the original integration boundaries.

Final integrated-build rerun: Phase 1 verified again, including orbit drag, at 51 FPS / 51 draws / 4,118 triangles (the assistant sprite is now present). Phase 2 live read-only roster reported Local assistant OFFLINE and installed Goose LOCKED. Phase 2–3 Playwright fixture repeated successfully with 13 checks. Evidence: `docs/phase-1-final-playwright.json`, `docs/phase-2-native-roster.json`, `docs/phase-2-3-playwright.json`.

## Current acceptance
Approved LM Studio server startup succeeded, then approved load of installed Gemma 16384 context. Live roster now sees Local assistant IDLE with loaded model and installed Goose LOCKED. Fixture browser polling and actual backend disconnect/reconnect passed. Verified agent registration and model/project scope in Phase 5. Evidence: `app/docs/phase-2-native-roster.json`, `phase-2-3-playwright.json`, `production-resilience-playwright.json`.

## December 24 — Phase 2 isolated map test

- **Tested now.** D: contains the integrated Three.js World, chat, tasks and preferences. Downloads main at 192a295 contains Genie, portraits, the chart split and the shared LM Studio runtime endpoint fix. D: has no equivalent runtime controller. Keep both histories in view before integration.
- **Tested now.** Isolated copy at C:/Users/Professor X/AppData/Local/Temp/agent-island-phase2-1798122662532. Cottage walls, roofs, doors and navigation obstacles share positions from src/world/island-map.json. The baseline build and JSON-only variant both rendered in the World tab in headless Edge. Changing west cottage x from -11 to -15 moved the actual mesh and its normalized screen x from 0.438 to 0.388. Both canvases advanced at least 25 frames after sampling with no page errors. Run phase2-map-smoke.mjs from the isolated app after building to repeat the test. The script restores the JSON and leaves the variant artifacts until rebuilt.
- **Tested now.** Original listener remained on 4317 with PID 11000. Isolated server source matched the D: server file by hash, including its Goose lock. Both test listeners shut down.
- **Build note.** The copied D: dependencies lacked packages. Existing dependency files were copied from Downloads into the isolated directory to complete the build. Vite reported a large initial bundle.
- **Documented.** Existing island and Black House are described in checkpoints/phase-5.md.
- **Assumed / pending.** This is the first map slice. HQ, workstations, paths and plots still need JSON coverage. PC-clock day/night and physical GPU performance were not verified in this pass.

## Phase 2 follow-up — Map and PC-clock lighting

- **Tested now.** The isolated map config at C:/Users/Professor X/AppData/Local/Temp/agent-island-phase2-1798122662532/src/world/island-map.json controls cottage positions, HQ placement, three HQ-relative workstations, two paths and two plots. HQ position also feeds navigation clearance and its camera target.
- **Tested now.** Headless Edge rendered the production World. Playwright fixed the browser clock at local noon and then local midnight in the same page. Sun intensity changed from 3 to 0, moonlight from 0 to 0.55, and HQ window emission from 0 to 0.85. The browser repeated the check after moving the west cottage through a JSON edit. Both scenes advanced frames without page errors. The fixture restored the original map.
- **Tested now.** The native Goose route still returns 403 and the adapter only performs discovery and capability probes, as established by source inspection. No executable task adapter exists in this copy. Execution remains unavailable. The live app on 4317 was kept running.
- **Documented.** The prior Phase 2 entry covers the source comparison and isolated build setup.
- **Pending.** Physical GPU performance, visible sun and moon geometry, and a native Goose execution adapter with verified approval and filesystem confinement remain open.

## Phase 2 acceptance — visible sky and Radeon GPU

- **Tested now.** The isolated World draws a sun mesh at local noon and a moon mesh at local midnight. Headed Edge screenshots verified each disk in the canvas and the HQ window lighting at midnight. The sun and moon are framed relative to the diorama camera. Both disks pick up some tint from the water layer in the captured view.
- **Tested now.** WebGL identified AMD Radeon RX 9060 XT through ANGLE Direct3D 11, with software rasterization disabled. The Balanced preset measured 60.1 FPS on the baseline and 59.9 FPS after the map edit, over approximately 3.5 seconds each, with 43 draw calls in the sampled frame. No page errors were recorded.
- **Tested now.** The west cottage moved from x=-11 to x=-15 after changing only the JSON map. The test restored the baseline. The original production app on 4317 remained running.
- **Documented.** The map and local-clock setup are recorded in the previous Phase 2 entry. Screenshots and the repeatable smoke script are in C:/Users/Professor X/AppData/Local/Temp/agent-island-phase2-1798122662532.
- **Assumed.** The measured frame rate represents this local test scene and hardware configuration.
