# Agora Genesis

Interactive 3D real-time emergent AI civilization simulator built with **Vite + Three.js** and a Vercel Node.js serverless endpoint (`/api/think`).

- **Live Public App:** https://agora-genesis.vercel.app
- **Source Repository:** https://github.com/Cannis-Majoris/agora-genesis-3d

## Honest Cognitive Scope
Citizens do **not** have real consciousness. Cognition is modeled explicitly through:
- Utility-based state machines, multi-step planning, and 24/7 chronotype scheduling (`early`, `day`, `night`)
- Persistent needs, personality traits, skills, lineages, wealth inheritance, and generational evolution (`EVOLUTION_THRESHOLDS = [0, 50, 180, 520, 1400]`) with logistic IQ saturation
- Systemic 2026+ feedback loops: energy–compute coupling (datacenter rebound), sovereign debt service & fiscal stress, dependency ratios, opportunity costs on statutory laws, and an open-economy interface
- Episodic memory streams, peer-to-peer debates, live real-time speech feed (`#live-speech-panel`), and optional browser-native Web Speech API voice listening
- Provisional 24/7 inquiry engine across `philosophical`, `psychological`, `scientific`, and `moral` domains with refutations spawning Level-2 emergent inquiries
- Epistemic model (`worldUnderstanding`, `anomalyCount`, `simulationSuspicion`, Bayesian log-odds) updated by verifiable triggers, changepoint audits, false-positive splits (`conspiracist` vs `empiricist`), active reverse-Turing perturbation tests, non-violent boycotts, `epistemic_constitution_act`, and upward Parliament petitions (`ACCEPT` / `IGNORE`)
- Optional cost-controlled LLM reasoning layer (`/api/think`) restricted to inflection points with compressed generational `digest` Micro-RAG and client-side semantic caching (falling back silently to the local cognitive engine)

## Local Development & Verification
```bash
npm install
npm run dev
npm run build
npm run audit
npm run test:api
node scripts/test-sim-soak.mjs
npm run test:counterfactuals
```

`npm run test:counterfactuals` runs 5 reproducible counterfactual experiments (1,800 ticks, fixed seed `20261228`) across the 6 world presets and writes CSV/JSON summaries to `tmp-counterfactuals/` (gitignored).

## Optional Real LLM Layer (`/api/think`)
By default, **Mode A (Local Cognitive Engine)** runs offline with zero API keys.

To enable **Mode B (LLM)** on Vercel:
1. Add one of the following environment variables in your Vercel Project Settings (never committed to Git):
   - `AI_GATEWAY_API_KEY` (optional: `LLM_MODEL`, `LLM_BASE_URL` — defaults to `https://ai-gateway.vercel.sh/v1` and `openai/gpt-4o-mini`)
   - or `LLM_API_KEY` (optional: `LLM_BASE_URL`, `LLM_MODEL` — defaults to `https://api.openai.com/v1` and `gpt-4o-mini`)
2. Redeploy, then click **LOCAL** in the top rail and switch to **LLM** (Vercel Env or client-local BYOK stored only in browser `localStorage`).
