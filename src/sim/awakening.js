import { addMemory } from './citizen.js';
import { WORLD_HALF } from './world.js';

export const ANOMALY_WEIGHTS = {
  world_boundary: 16,
  time_jump: 11,
  matter_spawn: 14,
  weather_shift: 9,
  monolith_artifact: 20,
  unattributed_whisper: 18,
  quantized_constants: 22,
};

export function evaluateFaction(citizen) {
  const s = citizen.epistemic.simulationSuspicion;
  const a = citizen.epistemic.anomalyCount;
  const cur = citizen.traits.curiosity;
  const skep = citizen.traits.skepticism;

  if (a === 0 && s < 12) {
    citizen.epistemic.faction = 'none';
    citizen.coreBeliefKey = 'sim.beliefGrounded';
    return;
  }

  if (s >= 42 || (a >= 3 && s >= 30 && cur > 0.45)) {
    citizen.epistemic.faction = 'simulationist';
    citizen.coreBeliefKey = 'sim.beliefSimulationist';
    citizen.epistemic.activeHypothesisKey = 'anomalies.quantized_constants.desc';
  } else if (a >= 1 && (cur > 0.5 || citizen.skills.scholarship > 20 || s >= 18)) {
    citizen.epistemic.faction = 'empiricist';
    citizen.coreBeliefKey = 'sim.beliefEmpiricist';
    citizen.epistemic.activeHypothesisKey = citizen.epistemic.witnessedAnomalies[0]
      ? `anomalies.${citizen.epistemic.witnessedAnomalies[0].type}.desc`
      : null;
  } else if (skep > 0.58 || s < 18) {
    citizen.epistemic.faction = 'traditionalist';
    citizen.coreBeliefKey = 'sim.beliefGrounded';
    citizen.epistemic.activeHypothesisKey = null;
  } else {
    citizen.epistemic.faction = 'empiricist';
    citizen.coreBeliefKey = 'sim.beliefEmpiricist';
  }
}

export function recordAnomaly(sim, citizen, type, details = {}) {
  if (!citizen || !citizen.alive) return false;
  const baseWeight = ANOMALY_WEIGHTS[type] || 10;
  // Sensitivity depends on curiosity, skepticism, scholarship, and era
  const curiosityFactor = 0.55 + citizen.traits.curiosity * 0.85;
  const educationFactor = 0.65 + (citizen.skills.scholarship / 100) * 0.7 + (sim.era - 1) * 0.1;
  const skepticismDamp = type === 'time_jump' || type === 'weather_shift'
    ? Math.max(0.55, 1.15 - citizen.traits.skepticism * 0.45)
    : 1.0;

  // Cooldown for repeated identical anomaly types
  const existing = citizen.epistemic.witnessedAnomalies.find(
    (item) => item.type === type && sim.tick - item.tick < 60
  );
  if (existing && type !== 'unattributed_whisper' && type !== 'monolith_artifact') {
    return false;
  }

  const deltaSuspicion = Math.round(baseWeight * curiosityFactor * educationFactor * skepticismDamp * 10) / 10;
  citizen.epistemic.anomalyCount += 1;
  citizen.epistemic.simulationSuspicion = Math.min(100, Math.round((citizen.epistemic.simulationSuspicion + deltaSuspicion) * 10) / 10);
  citizen.epistemic.worldUnderstanding = Math.min(100, Math.round((citizen.epistemic.worldUnderstanding + 3.5) * 10) / 10);
  citizen.epistemic.lastAnomalyTick = sim.tick;

  const record = {
    type,
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
    delta: deltaSuspicion,
    x: details.x ?? Math.round(citizen.x * 10) / 10,
    z: details.z ?? Math.round(citizen.z * 10) / 10,
  };
  citizen.epistemic.witnessedAnomalies.unshift(record);
  if (citizen.epistemic.witnessedAnomalies.length > 24) {
    citizen.epistemic.witnessedAnomalies.length = 24;
  }

  evaluateFaction(citizen);

  const memParams = {
    x: Math.round(record.x * 10) / 10,
    z: Math.round(record.z * 10) / 10,
    pct: Math.round(citizen.epistemic.simulationSuspicion),
    name: citizen.name,
    ...details.params,
  };

  let memKey = 'sim.edgeDiscovery';
  if (type === 'time_jump') memKey = 'sim.timeJumpNotice';
  else if (type === 'matter_spawn') memKey = 'sim.matterSpawnNotice';
  else if (type === 'weather_shift') memKey = 'sim.weatherShiftNotice';
  else if (type === 'monolith_artifact') memKey = 'sim.monolithInspect';
  else if (type === 'unattributed_whisper') memKey = 'sim.whisperMemory';
  else if (type === 'quantized_constants') memKey = 'sim.quantizedFinding';

  addMemory(citizen, {
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
    type: 'anomaly',
    importance: 0.9,
    key: memKey,
    params: memParams,
    rawText: details.rawText || null,
  });

  citizen.speech = {
    key: memKey,
    params: memParams,
    rawText: null,
    kind: 'anomaly',
    expiresTick: sim.tick + 18,
  };

  // Author a signed treatise if sufficiently awakened and not already recently authored
  if (
    citizen.epistemic.simulationSuspicion >= 38 &&
    (sim.era >= 3 || citizen.epistemic.witnessedAnomalies.length >= 2) &&
    sim.tick - (citizen.lastTreatiseTick || -999) > 90
  ) {
    authorAwakeningTreatise(sim, citizen, type, record.x, record.z);
  }

  return true;
}

export function authorAwakeningTreatise(sim, citizen, triggerType, x, z) {
  citizen.lastTreatiseTick = sim.tick;
  let titleKey = 'sim.treatises.observerTitle';
  let bodyKey = 'sim.treatises.observerBody';
  if (triggerType === 'world_boundary') {
    titleKey = 'sim.treatises.edgeTitle';
    bodyKey = 'sim.treatises.edgeBody';
  } else if (triggerType === 'quantized_constants') {
    titleKey = 'sim.treatises.quantizedTitle';
    bodyKey = 'sim.treatises.quantizedBody';
  }
  const params = {
    author: citizen.name,
    factionKey: citizen.epistemic.faction,
    x: Math.round(x * 10) / 10,
    z: Math.round(z * 10) / 10,
    n: citizen.epistemic.anomalyCount,
    pct: Math.round(citizen.epistemic.simulationSuspicion),
    era: sim.era,
    gen: citizen.generation,
  };
  const treatise = {
    id: `trt_${sim.nextTreatiseId++}`,
    authorId: citizen.id,
    authorName: citizen.name,
    faction: citizen.epistemic.faction,
    year: sim.world.year,
    day: sim.world.day,
    tick: sim.tick,
    kind: 'awakening',
    titleKey,
    bodyKey,
    params,
    rawTitle: null,
    rawBody: null,
  };
  sim.archive.unshift(treatise);
  if (sim.archive.length > 60) sim.archive.length = 60;
  sim.logChronicle('anomaly', 'sim.observerTreatise', {
    titleKey,
    name: citizen.name,
    pct: params.pct,
  }, treatise.titleKey, params);
  return treatise;
}

export function isNearWorldBoundary(x, z) {
  return Math.abs(x) >= WORLD_HALF - 2.9 || Math.abs(z) >= WORLD_HALF - 2.9;
}

export function propagateTimeJump(sim, fromLabel, toLabel) {
  const living = sim.citizens.filter((c) => c.alive);
  let noticed = 0;
  for (const c of living) {
    // Only observant or educated citizens detect abrupt time jumps
    const score = c.traits.curiosity * 0.5 + (c.skills.scholarship / 100) * 0.4 + (sim.era - 1) * 0.08;
    if (score > 0.5 && sim.rng.chance(Math.min(0.65, score * 0.6))) {
      const ok = recordAnomaly(sim, c, 'time_jump', {
        params: { from: fromLabel, to: toLabel },
      });
      if (ok) {
        noticed += 1;
        if (noticed >= 4) break;
      }
    }
  }
  if (noticed > 0) {
    sim.logChronicle('anomaly', 'sim.timeJumpNotice', {
      name: `${noticed}`,
      from: fromLabel,
      to: toLabel,
    });
  }
}

export function propagateObserverMatterSpawn(sim, resType, x, z) {
  const living = sim.citizens.filter((c) => c.alive);
  let count = 0;
  for (const c of living) {
    const d = Math.hypot(c.x - x, c.z - z);
    if (d <= 22 && c.traits.curiosity > 0.3) {
      const ok = recordAnomaly(sim, c, 'matter_spawn', {
        x,
        z,
        params: { resKey: resType },
      });
      if (ok) {
        count += 1;
        sim.logChronicle('anomaly', 'sim.matterSpawnNotice', {
          name: c.name,
          resKey: resType,
        });
      }
    }
  }
  return count;
}

export function propagateObserverWeatherShift(sim, weather) {
  const living = sim.citizens.filter((c) => c.alive);
  let count = 0;
  for (const c of living) {
    if (c.traits.curiosity > 0.48 || c.skills.scholarship > 18 || c.epistemic.anomalyCount > 0) {
      if (sim.rng.chance(0.45)) {
        const ok = recordAnomaly(sim, c, 'weather_shift', {
          params: { weatherKey: weather },
        });
        if (ok) {
          count += 1;
          if (count >= 4) break;
        }
      }
    }
  }
  if (count > 0) {
    sim.logChronicle('anomaly', 'sim.weatherShiftNotice', {
      name: `${count}`,
      weatherKey: weather,
    });
  }
}
