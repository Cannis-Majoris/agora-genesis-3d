import { getLang } from '../i18n/index.js';
import { evaluateFaction } from './awakening.js';
import { addMemory, retrieveRelevantMemories } from './citizen.js';
import { coinMeme } from './culture.js';

const STORAGE_KEY = 'agora_llm_config';

const DEFAULT_CONFIG = {
  mode: 'llm', // 'local' | 'llm' (automatic Vercel AI Gateway OIDC with silent local fallback)
  provider: 'server', // 'server' | 'byok'
  baseUrl: 'https://api.openai.com/v1',
  model: 'openai/gpt-4o-mini',
  apiKey: '',
  rateLimitPerMin: 4,
};

const PRIORITY_MAP = {
  user_chat: 100,
  anomaly_analysis: 80,
  plaza_debate: 60,
  invention: 55,
  reflection: 35,
};

export function loadLlmConfig() {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_CONFIG };
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      mode: parsed.mode === 'llm' ? 'llm' : 'local',
      provider: parsed.provider === 'byok' ? 'byok' : 'server',
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl ? parsed.baseUrl : DEFAULT_CONFIG.baseUrl,
      model: typeof parsed.model === 'string' && parsed.model ? parsed.model : DEFAULT_CONFIG.model,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      rateLimitPerMin: Math.max(1, Math.min(12, Number(parsed.rateLimitPerMin) || 4)),
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveLlmConfig(cfg) {
  const safe = {
    mode: cfg.mode === 'llm' ? 'llm' : 'local',
    provider: cfg.provider === 'byok' ? 'byok' : 'server',
    baseUrl: typeof cfg.baseUrl === 'string' ? cfg.baseUrl.trim() : DEFAULT_CONFIG.baseUrl,
    model: typeof cfg.model === 'string' ? cfg.model.trim() : DEFAULT_CONFIG.model,
    apiKey: typeof cfg.apiKey === 'string' ? cfg.apiKey.trim() : '',
    rateLimitPerMin: Math.max(1, Math.min(12, Number(cfg.rateLimitPerMin) || 4)),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(safe));
    }
  } catch {
    // Ignore storage issues
  }
  return safe;
}

export function createLlmBridge(onUpdate) {
  let config = loadLlmConfig();
  const queue = [];
  const callTimestamps = [];
  let inFlight = false;
  let sentCount = 0;
  let fallbackCount = 0;
  let lastStatus = 'idle';
  let lastReason = '';

  const pruneWindow = () => {
    const cutoff = Date.now() - 60000;
    while (callTimestamps.length > 0 && callTimestamps[0] < cutoff) {
      callTimestamps.shift();
    }
  };

  const notify = () => {
    if (typeof onUpdate === 'function') onUpdate(getStats());
  };

  function getStats() {
    pruneWindow();
    return {
      mode: config.mode,
      provider: config.provider,
      queued: queue.length,
      sent: sentCount,
      fallbacks: fallbackCount,
      rateLimitPerMin: config.rateLimitPerMin,
      windowUsed: callTimestamps.length,
      lastStatus,
      lastReason,
    };
  }

  function applyResult(sim, job, data) {
    const c = sim.citizens.find((item) => item.id === job.citizenId && item.alive);
    if (!c) return;

    if (!data || data.mode !== 'llm' || !data.result) {
      fallbackCount += 1;
      lastStatus = 'fallback';
      lastReason = data?.reason || 'local_fallback';
      notify();
      return;
    }

    const r = data.result;
    lastStatus = 'ok';
    lastReason = data.provider || 'llm';

    if (typeof r.suspicionDelta === 'number' && Number.isFinite(r.suspicionDelta)) {
      const clamped = Math.max(-15, Math.min(20, r.suspicionDelta));
      c.epistemic.simulationSuspicion = Math.max(0, Math.min(99.9, Math.round((c.epistemic.simulationSuspicion + clamped) * 10) / 10));
      evaluateFaction(c);
    }

    if (typeof r.beliefDelta === 'string' && r.beliefDelta.trim()) {
      c.coreBeliefRaw = r.beliefDelta.trim().slice(0, 220);
    }

    if (typeof r.thought === 'string' && r.thought.trim()) {
      c.reflection = {
        tick: sim.tick,
        year: sim.world.year,
        day: sim.world.day,
        key: 'sim.reflectionCurious',
        params: {},
        rawText: r.thought.trim().slice(0, 320),
      };
    }

    if (typeof r.coinedTerm === 'string' && r.coinedTerm.trim() && typeof r.coinedMeaning === 'string' && r.coinedMeaning.trim()) {
      coinMeme(sim, c, 'llm', {
        name: r.coinedTerm.trim(),
        meaning: r.coinedMeaning.trim(),
      });
    }

    if (typeof r.speech === 'string' && r.speech.trim()) {
      const text = r.speech.trim().slice(0, 380);
      c.speech = {
        key: null,
        params: {},
        rawText: text,
        kind: job.taskType === 'plaza_debate' ? 'debate' : job.taskType === 'anomaly_analysis' ? 'anomaly' : 'social',
        expiresTick: sim.tick + 20,
      };
      addMemory(c, {
        tick: sim.tick,
        year: sim.world.year,
        day: sim.world.day,
        type: job.taskType === 'anomaly_analysis' ? 'anomaly' : 'social',
        importance: 0.85,
        tags: ['llm', job.taskType],
        key: null,
        params: {},
        rawText: text,
      });
      if (job.taskType === 'user_chat') {
        c.directChatLog.push({
          role: 'citizen',
          source: 'llm',
          text,
          year: sim.world.year,
          day: sim.world.day,
        });
      } else {
        sim.logChronicle(
          job.taskType === 'plaza_debate' ? 'debate' : job.taskType === 'anomaly_analysis' ? 'anomaly' : 'social',
          null,
          {},
          null,
          {},
          `${c.name}: ${text}`
        );
      }
    }

    if (typeof r.treatiseTitle === 'string' && r.treatiseTitle.trim() && typeof r.treatiseBody === 'string' && r.treatiseBody.trim()) {
      sim.archive.unshift({
        id: `trt_${sim.nextTreatiseId++}`,
        authorId: c.id,
        authorName: c.name,
        faction: c.epistemic.faction,
        year: sim.world.year,
        day: sim.world.day,
        tick: sim.tick,
        kind: 'llm',
        citations: sim.archive.slice(0, 2).map((tr) => tr.id),
        citedByCount: 0,
        titleKey: null,
        bodyKey: null,
        params: {},
        rawTitle: r.treatiseTitle.trim().slice(0, 140),
        rawBody: r.treatiseBody.trim().slice(0, 900),
      });
      if (sim.archive.length > 60) sim.archive.length = 60;
      c.treatisesAuthored = (c.treatisesAuthored || 0) + 1;
    }

    sim.emitChange('llm');
    notify();
  }

  async function pump(sim) {
    if (inFlight || config.mode !== 'llm' || queue.length === 0) return;
    pruneWindow();
    if (callTimestamps.length >= config.rateLimitPerMin) return;

    queue.sort((a, b) => b.priority - a.priority);
    const job = queue.shift();
    inFlight = true;
    callTimestamps.push(Date.now());
    sentCount += 1;
    notify();

    try {
      const payload = {
        lang: getLang(),
        taskType: job.taskType,
        era: sim.era,
        world: {
          season: sim.world.season || 'spring',
          temperature: Math.round(sim.world.temperature ?? 16),
          weather: sim.world.weather || 'clear',
          activeDecree: sim.culture?.activeDecree?.id || null,
        },
        citizen: job.citizenSnapshot,
        context: job.context,
        userMessage: job.userMessage || undefined,
      };
      if (config.provider === 'byok' && config.apiKey) {
        payload.byok = {
          baseUrl: config.baseUrl,
          model: config.model,
          apiKey: config.apiKey,
        };
      }

      const res = await fetch('/api/think', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      applyResult(sim, job, data);
    } catch {
      fallbackCount += 1;
      lastStatus = 'fallback';
      lastReason = 'network_error';
      notify();
    } finally {
      inFlight = false;
    }
  }

  function enqueue(taskType, citizen, context = {}, userMessage = null) {
    if (config.mode !== 'llm') return false;
    const priority = PRIORITY_MAP[taskType] || 30;
    if (queue.length >= 8 && priority < 80) return false;

    const queryTags = taskType === 'anomaly_analysis' ? ['anomaly', 'experiment'] : ['social', 'discovery'];
    const relevant = retrieveRelevantMemories(citizen, citizen.lastReflectionTick || 0, queryTags, 4);

    queue.push({
      taskType,
      priority,
      citizenId: citizen.id,
      citizenSnapshot: {
        name: citizen.name,
        age: Math.floor(citizen.age),
        generation: citizen.generation,
        vocation: citizen.vocation,
        ambition: citizen.ambition || 'master_craft',
        faction: citizen.epistemic.faction,
        suspicion: Math.round(citizen.epistemic.simulationSuspicion),
        anomalyCount: citizen.epistemic.anomalyCount,
        worldUnderstanding: Math.round(citizen.epistemic.worldUnderstanding),
        mood: citizen.mood || { valence: 0.2, arousal: 0.4, stress: 0.1, awe: 0 },
        recentMemories: relevant.map((m) => m.rawText || m.key || ''),
        traits: {
          curiosity: Math.round(citizen.traits.curiosity * 100),
          skepticism: Math.round(citizen.traits.skepticism * 100),
          creativity: Math.round(citizen.traits.creativity * 100),
        },
      },
      context,
      userMessage: userMessage ? String(userMessage).slice(0, 500) : null,
    });
    notify();
    return true;
  }

  return {
    getConfig: () => ({ ...config }),
    setConfig: (next) => {
      config = saveLlmConfig(next);
      if (config.mode === 'local') {
        lastStatus = 'idle';
        lastReason = '';
      }
      notify();
    },
    getStats,
    enqueue,
    pump,
  };
}
