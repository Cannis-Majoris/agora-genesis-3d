import { getElevation, isInRiver, WORLD_HALF } from './world.js';

export const BUILDING_DEFS = {
  // Contemporary 2026+ Metropolis Buildings
  apartment: {
    era: 1,
    maxCount: 5,
    radius: 2.5,
    cost: { wood: 10, stone: 18, ore: 8 },
    buildWork: 20,
    requiresTech: null,
  },
  parliament: {
    era: 1,
    maxCount: 1,
    radius: 3.4,
    cost: { stone: 28, ore: 14, wood: 10 },
    buildWork: 28,
    requiresTech: null,
  },
  university: {
    era: 1,
    maxCount: 2,
    radius: 3.2,
    cost: { stone: 24, ore: 12, wood: 12 },
    buildWork: 26,
    requiresTech: null,
  },
  hospital: {
    era: 1,
    maxCount: 1,
    radius: 3.0,
    cost: { stone: 22, ore: 16, wood: 10 },
    buildWork: 26,
    requiresTech: null,
  },
  exchange: {
    era: 1,
    maxCount: 1,
    radius: 2.8,
    cost: { stone: 22, ore: 20, wood: 8 },
    buildWork: 26,
    requiresTech: null,
  },
  datacenter: {
    era: 1,
    maxCount: 2,
    radius: 2.9,
    cost: { stone: 20, ore: 26, wood: 6 },
    buildWork: 28,
    requiresTech: null,
  },
  media_hub: {
    era: 1,
    maxCount: 1,
    radius: 2.6,
    cost: { stone: 18, ore: 18, wood: 8 },
    buildWork: 24,
    requiresTech: null,
  },
  solar_grid: {
    era: 1,
    maxCount: 3,
    radius: 2.8,
    cost: { stone: 10, ore: 18, wood: 4 },
    buildWork: 18,
    requiresTech: null,
  },
  avenue: {
    era: 1,
    maxCount: 3,
    radius: 2.4,
    cost: { stone: 12, ore: 4, wood: 2 },
    buildWork: 12,
    requiresTech: null,
  },
  plaza: {
    era: 1,
    maxCount: 1,
    radius: 3.8,
    cost: { stone: 24, wood: 10 },
    buildWork: 26,
    requiresTech: null,
  },
  climate_lab: {
    era: 2,
    maxCount: 1,
    radius: 3.0,
    cost: { stone: 22, ore: 22, wood: 8 },
    buildWork: 28,
    requiresTech: 'carbon_capture',
  },
  fusion_plant: {
    era: 3,
    maxCount: 1,
    radius: 3.3,
    cost: { stone: 30, ore: 30, wood: 8 },
    buildWork: 34,
    requiresTech: 'compact_fusion',
  },
  observatory: {
    era: 4,
    maxCount: 1,
    radius: 3.2,
    cost: { stone: 30, wood: 14, ore: 20 },
    buildWork: 34,
    requiresTech: 'deep_telemetry',
  },
  telemetry_tower: {
    era: 5,
    maxCount: 1,
    radius: 2.5,
    cost: { stone: 22, ore: 26, wood: 8 },
    buildWork: 38,
    requiresTech: 'substrate_verification',
  },

  // Legacy entries kept solely for v1/v2 save backward compatibility
  campfire: { era: 1, maxCount: 0, radius: 1.6, cost: { wood: 10, stone: 4 }, buildWork: 10, requiresTech: null },
  shelter: { era: 1, maxCount: 0, radius: 2.2, cost: { wood: 14, stone: 4 }, buildWork: 14, requiresTech: null },
  farm: { era: 1, maxCount: 0, radius: 3.1, cost: { wood: 12, stone: 4 }, buildWork: 16, requiresTech: null },
  granary: { era: 1, maxCount: 0, radius: 2.3, cost: { wood: 18, stone: 10 }, buildWork: 20, requiresTech: null },
  house: { era: 1, maxCount: 0, radius: 2.3, cost: { wood: 22, stone: 8 }, buildWork: 22, requiresTech: null },
  road: { era: 1, maxCount: 0, radius: 2.6, cost: { stone: 14, wood: 4 }, buildWork: 14, requiresTech: null },
  workshop: { era: 1, maxCount: 0, radius: 2.5, cost: { wood: 20, stone: 16 }, buildWork: 24, requiresTech: null },
  library: { era: 1, maxCount: 0, radius: 3.0, cost: { wood: 22, stone: 24 }, buildWork: 30, requiresTech: null },
  mill: { era: 1, maxCount: 0, radius: 2.7, cost: { wood: 26, stone: 20, ore: 8 }, buildWork: 32, requiresTech: null },
  power_station: { era: 1, maxCount: 0, radius: 3.1, cost: { stone: 28, wood: 16, ore: 20 }, buildWork: 38, requiresTech: null },
};

export const INITIAL_BLUEPRINT_SLOTS = {
  plaza: [{ x: 6, z: 2 }],
  parliament: [{ x: 6, z: -8 }],
  university: [{ x: 16, z: -6 }, { x: 24, z: -12 }],
  hospital: [{ x: -2, z: -10 }],
  exchange: [{ x: 15, z: 4 }],
  datacenter: [{ x: 22, z: 2 }, { x: 26, z: 10 }],
  media_hub: [{ x: 12, z: 12 }],
  solar_grid: [{ x: -24, z: 4 }, { x: -25, z: -6 }, { x: 28, z: -2 }],
  apartment: [{ x: 4, z: 13 }, { x: -20, z: 12 }, { x: -2, z: 18 }, { x: 20, z: 14 }, { x: 12, z: -16 }],
  avenue: [{ x: 1, z: 2 }, { x: 11, z: 2 }, { x: 6, z: -3 }],
  climate_lab: [{ x: -22, z: -15 }],
  fusion_plant: [{ x: 28, z: 16 }],
  observatory: [{ x: 23, z: -19 }],
  telemetry_tower: [{ x: -24, z: 20 }],
};

export function createBuilding(id, type, x, z, seed, preComplete = false) {
  const def = BUILDING_DEFS[type] || BUILDING_DEFS.apartment;
  const req = { ...def.cost };
  const del = {};
  for (const k of Object.keys(req)) {
    del[k] = preComplete ? req[k] : 0;
  }
  return {
    id,
    type,
    x,
    z,
    y: getElevation(x, z, seed),
    eraRequired: def.era,
    radius: def.radius,
    stage: preComplete ? 'complete' : 'blueprint',
    materialsRequired: req,
    materialsDelivered: del,
    buildWork: preComplete ? def.buildWork : 0,
    buildWorkRequired: def.buildWork,
    upgradeTier: preComplete ? def.era : 1,
    createdTick: 0,
    completedTick: preComplete ? 0 : null,
  };
}

export function getTotalMaterialsProgress(b) {
  let reqSum = 0;
  let delSum = 0;
  for (const k of Object.keys(b.materialsRequired)) {
    reqSum += b.materialsRequired[k];
    delSum += Math.min(b.materialsRequired[k], b.materialsDelivered[k] || 0);
  }
  return reqSum > 0 ? delSum / reqSum : 1;
}

export function getBuildingProgress(b) {
  if (b.stage === 'complete') return 1;
  const matRatio = getTotalMaterialsProgress(b);
  const workRatio = b.buildWorkRequired > 0 ? Math.min(1, b.buildWork / b.buildWorkRequired) : 1;
  return Math.max(0, Math.min(0.99, matRatio * 0.45 + workRatio * 0.55));
}

export function findValidPlacement(type, existingBuildings, seed, rng) {
  const slots = INITIAL_BLUEPRINT_SLOTS[type] || [];
  const def = BUILDING_DEFS[type];
  if (!def) return null;
  const isClear = (x, z) => {
    if (Math.abs(x) > WORLD_HALF - 5 || Math.abs(z) > WORLD_HALF - 5) return false;
    if (isInRiver(x, z, def.radius + 0.4)) return false;
    for (const b of existingBuildings) {
      if (Math.hypot(b.x - x, b.z - z) < b.radius + def.radius + 0.6) return false;
    }
    return true;
  };
  for (const s of slots) {
    if (isClear(s.x, s.z)) return { x: s.x, z: s.z };
  }
  for (let i = 0; i < 40; i += 1) {
    const angle = rng.range(0, Math.PI * 2);
    const dist = rng.range(8, 30);
    const x = Math.round((8 + Math.cos(angle) * dist) * 2) / 2;
    const z = Math.round((2 + Math.sin(angle) * dist) * 2) / 2;
    if (isClear(x, z)) return { x, z };
  }
  return null;
}

export function chooseNextBlueprintType(sim) {
  const counts = {};
  for (const b of sim.buildings) {
    counts[b.type] = (counts[b.type] || 0) + 1;
  }
  const activeBlueprints = sim.buildings.filter((b) => b.stage !== 'complete').length;
  if (activeBlueprints >= 3) return null;

  const priority = [
    'apartment',
    'solar_grid',
    'climate_lab',
    'datacenter',
    'university',
    'fusion_plant',
    'observatory',
    'telemetry_tower',
    'avenue',
  ];

  const housingCapActive = Boolean(sim.society?.laws?.housing_cap_law);
  for (const type of priority) {
    const def = BUILDING_DEFS[type];
    if (!def || def.maxCount <= 0) continue;
    if (def.era > sim.era + 1) continue;
    if (def.requiresTech && !sim.techState[def.requiresTech]?.discovered) continue;
    const effectiveMax = type === 'apartment' && housingCapActive
      ? Math.min(3, def.maxCount)
      : def.maxCount;
    const existing = counts[type] || 0;
    if (existing < effectiveMax) {
      if (type === 'apartment' && housingCapActive && sim.rng?.chance(0.45)) {
        continue;
      }
      return type;
    }
  }
  return null;
}
