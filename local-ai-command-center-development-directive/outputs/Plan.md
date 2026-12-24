# Project Plan: Local AI Command Center + Agent Island

**Current Status:** Audit Complete. Workspace Verified.
**Hardware Budget:** i7-8700T, RX 9060 XT (16GB VRAM), 16GB RAM.
**Rendering Policy:** HD-2D Split (3D Environment / 2D Billboards).

## Milestone A: Baseline & Architecture
- [x] Pre-Development Audit (Complete)
- [x] Plan Formulation & Approval (Complete — Agent Island\Plan.md, Phase 0 done)

## Milestone B: Command Center Completion
- **Job B1:** Build & Type Check Verification. Run `npm run check` and `npm run build` from `outputs/app`. Verify `dist` creation.
- **Job B2:** Windows Shortcut Deployment. Run `create-desktop-shortcut.ps1`. Verify launch of `http://127.0.0.1:4317/`.
- **Job B3:** Native Input Verification. Manual testing of:
    - File/Folder Browser Picker.
    - OS File Explorer Drag & Drop (Relative path preservation).
    - Attachment preview/removal/staging logic.
- **Job B4:** LM Studio Endpoint Verification. Verify connectivity to `http://localhost:1235/v1` and read-only inventory access.

## Milestone C: Goose Production Integration
- **Job C1:** Analyzer Fidelity Resolution. Diagnose and fix issues preventing the analyzer from reaching 3/3 fidelity.
- **Job C2:** Phase 5 Execution. Execute the original Phase 5 requirements once prerequisites are met.
- **Job C3:** Goose Production Unlock. Verify:
    - Recipe/subrecipe routing.
    - Extension forwarding.
    - Real task round-trip (Command Center -> Agent -> Result).
    - Approval-gate enforcement.

## Milestone D: HD-2D Island Foundation
- **Job D1:** Three.js World Setup. Implement `WebGLRenderer`, Orthographic Camera, and basic scene graph.
- **Job D2:** Navigation & Collision. Implement WASD/Click-to-move with A* or similar pathfinding.
- **Job D3:** Environmental Rendering. Implement terrain, water (animated), and basic vegetation.
- **Job D4:** Resource Management. Implement district loading/unloading and texture atlas/instancing.

## Milestone E: The Black House
- **Job E1:** Architecture Construction. Build the symmetrical White House + Egyptian pyramid hybrid (Black obsidian/gold).
- **Job E2:** Interior Cutaway. Implement zoom-based interior reveal and room navigation.
- **Job E3:** Workspace Integration. Connect agent "Offices" to the Black House interior.

## Milestone F: Live Agent Integration
- **Job F1:** Agent Roster & State Model. Implement `IDLE`, `ASSIGNED`, `WORKING`, `OFFLINE`, etc.
- **Job F2:** Procedural Sprite Generator. Build `scripts/generate-sprites.mjs` for 32x32/48x48 billboard sprites.
- **Job F3:** Daily Routines. Implement lightweight state-machine behaviors for idle agents (roaming, visiting homes).
- **Job F4:** Real-time Task Sync. Connect agent visual activity to backend task progress.

## Milestone G: Dashboard & Persistence
- **Job G1:** Milestone Dashboard. Implement the 0/25/50/75/100% progress tracking for all tasks.
- **Job G2:** SQLite Persistence. Persist agent identities, home assignments, and conversation history.
- **Job G3:** Checkpoint System. Implement manual and automatic checkpointing for recovery.

## Milestone H: Expandability & Optimization
- **Job H1:** Modular World Architecture. Implement registry-based agent/building registration.
- **Job H2:** Performance Tuning. Implement "Economy/Balanced/Quality" presets.
- **Job H3:** Resource Monitoring. Integrate WDDM counters and JS heap monitoring.

## Milestone I: Production Verification
- **Job I1:** Acceptance Test Suite. Execute and verify T01–T32.
- **Job I2:** Independent Final Review. Document results and identify known limitations.
- **Job I3:** Final Delivery. Provide documentation, license manifest, and startup guide.
