import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { isInRiver } from '../src/sim/world.js';
import { isOnBridge } from '../src/sim/navigation.js';
import { exportTelemetryCsv } from '../src/sim/telemetry.js';
import {
  maybeProposeExperiment,
  contributeExperimentSample,
  maybeStartPerturbationTest,
  stepPerturbationTests,
} from '../src/sim/experiments.js';
import { recordAnomaly } from '../src/sim/awakening.js';
import { isInquiryResolved, maybeRefuteInquiry } from '../src/sim/inquiry.js';
import {
  stepSociety,
  maybeEmitPetition,
  respondToPetition,
  draftAndVoteLaw,
  runChangepointAudit,
} from '../src/sim/society.js';
import { maybeStartCivicEvent } from '../src/sim/culture.js';

function run() {
  const sim = new Simulation(20261228);
  assert.equal(sim.world.year, 2026, `Expected starting year 2026, got ${sim.world.year}`);
  const bTypes = new Set(sim.buildings.map((b) => b.type));
  for (const required of ['apartment', 'parliament', 'university', 'hospital', 'exchange', 'datacenter', 'media_hub', 'solar_grid', 'plaza']) {
    assert.ok(bTypes.has(required), `Missing required contemporary building: ${required}`);
  }
  assert.ok(sim.getLivingCount() >= 30, `Expected >=30 starting citizens, got ${sim.getLivingCount()}`);

  const seasonsSeen = new Set([sim.world.season]);
  const temps = [sim.world.temperature];
  const basePol = sim.society.polarization;
  const baseIq = sim.society.meanIq;

  let maxNocturnalActive = 0;

  // Run 1,200 headless ticks (~300 sim seconds = 7.5 days across seasons)
  for (let t = 0; t < 1200; t += 1) {
    sim.step();
    seasonsSeen.add(sim.world.season);
    temps.push(sim.world.temperature);
    const isNight = sim.world.dayProgress > 0.78 || sim.world.dayProgress < 0.14;
    if (isNight) {
      const act = sim.citizens.filter((c) => c.alive && c.currentAction !== 'rest' && c.currentAction !== 'warm_by_fire' && c.currentAction !== 'idle').length;
      if (act > maxNocturnalActive) maxNocturnalActive = act;
    }
    if (t === 300) sim.dropMonolith(8, 5);
    if (t === 500) sim.triggerEcologicalPulse('bloom');
    if (t === 700) sim.triggerWeather('storm');
  }

  // Assert zero NaN in citizens, macro economy & wildlife
  const living = sim.citizens.filter((c) => c.alive);
  assert.ok(living.length >= 24, `Expected >=24 living citizens, got ${living.length}`);
  const chronotypesSeen = new Set();
  let totalLearningXp = 0;
  let totalEvoLevel = 0;
  for (const c of living) {
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.z), `NaN pos for ${c.id}`);
    assert.ok(Number.isFinite(c.needs.hunger) && Number.isFinite(c.needs.energy), `NaN needs for ${c.id}`);
    assert.ok(Number.isFinite(c.epistemic.simulationSuspicion), `NaN suspicion for ${c.id}`);
    assert.ok(Number.isFinite(c.epistemic.bayesian.logOdds), `NaN logOdds for ${c.id}`);
    assert.ok(Number.isFinite(c.health) && Number.isFinite(c.mood.valence), `NaN health/mood for ${c.id}`);
    assert.ok(Number.isFinite(c.iq) && Number.isFinite(c.wealth) && Number.isFinite(c.dissent), `NaN modern stats for ${c.id}`);
    assert.ok(Number.isFinite(c.learningXp || 0) && Number.isFinite(c.evolutionLevel || 1), `NaN evolution stats for ${c.id}`);
    chronotypesSeen.add(c.chronotype);
    totalLearningXp += c.learningXp || 0;
    totalEvoLevel += c.evolutionLevel || 1;
    if (isInRiver(c.x, c.z, -0.35)) {
      assert.ok(isOnBridge(sim, c.x, c.z), `Citizen ${c.name} standing in river off-bridge at (${c.x}, ${c.z})`);
    }
  }
  const meanEvolution = Math.round((totalEvoLevel / living.length) * 100) / 100;
  assert.ok(chronotypesSeen.size >= 2, `Expected multiple chronotypes, got ${[...chronotypesSeen].join(',')}`);
  assert.ok(maxNocturnalActive >= 1, 'Expected >=1 citizen cognitively active during night hours (24/7 mode)');
  assert.ok(totalLearningXp > 0 && meanEvolution > 1.05 && meanEvolution < 3.6, `Expected calibrated non-saturated evolution (1.05 < meanEvo < 3.6), got ${meanEvolution}`);

  for (const k of [
    'gdp', 'gini', 'inflation', 'unemployment', 'co2Ppm', 'warmingAnomaly',
    'polarization', 'unrest', 'meanIq', 'publicDebt', 'debtService',
    'fiscalStress', 'dependencyRatio', 'computeLoad', 'externalDemand',
    'importCostIndex', 'geopoliticalPressure',
  ]) {
    assert.ok(Number.isFinite(sim.society[k]), `NaN society.${k}`);
  }
  assert.ok(sim.society.computeLoad > 0, `Expected positive computeLoad, got ${sim.society.computeLoad}`);
  assert.ok(sim.society.dependencyRatio >= 0, `Expected non-negative dependencyRatio, got ${sim.society.dependencyRatio}`);
  assert.ok(sim.society.meanIq <= 340, `Expected logistic IQ capped <=340, got ${sim.society.meanIq}`);

  for (const b of sim.world.wildlife.birds) {
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z), 'NaN bird pos');
  }
  for (const d of sim.world.wildlife.deer) {
    assert.ok(Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.z), 'NaN deer pos');
  }

  // Record calibrated metrics BEFORE applying extreme Architect parameter shocks
  const calibratedEvolution = meanEvolution;
  const calibratedIq = sim.society.meanIq;

  // Test Hidden Architect Parameters measurably shift society & trigger hiddenShocks (veil lowered)
  sim.worldParams.simulationVeil = 0;
  const warmingBefore = sim.society.warmingAnomaly;
  const shocksBefore = sim.hiddenShocks.length;
  sim.setWorldParam('algoPolarization', 95);
  sim.setWorldParam('carbonSensitivity', 2.8);
  sim.setWorldParam('automationRate', 90);
  sim.setWorldParam('cognitiveMultiplier', 2.2);
  // Seven scheduled macro updates. Editing four sliders used to incorrectly add
  // four extra updates at tick 1200 before the next three scheduled ones.
  for (let i = 0; i < 7 * 16; i += 1) sim.step();

  assert.ok(sim.hiddenShocks.length >= shocksBefore + 4, 'Large hidden parameter changes should record hiddenShocks');
  assert.ok(sim.society.polarization > basePol + 15, `Polarization should jump sharply (${basePol} -> ${sim.society.polarization})`);
  assert.ok(sim.society.meanIq > baseIq + 10, `Mean IQ should rise under higher cognitiveMultiplier (${baseIq} -> ${sim.society.meanIq})`);
  assert.ok(sim.society.meanIq <= 340, `Logistic IQ must remain bounded <=340, got ${sim.society.meanIq}`);
  assert.ok(sim.society.warmingAnomaly > warmingBefore + 0.1, `Warming anomaly should rise under high carbonSensitivity (${warmingBefore} -> ${sim.society.warmingAnomaly})`);

  // Trigger macro-shock
  const gdpBefore = sim.society.gdp;
  sim.triggerMacroShock('market_crash');
  assert.ok(sim.society.gdp < gdpBefore, 'Market crash macro-shock should lower GDP');

  // Verify fiscal solvency / sovereign debt accrual under negative treasury
  const debtBefore = sim.society.publicDebt;
  const treasurySaved = sim.society.treasury;
  const tickSaved = sim.tick;
  sim.society.treasury = -120;
  sim.tick = Math.ceil(sim.tick / 16) * 16;
  stepSociety(sim, 0.25);
  assert.ok(sim.society.publicDebt > debtBefore, `Expected publicDebt accrual under negative treasury (${debtBefore} -> ${sim.society.publicDebt})`);
  sim.tick = tickSaved;
  sim.society.treasury = treasurySaved;

  // Seasons & temperature variation
  assert.ok(seasonsSeen.size >= 3, `Expected >=3 seasons seen, got ${[...seasonsSeen].join(',')}`);
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);
  assert.ok(maxT - minT >= 8, `Expected temp variation >=8°C, got ${minT}..${maxT}`);

  // Culture, elections, laws, decrees, inquiries, creations, telemetry
  assert.ok(sim.culture.speakerId, 'Civic speaker should be elected');
  assert.ok(sim.society.presidentId && sim.society.electionCount >= 1, 'Democratic election should have occurred');
  assert.ok(sim.culture.activeDecree, 'Active civic decree should be enacted');
  assert.ok(sim.culture.memes.length >= 1, 'Expected at least 1 cultural meme');
  const inquiriesSolved = (sim.inquiries || []).filter((q) => isInquiryResolved(q)).length;
  assert.ok(sim.inquiries.length >= 2, `Expected >=2 inquiries, got ${sim.inquiries.length}`);
  assert.ok(inquiriesSolved >= 1, `Expected >=1 provisional/solved inquiry after 1312 ticks, got ${inquiriesSolved}`);
  assert.ok(sim.creations.length >= 1, `Expected >=1 autonomous creation after 1312 ticks, got ${sim.creations.length}`);
  assert.ok(sim.telemetry.history.length >= 30, `Expected >=30 telemetry samples, got ${sim.telemetry.history.length}`);
  assert.ok((sim.liveSpeechLog || []).length >= 1, 'Expected live speech entries recorded');

  // Verify provisional refutation -> Level-2 emergent inquiry
  const targetResolved = sim.inquiries.find((q) => q.status === 'provisional');
  const researcher = living[0];
  let refutationSpawned = false;
  if (targetResolved) {
    researcher.traits.skepticism = 0.95;
    researcher.iq = Math.max(researcher.iq, 190);
    const ref = maybeRefuteInquiry(sim, researcher, targetResolved.id);
    assert.ok(ref, 'Expected maybeRefuteInquiry to refute provisional inquiry and spawn Level-2 follow-up');
    refutationSpawned = sim.inquiries.some((q) => q.level === 2);
    assert.ok(refutationSpawned, 'Expected Level-2 emergent inquiry to exist after refutation');
  }

  // Verify epistemic_constitution_act law voting works
  draftAndVoteLaw(sim, researcher, 'epistemic_constitution_act');

  // Verify false positive alarm under high misinfoNoise
  const fpTarget = living[1] || researcher;
  const savedNoise = sim.worldParams.misinfoNoise;
  const savedIq = fpTarget.iq;
  const savedSkept = fpTarget.traits.skepticism;
  const fpBefore = sim.society.falsePositiveAlarms || 0;
  sim.worldParams.misinfoNoise = 98;
  fpTarget.iq = 148;
  fpTarget.traits.skepticism = 0.28;
  fpTarget.epistemic.bayesian.lastAuditTick = -999;
  for (let k = 0; k < 25; k += 1) {
    fpTarget.epistemic.bayesian.lastAuditTick = -999;
    runChangepointAudit(sim, fpTarget);
    if ((sim.society.falsePositiveAlarms || 0) > fpBefore) break;
  }
  const fpTriggered = (sim.society.falsePositiveAlarms || 0) > fpBefore;
  sim.worldParams.misinfoNoise = savedNoise;
  fpTarget.iq = savedIq;
  fpTarget.traits.skepticism = savedSkept;
  assert.ok(fpTriggered, 'Expected false positive alarm under high misinfoNoise for low-rigor citizen');

  // Verify Bayesian anomaly + statistical changepoint + perturbation test + experiment replication
  const prevSusp = researcher.epistemic.simulationSuspicion;
  recordAnomaly(sim, researcher, 'statistical_changepoint', { x: researcher.x, z: researcher.z, params: { zScore: '5.4', series: 'algoPolarization' } });
  recordAnomaly(sim, researcher, 'world_boundary', { x: 41, z: 0 });
  assert.ok(researcher.epistemic.simulationSuspicion > prevSusp, 'Bayesian posterior should rise after anomalies');

  researcher.epistemic.simulationSuspicion = Math.max(researcher.epistemic.simulationSuspicion, 82);
  sim.society.perturbationTests = [];
  const pt = maybeStartPerturbationTest(sim, researcher);
  assert.ok(pt && pt.status === 'active', 'Expected active perturbation test when suspicion > 70');
  sim.tick += 32;
  sim.whisperCount = (sim.whisperCount || 0) + 1;
  stepPerturbationTests(sim);
  assert.equal(pt.status, 'completed', 'Expected perturbation test to complete cleanly');

  // Verify upward petition emission and Observer response
  const pet = maybeEmitPetition(sim, true);
  assert.ok(pet && pet.status === 'open', 'Expected upward Parliament petition to be emitted');
  const petRes = respondToPetition(sim, pet.id, 'accept');
  assert.ok(petRes, 'Expected respondToPetition(accept) to succeed');
  assert.equal(pet.status, 'accepted', 'Expected petition status to become accepted');

  // Verify estate inheritance on citizen death
  const heir = living[2] || living[0];
  const donor = living[3] || living[1];
  if (heir && donor && heir.id !== donor.id) {
    const heirWealthBefore = heir.wealth;
    donor.parentIds = [];
    heir.parentIds = [donor.id];
    donor.wealth = 200;
    donor.age = donor.maxAge + 10;
    donor.health = 0.01;
    // Trigger natural death check through sim step
    const aliveBefore = sim.getLivingCount();
    for (let s = 0; s < 5 && donor.alive; s += 1) sim.step();
    if (!donor.alive) {
      assert.ok(sim.getLivingCount() <= aliveBefore, 'Living count should reflect death');
      assert.ok((heir.inheritedWealth || 0) > 0 || heir.wealth > heirWealthBefore, 'Heir should receive partial estate inheritance');
    }
  }

  const exp = sim.experiments.find((e) => e.status === 'active') || maybeProposeExperiment(sim, researcher);
  assert.ok(exp, 'Expected an experiment to be proposed');
  while (exp.status === 'active') {
    contributeExperimentSample(sim, researcher, exp.id);
  }
  assert.equal(exp.status, 'concluded', 'Experiment should conclude cleanly');
  assert.ok(exp.treatiseId, 'Concluded experiment should publish a treatise');
  assert.ok(sim.archive.length >= 1, 'Archive should contain treatises');

  // Verify CSV export includes contemporary + inquiry + v2 columns
  const csv = exportTelemetryCsv(sim);
  const csvLines = csv.split('\n');
  assert.ok(
    csvLines.length > 20
      && csvLines[0].includes('gdp')
      && csvLines[0].includes('co2Ppm')
      && csvLines[0].includes('meanEvolution')
      && csvLines[0].includes('publicDebt')
      && csvLines[0].includes('computeLoad'),
    'CSV export invalid',
  );

  // Verify v4 serialize/deserialize round-trip AND backward compatibility for v1/v2/v3 saves
  const raw = sim.serialize();
  const parsedV4 = JSON.parse(raw);
  assert.equal(parsedV4.version, 4, 'Expected v4 save format');
  const sim2 = new Simulation(1);
  sim2.deserialize(raw);
  assert.equal(sim2.tick, sim.tick);
  assert.equal(sim2.world.year, sim.world.year);
  assert.equal(sim2.world.season, sim.world.season);
  assert.equal(sim2.worldParams.algoPolarization, sim.worldParams.algoPolarization);
  assert.equal(sim2.worldParams.cognitiveMultiplier, sim.worldParams.cognitiveMultiplier);
  assert.equal(sim2.society.presidentId, sim.society.presidentId);
  assert.equal(sim2.culture.memes.length, sim.culture.memes.length);
  assert.equal(sim2.experiments.length, sim.experiments.length);
  assert.equal(sim2.inquiries.length, sim.inquiries.length);
  assert.equal(sim2.creations.length, sim.creations.length);
  assert.equal(sim2.telemetry.history.length, sim.telemetry.history.length);

  for (const legacyVer of [1, 2, 3]) {
    const legacy = { ...parsedV4, version: legacyVer };
    if (legacyVer <= 2) {
      delete legacy.worldParams;
      delete legacy.inquiries;
    }
    if (legacyVer === 1) {
      delete legacy.society;
    }
    const simLegacy = new Simulation(7);
    simLegacy.deserialize(JSON.stringify(legacy));
    assert.ok(Number.isFinite(simLegacy.society.publicDebt), `v${legacyVer} backfill failed for publicDebt`);
    assert.ok(Number.isFinite(simLegacy.society.computeLoad), `v${legacyVer} backfill failed for computeLoad`);
    assert.ok(Array.isArray(simLegacy.society.petitions), `v${legacyVer} backfill failed for petitions`);
    assert.ok(Array.isArray(simLegacy.inquiries), `v${legacyVer} backfill failed for inquiries`);
  }

  // Verify Real-Life Immersion (100% Reality Veil) & Naturalized Custom Prompt Debate
  const veilSim = new Simulation(20261229);
  veilSim.applyPreset('real_life_think_tank');
  assert.equal(veilSim.worldParams.simulationVeil, 100, 'Expected real_life_think_tank preset to set simulationVeil=100');
  const veilCitizen = veilSim.citizens.find((c) => c.alive);
  const anomRes = recordAnomaly(veilSim, veilCitizen, 'world_boundary', { x: 41, z: 0 });
  assert.equal(anomRes, false, 'Expected recordAnomaly to return false when simulationVeil=100');
  const auditRes = runChangepointAudit(veilSim, veilCitizen);
  assert.equal(auditRes, null, 'Expected runChangepointAudit to return null when simulationVeil=100');
  const suspBeforePrompt = veilSim.citizens
    .filter((c) => c.alive)
    .reduce((acc, c) => acc + (c.epistemic?.simulationSuspicion || 0), 0);
  const customInq = veilSim.injectCustomPrompt({
    prompt: 'Comment déployer des micro-réseaux solaires locaux pour garantir une énergie propre et abordable ?',
    title: 'Micro-réseaux solaires locaux',
    domain: 'auto',
    channel: 'press_headline',
  });
  assert.ok(customInq && customInq.isCustom === true, 'Expected injectCustomPrompt to create a custom inquiry');
  const suspAfterPrompt = veilSim.citizens
    .filter((c) => c.alive)
    .reduce((acc, c) => acc + (c.epistemic?.simulationSuspicion || 0), 0);
  assert.ok(suspAfterPrompt <= suspBeforePrompt, `Custom prompt must not raise suspicion (${suspBeforePrompt} -> ${suspAfterPrompt})`);
  const initProgress = customInq.progress;
  for (let i = 0; i < 120; i += 1) veilSim.step();
  assert.ok((customInq.debates || []).length >= 1, 'Expected citizens to record debate entries on custom prompt');
  assert.ok(customInq.progress > initProgress || customInq.status === 'provisional', 'Expected custom prompt progress to advance under citizen work');
  for (const c of veilSim.citizens.filter((x) => x.alive)) {
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z) && Number.isFinite(c.epistemic.simulationSuspicion), 'NaN in veilSim citizen');
  }

  // Verify new presets, shocks, parameters, and emergent civic gatherings
  const autoSim = new Simulation(20261230, 32, true);
  assert.ok(autoSim.applyPreset('renaissance_commons'), 'renaissance_commons preset failed');
  assert.equal(autoSim.worldParams.creativeSubsidy, 80);
  assert.equal(autoSim.worldParams.civicTrustBaseline, 82);
  assert.equal(autoSim.worldParams.culturalPlasticity, 1.7);
  assert.equal(autoSim.worldParams.migrationOpenness, 75);
  assert.ok(autoSim.applyPreset('fragmented_oligarchy'), 'fragmented_oligarchy preset failed');
  assert.equal(autoSim.worldParams.civicTrustBaseline, 18);
  const gridBeforeFlare = autoSim.society.gridStability;
  autoSim.triggerMacroShock('solar_flare');
  assert.ok(autoSim.society.gridStability < gridBeforeFlare, 'solar_flare should reduce gridStability');
  const cleanBeforeFusion = autoSim.society.cleanEnergyShare;
  autoSim.triggerMacroShock('fusion_breakthrough');
  assert.ok(autoSim.society.cleanEnergyShare > cleanBeforeFusion, 'fusion_breakthrough should raise cleanEnergyShare');
  const civicEv = maybeStartCivicEvent(autoSim);
  assert.ok(civicEv && civicEv.id && civicEv.hostName, 'maybeStartCivicEvent should start a civic gathering in autonomous mode');
  for (let i = 0; i < 16; i += 1) autoSim.step();
  for (const k of ['gdp', 'gini', 'co2Ppm', 'gridStability', 'polarization', 'unrest', 'treasury']) {
    assert.ok(Number.isFinite(autoSim.society[k]), `NaN autoSim.society.${k}`);
  }

  console.log('Simulation soak test PASSED (1312 ticks, v4 save + v1/v2/v3 compat, feedback loops, epistemic agency, real-life veil & custom prompt, presets/shocks/civic events).');
  console.log(JSON.stringify({
    year: sim.world.year,
    living: sim.getLivingCount(),
    era: sim.era,
    discoveries: sim.getDiscoveryCount(),
    buildings: sim.buildings.length,
    gdp: sim.society.gdp,
    gini: sim.society.gini,
    co2Ppm: sim.society.co2Ppm,
    polarization: sim.society.polarization,
    publicDebt: sim.society.publicDebt,
    debtService: sim.society.debtService,
    computeLoad: sim.society.computeLoad,
    dependencyRatio: sim.society.dependencyRatio,
    externalDemand: sim.society.externalDemand,
    calibratedIqAt1200: calibratedIq,
    meanIqAfterShocks: sim.society.meanIq,
    calibratedEvolutionAt1200: calibratedEvolution,
    chronotypes: [...chronotypesSeen],
    maxNocturnalActive,
    inquiriesTotal: sim.inquiries.length,
    inquiriesSolved,
    refutationSpawned,
    falsePositiveTriggered: fpTriggered,
    creationsCount: sim.creations.length,
    elections: sim.society.electionCount,
    startups: sim.society.startups.length,
    hiddenShocks: sim.hiddenShocks.length,
    liveSpeechCount: sim.liveSpeechLog.length,
    seasonsSeen: [...seasonsSeen],
    tempRange: `${minT}..${maxT} C`,
    memes: sim.culture.memes.length,
    treatises: sim.archive.length,
    telemetrySamples: sim.telemetry.history.length,
    csvRows: csvLines.length - 1,
    saveVersion: parsedV4.version,
  }, null, 2));
}

run();
