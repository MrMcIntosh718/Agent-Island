# Master Handoff: Agent Island + Command Center

## /goal
Build **Agent Island**, a polished, game-like Jamaican beach village where my AI agents live, connected to my **Local AI Command Center**. The world comes first and real work second, but version 1 must do both. Quality matters more than speed. There is no deadline.

## Version 1 is done when
1. A polished 3D island scene runs on my PC.
2. I can walk around and chat with an agent through a chatbox.
3. I can assign a task and watch an agent complete it, with a real result.
4. I can see the live status of all agents.

## Agents
- General-purpose mix of work.
- Three control modes I can switch between:
  - **Manual:** I assign each task.
  - **Approve plan (default):** an orchestrator plans, I approve.
  - **Autonomous:** the orchestrator runs it, stopping only at gated actions.
- If time or hardware is tight, reduce the **number of agents** first.

## Look and tech
- HD-2D: pixel-art billboard characters in a 3D world. It must run smoothly on my PC.
- Coastal village on an expandable island, with a hybrid "Black House" headquarters.
- Three.js + Vite + TypeScript, shown as a **World** tab in the Command Center.
- GeoMeshy `.glb` scenery. I also want to use Godot, Sculta and WebGPU where they help. Propose each one's role before adding it.

## Models
- Local first (LM Studio, `http://localhost:1234/v1`), cloud free tiers as backup.
- The model stack is not fixed. Choose it yourself, test that it runs here, and record why.

## My machine
Windows 11, i7-8700T, RX 9060 XT (16 GB VRAM), **16 GB system RAM**, LM Studio, Goose Desktop.

## Current state
- Folders:
  - `D:\Projects&Ideas\local-ai-command-center-development-directive`
  - `D:\Projects&Ideas\Agent Island`
- Command Center is running on port 4317. Analyzer fidelity is 3/3. Blockers are cleared.
- Reported by an earlier AI, so check it in the code: Vite/Fastify UI, SQLite storage, task management.
- Agent Island: treat as not yet coded unless the folder shows otherwise.

## Phases
| Phase | Work | Passes when |
|---|---|---|
| 0 | Inspect both folders, write `Plan.md` | Plan matches what is actually there |
| 1 | Island scene, movement, camera | Runs smoothly, frame rate recorded |
| 2 | Connect to the Command Center, live status | Status changes show in the world |
| 3 | One agent with chatbox | A real model reply appears |
| 4 | Task assignment and visible work | A task finishes with a checkable result |
| 5 | Control modes, more agents, polish | All four version 1 items pass |

## How to work
- Keep working until the task is complete and verified. Do not ask permission for routine steps.
- Try at least 3 different approaches before reporting a blocker.
- Give each job its own clean session and end it with a test. Send failed jobs to an analysis queue.
- After each job, update `/checkpoints/handoff.md`.
- After each phase, also save `/checkpoints/phase-N.md`: what was built, test results, decisions, open problems, next step. Then continue.

## Gated actions: always need my manual approval
- Destructive operations
- History-altering git commands, or any push
- Access to credentials or secrets
- System or environment changes
- Software installs

Before asking, state the exact command, why it is needed, and which files, services or endpoints it affects.

## Start here
Read this file, then any existing `/checkpoints/handoff.md`, then begin Phase 0.
