# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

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
