# CLAUDE.md

Guidance for AI coding agents working in this repository.

## Project

TerraForce: client-side 3D natural disaster simulator (React 19 + TypeScript strict +
Vite + Three.js/R3F + Zustand + Tailwind 4 + Recharts). Deployed as a static site to
GitHub Pages. Modules: tsunami, hurricane and volcano. See README.md, ARCHITECTURE.md, SIMULATION_MODEL.md,
ROADMAP.md.

## Hard constraints

- Fully client-side. No Python, Streamlit, backend servers, databases or paid APIs.
- No `SharedArrayBuffer` / cross-origin isolation requirements.
- Only original, procedural or permissively licensed assets; record any third-party
  asset in THIRD_PARTY_LICENSES.md.
- Never present unimplemented features as working; label them *planned*.
- Keep the visible disclaimer: the simulation is illustrative, not for safety decisions.
- Do not push to a remote without the owner's approval.

## Commands

```bash
npm run dev         # dev server :5173
npm run lint
npm run typecheck   # tsc -b
npm test            # vitest (node env, src/**/*.test.ts)
npm run build       # tsc -b && vite build
npm run preview     # :4173
npm run test:e2e    # playwright, needs a build; uses vite preview
npm run check       # lint + typecheck + test + build
```

On this Windows machine Node lives in `C:\Program Files\nodejs`; in Git Bash prepend it to
`PATH` if `node` is not found.

## Conventions

- `erasableSyntaxOnly` is on: no `enum`, no parameter properties; use `as const` objects.
- TypeScript stays on 6.x until typescript-eslint supports 7.
- `src/core`, `src/engine`, `src/disasters`, `src/workers` must not import React/Three.
- Simulation randomness only through `Rng` (`src/core/rng.ts`); fixed time steps.
- Big typed arrays live in `src/simulation/runtime.ts`, not in Zustand/React state.
  Renderers poll `runtime` version numbers inside `useFrame`.
- Every KPI must be computed from simulation state (`src/engine/analytics/metrics.ts`).
- Components that are React-refresh boundaries export only components (move constants
  and helpers to sibling `.ts` files).
- E2E selectors use `data-testid` attributes (see `e2e/app.spec.ts`).
- Charts follow the dark palette in `src/ui/panels/chartTheme.ts`; no dual axes.

## Where things are

- Disaster contract: `src/disasters/types.ts`; registry: `src/disasters/registry.ts`.
- Tsunami: `src/disasters/tsunami/` (params/presets/sanitize, wave source, simulation).
- Hurricane: `src/disasters/hurricane/` (params/scenarios, parametric storm, simulation).
- Volcano: `src/disasters/volcano/` (params/scenarios, eruption timing, simulation), solvers in
  `src/engine/volcanic/`, cone in `src/engine/terrain/volcano.ts`, visuals in `src/render/volcano/`.
- Shared flood/damage/debris loop: `src/disasters/shared/CoastalSimulation.ts`; module lookup:
  `src/disasters/modules.ts`; environment params: `src/disasters/shared/environment.ts`.
- Solver: `src/engine/water/ShallowWaterSolver.ts`; damage: `src/engine/damage/`.
- Environments: `src/engine/environment/generators/`, rasterisation in `rasterize.ts`.
- Worker: `src/workers/`; main-thread orchestration: `src/simulation/controller.ts`.
- Scene: `src/render/scene/SceneContents.tsx`; water shader: `src/render/materials/waterMaterial.ts`.
- Persistence/schema: `src/persistence/scenario.ts` (bump `SCENARIO_SCHEMA_VERSION` on
  breaking changes).

## Definition of done for a change

Lint, typecheck, unit tests and build pass; E2E passes for UI changes; behaviour verified
in the browser; CHANGELOG.md (and SIMULATION_MODEL.md for model changes) updated.
