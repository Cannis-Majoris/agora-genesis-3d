import {
  WORLD_HALF,
  WORLD_SIZE,
  getElevation,
  getRiverCenterX,
  getRiverHalfWidth,
  isInRiver,
  clampToWorld,
} from './world.js';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const GRID_RES = 24;

const SEASON_TEMP_BASE = {
  spring: 14,
  summer: 24,
  autumn: 12,
  winter: 0,
};

const SEASON_DECLINATION = {
  spring: 0.0,
  summer: 0.25,
  autumn: 0.0,
  winter: -0.25,
};

const SEASON_REGEN = {
  spring: { food: 1.55, wood: 1.35, stone: 1.0, ore: 1.0 },
  summer: { food: 1.35, wood: 1.15, stone: 1.0, ore: 1.0 },
  autumn: { food: 0.85, wood: 0.9, stone: 1.0, ore: 1.0 },
  winter: { food: 0.0, wood: 0.3, stone: 0.85, ore: 0.85 },
};

export function getSeason(day) {
  const d = Math.max(1, Number(day) || 1);
  if (d <= 3) return 'spring';
  if (d <= 6) return 'summer';
  if (d <= 9) return 'autumn';
  return 'winter';
}

export function worldToGridIndex(x, z) {
  const u = Math.max(0, Math.min(0.9999, (x + WORLD_HALF) / WORLD_SIZE));
  const v = Math.max(0, Math.min(0.9999, (z + WORLD_HALF) / WORLD_SIZE));
  const gx = Math.floor(u * GRID_RES);
  const gz = Math.floor(v * GRID_RES);
  return gz * GRID_RES + gx;
}

export function createSpatialGrids(seed = 101) {
  const total = GRID_RES * GRID_RES;
  const trafficGrid = new Array(total).fill(0);
  const fertilityGrid = new Array(total).fill(0.5);

  const cellSize = WORLD_SIZE / GRID_RES;
  for (let gz = 0; gz < GRID_RES; gz += 1) {
    for (let gx = 0; gx < GRID_RES; gx += 1) {
      const wx = -WORLD_HALF + (gx + 0.5) * cellSize;
      const wz = -WORLD_HALF + (gz + 0.5) * cellSize;
      const riverDist = Math.abs(wx - getRiverCenterX(wz));
      const h = getElevation(wx, wz, seed);

      let fert = 0.52;
      if (riverDist < 7.5) {
        fert += Math.max(0, 1 - riverDist / 7.5) * 0.4;
      }
      if (h > 1.8) {
        fert -= Math.min(0.38, (h - 1.8) * 0.32);
      }
      if (isInRiver(wx, wz, 0.1)) {
        fert = 0.1;
      }
      fertilityGrid[gz * GRID_RES + gx] = Math.max(0.08, Math.min(1.0, Math.round(fert * 100) / 100));
    }
  }

  return { trafficGrid, fertilityGrid };
}

export function recordFootTraffic(world, x, z, amount = 0.06) {
  if (!world || !Array.isArray(world.trafficGrid)) return;
  const idx = worldToGridIndex(x, z);
  const cur = world.trafficGrid[idx] || 0;
  world.trafficGrid[idx] = Math.min(1, cur + amount);
}

export function getTrafficAt(world, x, z) {
  if (!world || !Array.isArray(world.trafficGrid)) return 0;
  return world.trafficGrid[worldToGridIndex(x, z)] || 0;
}

export function getFertilityAt(world, x, z) {
  if (!world || !Array.isArray(world.fertilityGrid)) return 0.5;
  return world.fertilityGrid[worldToGridIndex(x, z)] ?? 0.5;
}

export function decayTrafficGrid(world, dt) {
  if (!world || !Array.isArray(world.trafficGrid)) return;
  const factor = Math.max(0, 1 - dt * 0.008);
  for (let i = 0; i < world.trafficGrid.length; i += 1) {
    const val = world.trafficGrid[i] * factor;
    world.trafficGrid[i] = val < 0.002 ? 0 : val;
  }
}

export function computeBiomassRatio(world) {
  const resources = world?.resources;
  if (!Array.isArray(resources) || resources.length === 0) return 1;
  let sum = 0;
  let maxSum = 0;
  for (let i = 0; i < resources.length; i += 1) {
    const r = resources[i];
    sum += Math.max(0, r.amount || 0);
    maxSum += Math.max(1, r.maxAmount || 1);
  }
  return maxSum > 0 ? Math.max(0, Math.min(1, sum / maxSum)) : 1;
}

export function computeClimate(world, tick = 0, warmingAnomaly = 1.32) {
  const latitude = world.latitude ?? 38;
  const season = getSeason(latitude < 0 ? ((world.day + 5) % 12) + 1 : world.day);
  world.season = season;
  world.solarDeclination = SEASON_DECLINATION[season] ?? 0;

  const seasonal = (SEASON_TEMP_BASE[season] ?? 14) - 14;
  const baseTemp = 14 + (38 - Math.abs(latitude)) * 0.39 + seasonal * Math.min(1.3, Math.abs(latitude) / 38);
  const diurnal = Math.sin((world.dayProgress || 0) * Math.PI * 2 - 0.6) * 5.5;
  const weatherOffset = world.weather === 'storm' ? -5.5 : world.weather === 'rain' ? -3.0 : 1.5;
  const pulseOffset = world.ecologyPulse?.kind === 'drought' && world.ecologyPulse.remaining > 0
    ? 5.0
    : world.ecologyPulse?.kind === 'bloom' && world.ecologyPulse.remaining > 0
      ? 2.0
      : 0;
  const warmingOffset = (Number(warmingAnomaly) || 1.32) - 1.32;

  world.temperature = Math.round((baseTemp + diurnal + weatherOffset + pulseOffset + warmingOffset) * 10) / 10;

  const baseWind = world.weather === 'storm'
    ? 2.1
    : world.weather === 'rain'
      ? 1.25
      : season === 'autumn'
        ? 1.15
        : season === 'winter'
          ? 1.05
          : 0.62;
  world.windSpeed = Math.round((baseWind + Math.sin(tick * 0.015) * 0.22) * 100) / 100;
  world.windAngle = ((world.windAngle ?? 0.65) + 0.002) % (Math.PI * 2);
  world.windX = Math.cos(world.windAngle) * world.windSpeed;
  world.windZ = Math.sin(world.windAngle) * world.windSpeed;
  world.biomassRatio = Math.round(computeBiomassRatio(world) * 1000) / 1000;
}

export function createInitialWildlife(rng, seed = 101) {
  const birds = [];
  const flockCenters = [
    { x: -12, z: -14, y: 12.5 },
    { x: 16, z: 14, y: 14.0 },
  ];
  for (let i = 0; i < 16; i += 1) {
    const flockId = i < 8 ? 0 : 1;
    const fc = flockCenters[flockId];
    const angle = rng.range(0, Math.PI * 2);
    birds.push({
      id: `bird_${i + 1}`,
      flockId,
      x: fc.x + rng.range(-5, 5),
      y: fc.y + rng.range(-1.5, 1.5),
      z: fc.z + rng.range(-5, 5),
      vx: Math.cos(angle) * 2.6,
      vy: 0,
      vz: Math.sin(angle) * 2.6,
      wingPhase: rng.range(0, Math.PI * 2),
    });
  }

  const deer = [];
  const herdCenters = [
    { x: -24, z: -18 },
    { x: 24, z: 20 },
  ];
  for (let i = 0; i < 9; i += 1) {
    const herdId = i < 5 ? 0 : 1;
    const hc = herdCenters[herdId];
    let x = hc.x + rng.range(-6, 6);
    let z = hc.z + rng.range(-6, 6);
    if (isInRiver(x, z, 2.5)) x += 8;
    const clamped = clampToWorld(x, z, 4);
    deer.push({
      id: `deer_${i + 1}`,
      herdId,
      x: clamped.x,
      y: getElevation(clamped.x, clamped.z, seed),
      z: clamped.z,
      vx: 0,
      vz: 0,
      heading: rng.range(0, Math.PI * 2),
      state: 'graze',
      timer: rng.range(3, 9),
      targetX: clamped.x,
      targetZ: clamped.z,
    });
  }

  return { birds, deer };
}

export function stepEcology(sim, dt) {
  const world = sim.world;
  if (world.ecologyPulse && world.ecologyPulse.remaining > 0) {
    world.ecologyPulse.remaining = Math.max(0, world.ecologyPulse.remaining - dt);
    if (world.ecologyPulse.remaining <= 0) {
      world.ecologyPulse = null;
    }
  }

  computeClimate(world, sim.tick, sim.society?.warmingAnomaly ?? 1.32);
  decayTrafficGrid(world, dt);

  // Subtle fertility recovery & drought/bloom drift
  if (Array.isArray(world.fertilityGrid) && sim.tick % 8 === 0) {
    const pulse = world.ecologyPulse?.kind;
    const delta = pulse === 'bloom' ? 0.015 : pulse === 'drought' ? -0.012 : world.weather === 'rain' ? 0.004 : 0.001;
    for (let i = 0; i < world.fertilityGrid.length; i += 1) {
      const f = world.fertilityGrid[i];
      if (f > 0.12) {
        world.fertilityGrid[i] = Math.max(0.12, Math.min(1.0, f + delta));
      }
    }
  }
}

export function regenerateResourcesDaily(sim) {
  const world = sim.world;
  const season = world.season || getSeason(world.day);
  const mults = SEASON_REGEN[season] || SEASON_REGEN.spring;
  const pulse = world.ecologyPulse?.kind;
  const pulseMult = pulse === 'bloom' ? 2.2 : pulse === 'drought' ? 0.15 : 1.0;

  for (const r of world.resources) {
    const baseGain = r.type === 'food' ? 8 : r.type === 'wood' ? 5 : 2;
    const fert = r.type === 'food' || r.type === 'wood' ? 0.55 + getFertilityAt(world, r.x, r.z) * 0.75 : 1.0;
    if (pulse === 'drought' && r.type === 'food' && r.amount > 10) {
      r.amount = Math.max(8, r.amount - 5);
      continue;
    }
    if (r.amount < r.maxAmount) {
      const gain = Math.max(0, Math.round(baseGain * (mults[r.type] ?? 1) * fert * pulseMult));
      r.amount = Math.min(r.maxAmount, r.amount + gain);
    }
  }
}

export function stepWildlife(sim, dt) {
  const wl = sim.world.wildlife;
  if (!wl) return;
  const isStorm = sim.world.weather === 'storm';

  // 1. Boids birds
  const birds = wl.birds || [];
  const targetAlt = isStorm ? 8.2 : 12.8;
  const maxSpeed = isStorm ? 3.8 : 3.2;
  for (let i = 0; i < birds.length; i += 1) {
    const b = birds[i];
    let cohX = 0;
    let cohZ = 0;
    let aliX = 0;
    let aliZ = 0;
    let sepX = 0;
    let sepZ = 0;
    let neighbors = 0;

    for (let j = 0; j < birds.length; j += 1) {
      if (i === j) continue;
      const o = birds[j];
      if (o.flockId !== b.flockId) continue;
      const dx = o.x - b.x;
      const dz = o.z - b.z;
      const d = Math.hypot(dx, dz);
      if (d < 11) {
        cohX += o.x;
        cohZ += o.z;
        aliX += o.vx;
        aliZ += o.vz;
        neighbors += 1;
        if (d < 2.2 && d > 0.001) {
          sepX -= dx / d;
          sepZ -= dz / d;
        }
      }
    }

    let ax = 0;
    let az = 0;
    if (neighbors > 0) {
      ax += (cohX / neighbors - b.x) * 0.25 + (aliX / neighbors - b.vx) * 0.45 + sepX * 1.4;
      az += (cohZ / neighbors - b.z) * 0.25 + (aliZ / neighbors - b.vz) * 0.45 + sepZ * 1.4;
    }

    // Gentle orbital pull toward valley perimeter
    const orbitAngle = sim.simTime * 0.04 + b.flockId * Math.PI;
    const goalX = Math.cos(orbitAngle) * 18;
    const goalZ = Math.sin(orbitAngle) * 18;
    ax += (goalX - b.x) * 0.08 + (sim.world.windX || 0) * 0.14;
    az += (goalZ - b.z) * 0.08 + (sim.world.windZ || 0) * 0.14;

    if (Math.abs(b.x) > WORLD_HALF - 5) ax -= Math.sign(b.x) * 3.0;
    if (Math.abs(b.z) > WORLD_HALF - 5) az -= Math.sign(b.z) * 3.0;

    b.vx += ax * dt;
    b.vz += az * dt;
    const spd = Math.hypot(b.vx, b.vz);
    if (spd > maxSpeed) {
      b.vx = (b.vx / spd) * maxSpeed;
      b.vz = (b.vz / spd) * maxSpeed;
    } else if (spd < 1.2) {
      const s = spd > 0.001 ? 1.2 / spd : 1.2;
      b.vx = spd > 0.001 ? b.vx * s : 1.2;
      b.vz = spd > 0.001 ? b.vz * s : 0;
    }

    b.x += b.vx * dt;
    b.z += b.vz * dt;
    const altGoal = targetAlt + Math.sin(sim.simTime * 0.4 + i) * 1.6;
    b.vy = (altGoal - b.y) * 0.9;
    b.y += b.vy * dt;
    b.wingPhase += dt * (isStorm ? 14 : 10);
  }

  // 2. Grazing / drinking / fleeing deer herds
  const deer = wl.deer || [];
  const living = sim.citizens.filter((c) => c.alive);
  for (let i = 0; i < deer.length; i += 1) {
    const d = deer[i];
    d.timer -= dt;

    // Check closest citizen for flee response
    let closestCit = null;
    let closestDist = 5.5;
    for (let k = 0; k < living.length; k += 1) {
      const c = living[k];
      const distC = Math.hypot(c.x - d.x, c.z - d.z);
      if (distC < closestDist) {
        closestDist = distC;
        closestCit = c;
      }
    }

    if (closestCit) {
      d.state = 'flee';
      d.timer = 2.4;
      const fx = d.x - closestCit.x;
      const fz = d.z - closestCit.z;
      const fl = Math.hypot(fx, fz) || 1;
      const tPos = clampToWorld(d.x + (fx / fl) * 9, d.z + (fz / fl) * 9, 3.2);
      d.targetX = tPos.x;
      d.targetZ = tPos.z;
    } else if (d.timer <= 0) {
      const roll = sim.wildlifeRng.next();
      if (roll < 0.42) {
        d.state = 'graze';
        d.timer = sim.wildlifeRng.range(4, 9);
        d.targetX = d.x;
        d.targetZ = d.z;
      } else if (roll < 0.65) {
        d.state = 'drink';
        d.timer = sim.wildlifeRng.range(5, 8);
        const side = d.x >= getRiverCenterX(d.z) ? 1 : -1;
        const tz = Math.max(-WORLD_HALF + 6, Math.min(WORLD_HALF - 6, d.z + sim.wildlifeRng.range(-8, 8)));
        const bankX = getRiverCenterX(tz) + side * (getRiverHalfWidth(tz) + 1.4);
        d.targetX = bankX;
        d.targetZ = tz;
      } else {
        d.state = 'wander';
        d.timer = sim.wildlifeRng.range(4, 8);
        const peer = deer.find((o) => o.herdId === d.herdId && o.id !== d.id) || d;
        const tPos = clampToWorld(peer.x + sim.wildlifeRng.range(-7, 7), peer.z + sim.wildlifeRng.range(-7, 7), 3.5);
        d.targetX = tPos.x;
        d.targetZ = tPos.z;
      }
    }

    const dx = d.targetX - d.x;
    const dz = d.targetZ - d.z;
    const distT = Math.hypot(dx, dz);
    if (d.state !== 'graze' && distT > 0.6) {
      const spd = d.state === 'flee' ? 4.2 : 1.55;
      const step = Math.min(distT, spd * dt);
      let nx = d.x + (dx / distT) * step;
      let nz = d.z + (dz / distT) * step;
      if (isInRiver(nx, nz, 0.7)) {
        // Stay on dry bank
        d.state = 'graze';
        d.timer = 2.0;
        d.vx = 0;
        d.vz = 0;
      } else {
        const clamped = clampToWorld(nx, nz, 2.5);
        d.vx = (clamped.x - d.x) / Math.max(0.01, dt);
        d.vz = (clamped.z - d.z) / Math.max(0.01, dt);
        d.x = clamped.x;
        d.z = clamped.z;
        d.y = getElevation(d.x, d.z, sim.seed);
        d.heading = Math.atan2(d.vx, d.vz);
      }
    } else {
      d.vx = 0;
      d.vz = 0;
    }
  }
}
