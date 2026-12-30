import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { energyDefaults, energyStudy, parseSeries, dispatch, header } from '../src/research/energy.js';
import { policyStudy, policyRows, policyDefaults, policies } from '../src/research/policy.js';
import { quantile, paired, sum } from '../src/research/stats.js';
import { foundCity, SITES } from '../src/sim/planet.js';
import { computeGini } from '../src/sim/society.js';
import { createRng } from '../src/sim/rng.js';

const close = (x,y) => assert.ok(Math.abs(x-y)<1e-7, x+' differs from '+y);
const text = readFileSync(new URL('../public/research/germany.csv',import.meta.url),'utf8');
const data = parseSeries(text);
assert.equal(data.length,1096);
assert.equal(data[0].demand,1111.336);
assert.equal(data.at(-1).solar,19.98);
const base = energyStudy(data,energyDefaults);
assert.deepEqual(base.train,['2015-01-01','2016-12-31']);
assert.deepEqual(base.test,['2017-01-01','2017-12-31']);
assert.equal(base.months.length,12);
close(sum(base.months.map(m=>m.residual)),base.b.residual);
close(sum(base.months.map(m=>m.selected)),base.selected.residual);
close(base.forecast.mae,60.38744228);
close(base.forecast.naive,54.10362773);
assert.equal(base.best.windShare,65);
assert.ok(base.selected.p95 < base.b.p95 && base.selected.residual > base.b.residual);
const changed = structuredClone(data);
// A holdout perturbation cannot change training, selection or earlier forecasts.
changed[780].demand *= 4;
changed[781].wind *= 4;
const check = energyStudy(changed,energyDefaults);
assert.deepEqual(base.model,check.model);
assert.deepEqual(base.candidates,check.candidates);
assert.deepEqual(base.days.slice(0,49),check.days.slice(0,49));
assert.equal(base.days[49].forecast,check.days[49].forecast);
assert.notEqual(base.days[56].forecast,check.days[56].forecast);
const nullCase = energyStudy(data,{...energyDefaults,addition:0,hours:0,saving:0});
assert.deepEqual(nullCase.a,nullCase.b);
const tiny = dispatch([{demand:1,wind:6,solar:0},{demand:7,wind:0,solar:0}],
  {wind:1,solar:1,demand:1,capacity:3,efficiency:0.75});
assert.deepEqual(tiny.map(r=>[r.stored,r.loss,r.spill,r.residual]),[[3,1,1,0],[0,0,0,4]]);
for (const cfg of [energyDefaults,{...energyDefaults,efficiency:100},{...energyDefaults,hours:0}]) {
  const result = energyStudy(data,cfg);
  let prev=0;
  for (const d of result.days) {
    close(d.supply+prev+d.residual, d.load+d.stored+d.loss+d.spill);
    assert.ok(d.stored>=0 && d.stored<=result.model.capacity+1e-9);
    assert.ok(d.residual>=0 && d.spill>=0 && d.charge*d.discharge===0);
    prev=d.stored;
  }
}
assert.deepEqual(parseSeries(text.replaceAll(',',';').replaceAll('.',',')),data);
assert.throws(()=>parseSeries(text.replace(header,'x')),/header/);
assert.throws(()=>parseSeries(text.replace('2015-01-02','2015-01-01')),/date\/3/);
assert.throws(()=>parseSeries(text.replace('2015-03-01','2015-02-29')),/date/);
assert.throws(()=>parseSeries(text.replace('2015-01-01','2014-12-31')),/date/);
for (const bad of ['', '-1','NaN','0','=1','Infinity']) {
  assert.throws(()=>parseSeries(text.replace('1111.33600',bad)),/value\/2/);
}
assert.throws(()=>energyStudy(data,{...energyDefaults,hours:-2}),/range/);
assert.throws(()=>energyStudy(data.map(d=>({...d,wind:0})),energyDefaults),/generation/);
assert.equal(quantile([9,1,3],0.5),3);
assert.deepEqual(paired([[2,2],[4,2],[1,3]]),{
  a:7/3,b:7/3,delta:0,low:-1.6,high:1.6,above:1,below:1,equal:1,
});
console.log('Historical split, no lookahead, input quality, energy balance, forecast and paired statistics passed.');

// Observer controls cannot move clocks, consume randomness or pay wages.
const city = foundCity(20261228,0);
const snap = () => JSON.stringify([city.tick,city.society,city.world,city.citizens,city.rng.getState()]);
const initial = snap();
city.setWorldParam('automationRate',70);
city.applyPreset('contemporary_2026');
assert.equal(snap(),initial);
assert.equal(computeGini([{alive:true,wealth:10},{alive:true,wealth:10}]),0);
const rng=createRng(1);
rng.setState(0);
assert.equal(rng.getState(),0);
const originalFetch=globalThis.fetch;
let requests=0;
globalThis.fetch=async()=>{ requests++; throw Error('Research must be local'); };
const spec={...policyDefaults,site:0,params:city.worldParams,cap:city.popCap,pairs:4,ticks:160};
const original=JSON.stringify(spec);
const progress=[];
const r=policyStudy(spec,n=>progress.push(n));
assert.deepEqual(progress,[1,2,3,4]);
assert.deepEqual(policyStudy(spec),r);
assert.equal(policyRows(r).length,44);
assert.equal(JSON.stringify(spec),original);
assert.equal(snap(),initial);
assert.ok(r.series.at(-1).unemployment.delta>0);
for (const pair of r.runs) assert.deepEqual(pair.timeline[0].a,pair.timeline[0].b);
for (const site of SITES.keys()) {
  const {worldParams:params}=foundCity(spec.seed,site);
  const same=policyStudy({...spec,site,params,pairs:2,value:params[spec.key]});
  for (const pair of same.runs) for (const row of pair.timeline) assert.deepEqual(row.a,row.b);
}
for (const [key,value] of Object.entries(policies)) {
  const s=policyStudy({...spec,key,value,ticks:32,pairs:2});
  assert.equal(s.series[0].gdp.delta,0);
}
for (const wrong of [{pairs:0},{seed:-1},{ticks:11},{key:'invalid'},{site:99},{value:NaN}]) {
  assert.throws(()=>policyStudy({...spec,...wrong}),/range/);
}
assert.equal(requests,0);
globalThis.fetch=originalFetch;
console.log('Six city profiles, nine levers, isolated local runs, null effects and repeatability passed.');
