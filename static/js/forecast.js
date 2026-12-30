import {
    recommendedBaysValueDisplay,
    recommendedBaysExplanation,
    bayRequirementsForecast,
    bayRequirementsForecastLoading,
    bayRequirementsForecastSummary,
    forecastBayCountInput,
    runForecastBtn,
    forecastError,
    forecastSummary,
    forecastCharts,
    forecastTables,
    powerNumChargersInput,
    powerMaxKwInput,
    powerBaysPerChargerInput
} from './dom.js';
import { escapeHtml } from './format.js';
import { state, siteConfiguration, timers, BASE_FORECAST_SCENARIO } from './state.js';
import { postJson } from './api.js';
import { onAction } from './bus.js';
import { buildSelectedDayProfile } from './distribution.js';
import { getForecastScenarioConfigsForApi } from './scenario-config.js';
import { handlePowerSimulation } from './power.js';
import { handleInvestmentAnalysis } from './investment.js';
import { FORECAST_SERIES_STYLES, drawScenarioLineChart } from './charts.js';
import { DemandPlanningService, PowerSizingService } from './planning-services.js';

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

export function clearForecastError() {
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

export async function runAutoForecastScenarios() {
    bayRequirementsForecast.classList.remove('hidden');
    bayRequirementsForecastLoading.classList.remove('hidden');
    await runForecastScenarios();
    bayRequirementsForecastLoading.classList.add('hidden');
}

// Runs the forecast for the button, the background chain and timers; errors are
// shown in the forecast panel.
export async function runForecastScenarios(options) {
    clearForecastError();
    try {
        runForecastBtn.disabled = true;
        runForecastBtn.textContent = 'Running scenarios...';
        await requestForecastScenarios(options);
    } catch (error) {
        showForecastError('Forecast error: ' + error.message);
    } finally {
        runForecastBtn.disabled = false;
        runForecastBtn.textContent = 'Run 10-year forecast';
    }
}

// Runs the 10-year forecast and applies its bay recommendation; throws on failure.
// cascade re-runs the forecast if the recommendation changed the hardware and then
// refreshes the power and financial analyses in the background.
export async function requestForecastScenarios({ cascade = true } = {}) {
    if (!state.lastProfileConfig || !state.resultSet) {
        throw new Error('Run Calculate first to generate a demand profile.');
    }

    const bayCount = Number(siteConfiguration.value.installedBays || forecastBayCountInput.value);
    if (!isFinite(bayCount) || bayCount < 1) {
        throw new Error('Installed bay count must be a positive number');
    }

    // Use the day selected in the results day picker as the Year 1 demand profile
    const requestData = {
        profile: buildSelectedDayProfile(),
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
        throw new Error('Enter valid values for every 10-year scenario assumption.');
    }

    state.forecastResult = await postJson('/api/forecast-scenarios', requestData, 'Forecast scenario run failed');
    state.forecastChargerConfig = requestData.charger_config;
    state.recommendedBays = state.forecastResult.recommended_bays ?? null;
    const baseMetrics = DemandPlanningService.getYearOneMetrics(
        state.forecastResult, BASE_FORECAST_SCENARIO
    );
    applyRecommendedBaysDefaults();
    if (baseMetrics) {
        siteConfiguration.update({
            serviceLevel: baseMetrics.service_level,
            servedSessions: baseMetrics.total_sessions - baseMetrics.queue_length,
            lostSessions: baseMetrics.queue_length,
            forecastRisk: DemandPlanningService.getYearTenRisk(state.forecastResult)
        });
    }
    renderForecastResult();
    if (!cascade) {
        return;
    }
    if (forecastHardwareIsStale()) {
        clearTimeout(timers.forecast);
        timers.forecast = setTimeout(runForecastScenarios, 0);
    }
    clearTimeout(timers.power);
    timers.power = setTimeout(handlePowerSimulation, 0);
    clearTimeout(timers.financial);
    timers.financial = setTimeout(handleInvestmentAnalysis, 0);
}

// True when the hardware has changed since the forecast's peak site loads were simulated
export function forecastHardwareIsStale() {
    const used = state.forecastChargerConfig;
    const current = siteConfiguration.value;
    return Boolean(used) && (
        current.chargerCount !== used.num_chargers ||
        current.chargerPowerKw !== used.max_kw_per_charger ||
        current.baysPerCharger !== used.bays_per_charger
    );
}

export function renderForecastResult() {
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

    forecastSummary.replaceChildren();
    Object.entries(grouped).forEach(([name, scenarioRows]) => {
        const first = scenarioRows[0];
        const last = scenarioRows[scenarioRows.length - 1];
        const p = document.createElement('p');
        p.className = 'scenario-line';
        const swatch = document.createElement('span');
        swatch.className = 'legend-line';
        swatch.setAttribute('aria-hidden', 'true');
        swatch.style.borderColor = FORECAST_SERIES_STYLES[name]?.color ?? '';
        swatch.style.borderTopStyle = FORECAST_SERIES_STYLES[name]?.dash ? 'dashed' : 'solid';
        const title = document.createElement('strong');
        title.textContent = name;
        p.append(
            swatch,
            title,
            `: sessions/day ` +
            `${first.total_sessions.toFixed(0)} \u2192 ${last.total_sessions.toFixed(0)} by Year ${last.year}, ` +
            `while the recommended provision grows ${first.required_bays.toFixed(0)} \u2192 ` +
            `${last.required_bays.toFixed(0)} bays. Holding ${result.bay_count} installed bays fixed, the ` +
            `Year ${last.year} service level falls to ${(last.service_level * 100).toFixed(1)}% ` +
            `(${last.queue_length.toFixed(1)} lost sessions/day).`
        );
        forecastSummary.appendChild(p);
    });
    forecastSummary.classList.remove('hidden');

    forecastTables.replaceChildren();
    Object.entries(grouped).forEach(([name, scenarioRows]) => {
        const section = document.createElement('div');
        section.className = 'app-card results-table';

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
                    <th>Sessions / day</th>
                    <th>Peak arrival rate</th>
                    <th>Mean dwell (min)</th>
                    <th>Required bays</th>
                    <th>Installed bays</th>
                    <th>Service level</th>
                    <th>Queue (lost/day)</th>
                </tr>
            </thead>
            <tbody>
                ${scenarioRows.map(row => `
                    <tr>
                        <td>${escapeHtml(row.year)}</td>
                        <td>${row.total_sessions.toFixed(0)}</td>
                        <td>${row.peak_arrival_rate.toFixed(1)}</td>
                        <td>${row.mean_dwell_time.toFixed(1)}</td>
                        <td><strong>${row.required_bays.toFixed(0)}</strong></td>
                        <td>${escapeHtml(row.bay_count)}</td>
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
        definition.textContent = FORECAST_SCENARIO_DEFINITIONS[name] || '';
        section.appendChild(definition);

        forecastTables.appendChild(section);
    });
    forecastTables.classList.remove('hidden');

    forecastCharts.classList.remove('hidden');
    const scenarioGroups = Object.entries(grouped).map(([name, scenarioRows]) => ({
        name,
        ...FORECAST_SERIES_STYLES[name],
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
    bayRequirementsForecastSummary.replaceChildren(
        ...Array.from(forecastSummary.children, node => node.cloneNode(true))
    );
    bayRequirementsForecast.classList.remove('hidden');
    drawScenarioLineChart('bay-requirements-forecast-chart-canvas', scenarioGroups, 'required_bays', {
        yFormatter: v => v.toFixed(0)
    });
}

export function resetForecastView() {
    state.forecastResult = null;
    state.forecastChargerConfig = null;
    forecastSummary.classList.add('hidden');
    forecastTables.classList.add('hidden');
    forecastCharts.classList.add('hidden');
    bayRequirementsForecastSummary.replaceChildren();
    clearForecastError();
}

export function initForecastTab() {
    runForecastBtn.addEventListener('click', handleForecastScenarios);
    onAction('forecast:run', () => runForecastScenarios());
}
