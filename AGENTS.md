# AGENTS.md — Agent Island

Instructions for any AI agent (local model, coding assistant, or island bot)
working in this repository. Owner: Danavan McIntosh. Read this first.

## What this project is

Agent Island runs Danavan's local LLMs on his PC (Cerebro) and visualizes
them as six animated agents living on a Jamaica-inspired island: black
mansion/White House fused with three gold Egyptian pyramids (glowing eye),
cliff terraces, agent houses with glowing color emblems, holo pads, beach,
palms, waterfall, boats. Real-time day/night cycle synced to actual time.
The map is adaptable: new buildings can be added and each new agent gets
its own spot. Agents have hangouts and a rest/play rhythm — they are not
bored. The panic button wakes all agents and gathers them when Danavan
speaks.

## Stack and layout

- React 19 + Three.js (browser, to save RAM) + Fastify server + TypeScript.
- App lives in `local-ai-command-center-development-directive/outputs/app`.
- Local server runs at `127.0.0.1:4317`.
- Local models are served by **LM Studio (Bionic)** — use its
  OpenAI-compatible local server. Do NOT switch to Ollama.
- Canonical copy: `D:\Projects&Ideas\Agent Island` (git clone, synced with
  github.com/MrMcIntosh718/Agent-Island). The Downloads copy is a backup;
  never edit it as the source of truth.

## The crew and model roles

Six bots, distinct colors, glowing status orb + holo accessory each:
gold leader (visor/drone), teal hooded coder, coral (puffs + robot),
violet long-coat, emerald tactical (dreads), black-and-white guardian.
Bot names are Danavan's to choose — do not rename them.

Model roles (from Danavan's uniform 10-prompt benchmark, 2026-12-26):

| Role | Model | Score |
|---|---|---|
| Router / front desk | Qwen3.5 9B | 44/50 |
| Daily driver | Gemma 4 12B QAT | 48/50 |
| Deep thinker | Qwen3.6 35B A3B | 45/50 |
| Coder | Qwen3 Coder 30B A3B | 43/50 |

## Hardware reality (design for this)

- Cerebro: i7-8700T, ASRock B365 Pro4, 16 GB DDR4-2666 (upgrade planned),
  RX 9060 XT 16 GB VRAM, ~500 W PSU. Spare GTX 1050 Ti 4 GB LP.
- Models live on `I:\moved from C\LMStudio-Models` (110+ GB). C: is tight —
  never download models or caches to C:.
- System RAM is the bottleneck: pause LM Studio during RL training runs.
- Set context length deliberately (e.g. 16K); AUTO loads too small for
  the big models.
- mmproj files are vision projectors, not duplicates. Never delete model
  files without Danavan's explicit approval.

## Rules for agents working here

1. **Own the context.** Read this file and the design notes before acting.
   If a fact is missing, ask Danavan — do not guess specs, ports, or paths.
2. **Build a loop.** Every change gets verified: run the build/tests, check
   the result, report what actually happened. Never claim success you did
   not observe.
3. **Danavan orchestrates.** He sets direction and success criteria;
   agents execute and report. Small incremental changes, explain why
   before the diff, no unrelated refactors, no new dependencies without
   approval.
4. **Local-first, private by default.** No cloud APIs for memory, chat, or
   extraction unless Danavan explicitly approves that service. His data
   stays on his machines.
5. **Verify before deleting or overwriting.** Check the surviving copy,
   the destination, and dotfiles (.gitignore is real and load-bearing)
   before removing anything. Show counts/scope first, then act.
6. **Keep deliverables separate** when Danavan asks for them separate.
   Do not merge prompts, docs, or lists he wants apart.
7. **Match his references faithfully.** When he supplies an image or exact
   design, reproduce it; do not substitute a generic version.
8. **Do not cut him off.** In voice or chat, let him finish a multi-part
   thought before summarizing or acting on it.

## Protocols under evaluation

- **AG-UI** (agent-to-user event protocol): candidate standard for how
  bots stream status, tool calls, and shared state to the island UI.
- **MemKernel** (fixed-size agent memory): reviewed and sandbox-tested
  2026-12-27; native core untested, local-config only if ever adopted.
  Do not install on Cerebro without Danavan's approval.

## Definition of done

Build clean, tests pass, app loads at 127.0.0.1:4317, LM Studio chat
verified, and Danavan has seen the result. Commit only what is understood
and verified; push via GitHub Desktop on Cerebro.
