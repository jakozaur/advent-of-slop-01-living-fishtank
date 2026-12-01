// Living fishtank: a voxel aquarium. Tap the water to feed, tap a fish to spook it, tap the chest to open it.
import * as THREE from 'three';
import './style.css';
import { SPECIES, fishGeometry, fishModel, jellyGeometry, type FishModel, type Species } from './fish';
import { buildTank } from './tank';
import { voxelMaterial, water } from './voxel';

function need<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (element === null) throw new Error(`Missing ${selector} in index.html`);
  return element;
}
const app = need<HTMLElement>('#app');
const status = need<HTMLElement>('#status');
const addButton = need<HTMLButtonElement>('#add');
const nightButton = need<HTMLButtonElement>('#night');

const MAX_FISH = 60;
const MAX_BUBBLES = 180;
const MAX_PELLETS = 60;

const aspect0 = window.innerWidth / window.innerHeight;
const [TW, TH, TD] = aspect0 < 0.8 ? [18, 30, 14] : aspect0 < 1.3 ? [28, 24, 16] : [40, 22, 18];

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
app.append(renderer.domElement);

const scene = new THREE.Scene();
const DAY_FOG = new THREE.Color(0x2a8fc4);
const NIGHT_FOG = new THREE.Color(0x06183a);
scene.fog = new THREE.Fog(DAY_FOG.getHex(), 10, 100);
const camera = new THREE.PerspectiveCamera(32, 1, 1, 400);
const hemi = new THREE.HemisphereLight(0xcfefff, 0x1d4266, 1.9);
const sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.position.set(6, 20, 12);
scene.add(hemi, sun);

const tank = buildTank(TW, TH, TD);
scene.add(tank.group);
const material = voxelMaterial();

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

// ---- Camera: sized to frame the tank, dragged to look around, never far enough to see behind it.
const target = new THREE.Vector3(0, TH * 0.47, 0);
const hud = need<HTMLElement>('#hud');
const view = { yaw: 0, pitch: 0.07, distance: 60 };

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  // On a narrow screen the caption sits under the tank instead of over it.
  const below = w < 700 ? hud.offsetHeight : 0;
  view.distance = Math.max(((TH + 5) / 2 / half) * (h / (h - below)), (TW + 3) / 2 / half / camera.aspect) + TD / 2;
  target.y = TH * 0.47 - (below / h) * half * (view.distance - TD / 2);
  const fog = scene.fog as THREE.Fog;
  fog.near = view.distance - TD / 2;
  fog.far = view.distance + TD * 2.4;
}
window.addEventListener('resize', resize);
resize();

function placeCamera(time: number): void {
  const yaw = view.yaw + Math.sin(time * 0.13) * 0.05;
  const cp = Math.cos(view.pitch);
  camera.position.set(
    target.x + view.distance * Math.sin(yaw) * cp,
    target.y + view.distance * Math.sin(view.pitch),
    target.z + view.distance * Math.cos(yaw) * cp,
  );
  camera.lookAt(target);
}

// ---- Bubbles and food pellets: fixed pools drawn as instanced cubes.
const cube = new THREE.BoxGeometry(1, 1, 1);
const bubbleMesh = new THREE.InstancedMesh(
  cube,
  new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.55, depthWrite: false }),
  MAX_BUBBLES,
);
const pelletMesh = new THREE.InstancedMesh(cube, voxelMaterial({ vertexColors: false }), MAX_PELLETS);
bubbleMesh.frustumCulled = false;
pelletMesh.frustumCulled = false;
scene.add(bubbleMesh, pelletMesh);

interface Bubble { alive: boolean; x: number; y: number; z: number; size: number; rise: number; phase: number }
const bubbles: Bubble[] = Array.from({ length: MAX_BUBBLES }, () => ({ alive: false, x: 0, y: 0, z: 0, size: 0, rise: 0, phase: 0 }));
let nextBubble = 0;

function bubble(x: number, y: number, z: number, size = rand(0.1, 0.24)): void {
  const b = bubbles[nextBubble] as Bubble;
  nextBubble = (nextBubble + 1) % MAX_BUBBLES;
  b.alive = true;
  b.x = x;
  b.y = y;
  b.z = z;
  b.size = size;
  b.rise = rand(2.2, 3.6) * (0.6 + size * 2);
  b.phase = rand(0, 6.28);
}

interface Pellet { alive: boolean; pos: THREE.Vector3; resting: number; claimed: Fish | null; index: number }
const PELLET_COLORS = [0xc2542d, 0xe08a2e, 0x7da33a, 0xa8402a];
const pellets: Pellet[] = Array.from({ length: MAX_PELLETS }, (_, index) => ({ alive: false, pos: new THREE.Vector3(), resting: 0, claimed: null, index }));
const tint = new THREE.Color();
pellets.forEach((p) => pelletMesh.setColorAt(p.index, tint.setHex(PELLET_COLORS[p.index % PELLET_COLORS.length] as number)));

function feed(x: number, z: number): void {
  let dropped = 0;
  for (const p of pellets) {
    if (p.alive) continue;
    p.alive = true;
    p.resting = 0;
    p.claimed = null;
    p.pos.set(
      clamp(x + rand(-1.2, 1.2), -TW / 2 + 0.6, TW / 2 - 0.6),
      tank.surface - rand(0, 0.6),
      clamp(z + rand(-1.2, 1.2), -TD / 2 + 0.6, TD / 2 - 0.6),
    );
    if (++dropped === 5) break;
  }
  for (let i = 0; i < 4; i++) bubble(x + rand(-0.8, 0.8), tank.surface - 0.5, z + rand(-0.8, 0.8), 0.1);
}

// ---- Fish.
interface Fish {
  s: Species;
  model: FishModel;
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  speed: number;
  length: number;
  phase: number;
  goal: THREE.Vector3;
  retarget: number;
  hover: number;
  scare: number;
  fear: THREE.Vector3;
  curious: number;
  pellet: Pellet | null;
  look: number;
  size: number;
  puff: number;
}

const fishes: Fish[] = [];
const shadowMesh = new THREE.InstancedMesh(
  new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x0a2440, transparent: true, opacity: 0.3, depthWrite: false }),
  MAX_FISH,
);
shadowMesh.frustumCulled = false;
scene.add(shadowMesh);

const candidate = new THREE.Vector3();

// Picks the emptiest of three random spots. Plain random waypoints would herd everyone into the middle.
function roam(f: Fish, out: THREE.Vector3): void {
  const leader = f.s.schooling ? fishes.find((o) => o.s === f.s) : undefined;
  if (leader !== undefined && leader !== f) {
    out.copy(leader.goal).add(candidate.set(rand(-1.5, 1.5), rand(-1, 1), rand(-1.5, 1.5)));
    return;
  }
  const m = 1.5 + f.length * 0.5;
  let fewest = Infinity;
  for (let tries = 0; tries < 3; tries++) {
    const x = rand(-TW / 2 + m, TW / 2 - m);
    const z = rand(-TD / 2 + m, TD / 2 - m);
    const floor = tank.floorAt(x, z) + 1.5;
    const band = tank.surface - 1 - floor;
    candidate.set(x, floor + band * rand(f.s.depth[0], f.s.depth[1]), z);
    let crowd = 0;
    for (const o of fishes) if (o !== f && (o.s !== f.s || !f.s.schooling) && o.pos.distanceToSquared(candidate) < 49) crowd++;
    if (crowd < fewest) {
      fewest = crowd;
      out.copy(candidate);
    }
  }
}

function addFish(s: Species): void {
  if (fishes.length >= MAX_FISH) throw new Error(`The tank holds at most ${MAX_FISH} fish`);
  const model = fishModel(s, material);
  const f: Fish = {
    s, model,
    pos: new THREE.Vector3(),
    yaw: rand(0, Math.PI * 2),
    pitch: 0,
    speed: 0,
    length: fishGeometry(s).length,
    phase: rand(0, 6.28),
    goal: new THREE.Vector3(),
    retarget: rand(2, 5),
    hover: 0,
    scare: 0,
    fear: new THREE.Vector3(),
    curious: 0,
    pellet: null,
    look: rand(0, 0.3),
    size: rand(0.85, 1.1),
    puff: 0,
  };
  roam(f, f.pos);
  roam(f, f.goal);
  scene.add(model.root);
  fishes.push(f);
}

for (const s of SPECIES) {
  const count = s.schooling && TW < 30 ? Math.round(s.count * 0.7) : s.count;
  for (let i = 0; i < count; i++) addFish(s);
}

const want = new THREE.Vector3();
const delta = new THREE.Vector3();
const mouth = new THREE.Vector3();
const heading = new THREE.Vector3();
const matrix = new THREE.Matrix4();
let fed = 0;

function headingOf(f: Fish, out: THREE.Vector3): THREE.Vector3 {
  const cp = Math.cos(f.pitch);
  return out.set(Math.cos(f.yaw) * cp, Math.sin(f.pitch), -Math.sin(f.yaw) * cp);
}

function steer(f: Fish, dt: number): void {
  const len = f.length * f.size;
  let pace = f.s.cruise;
  let turn = 1.8;

  f.retarget -= dt;
  f.hover -= dt;
  if (f.retarget <= 0 || f.pos.distanceToSquared(f.goal) < 2.5) {
    roam(f, f.goal);
    f.retarget = rand(2.5, 6);
    if (!f.s.schooling && Math.random() < 0.18) f.hover = rand(1, 2.5);
  }
  want.copy(f.goal).sub(f.pos).normalize();
  if (f.hover > 0) pace *= 0.15;

  // Schooling, personal space, and a wide berth for the shark.
  let mates = 0;
  for (const o of fishes) {
    if (o === f) continue;
    delta.copy(o.pos).sub(f.pos);
    const d = delta.length();
    const reach = (len + o.length * o.size) * 0.45;
    if (d < reach && d > 0.001) want.addScaledVector(delta, (-2.2 * (1 - d / reach)) / d);
    if (o.s.name === 'reef shark' && f.s.name !== 'reef shark' && d < 5) want.addScaledVector(delta, (-1.4 * (1 - d / 5)) / d);
    if (f.s.schooling && o.s === f.s && d < len * 5 && mates < 6) {
      mates++;
      want.addScaledVector(delta, 0.11);
      want.addScaledVector(headingOf(o, heading), 0.5);
    }
  }

  for (const rock of tank.obstacles) {
    delta.copy(f.pos).sub(rock.center);
    const d = delta.length();
    const reach = rock.radius + 1.2 + len * 0.4;
    if (d < reach) {
      want.addScaledVector(delta, (2.5 * (1 - d / reach)) / Math.max(d, 0.01));
      want.y += 1.2 * (1 - d / reach);
    }
  }

  // Food: each pellet belongs to one fish, so the tank does not turn into a single swarm.
  f.look -= dt;
  if (f.pellet !== null && (!f.pellet.alive || f.pellet.claimed !== f)) f.pellet = null;
  if (f.pellet === null && f.look <= 0 && f.scare <= 0) {
    f.look = 0.3;
    let best = 20 * 20;
    for (const p of pellets) {
      if (!p.alive || p.claimed !== null) continue;
      const d = p.pos.distanceToSquared(f.pos);
      if (d < best) {
        best = d;
        f.pellet = p;
      }
    }
    if (f.pellet !== null) f.pellet.claimed = f;
  }
  const hungry = f.pellet !== null;
  if (f.pellet !== null) {
    want.multiplyScalar(0.25).addScaledVector(delta.copy(f.pellet.pos).sub(f.pos).normalize(), 3);
    pace = Math.max(pace * 1.8, 1.4);
    turn = 3.2;
    f.hover = 0;
    mouth.copy(f.pos).addScaledVector(headingOf(f, heading), len * 0.35);
    if (mouth.distanceToSquared(f.pellet.pos) < (0.5 + f.s.H * f.s.vox * 0.3) ** 2) {
      f.pellet.alive = false;
      f.pellet = null;
      f.size = Math.min(1.4, f.size + 0.03);
      fed++;
      bubble(mouth.x, mouth.y, mouth.z, 0.09);
    }
  }

  // Walls, floor and surface push back from one body length away.
  const m = Math.max(1.6, len * 0.9);
  const floor = tank.floorAt(f.pos.x, f.pos.z) + (hungry ? 0.3 : 1) + f.s.H * f.s.vox * 0.5;
  const wall = (gap: number): number => (gap < m ? 3.5 * (1 - gap / m) ** 1.5 + (gap < 0 ? 4 : 0) : 0);
  want.x += wall(f.pos.x + TW / 2) - wall(TW / 2 - f.pos.x);
  want.z += wall(f.pos.z + TD / 2) - wall(TD / 2 - f.pos.z);
  want.y += wall(f.pos.y - floor) - wall(tank.surface - 0.6 - f.pos.y);

  if (f.scare > 0) {
    f.scare -= dt;
    delta.copy(f.pos).sub(f.fear);
    delta.y *= 0.4;
    want.addScaledVector(delta.normalize(), 4);
    pace = 2.6 * f.s.shy;
    turn = 5;
    f.hover = 0;
    if (f.scare <= 0 && Math.random() < 0.45) {
      f.curious = rand(2, 4);
      f.goal.copy(f.fear);
      f.retarget = f.curious;
    }
  }
  f.puff += ((f.s.name === 'pufferfish' && (f.scare > 0 || f.curious > 0) ? 1 : 0) - f.puff) * Math.min(1, dt * 5);
  f.curious -= dt;

  // Turn towards where the fish wants to go at a limited rate, then swim straight ahead.
  const wantYaw = Math.atan2(-want.z, want.x);
  let dy = wantYaw - f.yaw;
  dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
  f.yaw += clamp(dy, -turn * dt, turn * dt);
  const wantPitch = clamp(Math.atan2(want.y, Math.hypot(want.x, want.z)), -0.7, 0.7) * (hungry ? 1 : 0.6);
  f.pitch += clamp(wantPitch - f.pitch, -turn * 0.6 * dt, turn * 0.6 * dt);
  const slow = 1 - Math.min(0.6, Math.abs(dy) * 0.35);
  f.speed += (pace * f.length * slow * (1 - f.puff * 0.6) - f.speed) * Math.min(1, dt * 2.5);
  f.pos.addScaledVector(headingOf(f, heading), f.speed * dt);
  f.pos.x = clamp(f.pos.x, -TW / 2 + 0.4, TW / 2 - 0.4);
  f.pos.z = clamp(f.pos.z, -TD / 2 + 0.4, TD / 2 - 0.4);
  f.pos.y = clamp(f.pos.y, tank.floorAt(f.pos.x, f.pos.z) + 0.3, tank.surface - 0.3);

  // Pose: the tail beats faster the faster the fish swims.
  const lengthsPerSecond = f.speed / f.length;
  f.phase += dt * (5 + lengthsPerSecond * 9);
  const beat = 0.2 + Math.min(0.35, lengthsPerSecond * 0.22);
  const scale = f.size * (1 + f.puff * 0.55);
  const root = f.model.root;
  root.position.copy(f.pos);
  root.rotation.set(0, f.yaw, f.pitch);
  root.scale.set(scale, scale * (1 + f.puff * 0.25), scale * (1 + f.puff * 0.5));
  f.model.body.rotation.y = Math.sin(f.phase) * 0.06;
  f.model.tail.rotation.y = Math.sin(f.phase - 1.2) * beat;
  const flap = 0.35 + Math.sin(f.phase * 0.6) * 0.22;
  if (f.s.fin.flat) {
    f.model.finL.rotation.x = 0.25 + Math.sin(f.phase * 0.4) * 0.08;
    f.model.finR.rotation.x = -0.25 - Math.sin(f.phase * 0.4) * 0.08;
  } else {
    f.model.finL.rotation.y = flap;
    f.model.finR.rotation.y = -flap;
  }
}

function spook(from: THREE.Vector3, struck: Fish | null): void {
  for (const f of fishes) {
    const d = f.pos.distanceTo(from);
    if (f !== struck && d > 8) continue;
    f.scare = f === struck ? 1.2 : rand(0.4, 0.9) * (1 - d / 10);
    f.fear.copy(from);
    if (f === struck) f.fear.addScaledVector(headingOf(f, heading), 1.5);
    if (f.pellet !== null) {
      f.pellet.claimed = null;
      f.pellet = null;
    }
  }
  for (let i = 0; i < 5; i++) bubble(from.x + rand(-0.5, 0.5), from.y + rand(-0.3, 0.3), from.z + rand(-0.5, 0.5), 0.1);
}

// ---- Jellyfish: drifting lanterns that glow once the lights go down.
const jellyMaterial = voxelMaterial({ transparent: true, opacity: 0.8, emissive: 0xff7bd8, emissiveIntensity: 0.15 });
const jellyParts = jellyGeometry(0.3);
interface Jelly { root: THREE.Group; dome: THREE.Mesh; arms: THREE.Mesh[]; phase: number; drift: number; home: number }
const jellies: Jelly[] = [];
for (let i = 0; i < 2; i++) {
  const root = new THREE.Group();
  const dome = new THREE.Mesh(jellyParts.dome, jellyMaterial);
  const arms = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => {
    const arm = new THREE.Mesh(jellyParts.tentacle, jellyMaterial);
    arm.position.set((x as number) * 0.36, 0, (z as number) * 0.36);
    root.add(arm);
    return arm;
  });
  root.add(dome);
  root.position.set((i === 0 ? -1 : 1) * TW * rand(0.2, 0.38), TH * rand(0.45, 0.7), rand(-TD * 0.3, TD * 0.1));
  scene.add(root);
  jellies.push({ root, dome, arms, phase: rand(0, 6), drift: rand(0, 6), home: root.position.x });
}

function drift(j: Jelly, dt: number, time: number): void {
  j.phase += dt * 1.7;
  const pulse = Math.sin(j.phase);
  const p = j.root.position;
  const low = tank.floorAt(p.x, p.z) + 5;
  const lift = p.y < low ? 0.5 : p.y > tank.surface - 2.5 ? -0.5 : 0;
  p.y += (Math.max(0, pulse) * 0.75 - 0.24 + lift) * dt;
  p.x = j.home + Math.sin(time * 0.07 + j.drift) * 2.5;
  p.z += Math.cos(time * 0.09 + j.drift) * 0.12 * dt;
  j.dome.scale.set(1 - pulse * 0.1, 1 + pulse * 0.16, 1 - pulse * 0.1);
  j.arms.forEach((arm, i) => {
    arm.rotation.x = Math.sin(j.phase - 1 + i) * 0.22;
    arm.rotation.z = Math.cos(j.phase - 1.4 + i * 2) * 0.22;
  });
}

// ---- Input: a drag looks around, a tap feeds, spooks or opens the chest.
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const feedPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const hit = new THREE.Vector3();
let chestOpen = false;
let press: { x: number; y: number; yaw: number; pitch: number; moved: boolean; at: number } | null = null;
const canvas = renderer.domElement;

canvas.addEventListener('pointerdown', (e) => {
  press = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch, moved: false, at: performance.now() };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (press === null) return;
  const dx = e.clientX - press.x;
  const dy = e.clientY - press.y;
  if (Math.hypot(dx, dy) > 8) press.moved = true;
  if (!press.moved) return;
  view.yaw = clamp(press.yaw - dx * 0.004, -0.6, 0.6);
  view.pitch = clamp(press.pitch + dy * 0.003, -0.04, 0.38);
});
canvas.addEventListener('pointercancel', () => {
  press = null;
});
canvas.addEventListener('pointerup', (e) => {
  const p = press;
  press = null;
  if (p === null || p.moved || performance.now() - p.at > 500) return;
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const ray = raycaster.ray;

  let struck: Fish | null = null;
  let nearest = Infinity;
  for (const f of fishes) {
    const along = delta.copy(f.pos).sub(ray.origin).dot(ray.direction);
    if (along < nearest && ray.distanceSqToPoint(f.pos) < (f.length * f.size * 0.42 + 0.25) ** 2) {
      nearest = along;
      struck = f;
    }
  }
  if (struck !== null) {
    spook(struck.pos, struck);
    return;
  }
  if (ray.distanceSqToPoint(tank.chest.position) < tank.chest.radius ** 2) {
    chestOpen = !chestOpen;
    if (chestOpen) {
      const c = tank.chest.position;
      for (let i = 0; i < 26; i++) bubble(c.x + rand(-1.2, 1.2), c.y + rand(0, 1.5), c.z + rand(-0.8, 0.8));
    }
    return;
  }
  if (ray.intersectPlane(feedPlane, hit) === null) return;
  if (Math.abs(hit.x) > TW / 2 || hit.y < 0 || hit.y > TH) return;
  feed(hit.x, rand(-TD * 0.2, TD * 0.25));
});

let night = false;
let dusk = 0;
nightButton.addEventListener('click', () => {
  night = !night;
  nightButton.textContent = night ? 'Day' : 'Night';
  document.body.classList.toggle('night', night);
});
addButton.addEventListener('click', () => {
  if (fishes.length >= MAX_FISH) return;
  addFish(SPECIES[Math.floor(Math.random() * SPECIES.length)] as Species);
  const f = fishes[fishes.length - 1] as Fish;
  f.pos.set(rand(-TW * 0.3, TW * 0.3), tank.surface - 0.5, rand(-2, 2));
  f.pitch = -0.6;
  for (let i = 0; i < 6; i++) bubble(f.pos.x + rand(-0.5, 0.5), f.pos.y - rand(0, 1), f.pos.z, 0.12);
  addButton.disabled = fishes.length >= MAX_FISH;
});

// ---- Frame loop.
const DAY_PANEL = new THREE.Color(0xffffff);
const NIGHT_PANEL = new THREE.Color(0x1d2c5e);
const clock = new THREE.Clock();
let time = 0;
let airTimer = 0;
let lidAngle = 0;
let shownStatus = '';

function frame(): void {
  const dt = Math.min(clock.getDelta(), 0.05);
  time += dt;
  water.time.value = time;

  dusk += ((night ? 1 : 0) - dusk) * Math.min(1, dt * 1.6);
  hemi.intensity = 1.9 - 1.4 * dusk;
  sun.intensity = 1.7 - 1.4 * dusk;
  (scene.fog as THREE.Fog).color.copy(DAY_FOG).lerp(NIGHT_FOG, dusk);
  for (const m of tank.backdrop) m.color.copy(DAY_PANEL).lerp(NIGHT_PANEL, dusk);
  for (const ray of tank.rays) (ray.material as THREE.MeshBasicMaterial).opacity = 0.16 * (1 - dusk * 0.8);
  water.caustics.value = 0.55 - 0.4 * dusk;
  jellyMaterial.emissiveIntensity = 0.15 + 1.5 * dusk;

  tank.update(time);
  for (const f of fishes) steer(f, dt);
  for (const j of jellies) drift(j, dt, time);

  // Shadows snap to the sand grid: square, like everything else.
  fishes.forEach((f, i) => {
    const x = Math.floor(f.pos.x * 2) / 2 + 0.25;
    const z = Math.floor(f.pos.z * 2) / 2 + 0.25;
    const floor = tank.floorAt(x, z);
    const fade = clamp(1 - (f.pos.y - floor) / 12, 0, 1);
    const size = Math.max(0.5, Math.round(f.length * f.size * fade * 1.4) / 2);
    matrix.makeScale(size, 1, size).setPosition(x + (size % 1 === 0 ? 0.25 : 0), floor + 0.03, z + (size % 1 === 0 ? 0.25 : 0));
    shadowMesh.setMatrixAt(i, matrix);
  });
  shadowMesh.count = fishes.length;
  shadowMesh.instanceMatrix.needsUpdate = true;

  for (const p of pellets) {
    if (p.alive) {
      const floor = tank.floorAt(p.pos.x, p.pos.z) + 0.12;
      if (p.pos.y > floor) {
        p.pos.y = Math.max(floor, p.pos.y - 1.5 * dt);
        p.pos.x += Math.sin(time * 3 + p.index) * 0.3 * dt;
      } else if ((p.resting += dt) > 12) {
        p.alive = false;
      }
    }
    const s = p.alive ? 0.2 : 0;
    matrix.makeScale(s, s, s).setPosition(p.pos);
    pelletMesh.setMatrixAt(p.index, matrix);
  }
  pelletMesh.instanceMatrix.needsUpdate = true;

  airTimer -= dt;
  if (airTimer <= 0) {
    airTimer = rand(0.08, 0.22);
    bubble(tank.airStone.x + rand(-0.3, 0.3), tank.airStone.y, tank.airStone.z + rand(-0.3, 0.3));
    if (chestOpen && Math.random() < 0.5) {
      const c = tank.chest.position;
      bubble(c.x + rand(-1, 1), c.y + 0.6, c.z + rand(-0.6, 0.6), 0.1);
    }
  }
  bubbles.forEach((b, i) => {
    if (b.alive) {
      b.y += b.rise * dt;
      b.x += Math.sin(time * 4 + b.phase) * 0.5 * dt;
      b.z += Math.cos(time * 3 + b.phase) * 0.3 * dt;
      if (b.y > tank.surface) b.alive = false;
    }
    const s = b.alive ? b.size : 0;
    matrix.makeScale(s, s, s).setPosition(b.x, b.y, b.z);
    bubbleMesh.setMatrixAt(i, matrix);
  });
  bubbleMesh.instanceMatrix.needsUpdate = true;

  lidAngle += ((chestOpen ? 1 : 0) - lidAngle) * Math.min(1, dt * 6);
  tank.chest.lid.rotation.x = -lidAngle * 1.15;
  tank.chest.glow.intensity = lidAngle * (6 + 30 * dusk);

  const text = `${fishes.length} fish · ${fed} pellets eaten`;
  if (text !== shownStatus) {
    shownStatus = text;
    status.textContent = text;
  }

  placeCamera(time);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
