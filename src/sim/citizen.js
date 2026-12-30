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

const SKILL_KEYS = ['ai_science', 'engineering', 'economics', 'law', 'medicine', 'journalism', 'civic_leadership'];
const TRAIT_KEYS = ['curiosity', 'skepticism', 'sociability', 'diligence', 'creativity'];
export const VALUE_KEYS = ['liberty', 'equality', 'truth', 'innovation', 'ecology', 'security', 'empathy', 'autonomy'];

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
  if (c.age < 18) return 'student';
  const s = c.skills || {};
  const t = c.traits || { curiosity: 0.5, creativity: 0.5, sociability: 0.5, diligence: 0.5 };
  const scores = [
    ['ai_researcher', (s.ai_science || 0) * 1.15 + t.curiosity * 16],
    ['engineer', (s.engineering || 0) * 1.12 + t.creativity * 12],
    ['economist', (s.economics || 0) * 1.1 + t.diligence * 11],
    ['jurist', (s.law || 0) * 1.12 + t.diligence * 10],
    ['physician', (s.medicine || 0) * 1.12 + (c.values?.empathy || 0.5) * 14],
    ['journalist', (s.journalism || 0) * 1.1 + t.curiosity * 12],
    ['entrepreneur', (s.economics || 0) * 0.7 + (s.engineering || 0) * 0.5 + t.creativity * 16 + (c.values?.autonomy || 0.5) * 10],
    ['activist', (s.civic_leadership || 0) * 1.15 + t.sociability * 12 + (c.values?.equality || 0.5) * 10],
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
    ['decode_reality', 0.2 + traits.curiosity * 0.6 + traits.skepticism * 0.5],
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

function deriveIdeologyLocal(values, susp = 0) {
  const scores = [
    ['social_democrat', (values.equality || 0.5) * 1.2 + (values.empathy || 0.5) * 0.9],
    ['techno_liberal', (values.innovation || 0.5) * 1.3 + (values.liberty || 0.5) * 0.8],
    ['eco_reformist', (values.ecology || 0.5) * 1.4 + (values.empathy || 0.5) * 0.6],
    ['civic_libertarian', (values.liberty || 0.5) * 1.15 + (values.autonomy || 0.5) * 1.15],
    ['epistemic_vanguard', (values.truth || 0.5) * 1.1 + (susp / 100) * 1.35],
  ];
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][0];
}

export function createBayesianState(traits, parentPrior = null) {
  let prior = 0.02 + traits.curiosity * 0.045 - traits.skepticism * 0.022;
  if (typeof parentPrior === 'number' && Number.isFinite(parentPrior)) {
    prior = prior * 0.6 + parentPrior * 0.4;
  }
  prior = Math.max(0.005, Math.min(0.09, Math.round(prior * 1000) / 1000));
  return {
    prior,
    logOdds: Math.round(Math.log(prior / (1 - prior)) * 1000) / 1000,
    evidenceLog: [],
  };
}

export function computeInfraCap(sim) {
  const buildings = Array.isArray(sim?.buildings) ? sim.buildings : [];
  let nUni = 0;
  let nData = 0;
  for (let i = 0; i < buildings.length; i += 1) {
    const b = buildings[i];
    if (b.stage !== 'complete') continue;
    if (b.type === 'university') nUni += 1;
    else if (b.type === 'datacenter') nData += 1;
  }
  const archive = Array.isArray(sim?.archive) ? sim.archive : [];
  let citedTreatises = 0;
  for (let i = 0; i < archive.length; i += 1) {
    if ((archive[i].citedByCount || 0) > 0) citedTreatises += 1;
  }
  const discoveries = typeof sim?.getDiscoveryCount === 'function' ? sim.getDiscoveryCount() : 0;
  return nUni * 18 + nData * 16 + Math.min(25, citedTreatises * 2.5) + discoveries * 3;
}

export function computeLogisticIq(sim, c, precomputed = null) {
  const base = Number(c?.baseIq) || 132;
  const cogMult = sim?.worldParams?.cognitiveMultiplier ?? 1.55;
  const infraCap = precomputed !== null ? precomputed : computeInfraCap(sim);
  const drive = (base - 100) * (0.55 + (cogMult - 1) * 0.65) + ((c?.evolutionLevel || 1) - 1) * 6 + infraCap * 0.35;
  const ceiling = 225 + Math.min(75, infraCap * 0.85) + Math.max(0, cogMult - 1.5) * 45;
  const raw = 100 + (ceiling - 100) / (1 + Math.exp(-(drive - 44) / 36));
  return Math.max(75, Math.min(340, Math.round(raw)));
}

export function ensureCitizenExtensions(c) {
  if (!c) return c;
  if (typeof c.health !== 'number' || !Number.isFinite(c.health)) c.health = 90;
  if (!c.mood || typeof c.mood !== 'object') {
    c.mood = { valence: 0.25, arousal: 0.42, stress: 0.1, awe: 0 };
  }
  if (!c.values || typeof c.values !== 'object') {
    c.values = {
      liberty: 0.55, equality: 0.55, truth: 0.65, innovation: 0.6,
      ecology: 0.58, security: 0.48, empathy: 0.58, autonomy: 0.68,
    };
  }
  if (typeof c.baseIq !== 'number' || !Number.isFinite(c.baseIq)) c.baseIq = 136;
  if (typeof c.iq !== 'number' || !Number.isFinite(c.iq)) c.iq = computeLogisticIq(null, c);
  if (typeof c.wealth !== 'number' || !Number.isFinite(c.wealth)) c.wealth = 50;
  if (typeof c.inheritedWealth !== 'number' || !Number.isFinite(c.inheritedWealth)) c.inheritedWealth = 0;
  if (typeof c.employed !== 'boolean') c.employed = true;
  if (typeof c.dissent !== 'number' || !Number.isFinite(c.dissent)) c.dissent = 10;
  if (!c.ideology) c.ideology = deriveIdeologyLocal(c.values, c.epistemic?.simulationSuspicion || 0);
  if (c.startupName === undefined) c.startupName = null;
  if (!['diurnal', 'vesperal', 'nocturnal'].includes(c.chronotype)) c.chronotype = 'diurnal';
  if (typeof c.learningXp !== 'number' || !Number.isFinite(c.learningXp)) c.learningXp = 0;
  if (typeof c.evolutionLevel !== 'number' || !Number.isFinite(c.evolutionLevel)) c.evolutionLevel = 1;
  if (typeof c.lastPracticeTick !== 'number' || !Number.isFinite(c.lastPracticeTick)) c.lastPracticeTick = 0;
  if (typeof c.inquiriesRaised !== 'number') c.inquiriesRaised = 0;
  if (typeof c.problemsSolved !== 'number') c.problemsSolved = 0;
  if (typeof c.creationsAuthored !== 'number') c.creationsAuthored = 0;
  if (c.activeQuestionId === undefined) c.activeQuestionId = null;
  if (!c.ambition) c.ambition = AMBITIONS[0];
  if (!Array.isArray(c.memes)) c.memes = [];
  if (c.carriedItem === undefined) c.carriedItem = null;
  if (c.lastDecision === undefined) c.lastDecision = null;
  if (typeof c.experimentsJoined !== 'number') c.experimentsJoined = 0;
  if (typeof c.treatisesAuthored !== 'number') c.treatisesAuthored = 0;
  if (!c.epistemic.bayesian || typeof c.epistemic.bayesian !== 'object') {
    c.epistemic.bayesian = createBayesianState(c.traits || { curiosity: 0.5, skepticism: 0.5 });
  }
  if (typeof c.epistemic.falsePositives !== 'number') c.epistemic.falsePositives = 0;
  if (typeof c.epistemic.verifiedChangepoints !== 'number') c.epistemic.verifiedChangepoints = 0;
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
  year = 2026,
  day = 1,
  tick = 0,
}) {
  const givenName = pickUniqueName(existingCitizens, rng);
  let lineage = rng.pick(LINEAGES);
  const traits = {};
  const values = {};

  if (parents && parents.length === 2) {
    lineage = rng.chance(0.5) ? parents[0].lineage : parents[1].lineage;
    for (const k of TRAIT_KEYS) {
      const avg = (parents[0].traits[k] + parents[1].traits[k]) * 0.5;
      traits[k] = clamp01(avg + rng.range(-0.14, 0.14));
    }
    for (const k of VALUE_KEYS) {
      const avg = ((parents[0].values?.[k] ?? 0.5) + (parents[1].values?.[k] ?? 0.5)) * 0.5;
      values[k] = clamp01(Math.round((avg + rng.range(-0.18, 0.18)) * 100) / 100);
    }
  } else {
    for (const k of TRAIT_KEYS) {
      traits[k] = clamp01(rng.range(0.32, 0.94));
    }
    for (const k of VALUE_KEYS) {
      values[k] = clamp01(Math.round(rng.range(0.22, 0.96) * 100) / 100);
    }
  }

  const skills = {};
  for (const k of SKILL_KEYS) {
    if (parents && parents.length === 2) {
      const parentAvg = ((parents[0].skills?.[k] || 15) + (parents[1].skills?.[k] || 15)) * 0.35;
      skills[k] = clamp100(parentAvg * 0.4 + rng.range(6, 18));
    } else {
      skills[k] = clamp100(rng.range(12, 28));
    }
  }

  // Distinct professional specialization for founders
  if (!parents) {
    const spec = SKILL_KEYS[index % SKILL_KEYS.length];
    skills[spec] = clamp100(skills[spec] + rng.range(14, 24));
  }

  const baseIq = parents && parents.length === 2
    ? Math.round(Math.max(115, Math.min(184, ((parents[0].baseIq || 135) + (parents[1].baseIq || 135)) * 0.5 + rng.range(-10, 12))))
    : Math.round(rng.range(118, 168));
  const wealth = parents ? Math.round(rng.range(12, 30)) : Math.round(rng.range(18, 160));

  // ~62% diurnal, ~20% vesperal, ~18% nocturnal for genuine 24/7 intellectual activity
  const chronoRoll = rng.next();
  const chronotype = chronoRoll < 0.62 ? 'diurnal' : chronoRoll < 0.82 ? 'vesperal' : 'nocturnal';
  const learningXp = parents ? 0 : Math.round(rng.range(0, 18) * 10) / 10;

  const age = parents ? 0 : rng.int(22, 48);
  const maxAge = rng.int(78, 102);
  const y = getElevation(x, z, seed);
  const parentPrior = parents && parents.length === 2
    ? ((parents[0].epistemic?.bayesian?.prior || 0.025) + (parents[1].epistemic?.bayesian?.prior || 0.025)) * 0.5
    : null;
  const bayesian = createBayesianState(traits, parentPrior);
  const susp = Math.round(bayesian.prior * 1000) / 10;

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
    vocation: 'ai_researcher',
    ambition: chooseAmbition(traits, rng),
    baseIq,
    iq: computeLogisticIq(null, { baseIq, evolutionLevel: 1 }),
    wealth,
    inheritedWealth: 0,
    employed: true,
    dissent: Math.round(rng.range(4, 22)),
    ideology: deriveIdeologyLocal(values, susp),
    startupName: null,
    chronotype,
    learningXp,
    evolutionLevel: 1,
    lastPracticeTick: tick,
    inquiriesRaised: 0,
    problemsSolved: 0,
    creationsAuthored: 0,
    activeQuestionId: null,
    health: rng.range(86, 100),
    mood: {
      valence: Math.round(rng.range(0.08, 0.42) * 100) / 100,
      arousal: Math.round(rng.range(0.32, 0.62) * 100) / 100,
      stress: Math.round(rng.range(0.08, 0.25) * 100) / 100,
      awe: 0,
    },
    needs: {
      energy: rng.range(68, 96),
      hunger: rng.range(12, 34),
      shelter: rng.range(64, 92),
      social: rng.range(48, 86),
      curiosity: rng.range(48, 92),
    },
    traits,
    values,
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
        ? Math.min(45, Math.round((parents[0].epistemic.worldUnderstanding + parents[1].epistemic.worldUnderstanding) * 0.35))
        : rng.int(16, 32),
      anomalyCount: 0,
      falsePositives: 0,
      verifiedChangepoints: 0,
      simulationSuspicion: susp,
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
  if (!citizen.skills) return;
  if (!(skill in citizen.skills)) {
    citizen.skills[skill] = 10;
  }
  const ageBoost = citizen.age < 28 ? 1.35 : 1.0;
  const iqBoost = 0.85 + Math.max(0, ((citizen.iq || 130) - 100) / 180);
  const traitBoost = 0.8 + (citizen.traits?.diligence || 0.5) * 0.45;
  citizen.skills[skill] = Math.min(100, citizen.skills[skill] + amount * ageBoost * traitBoost * iqBoost);
  citizen.vocation = determineVocation(citizen);
}
