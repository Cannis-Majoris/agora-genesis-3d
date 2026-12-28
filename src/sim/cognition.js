import { addMemory, grantSkill, updateRelationship } from './citizen.js';
import { getDiscoverableTechs, checkEraAdvancement, TECH_MAP } from './techTree.js';
import { getBuildingProgress } from './buildings.js';
import { WORLD_HALF } from './world.js';
import { recordAnomaly, isNearWorldBoundary, evaluateFaction } from './awakening.js';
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

export function chooseNextTask(sim, c) {
  // Priority 1: Critical rest / hunger
  if (c.needs.energy < 22) {
    const shelter = findNearestBuilding(sim, c.x, c.z, (b) =>
      b.stage === 'complete' && (b.type === 'house' || b.type === 'shelter' || b.type === 'campfire')
    );
    return {
      action: 'rest',
      x: shelter ? shelter.x : 4,
      z: shelter ? shelter.z : 2,
      ref: shelter ? shelter.id : null,
      planKey: 'sim.planDefault',
      planParams: {},
      duration: 6,
    };
  }

  if (c.needs.hunger > 72) {
    if (sim.world.stockpile.food >= 2) {
      const target = findNearestBuilding(sim, c.x, c.z, (b) =>
        b.stage === 'complete' && (b.type === 'granary' || b.type === 'campfire')
      );
      return {
        action: 'eat',
        x: target ? target.x : 4,
        z: target ? target.z : 2,
        ref: target ? target.id : null,
        planKey: 'sim.planDefault',
        planParams: {},
        duration: 3.5,
      };
    }
    const foodNode = findNearestResource(sim, c.x, c.z, 'food');
    if (foodNode) {
      return {
        action: 'forage',
        x: foodNode.x,
        z: foodNode.z,
        ref: foodNode.id,
        planKey: 'sim.planDefault',
        planParams: {},
        duration: 5.5,
      };
    }
  }

  // Priority 2: Inspect nearby unstudied Observer Anomaly Monolith
  if (sim.world.monoliths.length > 0 && c.traits.curiosity > 0.35) {
    const unstudied = sim.world.monoliths.find((m) => !m.inspectedBy.includes(c.id));
    if (unstudied && (sim.rng.chance(0.45 + c.traits.curiosity * 0.4) || c.epistemic.anomalyCount > 0)) {
      return {
        action: 'inspect_monolith',
        x: unstudied.x,
        z: unstudied.z,
        ref: unstudied.id,
        planKey: 'sim.planMonolith',
        planParams: {},
        duration: 5.5,
      };
    }
  }

  // Priority 3: Build/haul materials for active blueprints
  const blueprint = findNearestBuilding(sim, c.x, c.z, (b) => b.stage !== 'complete');
  if (blueprint) {
    const needed = getNeededMaterialForBlueprint(blueprint);
    if (needed) {
      if ((c.inventory[needed] || 0) >= 2) {
        return {
          action: 'haul_material',
          x: blueprint.x,
          z: blueprint.z,
          ref: blueprint.id,
          extra: needed,
          planKey: 'sim.planBuild',
          planParams: { buildingKey: blueprint.type },
          duration: 3.0,
        };
      }
      if ((sim.world.stockpile[needed] || 0) >= 2) {
        const pull = Math.min(4, Math.floor(sim.world.stockpile[needed]));
        sim.world.stockpile[needed] -= pull;
        c.inventory[needed] = (c.inventory[needed] || 0) + pull;
        return {
          action: 'haul_material',
          x: blueprint.x,
          z: blueprint.z,
          ref: blueprint.id,
          extra: needed,
          planKey: 'sim.planBuild',
          planParams: { buildingKey: blueprint.type },
          duration: 3.2,
        };
      }
      const resNode = findNearestResource(sim, c.x, c.z, needed);
      if (resNode && sim.rng.chance(0.62 + c.traits.diligence * 0.25)) {
        const action = needed === 'wood' ? 'gather_wood' : needed === 'stone' ? 'gather_stone' : needed === 'ore' ? 'gather_ore' : 'forage';
        return {
          action,
          x: resNode.x,
          z: resNode.z,
          ref: resNode.id,
          planKey: 'sim.planBuild',
          planParams: { buildingKey: blueprint.type },
          duration: 5.5,
        };
      }
    } else if (c.vocation === 'builder' || c.vocation === 'artisan' || sim.rng.chance(0.55)) {
      return {
        action: 'build',
        x: blueprint.x,
        z: blueprint.z,
        ref: blueprint.id,
        planKey: 'sim.planBuild',
        planParams: { buildingKey: blueprint.type },
        duration: 6.0,
      };
    }
  }

  // Priority 4: Scientific measurement in Eras IV-V
  if (sim.era >= 4 && c.cooldowns.research <= 0) {
    const lab = findNearestBuilding(sim, c.x, c.z, (b) =>
      b.stage === 'complete' && (b.type === 'observatory' || b.type === 'telemetry_tower')
    );
    if (lab && (c.vocation === 'scholar' || c.vocation === 'engineer' || c.traits.curiosity > 0.6)) {
      if (sim.tick - c.epistemic.lastMeasureTick > 85) {
        return {
          action: 'experiment_measure',
          x: lab.x,
          z: lab.z,
          ref: lab.id,
          planKey: 'sim.planResearch',
          planParams: { techKey: 'meta_cognition' },
          duration: 6.0,
        };
      }
    }
  }

  // Priority 5: Research discoverable technologies
  const readyTechs = getDiscoverableTechs(sim);
  if (readyTechs.length > 0 && c.cooldowns.research <= 0) {
    const lib = findNearestBuilding(sim, c.x, c.z, (b) =>
      b.stage === 'complete' && (b.type === 'library' || b.type === 'workshop' || b.type === 'campfire')
    );
    const chosenTech = readyTechs[0];
    const scholarBias = (c.vocation === 'scholar' || c.vocation === 'engineer' || c.vocation === 'orator') ? 0.65 : 0.3;
    if (sim.rng.chance(scholarBias + c.traits.curiosity * 0.25)) {
      return {
        action: 'research',
        x: lib ? lib.x : 4,
        z: lib ? lib.z : 2,
        ref: chosenTech.id,
        planKey: 'sim.planResearch',
        planParams: { techKey: chosenTech.id },
        duration: 6.0,
      };
    }
  }

  // Priority 6: Plaza debate once awakened or in Era III+
  const plaza = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && b.type === 'plaza');
  if (plaza && c.cooldowns.debate <= 0 && (c.epistemic.faction !== 'none' || c.vocation === 'orator')) {
    if (sim.rng.chance(0.28 + c.traits.sociability * 0.25)) {
      return {
        action: 'debate_plaza',
        x: plaza.x + sim.rng.range(-2.2, 2.2),
        z: plaza.z + sim.rng.range(-2.2, 2.2),
        ref: plaza.id,
        planKey: 'sim.planDebate',
        planParams: {},
        duration: 5.5,
      };
    }
  }

  // Priority 7: Explore the World Boundary (curious citizens & awakened researchers)
  if (c.cooldowns.edge <= 0 && (c.traits.curiosity > 0.68 || c.epistemic.anomalyCount >= 1) && sim.rng.chance(0.18 + (sim.era - 1) * 0.04)) {
    const side = sim.rng.int(0, 3);
    let tx = 0;
    let tz = 0;
    const edgeCoord = WORLD_HALF - 2.0;
    if (side === 0) { tx = edgeCoord; tz = sim.rng.range(-20, 20); }
    else if (side === 1) { tx = -edgeCoord; tz = sim.rng.range(-20, 20); }
    else if (side === 2) { tx = sim.rng.range(-20, 20); tz = edgeCoord; }
    else { tx = sim.rng.range(-20, 20); tz = -edgeCoord; }

    return {
      action: 'explore_edge',
      x: tx,
      z: tz,
      ref: null,
      planKey: 'sim.planEdge',
      planParams: {},
      duration: 5.0,
    };
  }

  // Priority 8: Maintain food & stockpiles
  const completedFarm = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && b.type === 'farm');
  if (sim.world.stockpile.food < 75 || (c.vocation === 'farmer' && completedFarm)) {
    if (completedFarm && sim.rng.chance(0.65)) {
      return {
        action: 'farm',
        x: completedFarm.x + sim.rng.range(-1.4, 1.4),
        z: completedFarm.z + sim.rng.range(-1.4, 1.4),
        ref: completedFarm.id,
        planKey: 'sim.planDefault',
        planParams: {},
        duration: 5.5,
      };
    }
    const foodNode = findNearestResource(sim, c.x, c.z, 'food');
    if (foodNode) {
      return {
        action: 'forage',
        x: foodNode.x,
        z: foodNode.z,
        ref: foodNode.id,
        planKey: 'sim.planDefault',
        planParams: {},
        duration: 5.0,
      };
    }
  }

  // Priority 9: Socialize / teach
  if (c.needs.social < 42 && c.cooldowns.talk <= 0) {
    const camp = findNearestBuilding(sim, c.x, c.z, (b) => b.stage === 'complete' && (b.type === 'plaza' || b.type === 'campfire' || b.type === 'library'));
    if (camp) {
      return {
        action: 'converse',
        x: camp.x + sim.rng.range(-2.2, 2.2),
        z: camp.z + sim.rng.range(-2.2, 2.2),
        ref: camp.id,
        planKey: 'sim.planDefault',
        planParams: {},
        duration: 4.5,
      };
    }
  }

  // Priority 10: Gather wood/stone/ore depending on era
  let want = 'wood';
  if (sim.world.stockpile.stone < 45 && sim.rng.chance(0.45)) want = 'stone';
  if (sim.era >= 3 && sim.world.stockpile.ore < 40 && sim.rng.chance(0.32)) want = 'ore';
  const node = findNearestResource(sim, c.x, c.z, want) || findNearestResource(sim, c.x, c.z, 'wood');
  if (node) {
    const action = node.type === 'wood' ? 'gather_wood' : node.type === 'stone' ? 'gather_stone' : node.type === 'ore' ? 'gather_ore' : 'forage';
    return {
      action,
      x: node.x,
      z: node.z,
      ref: node.id,
      planKey: 'sim.planDefault',
      planParams: {},
      duration: 5.2,
    };
  }

  return {
    action: 'idle',
    x: 6 + sim.rng.range(-8, 8),
    z: 2 + sim.rng.range(-8, 8),
    ref: null,
    planKey: 'sim.planDefault',
    planParams: {},
    duration: 4.0,
  };
}

export function completeTaskAction(sim, c) {
  const act = c.currentAction;
  const toolMult = c.knownTechs.includes('stone_tools') ? 1.35 : 1.0;
  const metalMult = c.knownTechs.includes('metallurgy') ? 1.3 : 1.0;
  const millMult = sim.buildings.some((b) => b.stage === 'complete' && b.type === 'mill') ? 1.25 : 1.0;

  if (act === 'rest') {
    c.needs.energy = Math.min(100, c.needs.energy + 36);
    c.needs.shelter = Math.min(100, c.needs.shelter + 22);
    return;
  }

  if (act === 'eat') {
    const take = Math.min(2, sim.world.stockpile.food);
    sim.world.stockpile.food -= take;
    c.needs.hunger = Math.max(0, c.needs.hunger - 48);
    c.needs.energy = Math.min(100, c.needs.energy + 10);
    return;
  }

  if (act === 'forage' || act === 'gather_wood' || act === 'gather_stone' || act === 'gather_ore') {
    const res = sim.world.resources.find((r) => r.id === c.targetRef);
    if (res && res.amount > 0) {
      const skillName = res.type === 'stone' ? 'masonry' : res.type === 'ore' ? 'engineering' : 'foraging';
      const yieldAmt = Math.min(
        res.amount,
        Math.round((4 + c.skills[skillName] * 0.08) * toolMult * metalMult)
      );
      res.amount = Math.max(0, res.amount - yieldAmt);
      if (res.type === 'food') {
        sim.world.stockpile.food += yieldAmt;
        c.needs.hunger = Math.max(0, c.needs.hunger - 14);
      } else {
        sim.world.stockpile[res.type] += Math.floor(yieldAmt * 0.55);
        c.inventory[res.type] = (c.inventory[res.type] || 0) + Math.ceil(yieldAmt * 0.45);
      }
      grantSkill(c, skillName, 1.3);
    }
    return;
  }

  if (act === 'farm') {
    const yieldAmt = Math.round((8 + c.skills.farming * 0.14) * millMult);
    sim.world.stockpile.food += yieldAmt;
    c.needs.hunger = Math.max(0, c.needs.hunger - 12);
    grantSkill(c, 'farming', 1.8);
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
        sim.logChronicle('build', 'sim.buildComplete', { buildingKey: b.type });
        addMemory(c, {
          tick: sim.tick,
          year: sim.world.year,
          day: sim.world.day,
          type: 'build',
          importance: 0.7,
          key: 'sim.buildComplete',
          params: { buildingKey: b.type },
        });
        if (checkEraAdvancement(sim)) {
          sim.onEraAdvanced();
        }
      }
    }
    return;
  }

  if (act === 'research') {
    c.cooldowns.research = 10;
    const ready = getDiscoverableTechs(sim);
    const tech = ready.find((item) => item.id === c.targetRef) || ready[0];
    if (!tech) return;
    grantSkill(c, tech.requiredSkill, 3.2);
    grantSkill(c, 'scholarship', 2.4);
    if (tech.era >= 4) grantSkill(c, 'engineering', 2.6);
    c.epistemic.worldUnderstanding = Math.min(100, Math.round((c.epistemic.worldUnderstanding + 2.5) * 10) / 10);

    const hasLib = sim.buildings.some((b) => b.stage === 'complete' && b.type === 'library');
    const bonus = (hasLib ? 0.14 : 0) + (c.skills[tech.requiredSkill] >= tech.minSkill ? 0.25 : 0.08) + c.traits.creativity * 0.18 + c.traits.curiosity * 0.16;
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
      sim.logChronicle('discovery', 'sim.discovery', { name: c.name, techKey: tech.id });
      addMemory(c, {
        tick: sim.tick,
        year: sim.world.year,
        day: sim.world.day,
        type: 'discovery',
        importance: 1.0,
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

      // Write permanent Library treatise when Library exists or Era >= 3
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
        sim.archive.unshift(treatise);
        if (sim.archive.length > 60) sim.archive.length = 60;
        sim.techState[tech.id].archived = true;
      }

      sim.enqueueLlmEvent('invention', c, { techId: tech.id });
      sim.onDiscovery(tech, c);
      if (checkEraAdvancement(sim)) {
        sim.onEraAdvanced();
      }
    }
    return;
  }

  if (act === 'explore_edge') {
    c.cooldowns.edge = 42;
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
      sim.enqueueLlmEvent('anomaly_analysis', c, { anomalyType: 'quantized_constants' });
    }
    return;
  }

  if (act === 'debate_plaza') {
    c.cooldowns.debate = 24;
    c.needs.social = Math.min(100, c.needs.social + 20);
    grantSkill(c, 'rhetoric', 2.4);
    const faction = c.epistemic.faction === 'none' ? 'empiricist' : c.epistemic.faction;
    const listeners = sim.citizens.filter(
      (o) => o.alive && o.id !== c.id && dist(c.x, c.z, o.x, o.z) < 8.5
    );
    if (listeners.length > 0) {
      const target = listeners[0];
      const delta = faction === 'simulationist' ? 5.5 : faction === 'empiricist' ? 2.5 : -3.0;
      for (const l of listeners.slice(0, 4)) {
        l.epistemic.simulationSuspicion = Math.max(0, Math.min(100, Math.round((l.epistemic.simulationSuspicion + delta * (0.4 + l.traits.curiosity * 0.6)) * 10) / 10));
        if (c.epistemic.anomalyCount > 0 && l.epistemic.anomalyCount === 0 && l.traits.curiosity > 0.5) {
          l.epistemic.worldUnderstanding = Math.min(100, l.epistemic.worldUnderstanding + 1.5);
        }
        evaluateFaction(l);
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
  }
}

export function performPeerConversation(sim, a, b) {
  a.cooldowns.talk = sim.rng.range(10, 18);
  b.cooldowns.talk = sim.rng.range(10, 18);
  a.needs.social = Math.min(100, a.needs.social + 16);
  b.needs.social = Math.min(100, b.needs.social + 16);
  grantSkill(a, 'rhetoric', 0.6);
  grantSkill(b, 'rhetoric', 0.6);

  // 1. Tech teaching opportunity
  const teachable = a.knownTechs.find((tid) => !b.knownTechs.includes(tid) && TECH_MAP[tid]);
  if (teachable) {
    const learnBoost = b.age < 24 ? 1.4 : 1.0;
    if (sim.rng.chance(0.75 * learnBoost)) {
      b.knownTechs.push(teachable);
      grantSkill(b, TECH_MAP[teachable].requiredSkill, 2.5);
      updateRelationship(a, b, 6, 6, 'mentor');
      updateRelationship(b, a, 8, 9);
      const params = { a: a.givenName, b: b.givenName, techKey: teachable };
      addMemory(a, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.55, key: 'sim.convTeach', params });
      addMemory(b, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.7, key: 'sim.convTeach', params });
      a.speech = { key: 'sim.convTeach', params, rawText: null, kind: 'social', expiresTick: sim.tick + 12 };
      sim.logChronicle('social', 'sim.convTeach', params);
      return;
    }
  }

  // 2. Debate if either citizen has witnessed anomalies
  if ((a.epistemic.anomalyCount > 0 || b.epistemic.anomalyCount > 0) && sim.rng.chance(0.45)) {
    const f1 = a.epistemic.faction === 'none' ? 'traditionalist' : a.epistemic.faction;
    const f2 = b.epistemic.faction === 'none' ? 'traditionalist' : b.epistemic.faction;
    const params = { a: a.givenName, b: b.givenName, f1Key: f1, f2Key: f2, lineKey: f1 };
    if (f1 === 'simulationist' && b.epistemic.simulationSuspicion < a.epistemic.simulationSuspicion) {
      b.epistemic.simulationSuspicion = Math.min(100, Math.round((b.epistemic.simulationSuspicion + 3.5) * 10) / 10);
      evaluateFaction(b);
    }
    updateRelationship(a, b, f1 === f2 ? 5 : -2, 2);
    updateRelationship(b, a, f1 === f2 ? 5 : -2, 2);
    addMemory(a, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'debate', importance: 0.65, key: 'sim.convDebate', params });
    addMemory(b, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'debate', importance: 0.65, key: 'sim.convDebate', params });
    a.speech = { key: 'sim.convDebate', params, rawText: null, kind: 'debate', expiresTick: sim.tick + 14 };
    sim.logChronicle('debate', 'sim.convDebate', params);
    return;
  }

  // 3. Build coordination or resource sharing
  const activeBuild = sim.buildings.find((item) => item.stage !== 'complete');
  if (activeBuild && sim.rng.chance(0.45)) {
    const params = { a: a.givenName, b: b.givenName, buildingKey: activeBuild.type };
    updateRelationship(a, b, 4, 4);
    updateRelationship(b, a, 4, 4);
    addMemory(a, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.35, key: 'sim.convBuild', params });
    addMemory(b, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.35, key: 'sim.convBuild', params });
    a.speech = { key: 'sim.convBuild', params, rawText: null, kind: 'social', expiresTick: sim.tick + 10 };
    return;
  }

  const res = sim.world.resources.find((r) => r.amount > 15);
  if (res) {
    const params = { a: a.givenName, b: b.givenName, resKey: res.type, x: Math.round(res.x), z: Math.round(res.z) };
    updateRelationship(a, b, 3, 3);
    updateRelationship(b, a, 3, 3);
    addMemory(a, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.25, key: 'sim.convResource', params });
    addMemory(b, { tick: sim.tick, year: sim.world.year, day: sim.world.day, type: 'social', importance: 0.25, key: 'sim.convResource', params });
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

  // Acknowledge user keywords naturally in local engine
  const lower = snippet.toLowerCase();
  const asksSim = /(observ|simulat|architect|monde|world|mur|wall|code|temps|time|créat|creator|dieux?|god)/.test(lower);
  if (asksSim && snippet.length > 0) {
    const suffix = t('sim.chatAnalyzeReply', {
      snippet,
      pct: Math.round(Math.min(100, s + (isWhisper ? 6 : 2))),
    });
    return `${formatted} ${suffix}`;
  }

  return formatted;
}
