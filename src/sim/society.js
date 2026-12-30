import { addMemory, grantSkill, updateMood, computeLogisticIq, computeInfraCap } from './citizen.js';
import { recordAnomaly, evaluateFaction } from './awakening.js';
import { createDefaultWorldParams, PARAM_MAP } from './worldParams.js';

export const STATUTORY_LAWS = [
  'progressive_wealth_tax',
  'universal_basic_income',
  'ai_alignment_act',
  'carbon_pricing_act',
  'housing_cap_law',
  'digital_rights_charter',
  'epistemic_constitution_act',
];

export const IDEOLOGIES = [
  'social_democrat',
  'techno_liberal',
  'eco_reformist',
  'civic_libertarian',
  'epistemic_vanguard',
];

const STARTUP_NAMES = [
  'Helios Grid', 'Verite AI', 'Solstice Bio', 'Agora Compute', 'Civitas Ledger',
  'Boreal Fusion', 'Meridian Med', 'Atlas Climate', 'Noesis Labs', 'Strata Optics',
  'Praxis Legal', 'Lumen Urban', 'Chronos Data', 'Polymath Ops', 'Terra Carbon',
];

export function createSocietyState() {
  return {
    gdp: 100,
    inflation: 2.8,
    unemployment: 6.2,
    gini: 0.34,
    treasury: 140,
    publicDebt: 0,
    debtService: 0,
    fiscalStress: 0,
    dependencyRatio: 0.25,
    housingIndex: 100,
    marketIndex: 100,
    co2Ppm: 425,
    warmingAnomaly: 1.32,
    cleanEnergyShare: 38,
    computeLoad: 24,
    gridStability: 94,
    externalDemand: 100,
    importCostIndex: 100,
    geopoliticalPressure: 22,
    polarization: 34,
    unrest: 12,
    meanIq: 142,
    falsePositiveAlarms: 0,
    boycottActive: false,
    boycottTicks: 0,
    petitions: [],
    perturbationTests: [],
    laws: {
      progressive_wealth_tax: true,
      universal_basic_income: false,
      ai_alignment_act: false,
      carbon_pricing_act: true,
      housing_cap_law: false,
      digital_rights_charter: true,
      epistemic_constitution_act: false,
    },
    rulingCoalition: 'social_democrat',
    presidentId: null,
    presidentName: null,
    nextElectionTick: 140,
    electionCount: 0,
    startups: [],
    activeProtests: 0,
    courtCasesResolved: 0,
    recentShockZScore: 0,
  };
}

export function computeGini(citizens) {
  const wealths = citizens
    .filter((c) => c.alive)
    .map((c) => Math.max(0.5, Number(c.wealth) || 1))
    .sort((a, b) => a - b);
  const n = wealths.length;
  if (n < 2) return 0;
  let sumAll = 0;
  let weighted = 0;
  for (let i = 0; i < n; i += 1) {
    sumAll += wealths[i];
    weighted += (i + 1) * wealths[i];
  }
  if (sumAll <= 0) return 0;
  const g = (2 * weighted) / (n * sumAll) - (n + 1) / n;
  return Math.max(0, Math.min(1, Math.round(g * 1000) / 1000));
}

export function deriveIdeology(c) {
  const v = c.values || {};
  const susp = c.epistemic?.simulationSuspicion || 0;
  const scores = [
    ['social_democrat', (v.equality || 0.5) * 1.2 + (v.empathy || 0.5) * 0.9 + (v.security || 0.5) * 0.4],
    ['techno_liberal', (v.innovation || 0.5) * 1.3 + (v.liberty || 0.5) * 0.8 + (c.skills?.ai_science || 0) * 0.008],
    ['eco_reformist', (v.ecology || 0.5) * 1.4 + (v.empathy || 0.5) * 0.6 + (v.truth || 0.5) * 0.3],
    ['civic_libertarian', (v.liberty || 0.5) * 1.15 + (v.autonomy || 0.5) * 1.15 - (v.security || 0.5) * 0.2],
    ['epistemic_vanguard', (v.truth || 0.5) * 1.1 + (susp / 100) * 1.35 + (c.skills?.ai_science || 0) * 0.005],
  ];
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][0];
}

function getLawScoreForCitizen(c, lawId) {
  const v = c.values || {};
  const w = c.wealth || 40;
  const lowIncome = w < 55 ? 0.35 : -0.25;
  switch (lawId) {
    case 'progressive_wealth_tax':
      return (v.equality || 0.5) * 1.1 + lowIncome - (v.liberty || 0.5) * 0.45;
    case 'universal_basic_income':
      return (v.equality || 0.5) * 0.95 + (c.employed === false ? 0.6 : 0) + (v.empathy || 0.5) * 0.5 - 0.55;
    case 'ai_alignment_act':
      return (v.security || 0.5) * 0.95 + (v.truth || 0.5) * 0.7 - (v.innovation || 0.5) * 0.35;
    case 'carbon_pricing_act':
      return (v.ecology || 0.5) * 1.3 + (v.truth || 0.5) * 0.3 - 0.55;
    case 'housing_cap_law':
      return (v.equality || 0.5) * 0.9 + lowIncome + (v.empathy || 0.5) * 0.35 - 0.45;
    case 'digital_rights_charter':
      return (v.liberty || 0.5) * 0.95 + (v.autonomy || 0.5) * 0.85 - 0.55;
    case 'epistemic_constitution_act':
      return (v.truth || 0.5) * 1.15 + (v.autonomy || 0.5) * 0.65 + ((c.epistemic?.simulationSuspicion || 0) >= 25 ? 0.55 : -0.2) - 0.4;
    default:
      return 0;
  }
}

export function draftAndVoteLaw(sim, proposer, preferredLawId = null) {
  const soc = sim.society;
  if (!soc) return null;

  let lawId = preferredLawId;
  if (!lawId) {
    // Pick the law where proposer holds the strongest preference mismatch with current statute
    let bestDelta = -Infinity;
    for (const lid of STATUTORY_LAWS) {
      const score = getLawScoreForCitizen(proposer, lid);
      const wants = score > 0.25;
      const cur = Boolean(soc.laws[lid]);
      const strength = Math.abs(score - 0.25) + (wants !== cur ? 0.4 : 0);
      if (strength > bestDelta) {
        bestDelta = strength;
        lawId = lid;
      }
    }
  }
  if (!lawId) return null;

  const targetState = !soc.laws[lawId];
  const living = sim.citizens.filter((c) => c.alive && c.age >= 18);
  let votesFor = 0;
  let votesAgainst = 0;
  const trustBias = ((sim.worldParams?.civicTrustBaseline ?? 55) - 55) * 0.002;
  for (const c of living) {
    const sc = getLawScoreForCitizen(c, lawId) + trustBias;
    const supportsOn = sc > 0.2;
    if (supportsOn === targetState) votesFor += 1;
    else votesAgainst += 1;
  }

  const passed = votesFor > votesAgainst;
  if (passed) {
    soc.laws[lawId] = targetState;
    soc.courtCasesResolved = (soc.courtCasesResolved || 0) + 1;
    sim.logChronicle('debate', targetState ? 'sim.lawEnacted' : 'sim.lawRepealed', {
      name: proposer.name,
      lawKey: lawId,
      yes: votesFor,
      no: votesAgainst,
    });
  } else {
    sim.logChronicle('debate', 'sim.lawRejected', {
      name: proposer.name,
      lawKey: lawId,
      yes: votesFor,
      no: votesAgainst,
    });
  }

  return { lawId, targetState, passed, votesFor, votesAgainst };
}

export function holdDemocraticElection(sim) {
  const soc = sim.society;
  if (!soc) return null;
  const living = sim.citizens.filter((c) => c.alive && c.age >= 18);
  if (living.length < 4) return null;

  const counts = {};
  for (const id of IDEOLOGIES) counts[id] = 0;
  const polBoost = (sim.worldParams?.algoPolarization ?? 35) / 100;

  for (const c of living) {
    c.ideology = deriveIdeology(c);
    counts[c.ideology] = (counts[c.ideology] || 0) + 1;
    if (c.employed === false && sim.rng.chance(0.4 + polBoost * 0.35)) {
      c.dissent = Math.min(100, (c.dissent || 0) + 4);
    }
  }

  let winnerParty = IDEOLOGIES[0];
  let topVotes = -1;
  for (const [party, v] of Object.entries(counts)) {
    if (v > topVotes) {
      topVotes = v;
      winnerParty = party;
    }
  }

  const candidates = living.filter((c) => c.ideology === winnerParty);
  candidates.sort((a, b) => {
    const scoreA = (a.skills?.civic_leadership || 0) + (a.treatisesAuthored || 0) * 10 + (a.iq || 130) * 0.2;
    const scoreB = (b.skills?.civic_leadership || 0) + (b.treatisesAuthored || 0) * 10 + (b.iq || 130) * 0.2;
    return scoreB - scoreA;
  });

  const president = candidates[0] || living[0];
  soc.rulingCoalition = winnerParty;
  soc.presidentId = president.id;
  soc.presidentName = president.name;
  soc.electionCount = (soc.electionCount || 0) + 1;
  soc.nextElectionTick = sim.tick + 140;

  sim.logChronicle('debate', 'sim.electionResult', {
    name: president.name,
    ideologyKey: winnerParty,
    votes: topVotes,
    total: living.length,
  });

  // Winning president autonomously proposes a bill
  draftAndVoteLaw(sim, president);

  // Epistemic Constitution mandates an independent statistical audit every election cycle
  if (soc.laws.epistemic_constitution_act) {
    const auditor = [...living].sort((a, b) => (b.iq || 130) - (a.iq || 130))[0] || president;
    runChangepointAudit(sim, auditor);
  }
  return president;
}

export function foundCitizenStartup(sim, citizen) {
  const soc = sim.society;
  if (!soc) return null;
  if (citizen.startupName) return null;
  if (soc.startups.length >= 10) return null;

  const used = new Set(soc.startups.map((s) => s.name));
  const pool = STARTUP_NAMES.filter((n) => !used.has(n));
  const name = pool.length > 0 ? sim.rng.pick(pool) : `Venture-${soc.startups.length + 1}`;
  const sectors = ['ai', 'climate', 'biotech', 'fintech', 'media', 'energy'];
  const sector = citizen.vocation === 'physician' ? 'biotech'
    : citizen.vocation === 'economist' ? 'fintech'
      : citizen.vocation === 'journalist' ? 'media'
        : citizen.vocation === 'engineer' ? 'energy'
          : citizen.vocation === 'ai_researcher' ? 'ai'
            : sim.rng.pick(sectors);

  const startup = {
    id: `stp_${soc.startups.length + 1}_${sim.tick}`,
    name,
    sector,
    founderId: citizen.id,
    founderName: citizen.name,
    valuation: Math.round(18 + (citizen.iq || 130) * 0.25 + sim.rng.range(0, 20)),
    year: sim.world.year,
  };
  soc.startups.unshift(startup);
  citizen.startupName = name;
  citizen.wealth = Math.round(((citizen.wealth || 40) + 22) * 10) / 10;
  updateMood(citizen, { dValence: 0.22, dArousal: 0.16 });
  sim.logChronicle('social', 'sim.startupFounded', {
    name: citizen.name,
    startup: name,
    sector,
  });
  return startup;
}

export function runChangepointAudit(sim, citizen) {
  const shocks = sim.hiddenShocks || [];
  const p = sim.worldParams || createDefaultWorldParams();
  const veil = p.simulationVeil ?? 90;
  if (veil >= 85) return null;
  const veilScale = Math.max(0.25, 1 - veil / 100);
  const iqFactor = Math.max(0.5, (citizen.iq || 130) / 138);
  const noiseDamp = Math.max(0.28, 1.0 - (p.misinfoNoise / 135));
  const constBoost = sim.society?.laws?.epistemic_constitution_act ? 1.2 : 1.0;

  for (const shk of shocks) {
    if (sim.tick - shk.tick > 240) continue;
    if (shk.detectedBy.includes(citizen.id)) continue;

    const prob = Math.min(0.94, (0.28 + shk.normDelta * 1.15) * iqFactor * noiseDamp * constBoost * veilScale);
    if (sim.rng.chance(prob)) {
      shk.detectedBy.push(citizen.id);
      const zScore = Math.round((3.2 + shk.normDelta * 5.2 + sim.rng.range(0, 0.8)) * 10) / 10;
      sim.society.recentShockZScore = Math.max(sim.society.recentShockZScore || 0, zScore);

      const ok = recordAnomaly(sim, citizen, 'statistical_changepoint', {
        x: citizen.x,
        z: citizen.z,
        params: {
          zScore: String(zScore),
          series: shk.key,
        },
      });
      if (ok) {
        citizen.epistemic.verifiedChangepoints = (citizen.epistemic.verifiedChangepoints || 0) + 1;
        grantSkill(citizen, 'ai_science', 2.8);
        sim.logChronicle('anomaly', 'sim.changepointDetected', {
          name: citizen.name,
          zScore: String(zScore),
          pct: Math.round(citizen.epistemic.simulationSuspicion),
        });
        sim.enqueueLlmEvent('anomaly_analysis', citizen, {
          anomalyType: 'statistical_changepoint',
          zScore,
          highUrgency: true,
        });
        return { shock: shk, zScore, falsePositive: false };
      }
    }
  }

  // Epistemic false positives under high misinformation noise (Conspiracist split)
  const lowRigor = (citizen.iq || 140) < 185 || (citizen.traits?.skepticism ?? 0.5) < 0.45;
  if (p.misinfoNoise >= 35 && lowRigor) {
    const fpProb = Math.min(0.45, ((p.misinfoNoise - 25) / 100) * 0.38);
    if (sim.rng.chance(fpProb)) {
      citizen.epistemic.falsePositives = (citizen.epistemic.falsePositives || 0) + 1;
      sim.society.falsePositiveAlarms = (sim.society.falsePositiveAlarms || 0) + 1;
      citizen.epistemic.anomalyCount = (citizen.epistemic.anomalyCount || 0) + 1;
      evaluateFaction(citizen);
      const speech = {
        key: 'sim.falsePositiveAlarm',
        params: { name: citizen.givenName },
        rawText: null,
        kind: 'anomaly',
        expiresTick: sim.tick + 14,
      };
      citizen.speech = speech;
      sim.recordSpeech?.(citizen, speech);
      sim.logChronicle('debate', 'sim.falsePositiveAlarm', { name: citizen.name });
      return { shock: null, zScore: 0, falsePositive: true };
    }
  }

  return null;
}

export function maybeEmitPetition(sim, force = false) {
  const soc = sim.society;
  if (!soc) return null;
  if (!force && (sim.worldParams?.simulationVeil ?? 90) >= 80) return null;
  if (!Array.isArray(soc.petitions)) soc.petitions = [];
  if (!force && soc.petitions.some((pt) => pt.status === 'open')) return null;

  const living = sim.citizens.filter((c) => c.alive);
  if (living.length === 0) return null;
  const awakened = living.filter((c) => (c.epistemic?.simulationSuspicion || 0) >= 45);
  const awakenedPct = Math.round((awakened.length / living.length) * 100);
  const recentDetected = (sim.hiddenShocks || []).find((s) => s.detectedBy?.length > 0 && sim.tick - s.tick < 220);

  if (!force && awakenedPct < 30 && awakened.length < 5 && !recentDetected) {
    return null;
  }

  const last = soc.petitions[0];
  if (!force && last && sim.tick - (last.tick || 0) < 180) return null;

  let kind = 'explain_anomaly';
  let targetParam = recentDetected?.key || 'algoPolarization';
  if ((sim.worldParams?.surveillanceLevel ?? 28) >= 62) {
    kind = 'lower_surveillance';
    targetParam = 'surveillanceLevel';
  } else if (recentDetected) {
    kind = 'freeze_volatile_param';
    targetParam = recentDetected.key;
  }

  const petition = {
    id: `pet_${sim.tick}_${soc.petitions.length + 1}`,
    kind,
    targetParam,
    consensusPct: Math.max(force ? 52 : 0, awakenedPct),
    supporters: Math.max(force ? 6 : 0, awakened.length),
    status: 'open',
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
  };
  soc.petitions.unshift(petition);
  if (soc.petitions.length > 10) soc.petitions.length = 10;

  sim.logChronicle('debate', 'sim.petitionEmitted', {
    kindKey: kind,
    pct: petition.consensusPct,
  });
  return petition;
}

export function respondToPetition(sim, petitionId, decision) {
  const soc = sim.society;
  if (!soc || !Array.isArray(soc.petitions)) return null;
  const petition = soc.petitions.find((pt) => pt.id === petitionId && pt.status === 'open');
  if (!petition) return null;

  const accepted = decision === 'accept';
  petition.status = accepted ? 'accepted' : 'ignored';
  petition.resolvedTick = sim.tick;

  const living = sim.citizens.filter((c) => c.alive);
  if (accepted) {
    const def = PARAM_MAP[petition.targetParam];
    if (def && sim.worldParams) {
      const cur = sim.worldParams[petition.targetParam] ?? def.default;
      const eased = cur + (def.default - cur) * 0.35;
      sim.worldParams[petition.targetParam] = Math.round(eased * 100) / 100;
    }
    soc.unrest = Math.max(0, Math.round((soc.unrest - 9) * 10) / 10);
    for (const c of living) {
      c.dissent = Math.max(0, Math.round(((c.dissent || 0) - 10) * 10) / 10);
      updateMood(c, { dValence: 0.08, dStress: -0.06 });
      addMemory(c, {
        tick: sim.tick,
        year: sim.world.year,
        day: sim.world.day,
        type: 'social',
        importance: 0.72,
        tags: ['petition', 'architect'],
        valence: 0.45,
        key: 'sim.petitionAccepted',
        params: { kindKey: petition.kind },
      });
    }
    sim.logChronicle('social', 'sim.petitionAccepted', { kindKey: petition.kind });
  } else {
    soc.unrest = Math.min(100, Math.round((soc.unrest + 12) * 10) / 10);
    for (const c of living) {
      c.dissent = Math.min(100, Math.round(((c.dissent || 0) + 12) * 10) / 10);
      updateMood(c, { dValence: -0.08, dStress: 0.09 });
      addMemory(c, {
        tick: sim.tick,
        year: sim.world.year,
        day: sim.world.day,
        type: 'anomaly',
        importance: 0.78,
        tags: ['petition', 'resistance'],
        valence: -0.45,
        key: 'sim.petitionIgnored',
        params: { kindKey: petition.kind },
      });
    }
    sim.logChronicle('anomaly', 'sim.petitionIgnored', { kindKey: petition.kind });
  }

  sim.emitChange?.('petition');
  return petition;
}

export function stepSociety(sim, dt) {
  if (!sim.society) sim.society = createSocietyState();
  if (!sim.worldParams) sim.worldParams = createDefaultWorldParams();
  const soc = sim.society;
  const p = sim.worldParams;

  // Dynamic logistic IQ update every tick so slider responds smoothly without runaway saturation
  const living = sim.citizens.filter((c) => c.alive);
  let iqSum = 0;
  let protests = 0;
  let highDissentCount = 0;
  let youngDep = 0;
  let elderDep = 0;
  let workingAge = 0;
  const infraCap = computeInfraCap(sim);
  for (const c of living) {
    c.iq = computeLogisticIq(sim, c, infraCap);
    iqSum += c.iq;
    if (c.currentAction === 'protest_plaza') protests += 1;
    if ((c.dissent || 0) >= 55) highDissentCount += 1;
    if (c.age < 18) youngDep += 1;
    else if (c.age >= 65) elderDep += 1;
    else workingAge += 1;
    // Update free-will ideology smoothly
    if (sim.tick % 32 === 0) {
      c.ideology = deriveIdeology(c);
    }
  }
  soc.meanIq = living.length > 0 ? Math.round(iqSum / living.length) : 140;
  soc.activeProtests = protests;
  soc.dependencyRatio = Math.round(((youngDep + elderDep) / Math.max(1, workingAge)) * 100) / 100;

  // Macro-economic, climate & social update every 16 ticks
  if (sim.tick % 16 !== 0) return;

  const countCompleted = (type) => sim.buildings.filter((b) => b.stage === 'complete' && b.type === type).length;
  const nUni = countCompleted('university');
  const nData = countCompleted('datacenter');
  const nSolar = countCompleted('solar_grid');
  const nClimate = countCompleted('climate_lab');
  const nFusion = countCompleted('fusion_plant');
  const nMedia = countCompleted('media_hub');
  const nExch = countCompleted('exchange');

  // 0. Open-Economy Interface (bounded exogenous coupling)
  const taxExtreme = Math.max(0, p.taxRate - 40) + (soc.laws.progressive_wealth_tax ? 6 : 0);
  const targetExtDemand = Math.max(
    55,
    Math.min(145, 102 - Math.max(0, soc.inflation - 4) * 2.1 - taxExtreme * 0.45 + (soc.laws.ai_alignment_act ? 5 : 0) - Math.max(0, p.surveillanceLevel - 55) * 0.3)
  );
  soc.externalDemand = Math.round((soc.externalDemand + (targetExtDemand - soc.externalDemand) * 0.14) * 10) / 10;

  const targetImportCost = Math.max(
    70,
    Math.min(175, 96 + (p.resourceScarcity - 1.0) * 28 + (soc.laws.carbon_pricing_act ? 4 : 0) + (soc.geopoliticalPressure ?? 22) * 0.18)
  );
  soc.importCostIndex = Math.round((soc.importCostIndex + (targetImportCost - soc.importCostIndex) * 0.14) * 10) / 10;

  const targetGeo = Math.max(
    0,
    Math.min(100, 18 + Math.max(0, p.surveillanceLevel - 35) * 0.4 + Math.max(0, p.resourceScarcity - 1.0) * 18 + (soc.publicDebt || 0) * 0.03 - (soc.laws.ai_alignment_act ? 6 : 0))
  );
  soc.geopoliticalPressure = Math.round((soc.geopoliticalPressure + (targetGeo - soc.geopoliticalPressure) * 0.12) * 10) / 10;

  // Non-violent cognitive boycott check
  const trustDelta = (p.civicTrustBaseline ?? 55) - 55;
  const subsidyDelta = (p.creativeSubsidy ?? 25) - 25;
  const recentShocks = (sim.hiddenShocks || []).filter((s) => sim.tick - s.tick < 200).length;
  const ignoredPetition = (soc.petitions || []).some((pt) => pt.status === 'ignored' && sim.tick - (pt.resolvedTick || 0) < 220);
  const dissentRatio = living.length > 0 ? highDissentCount / living.length : 0;
  const boycottThresh = (p.civicTrustBaseline ?? 55) < 35 ? 0.20 : 0.25;
  if (!soc.boycottActive && (recentShocks >= 2 || p.surveillanceLevel >= 75 || ignoredPetition) && dissentRatio >= boycottThresh) {
    soc.boycottActive = true;
    soc.boycottTicks = 48;
    sim.logChronicle('anomaly', 'sim.boycottStarted', { pct: Math.round(dissentRatio * 100) });
  } else if (soc.boycottActive) {
    soc.boycottTicks = Math.max(0, (soc.boycottTicks || 0) - 16);
    if (soc.boycottTicks <= 0 || soc.unrest < 32) {
      soc.boycottActive = false;
      soc.boycottTicks = 0;
      sim.logChronicle('social', 'sim.boycottEnded', {});
    }
  }

  // 1. Economy (with real opportunity costs)
  const aiProductivity = 1 + (p.automationRate / 100) * 0.55 + (p.cognitiveMultiplier - 1) * 0.36;
  const infraBonus = 1 + nData * 0.08 + nUni * 0.07 + nExch * 0.06 + soc.startups.length * 0.03;
  const scarcityDrag = 1 / Math.max(0.5, 0.72 + p.resourceScarcity * 0.28);
  const taxDrag = 1 - Math.max(0, (p.taxRate - 38) * 0.005) - (soc.laws.progressive_wealth_tax && p.taxRate > 38 ? 0.025 : 0);
  const alignmentBrake = soc.laws.ai_alignment_act ? 0.94 : 1.0;
  const carbonBrake = soc.laws.carbon_pricing_act ? 0.97 : 1.0;
  const tradeFactor = 0.8 + (soc.externalDemand / 100) * 0.2;
  const boycottDrag = soc.boycottActive ? 0.88 : 1.0;
  const subsidyFactor = 1 + subsidyDelta * 0.0012;
  const targetGdp = 78 * aiProductivity * infraBonus * scarcityDrag * taxDrag * alignmentBrake * carbonBrake * tradeFactor * boycottDrag * subsidyFactor;
  soc.gdp = Math.max(30, Math.round((soc.gdp + (targetGdp - soc.gdp) * 0.16) * 10) / 10);

  const targetInflation = Math.max(
    -0.5,
    Math.min(
      24,
      1.8 + (p.housingPressure - 1.0) * 4.2 + (p.ubiLevel / 100) * 3.1 + (soc.laws.universal_basic_income ? 1.2 : 0) + (soc.importCostIndex - 100) * 0.08 + (p.resourceScarcity - 1.0) * 2.4 - p.interestRate * 0.48 + (soc.laws.housing_cap_law ? -0.9 : 0)
    )
  );
  soc.inflation = Math.round((soc.inflation + (targetInflation - soc.inflation) * 0.2) * 10) / 10;

  const autoDisplacement = Math.max(0, (p.automationRate - 25) * 0.26);
  const jobCreation = nUni * 1.4 + soc.startups.length * 0.9 + nSolar * 0.8 + nClimate * 1.1;
  const targetUnemp = Math.max(1.5, Math.min(48, 4.5 + autoDisplacement - jobCreation + Math.max(0, (p.interestRate - 5) * 0.9)));
  soc.unemployment = Math.round((soc.unemployment + (targetUnemp - soc.unemployment) * 0.18) * 10) / 10;

  const housingTarget = Math.max(55, Math.min(240, 92 * p.housingPressure * (1 + soc.inflation * 0.012) * (soc.laws.housing_cap_law ? 0.82 : 1.0)));
  soc.housingIndex = Math.round((soc.housingIndex + (housingTarget - soc.housingIndex) * 0.15) * 10) / 10;

  const marketTarget = soc.gdp * (1.0 + (p.automationRate / 100) * 0.25) * (1 - Math.max(0, (p.interestRate - 4) * 0.025)) * (soc.laws.progressive_wealth_tax ? 0.97 : 1.0);
  soc.marketIndex = Math.round((soc.marketIndex + (marketTarget - soc.marketIndex) * 0.22) * 10) / 10;

  // Distribute wages, UBI, taxes, rent across living citizens
  const effUbi = p.ubiLevel * 0.14 + (soc.laws.universal_basic_income ? 6.5 : 0);
  const effTax = (p.taxRate / 100) * (soc.laws.progressive_wealth_tax ? 1.05 : 0.9);
  const rentCost = 4.2 * (soc.housingIndex / 100);
  let taxPool = 0;

  for (const c of living) {
    if (c.age < 18) continue;
    const isUnemp = sim.rng.chance(soc.unemployment / 100);
    c.employed = !isUnemp || Boolean(c.startupName);
    const skillAvg = Object.values(c.skills || {}).reduce((a, b) => a + b, 0) / 7;
    const wageBase = c.employed ? (6 + skillAvg * 0.22 + (c.startupName ? 12 : 0)) * (soc.gdp / 100) : 0;
    const wealthTaxRate = soc.laws.progressive_wealth_tax && (c.wealth || 40) > 120 ? 0.04 : 0;
    const taxPaid = wageBase * effTax + (c.wealth || 40) * wealthTaxRate;
    taxPool += taxPaid;

    const net = wageBase + effUbi - taxPaid - rentCost;
    c.wealth = Math.max(1, Math.round(((c.wealth || 40) + net * 0.18) * 10) / 10);

    // Financial stress influences mood and free-will dissent
    const financialStress = (c.wealth < 15 ? 0.14 : 0) + (c.employed ? 0 : 0.08) + (soc.inflation > 7 ? 0.05 : 0);
    if (financialStress > 0) {
      updateMood(c, { dStress: financialStress * 0.35, dValence: -0.02 });
      c.dissent = Math.min(100, Math.round(((c.dissent || 0) + financialStress * 18 * p.freeWillAutonomy) * 10) / 10);
    } else {
      c.dissent = Math.max(0, Math.round(((c.dissent || 0) - 0.8 * p.empathyBaseline) * 10) / 10);
    }
  }

  // Fiscal solvency, demographic pensions & sovereign debt service
  const depOutlay = (youngDep * 0.22 + elderDep * 0.55) * (p.medicalLongevity ?? 1.1);
  const constCost = soc.laws.epistemic_constitution_act ? 2.5 : 0;
  const subsidyCost = Math.max(0, subsidyDelta) * 0.06;
  const debtService = Math.round(((soc.publicDebt || 0) * (p.interestRate / 100) * 0.35) * 10) / 10;
  soc.debtService = debtService;
  soc.treasury = Math.max(-280, Math.round((soc.treasury + taxPool * 0.08 - effUbi * living.length * 0.06 - depOutlay - constCost - subsidyCost - debtService) * 10) / 10);

  if (soc.treasury < 0) {
    soc.publicDebt = Math.min(900, Math.round(((soc.publicDebt || 0) + (-soc.treasury) * 0.15) * 10) / 10);
  } else if (soc.treasury > 35 && (soc.publicDebt || 0) > 0) {
    const repay = Math.min(soc.publicDebt, soc.treasury * 0.08);
    soc.publicDebt = Math.round((soc.publicDebt - repay) * 10) / 10;
    soc.treasury = Math.round((soc.treasury - repay) * 10) / 10;
  }
  soc.fiscalStress = Math.max(0, Math.min(1, Math.round((debtService / 18 + Math.max(0, -soc.treasury) / 220) * 100) / 100));
  soc.gini = computeGini(living);

  // 2. Energy–Compute Coupling (Datacenter Rebound Effect) & Climate
  const targetClean = Math.min(
    99,
    Math.max(10, (24 + nSolar * 14 + nFusion * 32 + nClimate * 8 + (soc.laws.carbon_pricing_act ? 12 : 0)) * p.cleanEnergyYield)
  );
  soc.cleanEnergyShare = Math.round((soc.cleanEnergyShare + (targetClean - soc.cleanEnergyShare) * 0.12) * 10) / 10;

  soc.computeLoad = Math.round((12 + nData * 22 + (p.automationRate / 100) * 28 + Math.max(0, p.cognitiveMultiplier - 0.8) * 18) * 10) / 10;
  const cleanCapacity = (nSolar * 22 + nFusion * 58 + nClimate * 10 + 18) * p.cleanEnergyYield;
  const excessCompute = Math.max(0, soc.computeLoad - cleanCapacity);
  const computeEmissions = excessCompute * 0.032;

  const emissions = ((soc.gdp / 100) * (1 - soc.cleanEnergyShare / 100) * 1.45) + computeEmissions - nClimate * 0.52;
  soc.co2Ppm = Math.max(350, Math.min(850, Math.round((soc.co2Ppm + emissions * 0.55) * 10) / 10));
  const targetWarming = Math.max(0.4, ((soc.co2Ppm - 280) / 145) * 1.32 * p.carbonSensitivity);
  soc.warmingAnomaly = Math.round((soc.warmingAnomaly + (targetWarming - soc.warmingAnomaly) * 0.08) * 100) / 100;
  const lab = sim.world.lab;
  const resilience = lab ? Math.max(-5, Math.min(5, (lab.score - lab.initial) * 0.14)) : 0;
  soc.gridStability = Math.max(
    20,
    Math.min(100, Math.round((96 + resilience - Math.max(0, (soc.warmingAnomaly - 2.2) * 12) - excessCompute * 0.55 + nSolar * 2 + nFusion * 5) * 10) / 10)
  );

  // 3. Social Climate: Polarization & Unrest
  const mediaDamp = nMedia > 0 && soc.laws.digital_rights_charter ? 5 : 0;
  const targetPol = Math.max(
    4,
    Math.min(
      100,
      12 + p.algoPolarization * 0.62 + p.misinfoNoise * 0.25 + soc.gini * 28 - (p.empathyBaseline - 0.8) * 18 - mediaDamp - trustDelta * 0.22
    )
  );
  soc.polarization = Math.round((soc.polarization + (targetPol - soc.polarization) * 0.16) * 10) / 10;

  const survPressure = Math.max(0, p.surveillanceLevel - (soc.laws.digital_rights_charter ? 22 : 0)) * 0.32;
  const targetUnrest = Math.max(
    0,
    Math.min(
      100,
      soc.unemployment * 0.9 + Math.max(0, soc.inflation - 3) * 2.2 + Math.max(0, (soc.gini - 0.3) * 65) + survPressure + soc.fiscalStress * 10 - (soc.laws.universal_basic_income ? 12 : 0) - p.ruleOfLawStrength * 6 - trustDelta * 0.24
    )
  );
  soc.unrest = Math.round((soc.unrest + (targetUnrest - soc.unrest) * 0.18) * 10) / 10;

  // Startup valuation drift
  for (const st of soc.startups) {
    st.valuation = Math.max(5, Math.round(st.valuation * (0.985 + (soc.marketIndex / 100) * 0.025 + sim.rng.range(-0.02, 0.025))));
  }

  // Decay displayed Z-score slowly
  if (soc.recentShockZScore > 0) {
    soc.recentShockZScore = Math.max(0, Math.round((soc.recentShockZScore - 0.15) * 10) / 10);
  }

  // Real-life immersion veil keeps citizens grounded in genuine lived reality
  if ((p.simulationVeil ?? 90) >= 85) {
    for (const c of living) {
      const bay = c.epistemic?.bayesian;
      if (bay && bay.logOdds > -3.4) {
        bay.logOdds = Math.max(-3.4, Math.round((bay.logOdds - 0.08) * 1000) / 1000);
        const prob = 1 / (1 + Math.exp(-Math.max(-12, Math.min(12, bay.logOdds))));
        c.epistemic.simulationSuspicion = Math.max(0, Math.min(99.9, Math.round(prob * 1000) / 10));
        evaluateFaction(c);
      }
    }
  }

  // Periodic democratic election
  if (sim.tick >= soc.nextElectionTick) {
    holdDemocraticElection(sim);
  }
}

export function applyMacroShock(sim, shockId) {
  if (!sim.society) sim.society = createSocietyState();
  const soc = sim.society;
  const living = sim.citizens.filter((c) => c.alive);

  sim.hiddenShocks.unshift({
    id: `macro_${sim.tick}_${shockId}`,
    key: shockId,
    prev: 0,
    next: 1,
    normDelta: 0.45,
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
    detectedBy: [],
  });

  if (shockId === 'market_crash') {
    soc.marketIndex = Math.max(35, Math.round(soc.marketIndex * 0.62));
    soc.gdp = Math.max(45, Math.round(soc.gdp * 0.84));
    soc.unemployment = Math.min(48, Math.round((soc.unemployment + 8.5) * 10) / 10);
    soc.unrest = Math.min(100, Math.round(soc.unrest + 18));
    for (const c of living) {
      c.wealth = Math.max(2, Math.round((c.wealth || 40) * 0.72));
      c.dissent = Math.min(100, (c.dissent || 0) + 12);
      updateMood(c, { dValence: -0.25, dStress: 0.25 });
    }
  } else if (shockId === 'ai_breakthrough') {
    soc.gdp = Math.round(soc.gdp * 1.18);
    soc.marketIndex = Math.round(soc.marketIndex * 1.24);
    soc.unemployment = Math.min(48, Math.round((soc.unemployment + 4.0) * 10) / 10);
    sim.worldParams.cognitiveMultiplier = Math.min(2.5, Math.round((sim.worldParams.cognitiveMultiplier + 0.25) * 100) / 100);
    for (const c of living) {
      grantSkill(c, 'ai_science', 4.5);
      updateMood(c, { dAwe: 0.28, dValence: 0.14 });
    }
  } else if (shockId === 'heatwave') {
    soc.warmingAnomaly = Math.round((soc.warmingAnomaly + 0.75) * 100) / 100;
    soc.co2Ppm = Math.round((soc.co2Ppm + 14) * 10) / 10;
    sim.world.weather = 'clear';
    sim.world.ecologyPulse = { kind: 'drought', remaining: 40 };
    for (const c of living) {
      c.needs.energy = Math.max(10, c.needs.energy - 14);
      updateMood(c, { dStress: 0.18, dValence: -0.14 });
    }
  } else if (shockId === 'data_leak') {
    soc.polarization = Math.min(100, Math.round(soc.polarization + 22));
    soc.unrest = Math.min(100, Math.round(soc.unrest + 16));
    for (const c of living) {
      c.dissent = Math.min(100, (c.dissent || 0) + 18);
      if (c.traits.curiosity > 0.55) {
        addMemory(c, {
          tick: sim.tick,
          year: sim.world.year,
          day: sim.world.day,
          type: 'anomaly',
          importance: 0.85,
          tags: ['leak', 'surveillance'],
          key: 'sim.shockMemory',
          params: { shockKey: shockId },
        });
      }
    }
  } else if (shockId === 'pandemic_scare') {
    soc.gdp = Math.round(soc.gdp * 0.9);
    for (const c of living) {
      c.health = Math.max(25, (c.health ?? 90) - 18);
      updateMood(c, { dStress: 0.22, dValence: -0.18 });
    }
  } else if (shockId === 'grid_blackout') {
    soc.gridStability = Math.max(18, soc.gridStability - 42);
    soc.unrest = Math.min(100, Math.round(soc.unrest + 14));
    sim.world.weather = 'storm';
    sim.world.weatherTimer = 30;
    for (const c of living) {
      c.needs.shelter = Math.max(10, c.needs.shelter - 20);
      updateMood(c, { dStress: 0.16 });
    }
  } else if (shockId === 'solar_flare') {
    soc.gridStability = Math.max(18, Math.round((soc.gridStability - 34) * 10) / 10);
    soc.importCostIndex = Math.min(175, Math.round(((soc.importCostIndex ?? 100) + 18) * 10) / 10);
    soc.unrest = Math.min(100, Math.round(soc.unrest + 10));
    sim.world.weather = 'storm';
    sim.world.weatherTimer = 28;
    for (const c of living) {
      updateMood(c, { dStress: 0.15, dAwe: 0.12 });
    }
  } else if (shockId === 'fusion_breakthrough') {
    sim.worldParams.cleanEnergyYield = Math.min(2.5, Math.round(((sim.worldParams.cleanEnergyYield ?? 1.0) + 0.35) * 100) / 100);
    soc.cleanEnergyShare = Math.min(99, Math.round(((soc.cleanEnergyShare ?? 38) + 18) * 10) / 10);
    soc.gdp = Math.round(soc.gdp * 1.1 * 10) / 10;
    soc.co2Ppm = Math.max(350, Math.round(((soc.co2Ppm ?? 425) - 12) * 10) / 10);
    for (const c of living) {
      grantSkill(c, 'engineering', 3.5);
      updateMood(c, { dAwe: 0.24, dValence: 0.16 });
    }
  }

  sim.logChronicle('anomaly', 'sim.macroShock', { shockKey: shockId });
  sim.emitChange('god');
}
