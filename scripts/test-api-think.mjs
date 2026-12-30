import assert from 'node:assert/strict';
import handler, { resolveProvider, validateLlmOutput } from '../api/think.js';

function createMockRes() {
  const headers = {};
  let body = '';
  return {
    statusCode: 200,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    getHeader(k) {
      return headers[k.toLowerCase()];
    },
    end(chunk) {
      body += chunk || '';
    },
    getJson() {
      return JSON.parse(body);
    },
  };
}

async function run() {
  // Ensure no env keys leak during fallback test
  delete process.env.AI_GATEWAY_API_KEY;
  delete process.env.LLM_API_KEY;
  delete process.env.VERCEL_OIDC_TOKEN;
  delete process.env.VITE_ALLOW_EXTERNAL_AI;
  {
    const res = createMockRes();
    await handler({ method:'POST', headers:{'x-vercel-oidc-token':'dummy-oidc-test-token'},
      body:{lang:'fr',taskType:'user_chat',citizen:{name:'Aline'}} },res);
    assert.equal(res.getJson().reason,'external_ai_disabled');
  }

  // 1. GET rejected with 405
  {
    const res = createMockRes();
    await handler({ method: 'GET', body: {} }, res);
    assert.equal(res.statusCode, 405);
    assert.equal(res.getJson().error, 'method_not_allowed');
  }

  // 2. Invalid lang rejected with 400
  {
    const res = createMockRes();
    await handler({ method: 'POST', body: { lang: 'de', taskType: 'user_chat', citizen: { name: 'Aline' } } }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.getJson().error, 'invalid_lang');
  }

  // 3. Invalid taskType rejected with 400
  {
    const res = createMockRes();
    await handler({ method: 'POST', body: { lang: 'fr', taskType: 'shell_exec', citizen: { name: 'Aline' } } }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.getJson().error, 'invalid_task_type');
  }

  // 4. SSRF loopback / http BYOK rejected with 400
  {
    const res = createMockRes();
    await handler({
      method: 'POST',
      body: {
        lang: 'en',
        taskType: 'user_chat',
        citizen: { name: 'Aline' },
        byok: { baseUrl: 'http://127.0.0.1:8080/v1', apiKey: 'test-key' },
      },
    }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.getJson().error, 'invalid_byok_url');
  }

  {
    const res = createMockRes();
    await handler({
      method: 'POST',
      body: {
        lang: 'en',
        taskType: 'user_chat',
        citizen: { name: 'Aline' },
        byok: { baseUrl: 'https://169.254.169.254/latest/meta-data', apiKey: 'test-key' },
      },
    }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.getJson().error, 'invalid_byok_url');
  }

  // 5. Valid payload without API key returns graceful 200 fallback
  {
    const res = createMockRes();
    await handler({
      method: 'POST',
      body: {
        lang: 'fr',
        taskType: 'user_chat',
        era: 1,
        citizen: {
          name: 'Aline Valen',
          age: 28,
          generation: 1,
          vocation: 'scholar',
          faction: 'none',
          suspicion: 0,
          anomalyCount: 0,
        },
        userMessage: 'Que vois-tu autour de la rivière ?',
      },
    }, res);
    assert.equal(res.statusCode, 200);
    const json = res.getJson();
    assert.equal(json.ok, true);
    assert.equal(json.mode, 'fallback');
    assert.equal(json.reason, 'no_api_key_configured');
    assert.equal(json.provider, 'local');
    assert.equal(json.result, null);
  }

  // 6. OIDC header resolves to Vercel AI Gateway without exposing env vars
  {
    const prevOidc = process.env.VERCEL_OIDC_TOKEN;
    delete process.env.VERCEL_OIDC_TOKEN;
    const resolved = resolveProvider(
      { headers: { 'x-vercel-oidc-token': 'dummy-oidc-test-token' } },
      { lang: 'fr', taskType: 'user_chat', citizen: { name: 'Aline' } }
    );
    assert.equal(resolved.providerLabel, 'vercel-ai-gateway-oidc');
    assert.equal(resolved.baseUrl, 'https://ai-gateway.vercel.sh/v1');
    assert.equal(resolved.model, 'openai/gpt-4o-mini');
    if (prevOidc !== undefined) process.env.VERCEL_OIDC_TOKEN = prevOidc;
  }

  // 7. New BDI action & coined meme term validated cleanly
  {
    const out = validateLlmOutput({
      action: 'run_experiment',
      speech: 'Je mesure le cycle solaire.',
      coinedTerm: 'Trame Solaire',
      coinedMeaning: 'Hypothèse d’un temps périodique exact.',
    });
    assert.equal(out.action, 'run_experiment');
    assert.equal(out.coinedTerm, 'Trame Solaire');
    assert.equal(out.coinedMeaning, 'Hypothèse d’un temps périodique exact.');
    const bad = validateLlmOutput({ action: 'shell_exec', coinedTerm: 'OnlyTerm' });
    assert.equal(bad, null);
  }

  // 8. Inquiry synthesis task & solve_inquiry action accepted cleanly
  {
    const out = validateLlmOutput({
      action: 'solve_inquiry',
      speech: 'Synthèse entre autonomie et bien commun.',
      thought: 'Évaluation philosophique et morale.',
    });
    assert.equal(out.action, 'solve_inquiry');
    const res = createMockRes();
    await handler({
      method: 'POST',
      body: {
        lang: 'fr',
        taskType: 'inquiry_synthesis',
        citizen: { name: 'Aline Valen', evolutionLevel: 3 },
        world: { openInquiries: [{ domain: 'philosophical', id: 'free_will_vs_determinism' }] },
      },
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.getJson().mode, 'fallback');
  }

  // 9. Generational digest schema validation & compact Micro-RAG payload acceptance
  {
    const out = validateLlmOutput({
      speech: 'Synthèse générationnelle.',
      digest: {
        claim: 'Autonomie et alignement sont complémentaires.',
        evidence: '3 expériences convergentes',
        limits: 'Sensible au bruit de désinformation',
        year: 2027,
        author: 'Aline Valen',
      },
    });
    assert.equal(out.digest.claim, 'Autonomie et alignement sont complémentaires.');
    assert.equal(out.digest.year, 2027);
    const res = createMockRes();
    await handler({
      method: 'POST',
      body: {
        lang: 'fr',
        taskType: 'inquiry_synthesis',
        citizen: { name: 'Aline Valen', evolutionLevel: 4 },
        generationalDigests: [out.digest],
        world: { gdp: 112, gini: 0.31, inflation: 2.6, co2Ppm: 429, polarization: 38 },
      },
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.getJson().mode, 'fallback');
  }

  // 10. Reality veil & naturalized custom prompt payload accepted cleanly
  {
    const res = createMockRes();
    await handler({
      method: 'POST',
      body: {
        lang: 'fr',
        taskType: 'inquiry_synthesis',
        realismVeil: 95,
        customTitle: 'Micro-réseaux solaires',
        customPrompt: 'Comment déployer une énergie locale abordable dans chaque quartier ?',
        citizen: { name: 'Lina Moreau', vocation: 'engineer', iq: 162, evolutionLevel: 2 },
        world: { year: 2026, day: 4, era: 1 },
      },
    }, res);
    assert.equal(res.statusCode, 200);
    const json = res.getJson();
    assert.equal(json.ok, true);
    assert.equal(json.mode, 'fallback');
  }

  console.log('api/think.js tests PASSED (including external AI opt-in).');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
