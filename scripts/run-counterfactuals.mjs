import fs from 'node:fs';
import path from 'node:path';
import { Simulation } from '../src/sim/simulation.js';
import { WORLD_PRESETS, PARAM_MAP } from '../src/sim/worldParams.js';
import { isInquiryResolved } from '../src/sim/inquiry.js';

const SEED = 20261228;
const HORIZON = 1800;
const OUT_DIR = path.resolve(process.cwd(), 'tmp-counterfactuals');

const PRESET_MAP = Object.fromEntries(WORLD_PRESETS.map((p) => [p.id, p.params]));

function makeSim(presetId, overrides = {}, seed = SEED) {
  const sim = new Simulation(seed);
  const base = PRESET_MAP[presetId] || {};
  const merged = { ...base, ...overrides };
  // Apply initial regime directly before tick 0 so preset setup isn't counted as an Architect shock
  for (const [key, val] of Object.entries(merged)) {
    if (PARAM_MAP[key]) sim.worldParams[key] = val;
  }
  sim.hiddenShocks = [];
  return sim;
}

function collectMetrics(sim) {
  const living = sim.citizens.filter((c) => c.alive);
  const n = Math.max(1, living.length);
  const meanEvolution = Math.round((living.reduce((acc, c) => acc + (c.evolutionLevel || 1), 0) / n) * 100) / 100;
  const meanSuspicion = Math.round((living.reduce((acc, c) => acc + (c.epistemic?.simulationSuspicion || 0), 0) / n) * 100) / 100;
  const resolved = (sim.inquiries || []).filter((q) => isInquiryResolved(q));
  const domainCounts = { philosophical: 0, psychological: 0, scientific: 0, moral: 0 };
  for (const q of resolved) {
    if (domainCounts[q.domain] !== undefined) domainCounts[q.domain] += 1;
  }
  const changepoints = living.reduce(
    (acc, c) => acc + (c.epistemic?.witnessedAnomalies || []).filter((a) => a.type === 'statistical_changepoint').length,
    0,
  );
  const falsePositiveAlarms = sim.society?.falsePositiveAlarms ?? 0;

  return {
    living: living.length,
    year: sim.world.year,
    gdp: Math.round((sim.society?.gdp ?? 0) * 10) / 10,
    gini: Math.round((sim.society?.gini ?? 0) * 1000) / 1000,
    unemployment: Math.round((sim.society?.unemployment ?? 0) * 10) / 10,
    unrest: Math.round((sim.society?.unrest ?? 0) * 10) / 10,
    polarization: Math.round((sim.society?.polarization ?? 0) * 10) / 10,
    co2Ppm: Math.round((sim.society?.co2Ppm ?? 0) * 10) / 10,
    warmingAnomaly: Math.round((sim.society?.warmingAnomaly ?? 0) * 100) / 100,
    cleanEnergyShare: Math.round((sim.society?.cleanEnergyShare ?? 0) * 10) / 10,
    gridStability: Math.round((sim.society?.gridStability ?? 0) * 10) / 10,
    housingIndex: Math.round((sim.society?.housingIndex ?? 0) * 10) / 10,
    publicDebt: Math.round((sim.society?.publicDebt ?? 0) * 10) / 10,
    computeLoad: Math.round((sim.society?.computeLoad ?? 0) * 10) / 10,
    meanIq: Math.round((sim.society?.meanIq ?? 0) * 10) / 10,
    meanEvolution,
    meanSuspicion,
    inquiriesTotal: (sim.inquiries || []).length,
    inquiriesSolved: resolved.length,
    creationsCount: (sim.creations || []).length,
    falsePositiveAlarms,
    changepoints,
    moralResolved: domainCounts.moral,
    philosophicalResolved: domainCounts.philosophical,
    scientificResolved: domainCounts.scientific,
    psychologicalResolved: domainCounts.psychological,
  };
}

function runScenario(experiment, label, presetId, overrides = {}, opts = {}) {
  const sim = makeSim(presetId, overrides);
  const shockTick = opts.shockTick ?? null;
  const shockDelta = opts.shockDelta ?? 0;
  let baselineChangepoints = 0;
  let shockInjectedAt = null;
  let detectionLatencyTicks = null;

  for (let t = 0; t < HORIZON; t += 1) {
    if (shockTick !== null && t === shockTick) {
      baselineChangepoints = sim.citizens.reduce(
        (acc, c) => acc + (c.epistemic?.witnessedAnomalies || []).filter((a) => a.type === 'statistical_changepoint').length,
        0,
      );
      const prev = sim.worldParams.algoPolarization;
      const span = PARAM_MAP.algoPolarization.max - PARAM_MAP.algoPolarization.min;
      const target = Math.min(PARAM_MAP.algoPolarization.max, prev + shockDelta * span);
      sim.setWorldParam('algoPolarization', Math.round(target));
      shockInjectedAt = sim.tick;
    }

    sim.step();

    if (shockInjectedAt !== null && detectionLatencyTicks === null) {
      const shocked = (sim.hiddenShocks || []).some((s) => s.key === 'algoPolarization' && (s.detectedBy?.length || 0) > 0);
      const cpNow = sim.citizens.reduce(
        (acc, c) => acc + (c.epistemic?.witnessedAnomalies || []).filter((a) => a.type === 'statistical_changepoint').length,
        0,
      );
      if (shocked || cpNow > baselineChangepoints) {
        detectionLatencyTicks = sim.tick - shockInjectedAt;
      }
    }
  }

  const metrics = collectMetrics(sim);
  return {
    experiment,
    label,
    presetId,
    shockDelta: shockDelta || 0,
    misinfoNoise: sim.worldParams.misinfoNoise,
    detectionLatencyTicks: detectionLatencyTicks ?? -1,
    ...metrics,
  };
}

function toCsv(rows) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
}

function run() {
  const start = Date.now();
  const rows = [
    // 1. Automation Dividend
    runScenario('1_automation_dividend', 'contemporary_2026', 'contemporary_2026'),
    runScenario('1_automation_dividend', 'ai_singularity', 'ai_singularity'),
    runScenario('1_automation_dividend', 'ai_singularity_ubi75', 'ai_singularity', { ubiLevel: 75 }),

    // 2. Info Noise & Collective Lucidity (equalized cognitiveMultiplier)
    runScenario('2_info_noise_lucidity', 'contemporary_2026_eq_cog', 'contemporary_2026', { cognitiveMultiplier: 1.55 }),
    runScenario('2_info_noise_lucidity', 'algorithmic_dystopia_eq_cog', 'algorithmic_dystopia', { cognitiveMultiplier: 1.55 }),

    // 3. Climate Techno-Solutionism
    runScenario('3_climate_techno_solutionism', 'climate_crisis_cog_1.0', 'climate_crisis', { cognitiveMultiplier: 1.0 }),
    runScenario('3_climate_techno_solutionism', 'climate_crisis_cog_2.3', 'climate_crisis', { cognitiveMultiplier: 2.3 }),

    // 4. Architect Signal-to-Noise Curve (veil lowered so changepoints are observable)
    runScenario('4_architect_snr', 'delta_0.15_noise_10', 'contemporary_2026', { misinfoNoise: 10, simulationVeil: 0 }, { shockTick: 400, shockDelta: 0.15 }),
    runScenario('4_architect_snr', 'delta_0.15_noise_70', 'contemporary_2026', { misinfoNoise: 70, simulationVeil: 0 }, { shockTick: 400, shockDelta: 0.15 }),
    runScenario('4_architect_snr', 'delta_0.45_noise_10', 'contemporary_2026', { misinfoNoise: 10, simulationVeil: 0 }, { shockTick: 400, shockDelta: 0.45 }),
    runScenario('4_architect_snr', 'delta_0.45_noise_70', 'contemporary_2026', { misinfoNoise: 70, simulationVeil: 0 }, { shockTick: 400, shockDelta: 0.45 }),

    // 5. Existential Reallocation
    runScenario('5_existential_reallocation', 'post_scarcity', 'post_scarcity'),
    runScenario('5_existential_reallocation', 'stagflation_crisis', 'stagflation_crisis'),
  ];

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const jsonPath = path.join(OUT_DIR, 'counterfactual-summary.json');
  const csvPath = path.join(OUT_DIR, 'counterfactual-summary.csv');
  const payload = {
    seed: SEED,
    horizonTicks: HORIZON,
    elapsedMs: Date.now() - start,
    runs: rows,
  };
  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.writeFileSync(csvPath, toCsv(rows), 'utf8');

  console.log(`Counterfactual suite PASSED (${rows.length} scenarios x ${HORIZON} ticks, seed=${SEED}, ${payload.elapsedMs}ms).`);
  console.log(`Exported: ${jsonPath}`);
  console.log(`Exported: ${csvPath}`);
  console.log(JSON.stringify(rows, null, 2));
}

run();
