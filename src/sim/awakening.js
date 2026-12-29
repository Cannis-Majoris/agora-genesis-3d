import { addMemory, createBayesianState, updateMood } from './citizen.js';
import { WORLD_HALF } from './world.js';
import { coinMeme } from './culture.js';

export const ANOMALY_WEIGHTS = {
  world_boundary: 16,
  time_jump: 11,
  matter_spawn: 14,
  weather_shift: 9,
  monolith_artifact: 20,
  unattributed_whisper: 18,
  quantized_constants: 22,
  experiment_replication: 20,
  statistical_changepoint: 24,
  perturbation_response: 25,
};

export const BAYESIAN_LR = {
  world_boundary: 4.2,
  time_jump: 2.6,
  matter_spawn: 3.4,
  weather_shift: 2.1,
  monolith_artifact: 5.5,
  unattributed_whisper: 4.8,
  quantized_constants: 6.5,
  experiment_replication: 5.8,
  statistical_changepoint: 6.2,
  perturbation_response: 6.8,
};

function sigmoid(x) {
  const clamped = Math.max(-12, Math.min(12, x));
  return 1 / (1 + Math.exp(-clamped));
}

function syncPosterior(citizen) {
  if (!citizen.epistemic.bayesian) {
    citizen.epistemic.bayesian = createBayesianState(citizen.traits || { curiosity: 0.5, skepticism: 0.5 });
  }
  const p = sigmoid(citizen.epistemic.bayesian.logOdds);
  citizen.epistemic.simulationSuspicion = Math.max(0, Math.min(99.9, Math.round(p * 1000) / 10));
  return citizen.epistemic.simulationSuspicion;
}

export function evaluateFaction(citizen) {
  const s = citizen.epistemic.simulationSuspicion;
  const a = citizen.epistemic.anomalyCount;
  const fp = citizen.epistemic.falsePositives || 0;
  const vc = citizen.epistemic.verifiedChangepoints || 0;
  const cur = citizen.traits.curiosity;
  const skep = citizen.traits.skepticism;

  if (fp >= 1 && vc === 0 && (citizen.iq || 140) < 190) {
    citizen.epistemic.faction = 'conspiracist';
    citizen.coreBeliefKey = 'sim.beliefConspiracist';
    citizen.epistemic.activeHypothesisKey = 'anomalies.statistical_changepoint.desc';
    return;
  }

  if (a === 0 && s < 12) {
    citizen.epistemic.faction = 'none';
    citizen.coreBeliefKey = 'sim.beliefGrounded';
    return;
  }

  if (s >= 42 || (a >= 3 && s >= 30 && cur > 0.45)) {
    citizen.epistemic.faction = 'simulationist';
    citizen.coreBeliefKey = 'sim.beliefSimulationist';
    citizen.epistemic.activeHypothesisKey = 'anomalies.quantized_constants.desc';
  } else if (a >= 1 && (cur > 0.5 || (citizen.skills.ai_science || citizen.skills.scholarship || 0) > 20 || s >= 18)) {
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
  const veil = sim.worldParams?.simulationVeil ?? 90;
  if (veil >= 95) return false;
  if (!citizen.epistemic.bayesian) {
    citizen.epistemic.bayesian = createBayesianState(citizen.traits);
  }

  const existing = citizen.epistemic.witnessedAnomalies.find(
    (item) => item.type === type && sim.tick - item.tick < 60
  );
  if (existing && type !== 'unattributed_whisper' && type !== 'monolith_artifact' && type !== 'experiment_replication' && type !== 'statistical_changepoint' && type !== 'perturbation_response') {
    return false;
  }

  const prevSusp = citizen.epistemic.simulationSuspicion;
  const lr = BAYESIAN_LR[type] || 2.5;
  const curiosityFactor = 0.65 + citizen.traits.curiosity * 0.7;
  const iqBoost = Math.max(0.75, Math.min(1.8, (citizen.iq || 132) / 120));
  const noiseDamp = Math.max(0.55, 1.0 - ((sim.worldParams?.misinfoNoise ?? 22) / 240));
  const veilDamp = Math.max(0.22, 1.0 - veil / 112);
  const skillVal = citizen.skills?.ai_science ?? citizen.skills?.scholarship ?? 20;
  const educationFactor = (0.7 + (skillVal / 100) * 0.6 + (sim.era - 1) * 0.08) * iqBoost * noiseDamp;
  const skepticismDamp = type === 'time_jump' || type === 'weather_shift'
    ? Math.max(0.55, 1.15 - citizen.traits.skepticism * 0.45)
    : 1.0;

  const deltaLogOdds = Math.log(lr) * curiosityFactor * educationFactor * skepticismDamp * veilDamp * 0.68;
  citizen.epistemic.bayesian.logOdds = Math.round((citizen.epistemic.bayesian.logOdds + deltaLogOdds) * 1000) / 1000;
  citizen.epistemic.bayesian.evidenceLog.unshift({
    type,
    lr,
    deltaLogOdds: Math.round(deltaLogOdds * 100) / 100,
    tick: sim.tick,
    year: sim.world.year,
  });
  if (citizen.epistemic.bayesian.evidenceLog.length > 20) {
    citizen.epistemic.bayesian.evidenceLog.length = 20;
  }

  const newSusp = syncPosterior(citizen);
  const deltaSuspicion = Math.max(0.1, Math.round((newSusp - prevSusp) * 10) / 10);

  citizen.epistemic.anomalyCount += 1;
  citizen.epistemic.worldUnderstanding = Math.min(100, Math.round((citizen.epistemic.worldUnderstanding + 3.5) * 10) / 10);
  citizen.epistemic.lastAnomalyTick = sim.tick;
  updateMood(citizen, { dAwe: 0.22, dArousal: 0.16, dStress: type === 'unattributed_whisper' ? 0.1 : 0.04 });

  const record = {
    type,
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
    delta: deltaSuspicion,
    lr,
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
  else if (type === 'experiment_replication') memKey = 'sim.experimentReplicated';
  else if (type === 'statistical_changepoint') memKey = 'sim.changepointDetected';
  else if (type === 'perturbation_response') memKey = 'sim.perturbationDetected';

  addMemory(citizen, {
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
    type: 'anomaly',
    importance: 0.92,
    tags: ['anomaly', type],
    valence: 0.05,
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
  sim.recordSpeech?.(citizen, citizen.speech);

  // Coin awakening meme occasionally
  if (sim.rng.chance(0.28) && citizen.traits.creativity > 0.45) {
    const trigger = type === 'world_boundary' ? 'boundary'
      : type === 'unattributed_whisper' ? 'whisper'
        : type === 'experiment_replication' ? 'experiment'
          : type === 'statistical_changepoint' ? 'changepoint'
            : 'anomaly';
    coinMeme(sim, citizen, trigger);
  }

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

export function propagateSocialBelief(sim, speaker, listener, strength = 0.35) {
  if (!speaker || !listener || !speaker.alive || !listener.alive) return;
  const veil = sim.worldParams?.simulationVeil ?? 90;
  const effStrength = strength * Math.max(0, 1 - veil / 100);
  if (effStrength <= 0.02) return;
  if (!speaker.epistemic.bayesian) speaker.epistemic.bayesian = createBayesianState(speaker.traits);
  if (!listener.epistemic.bayesian) listener.epistemic.bayesian = createBayesianState(listener.traits);

  const rel = listener.relationships?.[speaker.id];
  const trust = rel ? rel.trust : 22;
  const affinity = rel ? rel.affinity : 0;
  const trustWeight = (trust / 100) * (affinity < -30 ? -0.25 : 1.0);
  const diff = speaker.epistemic.bayesian.logOdds - listener.epistemic.bayesian.logOdds;
  if (Math.abs(diff) < 0.08) return;

  const shift = Math.max(-0.6, Math.min(0.75, diff * effStrength * trustWeight * (0.55 + listener.traits.curiosity * 0.45)));
  listener.epistemic.bayesian.logOdds = Math.round((listener.epistemic.bayesian.logOdds + shift) * 1000) / 1000;
  syncPosterior(listener);
  evaluateFaction(listener);
}

export function authorAwakeningTreatise(sim, citizen, triggerType, x, z) {
  citizen.lastTreatiseTick = sim.tick;
  let titleKey = 'sim.treatises.observerTitle';
  let bodyKey = 'sim.treatises.observerBody';
  if (triggerType === 'world_boundary') {
    titleKey = 'sim.treatises.edgeTitle';
    bodyKey = 'sim.treatises.edgeBody';
  } else if (triggerType === 'statistical_changepoint') {
    titleKey = 'sim.treatises.changepointTitle';
    bodyKey = 'sim.treatises.changepointBody';
  } else if (triggerType === 'quantized_constants' || triggerType === 'experiment_replication') {
    titleKey = 'sim.treatises.quantizedTitle';
    bodyKey = 'sim.treatises.quantizedBody';
  }

  // Link up to 2 prior treatises as citations
  const citations = [];
  for (const prev of sim.archive) {
    if (citations.length >= 2) break;
    if (prev.kind === 'awakening' || prev.kind === 'experiment' || prev.kind === 'tech') {
      citations.push(prev.id);
      prev.citedByCount = (prev.citedByCount || 0) + 1;
    }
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
    citations,
    citedByCount: 0,
    titleKey,
    bodyKey,
    params,
    rawTitle: null,
    rawBody: null,
  };
  sim.archive.unshift(treatise);
  if (sim.archive.length > 60) sim.archive.length = 60;
  citizen.treatisesAuthored = (citizen.treatisesAuthored || 0) + 1;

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
