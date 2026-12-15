import {
    invCostPerBayInput,
    invMarginKwhInput,
    invDiscountRateInput,
    invOpexBayInput,
    runInvestmentBtn,
    investmentError,
    investmentSummary,
    investmentResults
} from './dom.js';
import { gbpFormatter, escapeHtml, formatPaybackYears } from './format.js';
import { state, siteConfiguration, timers } from './state.js';
import { postJson } from './api.js';
import { buildSelectedDayProfile } from './distribution.js';
import { getForecastScenarioConfigsForApi } from './scenario-config.js';
import { CHART_COLORS, drawInvestmentLineChart } from './charts.js';
import { FinancialAnalysisService } from './planning-services.js';

function showInvestmentError(message) {
    investmentError.textContent = message;
    investmentError.classList.add('show');
}

export function clearInvestmentError() {
    investmentError.classList.remove('show');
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

    clearTimeout(timers.financial);
    timers.financial = setTimeout(handleInvestmentAnalysis, 250);
}

export async function handleInvestmentAnalysis() {
    clearInvestmentError();
    try {
        runInvestmentBtn.disabled = true;
        runInvestmentBtn.textContent = 'Analysing...';
        await requestInvestmentAnalysis();
    } catch (error) {
        showInvestmentError('Investment analysis error: ' + error.message);
    } finally {
        runInvestmentBtn.disabled = false;
        runInvestmentBtn.textContent = 'Run investment analysis';
    }
}

// The financial assumptions from the inputs; throws if any is invalid.
function readFinancialInputs() {
    const costPerBay = Number(invCostPerBayInput.value);
    if (!isFinite(costPerBay) || costPerBay <= 0) {
        throw new Error('Cost per bay must be a positive number');
    }
    const marginKwh = Number(invMarginKwhInput.value);
    if (!isFinite(marginKwh) || marginKwh < 0) {
        throw new Error('Gross margin per kWh must be zero or positive');
    }
    const discountRate = Number(invDiscountRateInput.value);
    if (!isFinite(discountRate) || discountRate < 0 || discountRate > 50) {
        throw new Error('Discount rate must be between 0 and 50%');
    }
    const opexBay = Number(invOpexBayInput.value);
    if (!isFinite(opexBay) || opexBay < 0) {
        throw new Error('Opex per bay must be zero or positive');
    }
    return {
        cost_per_bay: costPerBay,
        gross_margin_per_kwh: marginKwh,
        discount_rate_pct: discountRate,
        opex_per_bay: opexBay
    };
}

// Builds an /api/investment request. The whole week is analysed (weekdays and
// weekends weighted by how often they occur), so annual figures reflect both.
export function buildInvestmentRequest({ profile, bayMin, bayMax, bayStep, scenarioIds = null }) {
    const scenarioConfigs = getForecastScenarioConfigsForApi();
    if (!scenarioConfigs) {
        throw new Error('Enter valid values for every 10-year scenario assumption.');
    }
    return {
        profile,
        investment: {
            ...readFinancialInputs(),
            horizon_years: 10,
            bay_min: bayMin,
            bay_max: bayMax,
            bay_step: bayStep,
            whole_week: true
        },
        scenario_configs: scenarioConfigs,
        ...(scenarioIds ? { scenario_ids: scenarioIds } : {})
    };
}

// Runs the financial analysis for the current design; throws on failure.
// scenarioIds limits the forecast scenarios evaluated (faster; the result is
// marked partial so the detailed view can complete it later).
export async function requestInvestmentAnalysis({ scenarioIds = null } = {}) {
    if (!state.lastProfileConfig || !state.resultSet) {
        throw new Error('Run Calculate first to generate a demand profile.');
    }

    const recommendedBays = siteConfiguration.value.recommendedBays;
    const installedBays = siteConfiguration.value.installedBays;
    if (!recommendedBays || !installedBays) {
        throw new Error('Complete demand and hardware planning before financial evaluation.');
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

    const requestData = buildInvestmentRequest({
        profile: buildSelectedDayProfile(),
        bayMin: minChargers * baysPerCharger,
        bayMax: maxChargers * baysPerCharger,
        bayStep: baysPerCharger,
        scenarioIds
    });

    state.investmentResult = await postJson('/api/investment', requestData, 'Investment analysis failed');
    state.investmentResultPartial = Boolean(scenarioIds);
    const selectedFinancialScenario = FinancialAnalysisService.getSelectedScenario(
        state.investmentResult,
        siteConfiguration.value.selectedForecastScenario,
        siteConfiguration.value.installedBays
    );
    siteConfiguration.update({ financialScenario: selectedFinancialScenario });
    renderInvestmentResult();
}

export function renderInvestmentResult() {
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
    const analysed = result.day === 'Week'
        ? `Whole week analysed (weekdays and weekends weighted by how often they occur) · average ${result.total_sessions} sessions/day · `
        : `Day analysed: ${result.day} · ${result.total_sessions} sessions/day · `;
    investmentSummary.textContent =
        analysed +
        `Each scenario applies its own 10-year demand and charging forecast to the investment cash flows. ` +
        `Bay options are whole chargers (multiples of ${baysPerCharger} bays per charger). Annual margin and net cash flow are Year 1 values; return metrics use all ${horizon} forecast years.` +
        (recommendedBays !== null ? ` The current model recommendation is ${recommendedBays} bays (highlighted).` : '');
    investmentSummary.classList.remove('hidden');

    investmentResults.replaceChildren();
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
    section.className = 'app-card investment-scenario-group';

    const heading = document.createElement('h3');
    heading.textContent = group.scenario_name;
    section.appendChild(heading);

    const description = document.createElement('p');
    description.className = 'investment-note';
    description.textContent =
        `The table and both charts below apply only to the ${group.scenario_name} 10-year forecast.`;
    section.appendChild(description);

    const tableSection = document.createElement('div');
    tableSection.className = 'scenario-table';
    tableSection.innerHTML = `
        <h4>Bay count scenarios</h4>
        <div class="table-wrapper">
            <table>
                <thead>
                    <tr>
                        <th>Bays</th>
                        <th>Capex</th>
                        <th>Served sessions / day</th>
                        <th>Lost sessions / day</th>
                        <th>Year 1 annual margin</th>
                        <th>Year 1 net cash flow</th>
                        <th>Simple payback</th>
                        <th>IRR (10 yr)</th>
                        <th>Discounted payback</th>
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
            <td><strong>${escapeHtml(s.bays)}</strong></td>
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
        <div class="scenario-chart">
            <h4>IRR by number of bays</h4>
            <canvas id="${irrCanvasId}"></canvas>
        </div>
        <div class="scenario-chart">
            <h4>Payback period by number of bays</h4>
            <canvas id="${paybackCanvasId}"></canvas>
        </div>
    `;
    section.appendChild(charts);

    requestAnimationFrame(() => {
        drawInvestmentLineChart(irrCanvasId, scenarios, [
            { key: 'irr_pct', label: 'IRR (%)', color: CHART_COLORS.accent }
        ], { yLabel: 'IRR (%)', yFormatter: v => `${v.toFixed(0)}%`, recommendedBays });

        drawInvestmentLineChart(paybackCanvasId, scenarios, [
            { key: 'discounted_payback_years', label: 'Discounted payback', color: CHART_COLORS.accent },
            { key: 'simple_payback_years', label: 'Simple payback', color: CHART_COLORS.secondary, dash: '7 5' }
        ], { yLabel: 'Years', yFormatter: v => v.toFixed(0), recommendedBays });
    });

    return section;
}

// Year-by-year sessions and cash flows for the bay count chosen in the scenario table
function renderYearlyBreakdown(container, scenario, scenarioName) {
    const rows = scenario?.yearly_breakdown;
    if (!rows || rows.length === 0) {
        container.classList.add('hidden');
        container.replaceChildren();
        return;
    }

    const number = value => Math.round(value).toLocaleString('en-GB');
    const body = rows.map(r => `
        <tr class="${r.year === 0 ? 'investment-yearly-capex' : ''}">
            <td><strong>${r.year === 0 ? '0 (capex)' : escapeHtml(r.year)}</strong></td>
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
        <h4>Year-by-year breakdown: ${escapeHtml(scenario.bays)} bays (${escapeHtml(scenarioName)})</h4>
        <div class="table-wrapper">
            <table>
                <thead>
                    <tr>
                        <th>Year</th>
                        <th>Served sessions</th>
                        <th>Lost sessions</th>
                        <th>Gross margin</th>
                        <th>Opex / capex</th>
                        <th>Gross cash flow</th>
                        <th>Discounted cash flow</th>
                        <th>Cumulative discounted</th>
                    </tr>
                </thead>
                <tbody>${body}</tbody>
            </table>
        </div>
    `;
    container.classList.remove('hidden');
}

export function initInvestmentTab() {
    runInvestmentBtn.addEventListener('click', handleInvestmentAnalysis);
    [invCostPerBayInput, invOpexBayInput, invMarginKwhInput, invDiscountRateInput].forEach(input => {
        input.addEventListener('change', handleFinancialAssumptionChange);
    });
}
