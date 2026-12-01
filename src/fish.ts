// Fish species as procedural voxel models: a body, a tail hinged at its root, and two pectoral fins.
import * as THREE from 'three';
import { Voxels } from './voxel';

type Paint = (x: number, y: number, z: number, t: number, v: number) => number;
type FinShape = 'arc' | 'ramp' | 'flat';

interface Crest {
  from: number;
  to: number;
  height: number;
  shape: FinShape;
  color: number;
  tip?: number;
}

export interface Species {
  name: string;
  // Voxel grid: length (tail to head), height, width; `vox` is the edge of one voxel in world units.
  L: number;
  H: number;
  W: number;
  vox: number;
  // Fraction of full girth at the tail end and at the nose, and where the taper stops and starts.
  tailGirth: number;
  noseGirth: number;
  taper: [number, number];
  paint: Paint;
  eyeT: number;
  eyeWhite: boolean;
  tail: { len: number; base: number; grow: number; fork: number; color: number; edge?: number };
  dorsal?: Crest;
  ventral?: Crest;
  fin: { len: number; height: number; color: number; flat?: boolean };
  count: number;
  schooling: boolean;
  // Cruise speed in body lengths per second, and the band of the water column the species likes (0 floor, 1 surface).
  cruise: number;
  depth: [number, number];
  shy: number;
}

function speckle(x: number, y: number, z: number): number {
  let h = Math.imul(x * 73856093 ^ y * 19349663 ^ z * 83492791, 0x45d9f3b);
  h ^= h >>> 15;
  return ((h >>> 0) % 1000) / 1000;
}

export const SPECIES: Species[] = [
  {
    name: 'clownfish',
    L: 11, H: 6, W: 3, vox: 0.24,
    tailGirth: 0.4, noseGirth: 0.7, taper: [0.35, 0.8],
    paint: (x) => (x === 1 || x === 5 || x === 8 ? 0xf8f4ea : x === 2 || x === 4 || x === 6 ? 0xd9560f : 0xf47a1c),
    eyeT: 0.87, eyeWhite: false,
    tail: { len: 3, base: 1, grow: 0.8, fork: 0, color: 0xf47a1c, edge: 0x1c1410 },
    dorsal: { from: 0.25, to: 0.75, height: 1, shape: 'flat', color: 0xf47a1c, tip: 0x1c1410 },
    ventral: { from: 0.35, to: 0.55, height: 1, shape: 'flat', color: 0x1c1410 },
    fin: { len: 2, height: 2, color: 0xf47a1c },
    count: 4, schooling: false, cruise: 0.8, depth: [0.08, 0.5], shy: 1,
  },
  {
    name: 'blue tang',
    L: 12, H: 8, W: 3, vox: 0.25,
    tailGirth: 0.3, noseGirth: 0.6, taper: [0.4, 0.75],
    paint: (_x, _y, _z, t, v) => {
      if (v > 0.15 && t > 0.2 && t < 0.78 && !(v < 0.6 && t > 0.4 && t < 0.62)) return 0x101c44;
      return v < -0.6 ? 0x3d86f0 : 0x1f5fd6;
    },
    eyeT: 0.86, eyeWhite: true,
    tail: { len: 3, base: 1, grow: 1, fork: 1, color: 0xffd21f, edge: 0x101c44 },
    dorsal: { from: 0.2, to: 0.8, height: 1, shape: 'flat', color: 0x101c44 },
    ventral: { from: 0.25, to: 0.6, height: 1, shape: 'flat', color: 0x1f5fd6 },
    fin: { len: 2, height: 2, color: 0xffd21f },
    count: 3, schooling: false, cruise: 0.9, depth: [0.25, 0.8], shy: 1,
  },
  {
    name: 'angelfish',
    L: 8, H: 10, W: 3, vox: 0.25,
    tailGirth: 0.3, noseGirth: 0.45, taper: [0.45, 0.7],
    paint: (x, _y, _z, _t, v) => (x === 2 || x === 5 ? 0x22252b : v > 0.55 ? 0xf2d76a : 0xe4eaee),
    eyeT: 0.9, eyeWhite: false,
    tail: { len: 3, base: 1, grow: 0.7, fork: 0, color: 0xe4eaee, edge: 0x22252b },
    dorsal: { from: 0.25, to: 0.6, height: 5, shape: 'ramp', color: 0xe4eaee, tip: 0x22252b },
    ventral: { from: 0.3, to: 0.6, height: 5, shape: 'ramp', color: 0xf2d76a, tip: 0x22252b },
    fin: { len: 2, height: 1, color: 0xe4eaee },
    count: 3, schooling: false, cruise: 0.6, depth: [0.3, 0.75], shy: 1.2,
  },
  {
    name: 'neon tetra',
    L: 6, H: 3, W: 2, vox: 0.2,
    tailGirth: 0.4, noseGirth: 0.8, taper: [0.3, 0.85],
    paint: (_x, y, _z, t) => (y === 2 ? 0x2f5d62 : y === 1 ? (t < 0.45 ? 0xff3348 : 0x2be4ff) : t < 0.45 ? 0xff3348 : 0xe9f1f2),
    eyeT: 0.85, eyeWhite: false,
    tail: { len: 2, base: 0, grow: 1, fork: 0, color: 0xff6a78 },
    fin: { len: 1, height: 1, color: 0xe9f1f2 },
    count: 12, schooling: true, cruise: 1.5, depth: [0.4, 0.85], shy: 1.6,
  },
  {
    name: 'pufferfish',
    L: 7, H: 6, W: 5, vox: 0.27,
    tailGirth: 0.45, noseGirth: 0.75, taper: [0.3, 0.8],
    paint: (x, y, z, _t, v) => (v < -0.25 ? 0xf6f1df : speckle(x, y, z) < 0.22 ? 0x8a5a17 : 0xf2c53d),
    eyeT: 0.8, eyeWhite: true,
    tail: { len: 2, base: 0, grow: 1, fork: 0, color: 0xd9a323 },
    dorsal: { from: 0.2, to: 0.35, height: 1, shape: 'flat', color: 0xd9a323 },
    fin: { len: 2, height: 2, color: 0xd9a323 },
    count: 2, schooling: false, cruise: 0.5, depth: [0.1, 0.6], shy: 0.6,
  },
  {
    name: 'goldfish',
    L: 9, H: 7, W: 4, vox: 0.25,
    tailGirth: 0.35, noseGirth: 0.7, taper: [0.4, 0.8],
    paint: (x, y, z, _t, v) => (v < -0.5 ? 0xffd88a : speckle(x >> 1, y >> 1, z) < 0.25 ? 0xfff3df : v > 0.5 ? 0xf57a12 : 0xff9a1f),
    eyeT: 0.85, eyeWhite: false,
    tail: { len: 5, base: 1, grow: 0.9, fork: 2, color: 0xffb347, edge: 0xffd88a },
    dorsal: { from: 0.3, to: 0.7, height: 2, shape: 'arc', color: 0xffb347 },
    ventral: { from: 0.3, to: 0.45, height: 1, shape: 'flat', color: 0xffb347 },
    fin: { len: 2, height: 2, color: 0xffb347 },
    count: 3, schooling: false, cruise: 0.7, depth: [0.15, 0.7], shy: 0.8,
  },
  {
    name: 'reef shark',
    L: 20, H: 6, W: 5, vox: 0.28,
    tailGirth: 0.3, noseGirth: 0.4, taper: [0.5, 0.72],
    paint: (_x, _y, _z, _t, v) => (v < -0.3 ? 0xeef1f3 : v > 0.5 ? 0x5d6b7a : 0x74859a),
    eyeT: 0.84, eyeWhite: false,
    tail: { len: 5, base: 0, grow: 0.9, fork: 3, color: 0x5d6b7a },
    dorsal: { from: 0.45, to: 0.62, height: 4, shape: 'ramp', color: 0x5d6b7a, tip: 0x3a4450 },
    ventral: { from: 0.2, to: 0.28, height: 1, shape: 'flat', color: 0x74859a },
    fin: { len: 4, height: 1, color: 0x5d6b7a, flat: true },
    count: 1, schooling: false, cruise: 0.45, depth: [0.35, 0.8], shy: 0.3,
  },
];

export interface FishGeometry {
  body: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  fin: THREE.BufferGeometry;
  // Where the pectoral fins hinge, in world units from the body centre; mirrored in z for the other side.
  finAt: THREE.Vector3;
  length: number;
  height: number;
}

function girth(s: Species, t: number): number {
  const [a, b] = s.taper;
  if (t < a) {
    const k = t / a;
    return s.tailGirth + (1 - s.tailGirth) * k * k * (3 - 2 * k);
  }
  if (t > b) return 1 + (s.noseGirth - 1) * ((t - b) / (1 - b));
  return 1;
}

function crest(body: Voxels, s: Species, c: Crest, direction: 1 | -1): void {
  const zs = s.W % 2 === 1 ? [(s.W - 1) / 2] : [s.W / 2 - 1, s.W / 2];
  const x0 = Math.round(c.from * (s.L - 1));
  const x1 = Math.round(c.to * (s.L - 1));
  for (let x = x0; x <= x1; x++) {
    const u = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
    const profile = c.shape === 'flat' ? 1 : c.shape === 'arc' ? Math.sin(Math.PI * (0.15 + 0.7 * u)) : 1 - u * 0.8;
    const h = Math.max(1, Math.round(c.height * profile));
    for (const z of zs) {
      let edge = direction === 1 ? s.H - 1 : 0;
      while (edge >= 0 && edge < s.H && !body.has(x, edge, z)) edge -= direction;
      if (edge < 0 || edge >= s.H) continue;
      for (let k = 1; k <= h; k++) body.set(x, edge + direction * k, z, k === h && c.tip !== undefined ? c.tip : c.color);
    }
  }
}

function buildGeometry(s: Species): FishGeometry {
  const body = new Voxels();
  const cy = (s.H - 1) / 2;
  const cz = (s.W - 1) / 2;
  for (let x = 0; x < s.L; x++) {
    const t = x / (s.L - 1);
    const g = girth(s, t);
    const hh = Math.max(0.6, (s.H / 2) * g);
    const wh = Math.max(0.6, (s.W / 2) * (0.3 + 0.7 * g));
    for (let y = 0; y < s.H; y++) {
      for (let z = 0; z < s.W; z++) {
        const dy = Math.abs(y - cy) / hh;
        const dz = Math.abs(z - cz) / wh;
        if (dy ** 4 + dz ** 4 > 1) continue;
        body.set(x, y, z, s.paint(x, y, z, t, (y - cy) / (s.H / 2)));
      }
    }
  }
  if (s.dorsal) crest(body, s, s.dorsal, 1);
  if (s.ventral) crest(body, s, s.ventral, -1);

  const ex = Math.round(s.eyeT * (s.L - 1));
  let ey = Math.round(cy + s.H * 0.12);
  while (ey > 0 && !body.has(ex, ey, Math.round(cz))) ey--;
  for (const side of [0, s.W - 1]) {
    const step = side === 0 ? 1 : -1;
    let z = side;
    while (z >= 0 && z < s.W && !body.has(ex, ey, z)) z += step;
    if (z < 0 || z >= s.W) throw new Error(`No place for an eye on ${s.name}`);
    body.set(ex, ey, z, 0x0c0c10);
    if (s.eyeWhite && body.has(ex - 1, ey, z)) body.set(ex - 1, ey, z, 0xffffff);
  }

  // The tail is one voxel thick and grows in -x from its hinge. Rows keep to the body's voxel grid.
  const tail = new Voxels();
  const odd = s.H % 2 === 1 ? 1 : 0;
  for (let i = 0; i < s.tail.len; i++) {
    const h = Math.round(s.tail.base + s.tail.grow * (i + 1));
    const forked = i >= s.tail.len - s.tail.fork;
    const gap = forked ? i - (s.tail.len - s.tail.fork) + 1 : 0;
    for (let y = -h; y < h + odd; y++) {
      const fromMiddle = odd ? Math.abs(y) : y < 0 ? -y - 1 : y;
      if (forked && fromMiddle < gap) continue;
      const outer = y === -h || y === h + odd - 1 || i === s.tail.len - 1;
      tail.set(-1 - i, y, 0, outer && s.tail.edge !== undefined ? s.tail.edge : s.tail.color);
    }
  }

  // Pectoral fin: a thin plate hanging back from its hinge. `flat` lays it horizontal, shark style.
  const fin = new Voxels();
  for (let i = 0; i < s.fin.len; i++) {
    for (let j = 0; j < s.fin.height; j++) {
      if (s.fin.flat) fin.set(-1 - i, 0, j + Math.floor(i / 2), s.fin.color);
      else fin.set(-1 - i, -j, 0, s.fin.color);
    }
  }

  const fx = Math.round(0.62 * (s.L - 1));
  const fy = Math.max(0, Math.round(cy - s.H * 0.18));
  let fz = s.W - 1;
  while (fz > 0 && !body.has(fx, fy, fz)) fz--;

  return {
    body: body.build(s.vox, [s.L / 2, s.H / 2, s.W / 2]),
    tail: tail.build(s.vox, [0, odd / 2, 0.5]),
    fin: fin.build(s.vox, [0, 0.5, s.fin.flat ? 0 : 0.5]),
    finAt: new THREE.Vector3((fx + 1 - s.L / 2) * s.vox, (fy + 0.5 - s.H / 2) * s.vox, (fz + 1 - s.W / 2 + 0.5) * s.vox),
    length: (s.L + s.tail.len) * s.vox,
    height: s.H * s.vox,
  };
}

const cache = new Map<string, FishGeometry>();

export function fishGeometry(s: Species): FishGeometry {
  let g = cache.get(s.name);
  if (!g) {
    g = buildGeometry(s);
    cache.set(s.name, g);
  }
  return g;
}

export interface FishModel {
  root: THREE.Group;
  body: THREE.Mesh;
  tail: THREE.Mesh;
  finL: THREE.Mesh;
  finR: THREE.Mesh;
}

// The model looks along +x. Yaw is applied before pitch, so fish never roll.
export function fishModel(s: Species, material: THREE.Material): FishModel {
  const g = fishGeometry(s);
  const root = new THREE.Group();
  root.rotation.order = 'YZX';
  const body = new THREE.Mesh(g.body, material);
  const tail = new THREE.Mesh(g.tail, material);
  tail.position.x = (-s.L / 2) * s.vox;
  const finL = new THREE.Mesh(g.fin, material);
  finL.position.copy(g.finAt);
  const finR = new THREE.Mesh(g.fin, material);
  finR.position.set(g.finAt.x, g.finAt.y, -g.finAt.z);
  if (s.fin.flat) finR.scale.z = -1;
  body.add(tail, finL, finR);
  root.add(body);
  return { root, body, tail, finL, finR };
}

// Jellyfish: a dome and four tentacles that trail behind each pulse.
export function jellyGeometry(vox: number): { dome: THREE.BufferGeometry; tentacle: THREE.BufferGeometry } {
  const dome = new Voxels();
  for (let x = 0; x < 5; x++) {
    for (let z = 0; z < 5; z++) {
      for (let y = 0; y < 3; y++) {
        const d = ((x - 2) / 2.6) ** 2 + ((z - 2) / 2.6) ** 2 + (y / 3) ** 2;
        if (d > 1) continue;
        dome.set(x, y, z, y === 0 ? 0xff9ad5 : (x + z) % 2 === 0 ? 0xf3b6ff : 0xd58cff);
      }
    }
  }
  const tentacle = new Voxels();
  for (let y = 0; y < 5; y++) tentacle.set(0, -1 - y, 0, y % 2 === 0 ? 0xffc4ec : 0xd58cff);
  return { dome: dome.build(vox, [2.5, 0, 2.5]), tentacle: tentacle.build(vox, [0.5, 0, 0.5]) };
}
