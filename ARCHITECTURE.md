# Architecture

TerraForce is a static single-page app. Everything runs in the browser: React for UI,
React Three Fiber for rendering, a Web Worker for simulation. There is no backend.

## Layers

```
 UI (React, Tailwind)          src/ui, src/App.tsx
   │  reads/writes
 State (Zustand)               src/state         settings, config, sim status, UI
   │
 Controller                    src/simulation/controller.ts
   │  postMessage (transferable ArrayBuffers)
 Simulation worker             src/workers/simulation.worker.ts
   │  uses
 Disaster modules              src/disasters/<name>     (DisasterModule interface)
   │  built on
 Engine                        src/engine     terrain, water, damage, debris,
                                              environment generation, analytics
 Core                          src/core       math, units, rng, noise

 Renderer (R3F)                src/render     polls the runtime buffers each frame
```

### Engine vs disaster modules

`src/engine` is disaster-agnostic: terrain, procedural environments, rasterisation to a
simulation grid, the shallow-water solver, the damage model, debris particles and
metrics. A disaster module (`src/disasters/types.ts → DisasterModule`) declares:

- `id`, name, availability, parameter definitions (`ParamDef[]`) and presets — the
  config panel is generated from these;
- `sanitize(params, environment)` — clamps/repairs parameters for stability;
- `createSimulation(world, params, environment, options)` → `DisasterSimulation` with
  `advance(seconds)` (fixed internal steps), `snapshot()` (fields, events, metrics) and
  `dispose()`.

`src/disasters/shared/CoastalSimulation.ts` is the common base for coastal disasters: it runs
water, damage, debris and analytics. Tsunami, hurricane and volcano subclass it and add boundary
forcing, events and, for the hurricane, wind, rain and surge through `beforeStep` and
`applyExtraDamage`. The volcano module steps its own solvers from `src/engine/volcanic` in the
same hooks; solidified lava raises the water solver's bed, and mudflows are water released into
that solver. `src/disasters/modules.ts` maps disaster ids to implementations for the
worker, stores, persistence and UI. Its `environmentFor` adds a volcano to the environment for
eruptions and removes it for every other disaster.

The registry (`src/disasters/registry.ts`) lists all disasters; unimplemented entries are
present as *planned* placeholders so the menu shows the roadmap without pretending they
work. Adding a disaster means adding a module directory and a registry entry; the
worker, controller, analytics panel and persistence are generic over `SimSnapshot` and
`SimMetrics`.

### Worker and data flow

1. The controller asks the worker to **generate** a world from an `EnvironmentConfig`
   (seeded). The world (buildings, vegetation, props, terrain parameters) is cloned
   back to the main thread for rendering.
2. **init** creates the simulation; **advance** messages step it by an amount of
   simulated time determined by the speed setting and real elapsed time.
3. After each advance the worker returns a snapshot: packed `Float32Array` fields
   (water surface, depth, velocity, damage, floating objects) transferred, not copied,
   plus events and metrics.
4. The main thread stores large arrays in a non-reactive `runtime` object and bumps a
   version counter. Renderers compare the version inside `useFrame` and update GPU
   buffers; React components only receive small reactive state (status, time, KPIs).
5. If Workers are unavailable the same code runs on the main thread
   (`SimulationClient` fallback).

A request token guards against stale responses after reset/regenerate, which is what
keeps repeated reset/restart safe.

No `SharedArrayBuffer` is used, so no cross-origin isolation headers are needed.

### Rendering

- `render/scene/Viewport.tsx` owns the `<Canvas>` (ACES tone mapping,
  `preserveDrawingBuffer` for screenshots, context-loss handling).
- `Terrain`, `Water`, `Buildings` (instanced), `Vegetation` (instanced), `DynamicObjects`,
  `Props`, overlays and effects are independent components fed by `runtime`.
- Water uses custom GLSL (`render/materials/waterMaterial.ts`) with a static fallback
  for the far ocean. Building façades are injected via `onBeforeCompile`.
- Quality presets (`state/settingsStore.ts`) control pixel ratio, shadows, grid
  resolution, object counts and effects. `FrameProbe` measures FPS and recommends a preset.

- `render/volcano` draws the eruption. Lava and pyroclastic clouds follow the simulated fields;
  ash is sent only when it has been updated, so `runtime.ash` keeps the latest copy.

### Persistence

`persistence/scenario.ts` defines a versioned scenario schema
(`SCENARIO_SCHEMA_VERSION`, `SIMULATION_VERSION`) with strict validation: unknown keys are
dropped, numbers clamped, enums checked. Scenarios and run summaries live in
`localStorage`. Exporters produce JSON, CSV, PNG (canvas and charts) and WebM recordings.

## Key decisions

| Decision | Why |
| --- | --- |
| Local-inertial shallow water instead of full SWE or SPH | Stable with large time steps, cheap enough for 112²–224² grids in a worker, handles wet/dry well. |
| Fixed simulation step independent of frame rate | Determinism and reproducibility across devices. |
| Kinematic debris now, Rapier later | Keeps Phase 2 deterministic and light; Rapier is planned for Phase 3 destruction. |
| `as const` objects instead of `enum` | `erasableSyntaxOnly` TS setting; plain JS output. |
| TypeScript 6.x | typescript-eslint does not yet support TS 7. |
| No router | Single view; avoids GitHub Pages deep-link issues. |
| Procedural assets and audio only | No third-party asset licensing concerns. |
