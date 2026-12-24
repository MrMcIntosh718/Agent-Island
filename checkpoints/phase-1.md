
## Agent Island Phase 1 — browser acceptance (2026-12-23)
- Playwright Chromium production build: World canvas, keyboard movement, click-to-move, wheel zoom and camera reset exercised; screenshots confirm player movement and zoom. No page errors. 51 FPS, 49 draws, 4,092 triangles in headless Chromium; 60 FPS on physical GPU remains unmeasured.
- Evidence: `app/docs/phase-1-playwright.json` and `app/docs/phase-1-*.png`.
- Phase 2–3 completed. See phase-2.md and phase-3.md.


Final integrated-build rerun: Phase 1 verified again, including orbit drag, at 51 FPS / 51 draws / 4,118 triangles (the assistant sprite is now present). Phase 2 live read-only roster reported Local assistant OFFLINE and installed Goose LOCKED. Phase 2–3 Playwright fixture repeated successfully with 13 checks. Evidence: `docs/phase-1-final-playwright.json`, `docs/phase-2-native-roster.json`, `docs/phase-2-3-playwright.json`.

## Current acceptance — integrated build 2026-12-23
Read-only `window.__agentIslandState` was added. Actual Playwright clicks verified walkable target arrival, invalid water/headquarters/cliff clicks, WASD movement, orbit, zoom, camera reset and shore collision. Stable Balanced sample 60.01 FPS on physical AMD Radeon RX 9060 XT via ANGLE D3D11; one instanced character batch in idle view, startup sample 49 FPS, 40 draws / 2,516 triangles afterward. Evidence: `app/docs/phase-1-final-playwright.json` and `phase-1-before.png`, `phase-1-movement.png`, `phase-1-zoom.png`. Screenshots reviewed.
