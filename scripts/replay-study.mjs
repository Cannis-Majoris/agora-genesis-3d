// Recompute the numeric result from the exported inputs and detect discrepancies.
import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { energyStudy, parseSeries, source } from '../src/research/energy.js';
import { policyStudy } from '../src/research/policy.js';
import { version } from '../src/research/stats.js';

const path = process.argv[2];
if (!path || fs.statSync(path).size > 32000000) throw Error('Expected an Agora JSON protocol up to 32 MB');
const { type, result, input, source: origin } = JSON.parse(fs.readFileSync(path,'utf8'));
if (result?.version !== version) throw Error('Unsupported protocol version');
let replay;
if (type === 'policy') {
  replay = policyStudy(result.spec);
} else if (type === 'energy') {
  if (origin?.blob === source.blob) {
    const original = parseSeries(fs.readFileSync(new URL('../public/research/germany.csv',import.meta.url),'utf8'));
    if (!isDeepStrictEqual(original,input)) throw Error('Bundled observations changed');
  }
  replay = energyStudy(input,result.cfg);
} else throw Error('Unknown protocol type');
if (!isDeepStrictEqual(JSON.parse(JSON.stringify(replay)),result)) {
  throw Error('Result differs from replay. Check the inputs, engine version and runtime.');
}
console.log('Reproduced',type,version,type === 'policy' ? result.runs.length+' pairs' : result.days.length+' days');
