import { preference, reconsider } from './intentions.js';
import {
  addMemory,
  grantSkill,
  updateRelationship,
  retrieveRelevantMemories,
  updateMood,
} from './citizen.js';
import { getDiscoverableTechs, checkEraAdvancement, TECH_MAP } from './techTree.js';
import { getBuildingProgress } from './buildings.js';
import { WORLD_HALF } from './world.js';
import {
  recordAnomaly,
  isNearWorldBoundary,
  evaluateFaction,
  propagateSocialBelief,
} from './awakening.js';
import { coinMeme, spreadMeme, getDecreeBonus } from './culture.js';
import {
  getActiveExperiments,
  getExperimentTargetCoords,
  maybeProposeExperiment,
  contributeExperimentSample,
  maybeStartPerturbationTest,
} from './experiments.js';
import {
  draftAndVoteLaw,
  foundCitizenStartup,
  runChangepointAudit,
} from './society.js';
import {
  getOpenInquiries,
  getInquiryTargetCoords,
  proposeInquiry,
  contributeToInquiry,
  evolveCitizen,
  maybeRefuteInquiry,
} from './inquiry.js';
import { experienceBonus, prototype } from './adaptation.js';
import { composeThought, composePeerDialogue, composeDirectThoughtfulReply } from './discourse.js';
import { t, tRaw, getLang } from '../i18n/index.js';

function dist(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

function findNearestResource(sim, x, z, type) {
  let best = null;
  let bestD = Infinity;
  for (const r of sim.world.resources) {
    if (r.type !== type || r.amount < 6) continue;
    const d = dist(x, z, r.x, r.z);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best;
}

function findNearestBuilding(sim, x, z, predicate) {
  let best = null;
  let bestD = Infinity;
  for (const b of sim.buildings) {
    if (!predicate(b)) continue;
    const d = dist(x, z, b.x, b.z);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

function getNeededMaterialForBlueprint(b) {
  for (const k of Object.keys(b.materialsRequired)) {
    const need = b.materialsRequired[k] - (b.materialsDelivered[k] || 0);
    if (need > 0) return k;
  }
  return null;
}

export function evaluateTaskUtilities(sim, c) {
  const candidates = [];
  const temp = sim.world.temperature ?? 16;
  const isCold = temp <= 5;
  const dp = sim.world.dayProgress ?? 0.3;
  const isNight = dp > 0.78 || dp < 0.14;
  const chrono = c.chronotype || 'diurnal';
  const wantsRestNow = chrono === 'nocturnal'
    ? (dp > 0.35 && dp < 0.65)
    : chrono === 'vesperal'
      ? (dp < 0.25)
      : isNight;
  const nocturnalBonus = (isNight && chrono === 'nocturnal') ? 14 : 0;
  const freeWill = sim.worldParams?.freeWillAutonomy ?? 1.65;
  const soc = sim.society || {};
  const values = c.values || {};

  const push = (score, task) => {
    if (sim.tick < c.blockedUntil && task.ref && task.ref === c.blockedRef) return;
    let boredom = 0;
    if (sim.autonomous && Array.isArray(c.recentActions) && task.action !== 'eat' && task.action !== 'rest' && task.action !== 'warm_by_fire') {
      for (const prev of c.recentActions) {
        if (prev === task.action) boredom += 5.5;
      }
    }
    candidates.push({ score: Math.round((score + preference(sim,c,task.action) + experienceBonus(sim, c, task.action) - boredom + sim.rng.range(0, 7)) * 10) / 10, task });
  };

  // 1. Rest in Apartment / Hospital / Shelter (respecting 24/7 chronotype)
  const home = findNearestBuilding(sim, c.x, c.z, (b) =>
    b.stage === 'complete' && (b.type === 'apartment' || b.type === 'house' || b.type === 'shelter' || b.type === 'hospital')
  );
  const restBonus = wantsRestNow ? (chrono === 'diurnal' ? 16 : 14) : 0;
  const restScore = (100 - c.needs.energy) * 1.08 + restBonus + ((c.health || 90) < 60 ? 28 : 0);
  push(c.needs.energy < 24 ? restScore + 36 : restScore * 0.54, {
    action: 'rest',
    x: home ? home.x : 4,
    z: home ? home.z : 10,
    ref: home ? home.id : null,
    planKey: 'sim.planDefault',
    planParams: {},
    duration: 5.0,
  });

  // 2. Warm up if cold
  if (home && (isCold || c.needs.shelter < 38)) {
    push(48 + (100 - c.needs.shelter) * 0.6, {
      action: 'warm_by_fire',
      x: home.x + sim.rng.range(-1.4, 1.4),
      z: home.z + sim.rng.range(-1.4, 1.4),
      ref: home.id,
      planKey: 'sim.planWarm',
      planParams: {},
      duration: 4.2,
    });
  }

  // 3. Eat / dining
  if (sim.world.stockpile.food >= 2) {
    const plaza = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && (b.type === 'plaza' || b.type === 'apartment'));
    push(c.needs.hunger > 72 ? 124 + (c.needs.hunger - 72) : c.needs.hunger * 0.45, {
      action: 'eat',
      x: plaza ? plaza.x : 6,
      z: plaza ? plaza.z : 2,
      ref: plaza ? plaza.id : null,
      planKey: 'sim.planDefault',
      planParams: {},
      duration: 3.0,
    });
  }

  // 4. Inspect Monolith
  if (sim.world.monoliths.length > 0 && c.traits.curiosity > 0.3) {
    const unstudied = sim.world.monoliths.find((m) => !m.inspectedBy.includes(c.id));
    if (unstudied) {
      push(66 + c.traits.curiosity * 32 + (c.epistemic.anomalyCount > 0 ? 18 : 0), {
        action: 'inspect_monolith',
        x: unstudied.x,
        z: unstudied.z,
        ref: unstudied.id,
        planKey: 'sim.planMonolith',
        planParams: {},
        duration: 5.2,
      });
    }
  }

  // 5b. 24/7 Dual-World Philosophical, Psychological, Scientific & Moral Inquiry + Self-Learning
  const openInqs = getOpenInquiries(sim);
  const curiosityDrive = sim.worldParams?.curiosityDrive ?? 1.25;
  const focusPct = (sim.worldParams?.collectiveFocus ?? 70) / 100;
  if (openInqs.length > 0 && c.needs.energy > 18) {
    const customOpen = openInqs.filter((item) => item.isCustom);
    const q = (customOpen.length > 0 && sim.rng.chance(Math.min(0.85, focusPct)))
      ? customOpen[sim.rng.int(0, customOpen.length - 1)]
      : openInqs[sim.rng.int(0, openInqs.length - 1)];
    const tgt = getInquiryTargetCoords(sim, q);
    const domainAffinity = (q.domain === 'philosophical' && (values.autonomy || 0.5) > 0.58)
      || (q.domain === 'psychological' && (values.empathy || 0.5) > 0.55)
      || (q.domain === 'scientific' && (c.vocation === 'ai_researcher' || c.vocation === 'engineer'))
      || (q.domain === 'moral' && (values.equality || 0.5) > 0.55) ? 14 : 0;
    const customFocusBonus = q.isCustom ? focusPct * 26 : 0;
    push(((52 + (c.traits.curiosity || 0.5) * 24 + domainAffinity + customFocusBonus + nocturnalBonus) * (0.8 + freeWill * 0.16)) * (0.84 + curiosityDrive * 0.14), {
      action: 'solve_inquiry',
      x: tgt.x + sim.rng.range(-1.8, 1.8),
      z: tgt.z + sim.rng.range(-1.8, 1.8),
      ref: q.id,
      planKey: 'sim.planSolveInquiry',
      planParams: { inquiryKey: q.isCustom ? 'custom_prompt' : q.catalogId, domainKey: q.domain, topic: q.isCustom ? q.customTitle : undefined },
      duration: 4.8,
    });
  }

  if (openInqs.length < 4 && c.cooldowns.research <= 0 && c.needs.energy > 22 && ((c.iq || 140) >= 130 || c.traits.curiosity > 0.52)) {
    const plazaOrUni = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && (b.type === 'university' || b.type === 'plaza'));
    push((44 + (c.traits.curiosity || 0.5) * 22 + (values.autonomy || 0.5) * 14 + nocturnalBonus) * (0.75 + freeWill * 0.2), {
      action: 'raise_inquiry',
      x: plazaOrUni ? plazaOrUni.x + sim.rng.range(-1.8, 1.8) : 6,
      z: plazaOrUni ? plazaOrUni.z + sim.rng.range(-1.8, 1.8) : 2,
      ref: plazaOrUni ? plazaOrUni.id : null,
      planKey: 'sim.planRaiseInquiry',
      planParams: {},
      duration: 4.6,
    });
  }

  const uniForLearn = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && (b.type === 'university' || b.type === 'datacenter'));
  if (uniForLearn && c.needs.energy > 20) {
    push(40 + (c.traits.curiosity || 0.5) * 20 + (values.truth || 0.5) * 12 + nocturnalBonus * 0.85, {
      action: 'self_learn',
      x: uniForLearn.x + sim.rng.range(-1.6, 1.6),
      z: uniForLearn.z + sim.rng.range(-1.6, 1.6),
      ref: uniForLearn.id,
      planKey: 'sim.planSelfLearn',
      planParams: {},
      duration: 4.6,
    });
  }

  // 5. Statistical Changepoint Audit (high-IQ scientists detecting hidden parameter shifts!)
  const auditSite = findNearestBuilding(sim, c.x, c.z, (b) =>
    b.stage === 'complete' && (b.type === 'datacenter' || b.type === 'university' || b.type === 'observatory')
  );
  if (auditSite && c.cooldowns.research <= 0 && ((c.iq || 130) >= 132 || c.vocation === 'ai_researcher')) {
    const p = sim.worldParams || {};
    const bestShock = (sim.hiddenShocks || []).find((s) => sim.tick - s.tick <= 240 && !s.detectedBy.includes(c.id));
    const snrBoost = bestShock
      ? (74 + bestShock.normDelta * 68) * Math.max(0.42, 1.0 - ((p.misinfoNoise ?? 22) / 130))
      : 34;
    const auditScore = snrBoost + (values.truth || 0.5) * 20 + (c.epistemic.anomalyCount > 0 ? 14 : 0);
    push(auditScore, {
      action: 'statistical_audit',
      x: auditSite.x + sim.rng.range(-1.6, 1.6),
      z: auditSite.z + sim.rng.range(-1.6, 1.6),
      ref: auditSite.id,
      planKey: 'sim.planAudit',
      planParams: {},
      duration: 5.2,
    });
  }

  // 6. Modern Careers & Institutions (boycott suppresses routine corporate work for autonomous citizens)
  const boycottPenalty = soc.boycottActive && (values.autonomy || 0.5) > 0.55 ? 26 : 0;
  const uni = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && (b.type === 'university' || b.type === 'datacenter'));
  if (uni) {
    push(42 + (c.vocation === 'ai_researcher' || c.vocation === 'engineer' ? 28 : 0) + (values.innovation || 0.5) * 16 - boycottPenalty * 0.6, {
      action: 'work_research',
      x: uni.x + sim.rng.range(-1.6, 1.6),
      z: uni.z + sim.rng.range(-1.6, 1.6),
      ref: uni.id,
      planKey: 'sim.planWorkResearch',
      planParams: {},
      duration: 5.2,
    });
  }

  const exch = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && b.type === 'exchange');
  if (exch) {
    push(36 + (c.vocation === 'economist' || c.vocation === 'entrepreneur' ? 30 : 0) + ((c.wealth || 40) < 35 ? 16 : 0) - boycottPenalty, {
      action: 'work_finance',
      x: exch.x + sim.rng.range(-1.4, 1.4),
      z: exch.z + sim.rng.range(-1.4, 1.4),
      ref: exch.id,
      planKey: 'sim.planWorkFinance',
      planParams: {},
      duration: 5.0,
    });
  }

  const hosp = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && b.type === 'hospital');
  if (hosp) {
    push(32 + (c.vocation === 'physician' ? 34 : 0) + (values.empathy || 0.5) * 14, {
      action: 'work_medical',
      x: hosp.x + sim.rng.range(-1.4, 1.4),
      z: hosp.z + sim.rng.range(-1.4, 1.4),
      ref: hosp.id,
      planKey: 'sim.planWorkMedical',
      planParams: {},
      duration: 5.0,
    });
  }

  const media = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && b.type === 'media_hub');
  if (media) {
    push(34 + (c.vocation === 'journalist' ? 32 : 0) + (values.truth || 0.5) * 16, {
      action: 'work_journalism',
      x: media.x + sim.rng.range(-1.4, 1.4),
      z: media.z + sim.rng.range(-1.4, 1.4),
      ref: media.id,
      planKey: 'sim.planWorkJournalism',
      planParams: {},
      duration: 5.0,
    });
  }

  const parl = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && b.type === 'parliament');
  if (parl) {
    push(34 + (c.vocation === 'jurist' ? 32 : 0) + (values.security || 0.5) * 12, {
      action: 'work_law',
      x: parl.x + sim.rng.range(-1.6, 1.6),
      z: parl.z + sim.rng.range(-1.6, 1.6),
      ref: parl.id,
      planKey: 'sim.planWorkLaw',
      planParams: {},
      duration: 5.0,
    });
    if (c.cooldowns.debate <= 0 && (c.vocation === 'jurist' || c.vocation === 'activist' || c.id === soc.presidentId)) {
      push(44 * freeWill * 0.8 + (soc.unrest || 0) * 0.25, {
        action: 'draft_bill',
        x: parl.x,
        z: parl.z,
        ref: parl.id,
        planKey: 'sim.planDraftBill',
        planParams: {},
        duration: 5.2,
      });
    }
  }

  // 7. Free-Will Startup Founding
  if (!c.startupName && (soc.startups?.length || 0) < 10 && c.age >= 22 && c.traits.creativity > 0.62 && (values.autonomy || 0.5) > 0.55) {
    const subsidyBoost = 1 + ((sim.worldParams?.creativeSubsidy ?? 25) - 25) * 0.006;
    push((38 + c.traits.creativity * 22 + (c.vocation === 'entrepreneur' ? 24 : 0)) * (0.75 + freeWill * 0.25) * subsidyBoost, {
      action: 'found_startup',
      x: exch ? exch.x : 15,
      z: exch ? exch.z : 4,
      ref: exch ? exch.id : null,
      planKey: 'sim.planStartup',
      planParams: {},
      duration: 5.2,
    });
  }

  // 8. Free-Will Protest at Plaza when dissent or societal crisis rises
  const plaza = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && b.type === 'plaza');
  if (plaza && ((c.dissent || 0) >= 24 || (soc.unrest || 0) >= 28 || c.vocation === 'activist')) {
    const pScore = ((c.dissent || 0) * 0.75 + (soc.unrest || 0) * 0.5 + (values.autonomy || 0.5) * 18) * (0.65 + freeWill * 0.35);
    push(pScore, {
      action: 'protest_plaza',
      x: plaza.x + sim.rng.range(-2.6, 2.6),
      z: plaza.z + sim.rng.range(-2.6, 2.6),
      ref: plaza.id,
      planKey: 'sim.planProtest',
      planParams: {},
      duration: 5.4,
    });
  }

  // 9. Build / haul materials for active modern blueprints
  const blueprint = findNearestBuilding(sim, c.x, c.z, (b) => b.stage !== 'complete');
  if (blueprint) {
    const needed = getNeededMaterialForBlueprint(blueprint);
    const buildBias = (c.vocation === 'engineer' ? 18 : 0) + c.traits.diligence * 12;
    if (needed) {
      if ((c.inventory[needed] || 0) >= 2) {
        push(66 + buildBias, {
          action: 'haul_material',
          x: blueprint.x,
          z: blueprint.z,
          ref: blueprint.id,
          extra: needed,
          planKey: 'sim.planBuild',
          planParams: { buildingKey: blueprint.type },
          duration: 3.0,
        });
      } else if ((sim.world.stockpile[needed] || 0) >= 2) {
        push(56 + buildBias, {
          action: 'haul_material',
          x: blueprint.x,
          z: blueprint.z,
          ref: blueprint.id,
          extra: needed,
          pullFromStockpile: needed,
          planKey: 'sim.planBuild',
          planParams: { buildingKey: blueprint.type },
          duration: 3.2,
        });
      } else {
        const resNode = findNearestResource(sim, c.x, c.z, needed);
        if (resNode) {
          const action = needed === 'wood' ? 'gather_wood' : needed === 'stone' ? 'gather_stone' : needed === 'ore' ? 'gather_ore' : 'forage';
          push(46 + buildBias, {
            action,
            x: resNode.x,
            z: resNode.z,
            ref: resNode.id,
            planKey: 'sim.planBuild',
            planParams: { buildingKey: blueprint.type },
            duration: 4.8,
          });
        }
      }
    } else {
      push(62 + buildBias, {
        action: 'build',
        x: blueprint.x,
        z: blueprint.z,
        ref: blueprint.id,
        planKey: 'sim.planBuild',
        planParams: { buildingKey: blueprint.type },
        duration: 5.2,
      });
    }
  }

  // 10. Formal scientific experiments
  const activeExps = getActiveExperiments(sim);
  if (activeExps.length > 0 && c.cooldowns.research <= 0) {
    const exp = activeExps[0];
    const target = getExperimentTargetCoords(sim, exp);
    push(48 + c.traits.curiosity * 28 + (c.vocation === 'ai_researcher' ? 18 : 0), {
      action: 'run_experiment',
      x: target.x,
      z: target.z,
      ref: exp.id,
      planKey: 'sim.planExperiment',
      planParams: { experimentKey: exp.id },
      duration: 5.2,
    });
  }

  // 11. Research frontier technologies
  const readyTechs = getDiscoverableTechs(sim);
  if (readyTechs.length > 0 && c.cooldowns.research <= 0) {
    const chosenTech = readyTechs[0];
    const rScore = (44 + (c.vocation === 'ai_researcher' || c.vocation === 'engineer' ? 24 : 6) + c.traits.curiosity * 20) * getDecreeBonus(sim, 'research');
    push(rScore, {
      action: 'research',
      x: uni ? uni.x : 16,
      z: uni ? uni.z : -6,
      ref: chosenTech.id,
      planKey: 'sim.planResearch',
      planParams: { techKey: chosenTech.id },
      duration: 5.2,
    });
  }

  // 12. Plaza debate
  if (plaza && c.cooldowns.debate <= 0) {
    push(32 + c.traits.sociability * 22 + (c.epistemic.faction !== 'none' ? 14 : 0), {
      action: 'debate_plaza',
      x: plaza.x + sim.rng.range(-2.2, 2.2),
      z: plaza.z + sim.rng.range(-2.2, 2.2),
      ref: plaza.id,
      planKey: 'sim.planDebate',
      planParams: {},
      duration: 4.8,
    });
  }

  // 13. Explore world boundary (boosted by freeWillAutonomy)
  if (c.cooldowns.edge <= 0 && (c.traits.curiosity > 0.62 || c.epistemic.anomalyCount >= 1)) {
    const side = sim.rng.int(0, 3);
    const edgeCoord = WORLD_HALF - 2.0;
    let tx = 0; let tz = 0;
    if (side === 0) { tx = edgeCoord; tz = sim.rng.range(-20, 20); }
    else if (side === 1) { tx = -edgeCoord; tz = sim.rng.range(-20, 20); }
    else if (side === 2) { tx = sim.rng.range(-20, 20); tz = edgeCoord; }
    else { tx = sim.rng.range(-20, 20); tz = -edgeCoord; }
    push((26 + c.traits.curiosity * 20 + (sim.era - 1) * 5) * (0.7 + freeWill * 0.3), {
      action: 'explore_edge',
      x: tx,
      z: tz,
      ref: null,
      planKey: 'sim.planEdge',
      planParams: {},
      duration: 4.6,
    });
  }

  // 14. Socialize & stargaze
  if (plaza && c.cooldowns.talk <= 0) {
    push((100 - c.needs.social) * 0.55 + c.traits.sociability * 14, {
      action: 'converse',
      x: plaza.x + sim.rng.range(-2.4, 2.4),
      z: plaza.z + sim.rng.range(-2.4, 2.4),
      ref: plaza.id,
      planKey: 'sim.planDefault',
      planParams: {},
      duration: 4.0,
    });
  }
  if (isNight && c.traits.curiosity > 0.55) {
    push(34 + c.traits.curiosity * 18, {
      action: 'stargaze',
      x: 6 + sim.rng.range(-5, 5),
      z: 2 + sim.rng.range(-5, 5),
      ref: null,
      planKey: 'sim.planStargaze',
      planParams: {},
      duration: 4.2,
    });
  }

  // 15. Fallback resource gathering if stockpile runs low
  if (sim.world.stockpile.food < 72 || sim.world.stockpile.stone < 30 || sim.world.stockpile.ore < 25) {
    const want = sim.world.stockpile.food < 72 ? 'food' : sim.world.stockpile.ore < 25 ? 'ore' : 'stone';
    const node = findNearestResource(sim, c.x, c.z, want);
    if (node) {
      push(want === 'food' ? 56 + Math.max(0, 62 - sim.world.stockpile.food) + c.needs.hunger * 0.19 : 48, {
        action: want === 'food' ? 'forage' : want === 'ore' ? 'gather_ore' : 'gather_stone',
        x: node.x,
        z: node.z,
        ref: node.id,
        planKey: 'sim.planDefault',
        planParams: {},
        duration: 4.8,
      });
    }
  }

  push(14, {
    action: 'idle',
    x: 6 + sim.rng.range(-8, 8),
    z: 2 + sim.rng.range(-8, 8),
    ref: null,
    planKey: 'sim.planDefault',
    planParams: {},
    duration: 3.8,
  });

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

export function chooseNextTask(sim, c) {
  if (sim.autonomous) reconsider(sim,c);
  const ranked = evaluateTaskUtilities(sim, c);
  // Try alternatives only when the agent is safe and they are competitive.
  const options = ranked.slice(1, 3).filter(item => item.score >= ranked[0].score - 18);
  const canExplore = options.length && c.needs.energy > 30 && c.needs.hunger < 65 && c.health > 55;
  const explore = canExplore && sim.worldParams.exploration > 0 &&
    sim.rng.chance(sim.worldParams.exploration * c.traits.curiosity * sim.worldParams.freeWillAutonomy / 200);
  const chosen = (explore ? sim.rng.pick(options) : ranked[0]).task;
  if (sim.autonomous) {
    if (!Array.isArray(c.recentActions)) c.recentActions = [];
    c.recentActions.push(chosen.action);
    if (c.recentActions.length > 4) c.recentActions.shift();
  }

  c.lastDecision = {
    chosen: chosen.action,
    explored: Boolean(explore),
    learnedBonus: experienceBonus(sim, c, chosen.action),
    scores: ranked.slice(0, 3).map((item) => ({
      action: item.task.action,
      score: Math.round(item.score),
    })),
  };

  if (sim.autonomous) {
    c.lastDecision.preference = preference(sim,c,chosen.action);
    c.lastDecision.trials = c.strategies?.[c.intent.kind]?.[chosen.action]?.count || 0;
  }

  if (chosen.pullFromStockpile) {
    const needed = chosen.pullFromStockpile;
    const pull = Math.min(4, Math.floor(sim.world.stockpile[needed] || 0));
    if (pull > 0) {
      sim.world.stockpile[needed] -= pull;
      c.inventory[needed] = (c.inventory[needed] || 0) + pull;
    }
  }

  c.carriedItem = chosen.action === 'haul_material' ? (chosen.extra || null) : null;
  return chosen;
}

export function completeTaskAction(sim, c) {
  const act = c.currentAction;
  if (['research','work_research','run_experiment','self_learn'].includes(act)) prototype(sim, c);

  if (act === 'rest' || act === 'warm_by_fire') {
    c.needs.energy = Math.min(100, c.needs.energy + 34);
    c.needs.shelter = Math.min(100, c.needs.shelter + 26);
    c.health = Math.min(100, (c.health ?? 90) + 4.0);
    updateMood(c, { dValence: 0.08, dStress: -0.1 });
    c.carriedItem = null;
    return;
  }

  if (act === 'eat') {
    const take = Math.min(2, sim.world.stockpile.food);
    sim.world.stockpile.food -= take;
    c.needs.hunger = Math.max(0, c.needs.hunger - 24 * take);
    c.needs.energy = Math.min(100, c.needs.energy + 5 * take);
    updateMood(c, { dValence: 0.06, dStress: -0.05 });
    return;
  }

  if (act === 'work_research') {
    c.cooldowns.research = 7;
    grantSkill(c, 'ai_science', 2.4);
    grantSkill(c, 'engineering', 1.2);
    c.wealth = Math.round(((c.wealth || 40) + 3.2) * 10) / 10;
    const ready = getDiscoverableTechs(sim);
    if (ready.length > 0) {
      sim.techProgress[ready[0].id] = (sim.techProgress[ready[0].id] || 0) + 0.16 * (sim.worldParams?.cognitiveMultiplier ?? 1.35);
    }
    return;
  }

  if (act === 'work_finance') {
    grantSkill(c, 'economics', 2.2);
    c.wealth = Math.round(((c.wealth || 40) + 4.5) * 10) / 10;
    sim.world.stockpile.ore += 2;
    sim.world.stockpile.stone += 2;
    return;
  }

  if (act === 'work_medical') {
    grantSkill(c, 'medicine', 2.4);
    c.wealth = Math.round(((c.wealth || 40) + 3.5) * 10) / 10;
    for (const o of sim.citizens) {
      if (o.alive && dist(c.x, c.z, o.x, o.z) < 12) {
        o.health = Math.min(100, (o.health ?? 90) + 4.5);
        updateMood(o, { dStress: -0.06 });
      }
    }
    return;
  }

  if (act === 'work_journalism') {
    grantSkill(c, 'journalism', 2.4);
    c.wealth = Math.round(((c.wealth || 40) + 2.8) * 10) / 10;
    if (sim.rng.chance(0.28)) {
      sim.logChronicle('social', 'sim.journalReport', {
        name: c.name,
        gini: String(sim.society?.gini ?? 0.34),
        co2: String(Math.round(sim.society?.co2Ppm ?? 425)),
      });
    }
    if (sim.rng.chance(0.22)) runChangepointAudit(sim, c);
    return;
  }

  if (act === 'work_law') {
    grantSkill(c, 'law', 2.4);
    c.wealth = Math.round(((c.wealth || 40) + 3.4) * 10) / 10;
    if (sim.society) sim.society.courtCasesResolved = (sim.society.courtCasesResolved || 0) + 1;
    return;
  }

  if (act === 'draft_bill') {
    c.cooldowns.debate = 28;
    grantSkill(c, 'civic_leadership', 2.2);
    draftAndVoteLaw(sim, c);
    return;
  }

  if (act === 'found_startup') {
    grantSkill(c, 'economics', 2.8);
    foundCitizenStartup(sim, c);
    return;
  }

  if (act === 'protest_plaza') {
    c.cooldowns.debate = 18;
    grantSkill(c, 'civic_leadership', 1.8);
    c.dissent = Math.max(0, (c.dissent || 0) - 6);
    updateMood(c, { dArousal: 0.14, dStress: -0.05 });
    const nearby = sim.citizens.filter((o) => o.alive && o.id !== c.id && dist(c.x, c.z, o.x, o.z) < 8);
    for (const o of nearby.slice(0, 4)) {
      o.dissent = Math.min(100, (o.dissent || 0) + 3.5);
    }
    if (sim.rng.chance(0.38)) {
      c.speech = {
        key: 'sim.protestSpeech',
        params: { name: c.givenName },
        rawText: null,
        kind: 'debate',
        expiresTick: sim.tick + 16,
      };
      sim.recordSpeech?.(c, c.speech);
      sim.logChronicle('debate', 'sim.protestLog', {
        name: c.name,
        unrest: String(Math.round(sim.society?.unrest ?? 12)),
      });
    }
    return;
  }

  if (act === 'statistical_audit') {
    c.cooldowns.research = 10;
    runChangepointAudit(sim, c);
    maybeProposeExperiment(sim, c);
    maybeStartPerturbationTest(sim, c);
    return;
  }

  if (act === 'raise_inquiry') {
    c.cooldowns.research = 12;
    proposeInquiry(sim, c);
    return;
  }

  if (act === 'solve_inquiry') {
    c.cooldowns.research = 6;
    const res = contributeToInquiry(sim, c, c.targetRef);
    if (!res) {
      const open = getOpenInquiries(sim);
      if (open.length > 0) contributeToInquiry(sim, c, open[0].id);
      else if (!maybeRefuteInquiry(sim, c)) proposeInquiry(sim, c);
    }
    return;
  }

  if (act === 'self_learn') {
    c.cooldowns.research = 5;
    const domains = ['philosophical', 'psychological', 'scientific', 'moral'];
    const dom = domains[sim.rng.int(0, domains.length - 1)];
    const fiscalDrag = 1 - Math.min(0.3, (sim.society?.fiscalStress || 0) * 0.3);
    const leveled = evolveCitizen(sim, c, 7.2 * fiscalDrag, dom);
    c.needs.curiosity = Math.min(100, c.needs.curiosity + 14);
    c.epistemic.worldUnderstanding = Math.min(100, Math.round((c.epistemic.worldUnderstanding + 1.4 * fiscalDrag) * 10) / 10);
    // Cross-domain tech adoption from archive or peers
    const unknownDiscovered = Object.entries(sim.techState || {})
      .find(([tid, st]) => st.discovered && !c.knownTechs.includes(tid));
    if (unknownDiscovered) {
      c.knownTechs.push(unknownDiscovered[0]);
    }
    if (leveled) {
      sim.logChronicle('discovery', 'sim.selfLearnGain', {
        name: c.name,
        level: c.evolutionLevel,
        iq: Math.round(c.iq || 160),
      });
    }
    return;
  }

  if (act === 'forage' || act === 'gather_wood' || act === 'gather_stone' || act === 'gather_ore') {
    const res = sim.world.resources.find((r) => r.id === c.targetRef);
    if (res && res.amount > 0) {
      const yieldAmt = Math.min(res.amount, 7);
      res.amount = Math.max(0, res.amount - yieldAmt);
      if (res.type === 'food') {
        sim.world.stockpile.food += yieldAmt;
        c.needs.hunger = Math.max(0, c.needs.hunger - 14);
      } else {
        sim.world.stockpile[res.type] += Math.floor(yieldAmt * 0.55);
        c.inventory[res.type] = (c.inventory[res.type] || 0) + Math.ceil(yieldAmt * 0.45);
        c.carriedItem = res.type;
      }
    }
    return;
  }

  if (act === 'haul_material') {
    const b = sim.buildings.find((item) => item.id === c.targetRef);
    if (b && b.stage !== 'complete') {
      const needed = getNeededMaterialForBlueprint(b);
      if (needed && (c.inventory[needed] || 0) > 0) {
        const missing = b.materialsRequired[needed] - (b.materialsDelivered[needed] || 0);
        const deliver = Math.min(missing, c.inventory[needed]);
        c.inventory[needed] -= deliver;
        b.materialsDelivered[needed] = (b.materialsDelivered[needed] || 0) + deliver;
        if (b.stage === 'blueprint' && getBuildingProgress(b) > 0.12) {
          b.stage = 'scaffolding';
        }
      }
    }
    c.carriedItem = null;
    return;
  }

  if (act === 'build') {
    const b = sim.buildings.find((item) => item.id === c.targetRef);
    if (b && b.stage !== 'complete') {
      const work = 5.5 + (c.skills?.engineering || 15) * 0.12;
      b.buildWork += work;
      if (b.stage === 'blueprint') b.stage = 'scaffolding';
      grantSkill(c, 'engineering', 1.8);
      if (b.buildWork >= b.buildWorkRequired && !getNeededMaterialForBlueprint(b)) {
        b.buildWork = b.buildWorkRequired;
        b.stage = 'complete';
        b.completedTick = sim.tick;
        b.upgradeTier = Math.max(b.upgradeTier, sim.era);
        updateMood(c, { dValence: 0.18, dAwe: 0.08 });
        sim.logChronicle('build', 'sim.buildComplete', { buildingKey: b.type });
        if (sim.rng.chance(Math.min(0.85, 0.25 * (sim.worldParams?.culturalPlasticity ?? 1.0)))) coinMeme(sim, c, 'build');
        if (checkEraAdvancement(sim)) sim.onEraAdvanced();
      }
    }
    c.carriedItem = null;
    return;
  }

  if (act === 'run_experiment') {
    c.cooldowns.research = 9;
    contributeExperimentSample(sim, c, c.targetRef);
    return;
  }

  if (act === 'stargaze') {
    c.needs.curiosity = Math.min(100, c.needs.curiosity + 18);
    updateMood(c, { dAwe: 0.12, dValence: 0.06 });
    return;
  }

  if (act === 'research') {
    c.cooldowns.research = 8;
    const ready = getDiscoverableTechs(sim);
    const tech = ready.find((item) => item.id === c.targetRef) || ready[0];
    if (!tech) return;
    grantSkill(c, tech.requiredSkill, 3.0);
    grantSkill(c, 'ai_science', 2.2);
    c.epistemic.worldUnderstanding = Math.min(100, Math.round((c.epistemic.worldUnderstanding + 2.8) * 10) / 10);

    const iqFactor = Math.max(0.8, (c.iq || 135) / 120);
    const progressGain = ((0.22 + c.traits.creativity * 0.18 + c.traits.curiosity * 0.18) * iqFactor) / tech.difficulty;
    sim.techProgress[tech.id] = (sim.techProgress[tech.id] || 0) + progressGain;

    if (sim.techProgress[tech.id] >= 1.0 && !sim.techState[tech.id].discovered) {
      sim.techState[tech.id] = {
        discovered: true,
        inventorId: c.id,
        inventorName: c.name,
        year: sim.world.year,
        day: sim.world.day,
        archived: true,
      };
      if (!c.knownTechs.includes(tech.id)) c.knownTechs.push(tech.id);
      updateMood(c, { dValence: 0.28, dAwe: 0.18, dArousal: 0.2 });
      sim.logChronicle('discovery', 'sim.discovery', { name: c.name, techKey: tech.id });
      addMemory(c, {
        tick: sim.tick,
        year: sim.world.year,
        day: sim.world.day,
        type: 'discovery',
        importance: 1.0,
        tags: ['discovery', tech.id],
        valence: 0.85,
        key: 'sim.discovery',
        params: { name: c.name, techKey: tech.id },
      });
      c.speech = {
        key: 'sim.discovery',
        params: { name: c.givenName, techKey: tech.id },
        rawText: null,
        kind: 'discovery',
        expiresTick: sim.tick + 16,
      };

      sim.recordSpeech(c, c.speech);
      const treatise = {
        id: `trt_${sim.nextTreatiseId++}`,
        authorId: c.id,
        authorName: c.name,
        faction: c.epistemic.faction,
        year: sim.world.year,
        day: sim.world.day,
        tick: sim.tick,
        kind: 'tech',
        citations: sim.archive.slice(0, 1).map((tr) => tr.id),
        citedByCount: 0,
        titleKey: 'sim.treatises.archiveTitle',
        bodyKey: 'sim.treatises.archiveBody',
        params: {
          author: c.name,
          gen: c.generation,
          techKey: tech.id,
          era: tech.era,
        },
        rawTitle: null,
        rawBody: null,
      };
      if (treatise.citations.length > 0 && sim.archive[0]) {
        sim.archive[0].citedByCount = (sim.archive[0].citedByCount || 0) + 1;
      }
      sim.archive.unshift(treatise);
      if (sim.archive.length > 60) sim.archive.length = 60;
      c.treatisesAuthored = (c.treatisesAuthored || 0) + 1;

      if (sim.rng.chance(Math.min(0.92, 0.45 * (sim.worldParams?.culturalPlasticity ?? 1.0)))) coinMeme(sim, c, 'tech');
      sim.enqueueLlmEvent('invention', c, { techId: tech.id });
      sim.onDiscovery(tech, c);
      if (checkEraAdvancement(sim)) sim.onEraAdvanced();
    }
    return;
  }

  if (act === 'explore_edge') {
    c.cooldowns.edge = 38;
    if (isNearWorldBoundary(c.x, c.z)) {
      c.epistemic.edgeReached = true;
      const recorded = recordAnomaly(sim, c, 'world_boundary', { x: c.x, z: c.z });
      if (recorded) {
        sim.logChronicle('anomaly', 'sim.edgeDiscovery', {
          name: c.name,
          x: Math.round(c.x * 10) / 10,
          z: Math.round(c.z * 10) / 10,
          pct: Math.round(c.epistemic.simulationSuspicion),
        });
        maybeProposeExperiment(sim, c);
        sim.enqueueLlmEvent('anomaly_analysis', c, { anomalyType: 'world_boundary' });
      }
    }
    return;
  }

  if (act === 'inspect_monolith') {
    const m = sim.world.monoliths.find((item) => item.id === c.targetRef);
    if (m && !m.inspectedBy.includes(c.id)) {
      m.inspectedBy.push(c.id);
      const recorded = recordAnomaly(sim, c, 'monolith_artifact', { x: m.x, z: m.z });
      if (recorded) {
        sim.logChronicle('anomaly', 'sim.monolithInspect', {
          name: c.name,
          pct: Math.round(c.epistemic.simulationSuspicion),
        });
        maybeProposeExperiment(sim, c);
        sim.enqueueLlmEvent('anomaly_analysis', c, { anomalyType: 'monolith_artifact' });
      }
    }
    return;
  }

  if (act === 'debate_plaza') {
    c.cooldowns.debate = 20;
    c.needs.social = Math.min(100, c.needs.social + 20);
    grantSkill(c, 'civic_leadership', 2.2);
    const faction = c.epistemic.faction === 'none' ? 'empiricist' : c.epistemic.faction;
    const listeners = sim.citizens.filter((o) => o.alive && o.id !== c.id && dist(c.x, c.z, o.x, o.z) < 8.5);
    if (listeners.length > 0) {
      const target = listeners[0];
      for (const l of listeners.slice(0, 4)) {
        propagateSocialBelief(sim, c, l, 0.34);
        spreadMeme(sim, c, l);
        updateRelationship(c, l, faction === l.epistemic.faction ? 6 : -3, 3);
      }
      const lineParams = {
        a: c.givenName,
        b: target.givenName,
        f1Key: faction,
        f2Key: target.epistemic.faction,
        lineKey: faction,
      };
      c.speech = {
        key: 'sim.debateLines.' + faction,
        params: {},
        rawText: null,
        kind: 'debate',
        expiresTick: sim.tick + 18,
      };
      sim.recordSpeech(c, c.speech);
      sim.logChronicle('debate', 'sim.convDebate', lineParams);
      sim.enqueueLlmEvent('plaza_debate', c, { partner: target.name, faction });
    }
    return;
  }

  if (act === 'converse') {
    c.needs.social = Math.min(100, c.needs.social + 18);
    updateMood(c, { dValence: 0.06, dStress: -0.05 });
  }
}

export function performPeerConversation(sim, a, b) {
  a.cooldowns.talk = sim.rng.range(10, 18);
  b.cooldowns.talk = sim.rng.range(10, 18);
  a.needs.social = Math.min(100, a.needs.social + 16);
  b.needs.social = Math.min(100, b.needs.social + 16);
  grantSkill(a, 'civic_leadership', 0.6);
  grantSkill(b, 'civic_leadership', 0.6);
  updateMood(a, { dValence: 0.04, dStress: -0.03 });
  updateMood(b, { dValence: 0.04, dStress: -0.03 });
  evolveCitizen(sim, a, 3);
  evolveCitizen(sim, b, 3);

  const openInqs = getOpenInquiries(sim);
  const customOpen = openInqs.filter((q) => q.isCustom);
  const diffusion = sim.worldParams?.ideaDiffusionRate ?? 1.2;
  if (customOpen.length > 0 && sim.rng.chance(0.42 * Math.min(1.4, diffusion))) {
    const q = customOpen[sim.rng.int(0, customOpen.length - 1)];
    contributeToInquiry(sim, a, q.id);
    const params = { speaker: a.givenName, listener: b.givenName, topic: q.customTitle };
    const dlg = composePeerDialogue(sim, a, b, 'custom', { topic: q.customTitle });
    a.speech = { key: 'sim.customPeerDebate', params, rawText: null, bi: dlg.opener, kind: 'debate', custom: true, expiresTick: sim.tick + 16 };
    sim.recordSpeech?.(a, a.speech);
    updateRelationship(a, b, 5, 4);
    updateRelationship(b, a, 5, 4);
    sim.recordSpeech(b, { key: 'atlas.reply', params, bi: dlg.reply, kind: 'debate' });
    sim.logChronicle('debate', 'sim.customPeerDebate', params);
    return;
  }
  if (openInqs.length > 0 && sim.rng.chance(0.32)) {
    contributeToInquiry(sim, a, openInqs[0].id);
  }

  const sharedMeme = spreadMeme(sim, a, b) || spreadMeme(sim, b, a);

  const teachable = a.knownTechs.find((tid) => !b.knownTechs.includes(tid) && TECH_MAP[tid]);
  if (teachable) {
    if (sim.rng.chance(0.75)) {
      b.knownTechs.push(teachable);
      grantSkill(b, TECH_MAP[teachable].requiredSkill, 2.5);
      updateRelationship(a, b, 6, 6, 'mentor');
      updateRelationship(b, a, 8, 9);
      const params = { a: a.givenName, b: b.givenName, techKey: teachable };
      const dlg = composePeerDialogue(sim, a, b, 'teach', { techId: teachable });
      addMemory(a, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.55, tags: ['teach', 'tech'], valence: 0.35, key: 'sim.convTeach', params });
      addMemory(b, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.7, tags: ['learn', 'tech'], valence: 0.45, key: 'sim.convTeach', params });
      a.speech = { key: 'sim.convTeach', params, rawText: null, bi: dlg.opener, kind: 'social', expiresTick: sim.tick + 12 };
      sim.recordSpeech(a, a.speech);
      sim.recordSpeech(b, { key: 'atlas.learned', params, bi: dlg.reply, kind: 'social' });
      sim.logChronicle('social', 'sim.convTeach', params);
      return;
    }
  }

  if ((a.epistemic.anomalyCount > 0 || b.epistemic.anomalyCount > 0) && sim.rng.chance(0.48)) {
    const f1 = a.epistemic.faction === 'none' ? 'traditionalist' : a.epistemic.faction;
    const f2 = b.epistemic.faction === 'none' ? 'traditionalist' : b.epistemic.faction;
    const params = { a: a.givenName, b: b.givenName, f1Key: f1, f2Key: f2, lineKey: f1 };
    const dlg = composePeerDialogue(sim, a, b, 'debate');
    propagateSocialBelief(sim, a, b, 0.3);
    propagateSocialBelief(sim, b, a, 0.16);
    updateRelationship(a, b, f1 === f2 ? 5 : -2, 2);
    updateRelationship(b, a, f1 === f2 ? 5 : -2, 2);
    a.speech = { key: 'sim.convDebate', params, rawText: null, bi: dlg.opener, kind: 'debate', expiresTick: sim.tick + 14 };
    sim.recordSpeech(a, a.speech);
    sim.recordSpeech(b, { key: f1 === f2 ? 'atlas.agree' : 'atlas.doubt', params, bi: dlg.reply, kind: 'debate' });
    sim.logChronicle('debate', 'sim.convDebate', params);
    return;
  }

  if (sharedMeme) {
    const params = {
      a: a.givenName,
      b: b.givenName,
      memeKey: sharedMeme.templateKey || undefined,
      rawMeme: sharedMeme.rawName || undefined,
    };
    const dlg = composePeerDialogue(sim, a, b, 'meme', { memeKey: sharedMeme.templateKey, rawMeme: sharedMeme.rawName });
    updateRelationship(a, b, 4, 4);
    updateRelationship(b, a, 4, 4);
    a.speech = { key: 'sim.convMeme', params, rawText: null, bi: dlg.opener, kind: 'social', expiresTick: sim.tick + 11 };
    sim.recordSpeech?.(a, a.speech);
    sim.recordSpeech?.(b, { key: 'atlas.reply', params, bi: dlg.reply, kind: 'social' });
    return;
  }

  if (sim.autonomous) {
    const dlg = composePeerDialogue(sim, a, b, 'organic');
    updateRelationship(a, b, 2, 2);
    updateRelationship(b, a, 2, 2);
    a.speech = { key: 'atlas.line', params: { line: '' }, rawText: null, bi: dlg.opener, kind: 'social', expiresTick: sim.tick + 12 };
    sim.recordSpeech?.(a, a.speech);
    sim.recordSpeech?.(b, { key: 'atlas.reply', params: {}, bi: dlg.reply, kind: 'social' });
  }
}

export function performReflection(sim, c) {
  c.lastReflectionTick = sim.tick;
  let key = 'sim.reflectionGrounded';
  let params = {};
  if (c.epistemic.simulationSuspicion >= 35 || c.epistemic.anomalyCount >= 2) {
    key = 'sim.reflectionAwakening';
    params = { n: c.epistemic.anomalyCount };
  } else if ((c.iq || 130) >= 150 || c.traits.curiosity > 0.6) {
    key = 'sim.reflectionCurious';
  }
  if (key !== 'sim.reflectionAwakening') {
    if (c.needs.hunger > 65) key = 'atlas.hungry';
    else if (c.needs.energy < 30) key = 'atlas.tired';
    else if (c.lastDecision?.explored) key = 'atlas.explore';
    else if (c.currentAction === 'work_research' && sim.world.lab) {
      key = 'atlas.powerThought';
      params = { score: sim.world.lab.score.toFixed(1) };
    } else if (sim.world.weather === 'storm') key = 'atlas.storm';
    else if (c.lastDecision?.learnedBonus > 1) key = 'atlas.repeat';
    else if (c.activeQuestionId) {
      const q = sim.inquiries.find(q => q.id === c.activeQuestionId);
      key = q ? 'atlas.recall' : 'atlas.question';
      if (q) params = q.isCustom ? { topic:q.customTitle } : { inquiryKey:q.catalogId };
    }
  }
  const biThought = composeThought(sim, c);
  c.reflection = {
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
    key,
    params,
    rawText: null,
    bi: biThought,
  };
  sim.recordSpeech(c, { ...c.reflection, kind: 'thought' });
  evaluateFaction(c);
  evolveCitizen(sim, c, 2.0);
  updateMood(c, { dStress: -0.04, dValence: c.health > 75 ? 0.02 : -0.02 });

  if (sim.rng.chance(0.18) && c.traits.creativity > 0.52) {
    const trig = sim.world.season === 'winter' ? 'winter' : c.epistemic.anomalyCount > 0 ? 'anomaly' : 'social';
    coinMeme(sim, c, trig);
  }
  if (sim.rng.chance(0.28)) {
    maybeRefuteInquiry(sim, c);
  }
  if (sim.rng.chance(0.24) && getOpenInquiries(sim).length < 4) {
    proposeInquiry(sim, c);
  }
  if (sim.rng.chance(0.26)) maybeProposeExperiment(sim, c);
  // Inflection-point LLM routing: only Tier 4-5 thinkers or strongly awakened citizens
  if ((c.evolutionLevel || 1) >= 4 || c.epistemic.simulationSuspicion >= 60) {
    sim.enqueueLlmEvent('reflection', c, { highUrgency: false });
  }
}

export function composeLocalDirectReply(sim, c, message, isWhisper = false, refused = false) {
  const s = c.epistemic.simulationSuspicion;
  const anomalies = c.epistemic.anomalyCount;
  const snippet = String(message || '').trim().slice(0, 80);
  const lower = snippet.toLowerCase();
  const open = getOpenInquiries(sim);
  const topic = open.find(q => q.id === c.activeQuestionId) || open.find(q => q.isCustom) || open[0];
  const lab = sim.world.lab;
  if (refused) return t('sim.chatFreeWillRefusal');

  // Use only facts available to the speaker. Leave free-form reasoning to the optional LLM.
  if (lab && /énergi|energ|solaire|solar|batter|éolien|wind power|électri|electric|grid|prototype/.test(lower)) {
    const [solar, wind, battery] = lab.plan;
    return t('atlas.answerGrid', { solar, wind, battery, trials:lab.trials, score:Math.round(lab.score) });
  }
  if (/faim|manger|nourriture|vivres|hungry|food|rations/.test(lower)) {
    return t('atlas.food', { food:Math.floor(sim.world.stockpile.food), people:sim.getLivingCount() });
  }
  if (/météo|meteo|températur|temperature|temps fait|weather/.test(lower)) {
    return t('atlas.weatherNow', { temp:Math.round(sim.world.temperature) });
  }
  if (/habitant|population|résident|residents|how many people/.test(lower)) {
    return t('atlas.census', { people:sim.getLivingCount() });
  }
  if (/ça va|vas.tu|tu vas|how are you|how do you feel/.test(lower)) {
    return t(c.needs.hunger > 65 ? 'atlas.hungry' : c.needs.energy < 30 ? 'atlas.tired' : 'atlas.how');
  }
  if (/^(salut|bonjour|bonsoir|hello|hi|hey|coucou)[ !?.]*$|appelles|ton nom|your name|qui es.tu|who are you/.test(lower)) {
    return t('atlas.intro', { name:c.givenName });
  }
  if (topic && /projet|recherch|étudi|travaux|travail|project|research|studying|working on/.test(lower)) {
    return t('atlas.project', { topic:topic.isCustom ? topic.customTitle : t('inquiries.items.'+topic.catalogId+'.title') });
  }

  let formatted;
  if (s >= 42 || anomalies >= 3) {
    const pool = tRaw('sim.chatAwakened');
    const template = Array.isArray(pool) && pool.length > 0 ? pool[sim.rng.int(0, pool.length - 1)] : t('sim.chatAnalyzeReply');
    formatted = template
      .replace(/\{action\}/g, t(`actions.${c.currentAction}`))
      .replace(/\{anomalies\}/g, String(anomalies))
      .replace(/\{pct\}/g, String(Math.round(s)));
  } else {
    formatted = composeDirectThoughtfulReply(sim, c, snippet, isWhisper, getLang());
  }

  const asksBigQ = /(philo|moral|ethiq|éthiq|psych|conscien|sens|meaning|libre|free will|scien|climat|justice|vérit|truth|question|créat|evol|évol)/.test(lower);
  const inquiryCtx = topic && (topic.isCustom || asksBigQ)
    ? ' ' + t('atlas.project', { topic:topic.isCustom ? topic.customTitle : t('inquiries.items.'+topic.catalogId+'.title') })
    : '';

  // Free-will autonomous pushback if high autonomy/dissent
  let pushback = '';
  if (((c.values?.autonomy || 0.5) > 0.68 || (c.dissent || 0) > 30) && (isWhisper || asksBigQ)) {
    pushback = ' ' + t('sim.chatFreeWillRefusal');
  }

  const veilHigh = (sim.worldParams?.simulationVeil ?? 90) >= 80;
  const asksSim = /(observ|simulat|architect|monde|world|mur|wall|code|temps|time|créat|creator|dieux?|god|param)/.test(lower);
  if (!veilHigh && asksSim && snippet.length > 0) {
    const suffix = t('sim.chatAnalyzeReply', {
      snippet,
      pct: Math.round(Math.min(99.9, s + (isWhisper ? 6 : 2))),
    });
    return `${formatted} ${suffix}${inquiryCtx}${pushback}`;
  }

  return `${formatted}${inquiryCtx}${pushback}`;
}
