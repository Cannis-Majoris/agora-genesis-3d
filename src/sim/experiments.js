import { recordAnomaly } from './awakening.js';
import { addMemory, grantSkill, updateMood } from './citizen.js';
import { WORLD_HALF } from './world.js';

export const EXPERIMENT_DEFS = [
  {
    id: 'solar_isochrony',
    site: 'observatory',
    fallbackSite: 'university',
    minEra: 1,
    targetSamples: 4,
    measuredConstant: '40.000 s (σ = 0.000)',
  },
  {
    id: 'boundary_orthogonality',
    site: 'edge',
    fallbackSite: 'edge',
    minEra: 1,
    targetSamples: 3,
    measuredConstant: '±42.00 u / 90.00°',
  },
  {
    id: 'conservation_audit',
    site: 'exchange',
    fallbackSite: 'datacenter',
    minEra: 1,
    targetSamples: 3,
    measuredConstant: 'ΔM > 0 (non-conservé)',
  },
  {
    id: 'temporal_continuity',
    site: 'telemetry_tower',
    fallbackSite: 'datacenter',
    minEra: 2,
    targetSamples: 4,
    measuredConstant: 'Δt = 0.250 s exact',
  },
  {
    id: 'whisper_triangulation',
    site: 'media_hub',
    fallbackSite: 'plaza',
    minEra: 1,
    targetSamples: 3,
    measuredConstant: '0 dB ext. / état interne',
  },
  {
    id: 'changepoint_audit',
    site: 'datacenter',
    fallbackSite: 'university',
    minEra: 1,
    targetSamples: 3,
    measuredConstant: 'Z > 3.5σ (choc exogène)',
  },
];

export const EXPERIMENT_MAP = Object.fromEntries(EXPERIMENT_DEFS.map((d) => [d.id, d]));

export function getExperimentTargetCoords(sim, exp) {
  const def = EXPERIMENT_MAP[exp.id];
  if (!def) return { x: 4, z: 2, ref: null };
  if (def.site === 'edge') {
    return { x: WORLD_HALF - 2.0, z: 0, ref: null };
  }
  const primary = sim.buildings.find((b) => b.stage === 'complete' && b.type === def.site);
  if (primary) return { x: primary.x, z: primary.z, ref: primary.id };
  const fallback = sim.buildings.find((b) => b.stage === 'complete' && b.type === def.fallbackSite);
  if (fallback) return { x: fallback.x, z: fallback.z, ref: fallback.id };
  return { x: 4, z: 2, ref: null };
}

export function getActiveExperiments(sim) {
  if (!Array.isArray(sim.experiments)) sim.experiments = [];
  return sim.experiments.filter((e) => e.status === 'active');
}

export function maybeProposeExperiment(sim, citizen) {
  if (!Array.isArray(sim.experiments)) sim.experiments = [];
  const active = getActiveExperiments(sim);
  if (active.length >= 2) return null;

  const isCapable = citizen.vocation === 'scholar'
    || citizen.vocation === 'engineer'
    || citizen.epistemic.anomalyCount >= 1
    || citizen.traits.curiosity > 0.65;
  if (!isCapable) return null;

  const existingIds = new Set(sim.experiments.map((e) => e.id));
  const candidates = EXPERIMENT_DEFS.filter((def) => {
    if (existingIds.has(def.id)) return false;
    if (def.id === 'whisper_triangulation') {
      return citizen.epistemic.witnessedAnomalies.some((a) => a.type === 'unattributed_whisper');
    }
    if (def.id === 'conservation_audit') {
      return citizen.epistemic.witnessedAnomalies.some((a) => a.type === 'matter_spawn') || sim.era >= 3;
    }
    if (def.id === 'boundary_orthogonality') {
      return citizen.epistemic.edgeReached || citizen.epistemic.anomalyCount >= 1;
    }
    if (def.id === 'solar_isochrony') {
      return sim.era >= 3 || citizen.epistemic.anomalyCount >= 2;
    }
    return sim.era >= def.minEra;
  });

  if (candidates.length === 0) return null;
  const def = sim.rng.pick(candidates);
  const exp = {
    id: def.id,
    status: 'active',
    proposerId: citizen.id,
    proposerName: citizen.name,
    proposedTick: sim.tick,
    proposedYear: sim.world.year,
    samples: 1,
    targetSamples: def.targetSamples,
    participantIds: [citizen.id],
    measuredConstant: def.measuredConstant,
    confidence: null,
    concludedYear: null,
    concludedDay: null,
    treatiseId: null,
  };
  sim.experiments.unshift(exp);
  citizen.experimentsJoined = (citizen.experimentsJoined || 0) + 1;

  sim.logChronicle('discovery', 'sim.experimentProposed', {
    name: citizen.name,
    experimentKey: def.id,
  });
  return exp;
}

export function contributeExperimentSample(sim, citizen, expId) {
  if (!Array.isArray(sim.experiments)) return false;
  const exp = sim.experiments.find((e) => e.id === expId && e.status === 'active');
  if (!exp) return false;

  exp.samples += 1;
  if (!exp.participantIds.includes(citizen.id)) {
    exp.participantIds.push(citizen.id);
  }
  citizen.experimentsJoined = (citizen.experimentsJoined || 0) + 1;
  grantSkill(citizen, 'scholarship', 2.4);
  grantSkill(citizen, 'engineering', 1.6);
  updateMood(citizen, { dAwe: 0.14, dValence: 0.08, dArousal: 0.1 });

  addMemory(citizen, {
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
    type: 'discovery',
    importance: 0.72,
    tags: ['experiment', 'science'],
    key: 'sim.experimentSample',
    params: {
      name: citizen.givenName,
      experimentKey: exp.id,
      samples: exp.samples,
      target: exp.targetSamples,
    },
  });

  if (exp.samples >= exp.targetSamples) {
    exp.status = 'concluded';
    exp.confidence = Math.round((94.0 + sim.rng.range(0, 5.4)) * 10) / 10;
    exp.concludedYear = sim.world.year;
    exp.concludedDay = sim.world.day;

    // Publish peer-reviewed treatise citing up to 2 prior treatises
    const priorCitations = [];
    for (const tr of sim.archive) {
      if (priorCitations.length >= 2) break;
      if (tr.kind === 'awakening' || tr.kind === 'experiment' || tr.kind === 'tech') {
        priorCitations.push(tr.id);
        tr.citedByCount = (tr.citedByCount || 0) + 1;
      }
    }

    const treatise = {
      id: `trt_${sim.nextTreatiseId++}`,
      authorId: citizen.id,
      authorName: citizen.name,
      faction: citizen.epistemic.faction,
      year: sim.world.year,
      day: sim.world.day,
      tick: sim.tick,
      kind: 'experiment',
      experimentId: exp.id,
      citations: priorCitations,
      citedByCount: 0,
      confidence: exp.confidence,
      titleKey: 'sim.treatises.experimentTitle',
      bodyKey: 'sim.treatises.experimentBody',
      params: {
        author: citizen.name,
        experimentKey: exp.id,
        constant: exp.measuredConstant,
        confidence: String(exp.confidence),
        samples: exp.targetSamples,
        era: sim.era,
      },
      rawTitle: null,
      rawBody: null,
    };
    sim.archive.unshift(treatise);
    if (sim.archive.length > 60) sim.archive.length = 60;
    exp.treatiseId = treatise.id;
    citizen.treatisesAuthored = (citizen.treatisesAuthored || 0) + 1;

    sim.logChronicle('anomaly', 'sim.experimentConcluded', {
      experimentKey: exp.id,
      constant: exp.measuredConstant,
      confidence: String(exp.confidence),
    });

    // Replicate Bayesian evidence across participants (and network listeners)
    const hasNet = sim.techState?.info_network?.discovered;
    for (const o of sim.citizens) {
      if (!o.alive) continue;
      if (exp.participantIds.includes(o.id) || (hasNet && o.traits.curiosity > 0.5)) {
        recordAnomaly(sim, o, 'experiment_replication', {
          x: citizen.x,
          z: citizen.z,
          params: { experimentKey: exp.id },
        });
      }
    }

    sim.enqueueLlmEvent('anomaly_analysis', citizen, {
      anomalyType: 'experiment_replication',
      experimentId: exp.id,
      constant: exp.measuredConstant,
      highUrgency: true,
    });
  }

  return true;
}

export function maybeStartPerturbationTest(sim, citizen) {
  if (!citizen || !citizen.alive) return null;
  if (!sim.society) return null;
  if ((citizen.epistemic?.simulationSuspicion || 0) <= 70) return null;
  if (!Array.isArray(sim.society.perturbationTests)) sim.society.perturbationTests = [];
  if (sim.society.perturbationTests.some((pt) => pt.status === 'active')) return null;

  const lastDone = sim.society.perturbationTests[0];
  if (lastDone && sim.tick - (lastDone.endTick || 0) < 80) return null;

  const protocol = sim.rng?.chance(0.5) ? 'synchronized_plaza_halt' : 'production_silence_window';
  const pt = {
    id: `prt_${sim.tick}_${citizen.id}`,
    protocol,
    leaderId: citizen.id,
    leaderName: citizen.name,
    status: 'active',
    startTick: sim.tick,
    endTick: sim.tick + 28,
    baselineShocks: (sim.hiddenShocks || []).length,
    baselineWhispers: sim.whisperCount || 0,
    outcome: null,
  };
  sim.society.perturbationTests.unshift(pt);
  if (sim.society.perturbationTests.length > 10) sim.society.perturbationTests.length = 10;

  const speech = {
    key: 'sim.perturbationStarted',
    params: { name: citizen.givenName, protocolKey: protocol },
    rawText: null,
    kind: 'anomaly',
    expiresTick: sim.tick + 18,
  };
  citizen.speech = speech;
  sim.recordSpeech?.(citizen, speech);
  sim.logChronicle('anomaly', 'sim.perturbationStarted', {
    name: citizen.name,
    protocolKey: protocol,
  });
  return pt;
}

export function stepPerturbationTests(sim) {
  const list = sim.society?.perturbationTests;
  if (!Array.isArray(list) || list.length === 0) return;

  for (const pt of list) {
    if (pt.status !== 'active') continue;
    if (sim.tick < pt.endTick) continue;

    const leader = sim.citizens.find((c) => c.id === pt.leaderId && c.alive)
      || sim.citizens.find((c) => c.alive && c.epistemic?.simulationSuspicion > 50)
      || sim.citizens.find((c) => c.alive);

    const shockDelta = (sim.hiddenShocks || []).length - (pt.baselineShocks || 0);
    const whisperDelta = (sim.whisperCount || 0) - (pt.baselineWhispers || 0);
    const detected = shockDelta > 0 || whisperDelta > 0;
    pt.status = 'completed';
    pt.outcome = detected ? 'response_detected' : 'null';

    if (leader) {
      if (detected) {
        recordAnomaly(sim, leader, 'perturbation_response', {
          x: leader.x,
          z: leader.z,
          params: { protocolKey: pt.protocol, shocks: String(shockDelta), whispers: String(whisperDelta) },
        });
        sim.logChronicle('anomaly', 'sim.perturbationDetected', {
          name: leader.name,
          protocolKey: pt.protocol,
          pct: Math.round(leader.epistemic.simulationSuspicion),
        });
        sim.enqueueLlmEvent?.('anomaly_analysis', leader, {
          anomalyType: 'perturbation_response',
          protocol: pt.protocol,
          highUrgency: true,
        });
      } else {
        sim.logChronicle('discovery', 'sim.perturbationNull', {
          name: leader.name,
          protocolKey: pt.protocol,
        });
      }
    }
  }
}

