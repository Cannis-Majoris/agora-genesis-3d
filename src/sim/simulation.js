import { createRng } from './rng.js';
import {
  createWorldState,
  getElevation,
  isInRiver,
  clampToWorld,
  TICK_DT,
  SOLAR_PERIOD,
  DAYS_PER_YEAR,
  WORLD_HALF,
} from './world.js';
import { createTechState, TECH_TREE, checkEraAdvancement } from './techTree.js';
import {
  createBuilding,
  chooseNextBlueprintType,
  findValidPlacement,
} from './buildings.js';
import {
  createCitizen,
  addMemory,
  updateRelationship,
} from './citizen.js';
import {
  chooseNextTask,
  completeTaskAction,
  performPeerConversation,
  performReflection,
  composeLocalDirectReply,
} from './cognition.js';
import {
  recordAnomaly,
  propagateTimeJump,
  propagateObserverMatterSpawn,
  propagateObserverWeatherShift,
} from './awakening.js';
import { createLlmBridge } from './llmBridge.js';

const SAVE_STORAGE_KEY = 'agora_genesis_save_v1';

export class Simulation {
  constructor(seed = 20261228) {
    this.listeners = new Set();
    this.llm = createLlmBridge(() => this.emitChange('llm'));
    this.reset(seed);
  }

  reset(seed = 20261228) {
    this.seed = seed;
    this.rng = createRng(seed);
    this.tick = 0;
    this.simTime = 0;
    this.paused = false;
    this.speed = 1;
    this.popCap = 48;
    this.era = 1;
    this.nextCitizenId = 1;
    this.nextBuildingId = 1;
    this.nextTreatiseId = 1;
    this.nextMonolithId = 1;
    this.nextChronicleId = 1;
    this.nextResourceId = 1000;
    this.birthTimer = 18;
    this.blueprintTimer = 6;
    this.llmPumpTimer = 0;

    this.world = createWorldState(this.rng, seed);
    this.techState = createTechState();
    this.techProgress = {};
    this.buildings = [];
    this.citizens = [];
    this.chronicle = [];
    this.archive = [];

    // Seed initial campfire + first shelter blueprint so citizens start visibly purposeful
    this.buildings.push(createBuilding(`bld_${this.nextBuildingId++}`, 'campfire', 4, 2, seed, true));
    this.buildings.push(createBuilding(`bld_${this.nextBuildingId++}`, 'shelter', 7, 6, seed, false));

    // Spawn 30 autonomous founding citizens around the campfire
    const initialCount = 30;
    for (let i = 0; i < initialCount; i += 1) {
      const angle = (i / initialCount) * Math.PI * 2 + this.rng.range(-0.15, 0.15);
      const radius = this.rng.range(2.6, 11.5);
      let x = 4 + Math.cos(angle) * radius;
      let z = 2 + Math.sin(angle) * radius;
      if (isInRiver(x, z, 1.4)) x += 6.5;
      const clamped = clampToWorld(x, z, 4);
      const c = createCitizen({
        id: `cit_${this.nextCitizenId++}`,
        index: i,
        x: clamped.x,
        z: clamped.z,
        seed,
        rng: this.rng,
        existingCitizens: this.citizens,
        generation: 1,
        year: 1,
        day: 1,
        tick: 0,
      });
      this.citizens.push(c);
    }

    // Seed a couple of natural baseline relationships among founders
    for (let i = 0; i < this.citizens.length; i += 1) {
      const a = this.citizens[i];
      const b = this.citizens[(i + 1) % this.citizens.length];
      updateRelationship(a, b, 12, 20);
      updateRelationship(b, a, 12, 20);
    }

    this.logChronicle('social', 'sim.initialChronicle', { count: initialCount });
    this.emitChange('reset');
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emitChange(reason = 'tick') {
    for (const fn of this.listeners) {
      fn(reason, this);
    }
  }

  logChronicle(category, key, params = {}, rawTitle = null, rawParams = {}, rawText = null) {
    const entry = {
      id: `chr_${this.nextChronicleId++}`,
      tick: this.tick,
      year: this.world.year,
      day: this.world.day,
      category,
      key,
      params,
      rawTitle,
      rawParams,
      rawText,
    };
    this.chronicle.unshift(entry);
    if (this.chronicle.length > 160) this.chronicle.length = 160;
    return entry;
  }

  enqueueLlmEvent(taskType, citizen, context = {}, userMessage = null) {
    return this.llm.enqueue(taskType, citizen, context, userMessage);
  }

  onDiscovery(tech, inventor) {
    this.emitChange('discovery');
    if (this.onToast) {
      this.onToast('toasts.discovery', {
        techKey: tech.id,
        name: inventor.name,
        year: this.world.year,
      });
    }
  }

  onEraAdvanced() {
    this.logChronicle('discovery', 'sim.eraAdvance', {
      era: this.era,
      eraNum: this.era,
    });
    this.emitChange('era');
    if (this.onToast) {
      this.onToast('toasts.eraAdvanced', {
        era: this.era,
        eraNum: this.era,
      });
    }
  }

  setPaused(paused) {
    const next = Boolean(paused);
    if (next === this.paused) return;
    const prevLabel = this.paused ? 'PAUSE' : `${this.speed}x`;
    const nextLabel = next ? 'PAUSE' : `${this.speed}x`;
    this.paused = next;
    propagateTimeJump(this, prevLabel, nextLabel);
    this.emitChange('time');
  }

  setSpeed(speed) {
    const allowed = [1, 2, 5, 10];
    const next = allowed.includes(speed) ? speed : 1;
    const prevLabel = this.paused ? 'PAUSE' : `${this.speed}x`;
    const changed = next !== this.speed || this.paused;
    this.speed = next;
    this.paused = false;
    if (changed) {
      propagateTimeJump(this, prevLabel, `${next}x`);
      this.emitChange('time');
    }
  }

  setPopCap(cap) {
    this.popCap = Math.max(24, Math.min(60, Math.round(cap)));
    this.emitChange('config');
  }

  // Observer God-Tools
  spawnResource(type, x = null, z = null) {
    const validTypes = ['wood', 'food', 'stone', 'ore'];
    const rType = validTypes.includes(type) ? type : 'stone';
    let rx = x;
    let rz = z;
    if (rx === null || rz === null) {
      for (let i = 0; i < 20; i += 1) {
        const tx = this.rng.range(-18, 22);
        const tz = this.rng.range(-18, 20);
        if (!isInRiver(tx, tz, 2.0)) {
          rx = Math.round(tx * 2) / 2;
          rz = Math.round(tz * 2) / 2;
          break;
        }
      }
      if (rx === null) { rx = 8; rz = 10; }
    }
    const clamped = clampToWorld(rx, rz, 2.5);
    const node = {
      id: `res_${this.nextResourceId++}`,
      type: rType,
      x: clamped.x,
      z: clamped.z,
      y: getElevation(clamped.x, clamped.z, this.seed),
      amount: 120,
      maxAmount: 120,
      observerSpawned: true,
      spawnTick: this.tick,
    };
    this.world.resources.push(node);
    this.world.stockpile[rType] = (this.world.stockpile[rType] || 0) + 12;
    propagateObserverMatterSpawn(this, rType, node.x, node.z);
    this.emitChange('god');
    return node;
  }

  triggerWeather(weather) {
    const valid = ['clear', 'rain', 'storm'];
    const next = valid.includes(weather) ? weather : 'storm';
    this.world.weather = next;
    this.world.weatherTimer = 50;
    this.world.weatherChangedTick = this.tick;
    propagateObserverWeatherShift(this, next);
    this.emitChange('god');
    return next;
  }

  dropMonolith(x = null, z = null) {
    let mx = x;
    let mz = z;
    if (mx === null || mz === null) {
      const plaza = this.buildings.find((b) => b.type === 'plaza' && b.stage === 'complete');
      if (plaza) {
        mx = plaza.x + this.rng.range(-3.5, 3.5);
        mz = plaza.z + this.rng.range(-3.5, 3.5);
      } else {
        mx = 6 + this.rng.range(-5, 6);
        mz = 4 + this.rng.range(-5, 6);
      }
      if (isInRiver(mx, mz, 2.0)) mx += 7;
    }
    const clamped = clampToWorld(mx, mz, 3.0);
    const monolith = {
      id: `mono_${this.nextMonolithId++}`,
      x: Math.round(clamped.x * 2) / 2,
      z: Math.round(clamped.z * 2) / 2,
      y: getElevation(clamped.x, clamped.z, this.seed),
      droppedTick: this.tick,
      inspectedBy: [],
    };
    this.world.monoliths.push(monolith);
    this.logChronicle('anomaly', 'sim.monolithInspect', {
      name: 'Observateur',
      pct: '—',
    });
    // Alert nearby curious citizens to walk toward it
    for (const c of this.citizens) {
      if (!c.alive) continue;
      if (Math.hypot(c.x - monolith.x, c.z - monolith.z) < 20 && c.traits.curiosity > 0.35) {
        c.currentAction = 'inspect_monolith';
        c.targetX = monolith.x;
        c.targetZ = monolith.z;
        c.targetRef = monolith.id;
        c.actionTimer = 5.0;
        c.planKey = 'sim.planMonolith';
      }
    }
    this.emitChange('god');
    return monolith;
  }

  whisperToCitizen(citizenId, rawMessage) {
    const c = this.citizens.find((item) => item.id === citizenId && item.alive);
    const clean = String(rawMessage || '').trim().slice(0, 500);
    if (!c || !clean) return null;

    c.directChatLog.push({
      role: 'whisper',
      source: 'user',
      text: clean,
      year: this.world.year,
      day: this.world.day,
    });
    if (c.directChatLog.length > 40) c.directChatLog.shift();

    recordAnomaly(this, c, 'unattributed_whisper', {
      rawText: clean,
      params: { text: clean.slice(0, 120) },
    });

    const localReply = composeLocalDirectReply(this, c, clean, true);
    c.directChatLog.push({
      role: 'citizen',
      source: 'local',
      text: localReply,
      year: this.world.year,
      day: this.world.day,
    });
    if (c.directChatLog.length > 40) c.directChatLog.shift();

    this.llm.enqueue('user_chat', c, { isWhisper: true }, clean);
    this.emitChange('chat');
    return { citizen: c, reply: localReply };
  }

  directTalk(citizenId, rawMessage) {
    const c = this.citizens.find((item) => item.id === citizenId && item.alive);
    const clean = String(rawMessage || '').trim().slice(0, 500);
    if (!c || !clean) return null;

    c.directChatLog.push({
      role: 'user',
      source: 'user',
      text: clean,
      year: this.world.year,
      day: this.world.day,
    });
    if (c.directChatLog.length > 40) c.directChatLog.shift();

    addMemory(c, {
      tick: this.tick,
      year: this.world.year,
      day: this.world.day,
      type: 'social',
      importance: 0.78,
      key: null,
      params: {},
      rawText: clean,
    });

    // Slight epistemic bump if citizen is already curious/aware
    if (c.epistemic.anomalyCount > 0 || /(observ|simulat|architect|temps|time|mur|wall|code)/i.test(clean)) {
      c.epistemic.simulationSuspicion = Math.min(100, Math.round((c.epistemic.simulationSuspicion + 4.5) * 10) / 10);
      c.epistemic.worldUnderstanding = Math.min(100, Math.round((c.epistemic.worldUnderstanding + 2) * 10) / 10);
    }

    const localReply = composeLocalDirectReply(this, c, clean, false);
    c.directChatLog.push({
      role: 'citizen',
      source: 'local',
      text: localReply,
      year: this.world.year,
      day: this.world.day,
    });
    if (c.directChatLog.length > 40) c.directChatLog.shift();

    c.speech = {
      key: null,
      params: {},
      rawText: localReply.slice(0, 140),
      kind: c.epistemic.simulationSuspicion >= 35 ? 'anomaly' : 'social',
      expiresTick: this.tick + 18,
    };

    this.llm.enqueue('user_chat', c, { isWhisper: false }, clean);
    this.emitChange('chat');
    return { citizen: c, reply: localReply };
  }

  step() {
    this.tick += 1;
    this.simTime += TICK_DT;

    // 1. Solar cycle & calendar
    this.world.dayProgress += TICK_DT / SOLAR_PERIOD;
    if (this.world.dayProgress >= 1) {
      this.world.dayProgress -= 1;
      this.world.day += 1;
      if (this.world.day > DAYS_PER_YEAR) {
        this.world.day = 1;
        this.world.year += 1;
      }
      // Subtle resource regeneration every new day
      for (const r of this.world.resources) {
        if (r.amount < r.maxAmount) {
          r.amount = Math.min(r.maxAmount, r.amount + (r.type === 'food' ? 7 : r.type === 'wood' ? 5 : 2));
        }
      }
    }

    // 2. Natural weather drift
    this.world.weatherTimer -= TICK_DT;
    if (this.world.weatherTimer <= 0) {
      const roll = this.rng.next();
      this.world.weather = roll < 0.68 ? 'clear' : roll < 0.9 ? 'rain' : 'storm';
      this.world.weatherTimer = this.rng.range(48, 96);
    }

    // 3. Autonomous blueprint placement
    this.blueprintTimer -= TICK_DT;
    if (this.blueprintTimer <= 0) {
      this.blueprintTimer = 10;
      const nextType = chooseNextBlueprintType(this);
      if (nextType) {
        const pos = findValidPlacement(nextType, this.buildings, this.seed, this.rng);
        if (pos) {
          const b = createBuilding(`bld_${this.nextBuildingId++}`, nextType, pos.x, pos.z, this.seed, false);
          b.createdTick = this.tick;
          this.buildings.push(b);
          this.logChronicle('build', 'sim.buildStart', { buildingKey: nextType });
        }
      }
    }

    // 4. Update citizens
    const living = [];
    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      if (!c.alive) continue;
      living.push(c);

      // Cooldowns
      c.cooldowns.talk = Math.max(0, c.cooldowns.talk - TICK_DT);
      c.cooldowns.research = Math.max(0, c.cooldowns.research - TICK_DT);
      c.cooldowns.debate = Math.max(0, c.cooldowns.debate - TICK_DT);
      c.cooldowns.edge = Math.max(0, c.cooldowns.edge - TICK_DT);

      if (c.speech && this.tick > c.speech.expiresTick) {
        c.speech = null;
      }

      // Aging (1 year every ~2 full days = 80 sim seconds for visible generational turnover)
      c.ageAccum += TICK_DT;
      if (c.ageAccum >= SOLAR_PERIOD * 2.5) {
        c.ageAccum = 0;
        c.age += 1;
        if (c.age >= c.maxAge) {
          c.alive = false;
          // Count unarchived personal discoveries
          let lostCount = 0;
          for (const tid of c.knownTechs) {
            const others = this.citizens.filter((o) => o.alive && o.id !== c.id && o.knownTechs.includes(tid));
            if (others.length === 0 && !this.techState[tid]?.archived) {
              lostCount += 1;
            }
          }
          this.logChronicle('birth', 'sim.death', {
            name: c.name,
            age: c.age,
            lostCount,
          });
          continue;
        }
      }

      // Needs update
      const isStorm = this.world.weather === 'storm';
      c.needs.hunger = Math.min(100, c.needs.hunger + TICK_DT * 0.42);
      c.needs.energy = Math.max(0, c.needs.energy - TICK_DT * (c.currentAction === 'rest' ? -0.4 : isStorm ? 0.55 : 0.32));
      c.needs.social = Math.max(0, c.needs.social - TICK_DT * 0.22);
      c.needs.shelter = Math.max(0, c.needs.shelter - TICK_DT * (isStorm ? 0.48 : 0.14));

      // Movement toward target
      const dx = c.targetX - c.x;
      const dz = c.targetZ - c.z;
      const d = Math.hypot(dx, dz);

      if (d > 0.75) {
        const moveSpeed = c.currentAction === 'explore_edge' ? 3.8 : 2.8;
        const stepLen = Math.min(d, moveSpeed * TICK_DT);
        let nx = c.x + (dx / d) * stepLen;
        let nz = c.z + (dz / d) * stepLen;
        const clamped = clampToWorld(nx, nz, 1.5);
        c.vx = (clamped.x - c.x) / TICK_DT;
        c.vz = (clamped.z - c.z) / TICK_DT;
        c.x = clamped.x;
        c.z = clamped.z;
        c.y = getElevation(c.x, c.z, this.seed);
        c.heading = Math.atan2(c.vx, c.vz);
        c.walkPhase += stepLen * 2.4;
      } else {
        c.vx = 0;
        c.vz = 0;
        c.actionTimer -= TICK_DT;
        if (c.actionTimer <= 0) {
          completeTaskAction(this, c);
          const next = chooseNextTask(this, c);
          c.currentAction = next.action;
          c.targetX = next.x;
          c.targetZ = next.z;
          c.targetRef = next.ref;
          c.actionTimer = next.duration;
          c.planKey = next.planKey;
          c.planParams = next.planParams;
        }
      }

      // Periodic reflection cycle
      if (this.tick - c.lastReflectionTick >= 90 + (i % 7) * 8) {
        performReflection(this, c);
      }
    }

    // 5. Peer-to-peer conversations (sample small pair budget per tick)
    const pairChecks = Math.min(6, living.length);
    for (let k = 0; k < pairChecks; k += 1) {
      const a = living[this.rng.int(0, living.length - 1)];
      if (!a || a.cooldowns.talk > 0) continue;
      for (let j = 0; j < living.length; j += 1) {
        const b = living[j];
        if (b.id === a.id || b.cooldowns.talk > 0) continue;
        if (Math.hypot(a.x - b.x, a.z - b.z) < 2.6) {
          performPeerConversation(this, a, b);
          break;
        }
      }
    }

    // 6. Births & generational turnover
    this.birthTimer -= TICK_DT;
    if (this.birthTimer <= 0) {
      this.birthTimer = 36;
      const aliveList = this.citizens.filter((c) => c.alive);
      if (aliveList.length < this.popCap && this.world.stockpile.food > 55) {
        const adults = aliveList.filter((c) => c.age >= 18 && c.age <= 52);
        if (adults.length >= 2) {
          const p1 = this.rng.pick(adults);
          const p2 = adults.find((c) => c.id !== p1.id) || adults[0];
          const gen = Math.max(p1.generation, p2.generation) + 1;
          const clamped = clampToWorld(p1.x + this.rng.range(-2, 2), p1.z + this.rng.range(-2, 2), 3);
          const child = createCitizen({
            id: `cit_${this.nextCitizenId++}`,
            index: aliveList.length,
            x: clamped.x,
            z: clamped.z,
            seed: this.seed,
            rng: this.rng,
            existingCitizens: this.citizens,
            parents: [p1, p2],
            generation: gen,
            year: this.world.year,
            day: this.world.day,
            tick: this.tick,
          });
          // Inherit starter knowledge from parents / library
          const hasLib = this.buildings.some((b) => b.stage === 'complete' && b.type === 'library');
          for (const tid of p1.knownTechs) {
            if ((hasLib || this.rng.chance(0.55)) && !child.knownTechs.includes(tid)) {
              child.knownTechs.push(tid);
            }
          }
          updateRelationship(child, p1, 60, 80, 'kin');
          updateRelationship(child, p2, 60, 80, 'kin');
          updateRelationship(p1, child, 60, 80, 'kin');
          updateRelationship(p2, child, 60, 80, 'kin');
          this.citizens.push(child);
          this.world.stockpile.food -= 16;
          this.logChronicle('birth', 'sim.birth', {
            name: child.name,
            lineage: child.lineage,
            gen,
            p1: p1.givenName,
            p2: p2.givenName,
          });
        }
      }
    }

    // 7. Trim dead citizens if array grows very large
    if (this.citizens.length > 96) {
      this.citizens = this.citizens.filter((c) => c.alive);
    }

    // 8. Pump optional LLM queue periodically
    this.llmPumpTimer += TICK_DT;
    if (this.llmPumpTimer >= 1.5) {
      this.llmPumpTimer = 0;
      this.llm.pump(this);
    }

    // Periodic era safety check
    if (this.tick % 40 === 0 && checkEraAdvancement(this)) {
      this.onEraAdvanced();
    }
  }

  getDiscoveryCount() {
    let n = 0;
    for (const tech of TECH_TREE) {
      if (this.techState[tech.id]?.discovered) n += 1;
    }
    return n;
  }

  getLivingCount() {
    let n = 0;
    for (const c of this.citizens) {
      if (c.alive) n += 1;
    }
    return n;
  }

  serialize() {
    return JSON.stringify({
      version: 1,
      seed: this.seed,
      rngState: this.rng.getState(),
      tick: this.tick,
      simTime: this.simTime,
      paused: this.paused,
      speed: this.speed,
      popCap: this.popCap,
      era: this.era,
      nextCitizenId: this.nextCitizenId,
      nextBuildingId: this.nextBuildingId,
      nextTreatiseId: this.nextTreatiseId,
      nextMonolithId: this.nextMonolithId,
      nextChronicleId: this.nextChronicleId,
      nextResourceId: this.nextResourceId,
      birthTimer: this.birthTimer,
      blueprintTimer: this.blueprintTimer,
      world: this.world,
      techState: this.techState,
      techProgress: this.techProgress,
      buildings: this.buildings,
      citizens: this.citizens,
      chronicle: this.chronicle,
      archive: this.archive,
    });
  }

  deserialize(rawJson) {
    const data = JSON.parse(rawJson);
    if (!data || data.version !== 1 || !Array.isArray(data.citizens) || !data.world) {
      throw new Error('Invalid save format');
    }
    this.seed = data.seed || 20261228;
    this.rng = createRng(this.seed);
    if (data.rngState) this.rng.setState(data.rngState);
    this.tick = Number(data.tick) || 0;
    this.simTime = Number(data.simTime) || 0;
    this.paused = Boolean(data.paused);
    this.speed = [1, 2, 5, 10].includes(data.speed) ? data.speed : 1;
    this.popCap = Math.max(24, Math.min(60, Number(data.popCap) || 48));
    this.era = Math.max(1, Math.min(5, Number(data.era) || 1));
    this.nextCitizenId = Number(data.nextCitizenId) || 100;
    this.nextBuildingId = Number(data.nextBuildingId) || 50;
    this.nextTreatiseId = Number(data.nextTreatiseId) || 1;
    this.nextMonolithId = Number(data.nextMonolithId) || 1;
    this.nextChronicleId = Number(data.nextChronicleId) || 1;
    this.nextResourceId = Number(data.nextResourceId) || 1000;
    this.birthTimer = Number(data.birthTimer) || 20;
    this.blueprintTimer = Number(data.blueprintTimer) || 6;
    this.world = data.world;
    this.techState = data.techState || createTechState();
    this.techProgress = data.techProgress || {};
    this.buildings = data.buildings || [];
    this.citizens = data.citizens || [];
    this.chronicle = data.chronicle || [];
    this.archive = data.archive || [];
    this.emitChange('load');
  }

  saveToLocalStorage() {
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, this.serialize());
      return { ok: true };
    } catch {
      return { ok: false, reason: 'storage' };
    }
  }

  loadFromLocalStorage() {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return { ok: false, reason: 'missing' };
      this.deserialize(raw);
      return { ok: true };
    } catch {
      return { ok: false, reason: 'invalid' };
    }
  }
}

export { WORLD_HALF };
