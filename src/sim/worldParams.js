// Hidden Architect Parameters Matrix — invisible to citizens unless deduced
// through statistical changepoint audits by high-IQ researchers.

export const PARAM_CATEGORIES = ['economy', 'climate', 'society', 'cognition'];

export const PARAM_DEFS = [
  // Economy
  { key: 'taxRate', category: 'economy', min: 0, max: 65, step: 1, default: 32, unit: '%' },
  { key: 'interestRate', category: 'economy', min: 0, max: 15, step: 0.5, default: 3.5, unit: '%' },
  { key: 'ubiLevel', category: 'economy', min: 0, max: 100, step: 5, default: 20, unit: 'pts' },
  { key: 'automationRate', category: 'economy', min: 0, max: 100, step: 2, default: 38, unit: '%' },
  { key: 'housingPressure', category: 'economy', min: 0.5, max: 2.5, step: 0.05, default: 1.15, unit: '×' },

  // Climate
  { key: 'carbonSensitivity', category: 'climate', min: 0.2, max: 3.0, step: 0.1, default: 1.0, unit: '×' },
  { key: 'cleanEnergyYield', category: 'climate', min: 0.3, max: 2.5, step: 0.1, default: 1.0, unit: '×' },
  { key: 'resourceScarcity', category: 'climate', min: 0.4, max: 2.5, step: 0.1, default: 1.0, unit: '×' },
  { key: 'solarCycleScale', category: 'climate', min: 0.5, max: 2.0, step: 0.1, default: 1.0, unit: '×' },

  // Society
  { key: 'algoPolarization', category: 'society', min: 0, max: 100, step: 2, default: 35, unit: '%' },
  { key: 'misinfoNoise', category: 'society', min: 0, max: 100, step: 2, default: 22, unit: '%' },
  { key: 'surveillanceLevel', category: 'society', min: 0, max: 100, step: 2, default: 28, unit: '%' },
  { key: 'ruleOfLawStrength', category: 'society', min: 0.2, max: 2.0, step: 0.1, default: 1.0, unit: '×' },

  // Cognition
  { key: 'cognitiveMultiplier', category: 'cognition', min: 0.6, max: 2.5, step: 0.05, default: 1.55, unit: '×' },
  { key: 'freeWillAutonomy', category: 'cognition', min: 0.2, max: 2.0, step: 0.05, default: 1.65, unit: '×' },
  { key: 'empathyBaseline', category: 'cognition', min: 0.2, max: 2.0, step: 0.05, default: 1.0, unit: '×' },
  { key: 'medicalLongevity', category: 'cognition', min: 0.6, max: 2.0, step: 0.05, default: 1.1, unit: '×' },
];

export const PARAM_MAP = Object.fromEntries(PARAM_DEFS.map((d) => [d.key, d]));

export const WORLD_PRESETS = [
  {
    id: 'contemporary_2026',
    params: {
      taxRate: 32,
      interestRate: 3.5,
      ubiLevel: 20,
      automationRate: 38,
      housingPressure: 1.15,
      carbonSensitivity: 1.0,
      cleanEnergyYield: 1.0,
      resourceScarcity: 1.0,
      solarCycleScale: 1.0,
      algoPolarization: 35,
      misinfoNoise: 22,
      surveillanceLevel: 28,
      ruleOfLawStrength: 1.0,
      cognitiveMultiplier: 1.55,
      freeWillAutonomy: 1.65,
      empathyBaseline: 1.0,
      medicalLongevity: 1.1,
    },
  },
  {
    id: 'ai_singularity',
    params: {
      taxRate: 28,
      interestRate: 4.5,
      ubiLevel: 70,
      automationRate: 88,
      housingPressure: 1.25,
      carbonSensitivity: 1.0,
      cleanEnergyYield: 1.8,
      resourceScarcity: 0.75,
      solarCycleScale: 1.0,
      algoPolarization: 42,
      misinfoNoise: 30,
      surveillanceLevel: 38,
      ruleOfLawStrength: 1.1,
      cognitiveMultiplier: 2.35,
      freeWillAutonomy: 1.9,
      empathyBaseline: 1.15,
      medicalLongevity: 1.75,
    },
  },
  {
    id: 'climate_crisis',
    params: {
      taxRate: 36,
      interestRate: 5.5,
      ubiLevel: 15,
      automationRate: 42,
      housingPressure: 1.65,
      carbonSensitivity: 2.7,
      cleanEnergyYield: 0.5,
      resourceScarcity: 1.95,
      solarCycleScale: 0.85,
      algoPolarization: 62,
      misinfoNoise: 48,
      surveillanceLevel: 44,
      ruleOfLawStrength: 0.85,
      cognitiveMultiplier: 1.25,
      freeWillAutonomy: 1.4,
      empathyBaseline: 0.85,
      medicalLongevity: 0.85,
    },
  },
  {
    id: 'stagflation_crisis',
    params: {
      taxRate: 44,
      interestRate: 11.5,
      ubiLevel: 10,
      automationRate: 58,
      housingPressure: 2.15,
      carbonSensitivity: 1.3,
      cleanEnergyYield: 0.8,
      resourceScarcity: 1.65,
      solarCycleScale: 1.0,
      algoPolarization: 68,
      misinfoNoise: 52,
      surveillanceLevel: 50,
      ruleOfLawStrength: 0.8,
      cognitiveMultiplier: 1.15,
      freeWillAutonomy: 1.45,
      empathyBaseline: 0.75,
      medicalLongevity: 0.95,
    },
  },
  {
    id: 'algorithmic_dystopia',
    params: {
      taxRate: 22,
      interestRate: 6.0,
      ubiLevel: 5,
      automationRate: 76,
      housingPressure: 1.9,
      carbonSensitivity: 1.6,
      cleanEnergyYield: 0.75,
      resourceScarcity: 1.35,
      solarCycleScale: 1.1,
      algoPolarization: 94,
      misinfoNoise: 86,
      surveillanceLevel: 92,
      ruleOfLawStrength: 0.35,
      cognitiveMultiplier: 1.3,
      freeWillAutonomy: 1.55,
      empathyBaseline: 0.45,
      medicalLongevity: 1.0,
    },
  },
  {
    id: 'post_scarcity',
    params: {
      taxRate: 48,
      interestRate: 1.5,
      ubiLevel: 95,
      automationRate: 92,
      housingPressure: 0.55,
      carbonSensitivity: 0.6,
      cleanEnergyYield: 2.4,
      resourceScarcity: 0.45,
      solarCycleScale: 1.0,
      algoPolarization: 14,
      misinfoNoise: 8,
      surveillanceLevel: 12,
      ruleOfLawStrength: 1.6,
      cognitiveMultiplier: 1.95,
      freeWillAutonomy: 1.75,
      empathyBaseline: 1.7,
      medicalLongevity: 1.85,
    },
  },
];

export const MACRO_SHOCKS = [
  'market_crash',
  'ai_breakthrough',
  'heatwave',
  'data_leak',
  'pandemic_scare',
  'grid_blackout',
];

export function createDefaultWorldParams() {
  const out = {};
  for (const def of PARAM_DEFS) {
    out[def.key] = def.default;
  }
  return out;
}

export function clampParam(key, rawVal) {
  const def = PARAM_MAP[key];
  if (!def) return null;
  const num = Number(rawVal);
  if (!Number.isFinite(num)) return def.default;
  const clamped = Math.max(def.min, Math.min(def.max, num));
  return Math.round(clamped * 100) / 100;
}

export function applyWorldParamChange(sim, key, rawVal) {
  const def = PARAM_MAP[key];
  if (!def) return false;
  if (!sim.worldParams) sim.worldParams = createDefaultWorldParams();
  if (!Array.isArray(sim.hiddenShocks)) sim.hiddenShocks = [];

  const prev = sim.worldParams[key] ?? def.default;
  const next = clampParam(key, rawVal);
  if (next === null || next === prev) return false;

  sim.worldParams[key] = next;
  const normDelta = Math.abs(next - prev) / Math.max(0.001, def.max - def.min);

  // Record statistically detectable shift for high-IQ researchers
  if (normDelta >= 0.12) {
    sim.hiddenShocks.unshift({
      id: `shk_${sim.tick}_${key}`,
      key,
      prev,
      next,
      normDelta: Math.round(normDelta * 1000) / 1000,
      tick: sim.tick,
      year: sim.world.year,
      day: sim.world.day,
      detectedBy: [],
    });
    if (sim.hiddenShocks.length > 24) {
      sim.hiddenShocks.length = 24;
    }
  }

  return true;
}
