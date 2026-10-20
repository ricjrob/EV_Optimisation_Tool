// DOM elements
const totalSessionsGroup = document.getElementById('total-sessions-group');
const totalSessionsInput = document.getElementById('total-sessions');
const simulationRunsInput = document.getElementById('simulation-runs');
const calculateBtn = document.getElementById('calculate-btn');
const loadExampleBtn = document.getElementById('load-example-btn');
const normalizeBtn = document.getElementById('normalize-btn');
const errorMessage = document.getElementById('error-message');
const configurationTabs = Array.from(document.querySelectorAll('.configuration-tab'));
const configTabDemand = document.getElementById('config-tab-demand');
const configTabCurve = document.getElementById('config-tab-curve');
const configTabScenarios = document.getElementById('config-tab-scenarios');
const curveParameterGrid = document.getElementById('curve-parameter-grid');
const scenarioParameterBlocks = document.getElementById('scenario-parameter-blocks');
const resetCurvePresetBtn = document.getElementById('reset-curve-preset');

const modeSessionsBtn = document.getElementById('mode-sessions');
const modeProportionBtn = document.getElementById('mode-proportion');
const dayTabs = document.getElementById('day-tabs');
const copyFromDay = document.getElementById('copy-from-day');
const compareToggle = document.getElementById('compare-toggle');
const compareDay = document.getElementById('compare-day');
const linkedToggle = document.getElementById('linked-toggle');
const barsTrack = document.getElementById('bars-track');
const hourLabels = document.getElementById('hour-labels');
const hourGrid = document.getElementById('hour-grid');
const distTotalLabel = document.getElementById('dist-total-label');
const distSum = document.getElementById('dist-sum');
const resetDistributionBtn = document.getElementById('reset-distribution');
const presetButtons = Array.from(document.querySelectorAll('[data-preset]'));

const resultsSummary = document.getElementById('results-summary');
const resultsTabs = document.getElementById('results-tabs');
const tabBayRequirements = document.getElementById('tab-bay-requirements');
const tabDistributions = document.getElementById('tab-distributions');
const resultsTable = document.getElementById('results-table');
const resultsChart = document.getElementById('results-chart');
const noResults = document.getElementById('no-results');
const maxBaysDisplay = document.getElementById('max-bays');
const peakDayDisplay = document.getElementById('peak-day');
const recommendedBaysValueDisplay = document.getElementById('recommended-bays-value');
const recommendedBaysExplanation = document.getElementById('recommended-bays-explanation');
const resultsDayPicker = document.getElementById('results-day-picker');
const resultsTableTitle = document.getElementById('results-table-title');
const resultsChartTitle = document.getElementById('results-chart-title');
const resultsTbody = document.getElementById('results-tbody');
const bayRequirementsForecast = document.getElementById('bay-requirements-forecast');
const bayRequirementsForecastLoading = document.getElementById('bay-requirements-forecast-loading');
const bayRequirementsForecastSummary = document.getElementById('bay-requirements-forecast-summary');

const tabInvestment = document.getElementById('tab-investment');
const invCostPerBayInput = document.getElementById('inv-cost-per-bay');
const invMarginKwhInput = document.getElementById('inv-margin-kwh');
const invDiscountRateInput = document.getElementById('inv-discount-rate');
const invOpexBayInput = document.getElementById('inv-opex-bay');
const runInvestmentBtn = document.getElementById('run-investment-btn');
const investmentError = document.getElementById('investment-error');
const investmentSummary = document.getElementById('investment-summary');
const investmentResults = document.getElementById('investment-results');

const tabForecast = document.getElementById('tab-forecast');
const forecastBayCountInput = document.getElementById('forecast-bay-count');
const runForecastBtn = document.getElementById('run-forecast-btn');
const forecastError = document.getElementById('forecast-error');
const forecastSummary = document.getElementById('forecast-summary');
const forecastCharts = document.getElementById('forecast-charts');
const forecastTables = document.getElementById('forecast-tables');

const tabPowerConfig = document.getElementById('tab-power-config');
const powerP90Val = document.getElementById('power-p90-val');
const powerP95Val = document.getElementById('power-p95-val');
const powerP99Val = document.getElementById('power-p99-val');
const powerDetailNote = document.getElementById('power-detail-note');

const powerNumChargersInput = document.getElementById('power-num-chargers');
const powerMaxKwInput = document.getElementById('power-max-kw');
const powerBaysPerChargerInput = document.getElementById('power-bays-per-charger');
const installedBaysInput = document.getElementById('installed-bays');
const runPowerSimBtn = document.getElementById('run-power-sim-btn');
const powerSimError = document.getElementById('power-sim-error');
const powerSimResults = document.getElementById('power-sim-results');
const hardwareDependencyChain = document.getElementById('hardware-dependency-chain');
const tabExecutive = document.getElementById('tab-executive');
const executiveSummaryContent = document.getElementById('executive-summary-content');
const siteSummaryBays = document.getElementById('site-summary-bays');
const siteSummaryChargers = document.getElementById('site-summary-chargers');
const siteSummaryPower = document.getElementById('site-summary-power');
const siteSummaryService = document.getElementById('site-summary-service');
const siteSummaryIrr = document.getElementById('site-summary-irr');
const siteSummaryNpv = document.getElementById('site-summary-npv');

const gbpFormatter = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 0
});

const {
    SiteConfigurationStore,
    DemandPlanningService,
    PowerSizingService,
    FinancialAnalysisService,
    ExecutiveSummaryService,
    ForecastInfrastructureService
} = window.PlanningServices;

const BASE_FORECAST_SCENARIO = 'Steady Mandate (base case)';
const siteConfiguration = new SiteConfigurationStore({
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

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

const PRESETS = {
    office: [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0],
    retail: [0, 0, 0, 0, 0, 0, 1, 2, 4, 7, 9, 11, 12, 12, 11, 12, 13, 12, 10, 7, 4, 2, 1, 0],
    overnight: [10, 9, 8, 7, 6, 4, 3, 2, 2, 3, 4, 5, 5, 5, 5, 5, 5, 6, 7, 8, 9, 10, 11, 11]
};

const CURVE_PARAMETERS = [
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

const FORECAST_SCENARIOS = [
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

const state = {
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

let powerRecalculationTimer = null;
let financialRecalculationTimer = null;
let forecastRecalculationTimer = null;

function renderSiteConfiguration(config) {
    siteSummaryBays.textContent = config.installedBays ?? '-';
    siteSummaryChargers.textContent = config.chargerCount ?? '-';
    siteSummaryPower.textContent = config.peakPowerKw === null
        ? '-'
        : `${config.peakPowerKw.toFixed(0)} kW`;
    siteSummaryService.textContent = config.serviceLevel === null
        ? '-'
        : `${(config.serviceLevel * 100).toFixed(1)}%`;
    siteSummaryIrr.textContent = config.financialScenario?.irr_pct === null || !config.financialScenario
        ? '-'
        : `${config.financialScenario.irr_pct.toFixed(1)}%`;
    siteSummaryNpv.textContent = config.financialScenario
        ? gbpFormatter.format(config.financialScenario.npv)
        : '-';

    if (config.installedBays) {
        installedBaysInput.value = String(config.installedBays);
        forecastBayCountInput.value = String(config.installedBays);
    }
    if (config.chargerCount) {
        powerNumChargersInput.value = String(config.chargerCount);
    }
    if (config.chargerPowerKw) {
        powerMaxKwInput.value = String(config.chargerPowerKw);
    }
    if (config.baysPerCharger) {
        powerBaysPerChargerInput.value = String(config.baysPerCharger);
    }

    hardwareDependencyChain.textContent = config.chargerCount
        ? `${config.installedBays} bays → ${config.chargerCount} chargers → ${config.gridRequirementKw.toFixed(0)} kW grid capacity`
        : 'Complete demand planning to size chargers and grid capacity.';

    document.querySelectorAll('.results-tab').forEach(button => {
        const tab = button.dataset.tab;
        const complete =
            (tab === 'demand-capacity' && config.recommendedBays) ||
            (tab === 'hardware-power' && config.peakPowerKw !== null) ||
            (tab === 'financial-evaluation' && config.financialScenario) ||
            (tab === 'executive-summary' && config.financialScenario && config.peakPowerKw !== null);
        button.classList.toggle('complete', Boolean(complete));
    });

    if (!tabExecutive.classList.contains('hidden')) {
        renderExecutiveSummary();
    }
}

function updateHardwareConfiguration() {
    const chargerCount = Number(powerNumChargersInput.value);
    const baysPerCharger = Number(powerBaysPerChargerInput.value);
    const chargerPowerKw = Number(powerMaxKwInput.value);
    if (!Number.isFinite(chargerCount) || chargerCount < 1 ||
        !Number.isFinite(baysPerCharger) || baysPerCharger < 1 ||
        !Number.isFinite(chargerPowerKw) || chargerPowerKw <= 0) {
        return null;
    }

    return PowerSizingService.deriveFromChargers(
        chargerCount, baysPerCharger, chargerPowerKw
    );
}

function handleHardwareDesignChange(event) {
    const config = siteConfiguration.value;
    // Changing bays per charger re-sizes the default charger count unless the user set one
    const rederive = event?.target === powerBaysPerChargerInput &&
        !config.userOverrodeBays && config.recommendedBays;
    const hardware = rederive
        ? PowerSizingService.deriveHardware(
            config.recommendedBays,
            Number(powerBaysPerChargerInput.value),
            Number(powerMaxKwInput.value)
        )
        : updateHardwareConfiguration();
    if (!hardware) {
        showPowerSimError('Number of chargers, bays per charger, and charger power must be positive numbers.');
        return;
    }

    siteConfiguration.update({
        ...hardware,
        userOverrodeBays: event?.target === powerNumChargersInput || config.userOverrodeBays,
        peakPowerKw: null,
        dailyEnergyKwh: null,
        financialScenario: null
    });
    if (!state.lastProfileConfig) {
        return;
    }

    clearTimeout(powerRecalculationTimer);
    powerRecalculationTimer = setTimeout(handlePowerSimulation, 250);
    clearTimeout(financialRecalculationTimer);
    financialRecalculationTimer = setTimeout(handleInvestmentAnalysis, 250);
    if (state.forecastResult) {
        clearTimeout(forecastRecalculationTimer);
        forecastRecalculationTimer = setTimeout(runForecastScenarios, 250);
    }
}

function handleFinancialAssumptionChange() {
    const capexPerBay = Number(invCostPerBayInput.value);
    const opexPerBay = Number(invOpexBayInput.value);
    const grossMarginPerKwh = Number(invMarginKwhInput.value);
    const discountRate = Number(invDiscountRateInput.value);
    if (!Number.isFinite(capexPerBay) || capexPerBay <= 0 ||
        !Number.isFinite(opexPerBay) || opexPerBay < 0 ||
        !Number.isFinite(grossMarginPerKwh) || grossMarginPerKwh < 0 ||
        !Number.isFinite(discountRate) || discountRate < 0 || discountRate > 50) {
        return;
    }

    siteConfiguration.update({
        capexPerBay,
        opexPerBay,
        grossMarginPerKwh,
        discountRate,
        financialScenario: null
    });
    if (!state.lastProfileConfig || !siteConfiguration.value.recommendedBays) {
        return;
    }

    clearTimeout(financialRecalculationTimer);
    financialRecalculationTimer = setTimeout(handleInvestmentAnalysis, 250);
}

function renderExecutiveSummary() {
    const config = siteConfiguration.value;
    const financial = config.financialScenario;
    const riskRows = config.forecastRisk || [];
    const year10Infrastructure = ForecastInfrastructureService.getYearTenInfrastructurePosition(
        state.forecastResult,
        config
    );
    if (!config.recommendedBays) {
        executiveSummaryContent.innerHTML = '<p class="investment-note">Complete Demand &amp; Capacity Planning to generate the executive recommendation.</p>';
        return;
    }

    const financialHtml = financial
        ? `
            <div class="executive-metric"><span>CAPEX</span><strong>${gbpFormatter.format(financial.capex)}</strong></div>
            <div class="executive-metric"><span>Annual cash flow</span><strong>${gbpFormatter.format(financial.annual_net_cashflow)}</strong></div>
            <div class="executive-metric"><span>IRR</span><strong>${financial.irr_pct === null ? 'n/a' : `${financial.irr_pct.toFixed(1)}%`}</strong></div>
            <div class="executive-metric"><span>NPV</span><strong>${gbpFormatter.format(financial.npv)}</strong></div>
            <div class="executive-metric"><span>Discounted payback</span><strong>${formatPaybackYears(financial.discounted_payback_years, 10)}</strong></div>`
        : '<p class="investment-note">Financial evaluation is pending.</p>';

    executiveSummaryContent.innerHTML = `
        <div class="executive-grid">
            <section class="executive-card">
                <h4>Capacity</h4>
                <div class="executive-metric"><span>Recommended bays</span><strong>${config.recommendedBays}</strong></div>
                <div class="executive-metric"><span>Installed bays</span><strong>${config.installedBays}</strong></div>
                <div class="executive-metric"><span>Service level</span><strong>${config.serviceLevel === null ? 'n/a' : `${(config.serviceLevel * 100).toFixed(1)}%`}</strong></div>
                <div class="executive-metric"><span>Served sessions</span><strong>${config.servedSessions === null ? 'n/a' : `${config.servedSessions.toFixed(1)}/day`}</strong></div>
                <div class="executive-metric"><span>Lost sessions</span><strong>${config.lostSessions === null ? 'n/a' : `${config.lostSessions.toFixed(1)}/day`}</strong></div>
            </section>
            <section class="executive-card">
                <h4>Infrastructure</h4>
                <div class="executive-metric"><span>Chargers required (Year 1)</span><strong>${config.chargerCount ?? 'n/a'}</strong></div>
                <div class="executive-metric"><span>Chargers required (Year 10 base case)</span><strong>${year10Infrastructure ? year10Infrastructure.requiredChargers : 'Pending forecast'}</strong></div>
                <div class="executive-metric"><span>Charger rating</span><strong>${config.chargerPowerKw} kW</strong></div>
                <div class="executive-metric"><span>Peak site load (Year 1)</span><strong>${year10Infrastructure?.year1PeakSiteLoadKw == null ? 'Pending forecast' : `${year10Infrastructure.year1PeakSiteLoadKw.toFixed(1)} kW`}</strong></div>
                <div class="executive-metric"><span>Peak site load (Year 10 base case)</span><strong>${year10Infrastructure?.year10PeakSiteLoadKw == null ? 'Pending forecast' : `${year10Infrastructure.year10PeakSiteLoadKw.toFixed(1)} kW`}</strong></div>
                <div class="executive-metric"><span>Additional peak site load by Year 10</span><strong>${year10Infrastructure?.additionalPeakSiteLoadKw == null ? 'Pending forecast' : `${year10Infrastructure.additionalPeakSiteLoadKw > 0 ? '+' : ''}${year10Infrastructure.additionalPeakSiteLoadKw.toFixed(1)} kW`}</strong></div>
                <div class="executive-metric"><span>Daily energy</span><strong>${config.dailyEnergyKwh === null ? 'Pending' : `${config.dailyEnergyKwh.toFixed(0)} kWh`}</strong></div>
            </section>
            <section class="executive-card">
                <h4>Financial</h4>
                ${financialHtml}
            </section>
        </div>
        <section class="executive-card executive-risk-card">
            <h4>Year 10 scenario risk</h4>
            <div class="risk-table-wrapper">
                <table>
                    <thead><tr><th>Scenario</th><th>Demand</th><th>Required Bays</th><th>Installed Bays</th><th>Service Level</th><th>Lost Sessions</th></tr></thead>
                    <tbody>${riskRows.map(row => `
                        <tr><td>${row.scenario_name}</td><td>${row.total_sessions.toFixed(0)}/day</td><td>${Math.ceil(row.required_bays)}</td><td>${config.installedBays}</td><td>${(row.service_level * 100).toFixed(1)}%</td><td>${row.queue_length.toFixed(1)}/day</td></tr>
                    `).join('')}</tbody>
                </table>
            </div>
        </section>
        <section class="recommendation-narrative">
            <h4>Recommendation</h4>
            <p>${ExecutiveSummaryService.createNarrative(config, riskRows)}</p>
        </section>
    `;
}

siteConfiguration.subscribe(renderSiteConfiguration);

function renderCurvePresetEditor() {
    curveParameterGrid.innerHTML = '';
    CURVE_PARAMETERS.forEach(parameter => {
        const group = document.createElement('div');
        group.className = 'form-group';
        const label = document.createElement('label');
        label.htmlFor = `curve-${parameter.key}`;
        label.textContent = parameter.label;
        const input = document.createElement('input');
        input.id = `curve-${parameter.key}`;
        input.type = 'number';
        input.value = String(state.curvePreset[parameter.key]);
        input.step = String(parameter.step);
        if (parameter.min !== undefined) input.min = String(parameter.min);
        if (parameter.max !== undefined) input.max = String(parameter.max);
        input.addEventListener('change', () => {
            const value = Number(input.value);
            if (Number.isFinite(value)) state.curvePreset[parameter.key] = value;
        });
        const help = document.createElement('small');
        help.textContent = parameter.help;
        group.append(label, input, help);
        curveParameterGrid.appendChild(group);
    });
}

function renderForecastScenarioEditor() {
    scenarioParameterBlocks.innerHTML = '';
    FORECAST_SCENARIOS.forEach(scenario => {
        const config = state.forecastScenarioConfigs[scenario.id];
        const block = document.createElement('section');
        block.className = 'scenario-parameter-block';
        block.innerHTML = `
            <h4>${scenario.name}</h4>
            <p>${scenario.description}</p>
            <div class="scenario-parameter-grid">
                <div class="form-group">
                    <label for="${scenario.id}-phase-one-years">Initial growth period (years)</label>
                    <input id="${scenario.id}-phase-one-years" type="number" min="1" max="10" step="1" value="${config.growth_phase_one_years}">
                    <small>The remaining years use the later growth rate.</small>
                </div>
                <div class="form-group">
                    <label for="${scenario.id}-phase-one-rate">Initial annual growth (%)</label>
                    <input id="${scenario.id}-phase-one-rate" type="number" min="-99" max="100" step="0.1" value="${config.growth_phase_one_rate_pct}">
                    <small>Compounded annual session growth in the initial period.</small>
                </div>
                <div class="form-group">
                    <label for="${scenario.id}-phase-two-rate">Later annual growth (%)</label>
                    <input id="${scenario.id}-phase-two-rate" type="number" min="-99" max="100" step="0.1" value="${config.growth_phase_two_rate_pct}">
                    <small>Compounded annual growth for the remaining years.</small>
                </div>
                <div class="form-group">
                    <label for="${scenario.id}-speed-uplift">Annual charging-speed uplift (%)</label>
                    <input id="${scenario.id}-speed-uplift" type="number" min="0" max="1000" step="0.01" value="${config.charging_speed_uplift_pct}">
                    <small>Raises the vehicle charging-power curve; lower dwell time follows from faster charging.</small>
                </div>
                <div class="form-group">
                    <label for="${scenario.id}-dwell-variance">Dwell-time variability</label>
                    <select id="${scenario.id}-dwell-variance">
                        <option value="low">Low</option>
                        <option value="moderate">Moderate</option>
                        <option value="high">High</option>
                    </select>
                    <small>Higher variability increases uncertainty in bay demand.</small>
                </div>
                <div class="form-group">
                    <label for="${scenario.id}-clustering">Arrival clustering factor</label>
                    <input id="${scenario.id}-clustering" type="number" min="0.1" max="5" step="0.01" value="${config.clustering_factor}">
                    <small>1.00 retains today's profile; higher values concentrate the peak.</small>
                </div>
            </div>
        `;
        block.querySelector(`#${scenario.id}-dwell-variance`).value = config.dwell_time_variance;
        const bindings = [
            ['phase-one-years', 'growth_phase_one_years'],
            ['phase-one-rate', 'growth_phase_one_rate_pct'],
            ['phase-two-rate', 'growth_phase_two_rate_pct'],
            ['speed-uplift', 'charging_speed_uplift_pct'],
            ['dwell-variance', 'dwell_time_variance'],
            ['clustering', 'clustering_factor']
        ];
        bindings.forEach(([inputSuffix, key]) => {
            const input = block.querySelector(`#${scenario.id}-${inputSuffix}`);
            input.addEventListener('change', () => {
                const value = input.type === 'select-one' ? input.value : Number(input.value);
                if (typeof value === 'string' || Number.isFinite(value)) {
                    state.forecastScenarioConfigs[scenario.id][key] = value;
                }
            });
        });
        scenarioParameterBlocks.appendChild(block);
    });
}

function setConfigurationTab(tab) {
    state.activeConfigTab = tab;
    configurationTabs.forEach(button => button.classList.toggle('active', button.dataset.configTab === tab));
    configTabDemand.classList.toggle('hidden', tab !== 'demand');
    configTabCurve.classList.toggle('hidden', tab !== 'curve');
    configTabScenarios.classList.toggle('hidden', tab !== 'scenarios');
}

function getCurvePresetForApi() {
    const preset = {};
    for (const parameter of CURVE_PARAMETERS) {
        const value = Number(state.curvePreset[parameter.key]);
        if (!Number.isFinite(value)) return null;
        preset[parameter.key] = value;
    }
    return preset;
}

function getForecastScenarioConfigsForApi() {
    const configs = {};
    for (const scenario of FORECAST_SCENARIOS) {
        const config = state.forecastScenarioConfigs[scenario.id];
        if (!Number.isInteger(config.growth_phase_one_years) ||
            !Number.isFinite(config.growth_phase_one_rate_pct) ||
            !Number.isFinite(config.growth_phase_two_rate_pct) ||
            !Number.isFinite(config.charging_speed_uplift_pct) ||
            !Number.isFinite(config.clustering_factor)) {
            return null;
        }
        configs[scenario.id] = { ...config };
    }
    return configs;
}

function initDayValues() {
    const init = {};
    DAYS.forEach(day => {
        init[day] = PRESETS.office.slice();
    });
    return init;
}

function hourLabel(hour) {
    const period = hour < 12 ? 'am' : 'pm';
    const display = hour % 12 === 0 ? 12 : hour % 12;
    return `${display}${period}`;
}

function normalizeToSum(values, targetSum) {
    const sum = values.reduce((a, b) => a + b, 0);
    if (sum <= 0) {
        return values.map(() => targetSum / values.length);
    }
    return values.map(v => (v / sum) * targetSum);
}

function parseTotalSessionsInput() {
    const value = parseInt(totalSessionsInput.value, 10);
    if (Number.isNaN(value)) {
        return 0;
    }
    return Math.max(0, value);
}

function getActiveValues() {
    return state.dayValues[state.activeDay];
}

function updateActiveValues(mutator) {
    const current = getActiveValues();
    const nextValues = typeof mutator === 'function' ? mutator(current.slice()) : mutator.slice();

    if (state.linked) {
        DAYS.forEach(day => {
            state.dayValues[day] = nextValues.slice();
        });
    } else {
        state.dayValues[state.activeDay] = nextValues;
    }
}

function setHourValue(hour, rawValue) {
    const parsed = parseFloat(rawValue);
    const safeValue = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
    updateActiveValues(prev => {
        const next = prev.slice();
        next[hour] = state.mode === 'sessions' ? Math.round(safeValue) : safeValue;
        return next;
    });
    renderDistributionEditor();
}

function getDisplayValues(values) {
    if (state.mode === 'proportion') {
        return values;
    }
    return values;
}

function getScaleMax(values, ghostValues) {
    const maxMain = Math.max(...values, 0);
    const maxGhost = ghostValues ? Math.max(...ghostValues, 0) : 0;
    const base = Math.max(maxMain, maxGhost, 0);
    return state.mode === 'proportion' ? Math.max(base, 20) : Math.max(base, 5);
}

function renderDayTabs() {
    dayTabs.innerHTML = '';
    DAYS.forEach(day => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `day-tab ${state.activeDay === day ? 'active' : ''}`;
        button.textContent = day;
        button.addEventListener('click', () => {
            state.activeDay = day;
            if (state.ghostDay === day) {
                state.ghostDay = null;
            }
            renderDistributionEditor();
        });
        dayTabs.appendChild(button);
    });
}

function renderCopyControls() {
    copyFromDay.innerHTML = '<option value="">choose day...</option>';
    DAYS.filter(day => day !== state.activeDay).forEach(day => {
        const option = document.createElement('option');
        option.value = day;
        option.textContent = day;
        copyFromDay.appendChild(option);
    });

    if (state.ghostDay && state.ghostDay === state.activeDay) {
        state.ghostDay = null;
    }

    compareDay.innerHTML = '';
    DAYS.filter(day => day !== state.activeDay).forEach(day => {
        const option = document.createElement('option');
        option.value = day;
        option.textContent = day;
        compareDay.appendChild(option);
    });

    if (!state.ghostDay) {
        compareDay.classList.add('hidden');
        compareToggle.textContent = 'Compare';
    } else {
        compareDay.classList.remove('hidden');
        compareToggle.textContent = `Comparing: ${state.ghostDay}`;
        compareDay.value = state.ghostDay;
    }

    copyFromDay.disabled = state.linked;
    compareToggle.disabled = state.linked;
    compareDay.disabled = state.linked;

    linkedToggle.textContent = state.linked ? 'Same every day' : 'Customized by day';
    linkedToggle.classList.toggle('active', state.linked);
}

function renderBars() {
    const activeValues = getDisplayValues(getActiveValues());
    const ghostValues = state.ghostDay ? getDisplayValues(state.dayValues[state.ghostDay]) : null;
    const scaleMax = getScaleMax(activeValues, ghostValues);

    barsTrack.innerHTML = '';

    HOURS.forEach(hour => {
        const value = activeValues[hour];
        const barPct = scaleMax > 0 ? Math.min(100, (value / scaleMax) * 100) : 0;
        const ghostValue = ghostValues ? ghostValues[hour] : null;
        const ghostPct = ghostValue !== null && scaleMax > 0 ? Math.min(100, (ghostValue / scaleMax) * 100) : 0;

        const col = document.createElement('div');
        col.className = 'bar-col';
        col.dataset.hour = String(hour);

        if (ghostValue !== null) {
            const ghost = document.createElement('div');
            ghost.className = 'bar-ghost';
            ghost.style.height = `${ghostPct}%`;
            col.appendChild(ghost);
        }

        const bar = document.createElement('div');
        const maxValue = Math.max(...activeValues);
        bar.className = `bar-fill ${value > 0 && value === maxValue ? 'peak' : ''}`;
        bar.style.height = `${barPct}%`;
        bar.title = `${hourLabel(hour)}: ${state.mode === 'proportion' ? value.toFixed(1) + '%' : Math.round(value)}`;
        col.appendChild(bar);

        col.addEventListener('mousedown', event => {
            state.draggingHour = hour;
            updateBarFromPointer(event.clientY);
        });

        barsTrack.appendChild(col);
    });
}

function renderHourLabels() {
    hourLabels.innerHTML = '';
    HOURS.forEach(hour => {
        const el = document.createElement('div');
        el.className = 'hour-label';
        el.textContent = hour % 3 === 0 ? hourLabel(hour) : '';
        hourLabels.appendChild(el);
    });
}

function renderHourGrid() {
    const values = getDisplayValues(getActiveValues());
    hourGrid.innerHTML = '';

    HOURS.forEach(hour => {
        const wrap = document.createElement('div');
        wrap.className = 'hour-input-wrap';

        const label = document.createElement('label');
        label.className = 'hour-input-label';
        label.textContent = hourLabel(hour);

        const input = document.createElement('input');
        input.className = 'hour-input';
        input.type = 'number';
        input.min = '0';
        input.max = state.mode === 'proportion' ? '100' : '';
        input.step = '1';
        input.value = state.mode === 'proportion' ? values[hour].toFixed(1) : String(Math.round(values[hour]));
        input.setAttribute('aria-label', state.mode === 'proportion' ? `${hourLabel(hour)} percentage` : `${hourLabel(hour)} sessions`);
        input.addEventListener('change', e => {
            setHourValue(hour, e.target.value);
        });

        const inputRow = document.createElement('div');
        inputRow.className = 'hour-input-row';
        inputRow.appendChild(input);

        if (state.mode === 'proportion') {
            const suffix = document.createElement('span');
            suffix.className = 'hour-input-suffix';
            suffix.textContent = '%';
            inputRow.appendChild(suffix);
        }

        wrap.appendChild(label);
        wrap.appendChild(inputRow);
        hourGrid.appendChild(wrap);
    });
}

function renderSummary() {
    const values = getActiveValues();
    const total = values.reduce((a, b) => a + b, 0);

    if (state.mode === 'proportion') {
        totalSessionsInput.value = String(Math.max(1, Math.round(state.totalSessions)));
        distTotalLabel.textContent = 'Total across 24 hours';
        distSum.textContent = `${total.toFixed(1)}%`;
        distSum.classList.toggle('error', Math.abs(total - 100) > 0.5);
    } else {
        distTotalLabel.textContent = 'Total sessions';
        distSum.textContent = `${Math.round(total)} sessions`;
        distSum.classList.remove('error');
        if (total > 0) {
            state.totalSessions = Math.round(total);
        }
    }

    totalSessionsGroup.classList.toggle('hidden', state.mode !== 'proportion');
    normalizeBtn.classList.toggle('hidden', state.mode !== 'proportion');
    modeSessionsBtn.classList.toggle('active', state.mode === 'sessions');
    modeProportionBtn.classList.toggle('active', state.mode === 'proportion');
}

function renderDistributionEditor() {
    renderDayTabs();
    renderCopyControls();
    renderBars();
    renderHourLabels();
    renderHourGrid();
    renderSummary();
}

function updateBarFromPointer(clientY) {
    if (state.draggingHour === null) {
        return;
    }

    const column = barsTrack.querySelector(`[data-hour="${state.draggingHour}"]`);
    if (!column) {
        return;
    }

    const activeValues = getDisplayValues(getActiveValues());
    const ghostValues = state.ghostDay ? getDisplayValues(state.dayValues[state.ghostDay]) : null;
    const scaleMax = getScaleMax(activeValues, ghostValues);
    const rect = column.getBoundingClientRect();
    const fromBottom = rect.bottom - clientY;
    const ratio = Math.min(1, Math.max(0, fromBottom / rect.height));
    const newValue = ratio * scaleMax;
    setHourValue(state.draggingHour, state.mode === 'proportion' ? newValue.toFixed(1) : Math.round(newValue));
}

function applyPreset(preset) {
    if (!PRESETS[preset]) {
        return;
    }

    let nextValues = PRESETS[preset].slice();
    if (state.mode === 'proportion') {
        nextValues = normalizeToSum(nextValues, 100);
    }

    updateActiveValues(nextValues);
    renderDistributionEditor();
}

function resetDistribution() {
    const target = state.mode === 'proportion' ? 100 : Math.max(state.totalSessions, 100);
    updateActiveValues(HOURS.map(() => target / 24));
    renderDistributionEditor();
}

function normalizeDistribution() {
    if (state.mode !== 'proportion') {
        return;
    }
    updateActiveValues(values => normalizeToSum(values, 100));
    renderDistributionEditor();
    showSuccess('Distribution normalized to 100%');
}

function exportHourlyEditorPayload() {
    const days = {};
    DAYS.forEach(day => {
        days[day] = state.dayValues[day].map(v => Number(v));
    });
    return {
        mode: state.mode,
        linked: state.linked,
        active_day: state.activeDay,
        days
    };
}

function getActiveDayDistributionForApi() {
    const values = getActiveValues();
    const sum = values.reduce((a, b) => a + b, 0);
    if (sum <= 0) {
        return null;
    }
    return values.map(v => v / sum);
}

function getEffectiveTotalSessions() {
    if (state.mode === 'sessions') {
        const sum = getActiveValues().reduce((a, b) => a + b, 0);
        const inferred = Math.round(sum);
        if (inferred > 0) {
            state.totalSessions = inferred;
        }
        return inferred;
    }

    const enteredTotal = parseTotalSessionsInput();
    if (enteredTotal > 0) {
        state.totalSessions = enteredTotal;
    }
    return Math.max(1, Math.round(state.totalSessions));
}

function getEffectiveSimulationRuns() {
    const entered = Math.round(Number(simulationRunsInput.value));
    const clamped = Math.min(1000, Math.max(1, isNaN(entered) ? 1 : entered));
    simulationRunsInput.value = String(clamped);
    return clamped;
}

async function loadExample() {
    try {
        const response = await fetch('/api/example');
        if (!response.ok) {
            throw new Error('Failed to load example');
        }

        const data = await response.json();
        const totalSessions = data.profile.total_sessions;
        const sessionsValues = data.profile.hourly_dist.map(v => v * totalSessions);

        state.mode = 'sessions';
        state.linked = true;
        state.activeDay = 'Mon';
        state.ghostDay = null;
        DAYS.forEach(day => {
            state.dayValues[day] = sessionsValues.slice();
        });

        state.totalSessions = totalSessions;

        renderDistributionEditor();
        clearError();
        showSuccess('Example configuration loaded');
    } catch (error) {
        showError('Failed to load example: ' + error.message);
    }
}

// Handle calculate button
async function handleCalculate() {
    clearError();

    // Validate inputs
    const totalSessions = getEffectiveTotalSessions();
    if (isNaN(totalSessions) || totalSessions < 1) {
        showError('Total sessions must be a positive number');
        return;
    }

    const hourlyDist = getActiveDayDistributionForApi();
    if (!hourlyDist) {
        showError('Distribution cannot be all zeros');
        return;
    }

    const simulationRuns = getEffectiveSimulationRuns();
    const curvePreset = getCurvePresetForApi();
    if (!curvePreset) {
        showError('Every charging curve parameter must be a valid number');
        return;
    }

    // Prepare request
    const requestData = {
        profile: {
            total_sessions: totalSessions,
            hourly_dist: hourlyDist,
            hourly_editor: exportHourlyEditorPayload(),
            charge_curve_id: 'dc_fast',
            curve_preset: curvePreset,
            simulation_runs: simulationRuns
        }
    };
    state.lastProfileConfig = requestData.profile;

    // Send to API
    try {
        calculateBtn.disabled = true;
        calculateBtn.textContent = 'Calculating...';

        const response = await fetch('/api/calculate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestData)
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || error.error || 'Calculation failed');
        }

        const result = await response.json();
        displayResults(result);
    } catch (error) {
        showError('Calculation error: ' + error.message);
    } finally {
        calculateBtn.disabled = false;
        calculateBtn.textContent = 'Calculate';
    }
}

function initDistributionEditor() {
    configurationTabs.forEach(button => {
        button.addEventListener('click', () => setConfigurationTab(button.dataset.configTab));
    });
    resetCurvePresetBtn.addEventListener('click', () => {
        state.curvePreset = Object.fromEntries(CURVE_PARAMETERS.map(parameter => [parameter.key, parameter.value]));
        renderCurvePresetEditor();
    });
    renderCurvePresetEditor();
    renderForecastScenarioEditor();
    setConfigurationTab(state.activeConfigTab);

    totalSessionsInput.addEventListener('change', () => {
        const entered = parseTotalSessionsInput();
        if (entered > 0) {
            state.totalSessions = entered;
            totalSessionsInput.value = String(entered);
        } else {
            totalSessionsInput.value = String(Math.max(1, Math.round(state.totalSessions)));
        }
    });

    simulationRunsInput.addEventListener('change', () => {
        getEffectiveSimulationRuns();
    });

    modeSessionsBtn.addEventListener('click', () => {
        if (state.mode === 'sessions') {
            return;
        }
        const target = Math.max(state.totalSessions, 1);
        DAYS.forEach(day => {
            state.dayValues[day] = normalizeToSum(state.dayValues[day], target);
        });
        state.mode = 'sessions';
        renderDistributionEditor();
    });

    modeProportionBtn.addEventListener('click', () => {
        if (state.mode === 'proportion') {
            return;
        }
        DAYS.forEach(day => {
            state.dayValues[day] = normalizeToSum(state.dayValues[day], 100);
        });
        state.mode = 'proportion';
        renderDistributionEditor();
    });

    linkedToggle.addEventListener('click', () => {
        if (!state.linked) {
            const snapshot = state.dayValues[state.activeDay].slice();
            DAYS.forEach(day => {
                state.dayValues[day] = snapshot.slice();
            });
        }
        state.linked = !state.linked;
        if (state.linked) {
            state.ghostDay = null;
        }
        renderDistributionEditor();
    });

    copyFromDay.addEventListener('change', event => {
        const source = event.target.value;
        if (!source || source === state.activeDay) {
            return;
        }
        state.dayValues[state.activeDay] = state.dayValues[source].slice();
        copyFromDay.value = '';
        renderDistributionEditor();
    });

    compareToggle.addEventListener('click', () => {
        if (state.linked) {
            return;
        }
        if (state.ghostDay) {
            state.ghostDay = null;
        } else {
            state.ghostDay = DAYS.find(day => day !== state.activeDay) || null;
        }
        renderDistributionEditor();
    });

    compareDay.addEventListener('change', event => {
        state.ghostDay = event.target.value || null;
        renderDistributionEditor();
    });

    presetButtons.forEach(button => {
        button.addEventListener('click', () => applyPreset(button.dataset.preset));
    });

    resetDistributionBtn.addEventListener('click', resetDistribution);
    normalizeBtn.addEventListener('click', normalizeDistribution);

    document.addEventListener('mousemove', event => {
        if (state.draggingHour === null) {
            return;
        }
        updateBarFromPointer(event.clientY);
    });

    document.addEventListener('mouseup', () => {
        state.draggingHour = null;
    });

    renderDistributionEditor();
}

// Event listeners
calculateBtn.addEventListener('click', handleCalculate);
loadExampleBtn.addEventListener('click', loadExample);
runInvestmentBtn.addEventListener('click', handleInvestmentAnalysis);
runForecastBtn.addEventListener('click', handleForecastScenarios);
runPowerSimBtn.addEventListener('click', handlePowerSimulation);
powerNumChargersInput.addEventListener('change', handleHardwareDesignChange);
powerBaysPerChargerInput.addEventListener('change', handleHardwareDesignChange);
powerMaxKwInput.addEventListener('change', handleHardwareDesignChange);
[invCostPerBayInput, invOpexBayInput, invMarginKwhInput, invDiscountRateInput].forEach(input => {
    input.addEventListener('change', handleFinancialAssumptionChange);
});

document.addEventListener('DOMContentLoaded', () => {
    initDistributionEditor();
    initResultsTabs();
});

// Results tab switching
function initResultsTabs() {
    document.querySelectorAll('.results-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            state.resultsActiveTab = btn.dataset.tab;
            document.querySelectorAll('.results-tab').forEach(b => {
                b.classList.toggle('active', b === btn);
            });
            tabBayRequirements.classList.toggle('hidden', state.resultsActiveTab !== 'demand-capacity');
            tabDistributions.classList.add('hidden');
            tabInvestment.classList.toggle('hidden', state.resultsActiveTab !== 'financial-evaluation');
            tabForecast.classList.add('hidden');
            tabPowerConfig.classList.toggle('hidden', state.resultsActiveTab !== 'hardware-power');
            tabExecutive.classList.toggle('hidden', state.resultsActiveTab !== 'executive-summary');
            if (state.resultsActiveTab === 'demand-capacity' && state.forecastResult) {
                renderForecastResult();
            }
            if (state.resultsActiveTab === 'financial-evaluation' && state.investmentResult) {
                renderInvestmentResult();
            }
            if (state.resultsActiveTab === 'hardware-power' && state.peakPowerNeeds) {
                renderPowerNeeds(state.peakPowerNeeds);
                if (state.powerSimulationResult) {
                    renderPowerSimulationResult(state.powerSimulationResult);
                }
            }
            if (state.resultsActiveTab === 'executive-summary') {
                renderExecutiveSummary();
            }
        });
    });
}

// Display results
function displayResults(result) {
    const dayOrder = Array.isArray(result.day_order) && result.day_order.length > 0
        ? result.day_order
        : [result.active_day || state.activeDay || 'Mon'];

    const dayResults = result.day_results || {
        [dayOrder[0]]: {
            results: result.results,
            peak_bays: result.peak_bays,
            peak_hour: result.peak_hour,
            summary: result.summary
        }
    };

    state.resultSet = {
        dayOrder,
        dayResults,
        overallPeakBays: result.overall_peak_bays ?? result.peak_bays,
        peakDay: result.peak_day || dayOrder[0]
    };

    state.selectedResultDay = dayResults[result.active_day] ? result.active_day : dayOrder[0];
    const initialRecommendedBays = Math.max(1, state.resultSet.overallPeakBays);
    const hardware = PowerSizingService.deriveHardware(
        initialRecommendedBays,
        Number(powerBaysPerChargerInput.value),
        Number(powerMaxKwInput.value)
    );
    siteConfiguration.update({
        recommendedBays: initialRecommendedBays,
        ...hardware,
        userOverrodeBays: false,
        serviceLevel: null,
        servedSessions: null,
        lostSessions: null,
        peakPowerKw: null,
        dailyEnergyKwh: null,
        financialScenario: null,
        forecastRisk: []
    });

    maxBaysDisplay.textContent = state.resultSet.overallPeakBays;
    peakDayDisplay.textContent = state.resultSet.peakDay;
    resultsSummary.classList.remove('hidden');
    resultsTabs.classList.remove('hidden');
    noResults.classList.add('hidden');

    // New demand profile invalidates any previous recommended-bays figure
    state.recommendedBays = null;
    recommendedBaysValueDisplay.textContent = '-';
    recommendedBaysExplanation.textContent = '';
    recommendedBaysExplanation.classList.add('hidden');

    // New demand profile invalidates any previous investment analysis
    state.investmentResult = null;
    investmentSummary.classList.add('hidden');
    investmentResults.classList.add('hidden');
    investmentResults.innerHTML = '';
    clearInvestmentError();

    // New demand profile invalidates any previous forecast scenario run
    state.forecastResult = null;
    forecastSummary.classList.add('hidden');
    forecastTables.classList.add('hidden');
    forecastCharts.classList.add('hidden');
    bayRequirementsForecastSummary.innerHTML = '';
    clearForecastError();

    // Store power needs from calculation
    if (result.peak_power_needs) {
        state.peakPowerNeeds = result.peak_power_needs;
        renderPowerNeeds(result.peak_power_needs);
    }
    if (result.charger_simulation) {
        state.powerSimulationResult = result.charger_simulation;
        renderPowerSimulationResult(result.charger_simulation);
    } else {
        state.powerSimulationResult = null;
        renderPowerSimulationResult(null);
    }

    renderResultsDayPicker();
    renderSelectedDayResults();

    // Automatically run the 10-year forecast using the just-calculated peak bays
    // as the installed bay count, so the outlook appears in the Bays Needed tab.
    forecastBayCountInput.value = String(siteConfiguration.value.installedBays);
    runAutoForecastScenarios();
}

function renderResultsDayPicker() {
    if (!state.resultSet) {
        resultsDayPicker.innerHTML = '';
        return;
    }

    resultsDayPicker.innerHTML = '';
    state.resultSet.dayOrder.forEach(day => {
        const dayResult = state.resultSet.dayResults[day];
        if (!dayResult) {
            return;
        }

        const button = document.createElement('button');
        button.type = 'button';
        button.className = `results-day-chip ${state.selectedResultDay === day ? 'active' : ''}`;
        button.innerHTML = `
            <span class="results-day-chip-label">${day}</span>
            <span class="results-day-chip-value">${dayResult.peak_bays} max bays</span>
        `;
        button.addEventListener('click', () => {
            state.selectedResultDay = day;
            renderResultsDayPicker();
            renderSelectedDayResults();
        });
        resultsDayPicker.appendChild(button);
    });
}

function renderSelectedDayResults() {
    if (!state.resultSet) {
        return;
    }

    const selected = state.resultSet.dayResults[state.selectedResultDay];
    if (!selected) {
        return;
    }

    resultsTableTitle.textContent = `Hourly Breakdown (${state.selectedResultDay})`;
    resultsChartTitle.textContent = `Bays Required by Hour (${state.selectedResultDay})`;

    resultsTbody.innerHTML = '';
    selected.results.forEach(row => {
        const tr = document.createElement('tr');
        const ciLabel = `${row.bays_ci_low.toFixed(1)} - ${row.bays_ci_high.toFixed(1)}`;
        tr.innerHTML = `
            <td>${row.hour}</td>
            <td>${row.sessions}</td>
            <td>${(row.utilisation * 100).toFixed(1)}%</td>
            <td><strong>${row.bays_mean.toFixed(1)}</strong></td>
            <td>${ciLabel}</td>
        `;
        resultsTbody.appendChild(tr);
    });
    resultsTable.classList.remove('hidden');
    resultsChart.classList.remove('hidden');
    drawChart(selected.results);

    if (state.resultsActiveTab === 'distributions') {
        renderDistributionsPanel(selected.soc_samples || [], selected.duration_samples || []);
    }

    if (state.resultsActiveTab === 'investment' && state.investmentResult) {
        renderInvestmentResult();
    }
}

// Draw chart using Canvas
function drawChart(results) {
    const canvas = document.getElementById('chart-canvas');
    const ctx = canvas.getContext('2d');

    // Set canvas size (device-pixel-ratio aware so the chart stays sharp on retina displays)
    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(320, rect.width - 24);
    const height = 360;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const plot = {
        top: 28,
        right: 20,
        bottom: 72,
        left: 74
    };

    const maxBays = Math.max(...results.map(r => r.bays_ci_high ?? r.bays_needed));
    const chartMax = Math.max(1, maxBays);
    const plotWidth = width - plot.left - plot.right;
    const plotHeight = height - plot.top - plot.bottom;
    const dataWidth = plotWidth / 24;
    const scaleY = plotHeight / (chartMax * 1.1);
    const xTickStep = dataWidth < 22 ? 2 : 1;

    // Clear canvas
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, width, height);

    // Draw grid lines
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;
    for (let i = 0; i <= chartMax; i++) {
        const y = height - plot.bottom - (i * scaleY);
        ctx.beginPath();
        ctx.moveTo(plot.left, y);
        ctx.lineTo(width - plot.right, y);
        ctx.stroke();

        // Y-axis labels
        ctx.fillStyle = '#666';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(i.toString(), plot.left - 18, y);
    }

    // Draw bars (median bays needed, with 95% CI error bars around the mean)
    results.forEach((row, index) => {
        const x = plot.left + (index * dataWidth) + (dataWidth * 0.12);
        const barWidth = dataWidth * 0.8;
        const barHeight = row.bays_needed * scaleY;
        const y = height - plot.bottom - barHeight;

        // Bar gradient
        const gradient = ctx.createLinearGradient(0, y, 0, height - plot.bottom);
        gradient.addColorStop(0, '#667eea');
        gradient.addColorStop(1, '#764ba2');

        ctx.fillStyle = gradient;
        ctx.fillRect(x, y, barWidth, barHeight);

        // 95% CI error bar around the mean
        if (typeof row.bays_ci_low === 'number' && typeof row.bays_ci_high === 'number') {
            const ciX = x + barWidth / 2;
            const ciLowY = height - plot.bottom - (row.bays_ci_low * scaleY);
            const ciHighY = height - plot.bottom - (row.bays_ci_high * scaleY);
            const capWidth = barWidth * 0.3;

            ctx.strokeStyle = '#1f1147';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(ciX, ciLowY);
            ctx.lineTo(ciX, ciHighY);
            ctx.moveTo(ciX - capWidth / 2, ciLowY);
            ctx.lineTo(ciX + capWidth / 2, ciLowY);
            ctx.moveTo(ciX - capWidth / 2, ciHighY);
            ctx.lineTo(ciX + capWidth / 2, ciHighY);
            ctx.stroke();
        }

        // Hour label
        if (index % xTickStep === 0) {
            ctx.fillStyle = '#333';
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(index.toString(), x + barWidth / 2, height - plot.bottom + 10);
        }
    });


    // Draw axes
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plot.left, plot.top);
    ctx.lineTo(plot.left, height - plot.bottom);
    ctx.lineTo(width - plot.right, height - plot.bottom);
    ctx.stroke();

    // Y-axis label
    ctx.save();
    ctx.translate(24, height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#333';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Bays Needed', 0, 0);
    ctx.restore();

    // X-axis label
    ctx.fillStyle = '#333';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Hour of Day', width / 2, height - 18);
}

// Histogram chart for distributions tab
function drawHistogram(canvasId, samples, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) {
        return;
    }
    const ctx = canvas.getContext('2d');
    const { binSize, minVal, maxVal, xLabel, yLabel, gradientTop, gradientBottom, formatter, statFormatter } = options;

    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(280, rect.width - 32);
    const height = 280;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const plot = { top: 32, right: 20, bottom: 62, left: 54 };

    const numBins = Math.max(1, Math.ceil((maxVal - minVal) / binSize));
    const bins = Array(numBins).fill(0);
    samples.forEach(v => {
        const idx = Math.min(numBins - 1, Math.floor((v - minVal) / binSize));
        if (idx >= 0) {
            bins[idx]++;
        }
    });

    const maxCount = bins.reduce((m, v) => Math.max(m, v), 1);
    const plotWidth = width - plot.left - plot.right;
    const plotHeight = height - plot.top - plot.bottom;
    const barW = plotWidth / numBins;
    const scaleY = plotHeight / maxCount;

    ctx.fillStyle = '#f9f9f9';
    ctx.fillRect(0, 0, width, height);

    const yStep = Math.max(1, Math.ceil(maxCount / 5));
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;
    for (let y = 0; y <= maxCount; y += yStep) {
        const yPos = height - plot.bottom - y * scaleY;
        ctx.beginPath();
        ctx.moveTo(plot.left, yPos);
        ctx.lineTo(width - plot.right, yPos);
        ctx.stroke();
        ctx.fillStyle = '#666';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(y), plot.left - 6, yPos);
    }

    bins.forEach((count, i) => {
        if (count === 0) {
            return;
        }
        const x = plot.left + i * barW;
        const bh = count * scaleY;
        const y = height - plot.bottom - bh;
        const gradient = ctx.createLinearGradient(0, y, 0, height - plot.bottom);
        gradient.addColorStop(0, gradientTop);
        gradient.addColorStop(1, gradientBottom);
        ctx.fillStyle = gradient;
        ctx.fillRect(x + 1, y, Math.max(1, barW - 2), bh);
    });

    const labelStep = numBins <= 12 ? 1 : Math.ceil(numBins / 12);
    ctx.fillStyle = '#333';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    bins.forEach((_, i) => {
        if (i % labelStep === 0) {
            const x = plot.left + (i + 0.5) * barW;
            ctx.fillText(formatter(minVal + i * binSize), x, height - plot.bottom + 8);
        }
    });

    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plot.left, plot.top);
    ctx.lineTo(plot.left, height - plot.bottom);
    ctx.lineTo(width - plot.right, height - plot.bottom);
    ctx.stroke();

    ctx.save();
    ctx.translate(16, height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#333';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();

    ctx.fillStyle = '#333';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(xLabel, width / 2, height - 14);

    if (samples.length > 0) {
        const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
        const sorted = [...samples].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        ctx.fillStyle = '#667eea';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText(`n=${samples.length}  mean: ${statFormatter(mean)}  median: ${statFormatter(median)}`, width - plot.right, plot.top - 20);
    }
}

function renderDistributionsPanel(socSamples, durationSamples) {
    drawHistogram('soc-chart-canvas', socSamples, {
        binSize: 0.05,
        minVal: 0,
        maxVal: 0.85,
        xLabel: 'Arrival SOC',
        yLabel: 'Sessions',
        gradientTop: '#34d399',
        gradientBottom: '#059669',
        formatter: v => `${Math.round(v * 100)}%`,
        statFormatter: v => `${(v * 100).toFixed(1)}%`
    });

    const maxDuration = durationSamples.reduce((m, v) => Math.max(m, v), 0);
    const durationMax = Math.max(60, Math.ceil(maxDuration / 10) * 10);
    drawHistogram('duration-chart-canvas', durationSamples, {
        binSize: 5,
        minVal: 0,
        maxVal: durationMax,
        xLabel: 'Charging Duration (min)',
        yLabel: 'Sessions',
        gradientTop: '#fb923c',
        gradientBottom: '#ea580c',
        formatter: v => `${Math.round(v)}`,
        statFormatter: v => `${v.toFixed(1)} min`
    });
}

// Investment analysis tab
function showInvestmentError(message) {
    investmentError.textContent = message;
    investmentError.classList.add('show');
}

function clearInvestmentError() {
    investmentError.classList.remove('show');
}

function formatPaybackYears(value, horizon) {
    if (value === null || value === undefined) {
        return 'Never';
    }
    if (value > horizon) {
        return `>${horizon} yrs`;
    }
    return `${value.toFixed(1)} yrs`;
}

async function handleInvestmentAnalysis() {
    clearInvestmentError();

    if (!state.lastProfileConfig || !state.resultSet) {
        showInvestmentError('Run Calculate first to generate a demand profile.');
        return;
    }

    const costPerBay = Number(invCostPerBayInput.value);
    if (!isFinite(costPerBay) || costPerBay <= 0) {
        showInvestmentError('Cost per bay must be a positive number');
        return;
    }
    const marginKwh = Number(invMarginKwhInput.value);
    if (!isFinite(marginKwh) || marginKwh < 0) {
        showInvestmentError('Gross margin per kWh must be zero or positive');
        return;
    }
    const discountRate = Number(invDiscountRateInput.value);
    if (!isFinite(discountRate) || discountRate < 0 || discountRate > 50) {
        showInvestmentError('Discount rate must be between 0 and 50%');
        return;
    }
    const opexBay = Number(invOpexBayInput.value);
    if (!isFinite(opexBay) || opexBay < 0) {
        showInvestmentError('Opex per bay must be zero or positive');
        return;
    }
    const scenarioConfigs = getForecastScenarioConfigsForApi();
    if (!scenarioConfigs) {
        showInvestmentError('Enter valid values for every 10-year scenario assumption.');
        return;
    }

    const recommendedBays = siteConfiguration.value.recommendedBays;
    const installedBays = siteConfiguration.value.installedBays;
    if (!recommendedBays || !installedBays) {
        showInvestmentError('Complete demand and hardware planning before financial evaluation.');
        return;
    }
    // Candidate bay counts are whole chargers: multiples of bays per charger,
    // spanning the recommendation, the installed design and the Year 10 need
    const baysPerCharger = siteConfiguration.value.baysPerCharger || 1;
    const year10Bays = state.forecastResult?.weekly_recommendation?.year10_bays ?? 0;
    const recommendedChargers = Math.ceil(recommendedBays / baysPerCharger);
    const installedChargers = Math.ceil(installedBays / baysPerCharger);
    const minChargers = Math.max(1, Math.min(recommendedChargers - 1, installedChargers));
    const maxChargers = Math.max(
        recommendedChargers + 1, installedChargers, Math.ceil(year10Bays / baysPerCharger)
    );
    const bayMin = minChargers * baysPerCharger;
    const bayMax = maxChargers * baysPerCharger;

    // Analyse the day chosen in the results day picker, using the last profile
    const profile = { ...state.lastProfileConfig };
    if (profile.hourly_editor) {
        profile.hourly_editor = { ...profile.hourly_editor, active_day: state.selectedResultDay };
    }
    const selectedDayValues = state.dayValues[state.selectedResultDay] || getActiveValues();
    const selectedDaySum = selectedDayValues.reduce((a, b) => a + b, 0);
    if (selectedDaySum > 0) {
        profile.hourly_dist = selectedDayValues.map(v => v / selectedDaySum);
    }

    const requestData = {
        profile,
        investment: {
            cost_per_bay: costPerBay,
            gross_margin_per_kwh: marginKwh,
            discount_rate_pct: discountRate,
            opex_per_bay: opexBay,
            horizon_years: 10,
            bay_min: bayMin,
            bay_max: bayMax,
            bay_step: baysPerCharger
        },
        scenario_configs: scenarioConfigs
    };

    try {
        runInvestmentBtn.disabled = true;
        runInvestmentBtn.textContent = 'Analysing...';

        const response = await fetch('/api/investment', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestData)
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || error.error || 'Investment analysis failed');
        }

        state.investmentResult = await response.json();
        const selectedFinancialScenario = FinancialAnalysisService.getSelectedScenario(
            state.investmentResult,
            siteConfiguration.value.selectedForecastScenario,
            siteConfiguration.value.installedBays
        );
        siteConfiguration.update({ financialScenario: selectedFinancialScenario });
        renderInvestmentResult();
    } catch (error) {
        showInvestmentError('Investment analysis error: ' + error.message);
    } finally {
        runInvestmentBtn.disabled = false;
        runInvestmentBtn.textContent = 'Run Investment Analysis';
    }
}

function renderInvestmentResult() {
    const result = state.investmentResult;
    if (!result) {
        return;
    }

    const scenarioGroups = result.scenario_groups || [];
    const horizon = result.inputs?.horizon_years ?? 10;
    const baysPerCharger = siteConfiguration.value.baysPerCharger || 1;
    const recommendedBays = siteConfiguration.value.recommendedBays === null
        ? null
        : Math.ceil(siteConfiguration.value.recommendedBays / baysPerCharger) * baysPerCharger;
    investmentSummary.textContent =
        `Day analysed: ${result.day} · ${result.total_sessions} sessions/day · ` +
        `Each scenario applies its own 10-year demand and charging forecast to the investment cash flows. ` +
        `Bay options are whole chargers (multiples of ${baysPerCharger} bays per charger). Annual margin and net cash flow are Year 1 values; return metrics use all ${horizon} forecast years.` +
        (recommendedBays !== null ? ` The current model recommendation is ${recommendedBays} bays (highlighted).` : '');
    investmentSummary.classList.remove('hidden');

    investmentResults.innerHTML = '';
    scenarioGroups.forEach((group, index) => {
        investmentResults.appendChild(
            createInvestmentScenarioGroup(group, index, horizon, recommendedBays)
        );
    });
    investmentResults.classList.toggle('hidden', scenarioGroups.length === 0);
}

function createInvestmentScenarioGroup(group, index, horizon, recommendedBays) {
    const scenarios = group.scenarios || [];
    const section = document.createElement('section');
    section.className = 'investment-scenario-group';

    const heading = document.createElement('h3');
    heading.textContent = group.scenario_name;
    section.appendChild(heading);

    const description = document.createElement('p');
    description.className = 'investment-note';
    description.textContent =
        `The table and both charts below apply only to the ${group.scenario_name} 10-year forecast.`;
    section.appendChild(description);

    const tableSection = document.createElement('div');
    tableSection.className = 'results-table';
    tableSection.innerHTML = `
        <h4>Bay Count Scenarios</h4>
        <div class="table-wrapper">
            <table>
                <thead>
                    <tr>
                        <th>Bays</th>
                        <th>Capex</th>
                        <th>Served Sessions / Day</th>
                        <th>Lost Sessions / Day</th>
                        <th>Year 1 Annual Margin</th>
                        <th>Year 1 Net Cash Flow</th>
                        <th>Simple Payback</th>
                        <th>IRR (10 yr)</th>
                        <th>Discounted Payback</th>
                        <th>NPV (10 yr)</th>
                    </tr>
                </thead>
                <tbody></tbody>
            </table>
        </div>
    `;
    const tbody = tableSection.querySelector('tbody');
    const detail = document.createElement('div');
    detail.className = 'investment-yearly-detail hidden';

    const selectBays = bays => {
        state.selectedInvestmentBays[group.scenario_name] = bays;
        tbody.querySelectorAll('tr').forEach(row => {
            row.classList.toggle('investment-row-selected', Number(row.dataset.bays) === bays);
        });
        const scenario = scenarios.find(s => s.bays === bays);
        renderYearlyBreakdown(detail, scenario, group.scenario_name);
    };

    scenarios.forEach(s => {
        const tr = document.createElement('tr');
        tr.dataset.bays = String(s.bays);
        tr.classList.add('investment-row-clickable');
        tr.tabIndex = 0;
        tr.title = 'Click to see the year-by-year breakdown';
        if (s.bays === recommendedBays) {
            tr.classList.add('investment-row-recommended');
        }
        tr.innerHTML = `
            <td><strong>${s.bays}</strong></td>
            <td>${gbpFormatter.format(s.capex)}</td>
            <td>${s.served_sessions_per_day.toFixed(1)}</td>
            <td>${s.lost_sessions_per_day.toFixed(1)}</td>
            <td>${gbpFormatter.format(s.annual_gross_margin)}</td>
            <td>${gbpFormatter.format(s.annual_net_cashflow)}</td>
            <td>${formatPaybackYears(s.simple_payback_years, horizon)}</td>
            <td>${s.irr_pct === null ? 'n/a' : s.irr_pct.toFixed(1) + '%'}</td>
            <td>${formatPaybackYears(s.discounted_payback_years, horizon)}</td>
            <td>${gbpFormatter.format(s.npv)}</td>
        `;
        tr.addEventListener('click', () => selectBays(s.bays));
        tr.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                selectBays(s.bays);
            }
        });
        tbody.appendChild(tr);
    });
    section.appendChild(tableSection);
    section.appendChild(detail);

    const previouslySelected = state.selectedInvestmentBays[group.scenario_name];
    if (scenarios.some(s => s.bays === previouslySelected)) {
        selectBays(previouslySelected);
    }

    const charts = document.createElement('div');
    charts.className = 'dist-charts-grid';
    const irrCanvasId = `irr-chart-canvas-${index}`;
    const paybackCanvasId = `payback-chart-canvas-${index}`;
    charts.innerHTML = `
        <div class="dist-chart-section results-chart">
            <h4>IRR vs Number of Bays</h4>
            <canvas id="${irrCanvasId}"></canvas>
        </div>
        <div class="dist-chart-section results-chart">
            <h4>Payback Period vs Number of Bays</h4>
            <canvas id="${paybackCanvasId}"></canvas>
        </div>
    `;
    section.appendChild(charts);

    requestAnimationFrame(() => {
        drawInvestmentLineChart(irrCanvasId, scenarios, [
        { key: 'irr_pct', label: 'IRR (%)', color: '#667eea' }
        ], { yLabel: 'IRR (%)', yFormatter: v => `${v.toFixed(0)}%`, recommendedBays });

        drawInvestmentLineChart(paybackCanvasId, scenarios, [
            { key: 'discounted_payback_years', label: 'Discounted payback', color: '#667eea' },
            { key: 'simple_payback_years', label: 'Simple payback', color: '#f59e0b' }
        ], { yLabel: 'Years', yFormatter: v => v.toFixed(0), recommendedBays });
    });

    return section;
}

// Year-by-year sessions and cash flows for the bay count chosen in the scenario table
function renderYearlyBreakdown(container, scenario, scenarioName) {
    const rows = scenario?.yearly_breakdown;
    if (!rows || rows.length === 0) {
        container.classList.add('hidden');
        container.innerHTML = '';
        return;
    }

    const number = value => Math.round(value).toLocaleString('en-GB');
    const body = rows.map(r => `
        <tr class="${r.year === 0 ? 'investment-yearly-capex' : ''}">
            <td><strong>${r.year === 0 ? '0 (capex)' : r.year}</strong></td>
            <td>${r.year === 0 ? '-' : number(r.served_sessions)}</td>
            <td>${r.year === 0 ? '-' : number(r.lost_sessions)}</td>
            <td>${r.year === 0 ? '-' : gbpFormatter.format(r.gross_margin)}</td>
            <td>${r.year === 0 ? gbpFormatter.format(-r.capex) : gbpFormatter.format(-r.opex)}</td>
            <td>${gbpFormatter.format(r.net_cash_flow)}</td>
            <td>${gbpFormatter.format(r.discounted_cash_flow)}</td>
            <td>${gbpFormatter.format(r.cumulative_discounted_cash_flow)}</td>
        </tr>
    `).join('');

    container.innerHTML = `
        <h4>Year-by-Year Breakdown: ${scenario.bays} Bays (${scenarioName})</h4>
        <div class="table-wrapper">
            <table>
                <thead>
                    <tr>
                        <th>Year</th>
                        <th>Served Sessions</th>
                        <th>Lost Sessions</th>
                        <th>Gross Margin</th>
                        <th>Opex / Capex</th>
                        <th>Gross Cash Flow</th>
                        <th>Discounted Cash Flow</th>
                        <th>Cumulative Discounted</th>
                    </tr>
                </thead>
                <tbody>${body}</tbody>
            </table>
        </div>
    `;
    container.classList.remove('hidden');
}

// Multi-series line chart for investment scenarios (null values render as gaps)
function drawInvestmentLineChart(canvasId, scenarios, seriesDefs, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || scenarios.length === 0) {
        return;
    }
    const ctx = canvas.getContext('2d');

    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(280, rect.width - 32);
    const height = 280;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const plot = { top: 40, right: 20, bottom: 52, left: 58 };

    ctx.fillStyle = '#f9f9f9';
    ctx.fillRect(0, 0, width, height);

    const allValues = [];
    seriesDefs.forEach(def => {
        scenarios.forEach(s => {
            const v = s[def.key];
            if (typeof v === 'number' && isFinite(v)) {
                allValues.push(v);
            }
        });
    });

    if (allValues.length === 0) {
        ctx.fillStyle = '#666';
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('No data for these assumptions', width / 2, height / 2);
        return;
    }

    const maxY = Math.max(...allValues);
    const yLow = Math.min(0, ...allValues);
    const yHigh = maxY > 0 ? maxY * 1.15 : 1;

    const xValues = scenarios.map(s => s.bays);
    const xMin = Math.min(...xValues);
    const xMax = Math.max(...xValues);
    const plotWidth = width - plot.left - plot.right;
    const plotHeight = height - plot.top - plot.bottom;
    const scaleX = xMax > xMin ? plotWidth / (xMax - xMin) : 0;
    const scaleY = plotHeight / (yHigh - yLow);

    const xPos = bays => xMax > xMin
        ? plot.left + (bays - xMin) * scaleX
        : plot.left + plotWidth / 2;
    const yPos = v => height - plot.bottom - (v - yLow) * scaleY;

    // Gridlines and y-axis labels
    const yTicks = 5;
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;
    for (let i = 0; i <= yTicks; i++) {
        const v = yLow + (yHigh - yLow) * (i / yTicks);
        const y = yPos(v);
        ctx.beginPath();
        ctx.moveTo(plot.left, y);
        ctx.lineTo(width - plot.right, y);
        ctx.stroke();
        ctx.fillStyle = '#666';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(options.yFormatter(v), plot.left - 6, y);
    }

    // Recommended bay count marker
    if (typeof options.recommendedBays === 'number' &&
        options.recommendedBays >= xMin && options.recommendedBays <= xMax) {
        const x = xPos(options.recommendedBays);
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(x, plot.top);
        ctx.lineTo(x, height - plot.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#059669';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('recommended', x, plot.top - 4);
    }

    // Series lines and point markers
    seriesDefs.forEach(def => {
        ctx.strokeStyle = def.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        let pen = false;
        scenarios.forEach(s => {
            const v = s[def.key];
            if (typeof v !== 'number' || !isFinite(v)) {
                pen = false;
                return;
            }
            const x = xPos(s.bays);
            const y = yPos(v);
            if (pen) {
                ctx.lineTo(x, y);
            } else {
                ctx.moveTo(x, y);
                pen = true;
            }
        });
        ctx.stroke();

        scenarios.forEach(s => {
            const v = s[def.key];
            if (typeof v !== 'number' || !isFinite(v)) {
                return;
            }
            ctx.fillStyle = def.color;
            ctx.beginPath();
            ctx.arc(xPos(s.bays), yPos(v), 3, 0, Math.PI * 2);
            ctx.fill();
        });
    });

    // Axes
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plot.left, plot.top);
    ctx.lineTo(plot.left, height - plot.bottom);
    ctx.lineTo(width - plot.right, height - plot.bottom);
    ctx.stroke();

    // X-axis ticks and label
    ctx.fillStyle = '#333';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    xValues.forEach(bays => {
        ctx.fillText(String(bays), xPos(bays), height - plot.bottom + 8);
    });
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('Number of Bays', width / 2, height - 14);

    // Y-axis label
    ctx.save();
    ctx.translate(16, height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#333';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.yLabel, 0, 0);
    ctx.restore();

    // Legend (top-right, built right to left)
    let legendX = width - plot.right;
    for (let i = seriesDefs.length - 1; i >= 0; i--) {
        const def = seriesDefs[i];
        ctx.font = '10px sans-serif';
        const labelWidth = ctx.measureText(def.label).width;
        ctx.fillStyle = '#333';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(def.label, legendX, plot.top - 22);
        legendX -= labelWidth + 8;
        ctx.strokeStyle = def.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(legendX - 14, plot.top - 22);
        ctx.lineTo(legendX, plot.top - 22);
        ctx.stroke();
        legendX -= 14 + 14;
    }
}

// 10-Year forecast scenarios tab
const FORECAST_SCENARIO_COLORS = {
    'Government Policy Drift (downside)': '#dc2626',
    'Steady Mandate (base case)': '#667eea',
    'Accelerated Adoption (upside)': '#059669'
};

const FORECAST_SCENARIO_DEFINITIONS = {
    'Government Policy Drift (downside)':
        'Downside case: policy support weakens or stalls, so peak-hour arrivals grow slowly ' +
        '(4-6%/yr), dwell times shrink only slightly and unpredictably (high variance), arrival ' +
        'clustering stays flat, and a growing share of drivers arrive with a low state of charge.',
    'Steady Mandate (base case)':
        'Base case: consistent policy-driven adoption gives strong early growth (12-15%/yr for ' +
        '7 years, then 4-6%/yr), dwell times fall steadily as charging gets faster, and arrivals ' +
        'cluster increasingly around the peak hour.',
    'Accelerated Adoption (upside)':
        'Upside case: rapid EV uptake drives high early growth (18-20%/yr for 5 years, then ' +
        '10-12%/yr), dwell times fall quickly and predictably, arrivals cluster tightly around ' +
        'the peak hour, and drivers increasingly top up earlier (lower arrival state of charge).'
};

function showForecastError(message) {
    forecastError.textContent = message;
    forecastError.classList.add('show');
}

function clearForecastError() {
    forecastError.classList.remove('show');
}

// Keeps the "Recommended Bays" figure (Steady Mandate Year 1) consistent across
// the Bays Needed summary, the 10-Year Forecast bay count, and the Power &
// Chargers deployment defaults.
function applyRecommendedBaysDefaults() {
    if (!state.recommendedBays) {
        return;
    }
    recommendedBaysValueDisplay.textContent = state.recommendedBays;
    const weekly = state.forecastResult?.weekly_recommendation;
    const year10Bays = weekly?.year10_bays;
    const horizon = weekly?.horizon_years ?? 10;
    const plural = n => `bay${n === 1 ? '' : 's'}`;
    let text =
        `The recommendation covers the whole week: for each day, the median required bays under the Steady Mandate Year 1 base case is rounded up, ` +
        `and the busiest day sets the figure (${state.recommendedBays} ${plural(state.recommendedBays)}). ` +
        `It is a separate simulation from the hourly table, so it can differ slightly from the daily max shown (${state.resultSet.overallPeakBays}).`;
    if (year10Bays != null) {
        const growth = year10Bays - state.recommendedBays;
        text += ` Under the same steady-state growth, the busiest day is projected to need ${year10Bays} ${plural(year10Bays)} by Year ${horizon}` +
            (growth > 0
                ? `, ${growth} more than today. Installing ${state.recommendedBays} now would need ${growth} further ${plural(growth)} over time; installing ${year10Bays} now avoids later expansion but raises upfront investment.`
                : `, so no additional bays are expected to be needed.`);
    }
    recommendedBaysExplanation.textContent = text;
    recommendedBaysExplanation.classList.remove('hidden');
    const hardware = siteConfiguration.value.userOverrodeBays
        ? PowerSizingService.deriveFromChargers(
            siteConfiguration.value.chargerCount,
            siteConfiguration.value.baysPerCharger,
            siteConfiguration.value.chargerPowerKw
        )
        : PowerSizingService.deriveHardware(
            state.recommendedBays,
            siteConfiguration.value.baysPerCharger,
            siteConfiguration.value.chargerPowerKw
        );
    siteConfiguration.update({
        recommendedBays: state.recommendedBays,
        ...hardware
    });
}

async function handleForecastScenarios() {
    await runForecastScenarios();
}

async function runAutoForecastScenarios() {
    bayRequirementsForecast.classList.remove('hidden');
    bayRequirementsForecastLoading.classList.remove('hidden');
    await runForecastScenarios();
    bayRequirementsForecastLoading.classList.add('hidden');
}

async function runForecastScenarios() {
    clearForecastError();

    if (!state.lastProfileConfig || !state.resultSet) {
        showForecastError('Run Calculate first to generate a demand profile.');
        return;
    }

    const bayCount = Number(siteConfiguration.value.installedBays || forecastBayCountInput.value);
    if (!isFinite(bayCount) || bayCount < 1) {
        showForecastError('Installed bay count must be a positive number');
        return;
    }

    // Use the day selected in the results day picker as the Year 1 demand profile
    const profile = { ...state.lastProfileConfig };
    if (profile.hourly_editor) {
        profile.hourly_editor = { ...profile.hourly_editor, active_day: state.selectedResultDay };
    }
    const selectedDayValues = state.dayValues[state.selectedResultDay] || getActiveValues();
    const selectedDaySum = selectedDayValues.reduce((a, b) => a + b, 0);
    if (selectedDaySum > 0) {
        profile.hourly_dist = selectedDayValues.map(v => v / selectedDaySum);
    }

    const requestData = {
        profile,
        bay_count: Math.round(bayCount),
        simulation_runs: 10,
        charger_config: {
            num_chargers: Number(powerNumChargersInput.value),
            max_kw_per_charger: Number(powerMaxKwInput.value),
            bays_per_charger: Number(powerBaysPerChargerInput.value)
        },
        scenario_configs: getForecastScenarioConfigsForApi()
    };
    if (!requestData.scenario_configs) {
        showForecastError('Enter valid values for every 10-year scenario assumption.');
        return;
    }

    try {
        runForecastBtn.disabled = true;
        runForecastBtn.textContent = 'Running scenarios...';

        const response = await fetch('/api/forecast-scenarios', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestData)
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || error.error || 'Forecast scenario run failed');
        }

        state.forecastResult = await response.json();
        state.recommendedBays = state.forecastResult.recommended_bays ?? null;
        const baseMetrics = DemandPlanningService.getYearOneMetrics(
            state.forecastResult, BASE_FORECAST_SCENARIO
        );
        applyRecommendedBaysDefaults();
        const currentHardware = siteConfiguration.value;
        const hardwareChangedByRecommendation =
            currentHardware.chargerCount !== requestData.charger_config.num_chargers ||
            currentHardware.chargerPowerKw !== requestData.charger_config.max_kw_per_charger ||
            currentHardware.baysPerCharger !== requestData.charger_config.bays_per_charger;
        if (baseMetrics) {
            siteConfiguration.update({
                serviceLevel: baseMetrics.service_level,
                servedSessions: baseMetrics.total_sessions - baseMetrics.queue_length,
                lostSessions: baseMetrics.queue_length,
                forecastRisk: DemandPlanningService.getYearTenRisk(state.forecastResult)
            });
        }
        if (hardwareChangedByRecommendation) {
            clearTimeout(forecastRecalculationTimer);
            forecastRecalculationTimer = setTimeout(runForecastScenarios, 0);
        }
        renderForecastResult();
        if (state.lastProfileConfig) {
            clearTimeout(powerRecalculationTimer);
            powerRecalculationTimer = setTimeout(handlePowerSimulation, 0);
            clearTimeout(financialRecalculationTimer);
            financialRecalculationTimer = setTimeout(handleInvestmentAnalysis, 0);
        }
    } catch (error) {
        showForecastError('Forecast error: ' + error.message);
    } finally {
        runForecastBtn.disabled = false;
        runForecastBtn.textContent = 'Run 10-Year Forecast';
    }
}

function renderForecastResult() {
    const result = state.forecastResult;
    if (!result) {
        return;
    }

    const rows = result.scenarios || [];
    const grouped = {};
    rows.forEach(row => {
        if (!grouped[row.scenario_name]) {
            grouped[row.scenario_name] = [];
        }
        grouped[row.scenario_name].push(row);
    });
    Object.values(grouped).forEach(scenarioRows => scenarioRows.sort((a, b) => a.year - b.year));

    forecastSummary.innerHTML = '';
    Object.entries(grouped).forEach(([name, scenarioRows]) => {
        const first = scenarioRows[0];
        const last = scenarioRows[scenarioRows.length - 1];
        const color = FORECAST_SCENARIO_COLORS[name] || '#333';
        const p = document.createElement('p');
        p.style.margin = '4px 0';
        p.innerHTML = `<strong style="color:${color}">${name}</strong>: sessions/day ` +
            `${first.total_sessions.toFixed(0)} \u2192 ${last.total_sessions.toFixed(0)} by Year ${last.year}, ` +
            `while the recommended provision grows ${first.required_bays.toFixed(0)} \u2192 ` +
            `${last.required_bays.toFixed(0)} bays. Holding ${result.bay_count} installed bays fixed, the ` +
            `Year ${last.year} service level falls to ${(last.service_level * 100).toFixed(1)}% ` +
            `(${last.queue_length.toFixed(1)} lost sessions/day).`;
        forecastSummary.appendChild(p);
    });
    forecastSummary.classList.remove('hidden');

    forecastTables.innerHTML = '';
    Object.entries(grouped).forEach(([name, scenarioRows]) => {
        const section = document.createElement('div');
        section.className = 'results-table';

        const heading = document.createElement('h3');
        heading.textContent = name;
        section.appendChild(heading);

        const wrapper = document.createElement('div');
        wrapper.className = 'table-wrapper';
        const table = document.createElement('table');
        table.innerHTML = `
            <thead>
                <tr>
                    <th>Year</th>
                    <th>Sessions / Day</th>
                    <th>Peak Arrival Rate</th>
                    <th>Mean Dwell (min)</th>
                    <th>Required Bays</th>
                    <th>Installed Bays</th>
                    <th>Service Level</th>
                    <th>Queue (lost/day)</th>
                </tr>
            </thead>
            <tbody>
                ${scenarioRows.map(row => `
                    <tr>
                        <td>${row.year}</td>
                        <td>${row.total_sessions.toFixed(0)}</td>
                        <td>${row.peak_arrival_rate.toFixed(1)}</td>
                        <td>${row.mean_dwell_time.toFixed(1)}</td>
                        <td><strong>${row.required_bays.toFixed(0)}</strong></td>
                        <td>${row.bay_count}</td>
                        <td>${(row.service_level * 100).toFixed(1)}%</td>
                        <td>${row.queue_length.toFixed(1)}</td>
                    </tr>
                `).join('')}
            </tbody>
        `;
        wrapper.appendChild(table);
        section.appendChild(wrapper);

        const definition = document.createElement('p');
        definition.className = 'investment-note';
        definition.style.marginTop = '10px';
        definition.textContent = FORECAST_SCENARIO_DEFINITIONS[name] || '';
        section.appendChild(definition);

        forecastTables.appendChild(section);
    });
    forecastTables.classList.remove('hidden');

    forecastCharts.classList.remove('hidden');
    const scenarioGroups = Object.entries(grouped).map(([name, scenarioRows]) => ({
        name,
        color: FORECAST_SCENARIO_COLORS[name] || '#333',
        points: scenarioRows
    }));
    drawScenarioLineChart('forecast-sessions-chart-canvas', scenarioGroups, 'total_sessions', {
        yFormatter: v => v.toFixed(0)
    });
    drawScenarioLineChart('forecast-bays-chart-canvas', scenarioGroups, 'required_bays', {
        yFormatter: v => v.toFixed(0)
    });

    renderBayRequirementsForecastPreview(scenarioGroups);
}

// Mirrors the required-bays outlook and summary into the Bay Requirements tab
function renderBayRequirementsForecastPreview(scenarioGroups) {
    bayRequirementsForecastSummary.innerHTML = forecastSummary.innerHTML;
    bayRequirementsForecast.classList.remove('hidden');
    drawScenarioLineChart('bay-requirements-forecast-chart-canvas', scenarioGroups, 'required_bays', {
        yFormatter: v => v.toFixed(0)
    });
}

// Multi-series line chart for 10-year scenario forecasts (x = year)
function drawScenarioLineChart(canvasId, scenarioGroups, valueKey, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || scenarioGroups.length === 0) {
        return;
    }
    const ctx = canvas.getContext('2d');

    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(280, rect.width - 32);
    const height = 280;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const plot = { top: 36, right: 20, bottom: 40, left: 50 };

    ctx.fillStyle = '#f9f9f9';
    ctx.fillRect(0, 0, width, height);

    const allValues = [];
    const allYears = [];
    scenarioGroups.forEach(group => {
        group.points.forEach(point => {
            allValues.push(point[valueKey]);
            allYears.push(point.year);
        });
    });

    if (allValues.length === 0) {
        ctx.fillStyle = '#666';
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('No forecast data', width / 2, height / 2);
        return;
    }

    const yLow = Math.min(0, ...allValues);
    const yHigh = Math.max(...allValues) * 1.15 || 1;
    const xMin = Math.min(...allYears);
    const xMax = Math.max(...allYears);
    const plotWidth = width - plot.left - plot.right;
    const plotHeight = height - plot.top - plot.bottom;
    const scaleX = xMax > xMin ? plotWidth / (xMax - xMin) : 0;
    const scaleY = plotHeight / (yHigh - yLow || 1);

    const xPos = year => xMax > xMin ? plot.left + (year - xMin) * scaleX : plot.left + plotWidth / 2;
    const yPos = v => height - plot.bottom - (v - yLow) * scaleY;

    // Gridlines and y-axis labels
    const yTicks = 5;
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;
    for (let i = 0; i <= yTicks; i++) {
        const v = yLow + (yHigh - yLow) * (i / yTicks);
        const y = yPos(v);
        ctx.beginPath();
        ctx.moveTo(plot.left, y);
        ctx.lineTo(width - plot.right, y);
        ctx.stroke();
        ctx.fillStyle = '#666';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(options.yFormatter(v), plot.left - 6, y);
    }

    // X-axis year labels
    ctx.fillStyle = '#666';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let year = xMin; year <= xMax; year++) {
        ctx.fillText(`Y${year}`, xPos(year), height - plot.bottom + 6);
    }

    // Series lines and point markers
    scenarioGroups.forEach(group => {
        ctx.strokeStyle = group.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        group.points.forEach((point, idx) => {
            const x = xPos(point.year);
            const y = yPos(point[valueKey]);
            if (idx === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        });
        ctx.stroke();

        ctx.fillStyle = group.color;
        group.points.forEach(point => {
            ctx.beginPath();
            ctx.arc(xPos(point.year), yPos(point[valueKey]), 3, 0, Math.PI * 2);
            ctx.fill();
        });
    });

    // Legend
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let legendX = plot.left;
    const legendY = 16;
    scenarioGroups.forEach(group => {
        ctx.fillStyle = group.color;
        ctx.fillRect(legendX, legendY - 5, 10, 10);
        ctx.fillStyle = '#333';
        ctx.fillText(group.name.replace(/ \(.*\)$/, ''), legendX + 14, legendY);
        legendX += ctx.measureText(group.name).width + 30;
    });
}

// Error/Success messages
function showError(message) {
    errorMessage.textContent = message;
    errorMessage.classList.add('show');
}

function showSuccess(message) {
    errorMessage.textContent = message;
    errorMessage.style.background = '#efe';
    errorMessage.style.color = '#0a7;';
    errorMessage.style.borderColor = '#cfc';
    errorMessage.classList.add('show');
    setTimeout(() => clearError(), 3000);
}

function clearError() {
    errorMessage.classList.remove('show');
    errorMessage.style.background = '';
    errorMessage.style.color = '';
    errorMessage.style.borderColor = '';
}

// Power & Charger simulation tab
function showPowerSimError(message) {
    powerSimError.textContent = message;
    powerSimError.classList.add('show');
}

function clearPowerSimError() {
    powerSimError.classList.remove('show');
}

async function handlePowerSimulation() {
    clearPowerSimError();

    if (!state.lastProfileConfig) {
        showPowerSimError('Please click "Calculate" first to generate the site demand profile');
        return;
    }

    const hardware = updateHardwareConfiguration();
    if (!hardware) {
        showPowerSimError('Number of chargers, bays per charger, and charger power must be valid positive numbers.');
        return;
    }
    const { chargerCount: numChargers, chargerPowerKw: maxKw, baysPerCharger } = hardware;
    siteConfiguration.update(hardware);

    if (isNaN(numChargers) || numChargers < 1) {
        showPowerSimError('Number of chargers must be at least 1');
        return;
    }
    if (isNaN(maxKw) || maxKw <= 0) {
        showPowerSimError('Max kW output per charger must be a positive number');
        return;
    }
    if (isNaN(baysPerCharger) || baysPerCharger < 1) {
        showPowerSimError('Bays per charger must be at least 1');
        return;
    }

    const profile = { ...state.lastProfileConfig };
    if (profile.hourly_editor) {
        profile.hourly_editor = { ...profile.hourly_editor, active_day: state.selectedResultDay };
    }
    const selectedDayValues = state.dayValues[state.selectedResultDay] || getActiveValues();
    const selectedDaySum = selectedDayValues.reduce((a, b) => a + b, 0);
    if (selectedDaySum > 0) {
        profile.hourly_dist = selectedDayValues.map(v => v / selectedDaySum);
    }

    const requestData = {
        profile,
        charger_config: {
            num_chargers: numChargers,
            max_kw_per_charger: maxKw,
            bays_per_charger: baysPerCharger
        }
    };

    try {
        runPowerSimBtn.disabled = true;
        runPowerSimBtn.textContent = 'Simulating...';

        const response = await fetch('/api/power-simulation', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestData)
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || error.error || 'Power simulation failed');
        }

        const result = await response.json();
        state.peakPowerNeeds = result.peak_power_needs;
        state.powerSimulationResult = result.charger_simulation;
        siteConfiguration.update({
            peakPowerKw: result.charger_simulation.peak_power_kw,
            gridRequirementKw: result.charger_simulation.peak_power_kw,
            dailyEnergyKwh: result.charger_simulation.total_energy_kwh
        });

        renderPowerNeeds(result.peak_power_needs);
        renderPowerSimulationResult(result.charger_simulation);
    } catch (error) {
        showPowerSimError('Power simulation error: ' + error.message);
    } finally {
        runPowerSimBtn.disabled = false;
        runPowerSimBtn.textContent = 'Refresh Power & Charger Simulation';
    }
}

function renderPowerNeeds(needs) {
    if (!needs) return;
    powerP90Val.textContent = needs.p90_kw.toFixed(1);
    powerP95Val.textContent = needs.p95_kw.toFixed(1);
    powerP99Val.textContent = needs.p99_kw.toFixed(1);

    powerDetailNote.textContent =
        `Values represent peak power per bay evaluating ${needs.concurrent_bays} concurrent bay(s). ` +
        `Single-vehicle peak power percentiles: 90% = ${needs.single_vehicle_p90_kw.toFixed(1)} kW, ` +
        `95% = ${needs.single_vehicle_p95_kw.toFixed(1)} kW, 99% = ${needs.single_vehicle_p99_kw.toFixed(1)} kW ` +
        `(average vehicle peak: ${needs.mean_kw.toFixed(1)} kW).`;
}

function renderPowerSimulationResult(sim) {
    if (!sim) {
        powerSimResults.classList.add('hidden');
        powerSimResults.innerHTML = '';
        return;
    }

    powerSimResults.classList.remove('hidden');
    powerSimResults.innerHTML = `
        <div class="results-summary-grid" style="grid-template-columns: repeat(4, minmax(0, 1fr));">
            <div class="summary-box" style="background: linear-gradient(135deg, #10b981 0%, #059669 100%);">
                <h3>Sessions Extended</h3>
                <div class="summary-value" style="font-size: 2.2em;">${sim.delayed_sessions}</div>
                <small style="opacity: 0.9;">${sim.delayed_sessions_pct}% of total sessions</small>
            </div>
            <div class="summary-box summary-box-muted">
                <h3>Avg Dwell Time</h3>
                <div class="summary-value" style="font-size: 2em;">${sim.avg_constrained_dwell_min.toFixed(1)}m</div>
                <small style="opacity: 0.9;">vs ${sim.avg_unconstrained_dwell_min.toFixed(1)}m baseline</small>
            </div>
            <div class="summary-box summary-box-muted">
                <h3>Avg Dwell Extension</h3>
                <div class="summary-value" style="font-size: 2em;">+${sim.avg_dwell_extension_min.toFixed(1)}m</div>
                <small style="opacity: 0.9;">(+${sim.avg_extension_for_delayed_min.toFixed(1)}m for extended)</small>
            </div>
            <div class="summary-box summary-box-muted">
                <h3>Max Dwell Extension</h3>
                <div class="summary-value" style="font-size: 2em;">+${sim.max_dwell_extension_min.toFixed(1)}m</div>
                <small style="opacity: 0.9;">longest session delay</small>
            </div>
        </div>

        <div style="margin-top: 20px; background: #fff; padding: 20px; border-radius: 10px; border: 1px solid #e2e8f0;">
            <h4 style="font-size: 1.1em; color: #1e293b; margin-bottom: 12px; font-weight: 600;">Hardware & Load Balancing Summary</h4>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; font-size: 0.95em; color: #334155;">
                <div><strong>Deployed Hardware:</strong> ${sim.num_chargers} × ${sim.max_kw_per_charger} kW chargers (${sim.bays_per_charger} bays/charger = ${sim.total_bays} total bays)</div>
                <div><strong>Power-Capped Operating Time:</strong> ${sim.power_capped_minutes.toFixed(1)} mins/day</div>
                <div><strong>Peak Site Power Drawn:</strong> ${sim.peak_power_kw.toFixed(1)} kW</div>
                <div><strong>Total Energy Delivered:</strong> ${sim.total_energy_kwh.toFixed(1)} kWh/day</div>
            </div>
        </div>
    `;
}
