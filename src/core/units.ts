/**
 * Physical constants and unit conventions.
 *
 * Units used throughout the simulation engines (SI):
 *  - length: metres (m); elevation is measured relative to still-water level (0 m)
 *  - time: seconds (s)
 *  - velocity: m/s; unit-width discharge q: m²/s
 *  - "hydrodynamic intensity" (see damage model): m³/s² (multiply by water density for N/m)
 */
export const GRAVITY = 9.81; // m/s²
export const WATER_DENSITY = 1025; // kg/m³ (sea water)
/** Depth below which a cell is considered dry for analytics and rendering (m). */
export const WET_THRESHOLD = 0.1;
/** Depth below which the solver treats a face as dry (m). */
export const SOLVER_DRY_EPS = 0.001;
