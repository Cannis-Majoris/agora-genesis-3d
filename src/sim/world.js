import { fbm2D } from './rng.js';
import {
  createSpatialGrids,
  createInitialWildlife,
  computeClimate,
} from './ecology.js';

export const WORLD_HALF = 42;
export const WORLD_SIZE = WORLD_HALF * 2;
export const WATER_LEVEL = 0.05;
export const TICK_DT = 0.25;
export const SOLAR_PERIOD = 40;
export const DAYS_PER_YEAR = 12;
export const GRID_QUANTUM = 0.5;

export function getRiverCenterX(z) {
  return Math.sin(z * 0.085) * 8.5 + Math.cos(z * 0.032) * 3.0 - 11.0;
}

export function getRiverHalfWidth(z) {
  return 2.6 + Math.sin(z * 0.14) * 0.45;
}

export function isInRiver(x, z, margin = 0) {
  const cx = getRiverCenterX(z);
  const hw = getRiverHalfWidth(z) + margin;
  return Math.abs(x - cx) < hw;
}

export function getElevation(x, z, seed = 101) {
  const rx = getRiverCenterX(z);
  const hw = getRiverHalfWidth(z);
  const distRiver = Math.abs(x - rx);

  const n1 = fbm2D(x * 0.048 + 10, z * 0.048 - 7, seed, 3);
  const n2 = fbm2D(x * 0.12 - 3, z * 0.12 + 12, seed + 53, 2);

  // Subtle hills toward east and north corners, flat fertile valley near center (0..18)
  const distFromVillage = Math.hypot(x - 4, z - 2);
  const valleyFlatten = Math.min(1, Math.max(0, (distFromVillage - 9) / 14));
  const ridge = Math.max(0, (x - 16) * 0.085) + Math.max(0, (-z - 18) * 0.07);

  let h = 0.55 + (n1 - 0.38) * 2.2 * (0.3 + 0.7 * valleyFlatten) + (n2 - 0.5) * 0.35 + ridge;

  // River bed carving
  if (distRiver < hw + 3.2) {
    const t = Math.max(0, Math.min(1, (distRiver - hw * 0.55) / (hw * 0.45 + 3.2)));
    const smooth = t * t * (3 - 2 * t);
    const bed = -0.58;
    h = bed + (h - bed) * smooth;
  }

  // Slight crisp architectural rim at world boundary
  const edgeDist = WORLD_HALF - Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist < 2.2) {
    h = Math.max(h, 0.35 + (2.2 - edgeDist) * 0.08);
  }

  return h;
}

export function getBiome(x, z, seed = 101) {
  if (isInRiver(x, z, 0.2)) return 'water';
  const h = getElevation(x, z, seed);
  if (Math.abs(x) >= WORLD_HALF - 2.6 || Math.abs(z) >= WORLD_HALF - 2.6) return 'edge';
  if (h > 2.25) return 'rock';
  if (isInRiver(x, z, 4.5)) return 'fertile';
  return 'plain';
}

export function clampToWorld(x, z, pad = 1.4) {
  const limit = WORLD_HALF - pad;
  return {
    x: Math.max(-limit, Math.min(limit, x)),
    z: Math.max(-limit, Math.min(limit, z)),
  };
}

export function createInitialResources(rng, seed = 101) {
  const resources = [];
  let nextId = 1;

  const tryAdd = (type, minX, maxX, minZ, maxZ, amount, maxAmount, filterFn) => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const x = rng.range(minX, maxX);
      const z = rng.range(minZ, maxZ);
      if (isInRiver(x, z, 2.0)) continue;
      if (Math.hypot(x - 4, z - 2) < 5.5) continue;
      if (filterFn && !filterFn(x, z)) continue;
      let tooClose = false;
      for (let i = 0; i < resources.length; i += 1) {
        if (Math.hypot(resources[i].x - x, resources[i].z - z) < 2.0) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      resources.push({
        id: `res_${nextId++}`,
        type,
        x: Math.round(x * 2) / 2,
        z: Math.round(z * 2) / 2,
        y: getElevation(x, z, seed),
        amount,
        maxAmount,
        observerSpawned: false,
        spawnTick: 0,
      });
      return true;
    }
    return false;
  };

  // Forests (wood)
  for (let i = 0; i < 68; i += 1) {
    tryAdd('wood', -38, 36, -37, 37, 100, 100, (x, z) => {
      const n = fbm2D(x * 0.09, z * 0.09, seed + 201, 2);
      return n > 0.44;
    });
  }
  // Berry groves & wild food
  for (let i = 0; i < 36; i += 1) {
    tryAdd('food', -28, 28, -28, 28, 85, 85, (x, z) => getElevation(x, z, seed) < 1.8);
  }
  // Stone quarries
  for (let i = 0; i < 24; i += 1) {
    tryAdd('stone', 10, 38, -36, 32, 130, 130, (x, z) => getElevation(x, z, seed) > 0.95);
  }
  // Ore deposits
  for (let i = 0; i < 16; i += 1) {
    tryAdd('ore', 16, 39, -37, 26, 110, 110, (x, z) => getElevation(x, z, seed) > 1.25);
  }

  return resources;
}

export function createWorldState(rng, seed = 101) {
  const { trafficGrid, fertilityGrid } = createSpatialGrids(seed);
  const world = {
    seed,
    dayProgress: 0.28, // Start at warm morning daylight
    day: 1,
    year: 1,
    season: 'spring',
    temperature: 16,
    windAngle: 0.65,
    windSpeed: 0.62,
    windX: 0.5,
    windZ: 0.37,
    solarDeclination: 0,
    biomassRatio: 1,
    weather: 'clear',
    weatherTimer: 95,
    weatherChangedTick: -999,
    ecologyPulse: null,
    trafficGrid,
    fertilityGrid,
    stockpile: {
      wood: 36,
      food: 95,
      stone: 14,
      ore: 0,
    },
    resources: createInitialResources(rng, seed),
    wildlife: createInitialWildlife(rng, seed),
    monoliths: [],
  };
  computeClimate(world, 0);
  return world;
}
