# Agora Genesis

**[Monde personnel, fenêtre commune et serveur autonome](docs/mondes.md)**

The main view restores a private world for this browser. **Shared world ↗** opens a separate read-only view. Static deployments replay elapsed time when opened. For continuous computation without visitors, run the included Node 24 server with persistent storage after building the project. See the [mode comparison, limits and setup](docs/mondes.md).

Interactive 3D real-time emergent AI civilization simulator built with **Vite + Three.js** and a Vercel Node.js serverless endpoint (`/api/think`). Defaults to **English (`EN`)** with an always-visible instant **`EN | FR`** switcher in the top bar.

- **Live Public App:** https://agora-genesis.vercel.app
- **Source Repository:** https://github.com/Cannis-Majoris/agora-genesis-3d

## Research lab

Select **Research lab** (**Laboratoire**) in the top rail. For a lightweight view without WebGL, use `/?lab=energy` or `/?lab=policy` on this deployment. The standalone lab uses initial city settings. Opening from a running game copies its current controls and suspends the 3D clock during the experiment.

- **Electricity** compares wind, solar, demand reduction and storage on historical daily totals. Import a local CSV or use the included 2015–2017 German data. Compare held-out residual demand and two forecasting rules.
- **Public policy** compares isolated copies of six fictional city profiles. Change a single parameter across matched runs and examine the variation in ten outcomes. The model's social rules are hypothetical.
- **Reproduction** exports daily data or paired trajectories to CSV and a self-contained experiment to JSON. Run `npm run research:replay -- path/to/agora-policy.json` in the same revision to recompute the full result.

Read the [methods, assumptions and worked example](docs/research.md) and [data attribution](public/research/NOTICE.txt) before interpreting results. Repeated observation of a test period can bias subsequent choices.

## Planetary lab

- Select **Planet** (**Planète**, shortcut **G**) and pick a city to inspect or enter it. All six cities continue to evolve while you explore. The initial population is 288, with 48 residents per city. The default local birth cap is 96, adjustable up to 128. Speed controls and pause apply to the entire planet. The 25× setting is a target that depends on the device.
- In the live feed, enable **Voice** (**Voix**) or use the listen button on a resident's profile. The **≡** menu filters thoughts and dialogue by speaker and lets you test a voice, volume and rate. Voice output starts on user interaction. Speech synthesis uses browser voices in the interface language. Local voices are selected by default. Allowing online voices can send spoken text to the device's speech provider. Captions and replay remain available. At high simulation speeds, the live queue drops stale lines and prioritizes direct replies. Thoughts are simulated reflections.
- Use **P** → **Planet** in a city to tune learning speed, outcome memory, exploration, reflection, prototyping, trade, research sharing and births. Residents learn bounded action scores from the outcomes of their own activities in wet and dry weather. They may explore other high-scoring choices when basic needs are met. This updates local decision-making rather than training a language model. Only the active city can enqueue external LLM requests. Choose **LOCAL** for repeatable experiments without the remote model.
- Each city tests solar, wind and storage allocations against hourly demand over 48 simulated hours. The first day warms up the battery. A design must outperform the current plan in a trial and a second validation scenario. The atlas compares the adopted plan and a fixed 10/1/1 baseline under the same conditions. Season, weather, population and computing load affect the comparison. Gains affect grid stability by up to five points. Cities can trade resources, share discoveries and re-test imported designs every 48 ticks.
- This is a fictional planet with six separate urban simulations. The globe, climate, time scale and energy challenge are simplified models. They have not been calibrated for real-world forecasts.
- Manual and automatic saves use separate IndexedDB slots on the same origin. Export JSON to move between deployments. Version 5 contains the whole planet. Legacy single-city saves (v1–4) become Agora, with five newly initialized cities.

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
npm run test:research
npm run research:example
node scripts/test-sim-soak.mjs
node scripts/test-planet.mjs
node scripts/test-district.mjs
npm run test:counterfactuals
```

`npm run test:counterfactuals` runs 5 reproducible counterfactual experiments (1,800 ticks, fixed seed `20261228`) across the 6 world presets and writes CSV/JSON summaries to `tmp-counterfactuals/` (gitignored).

## Optional Real LLM Layer (`/api/think`)
By default, **Mode A (Local Cognitive Engine)** runs offline with zero API keys.

External AI is disabled by default even if the host injects credentials. To deliberately enable **Mode B (LLM)** on Vercel, an operator must set `VITE_ALLOW_EXTERNAL_AI=1` for both build and runtime. This can incur provider charges. Leave this flag unset for the free configuration.

1. Add one of the following environment variables in your Vercel Project Settings (never committed to Git):
   - `AI_GATEWAY_API_KEY` (optional: `LLM_MODEL`, `LLM_BASE_URL` — defaults to `https://ai-gateway.vercel.sh/v1` and `openai/gpt-4o-mini`)
   - or `LLM_API_KEY` (optional: `LLM_BASE_URL`, `LLM_MODEL` — defaults to `https://api.openai.com/v1` and `gpt-4o-mini`)
2. Redeploy, then click **LOCAL** in the top rail and switch to **LLM** (Vercel Env or client-local BYOK stored only in browser `localStorage`).
