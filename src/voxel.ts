// Voxel grids, the mesher that turns them into cubes with hidden faces removed, and the shared material.
import * as THREE from 'three';

const OFFSET = 512;

// Corner order per face follows the winding three.js expects for outward-facing quads.
const FACES: { dir: [number, number, number]; corners: [number, number, number][] }[] = [
  { dir: [-1, 0, 0], corners: [[0, 1, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]] },
  { dir: [1, 0, 0], corners: [[1, 1, 1], [1, 0, 1], [1, 1, 0], [1, 0, 0]] },
  { dir: [0, -1, 0], corners: [[1, 0, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0]] },
  { dir: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]] },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] },
];

function hash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export class Voxels {
  private cells = new Map<number, number>();

  private key(x: number, y: number, z: number): number {
    if (x < -OFFSET || x >= OFFSET || y < -OFFSET || y >= OFFSET || z < -OFFSET || z >= OFFSET) {
      throw new Error(`Voxel out of range: ${x},${y},${z}`);
    }
    return (x + OFFSET) | ((y + OFFSET) << 10) | ((z + OFFSET) << 20);
  }

  set(x: number, y: number, z: number, color: number): void {
    this.cells.set(this.key(x, y, z), color);
  }

  has(x: number, y: number, z: number): boolean {
    return this.cells.has(this.key(x, y, z));
  }

  // One quad per visible voxel face. `center` is in voxel coordinates and becomes the mesh origin;
  // `jitter` varies each voxel's brightness a little, which reads as a pixel texture.
  build(size: number, center: [number, number, number], jitter = 0.06): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const color = new THREE.Color();
    for (const [key, hex] of this.cells) {
      const x = (key & 1023) - OFFSET;
      const y = ((key >> 10) & 1023) - OFFSET;
      const z = ((key >> 20) & 1023) - OFFSET;
      color.setHex(hex).multiplyScalar(1 + (hash(key) - 0.5) * 2 * jitter);
      for (const face of FACES) {
        if (this.has(x + face.dir[0], y + face.dir[1], z + face.dir[2])) continue;
        const first = positions.length / 3;
        for (const corner of face.corners) {
          positions.push(
            (x + corner[0] - center[0]) * size,
            (y + corner[1] - center[1]) * size,
            (z + corner[2] - center[2]) * size,
          );
          normals.push(face.dir[0], face.dir[1], face.dir[2]);
          colors.push(color.r, color.g, color.b);
        }
        indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    return geometry;
  }
}

// Shared by every material so one write per frame animates the caustics everywhere.
export const water = {
  time: { value: 0 },
  caustics: { value: 0.55 },
};

// Lambert material with blocky, animated caustics on upward faces, sampled on a quarter-unit grid.
export function voxelMaterial(options: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, ...options });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = water.time;
    shader.uniforms.uCaustics = water.caustics;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying float vUp;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 wPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wPos = instanceMatrix * wPos;
        #endif
        vWPos = (modelMatrix * wPos).xyz;
        vUp = normalize(mat3(modelMatrix) * normal).y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uCaustics;
        varying vec3 vWPos;
        varying float vUp;
        float caustic(vec2 p, float t) {
          p = floor(p * 4.0) / 4.0;
          float a = sin(p.x * 0.9 + t * 0.8) + sin(p.y * 1.1 - t * 0.6)
            + sin((p.x + p.y) * 0.6 + t * 0.5) + sin(length(p - vec2(3.0, -2.0)) * 0.8 - t * 0.7);
          float v = pow(1.0 - abs(sin(a * 1.2)), 5.0);
          return floor(v * 4.0 + 0.5) / 4.0;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= 1.0 + uCaustics * caustic(vWPos.xz + vWPos.y * 0.3, uTime) * max(vUp, 0.0);`,
      );
  };
  return material;
}

// Small seeded generator, so the tank is laid out the same on every visit.
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
