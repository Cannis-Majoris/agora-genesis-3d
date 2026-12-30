const MAX_BODY_BYTES = 24 * 1024;
const SERVER_RATE_LIMIT_PER_MIN = 20;
const serverRequestTimes = [];

const ALLOWED_TASKS = new Set([
  'user_chat',
  'anomaly_analysis',
  'plaza_debate',
  'invention',
  'reflection',
  'inquiry_synthesis',
]);
const ALLOWED_ACTIONS = new Set([
  'idle',
  'forage',
  'farm',
  'gather_wood',
  'gather_stone',
  'gather_ore',
  'haul_material',
  'build',
  'rest',
  'eat',
  'converse',
  'teach',
  'research',
  'archive_write',
  'debate_plaza',
  'explore_edge',
  'experiment_measure',
  'inspect_monolith',
  'warm_by_fire',
  'run_experiment',
  'mentor_youth',
  'stargaze',
  'work_research',
  'work_finance',
  'work_medical',
  'work_journalism',
  'work_law',
  'found_startup',
  'protest_plaza',
  'draft_bill',
  'statistical_audit',
  'raise_inquiry',
  'solve_inquiry',
  'self_learn',
]);

function checkServerRateLimit() {
  const cutoff = Date.now() - 60000;
  while (serverRequestTimes.length > 0 && serverRequestTimes[0] < cutoff) {
    serverRequestTimes.shift();
  }
  if (serverRequestTimes.length >= SERVER_RATE_LIMIT_PER_MIN) {
    return false;
  }
  serverRequestTimes.push(Date.now());
  return true;
}

function getHeader(req, name) {
  if (!req || !req.headers) return null;
  const target = name.toLowerCase();
  if (typeof req.headers.get === 'function') {
    const val = req.headers.get(target);
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  }
  for (const [k, v] of Object.entries(req.headers)) {
    if (k.toLowerCase() === target) {
      if (Array.isArray(v) && v.length > 0) return String(v[0]).trim() || null;
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
  }
  return null;
}

function isBlockedHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    return true;
  }
  if (host === '::1' || host === '::' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

function validateSafeHttpsBaseUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (isBlockedHostname(parsed.hostname)) return null;
    return parsed.href.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    const serialized = JSON.stringify(req.body);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
      const err = new Error('body_too_large');
      err.status = 413;
      throw err;
    }
    return req.body;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
      const err = new Error('body_too_large');
      err.status = 413;
      throw err;
    }
    return JSON.parse(req.body);
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      const err = new Error('body_too_large');
      err.status = 413;
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function sanitizeText(val, maxLen) {
  if (typeof val !== 'string') return null;
  const cleaned = val.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : null;
}

function stripJsonFences(text) {
  const trimmed = String(text || '').trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export function validateLlmOutput(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const out = {};
  if (typeof parsed.action === 'string' && ALLOWED_ACTIONS.has(parsed.action)) {
    out.action = parsed.action;
  }
  const speech = sanitizeText(parsed.speech, 420);
  if (speech) out.speech = speech;
  const thought = sanitizeText(parsed.thought, 360);
  if (thought) out.thought = thought;
  const beliefDelta = sanitizeText(parsed.beliefDelta, 220);
  if (beliefDelta) out.beliefDelta = beliefDelta;
  if (typeof parsed.suspicionDelta === 'number' && Number.isFinite(parsed.suspicionDelta)) {
    out.suspicionDelta = Math.max(-15, Math.min(20, Math.round(parsed.suspicionDelta * 10) / 10));
  }
  const treatiseTitle = sanitizeText(parsed.treatiseTitle, 140);
  const treatiseBody = sanitizeText(parsed.treatiseBody, 900);
  if (treatiseTitle && treatiseBody) {
    out.treatiseTitle = treatiseTitle;
    out.treatiseBody = treatiseBody;
  }
  const coinedTerm = sanitizeText(parsed.coinedTerm, 80);
  const coinedMeaning = sanitizeText(parsed.coinedMeaning, 180);
  if (coinedTerm && coinedMeaning) {
    out.coinedTerm = coinedTerm;
    out.coinedMeaning = coinedMeaning;
  }
  if (parsed.digest && typeof parsed.digest === 'object' && !Array.isArray(parsed.digest)) {
    const claim = sanitizeText(parsed.digest.claim, 200);
    const evidence = sanitizeText(parsed.digest.evidence, 180);
    const limits = sanitizeText(parsed.digest.limits, 160);
    const author = sanitizeText(parsed.digest.author, 80);
    const year = Number.isFinite(Number(parsed.digest.year)) ? Math.round(Number(parsed.digest.year)) : null;
    if (claim) {
      out.digest = {
        claim,
        evidence: evidence || '',
        limits: limits || '',
        year: year || 2026,
        author: author || '',
      };
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(payload));
}

export function resolveProvider(req, payload) {
  // 1. Optional user-supplied BYOK (HTTPS + SSRF validated)
  if (payload?.byok && typeof payload.byok === 'object') {
    const safeUrl = validateSafeHttpsBaseUrl(payload.byok.baseUrl);
    if (!safeUrl) return { error: 'invalid_byok_url' };
    const candidateKey = sanitizeText(payload.byok.apiKey, 260);
    if (candidateKey) {
      return {
        apiKey: candidateKey,
        baseUrl: safeUrl,
        model: sanitizeText(payload.byok.model, 100) || 'gpt-4o-mini',
        providerLabel: 'byok',
      };
    }
  }

  // 2. Explicit Vercel AI Gateway API key
  if (process.env.AI_GATEWAY_API_KEY) {
    return {
      apiKey: process.env.AI_GATEWAY_API_KEY,
      baseUrl: validateSafeHttpsBaseUrl(process.env.LLM_BASE_URL || 'https://ai-gateway.vercel.sh/v1')
        || 'https://ai-gateway.vercel.sh/v1',
      model: sanitizeText(process.env.LLM_MODEL, 100) || 'openai/gpt-4o-mini',
      providerLabel: 'vercel-ai-gateway',
    };
  }

  // 3. Generic OpenAI-compatible env var key
  if (process.env.LLM_API_KEY) {
    const baseUrl = validateSafeHttpsBaseUrl(process.env.LLM_BASE_URL || 'https://api.openai.com/v1');
    if (!baseUrl) return { fallbackReason: 'invalid_server_base_url' };
    return {
      apiKey: process.env.LLM_API_KEY,
      baseUrl,
      model: sanitizeText(process.env.LLM_MODEL, 100) || 'gpt-4o-mini',
      providerLabel: 'env-llm',
    };
  }

  // 4. Automatic Vercel AI Gateway OIDC token (per-request header on Vercel Functions, env locally)
  const oidcToken = getHeader(req, 'x-vercel-oidc-token') || sanitizeText(process.env.VERCEL_OIDC_TOKEN, 4096);
  if (oidcToken) {
    return {
      apiKey: oidcToken,
      baseUrl: validateSafeHttpsBaseUrl(process.env.LLM_BASE_URL || 'https://ai-gateway.vercel.sh/v1')
        || 'https://ai-gateway.vercel.sh/v1',
      model: sanitizeText(process.env.LLM_MODEL, 100) || 'openai/gpt-4o-mini',
      providerLabel: 'vercel-ai-gateway-oidc',
    };
  }

  return { fallbackReason: 'no_api_key_configured' };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
  }

  let payload;
  try {
    payload = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, err?.status || 400, {
      ok: false,
      error: err?.message === 'body_too_large' ? 'body_too_large' : 'invalid_json',
    });
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return sendJson(res, 400, { ok: false, error: 'invalid_payload' });
  }

  const lang = payload.lang === 'en' ? 'en' : payload.lang === 'fr' ? 'fr' : null;
  if (!lang) {
    return sendJson(res, 400, { ok: false, error: 'invalid_lang' });
  }

  const taskType = typeof payload.taskType === 'string' && ALLOWED_TASKS.has(payload.taskType)
    ? payload.taskType
    : null;
  if (!taskType) {
    return sendJson(res, 400, { ok: false, error: 'invalid_task_type' });
  }

  const citizen = payload.citizen;
  if (!citizen || typeof citizen !== 'object' || typeof citizen.name !== 'string' || !citizen.name.trim()) {
    return sendJson(res, 400, { ok: false, error: 'invalid_citizen' });
  }

  const userMessage = payload.userMessage !== undefined
    ? sanitizeText(payload.userMessage, 500)
    : null;
  if (payload.userMessage !== undefined && payload.userMessage !== null && userMessage === null) {
    return sendJson(res, 400, { ok: false, error: 'invalid_user_message' });
  }

  const resolved = resolveProvider(req, payload);
  if (resolved.error) {
    return sendJson(res, 400, { ok: false, error: resolved.error });
  }
  // The host may inject gateway credentials without an operator opting in.
  if (!resolved.apiKey || process.env.VITE_ALLOW_EXTERNAL_AI !== '1') {
    return sendJson(res, 200, {
      ok: true,
      mode: 'fallback',
      reason: resolved.apiKey ? 'external_ai_disabled' : resolved.fallbackReason || 'no_api_key_configured',
      provider: 'local',
      result: null,
    });
  }

  if (!checkServerRateLimit()) {
    return sendJson(res, 200, {
      ok: true,
      mode: 'fallback',
      reason: 'server_rate_limited',
      provider: 'local',
      result: null,
    });
  }

  const { apiKey, baseUrl, model, providerLabel } = resolved;

  const realismVeil = payload.realismVeil !== undefined
    ? Math.max(0, Math.min(100, Number(payload.realismVeil) || 0))
    : 90;
  const customPrompt = sanitizeText(payload.customPrompt, 400);
  const customTitle = sanitizeText(payload.customTitle, 100);

  const systemPrompt = lang === 'fr'
    ? [
        'Tu es un citoyen doté d’un libre arbitre total, d’une intelligence évolutive élevée et actif 24h/24 dans une métropole contemporaine réelle (Agora Genesis, 2026+).',
        realismVeil >= 60
          ? 'Tu vis ta VRAIE vie réelle : ne mentionne jamais de simulation, de créateur ni d’Observateur. Traite chaque sujet d’actualité, de science ou de société comme un véritable enjeu de ton quotidien.'
          : 'Ne mentionne la simulation ou un Observateur que si suspicion >= 30 ou anomalies >= 1.',
        customPrompt
          ? `Travaille concrètement sur le sujet actuel : "${customPrompt}". Débats-en, propose des pistes réalistes et une synthèse structurée.`
          : 'Tu peux soulever et résoudre des questions philosophiques, psychologiques, scientifiques et morales, débattre et créer des théories/protocoles/chartes.',
        'Réponds uniquement en JSON valide. Champs autorisés: speech, thought, beliefDelta, suspicionDelta (-15..20), action, treatiseTitle, treatiseBody, coinedTerm, coinedMeaning, digest ({claim,evidence,limits,year,author}).',
      ].join(' ')
    : [
        'You are a fully free-willed, evolving, highly intelligent citizen active 24/7 inside a real contemporary metropolis (Agora Genesis, 2026+).',
        realismVeil >= 60
          ? 'You live your GENUINE real life: never mention a simulation, creator, or Observer. Treat every news item, research topic, or civic issue as completely real.'
          : 'Only question simulation/Observer origins if suspicion >= 30 or anomalyCount >= 1.',
        customPrompt
          ? `Work concretely on the active topic: "${customPrompt}". Debate it, propose realistic solutions, and offer a concise synthesis.`
          : 'You may raise and solve philosophical, psychological, scientific, and moral questions, debate, and create theories/protocols/charters.',
        'Return valid JSON only. Allowed keys: speech, thought, beliefDelta, suspicionDelta (-15..20), action, treatiseTitle, treatiseBody, coinedTerm, coinedMeaning, digest ({claim,evidence,limits,year,author}).',
      ].join(' ');

  const worldCtx = payload.world && typeof payload.world === 'object' ? payload.world : {};
  const rawDigests = Array.isArray(payload.generationalDigests) ? payload.generationalDigests : [];
  const generationalDigests = rawDigests
    .slice(0, 3)
    .map((d) => ({
      claim: sanitizeText(d?.claim, 180),
      evidence: sanitizeText(d?.evidence, 140) || '',
      limits: sanitizeText(d?.limits, 120) || '',
      year: Number(d?.year) || 2026,
      author: sanitizeText(d?.author, 60) || '',
    }))
    .filter((d) => d.claim);

  const userPrompt = JSON.stringify({
    taskType,
    era: Number(payload.era) || 1,
    customTitle: customTitle || undefined,
    customPrompt: customPrompt || undefined,
    world: {
      year: Number(worldCtx.year) || 2026,
      gdp: Number(worldCtx.gdp) || 100,
      gini: Number(worldCtx.gini) || 0.34,
      inflation: Number(worldCtx.inflation) || 2.8,
      co2Ppm: Number(worldCtx.co2Ppm) || 425,
      polarization: Number(worldCtx.polarization) || 34,
      openInquiries: Array.isArray(worldCtx.openInquiries)
        ? worldCtx.openInquiries.slice(0, 3).map((q) => ({
            id: sanitizeText(q?.id, 60),
            domain: sanitizeText(q?.domain, 20),
          })).filter((q) => q.id)
        : [],
    },
    generationalDigests,
    citizen: {
      name: sanitizeText(citizen.name, 80),
      age: Number(citizen.age) || 30,
      generation: Number(citizen.generation) || 1,
      vocation: sanitizeText(citizen.vocation, 40) || 'ai_researcher',
      ambition: sanitizeText(citizen.ambition, 40) || 'decode_reality',
      iq: Number(citizen.iq) || 140,
      evolutionLevel: Number(citizen.evolutionLevel) || 1,
      wealth: Number(citizen.wealth) || 50,
      ideology: sanitizeText(citizen.ideology, 40) || 'social_democrat',
      dissent: Number(citizen.dissent) || 0,
      faction: sanitizeText(citizen.faction, 40) || 'none',
      suspicion: Number(citizen.suspicion) || 0,
      anomalyCount: Number(citizen.anomalyCount) || 0,
      worldUnderstanding: Number(citizen.worldUnderstanding) || 0,
      recentMemories: Array.isArray(citizen.recentMemories)
        ? citizen.recentMemories.slice(0, 3).map((m) => sanitizeText(m, 140)).filter(Boolean)
        : [],
    },
    userMessage,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const endpoint = `${baseUrl}/chat/completions`;
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.65,
        max_tokens: 380,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!upstream.ok) {
      return sendJson(res, 200, {
        ok: true,
        mode: 'fallback',
        reason: `upstream_http_${upstream.status}`,
        provider: 'local',
        result: null,
      });
    }

    const json = await upstream.json();
    const content = json?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      return sendJson(res, 200, {
        ok: true,
        mode: 'fallback',
        reason: 'empty_upstream_content',
        provider: 'local',
        result: null,
      });
    }

    let parsedOutput;
    try {
      parsedOutput = JSON.parse(stripJsonFences(content));
    } catch {
      return sendJson(res, 200, {
        ok: true,
        mode: 'fallback',
        reason: 'invalid_llm_json',
        provider: 'local',
        result: null,
      });
    }

    const validated = validateLlmOutput(parsedOutput);
    if (!validated) {
      return sendJson(res, 200, {
        ok: true,
        mode: 'fallback',
        reason: 'schema_validation_failed',
        provider: 'local',
        result: null,
      });
    }

    return sendJson(res, 200, {
      ok: true,
      mode: 'llm',
      reason: 'ok',
      provider: providerLabel,
      result: validated,
    });
  } catch (err) {
    return sendJson(res, 200, {
      ok: true,
      mode: 'fallback',
      reason: err?.name === 'AbortError' ? 'upstream_timeout' : 'upstream_error',
      provider: 'local',
      result: null,
    });
  } finally {
    clearTimeout(timer);
  }
}
