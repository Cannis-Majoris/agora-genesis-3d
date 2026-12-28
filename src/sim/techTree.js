export const ERA_ORDER = [1, 2, 3, 4, 5];

export const TECH_TREE = [
  // Era 1 — Foraging & Fire
  {
    id: 'fire_control',
    era: 1,
    prerequisites: [],
    requiredBuildings: [],
    requiredSkill: 'foraging',
    minSkill: 10,
    difficulty: 0.7,
    unlocksBuildings: ['campfire'],
  },
  {
    id: 'stone_tools',
    era: 1,
    prerequisites: [],
    requiredBuildings: [],
    requiredSkill: 'masonry',
    minSkill: 10,
    difficulty: 0.85,
    unlocksBuildings: ['shelter'],
  },
  {
    id: 'proto_language',
    era: 1,
    prerequisites: ['fire_control'],
    requiredBuildings: ['campfire'],
    requiredSkill: 'rhetoric',
    minSkill: 10,
    difficulty: 0.9,
    unlocksBuildings: [],
  },
  {
    id: 'oral_memory',
    era: 1,
    prerequisites: ['proto_language'],
    requiredBuildings: ['campfire'],
    requiredSkill: 'scholarship',
    minSkill: 12,
    difficulty: 1.0,
    unlocksBuildings: [],
  },

  // Era 2 — Settlement & Agriculture
  {
    id: 'agriculture',
    era: 2,
    prerequisites: ['stone_tools', 'proto_language'],
    requiredBuildings: ['shelter'],
    requiredSkill: 'farming',
    minSkill: 16,
    difficulty: 1.15,
    unlocksBuildings: ['farm'],
  },
  {
    id: 'granary_storage',
    era: 2,
    prerequisites: ['agriculture'],
    requiredBuildings: ['farm'],
    requiredSkill: 'masonry',
    minSkill: 18,
    difficulty: 1.15,
    unlocksBuildings: ['granary'],
  },
  {
    id: 'timber_carpentry',
    era: 2,
    prerequisites: ['stone_tools'],
    requiredBuildings: ['shelter'],
    requiredSkill: 'craft',
    minSkill: 16,
    difficulty: 1.1,
    unlocksBuildings: ['house'],
  },
  {
    id: 'pottery_craft',
    era: 2,
    prerequisites: ['fire_control', 'agriculture'],
    requiredBuildings: ['farm'],
    requiredSkill: 'craft',
    minSkill: 20,
    difficulty: 1.2,
    unlocksBuildings: [],
  },
  {
    id: 'barter_trade',
    era: 2,
    prerequisites: ['oral_memory', 'granary_storage'],
    requiredBuildings: ['granary'],
    requiredSkill: 'rhetoric',
    minSkill: 20,
    difficulty: 1.2,
    unlocksBuildings: [],
  },

  // Era 3 — Polis & Written Knowledge
  {
    id: 'masonry_roads',
    era: 3,
    prerequisites: ['timber_carpentry', 'pottery_craft'],
    requiredBuildings: ['house'],
    requiredSkill: 'masonry',
    minSkill: 26,
    difficulty: 1.35,
    unlocksBuildings: ['road', 'workshop'],
  },
  {
    id: 'writing_system',
    era: 3,
    prerequisites: ['oral_memory', 'barter_trade'],
    requiredBuildings: ['granary'],
    requiredSkill: 'scholarship',
    minSkill: 26,
    difficulty: 1.4,
    unlocksBuildings: ['library'],
  },
  {
    id: 'civic_council',
    era: 3,
    prerequisites: ['barter_trade', 'masonry_roads'],
    requiredBuildings: ['road'],
    requiredSkill: 'rhetoric',
    minSkill: 26,
    difficulty: 1.35,
    unlocksBuildings: ['plaza'],
  },
  {
    id: 'rhetoric_debate',
    era: 3,
    prerequisites: ['writing_system', 'civic_council'],
    requiredBuildings: ['plaza'],
    requiredSkill: 'rhetoric',
    minSkill: 32,
    difficulty: 1.45,
    unlocksBuildings: [],
  },

  // Era 4 — Mechanics & Scientific Method
  {
    id: 'metallurgy',
    era: 4,
    prerequisites: ['masonry_roads'],
    requiredBuildings: ['workshop'],
    requiredSkill: 'engineering',
    minSkill: 24,
    difficulty: 1.55,
    unlocksBuildings: [],
  },
  {
    id: 'water_wind_power',
    era: 4,
    prerequisites: ['metallurgy'],
    requiredBuildings: ['workshop'],
    requiredSkill: 'engineering',
    minSkill: 28,
    difficulty: 1.55,
    unlocksBuildings: ['mill'],
  },
  {
    id: 'printing_archive',
    era: 4,
    prerequisites: ['writing_system', 'metallurgy'],
    requiredBuildings: ['library'],
    requiredSkill: 'scholarship',
    minSkill: 34,
    difficulty: 1.5,
    unlocksBuildings: [],
  },
  {
    id: 'scientific_method',
    era: 4,
    prerequisites: ['rhetoric_debate', 'printing_archive'],
    requiredBuildings: ['library', 'plaza'],
    requiredSkill: 'scholarship',
    minSkill: 38,
    difficulty: 1.65,
    unlocksBuildings: ['observatory'],
  },
  {
    id: 'celestial_optics',
    era: 4,
    prerequisites: ['scientific_method', 'water_wind_power'],
    requiredBuildings: ['observatory'],
    requiredSkill: 'engineering',
    minSkill: 34,
    difficulty: 1.7,
    unlocksBuildings: [],
  },

  // Era 5 — Computation & Meta-Cognition
  {
    id: 'electric_grid',
    era: 5,
    prerequisites: ['water_wind_power', 'metallurgy'],
    requiredBuildings: ['mill'],
    requiredSkill: 'engineering',
    minSkill: 42,
    difficulty: 1.8,
    unlocksBuildings: ['power_station'],
  },
  {
    id: 'mechanical_computing',
    era: 5,
    prerequisites: ['celestial_optics', 'electric_grid'],
    requiredBuildings: ['observatory', 'power_station'],
    requiredSkill: 'engineering',
    minSkill: 48,
    difficulty: 1.9,
    unlocksBuildings: ['telemetry_tower'],
  },
  {
    id: 'info_network',
    era: 5,
    prerequisites: ['mechanical_computing', 'printing_archive'],
    requiredBuildings: ['telemetry_tower'],
    requiredSkill: 'scholarship',
    minSkill: 46,
    difficulty: 1.95,
    unlocksBuildings: [],
  },
  {
    id: 'meta_cognition',
    era: 5,
    prerequisites: ['info_network'],
    requiredBuildings: ['telemetry_tower', 'observatory'],
    requiredSkill: 'scholarship',
    minSkill: 52,
    difficulty: 2.1,
    unlocksBuildings: [],
  },
];

export const TECH_MAP = Object.fromEntries(TECH_TREE.map((item) => [item.id, item]));

export const ERA_GATES = {
  2: { techs: ['fire_control', 'stone_tools', 'proto_language', 'oral_memory'], buildings: ['campfire', 'shelter'] },
  3: { techs: ['agriculture', 'granary_storage', 'timber_carpentry', 'pottery_craft', 'barter_trade'], buildings: ['farm', 'granary', 'house'] },
  4: { techs: ['masonry_roads', 'writing_system', 'civic_council', 'rhetoric_debate'], buildings: ['library', 'plaza', 'workshop'] },
  5: { techs: ['metallurgy', 'water_wind_power', 'printing_archive', 'scientific_method', 'celestial_optics'], buildings: ['mill', 'observatory'] },
};

export function createTechState() {
  const discovered = {};
  for (const tech of TECH_TREE) {
    discovered[tech.id] = {
      discovered: false,
      inventorId: null,
      inventorName: null,
      year: null,
      day: null,
      archived: false,
    };
  }
  return discovered;
}

export function getDiscoverableTechs(sim) {
  const completedTypes = new Set(
    sim.buildings.filter((b) => b.stage === 'complete').map((b) => b.type)
  );
  const ready = [];
  for (const tech of TECH_TREE) {
    const state = sim.techState[tech.id];
    if (state && state.discovered) continue;
    const prereqsOk = tech.prerequisites.every((pid) => sim.techState[pid]?.discovered);
    if (!prereqsOk) continue;
    const buildingsOk = tech.requiredBuildings.every((bt) => completedTypes.has(bt));
    if (!buildingsOk) continue;
    ready.push(tech);
  }
  return ready;
}

export function computeAdoptionRate(sim, techId) {
  const living = sim.citizens.filter((c) => c.alive);
  if (living.length === 0) return 0;
  let count = 0;
  for (const c of living) {
    if (c.knownTechs.includes(techId)) count += 1;
  }
  return Math.round((count / living.length) * 100);
}

export function checkEraAdvancement(sim) {
  const nextEra = sim.era + 1;
  const gate = ERA_GATES[nextEra];
  if (!gate) return false;
  const completedTypes = new Set(
    sim.buildings.filter((b) => b.stage === 'complete').map((b) => b.type)
  );
  const techsOk = gate.techs.every((tid) => sim.techState[tid]?.discovered);
  const buildingsOk = gate.buildings.every((bt) => completedTypes.has(bt));
  if (techsOk && buildingsOk) {
    sim.era = nextEra;
    // Automatically upgrade completed structures' visual tier up to current era
    for (const b of sim.buildings) {
      if (b.stage === 'complete' && b.upgradeTier < nextEra) {
        b.upgradeTier = nextEra;
      }
    }
    return true;
  }
  return false;
}
