import { getElevation, isInRiver, WORLD_HALF } from './world.js';

export const BUILDING_DEFS = {
  campfire: {
    era: 1,
    maxCount: 2,
    radius: 1.6,
    cost: { wood: 10, stone: 4 },
    buildWork: 10,
    requiresTech: null,
  },
  shelter: {
    era: 1,
    maxCount: 4,
    radius: 2.2,
    cost: { wood: 14, stone: 4 },
    buildWork: 14,
    requiresTech: null,
  },
  farm: {
    era: 2,
    maxCount: 4,
    radius: 3.1,
    cost: { wood: 12, stone: 4 },
    buildWork: 16,
    requiresTech: 'agriculture',
  },
  granary: {
    era: 2,
    maxCount: 2,
    radius: 2.3,
    cost: { wood: 18, stone: 10 },
    buildWork: 20,
    requiresTech: 'granary_storage',
  },
  house: {
    era: 2,
    maxCount: 5,
    radius: 2.3,
    cost: { wood: 22, stone: 8 },
    buildWork: 22,
    requiresTech: 'timber_carpentry',
  },
  road: {
    era: 3,
    maxCount: 2,
    radius: 2.6,
    cost: { stone: 14, wood: 4 },
    buildWork: 14,
    requiresTech: 'masonry_roads',
  },
  workshop: {
    era: 3,
    maxCount: 2,
    radius: 2.5,
    cost: { wood: 20, stone: 16 },
    buildWork: 24,
    requiresTech: 'masonry_roads',
  },
  plaza: {
    era: 3,
    maxCount: 1,
    radius: 3.8,
    cost: { stone: 24, wood: 10 },
    buildWork: 26,
    requiresTech: 'civic_council',
  },
  library: {
    era: 3,
    maxCount: 1,
    radius: 3.0,
    cost: { wood: 22, stone: 24 },
    buildWork: 30,
    requiresTech: 'writing_system',
  },
  mill: {
    era: 4,
    maxCount: 2,
    radius: 2.7,
    cost: { wood: 26, stone: 20, ore: 8 },
    buildWork: 32,
    requiresTech: 'water_wind_power',
  },
  observatory: {
    era: 4,
    maxCount: 1,
    radius: 3.2,
    cost: { stone: 30, wood: 18, ore: 14 },
    buildWork: 36,
    requiresTech: 'scientific_method',
  },
  power_station: {
    era: 5,
    maxCount: 1,
    radius: 3.1,
    cost: { stone: 28, wood: 16, ore: 20 },
    buildWork: 38,
    requiresTech: 'electric_grid',
  },
  telemetry_tower: {
    era: 5,
    maxCount: 1,
    radius: 2.5,
    cost: { stone: 22, ore: 24, wood: 10 },
    buildWork: 40,
    requiresTech: 'mechanical_computing',
  },
};

export const INITIAL_BLUEPRINT_SLOTS = {
  campfire: [{ x: 4, z: 2 }, { x: 11, z: 12 }],
  shelter: [{ x: 7, z: 6 }, { x: 10, z: 0 }, { x: 2, z: -3 }, { x: 8, z: -6 }],
  farm: [{ x: -3, z: 11 }, { x: 1, z: 15 }, { x: -4, z: -9 }, { x: 3, z: -12 }],
  granary: [{ x: 5, z: 8 }, { x: 13, z: -1 }],
  house: [{ x: 13, z: 5 }, { x: 16, z: 9 }, { x: 15, z: -5 }, { x: 9, z: 16 }, { x: 19, z: 1 }],
  road: [{ x: 6, z: 4 }, { x: 11, z: 2 }],
  workshop: [{ x: 17, z: -10 }, { x: 20, z: 7 }],
  plaza: [{ x: 8, z: 6 }],
  library: [{ x: 12, z: -9 }],
  mill: [{ x: -2, z: 2 }, { x: 22, z: -3 }],
  observatory: [{ x: 21, z: -14 }],
  power_station: [{ x: 25, z: 4 }],
  telemetry_tower: [{ x: 24, z: -8 }],
};

export function createBuilding(id, type, x, z, seed, preComplete = false) {
  const def = BUILDING_DEFS[type];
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
  const isClear = (x, z) => {
    if (Math.abs(x) > WORLD_HALF - 5 || Math.abs(z) > WORLD_HALF - 5) return false;
    if (isInRiver(x, z, def.radius + 0.6)) return false;
    for (const b of existingBuildings) {
      if (Math.hypot(b.x - x, b.z - z) < b.radius + def.radius + 0.8) return false;
    }
    return true;
  };
  for (const s of slots) {
    if (isClear(s.x, s.z)) return { x: s.x, z: s.z };
  }
  for (let i = 0; i < 40; i += 1) {
    const angle = rng.range(0, Math.PI * 2);
    const dist = rng.range(6, 28);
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
    'shelter',
    'campfire',
    'farm',
    'granary',
    'house',
    'road',
    'workshop',
    'library',
    'plaza',
    'mill',
    'observatory',
    'power_station',
    'telemetry_tower',
  ];

  for (const type of priority) {
    const def = BUILDING_DEFS[type];
    if (def.era > sim.era + 1) continue;
    if (def.requiresTech && !sim.techState[def.requiresTech]?.discovered) continue;
    const existing = counts[type] || 0;
    const target = type === 'shelter'
      ? Math.min(def.maxCount, Math.max(2, Math.ceil(sim.citizens.filter((c) => c.alive).length / 10)))
      : def.maxCount;
    if (existing < target) {
      // Ensure essential first shelter & campfire before extras
      if (type === 'shelter' && existing >= 2 && sim.era < 2) continue;
      if (type === 'campfire' && existing >= 1 && sim.era < 2) continue;
      if (type === 'farm' && existing >= 2 && sim.era < 3) continue;
      if (type === 'house' && existing >= 2 && sim.era < 3) continue;
      return type;
    }
  }
  return null;
}
