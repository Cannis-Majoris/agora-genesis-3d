import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { universe } from '../server/universe.mjs';
import { createPlanet } from '../src/sim/planet.js';
import { reconsider, preference } from '../src/sim/intentions.js';
import { beginAction,learnOutcome } from '../src/sim/adaptation.js';
import { gunzipSync } from 'node:zlib';
import { AWAY_MS } from '../src/live/clock.js';

const planet=createPlanet(12456);
const city=planet.cities[0], resident=city.citizens[0];
assert.ok(planet.cities.every(c=>c.inquiries.length===0));
resident.needs.energy=1;
reconsider(city,resident);
assert.equal(resident.intent.kind,'recovery');
resident.currentAction='rest';
const before=preference(city,resident,'rest');
for (let i=0;i<3;i++) {
  beginAction(city,resident);
  learnOutcome(city,resident,true);
}
assert.ok(preference(city,resident,'rest')<before);
resident.needs.energy=99;
resident.needs.hunger=0;
resident.needs.shelter=99;
reconsider(city,resident);
assert.notEqual(resident.intent.kind,'recovery');
const actions=city.citizens.map(c=>c.currentAction);
city.dropMonolith();
city.injectCustomPrompt({prompt:'How should a city plan its electricity supply?'});
assert.deepEqual(city.citizens.map(c=>c.currentAction),actions);
for (let i=0;i<160;i++) planet.step();
assert.ok(planet.cities.slice(1).some(c=>c.inquiries.length>0));
assert.ok(city.citizens.some(c=>c.intent.steps>0 && c.lastDecision && c.strategies));

// Verify anti-repetition unscripted bilingual discourse & 6-goal autonomy
const biSpeech = city.liveSpeechLog.filter(s => s.bi && s.bi.en && s.bi.fr);
assert.ok(biSpeech.length >= 12, `Expected >=12 bilingual composed utterances, got ${biSpeech.length}`);
const uniqueEn = new Set(biSpeech.map(s => s.bi.en.trim()));
assert.ok(uniqueEn.size / biSpeech.length >= 0.8, `Expected >=80% unique utterances, got ${uniqueEn.size}/${biSpeech.length}`);
for (let i = 1; i < biSpeech.length; i++) {
  assert.notEqual(biSpeech[i].bi.en, biSpeech[i - 1].bi.en, 'Found back-to-back duplicate utterance');
}
assert.ok(biSpeech.some(s => s.bi.en !== s.bi.fr), 'EN and FR discourse must differ');
const seenGoals = new Set(city.citizens.map(c => c.intent?.kind).filter(Boolean));
assert.ok(seenGoals.size >= 3, `Expected diverse autonomous goals, got ${[...seenGoals].join(', ')}`);
assert.ok(seenGoals.has('creation') || seenGoals.has('justice'), `Expected new creation/justice goals in ${[...seenGoals].join(', ')}`);

const dir=mkdtempSync(join(tmpdir(),'agora-test-'));
let clock=1700000000000;
const start=()=>universe(join(dir,'test.db'),{limit:2,now:()=>clock});
const read=r=>JSON.parse(gunzipSync(r.bytes));
let u=start();
try {
  const a=u.request({join:true}), b=u.request({join:true});
  assert.notEqual(a.issued,b.issued);
  assert.throws(()=>u.request({join:true}),e=>e.status===503);
  assert.throws(()=>u.request({},'unknown'),e=>e.status===401);
  const visitors=[u.request({shared:true},a.issued),u.request({shared:true},b.issued)];
  assert.deepEqual(read(visitors[0]),read(visitors[1]));
  const commands=[{city:1,name:'setPopCap',args:[60]},{city:0,name:'setPaused',args:[true]}];
  assert.throws(()=>u.request({shared:true,commands},a.issued),e=>e.status===400);
  assert.throws(()=>u.request({commands:[{city:1,name:'reset',args:[]}]},a.issued),e=>e.status===400);
  const change=u.request({version:a.version,commands},a.issued);
  assert.throws(()=>u.request({version:a.version,commands},a.issued),e=>e.status===409);
  assert.equal(read(change).cities[1].popCap,60);
  assert.equal(read(u.request({},b.issued)).cities[1].popCap,96);
  clock+=6000;
  u.pulse();
  clock+=AWAY_MS*10;
  u.pulse();
  assert.equal(u.request({},a.issued).tick,0);
  assert.equal(u.request({shared:true}).tick,34);
  assert.equal(u.request({version:b.version},b.issued).bytes,null);
  u.close();
  clock+=AWAY_MS*20;
  u=start();
  u.pulse();
  assert.equal(u.request({shared:true}).tick,54);
  assert.equal(u.request({},b.issued).tick,54);
  assert.equal(u.request({},a.issued).tick,0);
  assert.equal(read(u.request({},a.issued)).cities[1].popCap,60);
  console.log('Intentions, autonomy, isolation, spectator mode, elapsed cycles, pause and restart passed.');
} finally {
  u.close();
  rmSync(dir,{recursive:true});
}
