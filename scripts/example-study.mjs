import { readFileSync } from 'node:fs';
import { energyDefaults, energyStudy, parseSeries } from '../src/research/energy.js';
import { policyDefaults, policyStudy } from '../src/research/policy.js';
import { foundCity } from '../src/sim/planet.js';

const csv = readFileSync(new URL('../public/research/germany.csv',import.meta.url),'utf8');
const energy = energyStudy(parseSeries(csv), energyDefaults);
const city = foundCity(policyDefaults.seed,0);
const policy = policyStudy({...policyDefaults,site:0,params:city.worldParams,cap:city.popCap});
console.log(JSON.stringify({
  version:energy.version,
  germany:{
    training:energy.train, evaluation:energy.test, assumptions:energy.cfg,
    baseline:energy.a, scenario:energy.b, selectedWindShare:energy.best.windShare, selected:energy.selected,
    demandForecastMAE:energy.forecast,
  },
  fictionalCity:{ spec:policy.spec, meansAndPairedDeltas:policy.series.at(-1) },
},null,2));
