// The tank itself: stepped sand, rocks, coral, kelp, a treasure chest, glass, frame and light shafts.
import * as THREE from 'three';
import { Voxels, seeded, voxelMaterial } from './voxel';

const CELL = 0.5;

export interface Obstacle {
  center: THREE.Vector3;
  radius: number;
}

export interface Tank {
  group: THREE.Group;
  W: number;
  H: number;
  D: number;
  surface: number;
  // Height of the sand or rock under a point, in world units.
  floorAt(x: number, z: number): number;
  obstacles: Obstacle[];
  chest: { lid: THREE.Mesh; glow: THREE.PointLight; position: THREE.Vector3; radius: number };
  airStone: THREE.Vector3;
  backdrop: THREE.MeshBasicMaterial[];
  rays: THREE.Mesh[];
  update(time: number): void;
}

const SAND = [0xe8d5a0, 0xdcc78e, 0xf0e0b2, 0xe2cd96];
const ROCK = [0x7d8590, 0x6b727c, 0x8e96a0];
const CORAL = [
  [0xff5d8f, 0xffa3bf],
  [0xff8c42, 0xffc38a],
  [0xb46cff, 0xdcb3ff],
  [0x2fd6c3, 0xa5f3e6],
  [0xffd23f, 0xfff0a8],
] as const;

export function buildTank(W: number, H: number, D: number): Tank {
  const rnd = seeded(20261201);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)] as T;
  const GX = Math.round(W / CELL);
  const GZ = Math.round(D / CELL);
  const group = new THREE.Group();
  const land = new Voxels();
  const tops = new Int16Array(GX * GZ);
  const obstacles: Obstacle[] = [];
  const toWorld = (i: number, j: number, k: number): THREE.Vector3 =>
    new THREE.Vector3(-W / 2 + (i + 0.5) * CELL, j * CELL, -D / 2 + (k + 0.5) * CELL);

  // Sand: a stepped heightfield that climbs towards the back wall.
  const chestI = Math.round(GX * 0.7);
  const chestK = Math.round(GZ * 0.58);
  for (let i = 0; i < GX; i++) {
    for (let k = 0; k < GZ; k++) {
      let h = 3 + 1.4 * Math.sin(i * 0.13 + 1) * Math.cos(k * 0.17) + 1.2 * Math.sin(i * 0.05 + k * 0.09 + 2);
      h += (1 - k / GZ) * 3 + rnd() * 0.25;
      if (Math.abs(i - chestI) < 8 && Math.abs(k - chestK) < 6) h = 4;
      const top = Math.max(1, Math.min(9, Math.round(h)));
      for (let j = 0; j < top; j++) {
        const color = j === top - 1 ? (rnd() < 0.04 ? 0x9c8f78 : pick(SAND)) : j > top - 4 ? 0xcdb682 : 0xa89468;
        land.set(i, j, k, color);
      }
      tops[i * GZ + k] = top;
    }
  }
  const topAt = (i: number, k: number): number => tops[Math.max(0, Math.min(GX - 1, i)) * GZ + Math.max(0, Math.min(GZ - 1, k))] as number;
  const raise = (i: number, j: number, k: number): void => {
    if (i < 0 || i >= GX || k < 0 || k >= GZ) return;
    if (j + 1 > topAt(i, k)) tops[i * GZ + k] = j + 1;
  };

  // Rocks sit at the sides and the back, so the middle of the tank stays open water.
  const rockSpots: [number, number, number][] = [
    [0.1, 0.3, 5], [0.9, 0.25, 6], [0.3, 0.12, 4], [0.62, 0.15, 5], [0.05, 0.75, 3], [0.95, 0.8, 3],
  ];
  for (const [fx, fz, r] of rockSpots) {
    const ci = Math.round(fx * GX);
    const ck = Math.round(fz * GZ);
    const base = topAt(ci, ck) - 1;
    const rx = r * (0.8 + rnd() * 0.5);
    const ry = r * (0.7 + rnd() * 0.5);
    const rz = r * (0.8 + rnd() * 0.4);
    for (let i = Math.floor(ci - rx); i <= ci + rx; i++) {
      for (let k = Math.floor(ck - rz); k <= ck + rz; k++) {
        if (i < 0 || i >= GX || k < 0 || k >= GZ) continue;
        for (let j = base; j <= base + ry; j++) {
          const d = ((i - ci) / rx) ** 2 + ((j - base) / ry) ** 2 + ((k - ck) / rz) ** 2;
          if (d > 1 - rnd() * 0.25) continue;
          const mossy = d > 0.55 && j - base > ry * 0.5 && rnd() < 0.45;
          land.set(i, j, k, mossy ? 0x4f8a4b : pick(ROCK));
          raise(i, j, k);
        }
      }
    }
    const center = toWorld(ci, base + ry * 0.4, ck);
    obstacles.push({ center, radius: Math.max(rx, rz) * CELL * 1.1 });
  }

  const floorAt = (x: number, z: number): number =>
    topAt(Math.floor((x + W / 2) / CELL), Math.floor((z + D / 2) / CELL)) * CELL;

  // Decorations are added after the floor heights are fixed, so fish may brush through them.
  const free = (fx: number, fz: number): [number, number, number] => {
    const i = Math.round(fx * (GX - 1));
    const k = Math.round(fz * (GZ - 1));
    return [i, topAt(i, k), k];
  };
  const put = (i: number, j: number, k: number, color: number): void => {
    if (i < 0 || i >= GX || k < 0 || k >= GZ || j < 0) return;
    land.set(i, j, k, color);
  };

  const branch = (i: number, j: number, k: number, len: number, depth: number, colors: readonly [number, number]): void => {
    const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const dir = pick(dirs);
    for (let s = 0; s < len; s++) {
      put(i, j, k, colors[0]);
      if (rnd() < 0.68) j++;
      else {
        i += dir[0];
        k += dir[1];
      }
    }
    put(i, j, k, depth === 0 ? colors[1] : colors[0]);
    if (depth > 0) {
      const kids = 2 + Math.floor(rnd() * 2);
      for (let c = 0; c < kids; c++) branch(i, j, k, 2 + Math.floor(rnd() * 4), depth - 1, colors);
    }
  };

  const fan = (i: number, j: number, k: number, r: number, colors: readonly [number, number]): void => {
    for (let s = 0; s < 3; s++) put(i, j + s, k, colors[0]);
    for (let a = -r; a <= r; a++) {
      for (let b = 0; b <= r; b++) {
        const d = Math.hypot(a, b);
        if (d > r + 0.3) continue;
        if ((a + b) % 2 !== 0 && d < r - 0.7) continue;
        put(i + a, j + 3 + b, k, d > r - 0.7 ? colors[1] : colors[0]);
      }
    }
  };

  const brain = (i: number, j: number, k: number, r: number, colors: readonly [number, number]): void => {
    for (let a = -r; a <= r; a++) {
      for (let c = -r; c <= r; c++) {
        for (let b = 0; b <= r; b++) {
          if (a * a + b * b + c * c > r * r + 1) continue;
          put(i + a, j + b, k + c, (a + c + b) % 2 === 0 ? colors[0] : colors[1]);
        }
      }
    }
  };

  const tubes = (i: number, j: number, k: number, colors: readonly [number, number]): void => {
    for (const [di, dk, h] of [[0, 0, 7], [3, 1, 4], [-2, 2, 5]] as const) {
      for (let b = 0; b < h; b++) {
        for (let a = 0; a < 3; a++) {
          for (let c = 0; c < 3; c++) {
            if (a === 1 && c === 1 && b > 0) continue;
            put(i + di + a, j + b - 1, k + dk + c, b === h - 1 ? colors[1] : colors[0]);
          }
        }
      }
    }
  };

  const corals: [number, number, string, number][] = [
    [0.2, 0.45, 'branch', 0], [0.82, 0.5, 'branch', 2], [0.43, 0.2, 'branch', 3], [0.07, 0.55, 'branch', 1],
    [0.3, 0.7, 'fan', 2], [0.9, 0.62, 'fan', 0], [0.55, 0.3, 'fan', 1],
    [0.15, 0.85, 'brain', 0], [0.5, 0.82, 'brain', 3], [0.36, 0.4, 'brain', 4],
    [0.75, 0.3, 'tubes', 4], [0.24, 0.24, 'tubes', 2],
  ];
  for (const [fx, fz, kind, c] of corals) {
    const [i, j, k] = free(fx, fz);
    const colors = CORAL[c] as readonly [number, number];
    if (kind === 'branch') branch(i, j, k, 3, 2, colors);
    else if (kind === 'fan') fan(i, j, k, 4, colors);
    else if (kind === 'brain') brain(i, j, k, 2 + Math.floor(rnd() * 2), colors);
    else tubes(i, j, k, colors);
  }

  for (let n = 0; n < Math.round(GX * 0.9); n++) {
    const [i, j, k] = free(rnd(), rnd());
    if (Math.abs(i - chestI) < 8 && Math.abs(k - chestK) < 6) continue;
    const h = 1 + Math.floor(rnd() * 3);
    for (let b = 0; b < h; b++) put(i, j + b, k, b === h - 1 ? 0x7fd45a : 0x3fae4f);
  }
  for (const [fx, fz, color] of [[0.42, 0.9, 0xff6b3d], [0.6, 0.72, 0xc23b6b]] as const) {
    const [i, j, k] = free(fx, fz);
    for (const [a, c] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
      put(i + a, Math.max(j, topAt(i + a, k + c)), k + c, a === 0 && c === 0 ? 0xffd9a0 : color);
    }
  }

  const material = voxelMaterial();
  group.add(new THREE.Mesh(land.build(CELL, [GX / 2, 0, GZ / 2], 0.05), material));

  // Treasure chest. The lid hinges on its back edge.
  const cv = 0.25;
  const base = new Voxels();
  const lid = new Voxels();
  const wood = (x: number, z: number): number =>
    x === 0 || x === 11 || z === 0 || z === 7 ? 0x4a2e14 : x === 5 || x === 6 ? 0xd9a323 : (x + z) % 3 === 0 ? 0x7a4e24 : 0x8a5a2b;
  for (let x = 0; x < 12; x++) {
    for (let z = 0; z < 8; z++) {
      const inside = x > 0 && x < 11 && z > 0 && z < 7;
      for (let y = 0; y < 6; y++) {
        if (inside && y === 5) continue;
        if (inside && y === 4) base.set(x, y, z, pick([0xffd23f, 0xffe680, 0xf2b705, 0xffd23f, x === 3 ? 0xff4d6d : 0x3fe0ff]));
        else base.set(x, y, z, wood(x, z));
      }
      for (let y = 0; y < 3; y++) {
        if (y === 2 && (z === 0 || z === 7)) continue;
        if (inside && y === 0) continue;
        lid.set(x, y, z, y === 0 && z === 7 && (x === 5 || x === 6) ? 0xffe680 : wood(x, z));
      }
    }
  }
  const chestPos = toWorld(chestI, 4, chestK);
  const chestGroup = new THREE.Group();
  chestGroup.position.copy(chestPos);
  chestGroup.rotation.y = -0.25;
  chestGroup.add(new THREE.Mesh(base.build(cv, [6, 0, 4]), material));
  const lidMesh = new THREE.Mesh(lid.build(cv, [6, 0, 0]), material);
  lidMesh.position.set(0, 6 * cv, -4 * cv);
  chestGroup.add(lidMesh);
  const glow = new THREE.PointLight(0xffc94d, 0, 9, 1.5);
  glow.position.set(0, 2.2, 0);
  chestGroup.add(glow);
  group.add(chestGroup);
  obstacles.push({ center: chestPos.clone().setY(chestPos.y + 0.8), radius: 2.2 });

  // Kelp: instanced segments, each swaying a little further than the one below it.
  const stalks: { x: number; y: number; z: number; n: number; phase: number }[] = [];
  const kelpCount = Math.round(W / 4);
  for (let s = 0; s < kelpCount; s++) {
    const side = s % 3 === 0 ? 0.5 + (rnd() - 0.5) * 0.5 : s % 3 === 1 ? rnd() * 0.22 : 1 - rnd() * 0.22;
    const x = -W / 2 + 0.8 + side * (W - 1.6);
    const z = -D / 2 + 0.8 + rnd() * rnd() * (D * 0.6);
    const y = floorAt(x, z);
    stalks.push({ x, y, z, n: Math.floor(((H - 2.5 - y) * (0.45 + rnd() * 0.5)) / CELL), phase: rnd() * 6.28 });
  }
  const segments = stalks.reduce((sum, s) => sum + s.n, 0);
  const kelp = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), voxelMaterial({ vertexColors: false }), segments * 2);
  const green = new THREE.Color();
  let slot = 0;
  for (const s of stalks) {
    for (let j = 0; j < s.n; j++) {
      const shade = j > s.n - 3 ? 0x8fdc5c : (j + Math.floor(s.phase * 10)) % 3 === 0 ? 0x2e8b3d : 0x3fae4f;
      kelp.setColorAt(slot++, green.setHex(shade));
      kelp.setColorAt(slot++, green.setHex(j % 2 === 0 ? 0x57c24f : 0x2e8b3d));
    }
  }
  group.add(kelp);
  const matrix = new THREE.Matrix4();
  const swayKelp = (time: number): void => {
    let n = 0;
    for (const s of stalks) {
      for (let j = 0; j < s.n; j++) {
        const bend = j * 0.035 + j * j * 0.0035;
        const ox = Math.sin(time * 0.9 + s.phase + j * 0.28) * bend;
        const oz = Math.cos(time * 0.7 + s.phase * 1.7 + j * 0.2) * bend * 0.4;
        const y = s.y + (j + 0.5) * CELL;
        matrix.makeScale(0.5, CELL, 0.5).setPosition(s.x + ox, y, s.z + oz);
        kelp.setMatrixAt(n++, matrix);
        const leaf = j % 2 === 0 ? 0.5 : -0.5;
        matrix.makeScale(0.5, 0.25, 0.25).setPosition(s.x + ox + leaf, y, s.z + oz);
        kelp.setMatrixAt(n++, matrix);
      }
    }
    kelp.instanceMatrix.needsUpdate = true;
  };

  // Water backdrop: inward-facing panels, so the near side vanishes when the camera swings round.
  const backdrop: THREE.MeshBasicMaterial[] = [];
  const panel = (w: number, h: number): THREE.Mesh => {
    const geometry = new THREE.PlaneGeometry(w, h, 1, 8);
    const colors: number[] = [];
    const top = new THREE.Color(0x4cc3e8);
    const bottom = new THREE.Color(0x0b3f7d);
    const c = new THREE.Color();
    const position = geometry.getAttribute('position');
    for (let v = 0; v < position.count; v++) {
      const f = Math.round((position.getY(v) / h + 0.5) * 8) / 8;
      c.copy(bottom).lerp(top, f * f);
      colors.push(c.r, c.g, c.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    backdrop.push(m);
    return new THREE.Mesh(geometry, m);
  };
  const back = panel(W, H);
  back.position.set(0, H / 2, -D / 2);
  const left = panel(D, H);
  left.position.set(-W / 2, H / 2, 0);
  left.rotation.y = Math.PI / 2;
  const right = panel(D, H);
  right.position.set(W / 2, H / 2, 0);
  right.rotation.y = -Math.PI / 2;
  group.add(back, left, right);

  const surface = H - 1.4;
  const surfaceMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshBasicMaterial({ color: 0xbff3ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, fog: false }),
  );
  surfaceMesh.rotation.x = -Math.PI / 2;
  surfaceMesh.position.y = surface;
  group.add(surfaceMesh);

  // Frame: twelve dark beams and a slab to stand on. Glass is only hinted at by the frame.
  const frameMaterial = new THREE.MeshLambertMaterial({ color: 0x20242d, fog: false });
  const beam = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameMaterial);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  const T = 0.7;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) beam(T, H + T, T, sx * (W / 2 + T / 2), H / 2, sz * (D / 2 + T / 2));
    for (const y of [-T / 2, H + T / 2]) beam(T, T, D + 2 * T, sx * (W / 2 + T / 2), y, 0);
  }
  for (const sz of [-1, 1]) {
    for (const y of [-T / 2, H + T / 2]) beam(W + 2 * T, T, T, 0, y, sz * (D / 2 + T / 2));
  }
  beam(W + 2 * T, T, D + 2 * T, 0, -T / 2, 0);
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(W + 14, 1.2, D + 12),
    new THREE.MeshLambertMaterial({ color: 0x3b2a22, fog: false }),
  );
  table.position.y = -T - 0.6;
  group.add(table);

  // Light shafts: a stepped gradient, so even the sunlight comes in blocks.
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('No 2D canvas for the light shaft texture');
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const across = 1 - Math.abs(x - 3.5) / 4;
      context.fillStyle = `rgba(255,255,255,${(across * (1 - y / 8) ** 1.5).toFixed(3)})`;
      context.fillRect(x, y, 1, 1);
    }
  }
  const shaft = new THREE.CanvasTexture(canvas);
  shaft.magFilter = THREE.NearestFilter;
  shaft.minFilter = THREE.NearestFilter;
  const rays: THREE.Mesh[] = [];
  const rayCount = Math.max(3, Math.round(W / 7));
  for (let r = 0; r < rayCount; r++) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5 + rnd() * 3, surface),
      new THREE.MeshBasicMaterial({ map: shaft, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    mesh.position.set(-W / 2 + ((r + 0.5 + (rnd() - 0.5) * 0.6) / rayCount) * W, surface / 2, -D / 2 + 2 + rnd() * (D - 5));
    mesh.rotation.z = 0.22;
    mesh.userData.phase = rnd() * 6.28;
    mesh.userData.x = mesh.position.x;
    rays.push(mesh);
    group.add(mesh);
  }

  const airX = -W * 0.3;
  const airZ = D * 0.2;
  const airStone = new THREE.Vector3(airX, floorAt(airX, airZ) + 0.3, airZ);
  const stone = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 1), new THREE.MeshLambertMaterial({ color: 0x39424f }));
  stone.position.copy(airStone).setY(airStone.y - 0.1);
  group.add(stone);

  return {
    group, W, H, D, surface, floorAt, obstacles,
    chest: { lid: lidMesh, glow, position: chestPos.clone().setY(chestPos.y + 0.9), radius: 2 },
    airStone, backdrop, rays,
    update(time: number): void {
      swayKelp(time);
      for (const ray of rays) {
        ray.position.x = (ray.userData.x as number) + Math.sin(time * 0.25 + (ray.userData.phase as number)) * 1.2;
      }
    },
  };
}
