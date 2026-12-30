import { beginAction, learnOutcome, updateLab } from './adaptation.js';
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
import {
  stepEcology,
  stepWildlife,
  regenerateResourcesDaily,
  createSpatialGrids,
  createInitialWildlife,
  computeClimate,
} from './ecology.js';
import { computeSteeredStep, walkingHeight } from './navigation.js';
import { createTechState, TECH_TREE, checkEraAdvancement } from './techTree.js';
import {
  createBuilding,
  chooseNextBlueprintType,
  findValidPlacement,
} from './buildings.js';
import {
  createCitizen,
  ensureCitizenExtensions,
  addMemory,
  updateRelationship,
  updateMood,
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
import {
  createCultureState,
  coinMeme,
  electSpeaker,
  holdCivicCouncil,
  maybeStartCivicEvent,
} from './culture.js';
import {
  createDefaultWorldParams,
  WORLD_PRESETS,
  applyWorldParamChange, clampParam,
} from './worldParams.js';
import {
  createSocietyState,
  stepSociety,
  holdDemocraticElection,
  maybeEmitPetition,
  respondToPetition as applyPetitionResponse,
  applyMacroShock as runMacroShock,
} from './society.js';
import { stepPerturbationTests } from './experiments.js';
import { proposeInquiry, stepInquiryEngine, injectCustomPrompt as runInjectCustomPrompt } from './inquiry.js';
import { createTelemetryState, recordTelemetrySample } from './telemetry.js';
import { createLlmBridge } from './llmBridge.js';

const SAVE_STORAGE_KEY = 'agora_genesis_save_v1';

export class Simulation {
  constructor(seed = 20261228, founders = 32, autonomous = false) {
    this.autonomous = autonomous;
    this.founders = founders;
    this.listeners = new Set();
    this.llm = createLlmBridge(() => this.emitChange('llm'));
    this.reset(seed);
  }

  reset(seed = 20261228) {
    this.seed = seed;
    this.rng = createRng(seed);
    // Decorative wildlife must never alter which draws are used by citizens.
    this.wildlifeRng = createRng(seed ^ 0x57494c44);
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
    this.nextInquiryId = 1;
    this.nextCreationId = 1;
    this.nextSpeechId = 1;
    this.whisperCount = 0;
    this.birthTimer = 22;
    this.blueprintTimer = 14;
    this.llmPumpTimer = 0;

    this.worldParams = createDefaultWorldParams();
    this.hiddenShocks = [];
    this.world = createWorldState(this.rng, seed);
    this.world.year = 2026;
    this.world.stockpile = { wood: 55, food: 120, stone: 85, ore: 75 };
    this.society = createSocietyState();

    this.techState = createTechState();
    this.techProgress = {};
    this.buildings = [];
    this.citizens = [];
    this.chronicle = [];
    this.archive = [];
    this.inquiries = [];
    this.creations = [];
    this.liveSpeechLog = [];
    this.culture = createCultureState();
    this.experiments = [];
    this.telemetry = createTelemetryState();

    // Pre-build contemporary 2026 sovereign metropolis district
    const coreDistrict = [
      ['plaza', 6, 2, true],
      ['parliament', 6, -8, true],
      ['university', 16, -6, true],
      ['hospital', -2, -10, true],
      ['exchange', 15, 4, true],
      ['datacenter', 22, 2, true],
      ['media_hub', 12, 12, true],
      ['solar_grid', -24, 4, true],
      ['apartment', 4, 13, true],
      ['apartment', -20, 12, true],
      ['avenue', 1, 2, true],
      ['avenue', 11, 2, true],
      ['apartment', 7, 20, false],
    ];
    for (const [type, bx, bz, preComplete] of coreDistrict) {
      this.buildings.push(createBuilding(`bld_${this.nextBuildingId++}`, type, bx, bz, seed, preComplete));
    }

    // Spawn the founders across the eight professions.
    const initialCount = this.founders;
    for (let i = 0; i < initialCount; i += 1) {
      const angle = (i / initialCount) * Math.PI * 2 + this.rng.range(-0.14, 0.14);
      const radius = this.rng.range(3.2, 14.0);
      let x = 8 + Math.cos(angle) * radius;
      let z = 1 + Math.sin(angle) * radius;
      if (isInRiver(x, z, 1.5)) x += 12.0;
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
        year: 2026,
        day: 1,
        tick: 0,
      });
      this.citizens.push(c);
    }

    for (let i = 0; i < this.citizens.length; i += 1) {
      const a = this.citizens[i];
      const b = this.citizens[(i + 1) % this.citizens.length];
      updateRelationship(a, b, 12, 22);
      updateRelationship(b, a, 12, 22);
    }

    if (!this.autonomous && this.citizens[0]) {
      coinMeme(this, this.citizens[0], 'social');
    }
    electSpeaker(this);
    holdDemocraticElection(this);
    // Keep historical study setup. In live cities the first questions arise
    // from residents choosing to investigate, like all subsequent ones.
    if (!this.autonomous) {
      if (this.citizens[0]) proposeInquiry(this, this.citizens[0], 'scientific');
      if (this.citizens[1]) proposeInquiry(this, this.citizens[1], 'philosophical');
    }
    stepSociety(this, 0);
    recordTelemetrySample(this);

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
    if (this.chronicle.length > 200) this.chronicle.length = 200;
    return entry;
  }

  recordSpeech(citizen, speechObj) {
    if (!citizen || !speechObj) return null;
    if (!Array.isArray(this.liveSpeechLog)) this.liveSpeechLog = [];
    if (typeof this.nextSpeechId !== 'number') this.nextSpeechId = 1;
    const fp = speechObj.bi?.en || speechObj.rawText || `${speechObj.key || ''}|${JSON.stringify(speechObj.params || {})}`;
    const norm = fp ? String(fp).toLowerCase().replace(/\s+/g, ' ').trim() : '';
    if (!speechObj.direct && norm) {
      const limit = Math.min(10, this.liveSpeechLog.length);
      for (let i = 0; i < limit; i += 1) {
        const entry = this.liveSpeechLog[i];
        let eNorm = entry._normFp;
        if (eNorm === undefined) {
          const efp = entry.bi?.en || entry.rawText || `${entry.key || ''}|${JSON.stringify(entry.params || {})}`;
          eNorm = String(efp).toLowerCase().replace(/\s+/g, ' ').trim();
          Object.defineProperty(entry, '_normFp', { value: eNorm, enumerable: false, configurable: true });
        }
        if (eNorm === norm) return null;
      }
    }
    const item = {
      id: this.nextSpeechId++,
      citizenId: citizen.id,
      citizenName: citizen.name,
      givenName: citizen.givenName,
      evolutionLevel: citizen.evolutionLevel || 1,
      kind: speechObj.kind || 'social',
      key: speechObj.key || null,
      params: speechObj.params || {},
      rawText: speechObj.rawText || null,
      bi: speechObj.bi && typeof speechObj.bi === 'object' ? speechObj.bi : null,
      year: this.world.year,
      day: this.world.day,
      tick: this.tick,
    };
    Object.defineProperty(item, '_normFp', { value: norm, enumerable: false, configurable: true });
    this.liveSpeechLog.unshift(item);
    if (this.liveSpeechLog.length > 100) this.liveSpeechLog.length = 100;
    item.direct = Boolean(speechObj.direct);
    this.onSpeech?.(item);
    return item;
  }

  respondToPetition(petitionId, decision) {
    return applyPetitionResponse(this, petitionId, decision);
  }

  enqueueLlmEvent(taskType, citizen, context = {}, userMessage = null) {
    return this.llm.enqueue(taskType, citizen, context, userMessage);
  }

  onDiscovery(tech, inventor) {
    this.emitChange('discovery');
    if (this.onAudioChime) this.onAudioChime('discovery');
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
    if (this.onAudioChime) this.onAudioChime('era');
    this.emitChange('era');
    if (this.onToast) {
      this.onToast('toasts.eraAdvanced', {
        era: this.era,
        eraNum: this.era,
      });
    }
  }

  // Hidden Architect Parameters Console API
  setWorldParam(key, value) {
    const changed = applyWorldParamChange(this, key, value);
    // Editing a control must never pay a second wage or advance weather at a fixed tick.
    if (changed) this.emitChange('params');
    return changed;
  }

  applyPreset(presetId) {
    const preset = WORLD_PRESETS.find((p) => p.id === presetId);
    if (!preset) return false;
    for (const [k, v] of Object.entries(preset.params)) {
      applyWorldParamChange(this, k, v);
    }
    this.emitChange('params');
    return true;
  }

  triggerMacroShock(shockId) {
    runMacroShock(this, shockId);
    recordTelemetrySample(this);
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
    const allowed = [1, 2, 5, 10, 25];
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
    this.popCap = Math.max(24, Math.min(128, Math.round(cap)));
    this.emitChange('config');
  }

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
    computeClimate(this.world, this.tick, this.society?.warmingAnomaly ?? 1.32);
    propagateObserverWeatherShift(this, next);
    this.emitChange('god');
    return next;
  }

  triggerEcologicalPulse(kind) {
    const mode = kind === 'drought' ? 'drought' : 'bloom';
    this.world.ecologyPulse = { kind: mode, remaining: 48 };
    if (mode === 'bloom') {
      for (const r of this.world.resources) {
        if (r.type === 'food' || r.type === 'wood') {
          r.amount = Math.min(r.maxAmount, r.amount + 22);
        }
      }
      this.logChronicle('social', 'sim.ecoBloom', {});
    } else {
      for (const r of this.world.resources) {
        if (r.type === 'food') {
          r.amount = Math.max(8, Math.round(r.amount * 0.65));
        }
      }
      this.logChronicle('anomaly', 'sim.ecoDrought', {});
    }
    computeClimate(this.world, this.tick, this.society?.warmingAnomaly ?? 1.32);
    const living = this.citizens.filter((c) => c.alive);
    let noticed = 0;
    for (const c of living) {
      if (c.traits.curiosity > 0.52 || c.epistemic.anomalyCount > 0) {
        if (this.rng.chance(0.45)) {
          recordAnomaly(this, c, 'weather_shift', {
            params: { weatherKey: mode === 'bloom' ? 'clear' : 'storm' },
          });
          noticed += 1;
          if (noticed >= 3) break;
        }
      }
    }
    this.emitChange('god');
    return mode;
  }

  dropMonolith(x = null, z = null) {
    let mx = x;
    let mz = z;
    if (mx === null || mz === null) {
      const plaza = this.buildings.find((b) => b.type === 'plaza' && b.stage === 'complete');
      if (plaza) {
        mx = plaza.x + this.rng.range(-3.0, 3.0);
        mz = plaza.z + this.rng.range(-3.0, 3.0);
      } else {
        mx = 6 + this.rng.range(-4, 4);
        mz = 2 + this.rng.range(-4, 4);
      }
      if (isInRiver(mx, mz, 2.0)) mx += 8;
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
      observerKey: 'observer',
      pct: '—',
    });
    if (!this.autonomous) for (const c of this.citizens) {
      if (!c.alive) continue;
      if (Math.hypot(c.x - monolith.x, c.z - monolith.z) < 22 && c.traits.curiosity > 0.35) {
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

    this.whisperCount = (this.whisperCount || 0) + 1;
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

    // Autonomous free-will whisper refusal probability (higher under surveillance/boycott)
    const fw = this.worldParams?.freeWillAutonomy ?? 1.65;
    const surv = this.worldParams?.surveillanceLevel ?? 28;
    const refusalProb = Math.min(
      0.9,
      Math.max(0.08, (c.values?.autonomy ?? 0.6) * fw * 0.28 + (surv >= 70 ? 0.22 : 0) + (this.society?.boycottActive ? 0.25 : 0))
    );
    const refused = this.rng.chance(refusalProb);
    const localReply = composeLocalDirectReply(this, c, clean, true, refused);

    c.directChatLog.push({
      role: 'citizen',
      source: refused ? 'refusal' : 'local',
      text: localReply,
      year: this.world.year,
      day: this.world.day,
    });
    if (c.directChatLog.length > 40) c.directChatLog.shift();

    c.speech = {
      key: null,
      params: {},
      rawText: localReply,
      kind: refused ? 'debate' : 'anomaly',
      expiresTick: this.tick + 18,
    };
    this.recordSpeech(c, { ...c.speech, direct: true });

    this.llm.enqueue('user_chat', c, { isWhisper: true, refused }, clean);
    this.emitChange('chat');
    return { citizen: c, reply: localReply, refused };
  }

  injectCustomPrompt(opts) {
    const inq = runInjectCustomPrompt(this, opts);
    if (inq) this.emitChange('inquiry');
    return inq;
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

    const veilHigh = (this.worldParams?.simulationVeil ?? 90) >= 80;
    addMemory(c, {
      tick: this.tick,
      year: this.world.year,
      day: this.world.day,
      type: 'social',
      importance: 0.78,
      tags: veilHigh ? ['dialogue', 'local'] : ['observer', 'chat'],
      valence: 0.15,
      key: null,
      params: {},
      rawText: clean,
    });

    if (!veilHigh && (c.epistemic.anomalyCount > 0 || /(observ|simulat|architect|temps|time|mur|wall|code|param)/i.test(clean))) {
      recordAnomaly(this, c, 'unattributed_whisper', {
        rawText: clean,
        params: { text: clean.slice(0, 120) },
      });
    }

    const localReply = composeLocalDirectReply(this, c, clean, false, false);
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
      rawText: localReply,
      kind: c.epistemic.simulationSuspicion >= 35 ? 'anomaly' : 'social',
      expiresTick: this.tick + 18,
    };
    this.recordSpeech(c, { ...c.speech, direct: true });

    this.llm.enqueue('user_chat', c, { isWhisper: false }, clean);
    this.emitChange('chat');
    return { citizen: c, reply: localReply };
  }

  step() {
    this.tick += 1;
    this.simTime += TICK_DT;

    // 1. Solar cycle & calendar (modulated by hidden solarCycleScale)
    const solarScale = Math.max(0.5, this.worldParams?.solarCycleScale ?? 1.0);
    this.world.dayProgress += (TICK_DT / SOLAR_PERIOD) * solarScale;
    if (this.world.dayProgress >= 1) {
      this.world.dayProgress -= 1;
      this.world.day += 1;
      if (this.world.day > DAYS_PER_YEAR) {
        this.world.day = 1;
        this.world.year += 1;
      }
      regenerateResourcesDaily(this);
    }

    // 2. Natural weather drift
    this.world.weatherTimer -= TICK_DT;
    if (this.world.weatherTimer <= 0) {
      const roll = this.rng.next();
      const winterBias = this.world.season === 'winter' ? 0.54 : 0.68;
      this.world.weather = roll < winterBias ? 'clear' : roll < 0.9 ? 'rain' : 'storm';
      this.world.weatherTimer = this.rng.range(48, 96);
    }

    // 3. Society macro engine, ecology & wildlife
    stepSociety(this, TICK_DT);
    stepEcology(this, TICK_DT);
    stepWildlife(this, TICK_DT);
    updateLab(this);

    // 4. Autonomous urban blueprint placement
    this.blueprintTimer -= TICK_DT;
    if (this.blueprintTimer <= 0) {
      this.blueprintTimer = 14;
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

    // 5. Citizens
    const isStorm = this.world.weather === 'storm';
    const isCold = (this.world.temperature ?? 16) <= 4;
    const longevity = this.worldParams?.medicalLongevity ?? 1.1;
    const living = [];
    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      if (!c.alive) continue;
      living.push(c);

      c.cooldowns.talk = Math.max(0, c.cooldowns.talk - TICK_DT);
      c.cooldowns.research = Math.max(0, c.cooldowns.research - TICK_DT);
      c.cooldowns.debate = Math.max(0, c.cooldowns.debate - TICK_DT);
      c.cooldowns.edge = Math.max(0, c.cooldowns.edge - TICK_DT);

      if (c.speech && this.tick > c.speech.expiresTick) {
        c.speech = null;
      }

      c.ageAccum += TICK_DT;
      if (c.ageAccum >= SOLAR_PERIOD * 2.5 * longevity) {
        c.ageAccum = 0;
        c.age += 1;
        if (c.age >= Math.round(c.maxAge * Math.max(0.75, longevity))) {
          c.alive = false;
          this.telemetry.totalDeaths = (this.telemetry.totalDeaths || 0) + 1;

          // Intergenerational wealth inheritance (with estate tax if progressive_wealth_tax is active)
          const estate = Math.max(0, Number(c.wealth) || 0);
          if (estate >= 4) {
            const heirs = this.citizens
              .filter((h) => h.alive && h.id !== c.id && (h.parentIds?.includes(c.id) || h.lineage === c.lineage))
              .sort((a, b) => (b.parentIds?.includes(c.id) ? 1 : 0) - (a.parentIds?.includes(c.id) ? 1 : 0))
              .slice(0, 4);
            if (heirs.length > 0) {
              const keepRatio = this.society?.laws?.progressive_wealth_tax ? 0.7 : 0.9;
              const taxAmount = Math.round(estate * (1 - keepRatio) * 10) / 10;
              const share = Math.round(((estate * keepRatio) / heirs.length) * 10) / 10;
              if (this.society) {
                this.society.treasury = Math.round(((this.society.treasury || 0) + taxAmount) * 10) / 10;
              }
              for (const h of heirs) {
                h.wealth = Math.round(((h.wealth || 20) + share) * 10) / 10;
                h.inheritedWealth = Math.round(((h.inheritedWealth || 0) + share) * 10) / 10;
              }
              c.wealth = 0;
              this.logChronicle('social', 'sim.inheritance', {
                name: c.name,
                amount: String(Math.round(estate * keepRatio)),
                count: String(heirs.length),
              });
            }
          }

          this.logChronicle('birth', 'sim.death', {
            name: c.name,
            age: c.age,
            lostCount: 0,
          });
          continue;
        }
      }

      c.needs.hunger = Math.min(100, c.needs.hunger + TICK_DT * 0.36);
      c.needs.energy = Math.max(0, c.needs.energy - TICK_DT * (c.currentAction === 'rest' ? -0.45 : isStorm ? 0.5 : 0.28));
      c.needs.social = Math.max(0, c.needs.social - TICK_DT * 0.22);
      c.needs.shelter = Math.max(0, c.needs.shelter - TICK_DT * (isCold ? 0.45 : isStorm ? 0.35 : 0.12));

      const fiscalHealthDrag = 1 - Math.min(0.45, (this.society?.fiscalStress || 0) * 0.45);
      if (c.needs.hunger > 88 || (isCold && c.needs.shelter < 15)) {
        c.health = Math.max(15, (c.health ?? 90) - TICK_DT * 0.14);
        updateMood(c, { dValence: -0.004, dStress: 0.005 });
      } else if (c.health < 100 && c.needs.hunger < 55 && c.needs.shelter > 35) {
        c.health = Math.min(100, (c.health ?? 90) + TICK_DT * 0.1 * longevity * fiscalHealthDrag);
      }

      const dx = c.targetX - c.x;
      const dz = c.targetZ - c.z;
      const d = Math.hypot(dx, dz);

      // Reconsider an unreachable destination without granting its reward.
      if (d > 1.35 && this.tick - (c.baseline?.tick ?? (c.departureTick ??= this.tick)) > 160) {
        c.blockedUntil = this.tick + 64;
        c.blockedRef = c.targetRef;
        learnOutcome(this,c,true);
        c.currentAction = 'idle';
        c.targetX = c.x;
        c.targetZ = c.z;
        c.actionTimer = 0;
        c.crossing = null;
        c.departureTick = this.tick;
        continue;
      }
      if (d > 1.35) {
        const step = computeSteeredStep(this, c, TICK_DT);
        c.vx = step.vx;
        c.vz = step.vz;
        c.x = step.nx;
        c.z = step.nz;
        c.y = walkingHeight(this, c.x, c.z, step.groundY);
        if (step.stepLen > 0.01) {
          c.heading = Math.atan2(c.vx, c.vz);
          c.walkPhase += step.stepLen * 2.4;
        }
      } else {
        c.vx = 0;
        c.vz = 0;
        c.actionTimer -= TICK_DT;
        if (c.actionTimer <= 0) {
          completeTaskAction(this, c);
          learnOutcome(this, c);
          const next = chooseNextTask(this, c);
          beginAction(this, c);
          c.crossing = null;
          c.currentAction = next.action;
          c.targetX = next.x;
          c.targetZ = next.z;
          c.targetRef = next.ref;
          c.actionTimer = next.duration;
          c.planKey = next.planKey;
          c.planParams = next.planParams;
        }
      }

      if (this.tick - c.lastReflectionTick >= (90 + (i % 7) * 8) / this.worldParams.reflectionRate) {
        performReflection(this, c);
      }
    }

    // 6. Peer-to-peer conversations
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

    // 7. Births
    this.birthTimer -= TICK_DT;
    if (this.birthTimer <= 0) {
      this.birthTimer = 38 / this.worldParams.birthRate;
      const aliveList = this.citizens.filter((c) => c.alive);
      if (aliveList.length < this.popCap && this.world.stockpile.food > 55) {
        const adults = aliveList.filter((c) => c.age >= 20 && c.age <= 52);
        if (adults.length >= 2) {
          const p1 = this.rng.pick(adults);
          const p2 = adults.find((c) => c.id !== p1.id) || adults[0];
          const gen = Math.max(p1.generation, p2.generation) + 1;
          let childX = p1.x + this.rng.range(-2, 2);
          let childZ = p1.z + this.rng.range(-2, 2);
          if (isInRiver(childX, childZ, 0.8)) {
            childX = p1.x;
            childZ = p1.z;
          }
          const clamped = clampToWorld(childX, childZ, 3);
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
          if (Array.isArray(p1.memes) && p1.memes.length > 0 && this.rng.chance(0.65)) {
            const inheritedId = this.rng.pick(p1.memes);
            child.memes.push(inheritedId);
            const mObj = this.culture?.memes?.find((m) => m.id === inheritedId);
            if (mObj && !mObj.adopters.includes(child.id)) mObj.adopters.push(child.id);
          }
          updateRelationship(child, p1, 60, 80, 'kin');
          updateRelationship(child, p2, 60, 80, 'kin');
          updateRelationship(p1, child, 60, 80, 'kin');
          updateRelationship(p2, child, 60, 80, 'kin');
          this.citizens.push(child);
          this.world.stockpile.food -= 12;
          this.telemetry.totalBirths = (this.telemetry.totalBirths || 0) + 1;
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

    if (this.citizens.length > 160) {
      this.citizens = this.citizens.filter((c) => c.alive);
    }

    updateLab(this); // Include births in the next demand band.
    if (this.tick % 24 === 0) stepInquiryEngine(this);
    if (this.tick % 12 === 0) stepPerturbationTests(this);
    if (this.tick % 64 === 0) maybeEmitPetition(this);
    if (this.tick % 90 === 0) holdCivicCouncil(this);
    if (this.autonomous && this.tick % 80 === 0) maybeStartCivicEvent(this);
    if (this.tick % 16 === 0) recordTelemetrySample(this);

    this.llmPumpTimer += TICK_DT;
    if (this.llmPumpTimer >= 1.5) {
      this.llmPumpTimer = 0;
      this.llm.pump(this);
    }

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

  serialize() { return JSON.stringify(this.snapshot()); }

  snapshot() {
    return {
      version: 4,
      seed: this.seed,
      rngState: this.rng.getState(),
      wildlifeRngState: this.wildlifeRng.getState(),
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
      nextInquiryId: this.nextInquiryId,
      nextCreationId: this.nextCreationId,
      nextSpeechId: this.nextSpeechId,
      whisperCount: this.whisperCount,
      birthTimer: this.birthTimer,
      blueprintTimer: this.blueprintTimer,
      worldParams: this.worldParams,
      hiddenShocks: this.hiddenShocks,
      society: this.society,
      world: this.world,
      techState: this.techState,
      techProgress: this.techProgress,
      buildings: this.buildings,
      citizens: this.citizens,
      chronicle: this.chronicle,
      archive: this.archive,
      inquiries: this.inquiries,
      creations: this.creations,
      liveSpeechLog: this.liveSpeechLog,
      culture: this.culture,
      experiments: this.experiments,
      telemetry: this.telemetry,
    };
  }

  deserialize(rawJson) {
    const data = JSON.parse(rawJson);
    if (!data || ![1, 2, 3, 4].includes(data.version) || !Array.isArray(data.citizens) || !data.world) {
      throw new Error('Invalid save format');
    }
    this.seed = data.seed || 20261228;
    this.rng = createRng(this.seed);
    if (data.rngState != null) this.rng.setState(data.rngState);
    this.wildlifeRng = createRng(this.seed ^ 0x57494c44);
    if (data.wildlifeRngState != null) this.wildlifeRng.setState(data.wildlifeRngState);
    this.tick = Number(data.tick) || 0;
    this.simTime = Number(data.simTime) || 0;
    this.paused = Boolean(data.paused);
    this.speed = [1, 2, 5, 10, 25].includes(data.speed) ? data.speed : 1;
    this.popCap = Math.max(24, Math.min(128, Number(data.popCap) || 48));
    this.era = Math.max(1, Math.min(5, Number(data.era) || 1));
    this.nextCitizenId = Number(data.nextCitizenId) || 100;
    this.nextBuildingId = Number(data.nextBuildingId) || 50;
    this.nextTreatiseId = Number(data.nextTreatiseId) || 1;
    this.nextMonolithId = Number(data.nextMonolithId) || 1;
    this.nextChronicleId = Number(data.nextChronicleId) || 1;
    this.nextResourceId = Number(data.nextResourceId) || 1000;
    this.nextInquiryId = Number(data.nextInquiryId) || 1;
    this.nextCreationId = Number(data.nextCreationId) || 1;
    this.nextSpeechId = Number(data.nextSpeechId) || 1;
    this.whisperCount = Number(data.whisperCount) || 0;
    this.birthTimer = Number(data.birthTimer) || 22;
    this.blueprintTimer = Number(data.blueprintTimer) || 14;
    this.worldParams = createDefaultWorldParams();
    for (const key of Object.keys(this.worldParams)) {
      if (data.worldParams?.[key] != null) this.worldParams[key] = clampParam(key, data.worldParams[key]);
    }
    this.hiddenShocks = Array.isArray(data.hiddenShocks) ? data.hiddenShocks : [];
    const baseSoc = createSocietyState();
    this.society = {
      ...baseSoc,
      ...(data.society || {}),
      laws: { ...baseSoc.laws, ...(data.society?.laws || {}) },
      petitions: Array.isArray(data.society?.petitions) ? data.society.petitions : [],
      perturbationTests: Array.isArray(data.society?.perturbationTests) ? data.society.perturbationTests : [],
    };
    this.world = data.world;

    if (!Array.isArray(this.world.trafficGrid) || !Array.isArray(this.world.fertilityGrid)) {
      const grids = createSpatialGrids(this.seed);
      this.world.trafficGrid = grids.trafficGrid;
      this.world.fertilityGrid = grids.fertilityGrid;
    }
    if (!this.world.wildlife) {
      this.world.wildlife = createInitialWildlife(this.rng, this.seed);
    }
    // Saved climate already includes the current tick's wind rotation.
    if (!Number.isFinite(this.world.windAngle) || !Number.isFinite(this.world.temperature)) {
      computeClimate(this.world, this.tick, this.society?.warmingAnomaly ?? 1.32);
    }

    this.techState = data.techState || createTechState();
    this.techProgress = data.techProgress || {};
    this.buildings = data.buildings || [];
    this.citizens = (data.citizens || []).map((c) => ensureCitizenExtensions(c));
    this.chronicle = data.chronicle || [];
    this.archive = data.archive || [];
    this.inquiries = Array.isArray(data.inquiries) ? data.inquiries : [];
    this.creations = Array.isArray(data.creations) ? data.creations : [];
    this.liveSpeechLog = Array.isArray(data.liveSpeechLog) ? data.liveSpeechLog : [];
    this.culture = data.culture || createCultureState();
    this.culture.activeEvent = this.culture.activeEvent ?? null;
    this.culture.eventHistory = Array.isArray(this.culture.eventHistory) ? this.culture.eventHistory : [];
    this.experiments = Array.isArray(data.experiments) ? data.experiments : [];
    this.telemetry = data.telemetry || createTelemetryState();
    if (!this.telemetry.history || this.telemetry.history.length === 0) {
      recordTelemetrySample(this);
    }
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
