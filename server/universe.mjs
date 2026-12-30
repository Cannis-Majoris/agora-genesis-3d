import { randomBytes, createHash, randomInt, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createPlanet, SITES } from '../src/sim/planet.js';
import { PARAM_MAP, MACRO_SHOCKS, WORLD_PRESETS } from '../src/sim/worldParams.js';
import { AWAY_MS, elapsedSteps } from '../src/live/clock.js';

const string = x => typeof x === 'string';
const chat = (id,text) => string(id) && string(text) && text.length <= 500;
const validators = {
  directTalk:chat, whisperToCitizen:chat,
  injectCustomPrompt: input => input && string(input.prompt) &&
    ['title','domain','channel'].every(k => input[k] === undefined || string(input[k])),
  setWorldParam:(key,n) => string(key) && Object.hasOwn(PARAM_MAP,key) && Number.isFinite(n),
  applyPreset:key => WORLD_PRESETS.some(x => x.id === key),
  triggerMacroShock:key => MACRO_SHOCKS.includes(key),
  setSpeed:n => [1,2,5,10,25].includes(n),
  setPaused:b => typeof b === 'boolean',
  setPopCap:Number.isInteger,
  spawnResource:key => ['stone','food','ore','wood'].includes(key),
  triggerWeather:key => ['clear','rain','storm'].includes(key),
  triggerEcologicalPulse:key => ['bloom','drought'].includes(key),
  dropMonolith:() => true,
  respondToPetition:(id,decision) => string(id) && ['accept','ignore'].includes(decision),
};
function valid({city,name,args} = {}) {
  return Number.isInteger(city) && SITES[city] && string(name) && Object.hasOwn(validators,name) &&
    Array.isArray(args) && args.length === validators[name].length && validators[name](...args);
}
function reject(status) { throw Object.assign(Error('World unavailable'),{status}); }
const digest = token => createHash('sha256').update(token).digest('hex');

// A single writer owns this directory. No browser ever submits a snapshot,
// seed, tick count, filesystem path or unsigned user-supplied world ID.
export function universe(path, {limit=6, now=Date.now}={}) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS worlds(id TEXT PRIMARY KEY, at INTEGER, state BLOB)');
  const write = db.prepare('INSERT OR REPLACE INTO worlds VALUES(?,?,?)');
  const residents = new Map();

  function checkpoint(w) {
    write.run(w.id, Math.floor(w.at), gzipSync(w.sim.serialize(),{level:1}));
    w.saved = now();
    w.modified = false;
  }
  function load(id, at=now(), state) {
    const sim = createPlanet(randomInt(1,1_000_000_000));
    sim.replaying = true;
    if (state) sim.deserialize(gunzipSync(state).toString());
    const w = {sim,id,at,activeUntil:0,version:randomUUID(),saved:now(),modified:false};
    if (!state) checkpoint(w);
    residents.set(id,w);
    return w;
  }
  for (const row of db.prepare('SELECT * FROM worlds').iterate()) load(row.id,row.at,row.state);
  if (!residents.has('shared')) load('shared');

  // Integrate the active part of a lease and the time after it separately.
  // Limit work per pass, carrying any backlog into the next pass.
  function advance(w, time) {
    if (w.sim.paused) { w.at = time; return; }
    let budget = 32;
    if (w.at < w.activeUntil) {
      const ms = 250/w.sim.speed;
      const end = Math.min(time,w.activeUntil);
      const n = Math.min(budget,elapsedSteps(end,w.at,ms));
      for (let i=0;i<n;i++) { w.sim.step(); w.at += ms; w.modified=true; }
      budget -= n;
      if (budget && time >= w.activeUntil) w.at = w.activeUntil;
    }
    if (w.at >= w.activeUntil) {
      const n = Math.min(budget,elapsedSteps(time,w.at));
      for (let i=0;i<n;i++) { w.sim.step(); w.at += AWAY_MS; w.modified=true; }
    }
  }
  function pulse() {
    const time = now();
    for (const w of residents.values()) {
      advance(w,time);
      if (w.modified && time-w.saved >= 60_000) checkpoint(w);
    }
  }
  function request({shared=false,version,commands=[],join=false}, token) {
    if (typeof shared!=='boolean' || typeof join!=='boolean' || !Array.isArray(commands) || commands.length>32 ||
        (shared && commands.length) || !commands.every(c => c && valid(c))) reject(400);
    let issued;
    let w = residents.get(shared ? 'shared' : token && digest(token));
    if (!w) {
      if (!join || token || commands.length) reject(401);
      if (residents.size-1 >= limit) reject(503);
      issued = randomBytes(32).toString('hex');
      w = load(digest(issued));
    }
    const time = now();
    advance(w,time);
    const catching = time-w.at >= AWAY_MS;
    if (!catching && time > w.activeUntil) w.at = time;
    if (!catching) w.activeUntil = time+6000;
    if (commands.length) {
      if (catching || version !== w.version) reject(409);
      for (const {city,name,args} of commands) {
        const sim = w.sim;
        if (name==='setPaused' || name==='setSpeed') sim[name](...args);
        else sim.cities[city][name](...args);
      }
      w.version=randomUUID();
      checkpoint(w);
    }
    const snapshot = version !== w.version;
    return {issued,version:w.version,tick:w.sim.tick,catching,
      bytes:snapshot ? gzipSync(w.sim.serialize(),{level:1}) : null};
  }
  function close() {
    for (const w of residents.values()) if (w.modified) checkpoint(w);
    db.close();
  }
  return {pulse,request,close};
}
