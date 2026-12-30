# Agora Genesis 3D — Research Lab

The Research Lab separates two distinct workflows: a retrospective study on real historical electricity data and a controlled thought experiment on simulated cities. Both run locally in the browser (via Web Worker), export reproducible protocols, and replay deterministically from the CLI. The historical German dataset is **not** used to calibrate the simulated cities.

## First Experiment in Five Minutes

1. Open **Research lab → Electricity**. On a device without WebGL, open `/?lab=energy` directly.
2. Pick a question and primary metric before running. For example: *which wind/solar split minimizes the 95th percentile (P95) of daily residual demand for the same added generation during the training window?*
3. Keep the default assumptions: added renewable generation equals **60%** of average training demand (50% wind / 50% solar), demand drops by **5%**, and storage holds **8 hours** of average demand at **85%** round-trip efficiency.
4. Inspect **Split search**, monthly breakdowns, and energy balances. Export **JSON protocol** before tuning parameters.
5. For any independent evaluation, hold out a new period not used during tuning. Adjusting settings after inspecting 2017 turns subsequent 2017 comparisons into exploratory analysis.

### Reproducible Worked Example

Results computed with `npm run research:example` on 2017. The wind share applies **only** to renewable output **added** on top of the historical profile. The baseline keeps historical demand, wind, and solar with zero simulated storage. Residual demand is the load left for dispatchable plants, imports, or flexibility — it does not represent observed blackouts.

| Configuration | Daily P95 | Total residual demand | Demand covered |
| --- | ---: | ---: | ---: |
| Baseline | 1,403.8 GWh | 366.19 TWh | 27.45% |
| +60% added (50% wind) | 922.0 GWh | 62.22 TWh | 87.02% |
| +60% added (65% wind) | 898.0 GWh | 63.82 TWh | 86.69% |

The mix selected on 2015–2016 lowers 2017 daily P95 by roughly **24 GWh** relative to an equal 50/50 split, while increasing total annual residual demand by roughly **1.60 TWh**. Rankings depend on the chosen objective. Added generation volumes are equalized only over the training window, and neither costs nor identical nameplate capacities are compared.

### Data Provenance & Quality

- [Open Power System Data — Time Series (2018-06-30 release)](https://doi.org/10.25832/time_series/2018-06-30). The [variable documentation](https://data.open-power-system-data.org/time_series/2018-06-30/) identifies ENTSO-E load and generation reported by German transmission system operators.
- [Jennifer Walker's preprocessing notebook](https://github.com/jenfly/opsd/blob/e62374961f90a1accced6d2bbca5afe7f9e05045/time-series-preprocessing.ipynb) and [source CSV](https://github.com/jenfly/opsd/blob/e62374961f90a1accced6d2bbca5afe7f9e05045/opsd_germany_daily.csv). Hourly series are aggregated by UTC day (minimum 24 values) and converted to GWh. Upstream estimates may be present.
- [Local copy](../public/research/germany.csv): **1,096 consecutive days** from `2015-01-01` to `2017-12-31`, rounded to 5 decimal places with no interpolation by Agora. See [source attribution and license](../public/research/NOTICE.txt).

To import your own local CSV, provide one row per consecutive ascending date using matching geography, units, and time conventions across all three numeric columns. If your source reports average power in MW, multiply each interval by its duration in hours and divide by `1,000` before summing to GWh.

```csv
date,demand_gwh,wind_gwh,solar_gwh
2015-01-01,1111.33600,325.12800,17.07900
2015-01-02,1300.88400,603.55800,7.75800
```

Validation limits: **90 to 5,000 days**, max **1 MB**, comma or semicolon delimiter (French decimal commas accepted with semicolons). Missing or duplicate dates, empty cells, zero demand, and negative values are rejected safely — the previous valid dataset remains active and all parsing happens strictly client-side with pure text DOM rendering (zero HTML injection). Exported JSON protocols include imported observations, so review before sharing.

### Energy Model Method

The [energy engine](../src/research/energy.js) assigns the first two-thirds of days (rounded to the nearest integer) to training and holds out the final third for chronological evaluation (731 training days including `2016-02-29`, followed by 365 evaluation days in the default dataset).

Let `D`, `W`, and `S` be the daily means of demand, wind, and solar during training. Given relative addition `r` and wind fraction `f`, scaling factors are `1 + r·f·D/W` and `1 + r·(1−f)·D/S`. Usable storage capacity equals `D × hours / 24`. Demand reduction scales every day uniformly.

Storage starts empty at the beginning of each independent period. Surpluses charge storage (losses charged on input) and stored energy covers subsequent deficits. State of charge remains bounded between `0` and capacity, carries across months, and ending storage is never credited as served demand.

Verified daily balance invariant:

```text
generation + starting_storage + residual_demand
= adjusted_demand + ending_storage + charging_losses + curtailment
```

The sweep tests **21 wind shares** from `0%` to `100%` in 5-point increments and picks the lowest training P95 (ties keep the first encountered share). Percentiles use linear interpolation between sorted observations at zero-based index `(n − 1)·p`.

The demand forecast check compares each actual day `D` against two strictly past-only rules:
- Naive rule (`D−7`): **54.10 GWh/day** MAE on 2017.
- Four-week average (`D−7, D−14, D−21, D−28`): **60.39 GWh/day** MAE on 2017.

Daily aggregation hides hourly peaks, evening ramps, power-rating limits, transmission constraints, prices, costs, and build-out lead times. Real grid sizing requires hourly multi-year data and physical network modeling.

## Public Policy Experiment

Open **Research lab → Public policy** or `/?lab=policy`. The [policy engine](../src/research/policy.js) inherits the selected city's latitude, profile, population cap, and parameters. Each pair reconstructs 48 founders from scratch (no conversation history or live state is copied) and runs completely isolated from inter-city trade and remote LLMs.

After **64 shared burn-in ticks**, state and PRNGs are cloned identically: control `A` continues unchanged while variant `B` alters **one parameter** silently (up to **64 pairs × 1,920 ticks**, cancellable in the Web Worker). CSV exports contain one row per pair every 16 ticks (`_a`, `_b`, `_delta = B − A`). P10 and P90 summarize cross-seed variability inside the model rather than confidence intervals over real human populations.

| Metric | Definition inside the model |
| --- | --- |
| Output, debt, unrest, grid stability | Internal dimensionless indices (not physical units or currency) |
| Unemployment & inflation | Macroeconomic percentages (deltas in percentage points) |
| Gini | Wealth inequality among all living citizens (`0` to `1`) |
| Adult wealth P10 | 10th percentile adult wealth in internal units |
| Population & discoveries | Living residents and unlocked technologies at snapshot tick |

The default study compares `38%` vs. `65%` automation in **Agora** over 8 pairs × 320 ticks (`seed 20261228`). Because the [economic equations](../src/sim/society.js) explicitly couple automation to productivity and job displacement, results illustrate model assumptions rather than empirical predictions.

## Reproducing & Auditing

Using the same Git commit, run:

```bash
npm ci
npm run test:research
npm run research:example
npm run research:replay -- path/to/agora-energy.json
npm run research:replay -- path/to/agora-policy.json
```

`research:replay` recomputes the entire experiment from exported inputs and fails if results diverge (for Germany 2015–2017 it also validates observations against `public/research/germany.csv`).

For browser testing with Playwright and Chromium: build (`npm run build`), start `npm run preview`, and run `python3 scripts/verify-research.py`.
