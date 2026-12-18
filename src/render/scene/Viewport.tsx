import { Suspense, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { useSettings } from '../../state/settingsStore';
import { SceneContents } from './SceneContents';
import { DEFAULT_VIEW } from '../camera/cameraBridge';

export function Viewport() {
  const graphics = useSettings((s) => s.graphics);
  const [lost, setLost] = useState(false);
  const dprMax = Math.min(window.devicePixelRatio || 1, graphics.pixelRatio) * graphics.renderScale;

  if (lost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-navy-950 p-6 text-center text-slate-300">
        <div>
          <p className="text-lg font-semibold">The graphics context was lost.</p>
          <p className="mt-2 text-sm text-slate-400">This can happen when the GPU is under heavy load. Try a lower graphics preset.</p>
          <button className="btn-primary mt-4" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </div>
    );
  }

  return (
    <Canvas
      key={`aa-${graphics.antialias}`}
      data-testid="viewport-canvas"
      shadows={graphics.shadows !== 'off' ? 'soft' : false}
      dpr={[Math.min(1, dprMax), dprMax]}
      gl={{ antialias: graphics.antialias, preserveDrawingBuffer: true, powerPreference: 'high-performance', logarithmicDepthBuffer: false }}
      camera={{ fov: 50, near: 1, far: graphics.drawDistance * 3, position: DEFAULT_VIEW.position.toArray() }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.0;
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          setLost(true);
        });
      }}
    >
      <Suspense fallback={null}>
        <SceneContents />
      </Suspense>
    </Canvas>
  );
}
