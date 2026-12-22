# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.4.0] — 2026-12-22

### Added

- **Volcanic eruption module** with eight scenarios: full eruption, Strombolian fountains, runny
  lava flood, fissure near the town, Vulcanian bombardment, ash burial, Plinian catastrophe and
  rain-triggered mudflow. A volcano is added inland of any available environment.
- Simulated lava (cooling Bingham fluid), pyroclastic flows, ashfall, volcanic bombs, mudflows
  and building fires, each with its own damage model.
- Rendering: glowing crusted lava, wind-bent ash column, pyroclastic clouds, bombs, falling and
  settled ash, darkened sky, fires, steam at the sea, burned and flattened trees.
- Eruption analytics, damage by hazard, lava and ash overlays, extra CSV columns and comparison
  rows, a live eruption readout, and cameras that frame the volcano and follow the leading flow.

### Changed

- The environment has a `volcanoHeight` setting, which is 0 outside the volcano module. The
  scenario schema version is still 1. Tsunami and hurricane results are unchanged.

## [0.3.0] — 2026-12-18

### Added

- **Hurricane module** with eight scenarios: Category 1, Category 3, Category 5, eye
  overhead, slow-moving rainmaker, high-tide landfall, seawall defence and weak side (sea
  recedes). Simulates a moving storm with surge, low-pressure rise, tide, storm waves, wind
  stress, rainfall runoff and wind damage to buildings and trees.
- Storm analytics (gust, sea level, rainfall, wind-damaged buildings), a Storm chart tab,
  extra CSV columns, a live storm readout and timeline markers for the eyewall and eye.
- Wind-driven rain streaks, bending and blown-down trees, and procedural wind audio.
- Scenarios, saved runs and comparisons work for either disaster.

### Changed

- The flood, damage and debris engine is now a shared `CoastalSimulation` base class.
  Tsunami results are unchanged.
- `createScenario` takes the disaster id. The scenario schema version is still 1, so
  existing tsunami files load as before.

## [0.2.0] — 2026-12-18

First functional milestone: Phase 1 foundation plus the Phase 2 tsunami vertical slice.

### Added

- Project scaffold: Vite 8, React 19, TypeScript 6 (strict), Tailwind 4, Three.js,
  React Three Fiber, Drei, Zustand, Recharts, Lucide, ESLint, Vitest, Playwright.
- App shell with top bar, collapsible configuration and analytics panels, 3D viewport and
  bottom control bar; responsive from narrow screens to 32:9.
- `DisasterModule` contract and registry; tsunami available, other disasters listed as planned.
- Seeded procedural environments: Coastal City, Residential Coast, Rural Coast.
- Local-inertial shallow-water solver in a Web Worker (main-thread fallback).
- Tsunami wave source with drawback, multi-wave trains, direction, turbulence, presets
  and stability clamps.
- Structural damage model (six states), rubble, kinematic debris with impacts.
- GLSL water, procedural sky, rain, spray, instanced buildings and vegetation.
- Analytics panel: 12 KPIs, flooding/damage/zone charts, CSV and JSON export.
- Overlays: water depth, flow speed, flow vectors, elevation, damage, inundation.
- Camera modes, saved views, keyboard navigation, screenshots, WebM recording.
- Scenario save/load/import/export with schema validation; run comparison.
- Graphics presets with auto recommendation, diagnostics overlay, context-loss and
  no-WebGL fallbacks; procedural audio (muted by default).
- Unit tests (46) and Playwright end-to-end tests (7).
- GitHub Pages deployment workflow.
- Documentation: README, ARCHITECTURE, SIMULATION_MODEL, ROADMAP, CONTRIBUTING,
  THIRD_PARTY_LICENSES, CLAUDE.md.
