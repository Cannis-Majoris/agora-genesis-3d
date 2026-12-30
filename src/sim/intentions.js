// A goal describes a measurable change, never a sequence of actions. Each
// resident learns which available actions have advanced it in their own life.
const skills = c => Object.values(c.skills).reduce((a,b) => a+b, 0);
const measures = {
  knowledge: c => c.learningXp + 5*c.problemsSolved + skills(c),
  connection: c => c.needs.social,
  security: c => c.wealth,
  recovery: c => c.needs.energy + c.needs.shelter - c.needs.hunger,
  creation: c => (c.creationsCount || 0) * 3 + (c.problemsSolved || 0) * 2 + ((c.skills?.engineering || 0) + (c.skills?.ai_science || 0)) * 0.25,
  justice: c => ((c.skills?.law || 0) + (c.skills?.civic_leadership || 0)) * 0.45 + (c.problemsSolved || 0) * 2 + Math.max(0, 100 - (c.mood?.stress || 0) * 100) * 0.05,
};
const priors = {
  knowledge: ['research','self_learn','work_research','solve_inquiry','raise_inquiry','inspect_monolith','run_experiment','explore_edge','statistical_audit'],
  connection: ['debate_plaza','converse','work_medical','protest_plaza','draft_bill'],
  security: ['work_finance','work_journalism','work_law','work_research','work_medical','found_startup'],
  recovery: ['eat','rest','warm_by_fire','forage'],
  creation: ['build','found_startup','solve_inquiry','run_experiment','work_research','self_learn'],
  justice: ['draft_bill','debate_plaza','protest_plaza','work_law','work_journalism','raise_inquiry'],
};
const targets = { knowledge:16, connection:24, security:10, recovery:50, creation:14, justice:14 };
const ambitions = {
  master_craft:'creation', chart_cosmos:'knowledge', decode_reality:'knowledge',
  unite_polis:'justice', found_lineage:'security', preserve_archive:'knowledge',
};

export function reconsider(sim, c) {
  const n = c.needs;
  const urgent = n.energy < 24 || n.hunger > 72 || n.shelter < 15;
  const last = c.intent;
  const progress = last && Object.hasOwn(measures,last.kind) ? measures[last.kind](c)-last.start : 0;
  const horizon = Math.round(240 - (c.values?.autonomy || 0.5) * 90);
  const curiosityPivot = sim.autonomous && last && last.steps >= 5 && !urgent &&
    sim.rng.chance(0.08 * Math.min(2, sim.worldParams?.freeWillAutonomy || 1.2));
  if (last && !curiosityPivot && progress < targets[last.kind] && last.stalls < 3 &&
      sim.tick-last.tick < horizon && (!urgent || last.kind === 'recovery')) return;
  const soc = sim.society || {};
  const motives = {
    knowledge: 0.55*c.traits.curiosity + 0.4*c.values.truth + 0.25*c.values.innovation,
    connection: (100-n.social)/90 + c.traits.sociability*0.45,
    security: Math.max(0, 1-c.wealth/80) + c.values.security*0.6,
    recovery: Math.max(n.hunger,100-n.energy,100-n.shelter)/86 + c.mood.stress*0.25,
    creation: 0.45*c.traits.creativity + 0.4*c.values.innovation + 0.2*(c.values.autonomy || 0.5),
    justice: 0.45*(c.values.equality || 0.5) + 0.35*(c.values.liberty || 0.5) + ((soc.unrest || 0) + (soc.polarization || 0)) / 240,
  };
  motives[ambitions[c.ambition] || 'knowledge'] += 0.15;
  if (sim.autonomous) {
    for (const k of Object.keys(motives)) {
      motives[k] += sim.rng.range(-0.14, 0.14);
    }
  }
  if (last && last.stalls >= 3 && Object.hasOwn(motives,last.kind)) motives[last.kind] -= 0.6;
  const kind = urgent ? 'recovery' : Object.keys(motives).reduce((a,b) => motives[a] >= motives[b] ? a : b);
  c.intent = { kind, tick:sim.tick, start:measures[kind](c), stalls:0, steps:0 };
}

export function preference(sim,c,action) {
  const kind = c.intent?.kind;
  if (!sim.autonomous || !Object.hasOwn(priors,kind)) return 0;
  const observed = c.strategies?.[kind]?.[action];
  const initial = priors[kind].includes(action) ? 0.6 : 0;
  const weight = Math.min(1,(observed?.count || 0)/3) * sim.worldParams.experienceWeight;
  const estimate = initial + Math.min(1,weight)*((observed?.value || 0)-initial);
  return estimate * 12 * sim.worldParams.freeWillAutonomy;
}

export function trackIntent(c) {
  if (c.intent) c.baseline.measure = measures[c.intent.kind](c);
}

export function learnStrategy(c, blocked) {
  const g = c.intent;
  if (!g || !Number.isFinite(c.baseline?.measure) || !Object.hasOwn(measures,g.kind)) return;
  const gain = measures[g.kind](c) - c.baseline.measure;
  g.steps++;
  g.stalls = !blocked && gain > 0.1 ? 0 : g.stalls+1;
  const reward = blocked ? -1 : Math.max(-1,Math.min(1, 3*gain/targets[g.kind] - 0.12));
  const memory = (c.strategies ??= {});
  const actions = (memory[g.kind] ??= {});
  const trial = (actions[c.currentAction] ??= {count:0,value:0});
  trial.value += (reward-trial.value)/Math.min(5,++trial.count);
}
