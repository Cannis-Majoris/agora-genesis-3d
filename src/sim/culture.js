export const MEME_TEMPLATES = [
  { id: 'post_labor_ethic', trigger: 'social' },
  { id: 'open_weights_oath', trigger: 'tech' },
  { id: 'carbon_debt', trigger: 'ecology' },
  { id: 'housing_right', trigger: 'winter' },
  { id: 'algorithmic_fatigue', trigger: 'build' },
  { id: 'alignment_imperative', trigger: 'research' },
  { id: 'sovereign_mind', trigger: 'whisper' },
  { id: 'changepoint_omen', trigger: 'changepoint' },
  { id: 'civic_commons', trigger: 'anomaly' },
  { id: 'forty_second_loom', trigger: 'experiment' },
];

export const DECREE_IDS = [
  'harvest_reserve',
  'open_archive',
  'boundary_charter',
  'beacon_protocol',
  'mutual_hearth',
];

const DECREE_BONUSES = {
  harvest_reserve: { food: 1.4, gather: 1.15 },
  open_archive: { research: 1.45, memeSpread: 1.35 },
  boundary_charter: { edge: 1.6, experiment: 1.3 },
  beacon_protocol: { experiment: 1.6, research: 1.25 },
  mutual_hearth: { shelter: 1.4, social: 1.3, rest: 1.25 },
};

export const CIVIC_EVENT_IDS = [
  'science_symposium',
  'arts_festival',
  'civic_assembly',
  'energy_summit',
];

const EVENT_BONUSES = {
  science_symposium: { research: 1.25 },
  arts_festival: { memeSpread: 1.25, social: 1.25 },
  civic_assembly: { debate: 1.25 },
  energy_summit: { build: 1.25, research: 1.15 },
};

export function createCultureState() {
  return {
    memes: [],
    nextMemeId: 1,
    speakerId: null,
    speakerName: null,
    activeDecree: null, // { id, enactedTick, expiresTick, year, day, speakerName }
    councilHistory: [],
    activeEvent: null, // { id, hostId, hostName, startTick, expiresTick, year, day }
    eventHistory: [],
  };
}

export function coinMeme(sim, citizen, triggerKind = 'social', customRaw = null) {
  if (!sim.culture) sim.culture = createCultureState();
  if (!citizen || !citizen.alive) return null;

  let templateKey = null;
  let rawName = null;
  let rawMeaning = null;

  if (customRaw && typeof customRaw.name === 'string' && customRaw.name.trim()) {
    rawName = customRaw.name.trim().slice(0, 80);
    rawMeaning = String(customRaw.meaning || '').trim().slice(0, 180);
  } else {
    const existingKeys = new Set(sim.culture.memes.map((m) => m.templateKey).filter(Boolean));
    let candidates = MEME_TEMPLATES.filter((t) => !existingKeys.has(t.id));
    const exact = candidates.filter((t) => t.trigger === triggerKind);
    if (exact.length > 0) candidates = exact;
    if (candidates.length === 0) return null;
    templateKey = sim.rng.pick(candidates).id;
  }

  const meme = {
    id: `meme_${sim.culture.nextMemeId++}`,
    templateKey,
    rawName,
    rawMeaning,
    originatorId: citizen.id,
    originatorName: citizen.name,
    generation: citizen.generation,
    year: sim.world.year,
    day: sim.world.day,
    tick: sim.tick,
    kind: triggerKind,
    adopters: [citizen.id],
  };

  sim.culture.memes.unshift(meme);
  if (sim.culture.memes.length > 24) {
    sim.culture.memes.length = 24;
  }

  if (!Array.isArray(citizen.memes)) citizen.memes = [];
  if (!citizen.memes.includes(meme.id)) {
    citizen.memes.push(meme.id);
  }

  sim.logChronicle('social', 'sim.memeCoined', {
    name: citizen.name,
    memeKey: templateKey || undefined,
    rawMeme: rawName || undefined,
  });

  return meme;
}

export function spreadMeme(sim, fromCitizen, toCitizen) {
  if (!sim.culture || !fromCitizen || !toCitizen) return null;
  if (!Array.isArray(fromCitizen.memes) || fromCitizen.memes.length === 0) return null;
  if (!Array.isArray(toCitizen.memes)) toCitizen.memes = [];

  const shareable = fromCitizen.memes.filter((mid) => !toCitizen.memes.includes(mid));
  if (shareable.length === 0) return null;

  const rel = toCitizen.relationships?.[fromCitizen.id];
  const trustFactor = rel ? 0.35 + (rel.trust / 100) * 0.65 : 0.45;
  const rhetoricFactor = 0.7 + (fromCitizen.skills.rhetoric / 100) * 0.6;
  const archiveBonus = sim.techState?.printing_archive?.discovered ? 1.4 : getDecreeBonus(sim, 'memeSpread');
  const plasticity = sim.worldParams?.culturalPlasticity ?? 1.0;
  const eventBonus = getCivicEventBonus(sim, 'memeSpread');
  const prob = Math.min(0.94, 0.32 * trustFactor * rhetoricFactor * archiveBonus * plasticity * eventBonus);
  if (!sim.rng.chance(prob)) return null;

  const memeId = sim.rng.pick(shareable);
  const meme = sim.culture.memes.find((m) => m.id === memeId);
  if (!meme) return null;

  toCitizen.memes.push(memeId);
  if (!meme.adopters.includes(toCitizen.id)) {
    meme.adopters.push(toCitizen.id);
  }
  return meme;
}

export function getMemeAdoptionPct(sim, meme) {
  const livingIds = new Set(sim.citizens.filter((c) => c.alive).map((c) => c.id));
  if (livingIds.size === 0) return 0;
  let count = 0;
  for (const id of meme.adopters) {
    if (livingIds.has(id)) count += 1;
  }
  return Math.round((count / livingIds.size) * 100);
}

export function getTopMemes(sim, limit = 8) {
  if (!sim.culture || !Array.isArray(sim.culture.memes)) return [];
  return sim.culture.memes
    .map((m) => ({ ...m, adoptionPct: getMemeAdoptionPct(sim, m) }))
    .sort((a, b) => b.adoptionPct - a.adoptionPct)
    .slice(0, limit);
}

export function electSpeaker(sim) {
  if (!sim.culture) sim.culture = createCultureState();
  const living = sim.citizens.filter((c) => c.alive && c.age >= 15);
  if (living.length === 0) {
    sim.culture.speakerId = null;
    sim.culture.speakerName = null;
    return null;
  }

  let best = living[0];
  let bestScore = -1;
  for (const c of living) {
    let incomingTrust = 0;
    for (const o of living) {
      if (o.id === c.id) continue;
      const r = o.relationships?.[c.id];
      if (r) incomingTrust += r.trust;
    }
    const score = incomingTrust + c.skills.rhetoric * 1.4 + (c.treatisesAuthored || 0) * 14 + (c.experimentsJoined || 0) * 8;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  sim.culture.speakerId = best.id;
  sim.culture.speakerName = best.name;
  return best;
}

export function holdCivicCouncil(sim) {
  if (!sim.culture) sim.culture = createCultureState();
  const living = sim.citizens.filter((c) => c.alive);
  if (living.length < 18) return null;

  const speaker = electSpeaker(sim);
  if (!speaker) return null;

  const cur = sim.culture.activeDecree;
  if (cur && sim.tick < cur.expiresTick) return cur;

  const awakenedCount = living.filter((c) => c.epistemic.simulationSuspicion >= 30).length;
  const meanSusp = living.reduce((acc, c) => acc + c.epistemic.simulationSuspicion, 0) / Math.max(1, living.length);
  const hasLib = sim.buildings.some((b) => b.stage === 'complete' && b.type === 'library');
  const hasObs = sim.buildings.some((b) => b.stage === 'complete' && (b.type === 'observatory' || b.type === 'telemetry_tower'));

  let decreeId = 'open_archive';
  if (sim.world.stockpile.food < 55 || sim.world.ecologyPulse?.kind === 'drought') {
    decreeId = 'harvest_reserve';
  } else if (sim.world.season === 'winter' || sim.world.weather === 'storm') {
    decreeId = 'mutual_hearth';
  } else if (hasObs && (awakenedCount >= 3 || meanSusp >= 24)) {
    decreeId = 'beacon_protocol';
  } else if (awakenedCount >= 2 || sim.world.monoliths.length > 0) {
    decreeId = 'boundary_charter';
  } else if (hasLib || sim.era >= 2) {
    decreeId = 'open_archive';
  }

  const decree = {
    id: decreeId,
    enactedTick: sim.tick,
    expiresTick: sim.tick + 180,
    year: sim.world.year,
    day: sim.world.day,
    speakerId: speaker.id,
    speakerName: speaker.name,
  };
  sim.culture.activeDecree = decree;
  sim.culture.councilHistory.unshift(decree);
  if (sim.culture.councilHistory.length > 16) sim.culture.councilHistory.length = 16;

  sim.logChronicle('debate', 'sim.decreeEnacted', {
    speaker: speaker.name,
    decreeKey: decreeId,
  });

  return decree;
}

export function getDecreeBonus(sim, bonusType) {
  const active = sim.culture?.activeDecree;
  if (!active || sim.tick > active.expiresTick) return 1.0;
  return DECREE_BONUSES[active.id]?.[bonusType] || 1.0;
}

export function getCivicEventBonus(sim, bonusType) {
  const active = sim.culture?.activeEvent;
  if (!active || sim.tick >= active.expiresTick) return 1.0;
  return EVENT_BONUSES[active.id]?.[bonusType] || 1.0;
}

export function maybeStartCivicEvent(sim) {
  if (!sim.autonomous) return null;
  if (!sim.culture) sim.culture = createCultureState();
  if (!Array.isArray(sim.culture.eventHistory)) sim.culture.eventHistory = [];

  if (sim.culture.activeEvent && sim.tick >= sim.culture.activeEvent.expiresTick) {
    sim.culture.activeEvent = null;
  }
  if (sim.culture.activeEvent) return sim.culture.activeEvent;

  const living = sim.citizens.filter((c) => c.alive);
  if (living.length < 18) return null;

  const soc = sim.society || {};
  const p = sim.worldParams || {};
  let eventId = 'science_symposium';
  if ((soc.unrest ?? 0) >= 38 || (soc.polarization ?? 0) >= 55) {
    eventId = 'civic_assembly';
  } else if ((soc.gridStability ?? 94) < 82 || (soc.co2Ppm ?? 425) > 445) {
    eventId = 'energy_summit';
  } else if ((p.creativeSubsidy ?? 25) >= 30 || (p.culturalPlasticity ?? 1.0) >= 1.15 || sim.rng.chance(0.45)) {
    eventId = 'arts_festival';
  }

  const skillKey = eventId === 'science_symposium' ? 'ai_science'
    : eventId === 'energy_summit' ? 'engineering'
      : 'civic_leadership';
  const host = [...living].sort((a, b) => (b.skills?.[skillKey] || 0) - (a.skills?.[skillKey] || 0))[0] || living[0];

  const event = {
    id: eventId,
    hostId: host.id,
    hostName: host.name,
    startTick: sim.tick,
    expiresTick: sim.tick + 72,
    year: sim.world.year,
    day: sim.world.day,
  };
  sim.culture.activeEvent = event;
  sim.culture.eventHistory.unshift(event);
  if (sim.culture.eventHistory.length > 12) sim.culture.eventHistory.length = 12;

  if (eventId === 'arts_festival') {
    if (sim.rng.chance(0.5)) coinMeme(sim, host, 'social');
    for (const c of living) {
      if (c.mood) c.mood.valence = Math.max(-1, Math.min(1, (c.mood.valence || 0) + 0.05));
    }
  } else if (eventId === 'civic_assembly' && soc.unrest > 0) {
    soc.unrest = Math.max(0, Math.round((soc.unrest - 4) * 10) / 10);
  }

  sim.logChronicle('social', 'sim.civicEventStarted', {
    eventKey: eventId,
    host: host.name,
  });
  return event;
}
