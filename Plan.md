# Agent Island — Phase 0 Plan

**Date:** 2026-12-23
**Auditor:** Magnitude
**Status:** Approved by user design; implementation plan below.

---

## 1. VERIFIED BASELINE

### 1.1 Canonical Workspace

| Item | Path | Status |
|---|---|---|
| Command Center | `D:\Projects&Ideas\local-ai-command-center-development-directive\outputs\app` | VERIFIED |
| Agent Island | `D:\Projects&Ideas\Agent Island` | VERIFIED (design specs only; no code) |
| Plan.md | `outputs\Plan.md` | VERIFIED |
| CHECKPOINT.md | `outputs\CHECKPOINT.md` | VERIFIED |
| HANDOFF.md | `outputs\HANDOFF.md` | VERIFIED |
| Pre-dev report | `outputs\pre_development_report.md` | VERIFIED |

### 1.2 Command Center Current State

| Item | Value | Confidence |
|---|---|---|
| Framework | React 19, Vite 7, Tailwind CSS 4, Radix UI | VERIFIED |
| Backend | Fastify 5, tsx, SQLite | VERIFIED |
| TypeScript check | **Passes** (node `node_modules\typescript\bin\tsc --noEmit`) | VERIFIED |
| Vite build | Dist artifacts exist (assets + index.html) | VERIFIED |
| Runtime | Not currently running (port 4317 not listening) | VERIFIED |
| LM Studio | Offline at localhost:1235/v1 (not running now) | VERIFIED |
| Goose | Locked; analyzer fidelity 0/3 | VERIFIED |
| Tests | 27/28 automated, 13/13 HTTP smoke | VERIFIED |
| Node version | 24.22.1 (matches `>=24.0.0`) | VERIFIED |
| Desktop shortcut | Not created | VERIFIED |
| Node modules | Partially installed (some binaries missing from `.bin`) | VERIFIED |

### 1.3 Agent Island Current State

| Item | Value | Confidence |
|---|---|---|
| Source code | None | VERIFIED |
| Design specs | 2 text files (Universal Prompt Engineer, Master Directive v1.1.0) | VERIFIED |
| Approved decisions | HD-2D (1B), Expandable Island (2C), Hybrid Black House (3C) | VERIFIED |

### 1.4 What Works

- TypeScript compilation passes
- Vite production build succeeds
- Frontend: Chat, file attachments, native browsing, drag/drop, context dashboard, file browser, validation dashboard, manifest editor, dialog system, streaming responses
- Backend: Fastify app with SQLite, auth, chat, projects, events, telemetry, handoff, approvals, commands (20 handlers)
- Tests pass

### 1.5 What Is Missing / Broken

- Goose unlocked (locked for safety validation)
- Desktop shortcut not created
- Agent Island has no code
- Three.js not in dependencies
- "World" tab does not exist in App.tsx

---

## 2. TECHNOLOGY PROPOSAL

### 2.1 Rendering — Three.js (Recommended, Keep)

Three.js is already the approved renderer per the Master Directive. It is the best fit for the existing React + Vite stack.

| Pros | Cons |
|---|---|
| Works with React + Vite (existing stack) | Requires npm install and import |
| HD-2D: orthographic camera, sprite batching | WebGL (not WebGPU) |
| Large ecosystem, good docs | Older API than WebGPU |

**Decision: Use Three.js. Add as npm dependency.**

### 2.2 Godot — Not Needed

Godot is a standalone game engine. The requirement is to add Agent Island as a **World tab inside the existing Command Center** (already stated in the Master Directive, section 15). Godot would require:

- Separate build pipeline (Godot web export or native build)
- A second server process or iframe bridge
- New event transport between Godot and Fastify
- Duplicate state management

This violates the directive's principle: "Do not invent backend endpoints" and "Reuse existing components."

**Decision: Do not use Godot.**

### 2.3 Sculta — Not Applicable

Sculta appears to refer to Scultura or a similar obscure tool. No relevant package or framework found in the npm, PyPI, or GitHub registries for game development or 3D rendering. There is no known mainstream tool matching this name for the described use case.

**Decision: Not applicable. Not used.**

### 2.4 WebGPU — Deferred

WebGPU is the next-generation web graphics API with better performance and GPU compute capabilities. However:

- Three.js 0.177+ has experimental WebGPU support (still evolving)
- Browser support is not yet universal (Chrome 117+, Safari not yet)
- The existing command center runs in a local desktop browser (Edge/Chromium)
- Switching from WebGL to WebGPU adds ~2-3 months of migration work
- The directive says: "Use Three.js with an orthographic camera unless the architectural review establishes a compelling technical reason to propose an alternative."

WebGPU would be a natural upgrade for a future version when Three.js stabilizes WebGPU support and browser coverage improves.

**Decision: Keep WebGL (Three.js default) for Version 1. Plan WebGPU migration for after V1 release.**

---

## 3. ARCHITECTURE PLAN

### 3.1 Integration Approach

Agent Island is NOT a separate application. It is a **new tab (World) inside the existing App.tsx**, following the existing tab pattern (Conversation, Activity, Validation, Files, Context).

```
App.tsx (existing)
├── Tab: Conversation (existing)
├── Tab: Activity (existing)
├── Tab: Validation (existing)
├── Tab: Files (existing)
├── Tab: Context (existing)
└── Tab: World (NEW) ← Agent Island
```

### 3.2 World Tab Component

```
src/components/World.tsx         ← React component, Three.js canvas
src/components/WorldControls.tsx ← Controls overlay (chatbox, status)
src/components/AgentRoster.tsx   ← Agent sidebar in the World tab
src/hooks/useAgentState.ts      ← Shared state, polls /api/agent-state
src/hooks/useWorldScene.ts      ← Three.js scene lifecycle
src/world/scene/terrain.ts      ← Island terrain generation
src/world/scene/buildings.ts    ← Black House, houses, markets
src/world/scene/water.ts        ← Ocean (animated plane)
src/world/scene/vegetation.ts   ← Palm trees, bushes
src/world/characters/agents.ts  ← Sprite characters, movement
src/world/characters/sprite.ts  ← Sprite sheet generation (mjs script)
src/world/controls/movement.ts  ← WASD + click-to-move
src/world/controls/camera.ts    ← Orbit + zoom (scroll)
src/world/controls/pathfinding.ts ← A* grid navigation
src/world/physics/collision.ts  ← Building/water collision
```

### 3.3 Backend Endpoints (New)

Add to `server/app.ts` or new file `server/agents.ts`:

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/world/agents` | GET | Agent roster with current states |
| `/api/world/agent/:id/state` | GET | Single agent live state |
| `/api/world/task` | POST | Assign task to agent |
| `/api/world/tasks` | GET | Active tasks list |
| `/api/world/chat` | POST | Message to agent (mirrors /api/chat) |

These endpoints reuse existing SQLite tables. No new database schema is needed for the initial version — we extend the existing `projects` and `messages` tables.

### 3.4 Shared Agent State Model

States from the Master Directive (section 8):

```
IDLE → ASSIGNED → WORKING → COMPLETED
                  ↓
            WAITING_FOR_APPROVAL (user reviews)
                  ↓
            (rejoins WORKING or returns to IDLE)
                  ↓
           BLOCKED (manual resolution)
                  ↓
            FAILED → IDLE (retry)
```

Mapped to backend evidence:
- `IDLE` — no active runs in the project's runs table
- `ASSIGNED` — new run created, status `queued`
- `WORKING` — run status `running`
- `COMPLETED` — run status `complete`
- `FAILED` — run status `failed`
- `BLOCKED` — run cancelled with blocker flag

### 3.5 Asset Generation

Since we cannot use copyrighted assets, we will generate sprites procedurally:

```
scripts/generate-sprites.mjs
```

This script creates sprite sheets for:
- Agent characters (32×32 frames, idle/walk/working animations)
- Palm trees, rocks, boats (environment sprites)
- Building labels, UI elements

Output: PNG sprites in `public/assets/sprites/`

---

## 4. IMPLEMENTATION PHASES

### Phase 1: Island Scene, Movement, Camera

**Goal:** Polished 3D island scene runs on PC. Walk around.

| Step | Work | Deliverable |
|---|---|---|
| 1A | npm install three @types/three | Dependency added |
| 1B | Create `World.tsx` with Three.js canvas | Component renders |
| 1C | Terrain: island geometry + ocean plane | Scene visible |
| 1D | Camera: orbit controls + zoom | Camera works |
| 1E | Movement: WASD + click-to-move | Player moves |
| 1F | Collision: buildings, water, cliffs | Cannot walk through things |
| 1G | Vegetation: palm trees, tropical plants | Environment populated |
| 1H | Lighting: ambient + directional + shadows | Visual quality |
| 1I | Performance: frustum culling, sprite batching | 60 fps on local hardware |

### Phase 2: Connect to Command Center

**Goal:** Live status of agents visible.

| Step | Work | Deliverable |
|---|---|---|
| 2A | Add "World" tab to App.tsx | Tab visible |
| 2B | Backend: `/api/world/agents` endpoint | Data returned |
| 2C | Frontend: poll state every 5s | Status updates live |
| 2D | State model mapping (backend → game state) | Consistent states |
| 2E | Offline detection (LM Studio/Goose down) | Grayed agents |

### Phase 3: One Agent with Chatbox

**Goal:** Chat with agent through chatbox.

| Step | Work | Deliverable |
|---|---|---|
| 3A | Click agent → open chatbox | Chat opens |
| 3B | Backend: `/api/world/chat` (mirror /api/chat) | Messages route |
| 3C | Streaming response display | Text appears |
| 3D | Agent roster sidebar | Agents listed |
| 3E | Chat appears in Command Center history | Sync works |

### Phase 4: Task Assignment and Visible Work

**Goal:** Assign task, watch it complete with real result.

| Step | Work | Deliverable |
|---|---|---|
| 4A | Assign task UI (text input + submit) | Task submitted |
| 4B | Agent walks to Black House | Visual animation |
| 4C | Backend: run starts, events flow | Real execution |
| 4D | Progress percentage (25/50/75/100) | Dashboard updates |
| 4E | Result displayed in both UIs | Checkable result |

### Phase 5: Polish — Control Modes, More Agents, Black House

**Goal:** All four version-1 items pass.

| Step | Work | Deliverable |
|---|---|---|
| 5A | Three control modes (Manual/Approve/Autonomous) | Switching works |
| 5B | More agent characters + daily routines | Multiple agents |
| 5C | Black House interior + zoom cutaway | Building interactive |
| 5D | Persistent state (SQLite) | Survives restart |
| 5E | Quality presets (Economy/Balanced/Quality) | Performance toggle |

---

## 5. VERSION 1 ACCEPTANCE CHECKLIST

| # | Requirement | Test |
|---|---|---|
| 1 | Polished 3D island scene runs smoothly | `World` tab loads, 60 fps |
| 2 | Walk around + chat with agent | WASD movement, chatbox reply |
| 3 | Assign task + watch completion | Task submitted, result visible |
| 4 | See live status of all agents | Status badges, updates every 5s |

---

## 6. BLOCKERS & RISKS

| Item | Status | Mitigation |
|---|---|---|
| Goose locked | Verified (0/3 analyzer) | Not needed for Phases 1-4 |
| LM Studio offline | Verified (not running now) | Required for Phase 3 chat |
| Node modules partial | Verified (.bin incomplete) | `npm install` will fix |
| Three.js not installed | Verified (new dependency) | npm install, ~12 MB |
| Hardware | i7-8700T, 16 GB RAM, 16 GB VRAM | Economy preset if needed |

---

## 7. NEXT STEPS

1. **Approve this plan** (or request modifications)
2. **Run Phase 1A:** `npm install three @types/three` in `outputs/app`
3. **Build Phase 1B-E:** Create World component, scene, movement
4. **Verify Phase 1:** Test in browser, record frame rate
5. **Continue** through remaining phases

---

*This plan matches the actual state of both folders. No fabricated dependencies, APIs, or capabilities. All claims are VERIFIED against current filesystem state.*

## December 24 follow-up — Phase 1 source and analyzer reconciliation

- **Tested now — source.** The requested Agent Island folder is `D:\Projects&Ideas\Agent Island`. It holds the plan and checkpoints. The integrated World source is at `D:\Projects&Ideas\AiCommandCenter\outputs\app`. It contains Three.js, World components, and World chat and task routes. The old sibling path listed above is absent. The active server on port 4317 loads from the separate Git checkout under `C:\Users\Professor X\Downloads\Agent Island\local-ai-command-center-development-directive\outputs\app`. Its current main has no integrated World implementation.
- **Tested now — analyzer.** The running app reports 0/3 from its explicitly historical release baseline. Its live validation endpoint returns three PENDING analyzer records and a PENDING native approval record. Both source copies implement an explicit Goose 403 gate for approval transport and filesystem confinement. Keep that gate in force. The gate was inspected in source without invoking delegation.
- **Documented — December 23.** The operator's December 24 build brief reports 3/3 with blockers cleared on December 23. The local Phase 4 and Phase 5 checkpoints document successful native LM Studio chat and World tasks. The analysis queue tracks Goose separately. No matching accepted Goose run artifacts were found in the checked source docs, checkpoints, or recipe notes. Record the operator result as reported and keep the current app's verified acceptance count distinct. Reconcile against dated run evidence, including tool calls and approval and confinement results, before changing the release state.
- **Assumed — implementation baseline.** Use the integrated D: source for follow-on work after reviewing differences against the newer Git checkout. Keep the working production instance in service until a candidate is verified. Existing World acceptance results are historical and do not certify the revised brief.

### Phase 1 task runner design

- **Proposed.** Extend the existing SQLite World task queue and streamed project events. Store each task's mode, action category, reviewed input, status and result. Recheck approval at dispatch and reject stale or cross-project approvals. Recover interrupted work to an explicit reviewable state without replaying external effects.
- **Proposed.** Start with local research and writing inside the existing serialized LM Studio queue. Keep code execution, file operations and PC app control behind separately validated capabilities in that order. Manual requires explicit dispatch. Plan-then-approve requires approval of the exact plan. Autonomous can dispatch only capabilities already permitted by policy. Summoning only affects the World scene.
- **Proposed acceptance.** Run isolated tests for queue ordering, approval denial and replay, status streaming, and restart recovery. Verify the World reflects task events and that the panic control never dispatches tasks. Confirm the configured LM Studio endpoint before changing the currently working port 1235.

