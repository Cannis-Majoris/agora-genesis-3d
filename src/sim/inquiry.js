import { addMemory, grantSkill, updateMood, computeLogisticIq } from './citizen.js';
import { getDiscoverableTechs } from './techTree.js';
import { composeInquirySpeech } from './discourse.js';

export const INQUIRY_DOMAINS = ['philosophical', 'psychological', 'scientific', 'moral'];
export const EVOLUTION_STAGES = [1, 2, 3, 4, 5];
// Super-linear XP curve so Tier 4 (Systems Thinker) & Tier 5 (Transcendent Mind) require sustained multi-cycle work
export const EVOLUTION_THRESHOLDS = [0, 50, 180, 520, 1400];

const TENSION_KEYS = ['inequality', 'automation', 'climate', 'misinfo', 'surveillance', 'debt'];
const VALUE_AXES = ['autonomy', 'equality', 'truth', 'ecology', 'liberty', 'empathy'];
const INSTITUTION_KEYS = ['parliament', 'university', 'datacenter', 'hospital', 'media_hub', 'exchange'];

function clamp01(v) {
  return Math.max(0, Math.min(1, Math.round(v * 100) / 100));
}

function getLiving(sim) {
  return (sim.citizens || []).filter((c) => c.alive);
}

export function isInquiryResolved(q) {
  return q?.status === 'provisional' || q?.status === 'solved';
}

function sampleMetric(sim, key) {
  const s = sim.society || {};
  switch (key) {
    case 'polarization': return s.polarization ?? 34;
    case 'co2Ppm': return s.co2Ppm ?? 425;
    case 'unrest': return s.unrest ?? 12;
    case 'housingIndex': return s.housingIndex ?? 100;
    case 'gini': return s.gini ?? 0.34;
    case 'gridStability': return s.gridStability ?? 94;
    case 'publicDebt': return s.publicDebt ?? 0;
    default: return s.unrest ?? 12;
  }
}

function detectActiveTension(sim) {
  const s = sim.society || {};
  const candidates = [
    ['climate', Math.max(0, (s.co2Ppm ?? 425) - 410) * 1.2 + (s.warmingAnomaly ?? 1.3) * 18],
    ['inequality', (s.gini ?? 0.34) * 90],
    ['misinfo', (sim.worldParams?.misinfoNoise ?? 22) * 0.9 + (s.polarization ?? 34) * 0.5],
    ['automation', (sim.worldParams?.automationRate ?? 38) * 0.8 + (s.unemployment ?? 6) * 2.2],
    ['surveillance', (sim.worldParams?.surveillanceLevel ?? 28) * 1.05],
    ['debt', (s.publicDebt ?? 0) * 0.35 + (s.fiscalStress ?? 0) * 60],
  ];
  candidates.sort((a, b) => b[1] - a[1]);
  return TENSION_KEYS.includes(candidates[0][0]) ? candidates[0][0] : 'inequality';
}

function detectDominantValue(citizen) {
  const v = citizen?.values || {};
  let best = 'truth';
  let top = -1;
  for (const k of VALUE_AXES) {
    const val = v[k] ?? 0.5;
    if (val > top) {
      top = val;
      best = k;
    }
  }
  return best;
}

export const INQUIRY_CATALOG = [
  // Philosophical (4)
  {
    id: 'free_will_vs_determinism',
    domain: 'philosophical',
    skill: 'civic_leadership',
    creationType: 'theory',
    metricKey: 'unrest',
    regressHigher: true,
    siteTypes: ['plaza', 'university'],
    urgency: (sim) => 45 + (sim.worldParams?.freeWillAutonomy ?? 1.65) * 18 + (sim.society?.unrest ?? 12) * 0.4,
    applySolution(sim, solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        if (c.values) c.values.autonomy = clamp01((c.values.autonomy ?? 0.6) + 0.03 * f);
      }
      solver.baseIq = Math.min(240, Math.round(((solver.baseIq || 136) + 1.2 * f) * 10) / 10);
      // Mild institutional friction from heightened individual autonomy
      if (sim.society) sim.society.polarization = Math.min(100, Math.round((sim.society.polarization + 1.2 * f) * 10) / 10);
    },
  },
  {
    id: 'consciousness_and_substrate',
    domain: 'philosophical',
    skill: 'ai_science',
    creationType: 'theory',
    metricKey: 'gridStability',
    regressHigher: false,
    siteTypes: ['university', 'datacenter', 'observatory'],
    urgency: (sim) => 42 + ((sim.society?.meanIq ?? 160) - 120) * 0.25 + (sim.world.monoliths?.length || 0) * 14,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        c.epistemic.worldUnderstanding = Math.min(100, Math.round((c.epistemic.worldUnderstanding + 3.5 * f) * 10) / 10);
      }
      // Compute-intensive modeling slightly raises grid load
      if (sim.society) sim.society.computeLoad = Math.round(((sim.society.computeLoad || 24) + 2.5 * f) * 10) / 10;
    },
  },
  {
    id: 'intergenerational_debt',
    domain: 'philosophical',
    skill: 'law',
    creationType: 'charter',
    metricKey: 'publicDebt',
    regressHigher: true,
    siteTypes: ['parliament', 'climate_lab'],
    urgency: (sim) => 40 + Math.max(0, (sim.society?.co2Ppm ?? 425) - 415) * 0.6 + (sim.society?.publicDebt ?? 0) * 0.2,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        if (c.values) {
          c.values.ecology = clamp01((c.values.ecology ?? 0.55) + 0.03 * f);
          c.values.empathy = clamp01((c.values.empathy ?? 0.55) + 0.025 * f);
        }
      }
      if (sim.society) {
        sim.society.gdp = Math.max(30, Math.round((sim.society.gdp - 1.2 * f) * 10) / 10);
      }
    },
  },
  {
    id: 'meaning_post_labor',
    domain: 'philosophical',
    skill: 'journalism',
    creationType: 'artwork',
    metricKey: 'unrest',
    regressHigher: true,
    siteTypes: ['plaza', 'media_hub'],
    urgency: (sim) => 36 + (sim.worldParams?.automationRate ?? 38) * 0.55 + (sim.society?.unemployment ?? 6) * 0.8,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        updateMood(c, { dValence: 0.07 * f, dAwe: 0.05 * f, dStress: -0.04 * f });
      }
      if (sim.society) {
        sim.society.treasury = Math.max(-280, Math.round((sim.society.treasury - 3.5 * f) * 10) / 10);
      }
    },
  },

  // Psychological (4)
  {
    id: 'algorithmic_echo_fatigue',
    domain: 'psychological',
    skill: 'journalism',
    creationType: 'protocol',
    metricKey: 'polarization',
    regressHigher: true,
    siteTypes: ['media_hub', 'plaza'],
    urgency: (sim) => 44 + (sim.worldParams?.algoPolarization ?? 35) * 0.65 + (sim.society?.polarization ?? 34) * 0.4,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      if (sim.society) {
        sim.society.polarization = Math.max(4, Math.round((sim.society.polarization - 5.5 * f) * 10) / 10);
        sim.society.gdp = Math.max(30, Math.round((sim.society.gdp - 0.8 * f) * 10) / 10);
      }
      for (const c of getLiving(sim)) {
        updateMood(c, { dStress: -0.05 * f, dValence: 0.03 * f });
      }
    },
  },
  {
    id: 'automation_anxiety_meaning',
    domain: 'psychological',
    skill: 'medicine',
    creationType: 'protocol',
    metricKey: 'unrest',
    regressHigher: true,
    siteTypes: ['hospital', 'university'],
    urgency: (sim) => 38 + (sim.worldParams?.automationRate ?? 38) * 0.5 + (sim.society?.unemployment ?? 6) * 1.1,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        updateMood(c, { dStress: -0.07 * f, dValence: 0.04 * f });
        if (c.traits) c.traits.creativity = clamp01((c.traits.creativity ?? 0.5) + 0.02 * f);
      }
      if (sim.society) {
        sim.society.treasury = Math.max(-280, Math.round((sim.society.treasury - 4.0 * f) * 10) / 10);
      }
    },
  },
  {
    id: 'truth_under_misinfo',
    domain: 'psychological',
    skill: 'journalism',
    creationType: 'algorithm',
    metricKey: 'polarization',
    regressHigher: true,
    siteTypes: ['media_hub', 'datacenter'],
    urgency: (sim) => 40 + (sim.worldParams?.misinfoNoise ?? 22) * 0.8 + (sim.hiddenShocks?.length || 0) * 6,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        if (c.values) c.values.truth = clamp01((c.values.truth ?? 0.6) + 0.03 * f);
        c.epistemic.worldUnderstanding = Math.min(100, Math.round((c.epistemic.worldUnderstanding + 2.0 * f) * 10) / 10);
      }
      if (sim.society) {
        sim.society.computeLoad = Math.round(((sim.society.computeLoad || 24) + 2.0 * f) * 10) / 10;
      }
    },
  },
  {
    id: 'urban_loneliness_commons',
    domain: 'psychological',
    skill: 'medicine',
    creationType: 'artwork',
    metricKey: 'housingIndex',
    regressHigher: true,
    siteTypes: ['plaza', 'apartment'],
    urgency: (sim) => 34 + Math.max(0, (sim.worldParams?.housingPressure ?? 1.15) - 0.8) * 20 + (sim.society?.polarization ?? 34) * 0.25,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        c.needs.social = Math.min(100, c.needs.social + 10 * f);
        updateMood(c, { dValence: 0.05 * f, dStress: -0.04 * f });
      }
      if (sim.society) {
        sim.society.treasury = Math.max(-280, Math.round((sim.society.treasury - 3.2 * f) * 10) / 10);
      }
    },
  },

  // Scientific (4)
  {
    id: 'climate_carbon_loop',
    domain: 'scientific',
    skill: 'engineering',
    creationType: 'invention',
    metricKey: 'co2Ppm',
    regressHigher: true,
    siteTypes: ['climate_lab', 'solar_grid', 'university'],
    urgency: (sim) => 46 + (sim.worldParams?.carbonSensitivity ?? 1.0) * 18 + Math.max(0, (sim.society?.co2Ppm ?? 425) - 410) * 0.5,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      if (sim.society) {
        sim.society.co2Ppm = Math.max(350, Math.round((sim.society.co2Ppm - 5.2 * f) * 10) / 10);
        sim.society.cleanEnergyShare = Math.min(99, Math.round((sim.society.cleanEnergyShare + 3.2 * f) * 10) / 10);
        // Opportunity cost: direct carbon capture consumes treasury & energy margin
        sim.society.treasury = Math.max(-280, Math.round((sim.society.treasury - 7.5 * f) * 10) / 10);
        sim.society.gridStability = Math.max(20, Math.round((sim.society.gridStability - 1.8 * f) * 10) / 10);
      }
    },
  },
  {
    id: 'ai_alignment_sovereignty',
    domain: 'scientific',
    skill: 'ai_science',
    creationType: 'algorithm',
    metricKey: 'gridStability',
    regressHigher: false,
    siteTypes: ['datacenter', 'university'],
    urgency: (sim) => 48 + (sim.worldParams?.cognitiveMultiplier ?? 1.55) * 16 + (sim.worldParams?.automationRate ?? 38) * 0.3,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        if (c.vocation === 'ai_researcher' || c.vocation === 'engineer') {
          c.baseIq = Math.min(240, Math.round(((c.baseIq || 136) + 1.0 * f) * 10) / 10);
        }
      }
      const ready = getDiscoverableTechs(sim);
      if (ready.length > 0) {
        sim.techProgress[ready[0].id] = (sim.techProgress[ready[0].id] || 0) + 0.2 * f;
      }
      if (sim.society) {
        sim.society.gdp = Math.max(30, Math.round((sim.society.gdp - 1.5 * f) * 10) / 10);
        sim.society.computeLoad = Math.round(((sim.society.computeLoad || 24) + 3.0 * f) * 10) / 10;
      }
    },
  },
  {
    id: 'quantum_causal_physics',
    domain: 'scientific',
    skill: 'ai_science',
    creationType: 'theory',
    metricKey: 'gridStability',
    regressHigher: false,
    siteTypes: ['university', 'datacenter', 'observatory'],
    urgency: (sim) => 38 + sim.era * 6 + ((sim.society?.meanIq ?? 160) - 120) * 0.2,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      const ready = getDiscoverableTechs(sim);
      if (ready.length > 0) {
        sim.techProgress[ready[0].id] = (sim.techProgress[ready[0].id] || 0) + 0.28 * f;
      }
      for (const c of getLiving(sim)) {
        c.epistemic.worldUnderstanding = Math.min(100, Math.round((c.epistemic.worldUnderstanding + 2.8 * f) * 10) / 10);
      }
      if (sim.society) {
        sim.society.treasury = Math.max(-280, Math.round((sim.society.treasury - 4.5 * f) * 10) / 10);
      }
    },
  },
  {
    id: 'neuroplastic_learning_loop',
    domain: 'scientific',
    skill: 'medicine',
    creationType: 'invention',
    metricKey: 'publicDebt',
    regressHigher: true,
    siteTypes: ['hospital', 'university'],
    urgency: (sim) => 36 + (sim.worldParams?.medicalLongevity ?? 1.1) * 14 + (sim.worldParams?.cognitiveMultiplier ?? 1.55) * 10,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        c.learningXp = Math.round(((c.learningXp || 0) + 8 * f) * 10) / 10;
        c.baseIq = Math.min(240, Math.round(((c.baseIq || 136) + 0.8 * f) * 10) / 10);
      }
      if (sim.society) {
        sim.society.treasury = Math.max(-280, Math.round((sim.society.treasury - 5.0 * f) * 10) / 10);
      }
    },
  },

  // Moral (4)
  {
    id: 'post_labor_dignity',
    domain: 'moral',
    skill: 'economics',
    creationType: 'charter',
    metricKey: 'gini',
    regressHigher: true,
    siteTypes: ['parliament', 'exchange'],
    urgency: (sim) => 42 + (sim.society?.gini ?? 0.34) * 55 + (sim.society?.unemployment ?? 6) * 0.9,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      if (sim.society) {
        sim.society.unrest = Math.max(0, Math.round((sim.society.unrest - 4.5 * f) * 10) / 10);
        sim.society.treasury = Math.max(-280, Math.round((sim.society.treasury - 6.0 * f) * 10) / 10);
      }
      const living = getLiving(sim).sort((a, b) => (a.wealth || 0) - (b.wealth || 0));
      for (const c of living.slice(0, Math.max(3, Math.ceil(living.length * 0.35)))) {
        c.wealth = Math.round(((c.wealth || 20) + 5 * f) * 10) / 10;
      }
    },
  },
  {
    id: 'housing_commons_crisis',
    domain: 'moral',
    skill: 'law',
    creationType: 'protocol',
    metricKey: 'housingIndex',
    regressHigher: true,
    siteTypes: ['parliament', 'apartment'],
    urgency: (sim) => 38 + Math.max(0, (sim.society?.housingIndex ?? 100) - 90) * 0.9 + (sim.worldParams?.housingPressure ?? 1.15) * 14,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      if (sim.society) {
        sim.society.housingIndex = Math.max(55, Math.round((sim.society.housingIndex - 6 * f) * 10) / 10);
        sim.society.unrest = Math.max(0, Math.round((sim.society.unrest - 3.5 * f) * 10) / 10);
        sim.society.treasury = Math.max(-280, Math.round((sim.society.treasury - 5.5 * f) * 10) / 10);
      }
    },
  },
  {
    id: 'surveillance_vs_privacy',
    domain: 'moral',
    skill: 'law',
    creationType: 'charter',
    metricKey: 'unrest',
    regressHigher: true,
    siteTypes: ['parliament', 'media_hub'],
    urgency: (sim) => 40 + (sim.worldParams?.surveillanceLevel ?? 28) * 0.75 + (sim.worldParams?.freeWillAutonomy ?? 1.65) * 10,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        if (c.values) c.values.liberty = clamp01((c.values.liberty ?? 0.55) + 0.03 * f);
        c.dissent = Math.max(0, Math.round(((c.dissent || 0) - 4 * f) * 10) / 10);
      }
      if (sim.society) {
        sim.society.geopoliticalPressure = Math.min(100, Math.round(((sim.society.geopoliticalPressure || 22) + 2.5 * f) * 10) / 10);
      }
    },
  },
  {
    id: 'longevity_ethics_access',
    domain: 'moral',
    skill: 'medicine',
    creationType: 'protocol',
    metricKey: 'publicDebt',
    regressHigher: true,
    siteTypes: ['hospital', 'parliament'],
    urgency: (sim) => 35 + (sim.worldParams?.medicalLongevity ?? 1.1) * 16 + (sim.society?.gini ?? 0.34) * 28,
    applySolution(sim, _solver, factor = 0.5) {
      const f = Math.max(0.25, Math.min(1, factor));
      for (const c of getLiving(sim)) {
        c.health = Math.min(100, Math.round(((c.health ?? 90) + 4 * f) * 10) / 10);
      }
      if (sim.society) {
        sim.society.treasury = Math.max(-280, Math.round((sim.society.treasury - 6.0 * f) * 10) / 10);
      }
    },
  },
];

export const INQUIRY_MAP = Object.fromEntries(INQUIRY_CATALOG.map((item) => [item.id, item]));

export function evolveCitizen(sim, c, xpGain, domain = null) {
  if (!c || !c.alive) return false;
  const cogMult = sim.worldParams?.cognitiveMultiplier ?? 1.55;
  const fiscalDrag = 1 - Math.min(0.25, (sim.society?.fiscalStress || 0) * 0.25);
  const curiosityBoost = 0.72 + (c.traits?.curiosity ?? 0.5) * 0.5;
  const delta = Math.max(0.4, xpGain * (sim.worldParams?.learningRate ?? 1) * (0.62 + cogMult * 0.2) * curiosityBoost * fiscalDrag);

  c.learningXp = Math.round(((c.learningXp || 0) + delta) * 10) / 10;
  c.lastPracticeTick = sim.tick || 0;

  const prevLevel = c.evolutionLevel || 1;
  let nextLevel = 1;
  for (let i = EVOLUTION_THRESHOLDS.length - 1; i >= 0; i -= 1) {
    if (c.learningXp >= EVOLUTION_THRESHOLDS[i]) {
      nextLevel = i + 1;
      break;
    }
  }
  c.evolutionLevel = Math.max(prevLevel, nextLevel);

  const iqGain = Math.min(0.65, Math.max(0.18, delta * 0.032));
  c.baseIq = Math.min(240, Math.round(((c.baseIq || 136) + iqGain) * 10) / 10);
  c.iq = computeLogisticIq(sim, c);

  // Autonomous ethical/value refinement from explored domain
  if (domain && c.values) {
    if (domain === 'philosophical') {
      c.values.autonomy = clamp01((c.values.autonomy ?? 0.6) + 0.008);
      c.values.truth = clamp01((c.values.truth ?? 0.6) + 0.008);
    } else if (domain === 'psychological') {
      c.values.empathy = clamp01((c.values.empathy ?? 0.55) + 0.01);
    } else if (domain === 'scientific') {
      c.values.innovation = clamp01((c.values.innovation ?? 0.55) + 0.01);
      c.values.truth = clamp01((c.values.truth ?? 0.6) + 0.008);
    } else if (domain === 'moral') {
      c.values.equality = clamp01((c.values.equality ?? 0.55) + 0.008);
      c.values.liberty = clamp01((c.values.liberty ?? 0.55) + 0.008);
    }
  }

  return c.evolutionLevel > prevLevel;
}

export const PROMPT_CHANNELS = ['press_headline', 'university_grant', 'parliament_motion', 'citizen_movement'];

const DOMAIN_SKILL_MAP = {
  scientific: 'ai_science',
  moral: 'civic_leadership',
  psychological: 'empathy_care',
  philosophical: 'civic_leadership',
};

const DOMAIN_CREATION_MAP = {
  scientific: 'protocol',
  moral: 'charter',
  psychological: 'theory',
  philosophical: 'theory',
};

const CHANNEL_SITE_MAP = {
  press_headline: ['media_hub', 'plaza'],
  university_grant: ['university', 'datacenter'],
  parliament_motion: ['parliament', 'plaza'],
  citizen_movement: ['plaza', 'media_hub'],
};

export function inferDomainFromPrompt(text) {
  const s = String(text || '').toLowerCase();
  if (/(énergie|energie|energy|climat|climate|carbone|carbon|ia\b|ai\b|algo|tech|fusion|solaire|solar|scient|médec|medec|santé|health|eau|water|batter|quant|robot|bio|data|calcul|compute|phys|écolog|ecolog|transport|agri)/.test(s)) {
    return 'scientific';
  }
  if (/(justice|droit|law|loi|impôt|tax|inégal|inequal|pauvr|poverty|éthiq|ethiq|moral|équit|equit|démocr|democr|gouvern|budget|dette|debt|salaire|logement|housing|revenu|ubi|vie privé|privacy|liberté|liberty|partage)/.test(s)) {
    return 'moral';
  }
  if (/(anxiet|anxiét|stress|santé mentale|mental|solitud|lonel|bonheur|happin|triste|dépression|depress|émot|emot|psych|attention|sommeil|sleep|addict|écran|screen|trauma|confiance|trust|empath|bien-être|well-being)/.test(s)) {
    return 'psychological';
  }
  return 'philosophical';
}

function pickInitiatorForChannel(sim, channel) {
  const living = getLiving(sim);
  if (living.length === 0) return null;
  const preferred = channel === 'press_headline'
    ? ['journalist']
    : channel === 'university_grant'
      ? ['ai_researcher', 'engineer']
      : channel === 'parliament_motion'
        ? ['jurist']
        : ['activist', 'entrepreneur'];

  if (channel === 'parliament_motion' && sim.society?.presidentId) {
    const pres = living.find((c) => c.id === sim.society.presidentId);
    if (pres) return pres;
  }
  const match = living.find((c) => preferred.includes(c.vocation));
  if (match) return match;
  return [...living].sort((a, b) => ((b.iq || 140) + (b.traits?.curiosity || 0.5) * 40) - ((a.iq || 140) + (a.traits?.curiosity || 0.5) * 40))[0];
}

function derivePromptTitle(prompt, explicitTitle) {
  const cleanTitle = String(explicitTitle || '').trim().replace(/\s+/g, ' ').slice(0, 78);
  if (cleanTitle) return cleanTitle;
  const clean = String(prompt || '').trim().replace(/\s+/g, ' ');
  const firstClause = clean.split(/[.!?\n]/)[0].trim();
  if (firstClause.length >= 8 && firstClause.length <= 78) return firstClause;
  return clean.slice(0, 78);
}

function trimInquiries(list, max = 28) {
  while (list.length > max) {
    let idx = list.length - 1;
    while (idx >= 0 && list[idx].isCustom) idx -= 1;
    if (idx < 0) break;
    list.splice(idx, 1);
  }
  if (list.length > 36) list.length = 36;
}

export function injectCustomPrompt(sim, { prompt, title = '', domain = 'auto', channel = 'press_headline' } = {}) {
  const cleanPrompt = String(prompt || '').trim().replace(/\s+/g, ' ').slice(0, 360);
  if (!cleanPrompt) return null;

  if (!Array.isArray(sim.inquiries)) sim.inquiries = [];
  if (typeof sim.nextInquiryId !== 'number') sim.nextInquiryId = 1;

  const resolvedDomain = INQUIRY_DOMAINS.includes(domain) ? domain : inferDomainFromPrompt(cleanPrompt);
  const resolvedChannel = PROMPT_CHANNELS.includes(channel) ? channel : 'press_headline';
  const customTitle = derivePromptTitle(cleanPrompt, title);
  const initiator = pickInitiatorForChannel(sim, resolvedChannel);
  if (!initiator) return null;

  const inquiry = {
    id: `inq_${sim.nextInquiryId++}`,
    isCustom: true,
    catalogId: 'custom_prompt',
    customTitle,
    customPrompt: cleanPrompt,
    channel: resolvedChannel,
    domain: resolvedDomain,
    creationType: DOMAIN_CREATION_MAP[resolvedDomain] || 'protocol',
    level: 1,
    parentId: null,
    emergent: null,
    status: 'open',
    progress: 12,
    targetProgress: 120,
    adoptionFactor: 0,
    baselineMetric: sampleMetric(sim, 'unrest'),
    metricKey: 'unrest',
    proposerId: initiator.id,
    proposerName: initiator.name,
    contributors: [initiator.id],
    stances: [{ citizenId: initiator.id, name: initiator.givenName, position: 'thesis' }],
    debates: [{
      citizenId: initiator.id,
      name: initiator.name,
      givenName: initiator.givenName,
      vocation: initiator.vocation,
      stance: 'thesis',
      key: `sim.customChannelSpeech.${resolvedChannel}`,
      params: { name: initiator.givenName, topic: customTitle },
      rawText: null,
      year: sim.world.year,
      day: sim.world.day,
    }],
    solutionSummary: null,
    solutionKey: null,
    solutionParams: null,
    experimentsRun: resolvedDomain === 'scientific' ? 1 : 0,
    year: sim.world.year,
    day: sim.world.day,
    createdTick: sim.tick,
    solvedTick: null,
    refutedTick: null,
    creationId: null,
  };

  sim.inquiries.unshift(inquiry);
  trimInquiries(sim.inquiries, 28);

  // Naturalized in-world broadcast: ZERO anomalies, ZERO suspicion
  const speech = {
    key: `sim.customChannelSpeech.${resolvedChannel}`,
    params: { name: initiator.givenName, topic: customTitle },
    rawText: null,
    bi: composeInquirySpeech(sim, initiator, 'custom_broadcast', { domain: resolvedDomain, customTitle }),
    kind: 'debate',
    custom: true,
    expiresTick: sim.tick + 26,
  };
  initiator.speech = speech;
  initiator.activeQuestionId = inquiry.id;
  sim.recordSpeech?.(initiator, speech);

  addMemory(initiator, {
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
    type: 'social',
    importance: 0.9,
    tags: ['inquiry', 'topic', resolvedDomain],
    valence: 0.25,
    key: `sim.customChannelSpeech.${resolvedChannel}`,
    params: { name: initiator.givenName, topic: customTitle },
  });

  const diffusion = sim.worldParams?.ideaDiffusionRate ?? 1.2;
  const focus = sim.worldParams?.collectiveFocus ?? 70;
  const living = getLiving(sim);
  const spreadCount = Math.min(living.length, Math.max(4, Math.round(6 * diffusion)));
  const tgt = getInquiryTargetCoords(sim, inquiry);

  let mobilized = 0;
  const maxMobilize = Math.max(4, Math.min(8, Math.round(4 + (focus / 100) * 4)));
  for (let i = 0; i < living.length && i < spreadCount; i += 1) {
    const c = living[i];
    if (c.id === initiator.id) continue;
    addMemory(c, {
      tick: sim.tick,
      year: sim.world.year,
      day: sim.world.day,
      type: 'social',
      importance: 0.72,
      tags: ['inquiry', 'topic', resolvedDomain],
      valence: 0.15,
      key: `sim.customChannelSpeech.${resolvedChannel}`,
      params: { name: initiator.givenName, topic: customTitle },
    });
    if (!sim.autonomous && mobilized < maxMobilize && (c.needs?.energy ?? 50) >= 15) {
      c.currentAction = 'solve_inquiry';
      c.targetX = tgt.x + (sim.rng?.range(-1.8, 1.8) || 0);
      c.targetZ = tgt.z + (sim.rng?.range(-1.8, 1.8) || 0);
      c.targetRef = inquiry.id;
      c.activeQuestionId = inquiry.id;
      c.actionTimer = 3.8;
      c.planKey = 'sim.planSolveInquiry';
      c.planParams = { inquiryKey: 'custom_prompt', domainKey: resolvedDomain, topic: customTitle };
      mobilized += 1;
    }
  }

  sim.logChronicle('debate', `sim.customChannelSpeech.${resolvedChannel}`, {
    name: initiator.name,
    topic: customTitle,
  });
  sim.enqueueLlmEvent?.('inquiry_synthesis', initiator, {
    inquiryId: inquiry.id,
    domain: resolvedDomain,
    stage: 'raised',
    stance: 'thesis',
    customPrompt: cleanPrompt,
    customTitle,
    highUrgency: true,
  });

  return inquiry;
}

export function getOpenInquiries(sim) {
  return (sim.inquiries || []).filter((q) => q.status === 'open');
}

export function getInquiryTargetCoords(sim, inquiry) {
  if (inquiry?.isCustom) {
    const sites = CHANNEL_SITE_MAP[inquiry.channel] || ['university', 'plaza'];
    for (const st of sites) {
      const b = sim.buildings.find((item) => item.stage === 'complete' && item.type === st);
      if (b) return { x: b.x, z: b.z, ref: b.id };
    }
  }
  const def = INQUIRY_MAP[inquiry?.catalogId];
  const inst = inquiry?.emergent?.institutionKey;
  if (inst) {
    const b = sim.buildings.find((item) => item.stage === 'complete' && item.type === inst);
    if (b) return { x: b.x, z: b.z, ref: b.id };
  }
  if (def && Array.isArray(def.siteTypes)) {
    for (const st of def.siteTypes) {
      const b = sim.buildings.find((item) => item.stage === 'complete' && item.type === st);
      if (b) return { x: b.x, z: b.z, ref: b.id };
    }
  }
  const fallback = sim.buildings.find((b) => b.stage === 'complete' && (b.type === 'university' || b.type === 'plaza'));
  if (fallback) return { x: fallback.x, z: fallback.z, ref: fallback.id };
  return { x: 6, z: 2, ref: null };
}

export function proposeInquiry(sim, citizen, preferredDomain = null) {
  if (!citizen || !citizen.alive) return null;
  if (!Array.isArray(sim.inquiries)) sim.inquiries = [];
  if (typeof sim.nextInquiryId !== 'number') sim.nextInquiryId = 1;

  const openIds = new Set(getOpenInquiries(sim).map((q) => q.catalogId));
  const pool = INQUIRY_CATALOG.filter((item) => {
    if (openIds.has(item.id)) return false;
    if (preferredDomain && item.domain !== preferredDomain) return false;
    return true;
  });
  const candidates = pool.length > 0 ? pool : INQUIRY_CATALOG.filter((item) => !openIds.has(item.id));
  if (candidates.length === 0) return null;

  const solvedCounts = {};
  for (const q of sim.inquiries) {
    if (isInquiryResolved(q)) solvedCounts[q.catalogId] = (solvedCounts[q.catalogId] || 0) + 1;
  }

  // Draw exactly once per candidate. Randomness inside a sort comparator
  // changes both the ordering and the RNG state across JavaScript engines.
  const ranked = candidates.map(item => ({
    item,
    score: item.urgency(sim) - (solvedCounts[item.id] || 0) * 18 + (sim.rng?.range(0, 14) || 0),
  }));
  const chosen = ranked.reduce((best, entry) => entry.score > best.score ? entry : best).item;

  const inquiry = {
    id: `inq_${sim.nextInquiryId++}`,
    catalogId: chosen.id,
    domain: chosen.domain,
    creationType: chosen.creationType,
    level: 1,
    parentId: null,
    emergent: null,
    status: 'open',
    progress: 10,
    targetProgress: 130,
    adoptionFactor: 0,
    baselineMetric: null,
    metricKey: chosen.metricKey,
    proposerId: citizen.id,
    proposerName: citizen.name,
    contributors: [citizen.id],
    stances: [{ citizenId: citizen.id, name: citizen.givenName, position: 'thesis' }],
    experimentsRun: chosen.domain === 'scientific' ? 1 : 0,
    year: sim.world.year,
    day: sim.world.day,
    createdTick: sim.tick,
    solvedTick: null,
    refutedTick: null,
    creationId: null,
  };

  sim.inquiries.unshift(inquiry);
  if (sim.inquiries.length > 28) trimInquiries(sim.inquiries, 28);

  citizen.inquiriesRaised = (citizen.inquiriesRaised || 0) + 1;
  citizen.activeQuestionId = inquiry.id;
  evolveCitizen(sim, citizen, 6, chosen.domain);
  grantSkill(citizen, chosen.skill, 1.5);

  const speech = {
    key: 'sim.inquiryRaised',
    params: {
      name: citizen.givenName,
      domainKey: chosen.domain,
      inquiryKey: chosen.id,
    },
    rawText: null,
    bi: composeInquirySpeech(sim, citizen, 'raise', { domain: chosen.domain, inquiryId: chosen.id }),
    kind: 'debate',
    expiresTick: sim.tick + 18,
  };
  citizen.speech = speech;
  sim.recordSpeech?.(citizen, speech);
  sim.logChronicle(chosen.domain === 'scientific' ? 'discovery' : 'debate', 'sim.inquiryRaised', {
    name: citizen.name,
    domainKey: chosen.domain,
    inquiryKey: chosen.id,
  });
  // Inflection-point LLM routing: only high-urgency controversies or Tier 4+ thinkers
  if (chosen.urgency(sim) >= 75 || (citizen.evolutionLevel || 1) >= 4) {
    sim.enqueueLlmEvent?.('inquiry_synthesis', citizen, {
      inquiryId: chosen.id,
      domain: chosen.domain,
      stage: 'raised',
      stance: 'thesis',
      highUrgency: chosen.urgency(sim) >= 75,
    });
  }
  return inquiry;
}

export function maybeRefuteInquiry(sim, citizen, forceTargetId = null) {
  if (!citizen || !citizen.alive) return null;
  if (!Array.isArray(sim.inquiries)) return null;

  const isRigorous = forceTargetId || (citizen.traits?.skepticism ?? 0.5) >= 0.48 || (citizen.evolutionLevel || 1) >= 2;
  if (!isRigorous) return null;

  const candidates = sim.inquiries.filter((q) => {
    if (forceTargetId) return q.id === forceTargetId && isInquiryResolved(q);
    if (q.status !== 'provisional') return false;
    if (sim.tick - (q.solvedTick || 0) < 40) return false;
    return true;
  });
  if (candidates.length === 0) return null;

  for (const q of candidates) {
    const def = INQUIRY_MAP[q.catalogId];
    if (!def) continue;
    const curMetric = sampleMetric(sim, q.metricKey || def.metricKey);
    const baseMetric = typeof q.baselineMetric === 'number' ? q.baselineMetric : curMetric;
    const regressed = def.regressHigher
      ? curMetric > baseMetric + 2.5
      : curMetric < baseMetric - 2.5;
    const recentShock = (sim.hiddenShocks || []).some((s) => s.tick > (q.solvedTick || 0));

    if (!forceTargetId && !regressed && !recentShock) continue;

    q.status = 'refuted';
    q.refutedTick = sim.tick;
    if (sim.society) sim.society.refutationsCount = (sim.society.refutationsCount || 0) + 1;

    const tensionKey = detectActiveTension(sim);
    const valueKey = detectDominantValue(citizen);
    const institutionKey = def.siteTypes?.[0] && INSTITUTION_KEYS.includes(def.siteTypes[0])
      ? def.siteTypes[0]
      : 'university';

    const level2 = {
      id: `inq_${sim.nextInquiryId++}`,
      catalogId: def.id,
      domain: def.domain,
      creationType: def.creationType,
      level: 2,
      parentId: q.id,
      emergent: { tensionKey, valueKey, institutionKey },
      status: 'open',
      progress: 8,
      targetProgress: 150,
      adoptionFactor: 0,
      baselineMetric: null,
      metricKey: def.metricKey,
      proposerId: citizen.id,
      proposerName: citizen.name,
      contributors: [citizen.id],
      stances: [{ citizenId: citizen.id, name: citizen.givenName, position: 'antithesis' }],
      experimentsRun: def.domain === 'scientific' ? 1 : 0,
      year: sim.world.year,
      day: sim.world.day,
      createdTick: sim.tick,
      solvedTick: null,
      refutedTick: null,
      creationId: null,
    };
    sim.inquiries.unshift(level2);
    if (sim.inquiries.length > 28) trimInquiries(sim.inquiries, 28);

    const speech = {
      key: 'sim.inquiryRefuted',
      params: { name: citizen.givenName, inquiryKey: def.id, domainKey: def.domain },
      rawText: null,
      bi: composeInquirySpeech(sim, citizen, 'refute', { domain: def.domain, inquiryId: def.id }),
      kind: 'debate',
      expiresTick: sim.tick + 18,
    };
    citizen.speech = speech;
    sim.recordSpeech?.(citizen, speech);
    sim.logChronicle('debate', 'sim.inquiryRefuted', {
      name: citizen.name,
      inquiryKey: def.id,
      domainKey: def.domain,
    });
    evolveCitizen(sim, citizen, 7, def.domain);
    return { refuted: q, spawned: level2 };
  }
  return null;
}

export function contributeToInquiry(sim, citizen, inquiryId) {
  if (!citizen || !citizen.alive) return null;
  const inquiry = (sim.inquiries || []).find((q) => q.id === inquiryId && q.status === 'open');
  if (!inquiry) return null;
  const isCustom = Boolean(inquiry.isCustom);
  const def = isCustom ? null : INQUIRY_MAP[inquiry.catalogId];
  if (!isCustom && !def) return null;

  const domain = isCustom ? inquiry.domain : def.domain;
  const skill = isCustom ? (DOMAIN_SKILL_MAP[domain] || 'civic_leadership') : def.skill;
  const creationType = isCustom ? (inquiry.creationType || DOMAIN_CREATION_MAP[domain] || 'protocol') : def.creationType;

  if (!inquiry.contributors.includes(citizen.id)) {
    inquiry.contributors.push(citizen.id);
  }
  citizen.activeQuestionId = inquiry.id;

  // Free-will stance selection (thesis, antithesis, synthesis)
  let position = 'synthesis';
  const skep = citizen.traits?.skepticism ?? 0.5;
  const auto = citizen.values?.autonomy ?? 0.6;
  const fw = sim.worldParams?.freeWillAutonomy ?? 1.65;
  if (inquiry.stances.length === 0) position = 'thesis';
  else if (skep * fw > 0.72 && !inquiry.stances.some((s) => s.citizenId === citizen.id)) position = 'antithesis';
  else if (auto > 0.65 && inquiry.progress >= 55) position = 'synthesis';
  else position = 'thesis';

  if (!inquiry.stances.some((s) => s.citizenId === citizen.id)) {
    inquiry.stances.push({ citizenId: citizen.id, name: citizen.givenName, position });
    if (inquiry.stances.length > 8) inquiry.stances.shift();
  }

  const iqFactor = Math.max(0.78, Math.min(1.8, (citizen.iq || 140) / 145));
  const evoBonus = 1 + (citizen.evolutionLevel || 1) * 0.08;
  const fiscalDrag = 1 - Math.min(0.3, (sim.society?.fiscalStress || 0) * 0.3);
  const curiosityScale = 0.75 + (sim.worldParams?.curiosityDrive ?? 1.25) * 0.25;
  const diffusionScale = 0.82 + (sim.worldParams?.ideaDiffusionRate ?? 1.2) * 0.15;
  const gain = Math.round(11 * iqFactor * evoBonus * fiscalDrag * curiosityScale * diffusionScale * 10) / 10;
  inquiry.progress = Math.min(inquiry.targetProgress, Math.round((inquiry.progress + gain) * 10) / 10);

  if (domain === 'scientific') {
    inquiry.experimentsRun = (inquiry.experimentsRun || 0) + 1;
  }

  if (isCustom) {
    if (!Array.isArray(inquiry.debates)) inquiry.debates = [];
    const alreadyQuoted = inquiry.debates.some((d) => d.citizenId === citizen.id && d.stance === position);
    if (!alreadyQuoted) {
      const debateKey = `sim.customDebate.${position}.${domain}`;
      const debateParams = { name: citizen.givenName, topic: inquiry.customTitle };
      inquiry.debates.push({
        citizenId: citizen.id,
        name: citizen.name,
        givenName: citizen.givenName,
        vocation: citizen.vocation,
        stance: position,
        key: debateKey,
        params: debateParams,
        rawText: null,
        year: sim.world.year,
        day: sim.world.day,
      });
      if (inquiry.debates.length > 10) inquiry.debates.shift();

      const debateSpeech = {
        key: debateKey,
        params: debateParams,
        rawText: null,
        bi: composeInquirySpeech(sim, citizen, 'contribute', { domain, inquiryId: isCustom ? null : def.id, customTitle: isCustom ? inquiry.customTitle : null }),
        kind: 'debate',
        custom: true,
        expiresTick: sim.tick + 18,
      };
      citizen.speech = debateSpeech;
      sim.recordSpeech?.(citizen, debateSpeech);
    }
  }

  grantSkill(citizen, skill, 1.8 * fiscalDrag);
  evolveCitizen(sim, citizen, 7.5, domain);
  updateMood(citizen, { dAwe: 0.03, dValence: 0.025 });

  if (inquiry.progress >= inquiry.targetProgress) {
    // Provisional solution (refutable upon regression or hidden shock)
    inquiry.status = 'provisional';
    inquiry.solvedTick = sim.tick;
    inquiry.baselineMetric = sampleMetric(sim, inquiry.metricKey || (def?.metricKey ?? 'unrest'));

    const livingCount = Math.max(1, getLiving(sim).length);
    const hasMedia = sim.buildings.some((b) => b.stage === 'complete' && b.type === 'media_hub');
    const hasParl = sim.buildings.some((b) => b.stage === 'complete' && b.type === 'parliament');
    const baseAdopt = Math.min(0.65, Math.max(0.38, (inquiry.contributors.length / livingCount) * 1.4 + (hasMedia ? 0.14 : 0) + (hasParl ? 0.1 : 0)));
    inquiry.adoptionFactor = Math.round(baseAdopt * 100) / 100;

    if (isCustom) {
      inquiry.solutionKey = `sim.customSolution.${domain}`;
      inquiry.solutionParams = {
        topic: inquiry.customTitle,
        author: citizen.name,
        contributors: inquiry.contributors.length,
      };
      const f = inquiry.adoptionFactor;
      if (sim.society) {
        sim.society.unrest = Math.max(0, Math.round(((sim.society.unrest ?? 12) - 2.4 * f) * 10) / 10);
        sim.society.treasury = Math.round(((sim.society.treasury ?? 100) - 3.5 * f) * 10) / 10;
        if (domain === 'scientific') {
          sim.society.cleanEnergyShare = Math.min(99, Math.round(((sim.society.cleanEnergyShare ?? 30) + 1.8 * f) * 10) / 10);
        } else if (domain === 'moral') {
          sim.society.polarization = Math.max(4, Math.round(((sim.society.polarization ?? 34) - 2.2 * f) * 10) / 10);
        }
      }
      for (const c of getLiving(sim)) {
        c.epistemic.worldUnderstanding = Math.min(100, Math.round(((c.epistemic.worldUnderstanding || 0) + 1.4 * f) * 10) / 10);
        if (domain === 'psychological') {
          updateMood(c, { dValence: 0.08 * f, dStress: -0.09 * f });
        }
      }
    } else {
      def.applySolution(sim, citizen, inquiry.adoptionFactor);
    }

    if (!Array.isArray(sim.creations)) sim.creations = [];
    if (typeof sim.nextCreationId !== 'number') sim.nextCreationId = 1;

    const coAuthors = inquiry.contributors
      .map((cid) => sim.citizens.find((item) => item.id === cid)?.givenName)
      .filter(Boolean)
      .slice(0, 4);

    const creation = {
      id: `crt_${sim.nextCreationId++}`,
      inquiryId: inquiry.id,
      catalogId: isCustom ? 'custom_prompt' : def.id,
      isCustom,
      customTitle: isCustom ? inquiry.customTitle : null,
      domain,
      creationType,
      level: inquiry.level || 1,
      creatorId: citizen.id,
      creatorName: citizen.name,
      coAuthors,
      year: sim.world.year,
      day: sim.world.day,
      tick: sim.tick,
    };
    sim.creations.unshift(creation);
    if (sim.creations.length > 36) sim.creations.length = 36;
    inquiry.creationId = creation.id;

    // Archive treatise with citation links & compact generational digest (Micro-RAG)
    const citations = [];
    for (const prev of sim.archive) {
      if (citations.length >= 2) break;
      citations.push(prev.id);
      prev.citedByCount = (prev.citedByCount || 0) + 1;
    }
    const labelForDigest = isCustom ? inquiry.customTitle : def.id;
    const digest = {
      claim: `${labelForDigest} (${domain}, L${inquiry.level || 1}) -> provisional synthesis`,
      evidence: `${inquiry.contributors.length} contributors, ${inquiry.experimentsRun || 0} exp, adopt ${Math.round(inquiry.adoptionFactor * 100)}%`,
      limits: `Baseline ${inquiry.metricKey}=${inquiry.baselineMetric}; refutable on drift/shock.`,
      year: sim.world.year,
      author: citizen.name,
    };
    sim.archive.unshift({
      id: `trt_${sim.nextTreatiseId++}`,
      authorId: citizen.id,
      authorName: citizen.name,
      faction: citizen.epistemic.faction,
      year: sim.world.year,
      day: sim.world.day,
      tick: sim.tick,
      kind: 'inquiry',
      domain,
      isCustom,
      citations,
      citedByCount: 0,
      digest,
      titleKey: isCustom ? 'sim.treatises.customTitle' : 'sim.treatises.inquiryTitle',
      bodyKey: isCustom ? 'sim.treatises.customBody' : 'sim.treatises.inquiryBody',
      params: isCustom
        ? {
            topic: inquiry.customTitle,
            domainKey: domain,
            author: citizen.name,
            iq: Math.round(citizen.iq || 160),
            year: sim.world.year,
          }
        : {
            inquiryKey: def.id,
            domainKey: domain,
            author: citizen.name,
            iq: Math.round(citizen.iq || 160),
            year: sim.world.year,
          },
      rawTitle: null,
      rawBody: null,
    });
    if (sim.archive.length > 60) sim.archive.length = 60;

    citizen.problemsSolved = (citizen.problemsSolved || 0) + 1;
    citizen.creationsAuthored = (citizen.creationsAuthored || 0) + 1;
    citizen.treatisesAuthored = (citizen.treatisesAuthored || 0) + 1;
    evolveCitizen(sim, citizen, 11, domain);

    const solvedKey = isCustom ? 'sim.customSolved' : 'sim.inquirySolved';
    const solvedParams = isCustom
      ? { name: citizen.name, domainKey: domain, topic: inquiry.customTitle }
      : { name: citizen.name, domainKey: domain, inquiryKey: def.id };
    const speechParams = isCustom
      ? { name: citizen.givenName, domainKey: domain, topic: inquiry.customTitle }
      : { name: citizen.givenName, domainKey: domain, inquiryKey: def.id };

    addMemory(citizen, {
      tick: sim.tick,
      year: sim.world.year,
      day: sim.world.day,
      type: 'discovery',
      importance: 0.95,
      tags: ['inquiry', domain, isCustom ? 'topic' : def.id],
      valence: 0.85,
      key: solvedKey,
      params: solvedParams,
    });
    const speech = {
      key: solvedKey,
      params: speechParams,
      rawText: null,
      bi: composeInquirySpeech(sim, citizen, 'solve', { domain, inquiryId: isCustom ? null : def.id, customTitle: isCustom ? inquiry.customTitle : null }),
      kind: 'discovery',
      custom: isCustom,
      expiresTick: sim.tick + 22,
    };
    citizen.speech = speech;
    sim.recordSpeech?.(citizen, speech);
    sim.logChronicle('discovery', solvedKey, solvedParams);
    sim.onAudioChime?.('discovery');
    sim.enqueueLlmEvent?.('inquiry_synthesis', citizen, {
      inquiryId: isCustom ? inquiry.id : def.id,
      domain,
      stage: 'provisional',
      stance: position,
      customPrompt: isCustom ? inquiry.customPrompt : undefined,
      customTitle: isCustom ? inquiry.customTitle : undefined,
      highUrgency: true,
    });
  }

  return inquiry;
}

export function stepInquiryEngine(sim) {
  const living = getLiving(sim);
  if (living.length === 0) return;
  if (!Array.isArray(sim.inquiries)) sim.inquiries = [];

  // Gradual civic adoption ramp for provisional inquiries
  for (const q of sim.inquiries) {
    if (q.status === 'provisional' && (q.adoptionFactor || 0) < 1) {
      const def = INQUIRY_MAP[q.catalogId];
      const ramp = (def?.creationType === 'charter' || def?.creationType === 'protocol') ? 0.04 : 0.06;
      q.adoptionFactor = Math.min(1, Math.round(((q.adoptionFactor || 0.4) + ramp) * 100) / 100);
    }
  }

  // Mild XP decay in unpracticed citizens every 64 ticks (keeps higher tiers earned)
  if (sim.tick % 64 === 0) {
    for (const c of living) {
      if (sim.tick - (c.lastPracticeTick || 0) > 96 && (c.learningXp || 0) > 0) {
        c.learningXp = Math.max(0, Math.round((c.learningXp - 0.45) * 10) / 10);
      }
    }
  }

  // In living cities residents decide when to raise questions and whether
  // to interrupt their rest. Retain the old protocol for published studies.
  if (sim.autonomous) return;
  const open = getOpenInquiries(sim);
  if (open.length < 2) {
    const sorted = [...living].sort((a, b) => (b.iq || 130) + (b.traits?.curiosity || 0.5) * 40 - ((a.iq || 130) + (a.traits?.curiosity || 0.5) * 40));
    const thinker = sorted[sim.rng.int(0, Math.min(4, sorted.length - 1))];
    const openDomains = new Set(open.map((q) => q.domain));
    const missingDomain = INQUIRY_DOMAINS.find((d) => !openDomains.has(d)) || null;
    proposeInquiry(sim, thinker, missingDomain);
  }

  // Ensure 24/7 nocturnal symposium keeps >= 25% of living citizens cognitively active at night
  const isNight = sim.world.dayProgress > 0.78 || sim.world.dayProgress < 0.14;
  if (isNight) {
    const activeCount = living.filter((c) => c.currentAction !== 'rest' && c.currentAction !== 'warm_by_fire' && c.currentAction !== 'idle').length;
    const minActive = Math.ceil(living.length * 0.25);
    if (activeCount < minActive) {
      const resting = living.filter((c) => c.currentAction === 'rest' || c.currentAction === 'idle');
      const needed = Math.min(resting.length, minActive - activeCount);
      for (let i = 0; i < needed; i += 1) {
        const c = resting[i];
        c.needs.energy = Math.max(45, c.needs.energy);
        const q = open[i % Math.max(1, open.length)];
        if (q) {
          const tgt = getInquiryTargetCoords(sim, q);
          c.currentAction = 'solve_inquiry';
          c.targetX = tgt.x;
          c.targetZ = tgt.z;
          c.targetRef = q.id;
          c.actionTimer = 4.6;
          c.planKey = 'sim.planSolveInquiry';
          c.planParams = { inquiryKey: q.catalogId, domainKey: q.domain };
        }
      }
    }
  }
}
