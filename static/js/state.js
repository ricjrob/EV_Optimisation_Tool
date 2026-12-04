import {
    powerBaysPerChargerInput,
    powerMaxKwInput,
    invCostPerBayInput,
    invOpexBayInput,
    invMarginKwhInput,
    invDiscountRateInput
} from './dom.js';
import { gbpFormatter, formatPaybackYears } from './format.js';
import { SiteConfigurationStore } from './planning-services.js';

export const BASE_FORECAST_SCENARIO = 'Steady Mandate (base case)';
export const BASE_FORECAST_SCENARIO_ID = 'steady_mandate';

// Plain-English names for the three forecast scenarios
export const GROWTH_CASE_LABELS = {
    'Government Policy Drift (downside)': 'Slow growth',
    'Steady Mandate (base case)': 'Expected growth',
    'Accelerated Adoption (upside)': 'Fast growth'
};

// Site appraisal settings: enough simulated days for a steady answer, and a fixed
// seed so the same inputs always give the same recommendation.
export const APPRAISAL_SIMULATION_RUNS = 10;
export const APPRAISAL_SEED = 2024;
export const MAX_APPRAISAL_SESSIONS = 8000;
export const DEMAND_CASES = [
    { id: 'low', label: '20% lower', factor: 0.8 },
    { id: 'expected', label: 'As expected', factor: 1 },
    { id: 'high', label: '20% higher', factor: 1.2 }
];

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const HOURS = Array.from({ length: 24 }, (_, i) => i);

export const PRESETS = {
    office: [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0],
    retail: [0, 0, 0, 0, 0, 0, 1, 2, 4, 7, 9, 11, 12, 12, 11, 12, 13, 12, 10, 7, 4, 2, 1, 0],
    roadside: [2, 1, 1, 1, 1, 2, 4, 7, 8, 7, 6, 6, 7, 6, 6, 7, 8, 9, 8, 6, 5, 4, 3, 2],
    overnight: [10, 9, 8, 7, 6, 4, 3, 2, 2, 3, 4, 5, 5, 5, 5, 5, 5, 6, 7, 8, 9, 10, 11, 11]
};

// Site types offered on the appraisal screen; each picks an hourly arrival pattern
export const SITE_TYPES = [
    { id: 'retail', preset: 'retail', label: 'Retail park', hint: 'Busiest from late morning to early evening' },
    { id: 'office', preset: 'office', label: 'Office / business park', hint: 'Morning arrivals, quiet evenings' },
    { id: 'roadside', preset: 'roadside', label: 'Roadside / forecourt', hint: 'Steady all day, peaks at rush hour' },
    { id: 'overnight', preset: 'overnight', label: 'Residential / overnight', hint: 'Evening arrivals, charging overnight' }
];

export const CURVE_PARAMETERS = [
    { key: 'battery_kwh_mean', label: 'Mean battery capacity (kWh)', value: 72, min: 1, step: 1, help: 'Average vehicle battery capacity used when sampling the fleet.' },
    { key: 'battery_kwh_std', label: 'Battery capacity variation (kWh)', value: 16, min: 0, step: 1, help: 'Spread of sampled battery capacities around the average.' },
    { key: 'battery_kwh_min', label: 'Minimum battery capacity (kWh)', value: 35, min: 1, step: 1, help: 'Lowest battery capacity permitted in vehicle samples.' },
    { key: 'battery_kwh_max', label: 'Maximum battery capacity (kWh)', value: 130, min: 1, step: 1, help: 'Highest battery capacity permitted in vehicle samples.' },
    { key: 'peak_kw_intercept', label: 'Peak power intercept (kW)', value: -30, step: 1, help: 'Base peak charging power before battery capacity is factored in.' },
    { key: 'peak_kw_slope', label: 'Peak power per battery kWh', value: 2.2, step: 0.1, help: 'How much peak charging power increases for each extra kWh of battery capacity.' },
    { key: 'peak_kw_std', label: 'Peak power variation (kW)', value: 60, min: 0, step: 1, help: 'Variation in peak charging power between sampled vehicles.' },
    { key: 'peak_kw_min', label: 'Minimum peak power (kW)', value: 45, min: 1, step: 1, help: 'Lowest vehicle peak charging power permitted in samples.' },
    { key: 'peak_kw_max', label: 'Maximum peak power (kW)', value: 340, min: 1, step: 1, help: 'Highest vehicle peak charging power permitted in samples.' },
    { key: 'low_soc_floor', label: 'Low-SOC starting power fraction', value: 0.7, min: 0, max: 1, step: 0.01, help: 'Fraction of peak power available at an empty battery before the rapid low-SOC ramp.' },
    { key: 'low_soc_tau', label: 'Low-SOC ramp width', value: 0.04, min: 0.001, step: 0.001, help: 'How quickly charging power reaches its early-session plateau as state of charge rises.' },
    { key: 'taper_mid_soc', label: 'Taper midpoint SOC', value: 0.64, min: 0, max: 1, step: 0.01, help: 'State of charge at which the charging-power taper is halfway through.' },
    { key: 'taper_width', label: 'Taper width', value: 0.11, min: 0.001, step: 0.01, help: 'How gradually charging power falls around the taper midpoint.' },
    { key: 'min_power_fraction', label: 'Minimum power fraction', value: 0.14, min: 0, max: 1, step: 0.01, help: 'Lowest fraction of peak power allowed at high state of charge.' },
    { key: 'efficiency', label: 'Charging efficiency', value: 0.94, min: 0.01, max: 1, step: 0.01, help: 'Share of charger output stored in the battery after charging losses.' },
    { key: 'duration_scale', label: 'Duration scale', value: 1, min: 0.01, step: 0.01, help: 'Multiplier applied to physics-based charging duration.' },
    { key: 'duration_jitter', label: 'Duration variation', value: 0.12, min: 0, step: 0.01, help: 'Random session-duration variation for driver and real-world effects.' }
];

export const FORECAST_SCENARIOS = [
    {
        id: 'government_policy_drift',
        name: 'Government Policy Drift (downside)',
        description: 'Lower growth with more variable charging durations.',
        growthPhaseOneYears: 10,
        growthPhaseOneRatePct: 5,
        growthPhaseTwoRatePct: 5,
        chargingSpeedUpliftPct: 1.52,
        dwellTimeVariance: 'high',
        clusteringFactor: 1
    },
    {
        id: 'steady_mandate',
        name: 'Steady Mandate (base case)',
        description: 'The central forecast used for the recommended Year 10 position.',
        growthPhaseOneYears: 7,
        growthPhaseOneRatePct: 13.5,
        growthPhaseTwoRatePct: 5,
        chargingSpeedUpliftPct: 5.26,
        dwellTimeVariance: 'moderate',
        clusteringFactor: 1.15
    },
    {
        id: 'accelerated_adoption',
        name: 'Accelerated Adoption (upside)',
        description: 'Higher adoption and more concentrated peak-hour arrivals.',
        growthPhaseOneYears: 5,
        growthPhaseOneRatePct: 19,
        growthPhaseTwoRatePct: 11,
        chargingSpeedUpliftPct: 8.70,
        dwellTimeVariance: 'low',
        clusteringFactor: 1.35
    }
];

function initDayValues() {
    const init = {};
    DAYS.forEach(day => {
        init[day] = PRESETS.office.slice();
    });
    return init;
}

export const state = {
    mode: 'sessions',
    linked: true,
    activeDay: 'Mon',
    ghostDay: null,
    draggingHour: null,
    totalSessions: 100,
    dayValues: initDayValues(),
    resultSet: null,
    selectedResultDay: 'Mon',
    resultsActiveTab: 'demand-capacity',
    lastProfileConfig: null,
    investmentResult: null,
    selectedInvestmentBays: {},
    forecastResult: null,
    // Charger configuration the last forecast was run with (its peak site loads depend on it)
    forecastChargerConfig: null,
    // True when the last investment run covered only some forecast scenarios
    investmentResultPartial: false,
    // Inputs of the last site appraisal ({ siteName, siteTypeId, weekday, weekend, budget, stale })
    appraisal: null,
    appraisalRunning: false,
    demandCase: 'expected',
    // Investment results at lower/higher demand: { base, low, high }, each { status, scenario, error }
    sensitivity: null,
    recommendedBays: null,
    peakPowerNeeds: null,
    powerSimulationResult: null,
    activeConfigTab: 'demand',
    curvePreset: Object.fromEntries(CURVE_PARAMETERS.map(parameter => [parameter.key, parameter.value])),
    forecastScenarioConfigs: Object.fromEntries(FORECAST_SCENARIOS.map(scenario => [
        scenario.id,
        {
            growth_phase_one_years: scenario.growthPhaseOneYears,
            growth_phase_one_rate_pct: scenario.growthPhaseOneRatePct,
            growth_phase_two_rate_pct: scenario.growthPhaseTwoRatePct,
            charging_speed_uplift_pct: scenario.chargingSpeedUpliftPct,
            dwell_time_variance: scenario.dwellTimeVariance,
            clustering_factor: scenario.clusteringFactor
        }
    ]))
};

export const siteConfiguration = new SiteConfigurationStore({
    recommendedBays: null,
    installedBays: null,
    userOverrodeBays: false,
    baysPerCharger: Number(powerBaysPerChargerInput.value),
    chargerCount: null,
    chargerPowerKw: Number(powerMaxKwInput.value),
    peakPowerKw: null,
    gridRequirementKw: null,
    dailyEnergyKwh: null,
    capexPerBay: Number(invCostPerBayInput.value),
    opexPerBay: Number(invOpexBayInput.value),
    grossMarginPerKwh: Number(invMarginKwhInput.value),
    discountRate: Number(invDiscountRateInput.value),
    selectedForecastScenario: BASE_FORECAST_SCENARIO,
    serviceLevel: null,
    servedSessions: null,
    lostSessions: null,
    financialScenario: null,
    forecastRisk: [],
    formatCurrency: value => typeof value === 'number' ? gbpFormatter.format(value) : 'n/a',
    formatPayback: value => formatPaybackYears(value, 10)
});

// Debounce handles for the dependent recalculations
export const timers = {
    power: null,
    financial: null,
    forecast: null
};
