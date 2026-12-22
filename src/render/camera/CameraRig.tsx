import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { World } from '../../engine/environment/types';
import { useUi, type CameraMode } from '../../state/uiStore';
import { useSim } from '../../state/simStore';
import { cameraBridge, DEFAULT_VIEW, VOLCANO_VIEW } from './cameraBridge';


interface Transition {
  fromPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toPos: THREE.Vector3;
  toTarget: THREE.Vector3;
  t: number;
  duration: number;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Viewpoints that are reached by a smooth transition and then left under user control. */
function viewpointFor(mode: CameraMode, world: World | null): { pos: THREE.Vector3; target: THREE.Vector3 } | null {
  if (mode === 'topdown') return { pos: new THREE.Vector3(0, 1650, 40), target: new THREE.Vector3(0, 0, 0) };
  if (mode === 'street' && world) {
    // A street-level spot on the avenue closest to the centre, looking toward the sea.
    const avenues = world.roads.filter((r) => r.kind === 'avenue' && r.x1 === r.x2);
    const x = avenues.length ? avenues.reduce((a, b) => (Math.abs(b.x1) < Math.abs(a.x1) ? b : a)).x1 : 0;
    const z = world.terrain.shoreline(x) + 105;
    const y = world.terrain.height(x, z) + 2.2;
    return { pos: new THREE.Vector3(x + 3, y, z), target: new THREE.Vector3(x + 3, y + 1.5, z - 40) };
  }
  return null;
}

function isTyping(): boolean {
  const el = document.activeElement;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable);
}

export function CameraRig({ world }: { world: World | null }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, gl } = useThree();
  const keys = useRef(new Set<string>());
  const transition = useRef<Transition | null>(null);
  const fp = useRef({ yaw: 0, pitch: -0.05, dragging: false, lastX: 0, lastY: 0 });
  const mode = useUi((s) => s.cameraMode);
  const home = world?.volcano ? VOLCANO_VIEW : DEFAULT_VIEW;
  const resetToken = useUi((s) => s.cameraResetToken);
  const viewRequest = useUi((s) => s.viewRequest);
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), f: new THREE.Vector3(), r: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) }), []);

  const startTransition = (toPos: THREE.Vector3, toTarget: THREE.Vector3, duration = 1.6) => {
    const c = controls.current;
    transition.current = {
      fromPos: camera.position.clone(),
      fromTarget: c ? c.target.clone() : new THREE.Vector3(),
      toPos: toPos.clone(),
      toTarget: toTarget.clone(),
      t: 0,
      duration,
    };
  };

  useEffect(() => {
    cameraBridge.camera = camera as THREE.PerspectiveCamera;
    cameraBridge.canvas = gl.domElement;
    cameraBridge.gl = gl;
    camera.position.copy(DEFAULT_VIEW.position);
    if (controls.current) {
      controls.current.target.copy(DEFAULT_VIEW.target);
      cameraBridge.target = controls.current.target;
      controls.current.update();
    }
  }, [camera, gl]);

  useEffect(() => {
    if (resetToken > 0) startTransition(home.position, home.target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetToken]);

  // Switching to or from the volcano changes what there is to see.
  const shownHome = useRef(DEFAULT_VIEW);
  useEffect(() => {
    if (!world || shownHome.current === home) return;
    shownHome.current = home;
    if (mode === 'orbit') startTransition(home.position, home.target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, home]);

  useEffect(() => {
    if (!viewRequest) return;
    startTransition(new THREE.Vector3(...viewRequest.position), new THREE.Vector3(...viewRequest.target));
    useUi.getState().requestView(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewRequest]);

  useEffect(() => {
    const vp = viewpointFor(mode, world);
    if (vp) startTransition(vp.pos, vp.target);
    if (mode === 'firstperson') {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      fp.current.yaw = Math.atan2(dir.x, dir.z);
      fp.current.pitch = -0.08;
      if (world) {
        const x = camera.position.x;
        const z = THREE.MathUtils.clamp(camera.position.z, -400, 600);
        startTransition(new THREE.Vector3(x, Math.max(0, world.terrain.height(x, z)) + 1.8, z), new THREE.Vector3(x + Math.sin(fp.current.yaw) * 10, 1.8, z + Math.cos(fp.current.yaw) * 10), 1.2);
      }
    }
    if (controls.current) {
      controls.current.autoRotate = mode === 'aerial';
      controls.current.autoRotateSpeed = 0.35;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, world]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping()) return;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // First-person look: drag to rotate.
  useEffect(() => {
    if (mode !== 'firstperson') return;
    const el = gl.domElement;
    const onDown = (e: PointerEvent) => {
      fp.current.dragging = true;
      fp.current.lastX = e.clientX;
      fp.current.lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!fp.current.dragging) return;
      fp.current.yaw -= (e.clientX - fp.current.lastX) * 0.004;
      fp.current.pitch = THREE.MathUtils.clamp(fp.current.pitch - (e.clientY - fp.current.lastY) * 0.004, -1.3, 1.3);
      fp.current.lastX = e.clientX;
      fp.current.lastY = e.clientY;
    };
    const onUp = () => (fp.current.dragging = false);
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [mode, gl]);

  useFrame((state, delta) => {
    const c = controls.current;
    if (!c) return;
    const ui = useUi.getState();
    const dt = Math.min(delta, 0.05);
    const tr = transition.current;
    if (tr) {
      tr.t = Math.min(1, tr.t + dt / tr.duration);
      const k = ease(tr.t);
      camera.position.lerpVectors(tr.fromPos, tr.toPos, k);
      c.target.lerpVectors(tr.fromTarget, tr.toTarget, k);
      if (tr.t >= 1) transition.current = null;
    }

    const continuous = mode === 'cinematic' || mode === 'wave' || mode === 'firstperson';
    c.enabled = !continuous && !tr;

    const volcano = world?.volcano;
    if (!tr && volcano && mode === 'cinematic') {
      // Slow arc over the town with the volcano in the background.
      const a = 0.9 * Math.sin(state.clock.elapsedTime * 0.04 * ui.cameraSpeed);
      camera.position.lerp(tmp.v.set(volcano.x - Math.sin(a) * 1150, 260 + 90 * Math.sin(state.clock.elapsedTime * 0.07), volcano.z - Math.cos(a) * 1150), 1 - Math.exp(-dt * 1.2));
      c.target.lerp(tmp.f.set(volcano.x, 130, volcano.z - 160), 1 - Math.exp(-dt * 1.2));
    } else if (!tr && volcano && world && mode === 'wave') {
      // Stay ahead of the leading flow, looking back at the vent.
      const m = useSim.getState().metrics?.volcano;
      const fx = m?.frontX ?? volcano.x;
      const fz = m?.frontZ ?? volcano.z;
      const r = Math.hypot(fx - volcano.x, fz - volcano.z);
      const ux = r > 30 ? (fx - volcano.x) / r : 0;
      const uz = r > 30 ? (fz - volcano.z) / r : -1;
      const ground = Math.max(0, world.terrain.height(fx, fz));
      camera.position.lerp(tmp.v.set(fx + ux * 230, ground + 120, fz + uz * 230), 1 - Math.exp(-dt * 1.2));
      c.target.lerp(tmp.f.set(fx - ux * 60, ground + 25, fz - uz * 60), 1 - Math.exp(-dt * 1.2));
    } else if (!tr && mode === 'cinematic') {
      const t = state.clock.elapsedTime * 0.05 * ui.cameraSpeed;
      const front = useSim.getState().metrics?.frontZ ?? -400;
      const goalPos = tmp.v.set(Math.sin(t) * 650, 95 + 55 * Math.sin(t * 1.7), -620 + 260 * Math.sin(t * 0.8));
      camera.position.lerp(goalPos, 1 - Math.exp(-dt * 1.2));
      c.target.lerp(tmp.f.set(Math.sin(t + 0.6) * 200, 12, Math.min(250, Math.max(-250, front))), 1 - Math.exp(-dt * 1.2));
    } else if (!tr && mode === 'wave') {
      const front = useSim.getState().metrics?.frontZ ?? -600;
      const fz = Math.max(-700, Math.min(500, front));
      camera.position.lerp(tmp.v.set(-260, 150, fz - 360), 1 - Math.exp(-dt * 1.5));
      c.target.lerp(tmp.f.set(0, 5, fz + 60), 1 - Math.exp(-dt * 1.5));
    } else if (!tr && mode === 'firstperson') {
      const f = fp.current;
      const fwd = tmp.f.set(Math.sin(f.yaw), 0, Math.cos(f.yaw));
      const right = tmp.r.set(-fwd.z, 0, fwd.x);
      const move = tmp.v.set(0, 0, 0);
      const k = keys.current;
      if (k.has('w') || k.has('arrowup')) move.add(fwd);
      if (k.has('s') || k.has('arrowdown')) move.sub(fwd);
      if (k.has('d') || k.has('arrowright')) move.add(right);
      if (k.has('a') || k.has('arrowleft')) move.sub(right);
      const speed = (k.has('shift') ? 40 : 12) * ui.cameraSpeed;
      if (move.lengthSq() > 0) camera.position.addScaledVector(move.normalize(), speed * dt);
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, -1500, 1500);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, -1500, 1500);
      const ground = world ? Math.max(world.terrain.height(camera.position.x, camera.position.z), 0) : 0;
      camera.position.y += (ground + 1.8 - camera.position.y) * Math.min(1, dt * 8);
      const look = tmp.f.set(Math.sin(f.yaw) * Math.cos(f.pitch), Math.sin(f.pitch), Math.cos(f.yaw) * Math.cos(f.pitch));
      c.target.copy(camera.position).add(look.multiplyScalar(5));
    } else if (!tr && c.enabled) {
      // Keyboard panning in orbit-style modes (WASD / arrows, Q/E for height).
      const k = keys.current;
      if (k.size) {
        const dist = camera.position.distanceTo(c.target);
        const speed = Math.max(20, dist * 0.8) * ui.cameraSpeed * (k.has('shift') ? 3 : 1);
        camera.getWorldDirection(tmp.f);
        tmp.f.y = 0;
        tmp.f.normalize();
        tmp.r.crossVectors(tmp.f, tmp.up).normalize();
        const move = tmp.v.set(0, 0, 0);
        if (k.has('w') || k.has('arrowup')) move.add(tmp.f);
        if (k.has('s') || k.has('arrowdown')) move.sub(tmp.f);
        if (k.has('d') || k.has('arrowright')) move.add(tmp.r);
        if (k.has('a') || k.has('arrowleft')) move.sub(tmp.r);
        if (k.has('e')) move.y += 1;
        if (k.has('q')) move.y -= 1;
        if (move.lengthSq() > 0) {
          move.normalize().multiplyScalar(speed * dt);
          camera.position.add(move);
          c.target.add(move);
        }
      }
    }
    // Keep the camera above the terrain.
    if (world && mode !== 'firstperson') {
      const g = world.terrain.height(camera.position.x, camera.position.z);
      const minY = Math.max(g, 0) + 2;
      if (camera.position.y < minY) camera.position.y = minY;
    }
    c.update();
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI * 0.495}
      minDistance={3}
      maxDistance={4500}
      screenSpacePanning={false}
    />
  );
}
