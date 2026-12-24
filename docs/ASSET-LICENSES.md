# Agent Island asset license manifest

All visual/audio assets created for this update are original procedural assets generated from the project's source. They carry no third-party character, map, music or artwork dependencies.

| Asset | Origin / location | License disposition |
|---|---|---|
| Explorer and agent sprite frames (idle, walk, work) | `src/world/sprites.ts`, generated `public/assets/sprites/agent-atlas.png` (96×32) | Original project asset |
| Terrain, sand, ocean waves, beaches, mountain shapes, palms, village cottages, market stands, fishing boats, harbor | Three.js procedural geometries in `src/components/World.tsx` | Original project assets |
| Black House exterior and cutaway workstations | Original procedural geometry in `src/components/World.tsx` following approved hybrid design | Original project assets |
| Ocean ambience | Locally synthesized noise in `src/components/WorldSound.tsx`; no external recording | Original project audio synthesis |
| Favicon | Original geometric SVG data URI in `index.html` | Original project asset |
| Icons and renderer | Existing lucide-react and Three.js dependencies, see their installed LICENSE/package metadata | Library licenses apply; not external game assets |

Regenerate the original sprite atlas with `node --import tsx scripts/generate-sprites.mjs` using the existing Playwright installation. No model, browser, package or external asset installation is required.
