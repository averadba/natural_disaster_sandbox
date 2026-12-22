# TerraForce — Interactive 3D Natural Disaster Simulator

TerraForce is a fully client-side, browser-based 3D sandbox for exploring how natural
disasters interact with terrain and the built environment. It has three modules over
procedurally generated coastal environments: **tsunami**, **hurricane** landfall and
**volcanic eruption**.

> **Disclaimer.** TerraForce is an educational and illustrative tool. Its simulations are
> simplified, scaled, and not validated for engineering design, emergency planning,
> evacuation decisions, insurance, or any safety-critical use. Numbers shown in the
> analytics panel are outputs of a simplified model, not predictions.

## Features (current milestone, v0.4.0)

- **Tsunami module** driven by a 2D shallow-water (local-inertial) solver running in a Web
  Worker: wave trains with drawback, configurable height, wavelength, direction, count,
  interval, turbulence and duration; terrain-aware run-up, inland flooding, canal
  propagation, seawall/obstacle blocking and recession.
- **Hurricane module** on the same flood engine: a moving storm brings surge, tide, storm
  waves, rain and wind damage. Eight scenarios range from Category 1 to Category 5, plus
  an eye passing overhead, a slow rainmaker, high tide, a seawall and the weak side.
- **Volcanic eruption module**: a volcano rises behind the town and produces lava, ashfall,
  bombs, pyroclastic flows, mudflows and fires. Eight scenarios range from Strombolian
  fountains to a Plinian catastrophe; every hazard can be tuned separately.
- **Procedural environments** (seeded, reproducible): Coastal City, Residential Coast,
  Rural Coast. Tropical Forest, Island and Port are on the roadmap (shown as "planned").
- **Structural damage model**: hydrostatic + drag loading versus capacity derived from
  material, type, height and resistance; six damage states (intact → collapsed), collapsed
  buildings become porous rubble that changes the flow.
- **Debris**: vehicles, trees and building fragments are displaced kinematically by the
  flow, with collision damage.
- **Rendering**: Three.js / React Three Fiber, GLSL water with depth tint, foam and
  inundation edge; procedural sky, rain and spray; instanced buildings/vegetation.
- **Analytics**: 12 live KPIs plus flooding/damage/zone charts, all derived from the
  simulation state; CSV and JSON export.
- **Overlays**: lava and ash thickness, water depth, flow speed, flow vectors, terrain elevation, damage state,
  inundation extent (Realistic / Analytical view).
- **Camera**: orbit, cinematic, top-down, street, first-person, aerial, wave-follow;
  saved views; keyboard pan (WASD/QE).
- **Scenarios**: presets, save/load to browser storage, JSON import/export with schema
  validation, run comparison, PNG screenshots, WebM recording (where supported).
- **Graphics presets** Low/Medium/High/Ultra with automatic recommendation, FPS and
  diagnostics overlay, WebGL context-loss handling and a no-WebGL fallback.

See [ROADMAP.md](ROADMAP.md) for what is not yet implemented (notably Rapier rigid-body
physics, the environment editor and the remaining environments).

## Quick start

Requirements: Node.js 20+ (developed on Node 26).

```bash
npm install
npm run dev          # http://localhost:5173
```

| Script | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check (`tsc -b`) and production build to `dist/` |
| `npm run preview` | Serve `dist/` on port 4173 |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript project build, no emit |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Playwright end-to-end tests (run `npm run build` first; starts `vite preview`) |
| `npm run check` | Lint + typecheck + unit tests + build |

First-time E2E setup: `npx playwright install chromium`.

## Deployment (GitHub Pages)

`.github/workflows/deploy.yml` lints, type-checks, tests, builds and deploys to GitHub
Pages on every push to `main` (or manually via *workflow_dispatch*). Enable it once in the
repository settings: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

The Vite `base` path is resolved automatically:

1. `VITE_BASE` environment variable, if set;
2. otherwise `/<repo-name>/` from `GITHUB_REPOSITORY` (set by GitHub Actions);
3. otherwise `/`.

All asset URLs are relative to that base, the worker is bundled as an ES module, no
routing is used (single page), and nothing requires `SharedArrayBuffer` or cross-origin
isolation, so the build works on plain static hosting.

## Controls

- **Mouse**: left-drag orbit, right-drag pan, wheel zoom.
- **Keyboard**: `W/A/S/D` or arrow keys move the camera, `Q/E` down/up, `Shift` faster,
  `Esc` closes dialogs. Simulation controls are in the bottom bar. See the in-app Help.

## Project layout

```
src/
  core/          math, units, seeded RNG, noise
  engine/        disaster-agnostic simulation engine (terrain, water, damage, debris,
                 environment generation, analytics)
  disasters/     DisasterModule interface, registry, tsunami, hurricane and volcano modules
  workers/       simulation Web Worker + message protocol
  simulation/    worker client, runtime buffers, controller
  render/        R3F scene, materials/shaders, camera, overlays, effects
  ui/            layout, panels, modals, controls
  state/         Zustand stores
  persistence/   scenario schema, local storage, exporters
  audio/         procedural WebAudio engine
e2e/             Playwright tests
```

More detail: [ARCHITECTURE.md](ARCHITECTURE.md), [SIMULATION_MODEL.md](SIMULATION_MODEL.md),
[CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md),
[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
