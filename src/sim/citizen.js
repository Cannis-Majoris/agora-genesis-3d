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

export const AMBITIONS = [
  'master_craft',
  'found_lineage',
  'chart_cosmos',
  'decode_reality',
  'unite_polis',
  'preserve_archive',
];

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

function chooseAmbition(traits, rng) {
  const weights = [
    ['master_craft', 0.25 + traits.diligence * 0.55 + traits.creativity * 0.35],
    ['found_lineage', 0.25 + traits.sociability * 0.55 + (1 - traits.curiosity) * 0.2],
    ['chart_cosmos', 0.2 + traits.curiosity * 0.65 + traits.creativity * 0.25],
    ['decode_reality', 0.15 + traits.curiosity * 0.55 + traits.skepticism * 0.45],
    ['unite_polis', 0.2 + traits.sociability * 0.65 + traits.diligence * 0.2],
    ['preserve_archive', 0.2 + traits.diligence * 0.4 + traits.curiosity * 0.4],
  ];
  let total = 0;
  for (const [, w] of weights) total += w;
  let roll = rng.next() * total;
  for (const [id, w] of weights) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return AMBITIONS[0];
}

export function createBayesianState(traits, parentPrior = null) {
  let prior = 0.02 + traits.curiosity * 0.04 - traits.skepticism * 0.025;
  if (typeof parentPrior === 'number' && Number.isFinite(parentPrior)) {
    prior = prior * 0.6 + parentPrior * 0.4;
  }
  prior = Math.max(0.005, Math.min(0.08, Math.round(prior * 1000) / 1000));
  return {
    prior,
    logOdds: Math.round(Math.log(prior / (1 - prior)) * 1000) / 1000,
    evidenceLog: [],
  };
}

export function ensureCitizenExtensions(c) {
  if (!c) return c;
  if (typeof c.health !== 'number' || !Number.isFinite(c.health)) c.health = 90;
  if (!c.mood || typeof c.mood !== 'object') {
    c.mood = { valence: 0.25, arousal: 0.42, stress: 0.1, awe: 0 };
  }
  if (!c.ambition) c.ambition = AMBITIONS[0];
  if (!Array.isArray(c.memes)) c.memes = [];
  if (c.carriedItem === undefined) c.carriedItem = null;
  if (c.lastDecision === undefined) c.lastDecision = null;
  if (typeof c.experimentsJoined !== 'number') c.experimentsJoined = 0;
  if (typeof c.treatisesAuthored !== 'number') c.treatisesAuthored = 0;
  if (!c.epistemic.bayesian || typeof c.epistemic.bayesian !== 'object') {
    c.epistemic.bayesian = createBayesianState(c.traits || { curiosity: 0.5, skepticism: 0.5 });
  }
  return c;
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
  const parentPrior = parents && parents.length === 2
    ? ((parents[0].epistemic?.bayesian?.prior || 0.025) + (parents[1].epistemic?.bayesian?.prior || 0.025)) * 0.5
    : null;
  const bayesian = createBayesianState(traits, parentPrior);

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
    ambition: chooseAmbition(traits, rng),
    health: rng.range(84, 100),
    mood: {
      valence: Math.round(rng.range(0.1, 0.45) * 100) / 100,
      arousal: Math.round(rng.range(0.3, 0.6) * 100) / 100,
      stress: Math.round(rng.range(0.05, 0.2) * 100) / 100,
      awe: 0,
    },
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
    carriedItem: null,
    knownTechs: [],
    memes: [],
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
    lastDecision: null,
    currentAction: 'idle',
    actionTimer: 0,
    targetRef: null,
    planKey: 'sim.planDefault',
    planParams: {},
    coreBeliefKey: 'sim.beliefGrounded',
    coreBeliefRaw: null,
    speech: null,
    directChatLog: [],
    experimentsJoined: 0,
    treatisesAuthored: 0,
    epistemic: {
      worldUnderstanding: parents
        ? Math.min(35, Math.round((parents[0].epistemic.worldUnderstanding + parents[1].epistemic.worldUnderstanding) * 0.25))
        : rng.int(6, 16),
      anomalyCount: 0,
      simulationSuspicion: Math.round(bayesian.prior * 1000) / 10,
      faction: 'none',
      witnessedAnomalies: [],
      bayesian,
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

export function addMemory(citizen, entry, maxMemories = 70) {
  const normalized = {
    tags: [],
    valence: 0,
    importance: 0.4,
    ...entry,
  };
  citizen.memories.unshift(normalized);
  if (citizen.memories.length > maxMemories) {
    citizen.memories.length = maxMemories;
  }
}

export function retrieveRelevantMemories(citizen, currentTick, queryTags = [], topK = 4) {
  const mems = citizen?.memories;
  if (!Array.isArray(mems) || mems.length === 0) return [];
  const qSet = new Set(queryTags);
  const scored = mems.map((m) => {
    const recency = Math.exp(-Math.max(0, currentTick - (m.tick || 0)) / 140);
    const imp = Math.max(0, Math.min(1, m.importance ?? 0.4));
    let overlap = 0;
    if (qSet.size > 0 && Array.isArray(m.tags) && m.tags.length > 0) {
      let hits = 0;
      for (const tg of m.tags) {
        if (qSet.has(tg)) hits += 1;
      }
      overlap = hits / qSet.size;
    }
    if (qSet.has(m.type)) {
      overlap = Math.max(overlap, 0.7);
    }
    const score = 0.45 * recency + 0.35 * imp + 0.2 * overlap;
    return { m, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK).map((s) => s.m);
}

export function updateMood(citizen, { dValence = 0, dArousal = 0, dStress = 0, dAwe = 0 } = {}) {
  if (!citizen) return;
  if (!citizen.mood) {
    citizen.mood = { valence: 0.2, arousal: 0.4, stress: 0.1, awe: 0 };
  }
  citizen.mood.valence = Math.max(-1, Math.min(1, Math.round((citizen.mood.valence + dValence) * 100) / 100));
  citizen.mood.arousal = Math.max(0, Math.min(1, Math.round((citizen.mood.arousal + dArousal) * 100) / 100));
  citizen.mood.stress = Math.max(0, Math.min(1, Math.round((citizen.mood.stress + dStress) * 100) / 100));
  citizen.mood.awe = Math.max(0, Math.min(1, Math.round((citizen.mood.awe + dAwe) * 100) / 100));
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
