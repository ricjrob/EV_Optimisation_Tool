import {
    calculateBtn,
    resultsSummary,
    resultsTabs,
    resultsTable,
    resultsChart,
    noResults,
    maxBaysDisplay,
    peakDayDisplay,
    recommendedBaysValueDisplay,
    recommendedBaysExplanation,
    resultsDayPicker,
    resultsTableTitle,
    resultsChartTitle,
    resultsTbody,
    investmentSummary,
    investmentResults,
    forecastBayCountInput,
    powerMaxKwInput,
    powerBaysPerChargerInput
} from './dom.js';
import { escapeHtml } from './format.js';
import { state, siteConfiguration } from './state.js';
import { postJson } from './api.js';
import { showError, clearError } from './messages.js';
import {
    getEffectiveTotalSessions,
    getActiveDayDistributionForApi,
    getEffectiveSimulationRuns,
    exportHourlyEditorPayload
} from './distribution.js';
import { getCurvePresetForApi } from './curve-preset.js';
import { drawChart, drawHistogram } from './charts.js';
import { renderPowerNeeds, renderPowerSimulationResult } from './power.js';
import { clearInvestmentError, renderInvestmentResult } from './investment.js';
import { resetForecastView, runAutoForecastScenarios } from './forecast.js';
import { PowerSizingService } from './planning-services.js';

// Runs the demand calculation for the current editor profile; throws on invalid
// input or API failure. autoForecast starts the dependent forecast/power/financial
// chain in the background (the detailed view's behaviour); the site appraisal
// runs those steps itself.
export async function runCalculation({ autoForecast = true, seed = null } = {}) {
    const totalSessions = getEffectiveTotalSessions();
    if (isNaN(totalSessions) || totalSessions < 1) {
        throw new Error('Total sessions must be a positive number');
    }

    const hourlyDist = getActiveDayDistributionForApi();
    if (!hourlyDist) {
        throw new Error('Distribution cannot be all zeros');
    }

    const simulationRuns = getEffectiveSimulationRuns();
    const curvePreset = getCurvePresetForApi();
    if (!curvePreset) {
        throw new Error('Every charging curve parameter must be a valid number');
    }

    const requestData = {
        profile: {
            total_sessions: totalSessions,
            hourly_dist: hourlyDist,
            hourly_editor: exportHourlyEditorPayload(),
            charge_curve_id: 'dc_fast',
            curve_preset: curvePreset,
            simulation_runs: simulationRuns,
            ...(seed === null ? {} : { seed })
        }
    };
    state.lastProfileConfig = requestData.profile;

    const result = await postJson('/api/calculate', requestData, 'Calculation failed');
    displayResults(result, { autoForecast });
}

export async function handleCalculate() {
    clearError();
    // Demand edited in the detailed view no longer matches the site appraisal inputs
    if (state.appraisal) {
        state.appraisal.stale = true;
    }

    try {
        calculateBtn.disabled = true;
        calculateBtn.textContent = 'Calculating...';
        await runCalculation();
    } catch (error) {
        showError('Calculation error: ' + error.message);
    } finally {
        calculateBtn.disabled = false;
        calculateBtn.textContent = 'Calculate';
    }
}

function displayResults(result, { autoForecast = true } = {}) {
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
    state.investmentResultPartial = false;
    state.sensitivity = null;
    investmentSummary.classList.add('hidden');
    investmentResults.classList.add('hidden');
    investmentResults.replaceChildren();
    clearInvestmentError();

    // New demand profile invalidates any previous forecast scenario run
    resetForecastView();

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
    if (autoForecast) {
        runAutoForecastScenarios();
    }
}

// Redraws the hourly results (charts are sized to their container, so they are
// redrawn when the detailed view becomes visible).
export function refreshBayResults() {
    if (!state.resultSet) {
        return;
    }
    renderResultsDayPicker();
    renderSelectedDayResults();
}

function renderResultsDayPicker() {
    resultsDayPicker.replaceChildren();
    if (!state.resultSet) {
        return;
    }

    state.resultSet.dayOrder.forEach(day => {
        const dayResult = state.resultSet.dayResults[day];
        if (!dayResult) {
            return;
        }

        const button = document.createElement('button');
        button.type = 'button';
        button.className = `results-day-chip ${state.selectedResultDay === day ? 'active' : ''}`;
        const label = document.createElement('span');
        label.className = 'results-day-chip-label';
        label.textContent = day;
        const value = document.createElement('span');
        value.className = 'results-day-chip-value';
        value.textContent = `${dayResult.peak_bays} max bays`;
        button.append(label, value);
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

    resultsTbody.replaceChildren();
    selected.results.forEach(row => {
        const tr = document.createElement('tr');
        const ciLabel = `${row.bays_ci_low.toFixed(1)} - ${row.bays_ci_high.toFixed(1)}`;
        tr.innerHTML = `
            <td>${escapeHtml(row.hour)}</td>
            <td>${escapeHtml(row.sessions)}</td>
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

export function initBaysTab() {
    calculateBtn.addEventListener('click', handleCalculate);
}
