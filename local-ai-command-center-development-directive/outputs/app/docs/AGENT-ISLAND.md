# Agent Island architecture and startup

Agent Island is the World tab in the Local AI Command Center, served on loopback port 4317. The Git-connected project folder is `C:\Users\Professor X\Downloads\Agent Island`, with the app at `C:\Users\Professor X\Downloads\Agent Island\local-ai-command-center-development-directive\outputs\app`. Its Git remote is `https://github.com/MrMcIntosh718/Agent-Island.git`, on `main`. The numbered development plan and checkpoints are kept separately in `D:\Projects&Ideas\Agent Island`.

## Start and use

```powershell
Set-Location -LiteralPath 'C:\Users\Professor X\Downloads\Agent Island\local-ai-command-center-development-directive\outputs\app'
npm run build
npm run start
```

Open http://127.0.0.1:4317/ and select a project, then choose **World**. `npm run build` refreshes the production files before startup. Stop the server with Ctrl+C in the same terminal. `launch-local.ps1` can also start the local production build and avoid starting a second server when one already responds on 4317. The local model endpoint is configured in the Command Center. Choose a model that is already loaded. Agent Island does not load models or start native Goose tasks from its World controls.

## Quick controls

- Use WASD or the arrow keys to walk, or click a walkable point. Drag to orbit, right-drag to pan, scroll to zoom, and use **Reset camera** to return to the isometric view. Choose an agent in **Camera** to follow it.
- Click an available agent to open its chat. Pick a loaded model before sending a prompt. The chat response streams into the conversation.
- Open **World settings** to choose Manual, Plan then approve, or Autonomous task mode. In approval mode, review the objective and explicitly approve or deny it. Review the returned result before accepting it.
- **Summon to HQ** or Alt+J gathers visible agents. It starts no task.
- Idle movement and construction are scripted locally and do not request model inference.
- Offline or locked roster states are visible in the sidebar. They do not prevent the World scene from opening.

- Walk with WASD or arrows, click a walkable destination, drag to orbit, right-drag to pan, scroll to zoom, and reset the camera. A* routes around obstacles and the shoreline.
- Enter Black House by double-clicking the headquarters, scrolling in far enough, or pressing Enter Black House. Click an occupied desk or an agent sprite to open the chat. The cutaway contains Operations, Engineering and Research workstations. Locked/ offline agents remain visibly unavailable.
- World settings configure Manual (one explicit task at a time), Approve (each assigned task needs a separate approval), or Autonomous (queues explicitly assigned conversational tasks serially). No mode grants new tools, invents tasks, starts agents automatically, or bypasses native Goose gates. Direct chat is explicitly user-submitted in all modes.
- Assign a task from the agent chat using an explicit loaded model. The existing execution queue handles the request, output streams to the shared conversation, and the task panel shows the recorded evidence. Click Accept verified result only after reviewing the actual output. Approval-mode denial never enqueues a run.
- Progress is equivalent evidence for conversational work: 0 pending; 25 queue/model preflight; 50 nonempty adapter chunk; 75 completed stream persisted; 100 explicit result review. Failure, cancellation and restart interruption preserve evidence without claiming completion. An idle project's reviewed task creates an automatic conversation checkpoint; a review while another run is active skips checkpoint creation. Manual checkpoints use the existing Command Center button or `/checkpoint`.
- The existing Local assistant and Goose have stable registry locations. Register an additional model-backed assistant explicitly by choosing a name and currently loaded model. It occupies a vacant Research workstation and South cottage; capacity is enforced. This is a direct local model assistant profile using the same queue, not native Goose delegation. Profiles, model bindings and task attribution are project-scoped.
- Quality presets affect render resolution, shadows, frame cap and ocean effects. Harbor district unloads and disposes dedicated resources, then rebuilds on demand. Day/night and reduced motion are per-project preferences; ocean audio starts only by explicit click. Hidden tabs suspend rendering. No cosmetic behavior invokes inference.

## Source and persistence

- `src/components/AgentIsland.tsx` — roster polling, preferences, registration and task/chat UI.
- `src/components/World.tsx` — WebGL scene, camera, Three.js instanced sprite frames and palm/stall batches, Black House cutaway and visual activity.
- `src/world/navigation.ts` — A* with line-of-sight simplification; `src/world/sprites.ts` — original procedural sprite atlas.
- `src/components/WorldTasks.tsx` — shared World/Conversation dashboard and explicit approval/review actions.
- `server/world.ts` — state derivation from runs/events and registry, versioned preferences. `server/app.ts` — authenticated project-scoped World endpoints and existing serialized model queue. Run attribution links user and assistant message IDs to the agent profile.
- SQLite schema v4 adds `world_tasks`; v5 adds `world_agent_profiles` and `world_run_agents`. No external recipe or provider configuration changes are required. Historical messages default to the Local assistant. Interrupted queued/running tasks are blocked on reopen, never automatically rerun. Preferences, camera, registration, task results and review metadata survive restart. Conversation checkpoints remain conversation-only, with World state durable in SQLite.
- Read-only `window.__agentIslandState` exists only while the canvas is mounted. It returns frozen position, camera, projection, animation, visibility, batch and measured renderer state. It has no control methods or credentials.

## Verification commands

```powershell
Set-Location -LiteralPath 'C:\Users\Professor X\Downloads\Agent Island\local-ai-command-center-development-directive\outputs\app'
npm run build
npm test
npm run test:http
node scripts/phase-1-playwright.mjs
node --import tsx scripts/phase-2-3-playwright.mjs
node --import tsx scripts/phase-4-playwright.mjs
node --import tsx scripts/phase-5-playwright.mjs
node --import tsx scripts/phase-4-playwright.mjs --native
node --import tsx scripts/production-input-playwright.mjs
node --import tsx scripts/production-resilience-playwright.mjs
```

Tests use dedicated ports and disposable databases. Native mode requires approved, already-loaded `google/gemma-4-12b-qat` at context 16384. The other provider tests use a controlled HTTP/SSE fixture. If Windows TEMP/TMP is an 8.3 alias, run Vitest in a process with canonical temp folder paths (no persistent environment changes), as documented in the phase handoff. Reports and screenshots are in `docs/`.

## Recovery

Use the desktop launcher or the command above. If the port is occupied, use the application's normal safe shutdown controls after checking active jobs. Do not delete arbitrary databases or force-kill unrelated processes. The v4/v5 migrations are additive; use a pre-migration SQLite backup for a deliberate downgrade after explicit approval. World rendering failure is isolated from the core application. Native Goose remains locked until recipe recovery, approved native approval transport, filesystem confinement and analyzer fidelity acceptance are established.
