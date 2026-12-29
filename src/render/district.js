import * as THREE from 'three';
import { getElevation, isInRiver, getRiverCenterX, WATER_LEVEL } from '../sim/world.js';

// Local transit follows the two existing avenues. No use of the simulation RNG.
const DECK = 4.12;
const iron = 0x403f39, stone = 0xd7cfba, brass = 0xc8924f, glass = 0x302f2b;
const route = new THREE.Path();
route.moveTo(11, 2.6);
route.lineTo(11, 5.7);
route.absarc(8.5, 5.7, 2.5, 0, Math.PI / 2);
route.lineTo(3.5, 8.2);
route.absarc(3.5, 5.7, 2.5, Math.PI / 2, Math.PI);
route.lineTo(1, -0.5);
route.absarc(3.5, -0.5, 2.5, Math.PI, 1.5 * Math.PI);
route.lineTo(8.5, -3);
route.absarc(8.5, -0.5, 2.5, 1.5 * Math.PI, 2 * Math.PI);
route.lineTo(11, 2.6);

// Cache the arc-length lookup. The two stations lie at 0 and 1/2.
const samples = Array.from({ length: 512 }, (_, i) => route.getPoint(i / 512));
function point(t) {
  const u = ((t % 1 + 1) % 1) * samples.length;
  const i = Math.floor(u);
  return samples[i].clone().lerp(samples[(i + 1) % samples.length], u - i);
}

export function trainPose(clock) {
  const phase = clock / 10;
  const u = Math.max(0, ((phase % 1) - 0.16) / 0.84);
  // Cubic easing gives zero velocity at both ends of each run.
  const t = (Math.floor(phase) + u * u * (3 - 2 * u)) / 2;
  const p = point(t);
  const tangent = point(t + 0.006).sub(point(t - 0.006));
  return { x: p.x, z: p.y, yaw: Math.atan2(tangent.x, tangent.y) };
}

// Batch by finish instead of allocating one draw call per tile, rail or window.
function batch(parent, material, geometry = new THREE.BoxGeometry()) {
  const parts = [];
  const temp = new THREE.Object3D();
  function add(x, y, z, width, height, depth, color, yaw = 0) {
    temp.position.set(x, y, z);
    temp.scale.set(width, height, depth);
    temp.rotation.y = yaw;
    temp.updateMatrix();
    parts.push([temp.matrix.clone(), new THREE.Color(color)]);
  }
  add.finish = () => {
    const mesh = new THREE.InstancedMesh(geometry, material, parts.length);
    parts.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.receiveShadow = mesh.castShadow = !material.isMeshBasicMaterial;
    parent.add(mesh);
    parts.length = 0;
  };
  return add;
}

function transit(box, light, ground) {
  for (let i = 0; i < 144; i++) {
    const a = point(i / 144), b = point((i + 1) / 144);
    const yaw = Math.atan2(b.x - a.x, b.y - a.y);
    const x = (a.x + b.x) / 2, z = (a.y + b.y) / 2;
    const length = a.distanceTo(b);
    box(x, DECK, z, 0.42, 0.17, length + 0.03, stone, yaw);
    box(x, DECK + 0.1, z, 0.24, 0.06, length + 0.02, iron, yaw);
    if (i % 6 === 0) light(x, DECK - 0.09, z, 0.18, 0.025, 0.12, stone, yaw);
  }
  function pier(x, z) {
    const base = ground(x, z) - 0.08;
    box(x, (base + DECK) / 2, z, 0.22, DECK - base, 0.22, stone);
    box(x, DECK - 0.2, z, 0.4, 0.25, 0.4, iron);
    box(x, base + 0.25, z, 0.38, 0.5, 0.38, iron);
  }
  for (const i of [12, 30, 48, 60, 84, 99, 117, 132]) {
    const p = point(i / 144);
    pier(p.x, p.y);
  }
  for (const side of [-1, 1]) {
    const x = 6 + 5 * side;
    const platform = x + side * 0.91;
    box(platform, DECK + 0.1, 2, 0.97, 0.2, 3.65, stone);
    box(platform - side * 0.38, DECK + 0.21, 2, 0.07, 0.025, 3.6, brass);
    box(platform, DECK + 1.34, 2, 1.15, 0.09, 3.8, iron);
    light(platform, DECK + 1.28, 2, 0.12, 0.04, 3.55, stone);
    for (const z of [0.35, 3.65]) {
      pier(x, z);
      box(x + side * 0.6, DECK - 0.06, z, 1.42, 0.2, 0.22, iron);
      box(platform + side * 0.32, DECK + 0.75, z, 0.085, 1.13, 0.085, brass);
    }
    const lift = platform + side * 0.8;
    const y = ground(lift, 0.65);
    box(lift, (y + DECK + 1.35) / 2, 0.65, 0.72, DECK + 1.55 - y, 0.85, glass);
    for (const s of [-1, 1]) {
      box(lift + s * 0.35, (y + DECK + 1.35) / 2, 1.08, 0.055, DECK + 1.4 - y, 0.06, brass);
    }
    light(lift, y + 1.18, 1.09, 0.62, 0.08, 0.03, stone);
  }
}

function carriage(train, finish, luminous) {
  const body = batch(train, finish), lamp = batch(train, luminous);
  body(0, 0.22, 0, 0.66, 0.24, 2.42, stone);
  body(0, 0.54, 0, 0.65, 0.41, 2.35, glass);
  body(0, 0.78, 0, 0.68, 0.09, 2.44, stone);
  body(0, 0.85, 0, 0.44, 0.09, 1.45, iron);
  for (const s of [-1, 1]) {
    body(s * 0.33, 0.31, 0, 0.025, 0.09, 2.35, 0xb64c26);
    for (let j = -2; j <= 2; j++) {
      body(s * 0.33, 0.54, j * 0.46, 0.035, 0.4, 0.035, stone);
      lamp(s * 0.331, 0.65, j * 0.46 + 0.07, 0.012, 0.04, 0.09, brass);
    }
    lamp(s * 0.22, 0.25, 1.22, 0.15, 0.08, 0.03, 0xfff4da);
    lamp(s * 0.22, 0.25, -1.22, 0.15, 0.08, 0.03, 0xff421a);
  }
  body.finish();
  lamp.finish();
}

function promenades(box, light, crown, ground, pool) {
  // Dressed stone paths follow the terrain between civic entrances.
  const paths = [
    [6,-6.2,6,-1.3], [6,5.3,6,10], [6,10,4,11.8], [6,10,12,10],
    [12,10,12,6], [12,6,15,6], [15,6,19,6], [19,6,19,-3],
    [19,-3,8,-3], [8,-3,6,-3], [19,2,21,2], [16,-3,16,-4.8],
    [6,-3,-2,-3], [-2,-3,-2,-8.6], [13.3,2,19,2], [-2,2,-2,-3],
  ];
  for (const [ax, az, bx, bz] of paths) {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(len / 0.49), yaw = Math.atan2(bx - ax, bz - az);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = ax + t * (bx - ax), z = az + t * (bz - az);
      if (isInRiver(x, z, 0.65)) continue;
      const y = ground(x, z);
      box(x, y - 0.041, z, 1.17, 0.21, len / n - 0.009, i % 3 ? 0xbeb39b : 0xb6ab95, yaw);
      for (const side of [-1, 1]) {
        box(x + side * 0.63 * Math.cos(yaw), y - 0.025, z - side * 0.63 * Math.sin(yaw),
          0.09, 0.21, len / n, 0x766e60, yaw);
      }
    }
  }
  for (const [x,z] of [[4.9,-4.5],[7.1,-4.5],[4.9,7],[7.1,7],[9,9],[13,8],
    [14,-2],[17,-2],[18,1],[18,5],[2,-2],[-1,-5],[0,4],[9,5]]) {
    const y = ground(x,z);
    pool(x,y+0.116,z,3.8,1,3.8,0xffbb60);
    box(x,y+0.78,z,0.055,1.65,0.055,iron);
    box(x,y+1.66,z,0.23,0.055,0.23,iron);
    light(x,y+1.51,z,0.145,0.24,0.145,stone);
    box(x,y+0.1,z,0.18,0.24,0.18,iron);
  }
  for (const [x,z] of [[3,-4.3],[9,-4.3],[14,-4.3],[17.8,-4.3],[4,8.7],[8,8.7],
    [10,8.7],[13.2,7.3],[16,7.3],[17.6,3.8],[3.1,-1.5],[8.9,-1.5]]) {
    const y = ground(x,z);
    box(x,y+0.07,z,0.96,0.26,0.86,stone);
    box(x,y+0.21,z,0.85,0.05,0.75,0x514633);
    box(x,y+0.8,z,0.105,1.2,0.105,0x67452b);
    crown(x,y+1.49,z,0.51,0.68,0.48,0xb6bd85);
    crown(x+0.24,y+1.34,z+0.16,0.39,0.44,0.37,0x859553);
    crown(x-0.21,y+1.26,z-0.14,0.4,0.5,0.42,0x909a64);
  }
  for (const [x,z] of [[4.9,8.4],[7.1,8.4],[10,-4],[15,7],[1,-4],[18,0]]) {
    const y = ground(x,z);
    for (const s of [-1,1]) box(x+s*0.41,y+0.14,z,0.07,0.34,0.39,iron);
    for (let j = 0; j < 3; j++) box(x,y+0.32,z+j*0.13-0.13,1.18,0.055,0.11,0xab7247);
    box(x,y+0.48,z-0.18,1.18,0.32,0.055,0xab7247);
  }
}

export function createDistrict(scene, world) {
  const root = new THREE.Group();
  scene.add(root);
  const finish = new THREE.MeshStandardMaterial({ roughness: 0.77 });
  const luminous = new THREE.MeshBasicMaterial();
  const leaves = new THREE.MeshStandardMaterial();
  const box = batch(root, finish), light = batch(root, luminous);
  const crown = batch(root, leaves, new THREE.IcosahedronGeometry(1, 1));
  const ground = (x,z) => getElevation(x,z,world.seed);
  const rock = batch(root, finish, new THREE.IcosahedronGeometry(1, 0));
  riverbank(rock, box, ground);
  rock.finish();
  transit(box, light, ground);
  // One additive draw for the lamp pools, independent of the shadow-light budget.
  const data = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < 1024; i++) {
    const radius = Math.hypot((i % 32) - 15.5, Math.floor(i / 32) - 15.5);
    data.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - radius / 16) ** 2)], i * 4);
  }
  const falloff = new THREE.DataTexture(data, 32, 32);
  falloff.magFilter = THREE.LinearFilter;
  falloff.needsUpdate = true;
  const wash = new THREE.MeshBasicMaterial({
    map: falloff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pool = batch(root, wash, new THREE.PlaneGeometry().rotateX(-Math.PI / 2));
  promenades(box, light, crown, ground, pool);
  pool.finish();
  box.finish();
  light.finish();
  crown.finish();
  const train = new THREE.Group();
  root.add(train);
  carriage(train, finish, luminous);
  let clock = 0;
  return {
    world, train,
    update(elapsed, daylight, power, wet, foliage) {
      clock += elapsed * (1 - 0.22 * wet) * THREE.MathUtils.smoothstep(power, 0.2, 0.7);
      const pose = trainPose(clock);
      train.position.set(pose.x, DECK + 0.04, pose.z);
      train.rotation.y = pose.yaw;
      wash.opacity = (1 - daylight) * power * (0.54 + wet * 0.26);
      luminous.color.setScalar(0.35 + (1 - daylight) * power * 3);
      finish.roughness = 0.77 - 0.49 * wet;
      leaves.color.copy(foliage).multiplyScalar(2.4);
    },
    dispose() {
      root.removeFromParent();
      root.traverse(obj => {
        if (obj.isInstancedMesh) {
          obj.geometry.dispose();
          obj.dispose();
        }
      });
      falloff.dispose();
      for (const mat of [finish, luminous, leaves, wash]) mat.dispose();
    },
  };
}

// These fittings share the parent's construction stage and picking hierarchy.
export function addFacade(parent, type, material) {
  if (!['apartment', 'exchange', 'media_hub', 'university', 'hospital'].includes(type)) return;
  const box = batch(parent, material);
  if (type === 'apartment') {
    for (let floor = 0; floor < 4; floor++) {
      const y = 0.7 + floor * 0.85;
      for (const side of [-1, 1]) {
        const x = (floor % 2 ? 0.63 : -0.63) * side;
        box(x, y, side * 1.37, 1.52, 0.08, 0.55, stone);
        box(x, y + 0.28, side * 1.62, 1.5, 0.035, 0.035, brass);
        for (let i = -3; i <= 3; i++) {
          box(x + i * 0.24, y + 0.15, side * 1.62, 0.023, 0.26, 0.023, iron);
        }
        box(x + 0.44, y + 0.11, side * 1.48, 0.42, 0.14, 0.18, 0x976045);
        box(x + 0.44, y + 0.24, side * 1.48, 0.45, 0.15, 0.21, 0x608047);
      }
    }
    for (const x of [-1.4,1.4]) box(x,4.35,0,0.055,0.28,2.26,stone);
    for (let i = 0; i < 5; i++) box(-0.2,4.74,i*0.23-0.64,1.62,0.075,0.20,glass);
  } else if (type === 'exchange') {
    for (const side of [-1,1]) {
      for (let i = -2; i <= 2; i++) {
        box(side * 1.13,3.46,i * 0.42 - 0.1,0.08,3.45,0.045,brass);
        box(i * 0.5,3.46,side * 0.99 - 0.1,0.045,3.45,0.08,iron);
      }
      box(side * 1.14,0.82,1.42,0.16,1.15,0.16,brass);
    }
    box(0,1.41,1.53,2.64,0.1,0.62,stone);
    box(0,0.82,1.39,1.5,1.04,0.08,glass);
    box(0,0.82,1.44,0.045,1.04,0.04,brass);
  } else if (type === 'university' || type === 'media_hub') {
    const campus = type === 'university';
    for (const side of [-1,1]) {
      const x = side * (campus ? 2.14 : 1.57);
      for (let i = -4; i <= 4; i++) {
        box(x,1.27,i*0.25,0.12,1.9,0.055, i % 2 ? brass : iron);
      }
      const y = campus ? (side > 0 ? 2.5 : 2.9) : 2.39;
      for (let i = -3; i <= 3; i++) box(side*1.14,y+0.03,i*0.28,0.7,0.08,0.25,glass);
    }
  } else {
    for (const side of [-1,1]) {
      for (const y of [1.05,1.85]) box(side*1.88,y,-0.1,0.055,0.32,2.1,glass);
      box(side*0.6,0.56,1.78,0.055,0.72,0.055,iron);
    }
    box(0,0.57,1.17,0.9,0.68,0.05,glass);
    box(-0.7,2.875,-0.2,0.1,0.02,0.79,stone);
    for (const z of [-0.34,0.34]) box(-0.7,2.875,z-0.2,0.74,0.02,0.1,stone);
  }
  box.finish();
}

function riverbank(rock, box, ground) {
  // Find the visible shoreline of the carved terrain, including on steep banks.
  for (let i = 0; i < 164; i++) {
    const z = -40 + i * 0.49;
    if (Math.abs(z - 2) < 1.35 || Math.abs(z + 12) < 1.35) continue;
    const side = i % 2 ? 1 : -1;
    const cx = getRiverCenterX(z);
    let distance = 1;
    while (distance < 6 && ground(cx + distance * side, z) < WATER_LEVEL) distance += 0.1;
    const x = cx + side * distance;
    const k = 0.5 + 0.5 * Math.sin(i * 37.73);
    rock(x, WATER_LEVEL, z, 0.14 + k * 0.27, 0.09 + 0.19*k, 0.38 + k*0.36, k > 0.5 ? 0x918977 : 0x695f50);
    if (k < 0.6) {
      for (let j = 0; j < 6; j++) {
        const h = 0.24 + 0.21 * Math.cos(j*2.7 + i);
        box(x + side*0.21 + Math.cos(j)*0.12, WATER_LEVEL + h/2, z + j*0.06,
          0.03, h, 0.035, j % 2 ? 0x8c9447 : 0xa59c57);
      }
    }
  }
}
