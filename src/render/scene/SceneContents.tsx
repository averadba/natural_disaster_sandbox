import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { runtime } from '../../simulation/runtime';
import { useSim } from '../../state/simStore';
import { useSettings } from '../../state/settingsStore';
import { useConfig } from '../../state/configStore';
import { computeAtmosphere } from './atmosphere';
import { Terrain } from '../objects/Terrain';
import { Water } from '../objects/Water';
import { Buildings } from '../objects/Buildings';
import { Vegetation } from '../objects/Vegetation';
import { DynamicObjects } from '../objects/DynamicObjects';
import { StaticProps } from '../objects/Props';
import { GroundOverlay } from '../overlays/GroundOverlay';
import { FlowVectors } from '../overlays/FlowVectors';
import { Rain, Spray } from '../effects/Weather';
import { CameraRig } from '../camera/CameraRig';
import { SkyDome } from '../effects/SkyDome';
import { EruptionEffects } from '../volcano/Eruption';
import { LavaSurface } from '../volcano/LavaSurface';
import { ashCover, coverFor } from '../materials/ashUniforms';
import { FrameProbe } from './FrameProbe';

export function SceneContents() {
  const worldVersion = useSim((s) => s.worldVersion);
  const graphics = useSettings((s) => s.graphics);
  const atmosphereSettings = useSettings((s) => s.atmosphere);
  const hurricane = useConfig((s) => s.disaster === 'hurricane');
  const turbulence = useConfig((s) => s.params.turbulence ?? 0.9);
  // A hurricane brings its own weather, whatever the weather setting says.
  const weather = hurricane ? 'stormy' : atmosphereSettings.weather;
  const atmosphere = useMemo(() => computeAtmosphere({ ...atmosphereSettings, weather }), [atmosphereSettings, weather]);
  // worldVersion changes whenever runtime.world is replaced.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const world = useMemo(() => runtime.world, [worldVersion]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const simWorld = useMemo(() => runtime.simWorld, [worldVersion]);
  const { scene } = useThree();
  const light = useRef<THREE.DirectionalLight>(null);
  const sky = useRef<THREE.HemisphereLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const ashFog = useMemo(() => new THREE.Color(0.17, 0.155, 0.145).multiplyScalar(0.3 + 0.7 * atmosphere.light), [atmosphere]);
  const shadows = graphics.shadows !== 'off';

  useEffect(() => {
    scene.fog = graphics.atmosphere ? new THREE.FogExp2(atmosphere.fogColor, atmosphere.fogDensity) : null;
    scene.background = atmosphere.horizon.clone();
  }, [scene, atmosphere, graphics.atmosphere]);

  useEffect(() => {
    const l = light.current;
    if (!l) return;
    l.target.position.set(0, 0, 0);
    l.target.updateMatrixWorld();
  }, []);

  // Thick ash blots out the sun: every light source dims and the haze closes in.
  useFrame((_, delta) => {
    const v = runtime.snapshot?.volcano;
    const target = v?.darkness ?? 0;
    runtime.dim += (target - runtime.dim) * (runtime.snapshot?.time === 0 ? 1 : 1 - Math.exp(-1.5 * delta));
    ashCover.value = v ? coverFor(v.townAsh) : 0;
    const dim = runtime.dim;
    if (light.current) light.current.intensity = atmosphere.sunIntensity * (1 - 0.92 * dim);
    if (sky.current) sky.current.intensity = atmosphere.ambient * (1 - 0.7 * dim);
    if (ambient.current) ambient.current.intensity = atmosphere.ambient * 0.35 * (1 - 0.7 * dim);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = atmosphere.fogDensity + 0.0011 * dim;
      scene.fog.color.copy(atmosphere.fogColor).lerp(ashFog, dim);
    }
    if (scene.background instanceof THREE.Color) scene.background.copy(atmosphere.horizon).lerp(ashFog, dim);
  });

  const sunPos = useMemo(() => atmosphere.sunDir.clone().multiplyScalar(1400), [atmosphere]);
  const shadowSize = graphics.shadows === 'high' ? 4096 : 2048;

  return (
    <>
      <SkyDome atmosphere={atmosphere} />
      <hemisphereLight ref={sky} args={[atmosphere.skyTop, new THREE.Color(0x4a4236), atmosphere.ambient]} />
      <ambientLight ref={ambient} intensity={atmosphere.ambient * 0.35} />
      <directionalLight
        ref={light}
        position={sunPos.toArray()}
        intensity={atmosphere.sunIntensity}
        color={atmosphere.sunColor}
        castShadow={shadows}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-left={-950}
        shadow-camera-right={950}
        shadow-camera-top={950}
        shadow-camera-bottom={-950}
        shadow-camera-near={10}
        shadow-camera-far={4000}
        shadow-bias={-0.0004}
        shadow-normalBias={0.6}
      />
      {world && simWorld && (
        <group key={worldVersion}>
          <Terrain world={world} textureSize={graphics.textureSize} receiveShadow={shadows} />
          <StaticProps world={world} night={atmosphere.night} castShadow={shadows} />
          <Buildings world={world} castShadow={shadows} night={atmosphere.night} />
          <Vegetation world={world} castShadow={shadows && graphics.shadows === 'high'} />
          <DynamicObjects world={world} debrisLimit={graphics.debrisLimit} castShadow={false} />
          <Water simWorld={simWorld} atmosphere={atmosphere} quality={graphics.waterQuality} turbulence={turbulence} oceanDepth={world.config.waterDepth} muddy={world.volcano !== null} />
          {world.volcano && (
            <>
              <LavaSurface world={world} simWorld={simWorld} atmosphere={atmosphere} />
              <EruptionEffects world={world} simWorld={simWorld} volcano={world.volcano} density={graphics.particleDensity} atmosphere={atmosphere} />
            </>
          )}
          <GroundOverlay simWorld={simWorld} />
          <FlowVectors simWorld={simWorld} />
          <Spray simWorld={simWorld} density={graphics.particleDensity} />
        </group>
      )}
      {(weather === 'stormy' || world?.volcano) && <Rain density={graphics.particleDensity} />}
      <CameraRig world={world} />
      <FrameProbe />
    </>
  );
}
