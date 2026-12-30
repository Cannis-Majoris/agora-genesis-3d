import { mean, quantile, sum, version, bounded } from './stats.js';

export const source = {
  title:'Open Power System Data, 2018-06-30 · DE · 2015–2017',
  url:'https://doi.org/10.25832/time_series/2018-06-30',
  daily:'https://github.com/jenfly/opsd/tree/e62374961f90a1accced6d2bbca5afe7f9e05045',
  blob:'312bc7984e453559155b2df404c5f991148c3e08',
};
export const header = 'date,demand_gwh,wind_gwh,solar_gwh';
export const energyDefaults = { addition:60, windShare:50, saving:5, hours:8, efficiency:85 };
export const controls = {
  addition:[0,150,5], windShare:[0,100,5], saving:[0,30,1], hours:[0,96,2], efficiency:[50,100,1],
};

// Require one row per consecutive UTC day. Never coerce an empty cell to zero.
export function parseSeries(text) {
  if (typeof text !== 'string' || text.length > 1000000) throw Error('size');
  const lines = text.trim().split(/\r?\n/);
  const delimiter = lines[0].includes(';') ? ';' : ',';
  if (lines.shift().split(delimiter).map(s => s.trim().toLowerCase()).join(',') !== header) throw Error('header');
  if (lines.length < 90 || lines.length > 5000) throw Error('length');
  return validateSeries(lines.map((row,i) => {
    const [date,...cells] = row.split(delimiter).map(s => s.trim());
    const values = cells.map(x => delimiter === ';' ? x.replace(',','.') : x);
    if (values.length !== 3 || values.some(x => !/^\d+(\.\d+)?$/.test(x))) throw Error('value/'+(i+2));
    const [demand, wind, solar] = values.map(Number);
    return { date, demand, wind, solar };
  }));
}

export function validateSeries(rows) {
  if (!Array.isArray(rows) || rows.length < 90 || rows.length > 5000) throw Error('length');
  let last;
  rows.forEach(({date,demand,wind,solar},i) => {
    const time = Date.parse(date + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(time) ||
        new Date(time).toISOString().slice(0,10) !== date || (i && time-last !== 86400000)) throw Error('date/'+(i+2));
    last = time;
    const valid = x => Number.isFinite(x) && (x===0 || (x>=1e-12 && x<=1e7));
    if (![demand,wind,solar].every(valid) || demand<=0) throw Error('value/'+(i+2));
  });
  return rows;
}

// Size the extra generation entirely on the earlier period. Multipliers are
// fixed on the evaluation period, even when generation or demand changes.
function fit(train, cfg) {
  const average = key => mean(train.map(r => r[key]));
  const demand = average('demand');
  const extra = demand * cfg.addition / 100;
  const wind = average('wind'), solar = average('solar');
  if (!wind || !solar) throw Error('generation');
  return {
    wind:1 + extra * (cfg.windShare / 100) / wind,
    solar:1 + extra * (1 - cfg.windShare / 100) / solar,
    demand:1 - cfg.saving / 100, capacity:demand * cfg.hours / 24,
    efficiency:cfg.efficiency / 100,
  };
}

export function dispatch(rows, model) {
  // Daily netting. Energy in storage is deliverable GWh, losses occur on charge.
  let stored = 0;
  return rows.map(({ date, demand, wind, solar }) => {
    const supply = wind * model.wind + solar * model.solar;
    const load = demand * model.demand;
    const net = supply - load;
    const charge = Math.min(Math.max(0,net), Math.max(0,model.capacity-stored) / model.efficiency);
    const discharge = Math.min(stored,Math.max(0,-net));
    stored += charge * model.efficiency - discharge;
    const residual = Math.max(0,-net) - discharge;
    const spill = Math.max(0,net) - charge;
    return { date, load, supply, residual, spill, charge, discharge, loss:charge*(1-model.efficiency), stored };
  });
}

function summary(rows) {
  const total = key => sum(rows.map(r => r[key]));
  const residuals = rows.map(r => r.residual);
  return {
    coverage:100 * (1 - total('residual') / total('load')),
    residual:total('residual'), p95:quantile(residuals,0.95),
    worst:Math.max(...residuals), spill:total('spill'), loss:total('loss'),
    delivered:total('discharge'), end:rows.at(-1).stored,
  };
}

export function energyStudy(rows, cfg) {
  validateSeries(rows);
  for (const [k,[min,max]] of Object.entries(controls)) bounded(cfg[k],min,max);
  const cut = Math.round(rows.length * 2 / 3);
  const train = rows.slice(0,cut), test = rows.slice(cut);
  const model = fit(train,cfg);
  const control = dispatch(test, { wind:1, solar:1, demand:1, capacity:0, efficiency:1 });
  const scenario = dispatch(test,model);
  const candidates = Array.from({length:21},(_,i) => {
    const windShare = i*5;
    const profile = fit(train,{ ...cfg, windShare });
    return { windShare, p95:quantile(dispatch(train,profile).map(d => d.residual),0.95) };
  });
  const best = candidates.reduce((x,y) => y.p95 < x.p95 ? y : x);
  const selected = dispatch(test,fit(train,{ ...cfg, windShare:best.windShare }));
  const days = scenario.map((r,i) => {
    const t = i+cut;
    const { date,demand,wind,solar } = rows[t];
    // Walk forward one day at a time. Both models see only previous observations.
    const lag7 = rows[t-7].demand;
    const forecast = mean([1,2,3,4].map(week => rows[t-7*week].demand));
    return {
      date, demand, wind, solar, lag7, forecast, baseline:control[i].residual,
      ...r, selected:selected[i].residual,
    };
  });
  const mae = key => mean(days.map(d => Math.abs(d.demand-d[key])));
  // Preserve chronological storage across months. The first and last months
  // can be partial in an imported series, so also report their sample sizes.
  const groups = new Map();
  for (const d of days) {
    const key = d.date.slice(0,7);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(d);
  }
  const months = [...groups].map(([month, subset]) => ({
    month, count:subset.length, coverage:summary(subset).coverage,
    baseline:sum(subset.map(d => d.baseline)), residual:sum(subset.map(d => d.residual)),
    selected:sum(subset.map(d => d.selected)),
  }));
  const worst = days.reduce((x,y) => y.residual > x.residual ? y : x);
  return {
    version, cfg:{...cfg}, model, unit:'GWh', train:[train[0].date,train.at(-1).date],
    test:[test[0].date,test.at(-1).date], cut, days, candidates, best, months,
    a:summary(control), b:summary(scenario), selected:summary(selected),
    worstDay:worst.date, forecast:{mae:mae('forecast'), naive:mae('lag7')},
  };
}
