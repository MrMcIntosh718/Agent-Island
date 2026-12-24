# Agent Island — Game Design Update

Use this as an update to your AI's understanding of the game: paste it in so it incorporates everything below into the build.

(copy-paste)

Build me "Agent Island": a local-first desktop app that visualizes my local LLM agents living in an animated world, and lets me chat with them.

**Tech stack**
- Three.js for the 3D world (must run in a browser with low RAM usage; no game engine, no Blender dependency)
- Plain JavaScript or TypeScript, Vite for dev/build
- Agents connect to a local LLM backend (LM Studio local server (OpenAI-compatible API at http://localhost:1234) by default, configurable) — each agent is a named model + system prompt
- Architect it so the same scene can later run three ways: in a browser tab, as a live wallpaper (Lively Wallpaper / Wallpaper Engine), and in a Tauri desktop overlay with a hotkey-summoned chat panel. Keep the world rendering decoupled from the chat UI.

**The world**
- A tropical island like Jamaica: sand beach ring, turquoise water with animated waves, palm trees, green hills
- Centerpiece palace: a fusion of the White House painted entirely matte black (columns, portico, symmetrical wings) merged with Egyptian pyramids painted entirely polished gold, glowing gold trim and soft neon light seams, futuristic and mysterious
- 2D/3D hybrid look: 3D island and buildings, agents as 2D pixel-style sprites (billboarded) moving through the 3D space, each with a distinct color/outfit and a glowing status light (idle / thinking / talking)
- Real-time day/night cycle synced to my actual local clock: sunrise, midday, sunset, night — sun/moon position, sky colors, and palace window lights all follow real time
- Ambient animation: waves, swaying palms, drifting clouds, agents wandering paths, gathering, and idling at their spots

**Adaptable map (important)**
- Nothing is locked down. The island is data-driven: buildings, agent homes/workstations, paths, and decorations are defined in a JSON config, not hardcoded
- Each agent gets its own spot on the island (home/workstation) defined in config; adding a new agent to the config automatically gives it a spot — if no spot is assigned, claim the next empty plot or generate a new plot and extend the island
- Support empty building plots (glowing outline) and a construction state (scaffold/crane) that resolves into a finished building when a new agent is added
- I can add, move, and remove buildings by editing config (and later via an in-app build mode); the map re-renders from config without code changes

**Interaction**
- Click an agent to open a chat panel with that agent (streaming responses from the local model); the agent walks toward the camera / shows a thinking animation while generating
- Agent status lights reflect state: idle, thinking, speaking, offline (model not loaded)
- Camera: gentle idle drift for screensaver mode; drag to orbit, scroll to zoom when interacting

**Style**
- 100% unique hybrid: sleek futuristic + warm and playful + slightly mysterious; clean stylized shapes, soft painterly color, black-and-gold palace as the visual anchor against the tropical island

Start with a working prototype: island, palace (built from simple Three.js geometry — boxes, cylinders for columns, cones/pyramids), water, palms, 3 sprite agents wandering, real-time day/night cycle, click-to-chat wired to LM Studio, and the JSON config driving agent spots and buildings. Keep it performant enough to run as a wallpaper all day.
