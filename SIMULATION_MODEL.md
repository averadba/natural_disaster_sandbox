# Simulation Model

This document describes what TerraForce actually computes, what is purely visual, and
the known limitations. **The model is simplified and illustrative. It has not been
validated against laboratory or field data and must not be used for engineering,
planning or safety decisions.**

## Units and domain

- SI units throughout: metres, seconds, m/s, m³/s per metre width for unit discharge.
- Gravity `g = 9.81 m/s²` (scaled by the *speed factor* parameter, see below).
- The simulated domain is a 1600 m × 1600 m square (`DOMAIN_SIZE`), centred on the origin.
  `−z` is offshore, `+z` inland. The shoreline of the coastal city sits near `z = −300 m`.
- The water grid is `n × n` cells, set by the graphics preset (Low 112, Medium 144,
  High 176, Ultra 224 → `dx` ≈ 14 / 11 / 9 / 7 m). Terrain beyond the
  domain is rendered as a coarse visual extension only.

## Terrain

`src/engine/terrain/terrain.ts` defines an analytic height function: a continental
shelf deepening offshore, a beach, an inland slope, fBm hills, flattened building pads,
and an optional carved canal. The solver samples it at cell centres to build the bed
elevation `b`. Buildings, seawalls and other obstacles are rasterised to a per-cell
*blockage* fraction (`rasterize.ts`); fully blocked cells act as walls, partial blockage
adds drag. Land use sets a Manning roughness `n_m` per cell (water, sand, grass, urban,
forest).

## Water: local-inertial shallow-water solver

`src/engine/water/ShallowWaterSolver.ts` implements the local-inertial approximation of
the 2D shallow-water equations (Bates et al., 2010; de Almeida et al., 2012) on a
staggered (Arakawa C) grid. Depth `h` lives at cell centres, unit discharges `qx`, `qz`
on faces.

Continuity:

    ∂h/∂t + ∂qx/∂x + ∂qz/∂z = 0

Momentum (per face, advection neglected):

    ∂q/∂t + g·h_f·∂η/∂x + g·n_m²·|q|·q / h_f^(7/3) = 0,     η = b + h

Discretisation per time step `Δt`:

    q_new = [ q̄ − g·h_f·Δt·(η_R − η_L)/Δx ] / [ 1 + g·Δt·n_m²·|q| / h_f^(7/3) + Δt·k_b·β ]

- `q̄ = θ·q + (1−θ)/2·(q_left + q_right)` with `θ = 0.8` (de Almeida smoothing).
- `h_f = max(η_L, η_R) − max(b_L, b_R)` is the face flow depth; a face is dry when
  `h_f` is below a small threshold (wet/dry handling).
- Friction is semi-implicit (unconditionally stable for the friction term).
- `k_b·β` is an extra linear drag from partial blockage `β` (rubble, porous obstacles).
- Discharge is capped at `v_max·h_f` with `v_max = 18 m/s` and a positivity limiter
  scales outgoing fluxes so no cell goes negative.
- Time step: fixed from a CFL estimate `Δt = C·Δx / (√(g·h_max) + v_max)`; for the
  default city at `n = 160` this is ≈0.13–0.14 s. The simulation advances in fixed steps
  regardless of render frame rate, so results are deterministic for a given seed and
  parameters (up to floating-point differences between machines).

Boundary conditions:

- **Offshore edge**: Flather-type radiating/forcing boundary
  `q = c·(2·η_in − η)`, `c = √(g·h)`, where `η_in` is the incoming wave signal. This
  injects the wave train while letting reflected waves leave.
- **Lateral ocean edges**: radiating (open).
- **Inland edge**: wall.

Initial state: still water at sea level, filled by flood fill from the offshore boundary
(`initialStillWater`), so inland depressions below sea level are not spuriously flooded.
The resulting rest depth is stored so that damage and inundation use *excess* depth
above rest (canals and harbours are not counted as flooded at rest).

Reported velocity at a cell centre is `|q| / max(h, 0.3 m)` capped at 18 m/s to avoid
spurious speeds in very thin films.

## Wave source

`src/disasters/tsunami/waveSource.ts` produces the offshore signal `η_in(x, t)`:

- Each wave is a sech² crest of amplitude `A_k` and width derived from the wavelength.
  The first wave has the configured *wave height*; subsequent waves are scaled by
  *subsequent amplitude*.
- A leading trough (*drawback*, a fraction of the crest amplitude) precedes the crest,
  producing visible shoreline recession before arrival.
- *Direction* applies a linear arrival delay across the boundary (oblique incidence).
- *Turbulence* adds smooth noise to the forcing; a small ambient swell is always present.
- *Speed factor* scales effective gravity, i.e. it changes propagation speed. It is an
  illustrative time-compression control, not a physical parameter.
- Wave height is clamped to `0.6 ×` the offshore boundary depth to keep the forcing within
  the shallow-water regime and the solver stable (`sanitizeTsunamiParams`).

## Structural damage

`src/engine/damage/damageModel.ts`, evaluated every 0.25 simulated seconds per building
from depth and velocity sampled on a ring of cells around its footprint.

Load intensity (per unit width, divided by water density):

    I = ½·g·h² + C_d·½·h·v²,      C_d = 2.0

Capacity `C` = material base capacity × building-type factor × height factor
`(1 + 0.18·log₂(height/8))` × user *resistance* × *durability*.

Damage `D ∈ [0, 1]` accumulates:

    dD/dt = 0.06 · max(0, I/C − 0.35)^1.5
    D ≥ 0.95 · clamp((I/C − 0.8) / 1.5, 0, 1)   (instant floor for overwhelming loads)

Damage states by thresholds `[0.02, 0.15, 0.35, 0.6, 0.85]`: Undamaged, Minor,
Moderate, Severe, Partial collapse, Destroyed. Damage never decreases. Collapsed
buildings stop being solid walls and become porous rubble (blockage 0.55, then 0.3), which
changes the flow field afterwards.

Vehicles, trees and other objects use the same intensity with their own capacities to
decide when they are displaced.

## Debris

`src/engine/debris/floatingObjects.ts`: displaced objects are *kinematic* particles. Their
velocity relaxes toward the local flow velocity with a drag time scale, they ground when
depth drops, and collisions with buildings add damage proportional to impact speed.
Fragments spawned from collapsing buildings are pooled and recycled. This is not
rigid-body physics (Rapier integration is planned, see ROADMAP).

## Analytics

`src/engine/analytics/metrics.ts` computes every KPI from the solver and damage state
once per simulated second: flooded area (cells with excess depth > 0.1 m), maximum and
mean depth, maximum velocity, maximum inland reach of the wet front from the shoreline,
affected/damaged/destroyed buildings, damage by type and material, per-zone flooding,
displaced objects, and peaks over time. No KPI is hard-coded or animated independently
of the simulation.

## What is visual only

- Water surface shading, foam, spray, rain, sky, lighting, building façades.
- Fine-scale surface detail between grid cells (the mesh interpolates the grid).
- The ocean outside the simulated domain (animated, not solved).
- Tree sway, debris tumbling orientation, rubble appearance.

## Validation performed

- Unit tests: a lake at rest stays at rest over uneven terrain (well-balanced), mass
  conservation and no negative depths in a closed-basin dam break, solid cells block
  flow, only sea-connected depressions start wet, the offshore boundary admits waves;
  for the tsunami module: zero-amplitude waves leave land dry, larger waves flood more,
  a seawall reduces flooding, stability at the upper amplitude bound on steep terrain,
  determinism across runs, height capping; damage states progress with sustained
  exposure rather than instantly and fail quickly under extreme overload.
- Sanity runs on the default city (n = 160, 480 s): 3 m waves → ~17 ha flooded, few
  damaged buildings; 6 m → ~33 ha, ~590 m inland reach; 14 m → ~78 ha, majority of
  waterfront destroyed. These trends are plausible, not calibrated.

## Known limitations

- No advection/inertial terms beyond local-inertial; bores and wave breaking are not
  resolved, so near-shore wave shape is smoothed.
- Coarse grid (≈7–14 m): individual streets and small buildings are sub-grid.
- No sediment transport, scour, buoyancy-driven structural failure, or debris damming.
- Damage model is a heuristic fragility-style curve, not an engineering model.
- Debris is kinematic, not physically colliding bodies.
- Single-precision floats; results may differ slightly between devices.
