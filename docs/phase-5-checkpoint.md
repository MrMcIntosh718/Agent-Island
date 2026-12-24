# Phase 5 checkpoint — 2026-12-24

Status: **PASS in isolated build**.

Evidence labels
- **Tested now** — Production TypeScript/Vite build passed. `node --import tsx scripts/phase-5-playwright.mjs` passed all recorded acceptance checks against isolated Fastify/SQLite and a controlled local-model fixture. New roster entry `Research fixture` claimed `west-garden`, construction advanced to `complete`, and the fixture chat-call counter did not change during construction. Browser reported 45 draws, 18 MB V8 heap, Radeon RX 9060 XT, zero page/console errors.
- **Tested now** — Active agents use a locally drawn, three-frame hooded elemental sprite atlas with status light. The Black House now has gold pyramid forms. The test verifies deterministic ambient movement, registration, browser rendering and construction completion.
- **Documented** — Canonical phase descriptions are in the Agent Island build brief and prior docs/development-handoff.md.
- **Assumed** — The supplied concept art is a style reference. Sprites and building geometry are procedural interpretations, not extracted or copied image pixels. The isolated app's normal roster polling still uses the existing local backend. Construction itself makes no model/provider requests.

Changed implementation: `src/components/World.tsx`. Acceptance coverage: `scripts/phase-5-playwright.mjs`. Captured results: `docs/phase-5-playwright.json` and `docs/phase-5-registered-agent.png`.

The production build is intended to remain available at `http://127.0.0.1:4396/` with a separate data directory under this isolated folder. The pre-existing original app on port 4317 was left untouched.

Known limitation: current registered assistant capacity is still constrained by the existing server profile/office mapping. Phase 5 acceptance covers one newly registered assistant and one available plot. Additional configuration-driven headcount expansion remains future work.
