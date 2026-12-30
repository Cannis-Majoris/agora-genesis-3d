# Agora Genesis

Interactive **3D real-time emergent AI civilization simulator** modeling six interconnected cities, autonomous citizen intentions, 2026+ macroeconomic and ecological feedbacks, epistemic awakening, individualized live browser voices, and a reproducible Web Worker research laboratory.

- **Live Public App:** https://agora-genesis.vercel.app
- **Shared World (Read-Only Spectator):** https://agora-genesis.vercel.app/?world=shared
- **Standalone Research Lab (No WebGL Needed):** https://agora-genesis.vercel.app/?lab=energy · https://agora-genesis.vercel.app/?lab=policy
- **Source Repository:** https://github.com/Cannis-Majoris/agora-genesis-3d
- **Detailed Guides:** [Worlds & 24/7 Continuity](docs/worlds.md) · [Research Lab Methods & Data Attribution](docs/research.md)

Defaults to **English (`EN`)** with an always-visible instant **`EN | FR`** toggle in the top bar (desktop and mobile) that translates every panel, dialog, banner, chart, and voice language without resetting the simulation.

---

## World Modes & 24/7 Continuity

| Mode | URL | Who Controls It | Persistence & 24/7 Behavior |
| --- | --- | --- | --- |
| **Personal World** | `/` | You (private per browser profile) | Auto-saved continuously to IndexedDB every **4 seconds** (plus on edits, tab hide, `pagehide`, and `beforeunload`) with a synchronous `localStorage` clock heartbeat. While hidden, a background interval advances all six cities once every **5 seconds**. When you reopen the app after closing it, elapsed time catches up automatically at 1 tick per 5 seconds (capped at `360` ticks / `1.6 s` budget per visit with an instant **Open now** skip button). Pausing also stops offline progress. |
| **Shared World** | `/?world=shared` | Read-only spectator (`body.observing`) | Deterministic public UTC world (`seed 738394821`, tick `96` at `2026-12-30T06:00:00Z`, **2 ticks/s** live observatory pace with smooth 60fps walking and discussions). Cached immediately after catch-up (capped at `64` initial / `240` resume ticks / `1.6 s` budget with an instant **Open now** skip button), every **4 seconds**, and on tab hide so reloading resumes right where you left off instead of starting from tick 0. Clock jitter (±24 ticks) never wipes the cache. Mutation controls (`+ Topic`, `Laws`, `Save`, speed/pause, god tools, direct talk) are locked. |
| **Self-Hosted Always-On Server** | `npm start` (`http://127.0.0.1:8080/`) | Private per cookie + shared spectator (`/?world=shared`) | Optional Node.js 24 + built-in SQLite (`node:sqlite`) backend that executes every world **live 24/7 with zero open browsers**, validates commands server-side, and sends compressed checkpoints. No paid services or external databases required. |

> **Important note on static hosting:** Vercel serves the static frontend and stateless `/api/think` endpoint — no background daemon runs inside Vercel while all browsers are closed. Browser-based Personal World continuity uses continuous saving + automatic background/offline catch-up; Shared World uses the shared UTC epoch + IndexedDB checkpointing. For a live daemon running continuously with zero open browsers, run `npm start` on your own machine or server (see [docs/worlds.md](docs/worlds.md)).

---

## Everything You Can Do (User Guide)

### 1. Navigate the 3D City & Keyboard Shortcuts
- **Orbit:** Left-drag · **Pan:** Right-drag or Shift + drag · **Zoom:** Mouse wheel / pinch · **Inspect:** Click any citizen, building, or monolith.
- **Speed Controls:** Pause or run at `1×`, `2×`, `5×`, `10×`, or `25×` across all six cities simultaneously (speed `25×` is a target dependent on device CPU).

| Key | Action |
| --- | --- |
| `Space` | Pause / Resume simulation (ignored in Shared World) |
| `1` – `5` | Switch simulation speed (`1×`, `2×`, `5×`, `10×`, `25×`) |
| `G` | Toggle the 3D **Planetary Atlas** globe |
| `C` | Open the searchable **Citizens Directory** in the Inspector |
| `F` | Follow selected citizen (or top-IQ resident) with smooth 3D camera |
| `T` | Open **Real-World Topic Studio** (`+ Topic`) |
| `P` | Open **Hidden Architect Parameters** (`Laws`) |
| `L` | Cycle analytical visual lenses (`World`, `Social`, `Epistemic`, `Ecology`, `Wealth`) |
| `M` | Toggle city ambient sound / rail audio focus |
| `R` | Reset 3D camera framing |
| `Esc` | Release follow-camera or close active atlas / modal / overlay |

### 2. Planetary Atlas — Six Simultaneous Cities (`G`)
Every city runs its own full simulation, regional climate, solar timezone, economy, citizens, and energy grid prototype in parallel — **288 starting residents** (48 per city), scaling up to **768** globally (adjustable local cap `48–128`):

| City | Coordinates | Default Profile | Focus |
| --- | --- | --- | --- |
| **Agora** | `38°N, 12°E` | `contemporary_2026` | Balanced 2026+ society & policy baseline |
| **Nyota** | `12°S, 44°E` | `post_scarcity` | High-abundance, clean-energy transition |
| **Solis** | `19°N, 74°W` | `climate_crisis` | Warming pressure & grid resilience |
| **Nivalis** | `64°N, 28°W` | `ai_singularity` | High automation & compute load |
| **Kaori** | `34°N, 137°E` | `stagflation_crisis` | Inflation, debt service, and housing strain |
| **Aster** | `44°S, 154°W` | `algorithmic_dystopia` | High polarization, noise, and surveillance |

Cities automatically **exchange surplus resources** (`food`, `ore`, `stone`, `wood`), **diffuse open-science technology**, and **share/re-test 48-hour solar/wind/storage grid designs** every 48 ticks (gold geodesic arcs on the globe). Every 96 ticks, adults also voluntarily **migrate between cities** along warm sage geodesic arcs based on livability gaps and `migrationOpenness`, carrying their skills, memories, and known technologies (tracked via `Origin` in the Inspector and the Planetary Atlas summary).

### 3. Citizens, Autonomous Intentions, Directory & Live Voices
Click any resident in the 3D world, from the speech feed, or via the searchable **Citizens Directory (`C`)** — filter by *All*, *Migrants*, *Awakened*, or *Founders*, and sort by IQ, wealth, evolution tier, dissent, age, or name — to open the **Inspector**:
- **Needs, traits & lineage:** energy, hunger, shelter, wealth, curiosity, empathy, skepticism, ideology, faction, IQ (logistic saturation), evolution tier (`1–5`), origin city (if migrated), and generational inheritance.
- **Follow Camera (`F`):** smoothly track any citizen as they move across bridges, debate, and work; release anytime with `Esc` or `R`.
- **Autonomous intentions & learning:** every resident picks a measurable goal (*Regain balance*, *Build connections*, *Develop skills*, *Grow savings*, *Create*, *Fairness*), persists across actions, interrupts for emergencies, and updates wet/dry action scores from outcomes. The Inspector shows the active goal, attempted actions, previous trials, and goal contribution score.
- **Direct Talk & Whispers:** chat directly with a resident or send a subtle whisper (in Personal World). All user input is rendered strictly via pure DOM text nodes (zero `innerHTML`).
- **Live Speech Feed & Individualized Voices:** enable **Voice** in the live feed panel or click **Listen** on a resident's profile to hear thoughts and dialogue using native browser `speechSynthesis` voices matched to the active UI language (`EN` or `FR`, natural/neural online voices unlocked when available, throttled automatically at `25×` speed, silent graceful fallback if unavailable). Use the `≡` menu to filter by speaker/channel and tune rate and volume.

### 4. Real-World Topic Studio (`+ Topic` / `T`)
Inject any custom real-world question or dilemma (policy, science, ethics, technology, economics) into the active city. Under the **Simulation Veil**, citizens treat it as an organic issue inside their own lived world — debating stances, archiving treatises, and synthesizing proposals without being told they live in a simulation.

### 5. Hidden Architect Parameters (`Laws` / `P`)
Tune **33 systemic variables** across 6 tabs without breaking the fourth wall — plus trigger **9 scenario presets** (including `Renaissance Commons` and `Fragmented Oligarchy`) and **8 macro shocks** (including `Geomagnetic Solar Flare` and `Net-Positive Fusion`):
- **Macroeconomy:** `taxRate`, `interestRate`, `ubiLevel`, `automationRate`, `housingPressure`, `creativeSubsidy`
- **Climate & Energy:** `carbonSensitivity`, `cleanEnergyYield`, `resourceScarcity`, `solarCycleScale`
- **Information & Governance:** `algoPolarization`, `misinfoNoise`, `surveillanceLevel`, `ruleOfLawStrength`, `civicTrustBaseline`
- **Cognition & Free Will:** `cognitiveMultiplier`, `freeWillAutonomy`, `empathyBaseline`, `medicalLongevity`, `culturalPlasticity`
- **Immersion & Veil:** `simulationVeil`, `collectiveFocus`, `ideaDiffusionRate`, `curiosityDrive`
- **Planetary:** `learningRate`, `experienceWeight`, `exploration`, `reflectionRate`, `prototypeBudget`, `tradeCapacity`, `openScience`, `birthRate`, `migrationOpenness`

**7 Statutory Laws** debated and voted on in Parliament: `progressive_wealth_tax`, `universal_basic_income`, `ai_alignment_act`, `carbon_pricing_act`, `housing_cap_law`, `digital_rights_charter`, and `epistemic_constitution_act` (redundant telemetry archiving & periodic statistical audits).

### 6. Observer God Tools & Analytical Lenses
From the bottom toolbar (Personal World only):
- **Spawn Resources** (`food`, `wood`, `stone`, `ore`)
- **Trigger Weather** (clear, rain, storm, drought, heatwave) or ecological pulse
- **Drop Monolith** (creates an unexplained anomaly that high-curiosity citizens investigate)
- **Whisper** to the selected resident
- **Analytical Lenses (`L`)** to overlay `Social`, `Epistemic`, `Ecology`, or `Wealth` (matte wealth tiers + founder/elite links to Exchange) directly on the 3D scene
- **Adjust Population Cap** (`24–128` per city)

### 7. Chronicle, Tech Tree, 24/7 Inquiries & Civic Gatherings
Open the **Chronicle** drawer to browse:
- **22-Node Tech Tree** spanning physical, social, energy, and computational eras
- **Archive of Treatises & Memes** with compressed generational digests and citations
- **Emergent Civic Gatherings:** autonomous cities organically convene *Science Symposiums*, *Arts Festivals*, *Civic Assemblies*, and *Energy Summits* on the central plaza with a subtle matte architectural beacon ring & corner lanterns
- **24/7 Inquiry Engine** across `philosophical`, `psychological`, `scientific`, and `moral` domains — solved inquiries remain **provisional**; skeptical citizens observing metric regression or hidden shocks can publish **Refutations** that spawn Level-2 follow-up inquiries
- **Epistemic Lab:** Bayesian anomaly detection (`simulationSuspicion`), false-positive splits (*Conspiracists* vs. *Bayesian Empiricists*), active reverse-Turing perturbation tests, non-violent cognitive boycotts, and **upward Parliament petitions** displayed in the HUD with **`ACCEPT` / `IGNORE`** controls

### 8. Research Lab (`Research lab` / `/?lab=energy` / `/?lab=policy`)
Open directly from the top bar (automatically pauses the 3D clock while open and resumes on close) or standalone without WebGL:
- **Electricity Lab (`/?lab=energy`):** retrospective study on **1,096 consecutive daily observations of Germany (2015–2017)** from Open Power System Data (2/3 train, 1/3 chronological test), wind/solar/storage/demand-reduction balance checks, naive vs. 4-week demand forecast comparison, **safe client-side CSV import** (90–5,000 rows, max 1 MB, comma/semicolon, strict validation & pure-text error handling), and CSV/JSON export.
- **Public Policy Lab (`/?lab=policy`):** isolated **paired Monte Carlo experiments** (up to **64 pairs × 1,920 ticks**) running inside a **Web Worker** with live progress and cancellation. Compare one policy lever at a time across 6 city profiles and 10 outcomes (`gdp`, `unemployment`, `inflation`, `gini`, `lowWealth`, `debt`, `unrest`, `grid`, `people`, `discoveries`).
- **Exact Reproducibility:** export any study as a JSON protocol and recompute it deterministically via `npm run research:replay -- path/to/study.json`.

See [docs/research.md](docs/research.md) for equations, worked examples, data provenance, and limitations.

### 9. Themes, Saves & Optional LLM Layer
- **Themes:** instant matte toggle between **`STUDIO DARK`** and **`ARCHIVAL PAPER`** (warm archival palettes with zero blue/cyan/violet/neon accents, zero CSS gradients, zero blur/backdrop-filter, zero box-shadows, `border-radius <= 2px`).
- **Saves & Portability:** manual and automatic saves live in separate IndexedDB slots. Export/import JSON snapshots freely between deployments. Format **v5** saves the full 6-city planet while maintaining backward-compatible import for legacy **v1–v4** single-city saves.
- **Optional LLM Reasoning Layer (`/api/think`):** runs **100% offline locally by default** with zero API keys or provider costs. External AI calls stay disabled even if gateway credentials are present unless an operator explicitly sets `VITE_ALLOW_EXTERNAL_AI=1` at both build and runtime along with `AI_GATEWAY_API_KEY` or `LLM_API_KEY` (optional `LLM_BASE_URL`, `LLM_MODEL`). When enabled, only inflection points invoke the LLM, with compressed generational `digest` Micro-RAG, client-side semantic caching, strict JSON schema validation, and silent local fallback.

---

## Systemic Model & Honest Cognitive Scope

Citizens do **not** possess real consciousness or sentience. Everything is modeled explicitly as an inspectable, deterministic simulation:
- **Headless simulation / Three.js separation:** `src/sim/` runs cleanly in Node.js (for tests, soak checks, counterfactuals, Web Worker, and self-hosted server) without WebGL or DOM dependencies.
- **2026+ coupled feedback loops:**
  - *Energy–Compute Rebound:* datacenter count, automation rate, and cognitive multiplier drive electrical load, pressuring grid stability and CO₂ unless offset by clean generation.
  - *Fiscal Solvency & Debt Service:* negative treasury accumulates `publicDebt` with interest-scaled debt service tightening hospital and university budgets.
  - *Demographics & Intergenerational Wealth:* longevity drives `dependencyRatio`, and partial inheritance shapes Gini inequality over generations.
  - *Law Opportunity Costs:* statutory laws and solutions carry explicit trade-offs and adoption scaling.
  - *Open-Economy Interface:* `externalDemand`, `importCostIndex`, and `geopoliticalPressure` respond gently to inflation, taxation, and alignment policy.
- **Evolution & IQ calibration:** super-linear XP curve (`[0, 50, 180, 520, 1400]`) with mild decay and logistic IQ saturation so multi-cycle infrastructure and archives are required for elite tiers.
- **Strict security & accessibility:** pure DOM helper `el()` with `textContent` only (zero `innerHTML`/`eval`), strict Content Security Policy headers, no external CDNs, no emojis in UI, and 100% verified FR/EN key parity.

---

## Development, Testing & Verification

Requirements: **Node.js 22+** (Node 24 recommended for built-in `node:sqlite` without experimental warning), Python 3 + Playwright + Chromium (optional, for browser E2E scripts).

```bash
# Install dependencies
npm ci

# Local development server (Vite)
npm run dev

# Production build & preview
npm run build
npm run preview

# Self-hosted 24/7 server (after npm run build)
npm start

# Or via Docker (Node 24 + persistent SQLite volume)
docker build -t agora-genesis .
docker run -d --restart unless-stopped -p 127.0.0.1:8080:8080 -v agora-data:/data agora-genesis
```

### Verification Suite

```bash
npm run audit                  # Static security, palette, CSS, CDN, emoji & FR/EN parity audit
npm run test:api               # /api/think validation, external AI opt-in & silent fallback tests
npm run test:live              # Autonomous goals, isolation, spectator lock, catch-up & SQLite server tests
npm run test:research          # Energy balance, forecast, paired policy stats & repeatability
npm run research:example       # Reproducible worked example (Germany 2015-2017 + Agora automation)
npm run test:counterfactuals   # 13 counterfactual scenarios x 1,800 ticks (exports to tmp-counterfactuals/)
node scripts/test-district.mjs # 3D district geometry, transit, power & disposal
node scripts/test-planet.mjs   # 6-city planet, v1-v4 legacy import, trade, EN/FR voice filtering
node scripts/test-sim-soak.mjs # 1,312-tick soak test, save round-trip, feedback loops & epistemic agency
```

Browser end-to-end checks (after `npm run build`):

```bash
python3 scripts/verify-playwright.py # Desktop 1366x768, Shared World, mobile 390x844, EN default & switcher, XSS, Labs
python3 scripts/verify-research.py   # Standalone lab, CSV import/error handling, cancellation & replay
python3 scripts/verify-live.py       # Personal reload/catch-up, Shared World replica & Node server isolation
```
