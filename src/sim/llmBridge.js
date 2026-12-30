import { getLang } from '../i18n/index.js';
import { evaluateFaction } from './awakening.js';
import { addMemory, retrieveRelevantMemories } from './citizen.js';
import { coinMeme } from './culture.js';

const STORAGE_KEY = 'agora_llm_config';

const DEFAULT_CONFIG = {
  mode: 'local', // No paid provider on startup, even with a legacy config.
  provider: 'server', // 'server' | 'byok'
  baseUrl: 'https://api.openai.com/v1',
  model: 'openai/gpt-4o-mini',
  apiKey: '',
  rateLimitPerMin: 4,
};

const PRIORITY_MAP = {
  user_chat: 100,
  anomaly_analysis: 80,
  inquiry_synthesis: 68,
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
  let config = { ...loadLlmConfig(), mode:'local' };
  const queue = [];
  const callTimestamps = [];
  let inFlight = false;
  let session = 0;
  let sentCount = 0;
  let fallbackCount = 0;
  let lastStatus = 'idle';
  let lastReason = '';

  const semanticCache = new Map();
  let cacheHits = 0;
  let skippedRoutine = 0;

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
      cacheHits,
      skippedRoutine,
      rateLimitPerMin: config.rateLimitPerMin,
      windowUsed: callTimestamps.length,
      lastStatus,
      lastReason,
    };
  }

  function applyResult(sim, job, data, fromCache = false) {
    const c = sim.citizens.find((item) => item.id === job.citizenId && item.alive);
    if (!c) return;

    if (!data || data.mode !== 'llm' || !data.result) {
      fallbackCount += 1;
      lastStatus = 'fallback';
      lastReason = data?.reason || 'local_fallback';
      notify();
      return;
    }

    if (!fromCache && job.cacheKey && job.taskType !== 'user_chat') {
      semanticCache.set(job.cacheKey, data);
      if (semanticCache.size > 48) {
        const oldestKey = semanticCache.keys().next().value;
        semanticCache.delete(oldestKey);
      }
    }

    const r = data.result;
    lastStatus = 'ok';
    lastReason = fromCache ? 'cache' : (data.provider || 'llm');

    if (typeof r.suspicionDelta === 'number' && Number.isFinite(r.suspicionDelta) && (sim.worldParams?.simulationVeil ?? 90) < 95) {
      const clamped = Math.max(-15, Math.min(20, r.suspicionDelta));
      c.epistemic.simulationSuspicion = Math.max(0, Math.min(99.9, Math.round((c.epistemic.simulationSuspicion + clamped) * 10) / 10));
      evaluateFaction(c);
    }

    const customInq = job.context?.inquiryId
      ? (sim.inquiries || []).find((q) => q.id === job.context.inquiryId && q.isCustom)
      : null;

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
      sim.recordSpeech?.(c, { ...c.reflection, kind: 'thought' });
    }

    if (typeof r.coinedTerm === 'string' && r.coinedTerm.trim() && typeof r.coinedMeaning === 'string' && r.coinedMeaning.trim()) {
      coinMeme(sim, c, 'llm', {
        name: r.coinedTerm.trim(),
        meaning: r.coinedMeaning.trim(),
      });
    }

    if (typeof r.speech === 'string' && r.speech.trim()) {
      const text = r.speech.trim().slice(0, 380);
      if (customInq) {
        if (!Array.isArray(customInq.debates)) customInq.debates = [];
        customInq.debates.push({
          citizenId: c.id,
          name: c.name,
          givenName: c.givenName,
          vocation: c.vocation,
          stance: job.context?.stance || 'synthesis',
          key: null,
          params: {},
          rawText: text,
          year: sim.world.year,
          day: sim.world.day,
        });
        if (customInq.debates.length > 10) customInq.debates.shift();
      }
      c.speech = {
        key: null,
        params: {},
        rawText: text,
        direct: job.taskType === 'user_chat',
        kind: job.taskType === 'plaza_debate' ? 'debate' : job.taskType === 'anomaly_analysis' ? 'anomaly' : 'social',
        custom: Boolean(customInq),
        expiresTick: sim.tick + 20,
      };
      sim.recordSpeech?.(c, c.speech);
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

    if (customInq) {
      const summary = (typeof r.treatiseBody === 'string' && r.treatiseBody.trim())
        || (typeof r.digest?.claim === 'string' && r.digest.claim.trim())
        || (typeof r.thought === 'string' && r.thought.trim());
      if (summary) {
        customInq.solutionSummary = summary.slice(0, 320);
      }
    }

    if (typeof r.treatiseTitle === 'string' && r.treatiseTitle.trim() && typeof r.treatiseBody === 'string' && r.treatiseBody.trim()) {
      const digest = r.digest && typeof r.digest === 'object' && r.digest.claim
        ? r.digest
        : {
            claim: r.treatiseTitle.trim().slice(0, 140),
            evidence: r.treatiseBody.trim().slice(0, 140),
            limits: '',
            year: sim.world.year,
            author: c.name,
          };
      sim.archive.unshift({
        id: `trt_${sim.nextTreatiseId++}`,
        authorId: c.id,
        authorName: c.name,
        faction: c.epistemic.faction,
        year: sim.world.year,
        day: sim.world.day,
        tick: sim.tick,
        kind: 'llm',
        domain: job.context?.domain || null,
        citations: sim.archive.slice(0, 2).map((tr) => tr.id),
        citedByCount: 0,
        digest,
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

  function buildRegimeBucket(soc) {
    const gdpB = (soc.gdp ?? 100) < 90 ? 'low' : (soc.gdp ?? 100) > 125 ? 'high' : 'mid';
    const polB = (soc.polarization ?? 34) > 55 ? 'pol' : 'calm';
    const co2B = (soc.co2Ppm ?? 425) > 450 ? 'hot' : 'base';
    return `${gdpB}-${polB}-${co2B}`;
  }

  async function pump(sim) {
    if (inFlight || config.mode !== 'llm' || queue.length === 0) return;
    pruneWindow();

    queue.sort((a, b) => b.priority - a.priority);
    const job = queue.shift();
    const soc = sim.society || {};

    if (job.taskType !== 'user_chat') {
      const lang = getLang();
      const regime = buildRegimeBucket(soc);
      job.cacheKey = `${job.taskType}:${job.context?.inquiryId || job.context?.anomalyType || 'gen'}:${job.context?.stance || 'any'}:${regime}:${lang}`;
    }

    // Check semantic cache for non-personal syntheses/debates
    if (job.cacheKey && job.taskType !== 'user_chat' && semanticCache.has(job.cacheKey)) {
      cacheHits += 1;
      applyResult(sim, job, semanticCache.get(job.cacheKey), true);
      return;
    }

    if (callTimestamps.length >= config.rateLimitPerMin) {
      queue.unshift(job);
      return;
    }

    inFlight = true;
    const started = session;
    callTimestamps.push(Date.now());
    sentCount += 1;
    notify();

    try {
      const targetDomain = job.context?.domain || null;
      const generationalDigests = (sim.archive || [])
        .filter((tr) => tr.digest && (!targetDomain || !tr.domain || tr.domain === targetDomain))
        .sort((a, b) => (b.citedByCount || 0) - (a.citedByCount || 0))
        .slice(0, 3)
        .map((tr) => tr.digest);

      const payload = {
        lang: getLang(),
        taskType: job.taskType,
        era: sim.era,
        realismVeil: sim.worldParams?.simulationVeil ?? 90,
        customPrompt: job.context?.customPrompt || undefined,
        customTitle: job.context?.customTitle || undefined,
        world: {
          year: sim.world.year,
          gdp: Math.round(soc.gdp ?? 100),
          gini: soc.gini ?? 0.34,
          inflation: soc.inflation ?? 2.8,
          co2Ppm: Math.round(soc.co2Ppm ?? 425),
          polarization: Math.round(soc.polarization ?? 34),
          openInquiries: (sim.inquiries || [])
            .filter((q) => q.status === 'open')
            .slice(0, 3)
            .map((q) => ({ id: q.isCustom ? q.customTitle : q.catalogId, domain: q.domain })),
        },
        generationalDigests,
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
      if (started === session) applyResult(sim, job, data, false);
    } catch {
      if (started !== session) return;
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

    // Inflection-point routing: restrict automatic LLM calls strictly to major events
    const isHighSignalAnomaly = taskType === 'anomaly_analysis'
      && ['statistical_changepoint', 'perturbation_response', 'experiment_replication'].includes(context?.anomalyType);
    const isEligible = taskType === 'user_chat'
      || taskType === 'inquiry_synthesis'
      || isHighSignalAnomaly
      || Boolean(context?.highUrgency)
      || (citizen.evolutionLevel || 1) >= 4;
    if (!isEligible) {
      skippedRoutine += 1;
      return false;
    }

    const priority = PRIORITY_MAP[taskType] || 30;
    if (queue.length >= 8 && priority < 80) return false;

    const queryTags = taskType === 'anomaly_analysis' ? ['anomaly', 'experiment'] : ['social', 'discovery'];
    const relevant = retrieveRelevantMemories(citizen, citizen.lastReflectionTick || 0, queryTags, 3);
    const lang = getLang();
    const regime = buildRegimeBucket(context?.societySnapshot || {});
    const cacheKey = taskType !== 'user_chat'
      ? `${taskType}:${context?.inquiryId || context?.anomalyType || 'gen'}:${context?.stance || 'any'}:${regime}:${lang}`
      : null;

    queue.push({
      taskType,
      priority,
      cacheKey,
      citizenId: citizen.id,
      citizenSnapshot: {
        name: citizen.name,
        age: Math.floor(citizen.age),
        generation: citizen.generation,
        vocation: citizen.vocation,
        ambition: citizen.ambition || 'master_craft',
        iq: citizen.iq || 140,
        evolutionLevel: citizen.evolutionLevel || 1,
        wealth: Math.round(citizen.wealth || 40),
        employed: citizen.employed !== false,
        ideology: citizen.ideology || 'social_democrat',
        dissent: Math.round(citizen.dissent || 0),
        faction: citizen.epistemic.faction,
        suspicion: Math.round(citizen.epistemic.simulationSuspicion),
        anomalyCount: citizen.epistemic.anomalyCount,
        worldUnderstanding: Math.round(citizen.epistemic.worldUnderstanding),
        recentMemories: relevant.map((m) => m.rawText || m.key || ''),
      },
      context,
      userMessage: userMessage ? String(userMessage).slice(0, 500) : null,
    });
    notify();
    return true;
  }

  return {
    clearQueue() { session++; queue.length = 0; semanticCache.clear(); },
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
