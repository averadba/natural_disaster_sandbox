# Contributing

## Setup

```bash
npm install
npx playwright install chromium   # once, for E2E tests
npm run dev
```

## Before opening a pull request

```bash
npm run check        # lint + typecheck + unit tests + build
npm run test:e2e     # end-to-end tests against the production build
```

CI runs the same steps (`.github/workflows/deploy.yml`).

## Guidelines

- **TypeScript strict**, no `any` unless unavoidable and commented. Use `as const`
  objects instead of `enum` (the project enables `erasableSyntaxOnly`).
- **Keep the engine disaster-agnostic.** Code specific to one disaster lives in
  `src/disasters/<name>`; shared physics, environments and analytics live in `src/engine`.
- **Simulation code must be deterministic**: use `Rng` from `src/core/rng.ts` (never
  `Math.random`) and fixed time steps. Never import React or Three.js in `src/engine`,
  `src/disasters` or `src/workers`.
- **Large arrays never go into React state.** Put them in `src/simulation/runtime.ts` and
  update GPU buffers in `useFrame`.
- **Analytics must come from simulation state.** Do not add animated or hard-coded KPIs.
- **Be honest in the UI.** Unimplemented features are labelled *planned*; physical
  quantities from simplified models are labelled as such.
- **Assets**: only original, procedurally generated, or permissively licensed assets.
  Record every third-party asset in `THIRD_PARTY_LICENSES.md`.
- Add or update tests with behaviour changes (`*.test.ts` next to the code; E2E in `e2e/`).
- Update `CHANGELOG.md` and, when the model changes, `SIMULATION_MODEL.md`.

## Adding a disaster module

1. Create `src/disasters/<id>/` with params, presets, `sanitize`, and a
   `DisasterSimulation` implementation.
2. Export a `DisasterModule` and mark it `available: true` in `src/disasters/registry.ts`.
3. Add it to the lookup in `src/disasters/modules.ts` (used by the worker, stores and UI).
4. Add unit tests for stability, determinism and monotonic responses.
5. Document the model in `SIMULATION_MODEL.md`.

## Commit messages

Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
