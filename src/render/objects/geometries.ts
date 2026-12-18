import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Reusable low-poly procedural geometries (unit-sized, base at y = 0). */

export function unitBox(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
}

/** House: walls up to 0.68, gable roof to 1.0 (unit footprint). */
export function houseGeometry(): THREE.BufferGeometry {
  const walls = new THREE.BoxGeometry(1, 0.68, 1).translate(0, 0.34, 0);
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.56, 0);
  roofShape.lineTo(0.56, 0);
  roofShape.lineTo(0, 0.32);
  roofShape.lineTo(-0.56, 0);
  const roof = new THREE.ExtrudeGeometry(roofShape, { depth: 1.06, bevelEnabled: false }).translate(0, 0.68, -0.53);
  const merged = mergeGeometries([walls.toNonIndexed(), roof.toNonIndexed()]);
  walls.dispose();
  roof.dispose();
  merged.computeVertexNormals();
  return merged;
}

export function carGeometry(): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(1.8, 0.7, 4.3).translate(0, 0.55, 0);
  const cabin = new THREE.BoxGeometry(1.55, 0.55, 2.2).translate(0, 1.15, -0.2);
  const g = mergeGeometries([body, cabin]);
  body.dispose();
  cabin.dispose();
  return g;
}

export function trunkGeometry(): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(0.12, 0.2, 1, 5).translate(0, 0.5, 0);
}

export function broadleafCrown(): THREE.BufferGeometry {
  return new THREE.IcosahedronGeometry(0.5, 0).translate(0, 0, 0);
}

export function coniferCrown(): THREE.BufferGeometry {
  return new THREE.ConeGeometry(0.45, 1, 6).translate(0, 0.5, 0);
}

/** Palm crown: six drooping fronds. */
export function palmCrown(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.PlaneGeometry(0.22, 1, 1, 2);
    const pos = leaf.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v) + 0.5; // 0..1 along frond
      pos.setZ(v, -0.35 * y * y);
      pos.setY(v, y * 0.8);
    }
    leaf.rotateX(-Math.PI / 2.6);
    leaf.rotateY((i / 6) * Math.PI * 2);
    parts.push(leaf.toNonIndexed());
    leaf.dispose();
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  g.computeVertexNormals();
  return g;
}

export function coneArrow(): THREE.BufferGeometry {
  return new THREE.ConeGeometry(0.35, 1, 5).rotateX(Math.PI / 2);
}
