import { getElevation } from './world.js';

const GIVEN_NAMES = [
  'Aline', 'Benoit', 'Camille', 'Darius', 'Elena', 'Fabien', 'Gaia', 'Henri',
  'Iris', 'Jules', 'Klara', 'Léon', 'Maya', 'Nolan', 'Orane', 'Paul',
  'Rhea', 'Soren', 'Théo', 'Vera', 'Yann', 'Zora', 'Ambre', 'Basile',
  'Célia', 'Dorian', 'Elias', 'Flore', 'Gaspard', 'Hélène', 'Inès', 'Jonas',
  'Lina', 'Marius', 'Naomi', 'Oscar', 'Perrine', 'Rémi', 'Solène', 'Tomas',
  'Ulysse', 'Véra', 'Ada', 'Brice', 'Clara', 'Eden', 'Félix', 'Hugo',
  'Jade', 'Kelian', 'Lou', 'Mateo', 'Noé', 'Ophélie', 'Pierre', 'Sacha',
  'Talia', 'Victor', 'Zélie', 'Arthur',
];

const LINEAGES = [
  'Valen', 'Moreau', 'Kerr', 'Delacroix', 'Serrat', 'Lemaire', 'Hald', 'Marceau',
  'Rousseau', 'Borel', 'Vidal', 'Tisserand',
];

const SKILL_KEYS = ['foraging', 'masonry', 'farming', 'craft', 'scholarship', 'engineering', 'rhetoric'];
const TRAIT_KEYS = ['curiosity', 'skepticism', 'sociability', 'diligence', 'creativity'];

export function pickUniqueName(existingCitizens, rng) {
  const used = new Set(existingCitizens.filter((c) => c.alive).map((c) => c.givenName));
  const pool = GIVEN_NAMES.filter((n) => !used.has(n));
  if (pool.length > 0) return rng.pick(pool);
  return `${rng.pick(GIVEN_NAMES)}-${rng.int(2, 99)}`;
}

export function determineVocation(c) {
  if (c.age < 15) return 'youth';
  const s = c.skills;
  const scores = [
    ['scholar', s.scholarship * 1.1 + c.traits.curiosity * 14],
    ['engineer', s.engineering * 1.15 + c.traits.creativity * 12],
    ['orator', s.rhetoric * 1.1 + c.traits.sociability * 14],
    ['builder', s.masonry * 1.05 + c.traits.diligence * 10],
    ['artisan', s.craft * 1.05 + c.traits.creativity * 10],
    ['farmer', s.farming * 1.05 + c.traits.diligence * 8],
    ['forager', s.foraging * 1.0],
  ];
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][0];
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function clamp100(v) {
  return Math.max(0, Math.min(100, v));
}

export function createCitizen({
  id,
  index,
  x,
  z,
  seed,
  rng,
  existingCitizens = [],
  parents = null,
  generation = 1,
  year = 1,
  day = 1,
  tick = 0,
}) {
  const givenName = pickUniqueName(existingCitizens, rng);
  let lineage = rng.pick(LINEAGES);
  const traits = {};

  if (parents && parents.length === 2) {
    lineage = rng.chance(0.5) ? parents[0].lineage : parents[1].lineage;
    for (const k of TRAIT_KEYS) {
      const avg = (parents[0].traits[k] + parents[1].traits[k]) * 0.5;
      traits[k] = clamp01(avg + rng.range(-0.14, 0.14));
    }
  } else {
    for (const k of TRAIT_KEYS) {
      traits[k] = clamp01(rng.range(0.28, 0.92));
    }
  }

  const skills = {};
  for (const k of SKILL_KEYS) {
    if (parents && parents.length === 2) {
      const parentAvg = (parents[0].skills[k] + parents[1].skills[k]) * 0.35;
      skills[k] = clamp100(parentAvg * 0.4 + rng.range(4, 14));
    } else {
      skills[k] = clamp100(rng.range(8, 22));
    }
  }

  // Slight specialization bonus for founders
  if (!parents) {
    const spec = SKILL_KEYS[index % SKILL_KEYS.length];
    skills[spec] = clamp100(skills[spec] + rng.range(8, 16));
  }

  const age = parents ? 0 : rng.int(17, 42);
  const maxAge = rng.int(64, 86);
  const y = getElevation(x, z, seed);

  const citizen = {
    id,
    givenName,
    lineage,
    name: `${givenName} ${lineage}`,
    age,
    ageAccum: 0,
    maxAge,
    generation,
    parentIds: parents ? [parents[0].id, parents[1].id] : [],
    parentNames: parents ? [parents[0].name, parents[1].name] : [],
    alive: true,
    bornYear: year,
    bornDay: day,
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    targetX: x,
    targetZ: z,
    heading: rng.range(0, Math.PI * 2),
    walkPhase: rng.range(0, Math.PI * 2),
    vocation: 'forager',
    needs: {
      energy: rng.range(68, 96),
      hunger: rng.range(12, 34),
      shelter: rng.range(58, 90),
      social: rng.range(48, 86),
      curiosity: rng.range(42, 88),
    },
    traits,
    skills,
    inventory: {
      wood: 0,
      food: 0,
      stone: 0,
      ore: 0,
    },
    knownTechs: [],
    relationships: {},
    memories: [],
    reflection: {
      tick,
      year,
      day,
      key: 'sim.reflectionGrounded',
      params: {},
      rawText: null,
    },
    lastReflectionTick: tick,
    currentAction: 'idle',
    actionTimer: 0,
    targetRef: null,
    planKey: 'sim.planDefault',
    planParams: {},
    coreBeliefKey: 'sim.beliefGrounded',
    coreBeliefRaw: null,
    speech: null, // { text, key, params, kind, expiresTick }
    directChatLog: [],
    epistemic: {
      worldUnderstanding: parents ? Math.min(35, Math.round((parents[0].epistemic.worldUnderstanding + parents[1].epistemic.worldUnderstanding) * 0.25)) : rng.int(6, 16),
      anomalyCount: 0,
      simulationSuspicion: 0,
      faction: 'none',
      witnessedAnomalies: [],
      activeHypothesisKey: null,
      activeHypothesisRaw: null,
      edgeReached: false,
      lastAnomalyTick: -999,
      lastMeasureTick: -999,
    },
    cooldowns: {
      talk: rng.range(2, 8),
      research: rng.range(4, 10),
      debate: rng.range(8, 18),
      edge: rng.range(14, 30),
    },
  };

  citizen.vocation = determineVocation(citizen);
  return citizen;
}

export function addMemory(citizen, entry, maxMemories = 60) {
  citizen.memories.unshift(entry);
  if (citizen.memories.length > maxMemories) {
    citizen.memories.length = maxMemories;
  }
}

export function updateRelationship(a, b, deltaAffinity, deltaTrust, kindHint = null) {
  if (!a || !b || a.id === b.id) return;
  const cur = a.relationships[b.id] || {
    targetId: b.id,
    name: b.name,
    affinity: 0,
    trust: 10,
    interactions: 0,
    kind: 'acquaintance',
  };
  cur.name = b.name;
  cur.affinity = Math.max(-100, Math.min(100, Math.round((cur.affinity + deltaAffinity) * 10) / 10));
  cur.trust = Math.max(0, Math.min(100, Math.round((cur.trust + deltaTrust) * 10) / 10));
  cur.interactions += 1;

  if (kindHint === 'kin') {
    cur.kind = 'kin';
  } else if (cur.kind !== 'kin') {
    if (kindHint === 'mentor') {
      cur.kind = 'mentor';
    } else if (cur.affinity < -25) {
      cur.kind = 'rival';
    } else if (cur.affinity > 35 && cur.trust > 45) {
      cur.kind = 'ally';
    } else if (cur.kind !== 'mentor') {
      cur.kind = 'acquaintance';
    }
  }
  a.relationships[b.id] = cur;
}

export function grantSkill(citizen, skill, amount) {
  if (!(skill in citizen.skills)) return;
  const ageBoost = citizen.age < 26 ? 1.35 : 1.0;
  const traitBoost = 0.8 + citizen.traits.diligence * 0.45;
  citizen.skills[skill] = Math.min(100, citizen.skills[skill] + amount * ageBoost * traitBoost);
  citizen.vocation = determineVocation(citizen);
}
