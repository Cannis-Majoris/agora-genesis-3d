import {
  getRiverCenterX,
  getRiverHalfWidth,
  getElevation,
  isInRiver,
  clampToWorld,
} from './world.js';
import { getTrafficAt, recordFootTraffic } from './ecology.js';

const STATIC_BRIDGES = [
  {
    id: 'bridge_south',
    kind: 'timber',
    x: getRiverCenterX(2),
    z: 2,
    halfWidth: 1.15,
    span: getRiverHalfWidth(2) + 2.4,
  },
  {
    id: 'bridge_north',
    kind: 'stone',
    x: getRiverCenterX(-12),
    z: -12,
    halfWidth: 1.35,
    span: getRiverHalfWidth(-12) + 2.6,
  },
];

export function getActiveBridges() {
  return STATIC_BRIDGES;
}

export function isOnBridge(sim, x, z) {
  for (let i = 0; i < STATIC_BRIDGES.length; i += 1) {
    const br = STATIC_BRIDGES[i];
    if (Math.abs(z - br.z) <= br.halfWidth + 0.45 && Math.abs(x - br.x) <= br.span) {
      return true;
    }
  }
  return false;
}

export function computeSteeredStep(sim, c, dt) {
  const goalX = c.targetX;
  const goalZ = c.targetZ;

  // 1. Bridge-aware waypoint if target is across the river
  let steerX = goalX;
  let steerZ = goalZ;
  const mySide = c.x - getRiverCenterX(c.z);
  const goalSide = goalX - getRiverCenterX(goalZ);
  // Latch the crossing until the far abutment. Switching back to a
  // diagonal goal mid-span used to trap travellers against the riverbank.
  if (!c.crossing && Math.sign(mySide) !== Math.sign(goalSide)) {
    let bridge = STATIC_BRIDGES[0];
    let bestCost = Math.hypot(c.x - bridge.x, c.z - bridge.z) + Math.hypot(goalX - bridge.x, goalZ - bridge.z);
    for (let i = 1; i < STATIC_BRIDGES.length; i += 1) {
      const cand = STATIC_BRIDGES[i];
      const cost = Math.hypot(c.x - cand.x, c.z - cand.z) + Math.hypot(goalX - cand.x, goalZ - cand.z);
      if (cost < bestCost) {
        bestCost = cost;
        bridge = cand;
      }
    }
    c.crossing = { ...bridge, side: Math.sign(goalSide) || 1, entered: false };
  }
  const br = c.crossing;
  if (br) {
    const offset = br.side * (br.span - 0.6);
    if ((c.x - br.x) * br.side >= br.span - 1.05) c.crossing = null;
    else {
      if (Math.abs(c.z - br.z) < 0.65 && Math.abs(c.x - br.x) <= br.span + 0.8) br.entered = true;
      steerX = br.x + (br.entered ? offset : -offset);
      steerZ = br.z;
    }
  }

  const dx = steerX - c.x;
  const dz = steerZ - c.z;
  const d = Math.hypot(dx, dz) || 1;
  let dirX = dx / d;
  let dirZ = dz / d;

  // 2. Gentle Reynolds separation from nearby citizens
  let sepX = 0;
  let sepZ = 0;
  const citizens = sim.citizens;
  for (let i = 0; i < citizens.length; i += 1) {
    const o = citizens[i];
    if (!o.alive || o.id === c.id) continue;
    const ox = c.x - o.x;
    const oz = c.z - o.z;
    if (ox >= 1.15 || ox <= -1.15 || oz >= 1.15 || oz <= -1.15) continue;
    const d2 = ox * ox + oz * oz;
    if (d2 > 0.000001 && d2 < 1.3225) {
      const od = Math.sqrt(d2);
      const weight = (1.15 - od) * 0.65;
      sepX += (ox / od) * weight;
      sepZ += (oz / od) * weight;
    }
  }

  // 3. Smooth avoidance around completed buildings (except own targetRef)
  let avoidX = 0;
  let avoidZ = 0;
  const buildings = sim.buildings;
  for (let i = 0; i < buildings.length; i += 1) {
    const b = buildings[i];
    if (b.stage !== 'complete' || b.id === c.targetRef) continue;
    if (b.type === 'avenue' || b.type === 'road' || b.type === 'plaza' || b.type === 'farm' || b.type === 'campfire') continue;
    const clearance = b.radius * 0.88 + 0.55;
    const bx = c.x - b.x;
    const bz = c.z - b.z;
    const bd2 = bx * bx + bz * bz;
    if (bd2 >= clearance * clearance || bd2 <= 0.000001) continue;
    const gx = goalX - b.x;
    const gz = goalZ - b.z;
    const gc = clearance + 0.35;
    if (gx * gx + gz * gz < gc * gc) continue;
    const bd = Math.sqrt(bd2);
    const push = (clearance - bd) * 1.6;
    avoidX += (bx / bd) * push;
    avoidZ += (bz / bd) * push;
  }

  if (!c.crossing?.entered) {
    dirX += sepX * 0.45 + avoidX * 0.75;
    dirZ += sepZ * 0.45 + avoidZ * 0.75;
  } else {
    dirZ = Math.max(-0.75, Math.min(0.75, steerZ - c.z));
  }
  const dirLen = Math.hypot(dirX, dirZ) || 1;
  dirX /= dirLen;
  dirZ /= dirLen;

  // 4. Speed modifiers: footpath traffic bonus, slope, weather/season, health/energy
  const baseSpeed = c.currentAction === 'explore_edge' ? 3.85 : c.currentAction === 'warm_by_fire' ? 3.2 : 2.85;
  const trafficBonus = 1.0 + Math.min(0.2, getTrafficAt(sim.world, c.x, c.z) * 0.25);
  const weatherMult = sim.world.weather === 'storm' ? 0.78 : sim.world.season === 'winter' ? 0.86 : 1.0;
  const healthMult = c.health !== undefined ? 0.75 + Math.max(0, Math.min(1, c.health / 100)) * 0.25 : 1.0;

  const distToGoal = Math.hypot(goalX - c.x, goalZ - c.z);
  const desiredSpeed = baseSpeed * trafficBonus * weatherMult * healthMult;
  const stepLen = Math.min(d, distToGoal, desiredSpeed * dt);

  let nx = c.x + dirX * stepLen;
  let nz = c.z + dirZ * stepLen;
  let groundY;

  // Terrain slope damping
  if (stepLen > 0.001) {
    const curY = getElevation(c.x, c.z, sim.seed);
    const nextY = getElevation(nx, nz, sim.seed);
    const slope = Math.abs(nextY - curY) / Math.max(0.05, stepLen);
    if (slope > 0.35) {
      const slopeMult = Math.max(0.65, 1.0 - (slope - 0.35) * 0.45);
      nx = c.x + dirX * stepLen * slopeMult;
      nz = c.z + dirZ * stepLen * slopeMult;
    } else {
      groundY = nextY;
    }
  }

  // Never walk into river water off-bridge (even along diagonal river curves)
  if (isInRiver(nx, nz, 0.05) && !isOnBridge(sim, nx, nz)) {
    groundY = undefined;
    const cx = getRiverCenterX(nz);
    const hw = getRiverHalfWidth(nz);
    const side = (c.x - getRiverCenterX(c.z)) >= 0 ? 1 : -1;
    nx = cx + side * (hw + 0.22);
    let nearest = STATIC_BRIDGES[0];
    let nearestD = Math.hypot(c.x - nearest.x, c.z - nearest.z);
    for (let i = 1; i < STATIC_BRIDGES.length; i += 1) {
      const cand = STATIC_BRIDGES[i];
      const cd = Math.hypot(c.x - cand.x, c.z - cand.z);
      if (cd < nearestD) {
        nearestD = cd;
        nearest = cand;
      }
    }
    if (Math.abs(nz - nearest.z) > 0.3) {
      nz = c.z + Math.sign(nearest.z - c.z) * Math.min(Math.abs(nearest.z - c.z), stepLen * 0.9);
      const cx2 = getRiverCenterX(nz);
      const hw2 = getRiverHalfWidth(nz);
      nx = cx2 + side * (hw2 + 0.22);
    }
  }

  if (c.crossing?.entered) {
    const clampedNz = br.z + Math.max(-0.55, Math.min(0.55, nz - br.z));
    if (clampedNz !== nz) {
      nz = clampedNz;
      groundY = undefined;
    }
  }
  const clamped = clampToWorld(nx, nz, 1.5);
  if (clamped.x !== nx || clamped.z !== nz) groundY = undefined;
  const vx = (clamped.x - c.x) / Math.max(0.01, dt);
  const vz = (clamped.z - c.z) / Math.max(0.01, dt);
  const actualStep = Math.hypot(clamped.x - c.x, clamped.z - c.z);

  // Record footpath traffic
  recordFootTraffic(sim.world, clamped.x, clamped.z, 0.045);

  return {
    nx: clamped.x,
    nz: clamped.z,
    vx,
    vz,
    stepLen: actualStep,
    speedActual: actualStep / Math.max(0.01, dt),
    groundY,
  };
}

export function walkingHeight(sim, x, z, precomputedGround) {
  const ground = precomputedGround !== undefined ? precomputedGround : getElevation(x, z, sim.seed);
  if (Math.abs(z - 2) > 1.15 && Math.abs(z + 12) > 1.35) return ground;
  for (let i = 0; i < STATIC_BRIDGES.length; i += 1) {
    const br = STATIC_BRIDGES[i];
    const stone = br.kind === 'stone';
    const dx = Math.abs(x - br.x);
    const span = stone ? 7.4 : 6.8;
    if (Math.abs(z - br.z) > br.halfWidth || dx > span / 2 + 0.35) continue;
    const arch = Math.cos(Math.min(0.5, dx / span) * Math.PI);
    return Math.max(ground, stone ? 0.8 + 0.72 * arch : 0.67 + 0.55 * arch);
  }
  return ground;
}
