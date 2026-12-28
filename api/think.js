const MAX_BODY_BYTES = 24 * 1024;
const ALLOWED_TASKS = new Set([
  'user_chat',
  'anomaly_analysis',
  'plaza_debate',
  'invention',
  'reflection',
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
]);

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

function validateLlmOutput(parsed) {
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
  return Object.keys(out).length > 0 ? out : null;
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(payload));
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

  // Resolve credentials: optional user BYOK (validated) -> server env vars
  let apiKey = null;
  let baseUrl = null;
  let model = null;
  let providerLabel = 'local';

  if (payload.byok && typeof payload.byok === 'object') {
    const safeUrl = validateSafeHttpsBaseUrl(payload.byok.baseUrl);
    if (!safeUrl) {
      return sendJson(res, 400, { ok: false, error: 'invalid_byok_url' });
    }
    const candidateKey = sanitizeText(payload.byok.apiKey, 260);
    if (candidateKey) {
      apiKey = candidateKey;
      baseUrl = safeUrl;
      model = sanitizeText(payload.byok.model, 100) || 'gpt-4o-mini';
      providerLabel = 'byok';
    }
  }

  if (!apiKey) {
    if (process.env.AI_GATEWAY_API_KEY) {
      apiKey = process.env.AI_GATEWAY_API_KEY;
      baseUrl = validateSafeHttpsBaseUrl(process.env.LLM_BASE_URL || 'https://ai-gateway.vercel.sh/v1')
        || 'https://ai-gateway.vercel.sh/v1';
      model = sanitizeText(process.env.LLM_MODEL, 100) || 'openai/gpt-4o-mini';
      providerLabel = 'vercel-ai-gateway';
    } else if (process.env.LLM_API_KEY) {
      apiKey = process.env.LLM_API_KEY;
      baseUrl = validateSafeHttpsBaseUrl(process.env.LLM_BASE_URL || 'https://api.openai.com/v1');
      if (!baseUrl) {
        return sendJson(res, 200, {
          ok: true,
          mode: 'fallback',
          reason: 'invalid_server_base_url',
          provider: 'local',
          result: null,
        });
      }
      model = sanitizeText(process.env.LLM_MODEL, 100) || 'gpt-4o-mini';
      providerLabel = 'env-llm';
    }
  }

  if (!apiKey) {
    return sendJson(res, 200, {
      ok: true,
      mode: 'fallback',
      reason: 'no_api_key_configured',
      provider: 'local',
      result: null,
    });
  }

  const systemPrompt = lang === 'fr'
    ? [
        'Tu es le module cognitif explicite d’un citoyen dans une simulation 3D de civilisation émergente (Agora Genesis).',
        'Tu ne prétends pas avoir de conscience réelle. Tu réponds uniquement en JSON valide.',
        'Champs autorisés: speech (string), thought (string), beliefDelta (string), suspicionDelta (number entre -15 et 20), action (string optionnelle), treatiseTitle (string optionnelle), treatiseBody (string optionnelle).',
        'Ne mentionne la simulation ou un Observateur que si suspicion >= 30 ou anomalies >= 1.',
      ].join(' ')
    : [
        'You are the explicit cognitive module of a citizen inside an emergent 3D civilization simulator (Agora Genesis).',
        'Do not claim real consciousness. Return valid JSON only.',
        'Allowed keys: speech (string), thought (string), beliefDelta (string), suspicionDelta (number between -15 and 20), action (optional string), treatiseTitle (optional string), treatiseBody (optional string).',
        'Only question simulation/Observer origins if suspicion >= 30 or anomalyCount >= 1.',
      ].join(' ');

  const userPrompt = JSON.stringify({
    taskType,
    era: Number(payload.era) || 1,
    citizen: {
      name: sanitizeText(citizen.name, 80),
      age: Number(citizen.age) || 25,
      generation: Number(citizen.generation) || 1,
      vocation: sanitizeText(citizen.vocation, 40) || 'forager',
      faction: sanitizeText(citizen.faction, 40) || 'none',
      suspicion: Number(citizen.suspicion) || 0,
      anomalyCount: Number(citizen.anomalyCount) || 0,
      worldUnderstanding: Number(citizen.worldUnderstanding) || 0,
      recentMemories: Array.isArray(citizen.recentMemories)
        ? citizen.recentMemories.slice(0, 4).map((m) => sanitizeText(m, 160)).filter(Boolean)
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
      parsedOutput = JSON.parse(content);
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
