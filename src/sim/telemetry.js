export function createTelemetryState() {
  return {
    history: [],
    totalBirths: 0,
    totalDeaths: 0,
    totalMigrationsIn: 0,
    totalMigrationsOut: 0,
  };
}

export function computeCulturalEntropy(sim) {
  const living = sim.citizens.filter((c) => c.alive);
  if (living.length === 0) return 0;
  const memes = sim.culture?.memes || [];
  if (memes.length === 0) return 0;
  const livingIds = new Set(living.map((c) => c.id));
  const counts = [];
  let sum = 0;
  for (const m of memes) {
    let n = 0;
    for (const id of m.adopters) {
      if (livingIds.has(id)) n += 1;
    }
    if (n > 0) {
      counts.push(n);
      sum += n;
    }
  }
  if (sum === 0 || counts.length <= 1) return counts.length === 1 ? 0.15 : 0;
  let h = 0;
  for (const n of counts) {
    const p = n / sum;
    h -= p * Math.log2(p);
  }
  const maxH = Math.log2(counts.length);
  return maxH > 0 ? Math.round((h / maxH) * 100) / 100 : 0;
}

export function recordTelemetrySample(sim) {
  if (!sim.telemetry) sim.telemetry = createTelemetryState();
  const living = sim.citizens.filter((c) => c.alive);
  const pop = living.length;
  const factions = { none: 0, traditionalist: 0, empiricist: 0, simulationist: 0, conspiracist: 0 };
  let sumSusp = 0;
  let maxSusp = 0;
  let awakened = 0;
  let trustSum = 0;
  let trustEdges = 0;
  let knownTechSum = 0;

  for (const c of living) {
    const f = c.epistemic?.faction || 'none';
    factions[f] = (factions[f] || 0) + 1;
    const s = c.epistemic?.simulationSuspicion || 0;
    sumSusp += s;
    if (s > maxSusp) maxSusp = s;
    if (s >= 35) awakened += 1;
    knownTechSum += (c.knownTechs?.length || 0);
    for (const r of Object.values(c.relationships || {})) {
      trustSum += r.trust || 0;
      trustEdges += 1;
    }
  }

  let citationsTotal = 0;
  for (const tr of sim.archive || []) {
    citationsTotal += tr.citedByCount || 0;
  }

  let evoSum = 0;
  for (const c of living) {
    evoSum += c.evolutionLevel || 1;
  }
  const inquiriesSolved = (sim.inquiries || []).filter((q) => q.status === 'provisional' || q.status === 'solved').length;
  const refutationsCount = (sim.inquiries || []).filter((q) => q.status === 'refuted').length;
  const creationsCount = (sim.creations || []).length;
  const meanEvolution = pop > 0 ? Math.round((evoSum / pop) * 100) / 100 : 1;

  const soc = sim.society || {};
  const foodPerCap = pop > 0 ? (sim.world.stockpile.food || 0) / pop : 0;
  const sample = {
    tick: sim.tick,
    year: sim.world.year,
    day: sim.world.day,
    season: sim.world.season || 'spring',
    population: pop,
    gdp: soc.gdp ?? 100,
    gini: soc.gini ?? 0.34,
    inflation: soc.inflation ?? 2.8,
    unemployment: soc.unemployment ?? 6.2,
    publicDebt: soc.publicDebt ?? 0,
    computeLoad: soc.computeLoad ?? 24,
    dependencyRatio: soc.dependencyRatio ?? 0.25,
    co2Ppm: soc.co2Ppm ?? 425,
    polarization: soc.polarization ?? 34,
    unrest: soc.unrest ?? 12,
    meanIq: soc.meanIq ?? 142,
    meanEvolution,
    inquiriesSolved,
    refutationsCount,
    falsePositiveAlarms: soc.falsePositiveAlarms ?? 0,
    creationsCount,
    meanSuspicion: pop > 0 ? Math.round((sumSusp / pop) * 10) / 10 : 0,
    maxSuspicion: Math.round(maxSusp * 10) / 10,
    awakenedPct: pop > 0 ? Math.round((awakened / pop) * 100) : 0,
    factions,
    culturalEntropy: computeCulturalEntropy(sim),
    socialCohesion: trustEdges > 0 ? Math.round((trustSum / trustEdges) * 10) / 10 : 0,
    knowledgeIndex: pop > 0 ? Math.round((knownTechSum / pop) * 100) / 100 : 0,
    citationsTotal,
    foodSecurity: Math.min(100, Math.round(foodPerCap * 28)),
    temperature: sim.world.temperature ?? 16,
    biomassPct: Math.round((sim.world.biomassRatio ?? 1) * 100),
  };

  sim.telemetry.history.push(sample);
  if (sim.telemetry.history.length > 90) {
    sim.telemetry.history.shift();
  }
  return sample;
}

function csvCell(val) {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportTelemetryCsv(sim) {
  const headers = [
    'tick', 'year', 'day', 'season', 'population', 'gdp', 'gini', 'inflation',
    'unemployment', 'publicDebt', 'computeLoad', 'dependencyRatio', 'co2Ppm',
    'polarization', 'unrest', 'meanIq', 'meanEvolution',
    'inquiriesSolved', 'refutationsCount', 'falsePositiveAlarms', 'creationsCount',
    'meanSuspicion', 'maxSuspicion', 'awakenedPct', 'none', 'traditionalist',
    'empiricist', 'simulationist', 'conspiracist', 'culturalEntropy', 'socialCohesion',
    'knowledgeIndex', 'citationsTotal', 'foodSecurity', 'temperature', 'biomassPct',
  ];
  const rows = [headers.join(',')];
  const history = sim.telemetry?.history || [];
  for (const s of history) {
    rows.push([
      s.tick, s.year, s.day, s.season, s.population, s.gdp ?? 100, s.gini ?? 0.34,
      s.inflation ?? 2.8, s.unemployment ?? 6.2, s.publicDebt ?? 0, s.computeLoad ?? 24,
      s.dependencyRatio ?? 0.25, s.co2Ppm ?? 425,
      s.polarization ?? 34, s.unrest ?? 12, s.meanIq ?? 142,
      s.meanEvolution ?? 1, s.inquiriesSolved ?? 0, s.refutationsCount ?? 0,
      s.falsePositiveAlarms ?? 0, s.creationsCount ?? 0,
      s.meanSuspicion, s.maxSuspicion, s.awakenedPct, s.factions?.none ?? 0,
      s.factions?.traditionalist ?? 0, s.factions?.empiricist ?? 0,
      s.factions?.simulationist ?? 0, s.factions?.conspiracist ?? 0,
      s.culturalEntropy, s.socialCohesion,
      s.knowledgeIndex, s.citationsTotal, s.foodSecurity, s.temperature, s.biomassPct,
    ].map(csvCell).join(','));
  }
  return rows.join('\n');
}
