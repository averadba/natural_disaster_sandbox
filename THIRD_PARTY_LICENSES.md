# Third-Party Licenses

TerraForce is built on open-source software. No third-party art, models, textures,
fonts, sounds or music are bundled:

- **3D content** (terrain, buildings, vegetation, vehicles, debris) is generated
  procedurally at runtime from original code.
- **Textures** (ground, façades, foam) are generated procedurally in code or shaders.
- **Sky** is an original procedural shader (`src/render/effects/SkyDome.tsx`).
- **Audio** is synthesised at runtime with the Web Audio API (`src/audio/AudioEngine.ts`).
- **Icons** come from Lucide (ISC, listed below). The favicon is original.
- **Fonts**: a CSS font stack that uses locally installed fonts (Inter, Segoe UI, system-ui…); no web fonts are downloaded or bundled.

## Runtime dependencies

These packages (direct and transitive) can end up in the production bundle. Several are
optional Drei dependencies that TerraForce does not import (for example Rapier, MediaPipe,
Draco, HLS); bundlers tree-shake unused code. Licence texts are in each package under
`node_modules/<package>/LICENSE`.

Summary: MIT (majority), ISC, Apache-2.0, BSD-3-Clause. No copyleft licences.

| Package | Version | Licence |
| --- | --- | --- |
| @babel/runtime | 7.29.20 | MIT |
| @dimforge/rapier3d-compat | 0.12.0 | Apache-2.0 |
| @mediapipe/tasks-vision | 0.10.17 | Apache-2.0 |
| @monogrid/gainmap-js | 3.7.5 | MIT |
| @react-three/drei | 10.7.9 | MIT |
| @react-three/fiber | 9.8.2 | MIT |
| @reduxjs/toolkit | 2.16.0 | MIT |
| @standard-schema/spec | 1.1.0 | MIT |
| @standard-schema/utils | 0.3.0 | MIT |
| @tweenjs/tween.js | 23.1.3 | MIT |
| @types/d3-array | 3.2.2 | MIT |
| @types/d3-color | 3.1.3 | MIT |
| @types/d3-ease | 3.0.2 | MIT |
| @types/d3-interpolate | 3.0.4 | MIT |
| @types/d3-path | 3.1.1 | MIT |
| @types/d3-scale | 4.0.9 | MIT |
| @types/d3-shape | 3.2.0 | MIT |
| @types/d3-time | 3.0.4 | MIT |
| @types/d3-timer | 3.0.2 | MIT |
| @types/draco3d | 1.4.10 | MIT |
| @types/offscreencanvas | 2019.7.3 | MIT |
| @types/react | 19.3.4 | MIT |
| @types/react-reconciler | 0.28.9 | MIT |
| @types/stats.js | 0.17.4 | MIT |
| @types/three | 0.187.0 | MIT |
| @types/use-sync-external-store | 0.0.6 | MIT |
| @types/webxr | 0.5.24 | MIT |
| @use-gesture/core | 10.3.1 | MIT |
| @use-gesture/react | 10.3.1 | MIT |
| base64-js | 1.5.1 | MIT |
| bidi-js | 1.1.0 | MIT |
| buffer | 6.0.3 | MIT |
| camera-controls | 3.1.2 | MIT |
| cross-env | 7.0.3 | MIT |
| cross-spawn | 7.1.2 | MIT |
| csstype | 3.2.4 | MIT |
| d3-array | 3.2.5 | ISC |
| d3-color | 3.1.1 | ISC |
| d3-ease | 3.0.2 | BSD-3-Clause |
| d3-format | 3.1.3 | ISC |
| d3-interpolate | 3.0.2 | ISC |
| d3-path | 3.1.1 | ISC |
| d3-scale | 4.0.3 | ISC |
| d3-shape | 3.2.1 | ISC |
| d3-time | 3.1.1 | ISC |
| d3-time-format | 4.1.1 | ISC |
| d3-timer | 3.0.2 | ISC |
| decimal.js-light | 2.5.1 | MIT |
| detect-gpu | 5.0.70 | MIT |
| draco3d | 1.5.9 | Apache-2.0 |
| es-toolkit | 1.54.0 | MIT |
| eventemitter3 | 5.0.4 | MIT |
| fflate | 0.8.4 | MIT |
| glsl-noise | 0.0.0 | MIT |
| hls.js | 1.7.5 | Apache-2.0 |
| ieee754 | 1.2.1 | BSD-3-Clause |
| immediate | 3.0.6 | MIT |
| immer | 11.2.15 | MIT |
| internmap | 2.0.3 | ISC |
| is-promise | 2.2.2 | MIT |
| isexe | 2.0.0 | ISC |
| its-fine | 2.1.1 | MIT |
| lie | 3.3.0 | MIT |
| lucide-react | 1.94.0 | ISC |
| maath | 0.10.8 | MIT |
| meshline | 3.3.1 | MIT |
| meshoptimizer | 1.1.1 | MIT |
| path-key | 3.1.1 | MIT |
| potpack | 1.0.2 | ISC |
| promise-worker-transferable | 1.0.4 | Apache-2.0 |
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| react-is | 19.3.1 | MIT |
| react-redux | 9.3.1 | MIT |
| react-use-measure | 2.1.7 | MIT |
| recharts | 3.11.3 | MIT |
| redux | 5.0.1 | MIT |
| redux-thunk | 3.1.0 | MIT |
| require-from-string | 2.0.2 | MIT |
| reselect | 5.2.0 | MIT |
| scheduler | 0.28.0 | MIT |
| shebang-command | 2.0.0 | MIT |
| shebang-regex | 3.0.0 | MIT |
| stats-gl | 2.4.2 | MIT |
| stats.js | 0.17.0 | MIT |
| suspend-react | 0.1.3 | MIT |
| three | 0.170.0 | MIT |
| three-mesh-bvh | 0.8.3 | MIT |
| three-stdlib | 2.36.1 | MIT |
| tiny-invariant | 1.3.3 | MIT |
| troika-three-text | 0.52.5 | MIT |
| troika-three-utils | 0.52.5 | MIT |
| troika-worker-utils | 0.52.0 | MIT |
| tunnel-rat | 0.1.2 | MIT |
| use-sync-external-store | 1.7.0 | MIT |
| utility-types | 3.11.0 | MIT |
| victory-vendor | 38.2.1 | MIT AND ISC AND BSD-3-Clause |
| webgl-constants | 1.1.1 | MIT (LICENSE file; not declared in package.json) |
| webgl-sdf-generator | 1.1.1 | MIT |
| which | 2.0.2 | ISC |
| zustand | 4.5.7 | MIT |

## Development dependencies

Build and test tooling (Vite, TypeScript, ESLint, typescript-eslint, Tailwind CSS,
Vitest, Playwright, @vitejs/plugin-react and their dependencies) is not shipped in the
production bundle. These are predominantly MIT, Apache-2.0, ISC, BSD-2/3-Clause and
BlueOak-1.0.0 licensed; a small number of build-time packages are MPL-2.0 (e.g.
`lightningcss`, used by Tailwind at build time) and CC-BY-4.0 (`caniuse-lite` data).

To regenerate the runtime table:

```bash
npm ls --omit=dev --all --parseable
```

and read the `license` field of each package.

## Scientific references

The numerical method follows published work (no code was copied):

- Bates, P. D., Horritt, M. S., & Fewtrell, T. J. (2010). A simple inertial formulation of
  the shallow water equations for efficient two-dimensional flood inundation modelling.
  *Journal of Hydrology*, 387(1–2), 33–45.
- de Almeida, G. A. M., Bates, P., Freer, J. E., & Souvignet, M. (2012). Improving the
  stability of a simple formulation of the shallow water equations for 2-D flood modeling.
  *Water Resources Research*, 48, W05528.
- Flather, R. A. (1976). A tidal model of the north-west European continental shelf.
  *Mémoires de la Société Royale des Sciences de Liège*, 6(10), 141–164.
