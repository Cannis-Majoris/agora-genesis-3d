# Agora Genesis

Interactive 3D real-time emergent AI civilization simulator built with **Vite + Three.js** and a Vercel Node.js serverless endpoint (`/api/think`).

## Honest Cognitive Scope
Citizens do **not** have real consciousness. Cognition is modeled explicitly through:
- Utility-based state machines and multi-step planning
- Persistent needs, personality traits, skills, lineages, and generational inheritance
- Episodic memory streams, peer-to-peer conversations, social relationship graphs, and periodic reflection loops
- An epistemic model (`worldUnderstanding`, `anomalyCount`, `simulationSuspicion`) updated only by verifiable in-world triggers (geometric world boundary at `±42`, observer time jumps, resource spawns, weather shifts, monolith artifacts, sourceless whispers, and Era IV–V quantization measurements)
- An optional, rate-limited asynchronous LLM reasoning layer (`/api/think`) that falls back cleanly to the built-in local cognitive engine

## Local Development
```bash
npm install
npm run dev
npm run build
npm run audit
npm run test:api
```

## Optional Real LLM Layer (`/api/think`)
By default, **Mode A (Local Cognitive Engine)** runs offline with zero API keys.

To enable **Mode B (LLM)** on Vercel:
1. Add one of the following environment variables in your Vercel Project Settings (never committed to Git):
   - `AI_GATEWAY_API_KEY` (optional: `LLM_MODEL`, `LLM_BASE_URL` — defaults to `https://ai-gateway.vercel.sh/v1` and `openai/gpt-4o-mini`)
   - or `LLM_API_KEY` (optional: `LLM_BASE_URL`, `LLM_MODEL` — defaults to `https://api.openai.com/v1` and `gpt-4o-mini`)
2. Redeploy, then click **LOCAL** in the top rail and switch to **LLM** (Vercel Env or client-local BYOK stored only in browser `localStorage`).
