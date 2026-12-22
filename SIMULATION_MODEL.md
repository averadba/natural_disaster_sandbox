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
  `q = c·(2·η_in + η_sea − η)`, `c = √(g·h)`, where `η_in` is the incoming wave signal and
  `η_sea` the slowly varying mean sea level (0 for tsunamis, surge + tide for hurricanes). This
  injects the wave train while letting reflected waves leave.
- **Lateral ocean edges**: radiating (open) around `η_sea`.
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

## Hurricane

`src/disasters/hurricane/storm.ts` describes a parametric storm moving straight inland. The
1.6 km domain is tiny compared with the storm, so conditions are uniform in space and vary in
time.

- **Wind**: Holland (1980) profile with `B = 1.5`,
  `V(r) = V₀·√((R/r)^B·exp(1 − (R/r)^B))`, counter-clockwise rotation (northern hemisphere),
  20° inflow and an onshore contribution of half the forward speed at the eyewall.
  `V₀ = V_max − ½·V_forward`, so the configured maximum is the strongest wind. Gusts are
  `1.3 ×` the sustained wind.
- **Time compression**: the run covers the storm from 6 storm radii before to 4 after its
  closest approach. That is typically 10–50 real hours squeezed into minutes. Surge currents
  are therefore faster than in reality. Individual waves run in real time.
- **Sea level** = surge + pressure rise + tide. The peak surge is a user setting, not a
  prediction from wind speed. Its share at this coast follows a heuristic profile of track
  offset: 1 at the right-hand eyewall, 0.6 under the eye, −0.35 at the left-hand eyewall. It
  rises and falls as an asymmetric Gaussian pulse. Pressure adds about 1 cm per hPa.
- **Storm waves**: four sine components around the peak period with `Σa²/2 = H_s²/16`. Height
  follows the wind at or beyond the eyewall and is capped at 40% of offshore depth.
- **Wind stress** `τ/ρ = (ρ_a/ρ_w)·C_d·|V|·V` acts on faces deeper than 2 cm, with
  `C_d = min(2.6, 0.75 + 0.067·|V|)·10⁻³`.
- **Rain**: the rate peaks at the eyewall and decays outwards. Represented rainfall is scaled
  by the time compression and multiplied by the *surface runoff share* (default 0.25), then
  added to land cells. Roof runoff and drainage networks are not modelled.
- **Wind damage** (`src/engine/damage/windDamage.ts`): `r = (V_gust·k_z/V_c)²` with
  `k_z = (H/10)^0.11` and an illustrative critical gust `V_c` per material (wood 62, masonry 72,
  steel 88, reinforced concrete 105 m/s, ±12% per building, × √(resistance·durability)).
  `D_w = 0.95·clamp((r − 0.65)/1.55)^1.5` for the strongest gust so far; increases are added to
  the water damage index. Trees blow down above their own critical gust (about 85 m/s × a
  spread of 0.6–1.5, lower for tall trees).
- **Inland reach** counts only flooding connected to the sea below a plausible run-up level, so
  rain ponds do not count. *Flooded area* includes rainwater.

Not modelled: airborne debris, sheltering between buildings, changes of wind across the domain,
tornadoes, and storm weakening after landfall.

## Volcanic eruption

`src/disasters/volcano` combines five hazards from `src/engine/volcanic`. All stages are spread
over the run: activity starts at 4–12% of the duration, peaks at 45% and ends at 86%.

- **Volcano** (`src/engine/terrain/volcano.ts`): a cone of radius 430 m centred 480 m inland, with
  profile `H·(1 − s)^1.5`, gullies and a crater breached towards the town. The default height of
  220 m is that of a small cone; real stratovolcanoes are far larger. No buildings stand on it.
- **Lava** (`LavaFlow.ts`): a depth-averaged Bingham fluid. Viscosity at 1400 K is a setting;
  viscosity and yield strength rise exponentially as lava cools by radiation (reduced for the
  insulating crust) or, much faster, in water. Below 1000 K it becomes rock and raises the ground
  for lava and water alike. Lava runs **60× faster than in reality**; other hazards run in real
  time. A 480 s run therefore shows 8 hours of flow.
- **Pyroclastic flows** (`PyroclasticFlow.ts`): a depth-averaged granular current with Voellmy
  friction (`ξ = 1500 m/s²`), pressure-driven spreading and settling that finally stops it. Each
  flow is released over 14 s. Cloud density is 12 kg/m³ and speed is capped at 90 m/s. Buildings
  taller than 15 m act as walls while they stand. Volume and friction are settings.
- **Ash** (`ashfall.ts`): the total thickness 500 m downwind is a **setting**. It decays
  exponentially away from the vent (after Pyle, 1989) with a heuristic downwind weighting, and
  accumulates in proportion to eruption strength. Column height sets the magma flux shown,
  through Mastin et al. (2009): `H = 2.00·Q^0.241`. It does not set ash thickness.
- **Bombs** (`Bombs.ts`): ballistic paths with quadratic air drag, at most 160 in the air.
- **Mudflow**: rain releases the configured volume on the seaward flank over 100 s, from 66% of
  the run. It uses the water solver, so it flows like water; only its load on buildings is
  scaled by 1.7 for density. Mud rheology and deposits are not modelled.

Damage (`volcanicDamage.ts`) is added to the shared damage index:

- Ash load `ρ·g·h` (1000 kg/m³ dry, 1500 kg/m³ wet) against roof strength: wood 2.5, masonry 3.5,
  steel 4.5, reinforced concrete 8 kPa. Taller buildings lose a smaller share of themselves.
- Pyroclastic dynamic pressure `½ρv²` against 4, 7, 14 and 22 kPa for the same materials.
- Lava damages buildings steadily while hot lava touches them. Bombs damage by impact energy.
- Lava, pyroclastic flows and bombs can ignite buildings. A fire burns out at a damage level set
  by the material and does not spread.

A building can be counted under several hazards in *Buildings damaged by each hazard*.

Not modelled: gas and heat effects on people, volcanic earthquakes, flank collapse, lightning,
fire spread, ash drifting or washing off roofs, and lava tubes.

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
- The ash column (its height follows the simulation but is drawn shorter than real), lava
  fountains, falling ash, smoke, flames and steam. Bombs are at their simulated positions but
  drawn larger. Pyroclastic clouds are particles placed and moved by the simulated flow.
- Rain streaks, wind audio and the direction in which trees fall.
- Tree sway, debris tumbling orientation, rubble appearance.

## Validation performed

- Unit tests: a lake at rest stays at rest over uneven terrain (well-balanced), mass
  conservation and no negative depths in a closed-basin dam break, solid cells block
  flow, only sea-connected depressions start wet, the offshore boundary admits waves;
  for the tsunami module: zero-amplitude waves leave land dry, larger waves flood more,
  a seawall reduces flooding, stability at the upper amplitude bound on steep terrain,
  determinism across runs, height capping; damage states progress with sustained
  exposure rather than instantly and fail quickly under extreme overload.
- Hurricane tests: wind maximum, direction reversal across the eye, offshore winds on the left,
  wave height statistics, sea level settling without overshoot, wind setup slope, and ordered
  outcomes across categories, tide and seawall.
- Hurricane sanity runs on the default city (n = 112): Category 1 → ~11 ha peak flooding, none
  destroyed; Category 3 → ~35 ha, none destroyed; Category 5 → ~64 ha, ~340 destroyed; slow
  rainmaker → ~69 ha, mostly shallow rainwater.
- Volcano tests: crater and building-free cone, lava volume conservation, viscosity and water
  cooling effects, pyroclastic flows that accelerate and stop, friction, ash decay and drift, roof
  loads, determinism, and ordered outcomes across scenarios.
- Volcano sanity runs on the default city (n = 112, 865 buildings), buildings destroyed: full
  eruption 223, Strombolian 30, lava flood 409, fissure 90, Vulcanian 11, ash burial 4 (430
  damaged by ash), Plinian 263, mudflow 70 with ~37 ha flooded. Plausible, not calibrated.
- Sanity runs on the default city (n = 160, 480 s): 3 m waves → ~17 ha flooded, few
  damaged buildings; 6 m → ~33 ha, ~590 m inland reach; 14 m → ~78 ha, majority of
  waterfront destroyed. These trends are plausible, not calibrated.

## Known limitations

- The volcano and its hazards are scaled down to fit a 1.6 km domain, and hazards run on
  different clocks, so arrival times cannot be compared between them.
- No advection/inertial terms beyond local-inertial; bores and wave breaking are not
  resolved, so near-shore wave shape is smoothed.
- Coarse grid (≈7–14 m): individual streets and small buildings are sub-grid.
- No sediment transport, scour, buoyancy-driven structural failure, or debris damming.
- Damage model is a heuristic fragility-style curve, not an engineering model.
- Debris is kinematic, not physically colliding bodies.
- Single-precision floats; results may differ slightly between devices.
