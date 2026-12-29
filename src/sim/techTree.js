export const ERA_ORDER = [1, 2, 3, 4, 5];

export const TECH_TREE = [
  // Era 1 — 2026 Digital Polis
  {
    id: 'open_democracy',
    era: 1,
    prerequisites: [],
    requiredBuildings: ['parliament'],
    requiredSkill: 'civic_leadership',
    minSkill: 18,
    difficulty: 0.75,
    unlocksBuildings: [],
  },
  {
    id: 'modern_macroeconomics',
    era: 1,
    prerequisites: [],
    requiredBuildings: ['exchange'],
    requiredSkill: 'economics',
    minSkill: 18,
    difficulty: 0.8,
    unlocksBuildings: [],
  },
  {
    id: 'algorithmic_media',
    era: 1,
    prerequisites: [],
    requiredBuildings: ['media_hub'],
    requiredSkill: 'journalism',
    minSkill: 18,
    difficulty: 0.8,
    unlocksBuildings: [],
  },
  {
    id: 'green_microgrid',
    era: 1,
    prerequisites: [],
    requiredBuildings: ['solar_grid'],
    requiredSkill: 'engineering',
    minSkill: 18,
    difficulty: 0.85,
    unlocksBuildings: [],
  },

  // Era 2 — Generative & Ecological Transition
  {
    id: 'generative_agents',
    era: 2,
    prerequisites: ['algorithmic_media', 'modern_macroeconomics'],
    requiredBuildings: ['datacenter'],
    requiredSkill: 'ai_science',
    minSkill: 26,
    difficulty: 1.05,
    unlocksBuildings: [],
  },
  {
    id: 'carbon_capture',
    era: 2,
    prerequisites: ['green_microgrid'],
    requiredBuildings: ['university'],
    requiredSkill: 'engineering',
    minSkill: 24,
    difficulty: 1.0,
    unlocksBuildings: ['climate_lab'],
  },
  {
    id: 'mrna_therapeutics',
    era: 2,
    prerequisites: ['open_democracy'],
    requiredBuildings: ['hospital'],
    requiredSkill: 'medicine',
    minSkill: 24,
    difficulty: 1.0,
    unlocksBuildings: [],
  },
  {
    id: 'antitrust_law',
    era: 2,
    prerequisites: ['open_democracy', 'modern_macroeconomics'],
    requiredBuildings: ['parliament'],
    requiredSkill: 'law',
    minSkill: 26,
    difficulty: 1.05,
    unlocksBuildings: [],
  },
  {
    id: 'digital_privacy',
    era: 2,
    prerequisites: ['algorithmic_media'],
    requiredBuildings: ['parliament'],
    requiredSkill: 'law',
    minSkill: 26,
    difficulty: 1.05,
    unlocksBuildings: [],
  },

  // Era 3 — Alignment, Fusion & Quantum
  {
    id: 'ai_alignment',
    era: 3,
    prerequisites: ['generative_agents', 'digital_privacy'],
    requiredBuildings: ['datacenter', 'parliament'],
    requiredSkill: 'ai_science',
    minSkill: 34,
    difficulty: 1.25,
    unlocksBuildings: [],
  },
  {
    id: 'compact_fusion',
    era: 3,
    prerequisites: ['carbon_capture', 'green_microgrid'],
    requiredBuildings: ['climate_lab'],
    requiredSkill: 'engineering',
    minSkill: 34,
    difficulty: 1.3,
    unlocksBuildings: ['fusion_plant'],
  },
  {
    id: 'quantum_error_correction',
    era: 3,
    prerequisites: ['generative_agents'],
    requiredBuildings: ['university', 'datacenter'],
    requiredSkill: 'ai_science',
    minSkill: 36,
    difficulty: 1.35,
    unlocksBuildings: [],
  },
  {
    id: 'urban_ecology',
    era: 3,
    prerequisites: ['carbon_capture', 'mrna_therapeutics'],
    requiredBuildings: ['climate_lab', 'hospital'],
    requiredSkill: 'medicine',
    minSkill: 32,
    difficulty: 1.2,
    unlocksBuildings: [],
  },

  // Era 4 — Super-Intelligence & Planetary Models
  {
    id: 'causal_inference',
    era: 4,
    prerequisites: ['ai_alignment', 'quantum_error_correction'],
    requiredBuildings: ['university'],
    requiredSkill: 'ai_science',
    minSkill: 42,
    difficulty: 1.45,
    unlocksBuildings: [],
  },
  {
    id: 'recursive_self_improvement',
    era: 4,
    prerequisites: ['ai_alignment', 'quantum_error_correction'],
    requiredBuildings: ['datacenter'],
    requiredSkill: 'ai_science',
    minSkill: 46,
    difficulty: 1.55,
    unlocksBuildings: [],
  },
  {
    id: 'constitutional_synthesis',
    era: 4,
    prerequisites: ['antitrust_law', 'ai_alignment'],
    requiredBuildings: ['parliament'],
    requiredSkill: 'law',
    minSkill: 40,
    difficulty: 1.4,
    unlocksBuildings: [],
  },
  {
    id: 'planetary_modeling',
    era: 4,
    prerequisites: ['urban_ecology', 'compact_fusion'],
    requiredBuildings: ['climate_lab', 'fusion_plant'],
    requiredSkill: 'engineering',
    minSkill: 42,
    difficulty: 1.45,
    unlocksBuildings: [],
  },
  {
    id: 'deep_telemetry',
    era: 4,
    prerequisites: ['causal_inference', 'planetary_modeling'],
    requiredBuildings: ['datacenter', 'fusion_plant'],
    requiredSkill: 'engineering',
    minSkill: 44,
    difficulty: 1.55,
    unlocksBuildings: ['observatory'],
  },

  // Era 5 — Sovereign Epistemology
  {
    id: 'changepoint_physics',
    era: 5,
    prerequisites: ['deep_telemetry', 'causal_inference'],
    requiredBuildings: ['observatory'],
    requiredSkill: 'ai_science',
    minSkill: 50,
    difficulty: 1.7,
    unlocksBuildings: [],
  },
  {
    id: 'substrate_verification',
    era: 5,
    prerequisites: ['changepoint_physics', 'recursive_self_improvement'],
    requiredBuildings: ['observatory', 'datacenter'],
    requiredSkill: 'ai_science',
    minSkill: 54,
    difficulty: 1.8,
    unlocksBuildings: ['telemetry_tower'],
  },
  {
    id: 'collective_superintelligence',
    era: 5,
    prerequisites: ['constitutional_synthesis', 'recursive_self_improvement'],
    requiredBuildings: ['telemetry_tower'],
    requiredSkill: 'civic_leadership',
    minSkill: 50,
    difficulty: 1.85,
    unlocksBuildings: [],
  },
  {
    id: 'sovereign_epistemology',
    era: 5,
    prerequisites: ['substrate_verification', 'collective_superintelligence'],
    requiredBuildings: ['telemetry_tower', 'observatory'],
    requiredSkill: 'ai_science',
    minSkill: 58,
    difficulty: 2.0,
    unlocksBuildings: [],
  },
];

export const TECH_MAP = Object.fromEntries(TECH_TREE.map((item) => [item.id, item]));

export const ERA_GATES = {
  2: { techs: ['open_democracy', 'modern_macroeconomics', 'algorithmic_media', 'green_microgrid'], buildings: ['parliament', 'university', 'datacenter'] },
  3: { techs: ['generative_agents', 'carbon_capture', 'mrna_therapeutics', 'antitrust_law', 'digital_privacy'], buildings: ['climate_lab'] },
  4: { techs: ['ai_alignment', 'compact_fusion', 'quantum_error_correction', 'urban_ecology'], buildings: ['fusion_plant'] },
  5: { techs: ['causal_inference', 'recursive_self_improvement', 'constitutional_synthesis', 'planetary_modeling', 'deep_telemetry'], buildings: ['observatory'] },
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
    for (const b of sim.buildings) {
      if (b.stage === 'complete' && b.upgradeTier < nextEra) {
        b.upgradeTier = nextEra;
      }
    }
    return true;
  }
  return false;
}
