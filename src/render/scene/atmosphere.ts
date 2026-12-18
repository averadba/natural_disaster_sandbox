import * as THREE from 'three';
import type { AtmosphereSettings } from '../../state/settingsStore';

export interface AtmosphereState {
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  ambient: number;
  skyTop: THREE.Color;
  horizon: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  turbidity: number;
  rayleigh: number;
  /** 0 = day, 1 = night (drives window lights and streetlights). */
  night: number;
  /** Overall light multiplier for custom shaders. */
  light: number;
}

/** Derives sun position, sky and fog colours from the time of day and weather. */
export function computeAtmosphere(a: AtmosphereSettings): AtmosphereState {
  const dayT = (a.timeOfDay - 6) / 13; // 0 at 06:00, 1 at 19:00
  const elevation = Math.max(-0.15, Math.sin(Math.PI * Math.min(1.1, Math.max(-0.1, dayT)))) * 1.15; // radians-ish
  const azimuth = Math.PI * (0.15 + 0.7 * dayT);
  const sunDir = new THREE.Vector3(Math.cos(azimuth), Math.sin(Math.max(0.03, elevation)), Math.sin(azimuth) * 0.6 + 0.35).normalize();
  const low = 1 - THREE.MathUtils.smoothstep(elevation, 0.05, 0.55);
  const sunColor = new THREE.Color().setRGB(1, 0.95 - 0.35 * low, 0.86 - 0.55 * low);
  const weatherDim = a.weather === 'clear' ? 1 : a.weather === 'cloudy' ? 0.62 : 0.38;
  const dayLight = THREE.MathUtils.smoothstep(elevation, -0.1, 0.25);
  const night = 1 - dayLight;
  const skyTop = new THREE.Color(0.12, 0.32, 0.68).lerp(new THREE.Color(0.38, 0.42, 0.48), 1 - weatherDim).multiplyScalar(0.25 + 0.75 * dayLight);
  const horizon = new THREE.Color(0.56, 0.7, 0.86)
    .lerp(new THREE.Color(0.95, 0.62, 0.4), low * 0.6 * dayLight)
    .lerp(new THREE.Color(0.5, 0.53, 0.57), 1 - weatherDim)
    .multiplyScalar(0.2 + 0.8 * dayLight);
  const baseFog = a.weather === 'stormy' ? 0.00055 : a.weather === 'cloudy' ? 0.00032 : 0.00018;
  return {
    sunDir,
    sunColor,
    sunIntensity: 2.6 * weatherDim * dayLight + 0.05,
    ambient: (0.35 + 0.35 * weatherDim) * (0.25 + 0.75 * dayLight),
    skyTop,
    horizon,
    fogColor: horizon.clone(),
    fogDensity: baseFog * (0.4 + 1.6 * a.fogDensity),
    turbidity: a.weather === 'clear' ? 1.6 : a.weather === 'cloudy' ? 9 : 16,
    rayleigh: a.weather === 'clear' ? 2.2 : 3.5,
    night,
    light: (0.3 + 0.7 * weatherDim) * (0.2 + 0.8 * dayLight),
  };
}
