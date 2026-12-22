# Roadmap

Status legend: ✅ done · 🟡 partial · ⬜ planned

## Phase 1 — Foundation ✅

- ✅ Vite + React + strict TypeScript, Tailwind, ESLint, Vitest, Playwright
- ✅ App shell: top bar, collapsible config/analytics panels, viewport, control bar
- ✅ Disaster registry and `DisasterModule` contract
- ✅ Seeded RNG/noise, procedural terrain, Web Worker protocol with main-thread fallback
- ✅ Graphics presets, settings persistence, WebGL detection and context-loss handling
- ✅ GitHub Pages workflow and base-path detection

## Phase 2 — Tsunami vertical slice 🟡 (current)

- ✅ Local-inertial shallow-water solver with wet/dry, friction, blockage, boundaries
- ✅ Wave trains: height, wavelength, direction, count, interval, drawback, turbulence
- ✅ Coastal City, Residential Coast and Rural Coast environments (seeded)
- ✅ Damage model with six states, rubble, debris displacement and impacts
- ✅ GLSL water, foam, inundation edge, sky, rain, spray
- ✅ Analytics KPIs and charts, CSV/JSON export, run comparison
- ✅ Overlays: depth, speed, vectors, elevation, damage, inundation
- ✅ Camera modes and saved views; screenshots; WebM recording
- 🟡 Scenario library (save/load/import/export works; no thumbnails yet)
- ⬜ Tropical Forest, Island and Port environments (listed as "planned" in the UI)
- ⬜ Calibration against published benchmark cases (e.g. Okushiri, conical island)

## Phase 3 — Physics and destruction ⬜

- ⬜ `@react-three/rapier` rigid bodies for vehicles, containers and building fragments
- ⬜ Fracture of structures into pooled rigid fragments
- ⬜ Debris–flow two-way coupling (damming, porosity changes)
- ⬜ Object-tracking camera

## Phase 4 — Visual fidelity ⬜

- ⬜ Post-processing (bloom, SSAO, depth of field) on High/Ultra
- ⬜ Screen-space reflections / planar reflections for water
- ⬜ Wet-surface darkening and debris lines after recession
- ⬜ Richer procedural building variety and props

## Phase 5 — Analysis tools ⬜

- ⬜ Point probes (time series of depth/velocity at a clicked location)
- ⬜ Cross-section profiles
- ⬜ Side-by-side synchronized scenario playback
- ⬜ Chart image export for all charts in one bundle

## Phase 6 — Environment editor ⬜

- ⬜ Place/remove buildings, seawalls, breakwaters, vegetation
- ⬜ Terrain sculpting
- ⬜ Save edited environments in scenarios

## Phase 7+ — More disasters 🟡

Each implements `DisasterModule` and reuses terrain, environments, damage, analytics and
UI. Unfinished ones are listed in the disaster menu as *planned*:

- ⬜ Flood — river flood / dam break (reuses the water solver)
- ✅ Hurricane — surge, waves, rain and wind damage (airborne debris, sheltering between
  buildings and spawned tornadoes are not modelled)
- ⬜ Tornado
- ⬜ Earthquake (ground motion, structural response)
- ⬜ Wildfire
- ✅ Volcanic eruption — lava, ashfall, bombs, pyroclastic flows, mudflows and fires (gas,
  volcanic earthquakes, flank collapse and fire spread between buildings are not modelled)
- ⬜ Landslide
