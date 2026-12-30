import { foundCity, SITES } from '../sim/planet.js';
import { PARAM_MAP, PARAM_DEFS } from '../sim/worldParams.js';
import { computeGini } from '../sim/society.js';
import { paired, version, bounded } from './stats.js';

export const policies = {
  automationRate:65, ubiLevel:50, taxRate:45, interestRate:6, housingPressure:0.85,
  cleanEnergyYield:1.6, resourceScarcity:1.6, learningRate:3, birthRate:3,
};
export const policyDefaults = { key:'automationRate', value:65, seed:20261228, pairs:8, ticks:320 };
const local = { enqueue:() => false, pump:() => {} };
const warmup = 64;
const interval = 16;

function measure(c) {
  const s = c.society;
  const living = c.citizens.filter(x => x.alive);
  const adults = living.filter(x => x.age >= 18).sort((a,b) => a.wealth - b.wealth);
  if (!adults.length) throw Error('population');
  const metrics = {
    gdp:s.gdp, unemployment:s.unemployment, inflation:s.inflation, gini:computeGini(living),
    lowWealth:adults[Math.ceil(adults.length * 0.1)-1].wealth, debt:s.publicDebt,
    unrest:s.unrest, grid:s.gridStability, people:living.length, discoveries:c.getDiscoveryCount(),
  };
  if (!Object.values(metrics).every(Number.isFinite)) throw Error('nonfinite');
  return metrics;
}

function check(spec) {
  const { site, params, key, value, seed, pairs, ticks, cap } = spec;
  if (![site,seed,pairs,ticks,cap].every(Number.isInteger) || !SITES[site] ||
      !Object.hasOwn(policies,key) || ticks % interval) throw Error('range');
  bounded(seed,1,1e9);
  bounded(pairs,2,64);
  bounded(ticks,16,1920);
  bounded(cap,24,128);
  bounded(value,PARAM_MAP[key].min,PARAM_MAP[key].max);
  for (const def of PARAM_DEFS) bounded(params[def.key],def.min,def.max);
}

// A pair shares a single warm-up history. After the fork, diverging actions
// may consume random draws in different orders, even with identical initial RNG state.
function runPair(spec, seed) {
  const { site, params, key, value, ticks, cap } = spec;
  const a = foundCity(seed,site);
  a.llm = local;
  a.popCap = cap;
  a.worldParams = Object.fromEntries(PARAM_DEFS.map(d => [d.key,params[d.key]]));
  for (let t = 0; t < warmup; t++) a.step();
  const b = foundCity(seed,site);
  b.llm = local;
  b.deserialize(a.serialize());
  // Isolate the lever. Do not send an observer intervention signal to either arm.
  b.worldParams[key] = value;
  const timeline = [];
  for (let t = 0; t <= ticks; t++) {
    if (t % interval === 0) timeline.push({ t, a:measure(a), b:measure(b) });
    if (t < ticks) { a.step(); b.step(); }
  }
  return { seed, timeline };
}

export function policyStudy(spec, report = () => {}) {
  check(spec);
  const runs = [];
  for (let i=0; i<spec.pairs; i++) {
    runs.push(runPair(spec,spec.seed+i));
    report(i+1);
  }
  const metrics = Object.keys(runs[0].timeline[0].a);
  const series = runs[0].timeline.map(({ t },i) => {
    const points = runs.map(run => run.timeline[i]);
    return { t, ...Object.fromEntries(metrics.map(k => [k,paired(points.map(p => [p.a[k],p.b[k]]))])) };
  });
  return { version, spec, city:SITES[spec.site].name, warmup, interval, runs, series };
}

export function policyRows(result) {
  return result.runs.flatMap(run => run.timeline.map(({t,a,b}) => {
    const row = { seed:run.seed, tick:t };
    for (const k of Object.keys(a)) {
      row[k+'_a'] = a[k];
      row[k+'_b'] = b[k];
      row[k+'_delta'] = b[k] - a[k];
    }
    return row;
  }));
}
