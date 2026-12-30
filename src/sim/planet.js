import { Simulation } from './simulation.js';
import { createLab, updateLab } from './adaptation.js';
import { computeClimate } from './ecology.js';
import { getDiscoverableTechs } from './techTree.js';
import { createLlmBridge } from './llmBridge.js';
import { clampToWorld, isInRiver } from './world.js';
import { addMemory } from './citizen.js';

// Fictional geography. Longitudes set local solar phase, latitudes shift climate.
export const SITES = [
  { name: 'Agora', lat: 38, lon: 12, preset: 'contemporary_2026' },
  { name: 'Nyota', lat: -12, lon: 44, preset: 'post_scarcity' },
  { name: 'Solis', lat: 19, lon: -74, preset: 'climate_crisis' },
  { name: 'Nivalis', lat: 64, lon: -28, preset: 'ai_singularity' },
  { name: 'Kaori', lat: 34, lon: 137, preset: 'stagflation_crisis' },
  { name: 'Aster', lat: -44, lon: -154, preset: 'algorithmic_dystopia' },
];

export function foundCity(seed, index, autonomous = false) {
  const site = SITES[index];
  const city = new Simulation(seed + index * 15485863, 48, autonomous);
  city.popCap = 96;
  city.world.latitude = site.lat;
  city.world.dayProgress = (1.28 + (site.lon - SITES[0].lon) / 360) % 1;
  city.world.lab = createLab(site.lat);
  if (index) {
    city.applyPreset(site.preset);
    city.hiddenShocks.length = 0;
  }
  computeClimate(city.world, city.tick);
  updateLab(city);
  return city;
}

export function exchange(cities, tick, events) {
  const offset = 1 + (Math.floor(tick / 48) % (cities.length - 1));
  cities.forEach((from, i) => {
    const j = (i + offset) % cities.length;
    const to = cities[j];
    const trade = Math.min(from.worldParams.tradeCapacity, to.worldParams.tradeCapacity);
    const a = from.world.stockpile, b = to.world.stockpile;
    const resource = ['food','ore','stone','wood'].sort((x,y) => (a[y]-b[y]) - (a[x]-b[x]))[0];
    const amount = Math.floor(Math.min(trade, (a[resource] - b[resource]) / 3));
    if (amount > 0) {
      a[resource] -= amount;
      b[resource] += amount;
    }
    const link = Math.min(from.worldParams.openScience, to.worldParams.openScience) / 100;
    const tech = getDiscoverableTechs(to).find(t => from.techState[t.id]?.discovered);
    if (link > 0) {
      if (tech) to.techProgress[tech.id] = (to.techProgress[tech.id] || 0) + link * 0.14;
      if (to.rng.chance(link)) to.world.lab.imported = from.world.lab.plan.slice();
    }
    if (amount > 0 || (link && tech)) {
      events.unshift({ tick, from: i, to: j, resource, amount: Math.max(0,amount), tech: link && tech ? tech.id : null });
      if (events.length > 36) events.pop();
    }
  });
}

function cityLivability(c) {
  const s = c.society || {};
  return (s.gdp ?? 100)
    - (s.unrest ?? 12) * 0.8
    - ((s.housingIndex ?? 100) - 100) * 0.25
    + ((c.worldParams?.civicTrustBaseline ?? 55) - 55) * 0.3;
}

export function migrateCitizens(cities, tick, events) {
  if (!Array.isArray(cities) || cities.length < 2) return 0;
  const offset = 1 + (Math.floor(tick / 96) % (cities.length - 1));
  let moved = 0;
  cities.forEach((from, i) => {
    const j = (i + offset) % cities.length;
    const to = cities[j];
    const open = Math.min(from.worldParams?.migrationOpenness ?? 35, to.worldParams?.migrationOpenness ?? 35) / 100;
    if (open <= 0) return;
    if (from.getLivingCount() <= 26 || to.getLivingCount() >= to.popCap) return;

    const gap = cityLivability(to) - cityLivability(from);
    const chance = Math.min(0.65, open * (gap > 6 ? 0.35 + Math.min(0.35, gap / 80) : 0.14));
    if (!from.rng.chance(chance)) return;

    const eligible = from.citizens.filter((c) =>
      c.alive &&
      c.age >= 18 &&
      c.age <= 58 &&
      c.id !== from.society?.presidentId &&
      c.id !== from.culture?.speakerId
    );
    if (!eligible.length) return;

    const preferred = eligible.filter((c) =>
      (c.dissent || 0) > 22 || c.employed === false || (c.traits?.curiosity || 0) > 0.65
    );
    const pool = preferred.length > 0 ? preferred : eligible;
    const candidate = pool[from.rng.int(0, pool.length - 1)];

    // Prepare migrant clone before marking departed in origin city
    const migrant = structuredClone(candidate);
    candidate.alive = false;
    candidate.migratedTo = SITES[j].name;

    let mx = 6 + to.rng.range(-4, 4);
    let mz = 2 + to.rng.range(-4, 4);
    if (isInRiver(mx, mz, 1.2)) mx += 10;
    const pos = clampToWorld(mx, mz, 4);

    migrant.id = `cit_${to.nextCitizenId++}`;
    migrant.alive = true;
    migrant.x = pos.x;
    migrant.z = pos.z;
    migrant.targetX = pos.x;
    migrant.targetZ = pos.z;
    migrant.vx = 0;
    migrant.vz = 0;
    migrant.crossing = null;
    migrant.relationships = {};
    migrant.directChatLog = [];
    migrant.speech = null;
    migrant.currentAction = 'idle';
    migrant.actionTimer = 1.5;
    migrant.departureTick = to.tick;
    migrant.originCity = SITES[i].name;
    migrant.migratedTick = tick;
    delete migrant.migratedTo;

    addMemory(migrant, {
      tick: to.tick,
      year: to.world.year,
      day: to.world.day,
      type: 'social',
      importance: 0.78,
      tags: ['migration', SITES[i].name],
      valence: 0.3,
      key: 'sim.migrantArrived',
      params: { name: migrant.name, from: SITES[i].name, to: SITES[j].name },
    });

    if (Array.isArray(migrant.knownTechs)) {
      for (const tid of migrant.knownTechs) {
        if (!to.techState[tid]?.discovered) {
          to.techProgress[tid] = (to.techProgress[tid] || 0) + 0.18;
        }
      }
    }

    to.citizens.push(migrant);
    from.telemetry.totalMigrationsOut = (from.telemetry.totalMigrationsOut || 0) + 1;
    to.telemetry.totalMigrationsIn = (to.telemetry.totalMigrationsIn || 0) + 1;

    from.logChronicle('social', 'sim.migrantDeparted', {
      name: candidate.name,
      from: SITES[i].name,
      to: SITES[j].name,
    });
    to.logChronicle('social', 'sim.migrantArrived', {
      name: migrant.name,
      from: SITES[i].name,
      to: SITES[j].name,
    });

    events.unshift({
      tick,
      from: i,
      to: j,
      kind: 'migration',
      migrant: migrant.name,
      vocation: migrant.vocation,
      amount: 0,
      resource: 'food',
      tech: null,
    });
    if (events.length > 36) events.pop();
    moved += 1;
  });
  return moved;
}

function validPlan(p) {
  return Array.isArray(p) && p.length === 3 && p.every(n => Number.isInteger(n) && n >= 0)
    && p[0] + p[1] + p[2] === 12;
}

function validCity(city, i) {
  const lab = city?.world?.lab;
  return city?.version === 4 && lab?.latitude === SITES[i].lat && validPlan(lab.plan)
    && lab.conditions && ['daylight','sunlight','windScale','demandScale'].every(k => Number.isFinite(lab.conditions[k]) && lab.conditions[k] > 0)
    && (lab.imported == null || validPlan(lab.imported)) && [lab.score,lab.initial].every(n => Number.isFinite(n) && n >= 0 && n <= 100)
    && [lab.trials,lab.accepted].every(n => Number.isInteger(n) && n >= 0)
    && Array.isArray(lab.history) && lab.history.every(h => validPlan(h?.candidate) && Number.isFinite(h.validation));
}

// Existing UI modules read through a stable view onto the selected simulation.
export function createPlanet(seed = 20261228) {
  const listeners = new Set();
  const notify = reason => listeners.forEach(fn => fn(reason));
  const bridge = createLlmBridge(() => notify('llm'));
  let cities, index, events;
  const current = () => cities[index];
  const planet = {
    replaying: false,
    refresh() { notify('sync'); },
    get cities() { return cities; },
    get index() { return index; },
    get events() { return events; },
    get population() { return cities.reduce((n, c) => n + c.getLivingCount(), 0); },
    llm: bridge,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    reset(nextSeed = seed) {
      install(SITES.map((_, i) => foundCity(nextSeed, i, true)), 0, [], 'reset');
    },
    visit(i) {
      if (!Number.isInteger(i) || !cities[i] || i === index) return;
      bridge.clearQueue();
      index = i;
      notify('visit');
    },
    step() {
      if (current().paused) return;
      for (const city of cities) city.step();
      if (current().tick % 48 === 0) exchange(cities, current().tick, events);
      if (current().tick % 96 === 0) migrateCitizens(cities, current().tick, events);
    },
    setSpeed(speed) { cities.forEach(city => city.setSpeed(speed)); },
    setPaused(value) { cities.forEach(city => city.setPaused(value)); },
    serialize() {
      return JSON.stringify({ version: 5, index, events, cities: cities.map(c => c.snapshot()) });
    },
    deserialize(raw, reason = 'load') {
      const data = JSON.parse(raw);
      const legacy = data.version !== 5;
      if (!legacy && (!Array.isArray(data.cities) || data.cities.length !== SITES.length ||
          !Number.isInteger(data.index) || !SITES[data.index] || !data.cities.every(validCity) ||
          !Array.isArray(data.events) || !data.events.every(e => [e?.from, e?.to].every(n => Number.isInteger(n) && SITES[n])))) throw Error('Invalid planet');
      const saved = legacy ? [data] : data.cities;
      const next = SITES.map((site, i) => {
        const city = foundCity(saved[0].seed || seed, i, true);
        if (saved[i]) city.deserialize(JSON.stringify(saved[i]));
        else {
          city.tick = saved[0].tick || 0;
          city.simTime = saved[0].simTime || 0;
          city.world.day = saved[0].world.day;
          city.world.year = saved[0].world.year;
          city.world.dayProgress = (1 + saved[0].world.dayProgress + (site.lon - SITES[0].lon) / 360) % 1;
        }
        city.world.latitude = site.lat;
        if (legacy) {
          city.world.lab = createLab(site.lat);
          computeClimate(city.world, city.tick, city.society.warmingAnomaly);
          updateLab(city);
        }
        return city;
      });
      for (const c of next) {
        c.speed = next[0].speed;
        c.paused = next[0].paused;
      }
      install(next, reason === 'sync' ? index : legacy ? 0 : data.index, legacy ? [] : data.events.slice(0,36), reason);
    },
    async saveToLocalStorage(slot = 'latest') {
      try {
        await storePlanet(slot, planet.serialize());
        return { ok: true };
      } catch { return { ok: false, reason: 'storage' }; }
    },
    async loadFromLocalStorage(slot = 'latest') {
      try {
        const raw = await storePlanet(slot).catch(() => null) ||
          (slot === 'latest' && localStorage.getItem('agora_genesis_save_v1'));
        if (!raw) return { ok: false, reason: 'missing' };
        planet.deserialize(raw);
        return { ok: true };
      } catch { return { ok: false, reason: 'invalid' }; }
    },
  };
  function install(next, selected, log, reason) {
    bridge.clearQueue();
    cities = next;
    index = selected;
    events = log;
    cities.forEach(city => {
      // Only the foreground city may spend the user's LLM budget.
      city.llm = {
        enqueue: (...args) => !planet.limitTick && !planet.replaying && city === current() && bridge.enqueue(...args),
        pump: () => { if (!planet.limitTick && !planet.replaying && city === current()) bridge.pump(city); },
      };
      city.onChange(reason => { if (!planet.replaying && city === current()) notify(reason); });
      for (const hook of ['onToast', 'onAudioChime', 'onSpeech']) {
        city[hook] = (...args) => { if (!planet.replaying && city === current()) planet[hook]?.(...args); };
      }
    });
    notify(reason);
  }
  planet.reset(seed);
  return new Proxy(planet, {
    get(target, key) {
      if (key in target) return target[key];
      const value = current()[key];
      return typeof value === 'function' ? value.bind(current()) : value;
    },
  });
}

// A full planetary snapshot can exceed the synchronous localStorage quota.
export function openStorage() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('agora-planet', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('snapshots');
    open.onerror = open.onblocked = () => reject(new Error("Cannot open storage"));
    open.onsuccess = () => resolve(open.result);
  });
}

export async function storePlanet(slot, value) {
  const db = await openStorage();
  return new Promise((resolve,reject) => {
      const tx = db.transaction('snapshots', value === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('snapshots');
      const op = value === undefined ? store.get(slot) : store.put(value, slot);
      tx.oncomplete = () => { db.close(); resolve(op.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
  });
}
