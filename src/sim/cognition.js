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
} from './experiments.js';
import { t, tRaw } from '../i18n/index.js';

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
  const isNight = (sim.world.dayProgress > 0.78 || sim.world.dayProgress < 0.14);
  const shelterDecree = getDecreeBonus(sim, 'shelter');
  const foodDecree = getDecreeBonus(sim, 'food');
  const researchDecree = getDecreeBonus(sim, 'research');
  const edgeDecree = getDecreeBonus(sim, 'edge');
  const expDecree = getDecreeBonus(sim, 'experiment');

  const push = (score, task) => {
    candidates.push({ score: Math.round((score + sim.rng.range(0, 6)) * 10) / 10, task });
  };

  // 1. Rest
  const shelter = findNearestBuilding(sim, c.x, c.z, (b) =>
    b.stage === 'complete' && (b.type === 'house' || b.type === 'shelter' || b.type === 'campfire')
  );
  const restScore = (100 - c.needs.energy) * 1.1 + (isNight ? 20 : 0) + ((c.health || 90) < 60 ? 22 : 0) * shelterDecree;
  push(c.needs.energy < 28 ? restScore + 35 : restScore * 0.65, {
    action: 'rest',
    x: shelter ? shelter.x : 4,
    z: shelter ? shelter.z : 2,
    ref: shelter ? shelter.id : null,
    planKey: 'sim.planDefault',
    planParams: {},
    duration: 5.5,
  });

  // 2. Warm by fire in cold/winter weather
  const campfire = findNearestBuilding(sim, c.x, c.z, (b) =>
    b.stage === 'complete' && (b.type === 'campfire' || b.type === 'house')
  );
  if (campfire && (isCold || c.needs.shelter < 42)) {
    const warmScore = ((isCold ? 55 : 25) + (100 - c.needs.shelter) * 0.6) * shelterDecree;
    push(warmScore, {
      action: 'warm_by_fire',
      x: campfire.x + sim.rng.range(-1.4, 1.4),
      z: campfire.z + sim.rng.range(-1.4, 1.4),
      ref: campfire.id,
      planKey: 'sim.planWarm',
      planParams: {},
      duration: 4.5,
    });
  }

  // 3. Eat / forage if hungry
  if (sim.world.stockpile.food >= 2) {
    const eatTarget = findNearestBuilding(sim, c.x, c.z, (b) =>
      b.stage === 'complete' && (b.type === 'granary' || b.type === 'campfire')
    );
    push(c.needs.hunger > 70 ? 96 + (c.needs.hunger - 70) : c.needs.hunger * 0.55, {
      action: 'eat',
      x: eatTarget ? eatTarget.x : 4,
      z: eatTarget ? eatTarget.z : 2,
      ref: eatTarget ? eatTarget.id : null,
      planKey: 'sim.planDefault',
      planParams: {},
      duration: 3.4,
    });
  }

  // 4. Inspect unstudied Monolith
  if (sim.world.monoliths.length > 0 && c.traits.curiosity > 0.3) {
    const unstudied = sim.world.monoliths.find((m) => !m.inspectedBy.includes(c.id));
    if (unstudied) {
      const mScore = 62 + c.traits.curiosity * 32 + (c.epistemic.anomalyCount > 0 ? 18 : 0) + (c.ambition === 'decode_reality' ? 16 : 0);
      push(mScore, {
        action: 'inspect_monolith',
        x: unstudied.x,
        z: unstudied.z,
        ref: unstudied.id,
        planKey: 'sim.planMonolith',
        planParams: {},
        duration: 5.5,
      });
    }
  }

  // 5. Build or haul material for active blueprints
  const blueprint = findNearestBuilding(sim, c.x, c.z, (b) => b.stage !== 'complete');
  if (blueprint) {
    const needed = getNeededMaterialForBlueprint(blueprint);
    const buildBias = (c.vocation === 'builder' || c.vocation === 'artisan' ? 22 : 0)
      + (c.ambition === 'master_craft' ? 14 : 0)
      + c.traits.diligence * 16;
    if (needed) {
      if ((c.inventory[needed] || 0) >= 2) {
        push(76 + buildBias, {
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
        push(66 + buildBias, {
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
          push(58 + buildBias, {
            action,
            x: resNode.x,
            z: resNode.z,
            ref: resNode.id,
            planKey: 'sim.planBuild',
            planParams: { buildingKey: blueprint.type },
            duration: 5.2,
          });
        }
      }
    } else {
      push(70 + buildBias, {
        action: 'build',
        x: blueprint.x,
        z: blueprint.z,
        ref: blueprint.id,
        planKey: 'sim.planBuild',
        planParams: { buildingKey: blueprint.type },
        duration: 5.8,
      });
    }
  }

  // 6. Active Scientific Experiment sampling
  const activeExps = getActiveExperiments(sim);
  if (activeExps.length > 0 && c.cooldowns.research <= 0) {
    const exp = activeExps[0];
    const target = getExperimentTargetCoords(sim, exp);
    const expScore = (42 + c.traits.curiosity * 28 + (c.vocation === 'scholar' || c.vocation === 'engineer' ? 22 : 0) + (c.ambition === 'decode_reality' ? 16 : 0)) * expDecree;
    push(expScore, {
      action: 'run_experiment',
      x: target.x,
      z: target.z,
      ref: exp.id,
      planKey: 'sim.planExperiment',
      planParams: { experimentKey: exp.id },
      duration: 5.5,
    });
  }

  // 7. Observatory measurement in Era IV+
  if (sim.era >= 4 && c.cooldowns.research <= 0 && sim.tick - c.epistemic.lastMeasureTick > 85) {
    const lab = findNearestBuilding(sim, c.x, c.z, (b) =>
      b.stage === 'complete' && (b.type === 'observatory' || b.type === 'telemetry_tower')
    );
    if (lab) {
      push((44 + c.traits.curiosity * 24 + (c.vocation === 'scholar' ? 18 : 0)) * expDecree, {
        action: 'experiment_measure',
        x: lab.x,
        z: lab.z,
        ref: lab.id,
        planKey: 'sim.planResearch',
        planParams: { techKey: 'meta_cognition' },
        duration: 5.5,
      });
    }
  }

  // 8. Research discoverable technologies
  const readyTechs = getDiscoverableTechs(sim);
  if (readyTechs.length > 0 && c.cooldowns.research <= 0) {
    const lib = findNearestBuilding(sim, c.x, c.z, (b) =>
      b.stage === 'complete' && (b.type === 'library' || b.type === 'workshop' || b.type === 'campfire')
    );
    const chosenTech = readyTechs[0];
    const scholarBias = (c.vocation === 'scholar' || c.vocation === 'engineer' || c.vocation === 'orator' ? 24 : 4)
      + (c.ambition === 'preserve_archive' || c.ambition === 'chart_cosmos' ? 14 : 0);
    push((38 + scholarBias + c.traits.curiosity * 22) * researchDecree, {
      action: 'research',
      x: lib ? lib.x : 4,
      z: lib ? lib.z : 2,
      ref: chosenTech.id,
      planKey: 'sim.planResearch',
      planParams: { techKey: chosenTech.id },
      duration: 5.8,
    });
  }

  // 9. Plaza debate
  const plaza = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && b.type === 'plaza');
  if (plaza && c.cooldowns.debate <= 0 && (c.epistemic.faction !== 'none' || c.vocation === 'orator')) {
    const dScore = 30 + c.traits.sociability * 24 + (c.vocation === 'orator' ? 18 : 0) + (c.ambition === 'unite_polis' ? 16 : 0);
    push(dScore, {
      action: 'debate_plaza',
      x: plaza.x + sim.rng.range(-2.2, 2.2),
      z: plaza.z + sim.rng.range(-2.2, 2.2),
      ref: plaza.id,
      planKey: 'sim.planDebate',
      planParams: {},
      duration: 5.2,
    });
  }

  // 10. Explore world boundary
  if (c.cooldowns.edge <= 0 && (c.traits.curiosity > 0.62 || c.epistemic.anomalyCount >= 1)) {
    const side = sim.rng.int(0, 3);
    const edgeCoord = WORLD_HALF - 2.0;
    let tx = 0;
    let tz = 0;
    if (side === 0) { tx = edgeCoord; tz = sim.rng.range(-20, 20); }
    else if (side === 1) { tx = -edgeCoord; tz = sim.rng.range(-20, 20); }
    else if (side === 2) { tx = sim.rng.range(-20, 20); tz = edgeCoord; }
    else { tx = sim.rng.range(-20, 20); tz = -edgeCoord; }

    const eScore = (24 + c.traits.curiosity * 20 + (sim.era - 1) * 5 + (c.ambition === 'decode_reality' ? 14 : 0)) * edgeDecree;
    push(eScore, {
      action: 'explore_edge',
      x: tx,
      z: tz,
      ref: null,
      planKey: 'sim.planEdge',
      planParams: {},
      duration: 4.8,
    });
  }

  // 11. Farming & foraging food security
  const foodNeed = sim.world.stockpile.food < 75 ? 58 + (75 - sim.world.stockpile.food) * 0.65 : 26;
  const completedFarm = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && b.type === 'farm');
  if (completedFarm) {
    push((foodNeed + (c.vocation === 'farmer' ? 16 : 0)) * foodDecree, {
      action: 'farm',
      x: completedFarm.x + sim.rng.range(-1.4, 1.4),
      z: completedFarm.z + sim.rng.range(-1.4, 1.4),
      ref: completedFarm.id,
      planKey: 'sim.planDefault',
      planParams: {},
      duration: 5.2,
    });
  }
  const foodNode = findNearestResource(sim, c.x, c.z, 'food');
  if (foodNode) {
    push((foodNeed * 0.88 + (c.vocation === 'forager' ? 12 : 0)) * foodDecree, {
      action: 'forage',
      x: foodNode.x,
      z: foodNode.z,
      ref: foodNode.id,
      planKey: 'sim.planDefault',
      planParams: {},
      duration: 5.0,
    });
  }

  // 12. Mentor youth when adult knows techs
  const youth = sim.citizens.find((o) => o.alive && o.id !== c.id && o.age < 17 && c.knownTechs.some((tid) => !o.knownTechs.includes(tid)));
  if (youth && c.age >= 24 && c.knownTechs.length > 0 && c.cooldowns.talk <= 0) {
    push(34 + c.traits.sociability * 18 + (c.ambition === 'found_lineage' ? 14 : 0), {
      action: 'mentor_youth',
      x: youth.x,
      z: youth.z,
      ref: youth.id,
      planKey: 'sim.planMentor',
      planParams: { target: youth.givenName },
      duration: 4.2,
    });
  }

  // 13. Stargaze at dusk/night for curious/cosmos ambition
  if (isNight && c.traits.curiosity > 0.55) {
    push(32 + c.traits.curiosity * 20 + (c.ambition === 'chart_cosmos' ? 18 : 0), {
      action: 'stargaze',
      x: 4 + sim.rng.range(-6, 6),
      z: 2 + sim.rng.range(-6, 6),
      ref: null,
      planKey: 'sim.planStargaze',
      planParams: {},
      duration: 4.5,
    });
  }

  // 14. Socialize
  if (c.cooldowns.talk <= 0) {
    const camp = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && (b.type === 'plaza' || b.type === 'campfire' || b.type === 'library'));
    if (camp) {
      push((100 - c.needs.social) * 0.68 + c.traits.sociability * 14, {
        action: 'converse',
        x: camp.x + sim.rng.range(-2.2, 2.2),
        z: camp.z + sim.rng.range(-2.2, 2.2),
        ref: camp.id,
        planKey: 'sim.planDefault',
        planParams: {},
        duration: 4.2,
      });
    }
  }

  // 15. Gather wood / stone / ore
  let want = 'wood';
  if (sim.world.stockpile.stone < 45 && sim.rng.chance(0.45)) want = 'stone';
  if (sim.era >= 3 && sim.world.stockpile.ore < 40 && sim.rng.chance(0.32)) want = 'ore';
  const node = findNearestResource(sim, c.x, c.z, want) || findNearestResource(sim, c.x, c.z, 'wood');
  if (node) {
    const action = node.type === 'wood' ? 'gather_wood' : node.type === 'stone' ? 'gather_stone' : node.type === 'ore' ? 'gather_ore' : 'forage';
    push(36 + c.traits.diligence * 14, {
      action,
      x: node.x,
      z: node.z,
      ref: node.id,
      planKey: 'sim.planDefault',
      planParams: {},
      duration: 5.0,
    });
  }

  // Fallback idle
  push(12, {
    action: 'idle',
    x: 6 + sim.rng.range(-8, 8),
    z: 2 + sim.rng.range(-8, 8),
    ref: null,
    planKey: 'sim.planDefault',
    planParams: {},
    duration: 4.0,
  });

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

export function chooseNextTask(sim, c) {
  const ranked = evaluateTaskUtilities(sim, c);
  const chosen = ranked[0].task;

  // Store transparent white-box top-3 reasoning breakdown
  c.lastDecision = {
    chosen: chosen.action,
    scores: ranked.slice(0, 3).map((item) => ({
      action: item.task.action,
      score: Math.round(item.score),
    })),
  };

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
  const toolMult = c.knownTechs.includes('stone_tools') ? 1.35 : 1.0;
  const metalMult = c.knownTechs.includes('metallurgy') ? 1.3 : 1.0;
  const millMult = sim.buildings.some((b) => b.stage === 'complete' && b.type === 'mill') ? 1.25 : 1.0;
  const foodDecree = getDecreeBonus(sim, 'food');

  if (act === 'rest') {
    c.needs.energy = Math.min(100, c.needs.energy + 36);
    c.needs.shelter = Math.min(100, c.needs.shelter + 22);
    c.health = Math.min(100, (c.health ?? 90) + 4.5);
    updateMood(c, { dValence: 0.08, dStress: -0.1, dArousal: -0.08 });
    c.carriedItem = null;
    return;
  }

  if (act === 'warm_by_fire') {
    c.needs.shelter = Math.min(100, c.needs.shelter + 34);
    c.needs.energy = Math.min(100, c.needs.energy + 12);
    c.needs.social = Math.min(100, c.needs.social + 8);
    c.health = Math.min(100, (c.health ?? 90) + 3.0);
    updateMood(c, { dValence: 0.1, dStress: -0.12 });
    return;
  }

  if (act === 'eat') {
    const take = Math.min(2, sim.world.stockpile.food);
    sim.world.stockpile.food -= take;
    c.needs.hunger = Math.max(0, c.needs.hunger - 48);
    c.needs.energy = Math.min(100, c.needs.energy + 10);
    c.health = Math.min(100, (c.health ?? 90) + 2.0);
    updateMood(c, { dValence: 0.07, dStress: -0.06 });
    return;
  }

  if (act === 'forage' || act === 'gather_wood' || act === 'gather_stone' || act === 'gather_ore') {
    const res = sim.world.resources.find((r) => r.id === c.targetRef);
    if (res && res.amount > 0) {
      const skillName = res.type === 'stone' ? 'masonry' : res.type === 'ore' ? 'engineering' : 'foraging';
      const yieldAmt = Math.min(
        res.amount,
        Math.round((4 + c.skills[skillName] * 0.08) * toolMult * metalMult * (res.type === 'food' ? foodDecree : 1))
      );
      res.amount = Math.max(0, res.amount - yieldAmt);
      if (res.type === 'food') {
        sim.world.stockpile.food += yieldAmt;
        c.needs.hunger = Math.max(0, c.needs.hunger - 14);
        c.carriedItem = null;
      } else {
        sim.world.stockpile[res.type] += Math.floor(yieldAmt * 0.55);
        c.inventory[res.type] = (c.inventory[res.type] || 0) + Math.ceil(yieldAmt * 0.45);
        c.carriedItem = res.type;
      }
      grantSkill(c, skillName, 1.3);
      updateMood(c, { dValence: 0.03 });
    }
    return;
  }

  if (act === 'farm') {
    const yieldAmt = Math.round((8 + c.skills.farming * 0.14) * millMult * foodDecree);
    sim.world.stockpile.food += yieldAmt;
    c.needs.hunger = Math.max(0, c.needs.hunger - 12);
    grantSkill(c, 'farming', 1.8);
    updateMood(c, { dValence: 0.05 });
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
        grantSkill(c, 'masonry', 0.9);
      }
    }
    c.carriedItem = null;
    return;
  }

  if (act === 'build') {
    const b = sim.buildings.find((item) => item.id === c.targetRef);
    if (b && b.stage !== 'complete') {
      const work = (4.2 + c.skills.masonry * 0.11 + c.traits.diligence * 2.5) * toolMult;
      b.buildWork += work;
      if (b.stage === 'blueprint') b.stage = 'scaffolding';
      grantSkill(c, 'masonry', 1.9);
      grantSkill(c, 'craft', 0.8);
      if (b.buildWork >= b.buildWorkRequired && !getNeededMaterialForBlueprint(b)) {
        b.buildWork = b.buildWorkRequired;
        b.stage = 'complete';
        b.completedTick = sim.tick;
        b.upgradeTier = Math.max(b.upgradeTier, sim.era);
        updateMood(c, { dValence: 0.18, dAwe: 0.06, dStress: -0.08 });
        sim.logChronicle('build', 'sim.buildComplete', { buildingKey: b.type });
        addMemory(c, {
          tick: sim.tick,
          year: sim.world.year,
          day: sim.world.day,
          type: 'build',
          importance: 0.72,
          tags: ['build', b.type],
          valence: 0.45,
          key: 'sim.buildComplete',
          params: { buildingKey: b.type },
        });
        if (sim.rng.chance(0.22)) coinMeme(sim, c, 'build');
        if (checkEraAdvancement(sim)) {
          sim.onEraAdvanced();
        }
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

  if (act === 'mentor_youth') {
    c.cooldowns.talk = 10;
    const target = sim.citizens.find((o) => o.alive && o.id === c.targetRef);
    if (target) {
      const teachable = c.knownTechs.find((tid) => !target.knownTechs.includes(tid) && TECH_MAP[tid]);
      if (teachable) {
        target.knownTechs.push(teachable);
        grantSkill(target, TECH_MAP[teachable].requiredSkill, 2.8);
        grantSkill(c, 'rhetoric', 1.4);
        updateRelationship(c, target, 8, 8, 'mentor');
        updateRelationship(target, c, 10, 11);
        updateMood(c, { dValence: 0.12 });
        const params = { a: c.givenName, b: target.givenName, techKey: teachable };
        addMemory(target, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.72, tags: ['mentor', 'tech'], valence: 0.4, key: 'sim.convTeach', params });
        c.speech = { key: 'sim.convTeach', params, rawText: null, kind: 'social', expiresTick: sim.tick + 12 };
        sim.logChronicle('social', 'sim.convTeach', params);
      }
      spreadMeme(sim, c, target);
      propagateSocialBelief(sim, c, target, 0.28);
    }
    return;
  }

  if (act === 'stargaze') {
    c.needs.curiosity = Math.min(100, c.needs.curiosity + 18);
    updateMood(c, { dAwe: 0.12, dValence: 0.08, dStress: -0.06 });
    grantSkill(c, 'scholarship', 1.1);
    if (sim.era >= 2 && sim.rng.chance(0.14)) {
      coinMeme(sim, c, 'research');
    }
    return;
  }

  if (act === 'research') {
    c.cooldowns.research = 9;
    const ready = getDiscoverableTechs(sim);
    const tech = ready.find((item) => item.id === c.targetRef) || ready[0];
    if (!tech) return;
    grantSkill(c, tech.requiredSkill, 3.2);
    grantSkill(c, 'scholarship', 2.4);
    if (tech.era >= 4) grantSkill(c, 'engineering', 2.6);
    c.epistemic.worldUnderstanding = Math.min(100, Math.round((c.epistemic.worldUnderstanding + 2.5) * 10) / 10);

    const hasLib = sim.buildings.some((b) => b.stage === 'complete' && b.type === 'library');
    const bonus = ((hasLib ? 0.14 : 0) + (c.skills[tech.requiredSkill] >= tech.minSkill ? 0.25 : 0.08) + c.traits.creativity * 0.18 + c.traits.curiosity * 0.16) * getDecreeBonus(sim, 'research');
    const progressGain = bonus / tech.difficulty;
    sim.techProgress[tech.id] = (sim.techProgress[tech.id] || 0) + progressGain;

    if (sim.techProgress[tech.id] >= 1.0 && !sim.techState[tech.id].discovered) {
      sim.techState[tech.id] = {
        discovered: true,
        inventorId: c.id,
        inventorName: c.name,
        year: sim.world.year,
        day: sim.world.day,
        archived: hasLib,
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

      if (hasLib || sim.era >= 3) {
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
        sim.techState[tech.id].archived = true;
        c.treatisesAuthored = (c.treatisesAuthored || 0) + 1;
      }

      if (sim.rng.chance(0.42)) coinMeme(sim, c, 'tech');
      sim.enqueueLlmEvent('invention', c, { techId: tech.id });
      sim.onDiscovery(tech, c);
      if (checkEraAdvancement(sim)) {
        sim.onEraAdvanced();
      }
    }
    return;
  }

  if (act === 'explore_edge') {
    c.cooldowns.edge = 40;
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

  if (act === 'experiment_measure') {
    c.epistemic.lastMeasureTick = sim.tick;
    const b = sim.buildings.find((item) => item.id === c.targetRef);
    const bKey = b ? b.type : 'observatory';
    const ok = recordAnomaly(sim, c, 'quantized_constants', {
      x: c.x,
      z: c.z,
      params: { buildingKey: bKey },
    });
    if (ok) {
      grantSkill(c, 'scholarship', 3.0);
      grantSkill(c, 'engineering', 2.0);
      sim.logChronicle('anomaly', 'sim.quantizedFinding', {
        name: c.name,
        buildingKey: bKey,
      });
      maybeProposeExperiment(sim, c);
      sim.enqueueLlmEvent('anomaly_analysis', c, { anomalyType: 'quantized_constants' });
    }
    return;
  }

  if (act === 'debate_plaza') {
    c.cooldowns.debate = 22;
    c.needs.social = Math.min(100, c.needs.social + 20);
    grantSkill(c, 'rhetoric', 2.4);
    const faction = c.epistemic.faction === 'none' ? 'empiricist' : c.epistemic.faction;
    const listeners = sim.citizens.filter(
      (o) => o.alive && o.id !== c.id && dist(c.x, c.z, o.x, o.z) < 8.5
    );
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
  grantSkill(a, 'rhetoric', 0.6);
  grantSkill(b, 'rhetoric', 0.6);
  updateMood(a, { dValence: 0.04, dStress: -0.03 });
  updateMood(b, { dValence: 0.04, dStress: -0.03 });

  // 1. Cultural meme diffusion
  const sharedMeme = spreadMeme(sim, a, b) || spreadMeme(sim, b, a);

  // 2. Tech teaching opportunity
  const teachable = a.knownTechs.find((tid) => !b.knownTechs.includes(tid) && TECH_MAP[tid]);
  if (teachable) {
    const learnBoost = b.age < 24 ? 1.4 : 1.0;
    if (sim.rng.chance(0.75 * learnBoost)) {
      b.knownTechs.push(teachable);
      grantSkill(b, TECH_MAP[teachable].requiredSkill, 2.5);
      updateRelationship(a, b, 6, 6, 'mentor');
      updateRelationship(b, a, 8, 9);
      const params = { a: a.givenName, b: b.givenName, techKey: teachable };
      addMemory(a, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.55, tags: ['teach', 'tech'], valence: 0.35, key: 'sim.convTeach', params });
      addMemory(b, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.7, tags: ['learn', 'tech'], valence: 0.45, key: 'sim.convTeach', params });
      a.speech = { key: 'sim.convTeach', params, rawText: null, kind: 'social', expiresTick: sim.tick + 12 };
      sim.logChronicle('social', 'sim.convTeach', params);
      return;
    }
  }

  // 3. Peer barter if inventories complement each other
  const barterRes = ['wood', 'stone', 'ore'].find((k) => (a.inventory[k] || 0) >= 3 && (b.inventory[k] || 0) === 0);
  if (barterRes && sim.techState?.barter_trade?.discovered && sim.rng.chance(0.45)) {
    a.inventory[barterRes] -= 2;
    b.inventory[barterRes] = (b.inventory[barterRes] || 0) + 2;
    updateRelationship(a, b, 5, 5);
    updateRelationship(b, a, 5, 5);
    const params = { a: a.givenName, b: b.givenName, resKey: barterRes };
    a.speech = { key: 'sim.convBarter', params, rawText: null, kind: 'social', expiresTick: sim.tick + 10 };
    sim.logChronicle('social', 'sim.convBarter', params);
    return;
  }

  // 4. Debate + trust-weighted Bayesian testimony
  if ((a.epistemic.anomalyCount > 0 || b.epistemic.anomalyCount > 0) && sim.rng.chance(0.48)) {
    const f1 = a.epistemic.faction === 'none' ? 'traditionalist' : a.epistemic.faction;
    const f2 = b.epistemic.faction === 'none' ? 'traditionalist' : b.epistemic.faction;
    const params = { a: a.givenName, b: b.givenName, f1Key: f1, f2Key: f2, lineKey: f1 };
    propagateSocialBelief(sim, a, b, 0.3);
    propagateSocialBelief(sim, b, a, 0.16);
    updateRelationship(a, b, f1 === f2 ? 5 : -2, 2);
    updateRelationship(b, a, f1 === f2 ? 5 : -2, 2);
    addMemory(a, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'debate', importance: 0.65, tags: ['debate', f1], valence: f1 === f2 ? 0.2 : -0.1, key: 'sim.convDebate', params });
    addMemory(b, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'debate', importance: 0.65, tags: ['debate', f2], valence: f1 === f2 ? 0.2 : -0.1, key: 'sim.convDebate', params });
    a.speech = { key: 'sim.convDebate', params, rawText: null, kind: 'debate', expiresTick: sim.tick + 14 };
    sim.logChronicle('debate', 'sim.convDebate', params);
    return;
  }

  // 5. Announce cultural meme spread
  if (sharedMeme) {
    const params = {
      a: a.givenName,
      b: b.givenName,
      memeKey: sharedMeme.templateKey || undefined,
      rawMeme: sharedMeme.rawName || undefined,
    };
    updateRelationship(a, b, 4, 4);
    updateRelationship(b, a, 4, 4);
    a.speech = { key: 'sim.convMeme', params, rawText: null, kind: 'social', expiresTick: sim.tick + 11 };
    return;
  }

  // 6. Build coordination or resource sharing
  const activeBuild = sim.buildings.find((item) => item.stage !== 'complete');
  if (activeBuild && sim.rng.chance(0.45)) {
    const params = { a: a.givenName, b: b.givenName, buildingKey: activeBuild.type };
    updateRelationship(a, b, 4, 4);
    updateRelationship(b, a, 4, 4);
    addMemory(a, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.35, tags: ['build'], key: 'sim.convBuild', params });
    addMemory(b, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.35, tags: ['build'], key: 'sim.convBuild', params });
    a.speech = { key: 'sim.convBuild', params, rawText: null, kind: 'social', expiresTick: sim.tick + 10 };
    return;
  }

  const res = sim.world.resources.find((r) => r.amount > 15);
  if (res) {
    const params = { a: a.givenName, b: b.givenName, resKey: res.type, x: Math.round(res.x), z: Math.round(res.z) };
    updateRelationship(a, b, 3, 3);
    updateRelationship(b, a, 3, 3);
    addMemory(a, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.25, tags: ['resource', res.type], key: 'sim.convResource', params });
    addMemory(b, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.25, tags: ['resource', res.type], key: 'sim.convResource', params });
    a.speech = { key: 'sim.convResource', params, rawText: null, kind: 'social', expiresTick: sim.tick + 10 };
  }
}

export function performReflection(sim, c) {
  c.lastReflectionTick = sim.tick;
  let key = 'sim.reflectionGrounded';
  let params = {};
  if (c.epistemic.simulationSuspicion >= 35 || c.epistemic.anomalyCount >= 2) {
    key = 'sim.reflectionAwakening';
    params = { n: c.epistemic.anomalyCount };
  } else if (c.traits.curiosity > 0.58 || c.skills.scholarship > 20) {
    key = 'sim.reflectionCurious';
  }
  c.reflection = {
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
    key,
    params,
    rawText: null,
  };
  evaluateFaction(c);

  // Subtle reflection mood stabilization
  updateMood(c, { dStress: -0.04, dValence: c.health > 75 ? 0.02 : -0.02 });

  // Periodically coin a cultural meme or propose a formal scientific experiment
  if (sim.rng.chance(0.16) && c.traits.creativity > 0.52) {
    const trig = sim.world.season === 'winter' ? 'winter' : c.epistemic.anomalyCount > 0 ? 'anomaly' : 'social';
    coinMeme(sim, c, trig);
  }
  if (sim.rng.chance(0.28)) {
    maybeProposeExperiment(sim, c);
  }

  if (sim.era >= 3 || c.epistemic.simulationSuspicion >= 35) {
    sim.enqueueLlmEvent('reflection', c, {});
  }
}

export function composeLocalDirectReply(sim, c, message, isWhisper = false) {
  const s = c.epistemic.simulationSuspicion;
  const anomalies = c.epistemic.anomalyCount;
  const snippet = String(message || '').trim().slice(0, 80);

  let poolKey = 'sim.chatGrounded';
  if (s >= 42 || anomalies >= 3) {
    poolKey = 'sim.chatAwakened';
  } else if (s >= 18 || anomalies >= 1 || isWhisper) {
    poolKey = 'sim.chatModerate';
  }
  const pool = tRaw(poolKey);
  const template = Array.isArray(pool) && pool.length > 0
    ? pool[sim.rng.int(0, pool.length - 1)]
    : t('sim.chatAnalyzeReply');

  const formatted = template
    .replace(/\{action\}/g, t(`actions.${c.currentAction}`))
    .replace(/\{anomalies\}/g, String(anomalies))
    .replace(/\{pct\}/g, String(Math.round(s)));

  // Context suffix using season, ambition, active decree, or top retrieved memory
  const seasonTxt = t(`seasons.${sim.world.season || 'spring'}`);
  const ambitionTxt = t(`ambitions.${c.ambition || 'master_craft'}`);
  const extraParts = [t('sim.chatContextSeason', { season: seasonTxt, temp: Math.round(sim.world.temperature ?? 16), ambition: ambitionTxt })];

  const topMem = retrieveRelevantMemories(c, sim.tick, ['anomaly', 'discovery'], 1)[0];
  if (topMem && (s >= 18 || anomalies >= 1)) {
    const decreeId = sim.culture?.activeDecree?.id;
    if (decreeId) {
      extraParts.push(t('sim.chatContextDecree', { decree: t(`decrees.${decreeId}.name`) }));
    }
  }

  const lower = snippet.toLowerCase();
  const asksSim = /(observ|simulat|architect|monde|world|mur|wall|code|temps|time|créat|creator|dieux?|god)/.test(lower);
  if (asksSim && snippet.length > 0) {
    const suffix = t('sim.chatAnalyzeReply', {
      snippet,
      pct: Math.round(Math.min(99.9, s + (isWhisper ? 6 : 2))),
    });
    return `${formatted} ${suffix} ${extraParts.join(' ')}`;
  }

  return `${formatted} ${extraParts.join(' ')}`;
}
