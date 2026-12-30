import assert from 'node:assert/strict';
import { createPlanet, exchange, migrateCitizens } from '../src/sim/planet.js';
import { Simulation } from '../src/sim/simulation.js';
import { evolveCitizen } from '../src/sim/inquiry.js';
import { coverage, updateLab } from '../src/sim/adaptation.js';
import { createVoices, spokenText, humanizeSpeech } from '../src/render/voices.js';
import { getLang, setLang } from '../src/i18n/index.js';

function localPlanet() {
  const p = createPlanet(20261228);
  p.llm.setConfig({ mode: 'local' });
  return p;
}
const p = localPlanet();
assert.equal(p.population, 288);
assert.equal(new Set(p.cities.map(c => c.world.dayProgress)).size, 6);
assert.ok(p.cities[1].world.temperature > p.cities[3].world.temperature);
const kinds = new Set();
p.onSpeech = item => {
  const line = spokenText(item);
  assert.ok(line && !/\{[a-zA-Z]+\}/.test(line), item.key);
  kinds.add(item.kind);
};
for (let i = 0; i < 320; i++) p.step();
assert.ok(kinds.has('thought') && kinds.has('social'));
assert.ok(p.events.length);
p.visit(3);
const restored = localPlanet();
const save = p.serialize();
restored.deserialize(save);
assert.equal(restored.index, 3);
assert.ok(restored.serialize() === save, 'save round trip must preserve clock, agents, lab and wind');
for (let i = 0; i < 50; i++) { p.step(); restored.step(); }
assert.ok(restored.serialize() === p.serialize(), 'local evolution must resume identically');
const broken = JSON.parse(save);
broken.cities[2].world.lab.plan = [8, 8, 8];
assert.throws(() => restored.deserialize(JSON.stringify(broken)), /Invalid planet/);
assert.ok(restored.serialize() === p.serialize(), 'failed import must leave the active world intact');

for (let i = 370; i < 1300; i++) p.step();
assert.ok(p.population > 288);
for (const city of p.cities) {
  assert.equal(city.tick, 1300);
  assert.ok(city.getLivingCount() <= city.popCap);
  assert.ok(city.citizens.some(c => c.alive && Object.values(c.outcomes || {}).some(v => v.visits > 1)));
  const lab = city.world.lab;
  assert.ok(lab.trials > lab.accepted && lab.accepted > 0);
  assert.equal(lab.plan.reduce((n,x) => n+x, 0), 12);
  assert.ok(lab.score > lab.initial && lab.score <= 100);
  assert.equal(lab.score, coverage(lab.plan, lab.latitude, 3, lab.conditions));
}
console.log('After 1300 ticks', { population: p.population,
  trials: p.cities.reduce((n,c) => n + c.world.lab.trials,0),
  designs: p.cities.reduce((n,c) => n + c.world.lab.accepted,0) });
p.setPaused(true);
p.step();
assert.ok(p.cities.every(c => c.tick === 1300 && c.paused));
p.setSpeed(25);
assert.ok(p.cities.every(c => c.speed === 25 && !c.paused));
const stock = key => p.cities.reduce((n,c) => n + c.world.stockpile[key],0);
const resources = ['food','ore','stone','wood'];
const before = resources.map(stock);
const trades = [];
exchange(p.cities,1344,trades);
assert.ok(trades.some(e => e.amount > 0));
resources.forEach((key,i) => assert.ok(Math.abs(before[i] - stock(key)) < 1e-8));
p.cities.forEach(c => { c.worldParams.tradeCapacity = c.worldParams.openScience = 0; });
const off = p.serialize();
exchange(p.cities,1392,[]);
assert.ok(p.serialize() === off);
// Test voluntary inter-city migration
const migEvents = [];
p.cities.forEach(c => { c.worldParams.migrationOpenness = 100; });
const movedCount = migrateCitizens(p.cities, 1440, migEvents);
assert.ok(movedCount > 0, 'Expected >=1 migrant with migrationOpenness=100');
assert.ok(migEvents.some(e => e.kind === 'migration' && e.migrant && e.vocation), 'Expected migration event in flow log');
const hasOrigin = p.cities.some(c => c.citizens.some(cit => cit.alive && cit.originCity));
assert.ok(hasOrigin, 'Expected arriving citizen to record originCity');
p.cities.forEach(c => { c.worldParams.migrationOpenness = 0; });
const noMig = p.serialize();
assert.equal(migrateCitizens(p.cities, 1536, []), 0);
assert.ok(p.serialize() === noMig, 'migrationOpenness=0 must disable migration completely');
const old = new Simulation(44);
p.deserialize(old.serialize());
assert.equal(p.index, 0);
assert.equal(p.getLivingCount(), old.getLivingCount());
assert.ok(p.world.lab);
const prior = p.world.lab.initial;
p.world.weather = 'storm';
updateLab(p);
assert.ok(p.world.lab.initial < prior);
assert.equal(p.world.lab.score,p.world.lab.initial);
const slow = structuredClone(p.citizens[0]), fast = structuredClone(slow);
p.setWorldParam('learningRate',0.5);
evolveCitizen(p,slow,3);
p.setWorldParam('learningRate',5);
evolveCitizen(p,fast,3);
assert.ok(fast.learningXp > slow.learningXp);
const heard = [];
p.onSpeech = item => heard.push(item.rawText);
p.cities[2].recordSpeech(p.cities[2].citizens[0],{rawText:'Distant'});
p.directTalk(p.citizens[0].id,'Bonjour');
assert.equal(heard.length, 1);
assert.ok(!heard.includes('Distant'));
assert.equal(getLang(), 'en');
const {reply: enReply} = p.directTalk(p.citizens[0].id,'What is your plan for the power grid?');
assert.ok(enReply.includes('solar'), enReply);
assert.equal(heard.at(-1),enReply);

// Mock the platform, keeping the real voice allocation, filters and queue.
const spoken = [];
const host = {
  SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
  speechSynthesis: {
    getVoices: () => [
      {name:'Remote',voiceURI:'remote',lang:'fr-FR',localService:false},
      {name:'Local',voiceURI:'local',lang:'fr-FR',localService:true},
      {name:'Microsoft Denise Online (Natural) - French',voiceURI:'denise-natural',lang:'fr-FR',localService:false},
      {name:'espeak-fr',voiceURI:'espeak-fr',lang:'fr-FR',localService:true},
      {name:'Other',voiceURI:'en',lang:'en-US',localService:true},
      {name:'Microsoft Aria Online (Natural) - English',voiceURI:'aria-natural',lang:'en-US',localService:false},
      {name:'Fred',voiceURI:'fred',lang:'en-US',localService:true},
    ],
    speak(u) { spoken.push(u); u.onstart(); },
    cancel() { spoken.at(-1)?.onend(); },
  },
};
const radio = createVoices(() => {},host);
assert.equal(radio.settings.local, false);
assert.equal(radio.voices()[0].name, 'Microsoft Aria Online (Natural) - English');
radio.settings.local = true;
assert.deepEqual(radio.voices().map(v => v.name),['Other','Fred']);
setLang('fr');
const {reply} = p.directTalk(p.citizens[0].id,'Quel est votre plan pour le réseau électrique ?');
assert.ok(reply.includes('solaire'));
assert.equal(heard.at(-1),reply);
assert.deepEqual(radio.voices().map(v => v.name),['Local','espeak-fr']);
radio.settings.local = false;
assert.equal(radio.voices()[0].name, 'Microsoft Denise Online (Natural) - French');
assert.equal(humanizeSpeech('CO₂ · 21°C — test', 'en'), 'carbon dioxide, 21 degrees Celsius, test.');
assert.equal(humanizeSpeech('CO₂ · 21°C — essai', 'fr'), 'dioxyde de carbone, 21 degrés Celsius, essai.');
const first = { citizenId:'cit_1',kind:'social',rawText:'On vérifie ensemble ?' };
const second = { citizenId:'cit_2',kind:'thought',rawText:'Et si ça marchait ?' };
radio.enqueue(first);
assert.equal(spoken.length,0);
radio.setEnabled(true);
radio.enqueue(first);
radio.enqueue(second);
assert.equal(spoken.length,1);
assert.equal(spoken[0].voice.name, 'Microsoft Denise Online (Natural) - French');
spoken[0].onend();
await new Promise(r => setTimeout(r,550));
assert.equal(spoken.length,2);
assert.ok(spoken[1].volume < spoken[0].volume);
radio.stop();
radio.settings.channel = 'thought';
radio.settings.focus = 'cit_1';
radio.enqueue(first);
radio.enqueue(second);
assert.equal(spoken.length,2);
radio.enqueue({...second,citizenId:'cit_1'});
assert.equal(spoken.length,3);
radio.setEnabled(false);
radio.enqueue(first,true);
assert.equal(spoken.at(-1).text,first.rawText);
radio.stop();
console.log('Planet, legacy import, learning, exchange, speech delivery and voice controls passed.');
