import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { isInRiver } from '../src/sim/world.js';
import { isOnBridge } from '../src/sim/navigation.js';
import { exportTelemetryCsv } from '../src/sim/telemetry.js';
import { maybeProposeExperiment, contributeExperimentSample } from '../src/sim/experiments.js';
import { recordAnomaly } from '../src/sim/awakening.js';

function run() {
  const sim = new Simulation(20261228);
  const seasonsSeen = new Set([sim.world.season]);
  const temps = [sim.world.temperature];

  // Run 1,200 headless ticks (~300 sim seconds = 7.5 days across seasons)
  for (let t = 0; t < 1200; t += 1) {
    sim.step();
    seasonsSeen.add(sim.world.season);
    temps.push(sim.world.temperature);
    if (t === 300) sim.dropMonolith(8, 5);
    if (t === 500) sim.triggerEcologicalPulse('bloom');
    if (t === 700) sim.triggerWeather('storm');
  }

  // Assert zero NaN in citizens & wildlife
  const living = sim.citizens.filter((c) => c.alive);
  assert.ok(living.length >= 20, `Expected >=20 living citizens, got ${living.length}`);
  for (const c of living) {
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.z), `NaN pos for ${c.id}`);
    assert.ok(Number.isFinite(c.needs.hunger) && Number.isFinite(c.needs.energy), `NaN needs for ${c.id}`);
    assert.ok(Number.isFinite(c.epistemic.simulationSuspicion), `NaN suspicion for ${c.id}`);
    assert.ok(Number.isFinite(c.epistemic.bayesian.logOdds), `NaN logOdds for ${c.id}`);
    assert.ok(Number.isFinite(c.health) && Number.isFinite(c.mood.valence), `NaN health/mood for ${c.id}`);
    if (isInRiver(c.x, c.z, -0.35)) {
      assert.ok(isOnBridge(sim, c.x, c.z), `Citizen ${c.name} standing in river off-bridge at (${c.x}, ${c.z})`);
    }
  }

  for (const b of sim.world.wildlife.birds) {
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z), 'NaN bird pos');
  }
  for (const d of sim.world.wildlife.deer) {
    assert.ok(Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.z), 'NaN deer pos');
  }

  // Seasons & temperature variation
  assert.ok(seasonsSeen.size >= 3, `Expected >=3 seasons seen, got ${[...seasonsSeen].join(',')}`);
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);
  assert.ok(maxT - minT >= 8, `Expected temp variation >=8°C, got ${minT}..${maxT}`);

  // Culture, decrees, telemetry
  assert.ok(sim.culture.speakerId, 'Civic speaker should be elected');
  assert.ok(sim.culture.activeDecree, 'Active civic decree should be enacted');
  assert.ok(sim.culture.memes.length >= 1, 'Expected at least 1 cultural meme');
  assert.ok(sim.telemetry.history.length >= 30, `Expected >=30 telemetry samples, got ${sim.telemetry.history.length}`);

  // Force Bayesian anomaly + full experiment replication + citation linkage
  const researcher = living[0];
  const prevSusp = researcher.epistemic.simulationSuspicion;
  recordAnomaly(sim, researcher, 'quantized_constants', { x: researcher.x, z: researcher.z });
  recordAnomaly(sim, researcher, 'world_boundary', { x: 41, z: 0 });
  assert.ok(researcher.epistemic.simulationSuspicion > prevSusp, 'Bayesian posterior should rise after anomalies');

  const exp = sim.experiments.find((e) => e.status === 'active') || maybeProposeExperiment(sim, researcher);
  assert.ok(exp, 'Expected an experiment to be proposed');
  while (exp.status === 'active') {
    contributeExperimentSample(sim, researcher, exp.id);
  }
  assert.equal(exp.status, 'concluded', 'Experiment should conclude cleanly');
  assert.ok(exp.treatiseId, 'Concluded experiment should publish a treatise');
  assert.ok(sim.archive.length >= 1, 'Archive should contain treatises');

  // Verify CSV export
  const csv = exportTelemetryCsv(sim);
  const csvLines = csv.split('\n');
  assert.ok(csvLines.length > 20 && csvLines[0].includes('culturalEntropy'), 'CSV export invalid');

  // Verify v2 serialize/deserialize round-trip
  const raw = sim.serialize();
  const sim2 = new Simulation(1);
  sim2.deserialize(raw);
  assert.equal(sim2.tick, sim.tick);
  assert.equal(sim2.world.season, sim.world.season);
  assert.equal(sim2.culture.memes.length, sim.culture.memes.length);
  assert.equal(sim2.experiments.length, sim.experiments.length);
  assert.equal(sim2.telemetry.history.length, sim.telemetry.history.length);

  console.log('Simulation soak test PASSED (1200 ticks).');
  console.log(JSON.stringify({
    living: living.length,
    era: sim.era,
    discoveries: sim.getDiscoveryCount(),
    buildings: sim.buildings.length,
    seasonsSeen: [...seasonsSeen],
    tempRange: `${minT}..${maxT} C`,
    memes: sim.culture.memes.length,
    decree: sim.culture.activeDecree?.id,
    experiments: sim.experiments.length,
    treatises: sim.archive.length,
    telemetrySamples: sim.telemetry.history.length,
    csvRows: csvLines.length - 1,
  }, null, 2));
}

run();
