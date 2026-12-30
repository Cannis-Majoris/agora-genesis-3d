import { trackIntent, learnStrategy } from './intentions.js';
// Online learning uses outcomes from the agent's own completed tasks.
// Store a moving estimate per action and context, bounded independently of age.
function wellbeing(c) {
  return c.needs.energy - c.needs.hunger + c.needs.social * 0.4 + c.health + c.needs.shelter * 0.3;
}
function context(sim) {
  return sim.world.weather === 'clear' ? 'dry' : 'wet';
}

export function beginAction(sim, c) {
  c.baseline = {
    context: context(sim), wellbeing: wellbeing(c), tick: sim.tick,
    xp: c.learningXp, wealth: c.wealth, solved: c.problemsSolved,
  };
  if (sim.autonomous) trackIntent(c);
}

export function learnOutcome(sim, c, blocked = false) {
  const b = c.baseline;
  if (!b) return;
  if (sim.autonomous) learnStrategy(c,blocked);
  const key = b.context + '/' + c.currentAction;
  const memory = c.outcomes ??= {};
  const old = memory[key] || { mean: 0, visits: 0 };
  const innovation = c.values?.innovation ?? 0.5;
  const reward = (wellbeing(c) - b.wellbeing) * 0.36
    + (c.learningXp - b.xp) * (0.32 + innovation)
    + (c.wealth - b.wealth) * 0.5 + (c.problemsSolved - b.solved) * 5
    - Math.min(5, (sim.tick - b.tick) * 0.04);
  const mean = old.mean + 0.35 * (Math.max(-15, Math.min(15, reward)) - old.mean);
  if (Number.isFinite(mean)) memory[key] = { mean, visits: old.visits + 1 };
  c.baseline = null;
}

export function experienceBonus(sim, c, action) {
  const record = c.outcomes?.[context(sim) + '/' + action];
  if (!record) return 0;
  return record.mean * (sim.worldParams.experienceWeight ?? 1);
}

// A small, reproducible engineering challenge. Each city has a fixed twelve-unit
// budget. Simulate hourly supply, storage losses and demand over two days,
// scoring only the second day so the battery has a warm-up period.
export function coverage(plan, latitude, scenario, conditions = {}) {
  const { daylight = 12, sunlight = 1, windScale = 1, demandScale = 1 } = conditions;
  const [solar, wind, battery] = plan;
  let stored = 0, demand = 0, served = 0;
  for (let h = 0; h < 48; h++) {
    const hour = h % 24;
    const sun = sunlight * Math.max(0, Math.cos((hour - 12) * Math.PI / daylight));
    const cloud = 0.76 + 0.22 * Math.sin(scenario * 2.7 + h * 0.21);
    const breeze = 0.26 + 0.18 * Math.sin(h * 0.45 + scenario) + Math.abs(latitude) / 400;
    const supply = solar * sun * cloud * (1.45 - Math.abs(latitude) / 100) + wind * breeze * windScale;
    const load = demandScale * (2.6 + (hour >= 17 && hour < 22 ? 1.8 : 0) + 0.2 * Math.cos(h + scenario));
    const discharge = Math.min(stored, Math.max(0, load - supply));
    stored = Math.min(3 * battery, stored - discharge + Math.max(0, supply - load) * 0.88);
    if (h >= 24) {
      demand += load;
      served += Math.min(load, supply + discharge);
    }
  }
  return 100 * served / demand;
}

export function createLab(latitude) {
  const plan = [10, 1, 1];
  const initial = coverage(plan, latitude, 3);
  return { latitude, initial, score: initial, plan, trials: 0, accepted: 0, history: [], imported: null };
}

// Re-evaluate the reference and the incumbent on exactly the same hourly loads.
// Use coarse demand bands so a change of season, storm or growth can reopen the search.
export function updateLab(sim) {
  const { lab, season, weather } = sim.world;
  if (!lab) return;
  const residents = Math.floor(sim.getLivingCount() / 8);
  const compute = Math.floor(sim.society.computeLoad / 20) || 0;
  const regime = [season,weather,residents,compute].join('/');
  if (lab.regime === regime) return;
  const summer = season === 'summer', winter = season === 'winter';
  const conditions = {
    daylight: 12 + (summer ? 1 : winter ? -1 : 0) * Math.abs(lab.latitude) * 0.07,
    sunlight: weather === 'storm' ? 0.35 : weather === 'rain' ? 0.58 : 1,
    windScale: weather === 'storm' ? 1.32 : weather === 'rain' ? 1.12 : summer ? 0.76 : 1,
    demandScale: 0.68 + residents * 0.045 + compute * 0.025 + (winter ? 0.13 : 0),
  };
  lab.regime = regime;
  lab.conditions = conditions;
  lab.initial = coverage([10,1,1],lab.latitude,3,conditions);
  lab.score = coverage(lab.plan,lab.latitude,3,conditions);
}

export function prototype(sim, c) {
  const lab = sim.world.lab;
  if (!lab) return;
  const rounds = Math.round(sim.worldParams.prototypeBudget);
  for (let i = 0; i < rounds; i++) {
    const candidate = lab.imported?.slice() || lab.plan.slice();
    if (lab.imported) lab.imported = null;
    else {
      const shifts = sim.rng.chance(c.traits.creativity * 0.5) ? 3 : 1;
      for (let j = 0; j < shifts; j++) {
        const from = sim.rng.pick([0, 1, 2].filter(k => candidate[k] > 0));
        candidate[from]--;
        candidate[(from + sim.rng.int(1, 2)) % 3]++;
      }
    }
    const test = lab.trials++ % 3;
    const delta = coverage(candidate, lab.latitude, test, lab.conditions) - coverage(lab.plan, lab.latitude, test, lab.conditions);
    const validation = coverage(candidate, lab.latitude, 3, lab.conditions);
    const accepted = delta > 0 && validation > lab.score + 0.01;
    lab.history.unshift({ name: c.givenName, tick: sim.tick, candidate, validation, accepted, regime:lab.regime });
    lab.history.length = Math.min(24, lab.history.length);
    if (!accepted) continue;
    lab.accepted++;
    lab.plan = candidate;
    lab.score = validation;
    lab.author = c.name;
    const params = { name: c.givenName, score: validation.toFixed(1), mix: candidate.join(' / ') };
    sim.logChronicle('discovery', 'atlas.improved', params);
    sim.recordSpeech(c, { key: 'atlas.tested', params, kind: 'discovery' });
  }
}
