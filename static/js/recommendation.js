// The recommendation screen: verdict, headline figures, demand what-if, the three
// bay options and the 10-year outlook, all in plain English.
import {
    recSiteName,
    recSiteSummary,
    recStaleNotice,
    recProgress,
    recProgressSteps,
    recError,
    recContent,
    recVerdict,
    recTitle,
    recHardware,
    recMetrics,
    recBudgetNote,
    recNarrative,
    recAssumptions,
    recOptions,
    recOutlookTitle,
    recOutlookText,
    recOutlookChart,
    demandCaseButtons,
    printSummaryBtn,
    saveAppraisalBtn,
    recSaveStatus,
    recSaveStatusText
} from './dom.js';
import {
    state,
    siteConfiguration,
    DEMAND_CASES,
    GROWTH_CASE_LABELS,
    BASE_FORECAST_SCENARIO,
    BASE_FORECAST_SCENARIO_ID
} from './state.js';
import { escapeHtml, gbpFormatter, formatCompactGbp, formatPaybackPlain } from './format.js';
import { postJson } from './api.js';
import { buildInvestmentRequest } from './investment.js';
import { InvestmentVerdictService, SiteOptionsService } from './planning-services.js';
import { onViewShown } from './views.js';

const HORIZON_YEARS = 10;

export const PROGRESS_STEPS = [
    'Working out how busy the site gets',
    'Testing 10 years of EV growth',
    'Sizing chargers and the grid connection',
    'Calculating costs and returns'
];

const OPTION_SUMMARIES = {
    lean: 'Lowest upfront cost.',
    balanced: 'Sized for today’s demand.',
    future: 'Sized for expected demand in Year 10.'
};

const OUTLOOK_SERIES = [
    { name: 'Government Policy Drift (downside)', color: '#6b7771', dash: '7 5' },
    { name: 'Accelerated Adoption (upside)', color: '#c2410c', dash: null },
    { name: BASE_FORECAST_SCENARIO, color: '#0b6e5f', dash: null }
];

let progressStep = 0;
let failureMessage = '';

// Called by the appraisal as each calculation step starts
export function setProgressStep(index) {
    progressStep = index;
    failureMessage = '';
    renderRecommendation();
}

export function setRecommendationError(message) {
    failureMessage = message;
    renderRecommendation();
}

function plural(count, word) {
    return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function servedOutOf100(scenario) {
    const total = scenario.served_sessions_per_day + scenario.lost_sessions_per_day;
    return total > 0 ? Math.round((100 * scenario.served_sessions_per_day) / total) : 100;
}

function formatDriversTurnedAway(lostPerDay) {
    if (lostPerDay < 0.5) {
        return 'Fewer than 1 a day';
    }
    return `About ${Math.round(lostPerDay)} a day`;
}

function formatPence(poundsPerKwh) {
    return poundsPerKwh < 1
        ? `${Math.round(poundsPerKwh * 100)}p`
        : `£${poundsPerKwh.toFixed(2)}`;
}

function forecastRowsByScenario() {
    const grouped = {};
    (state.forecastResult?.scenarios || []).forEach(row => {
        (grouped[row.scenario_name] ||= []).push(row);
    });
    Object.values(grouped).forEach(rows => rows.sort((a, b) => a.year - b.year));
    return grouped;
}

// Everything the screen needs from the completed analyses, or null if incomplete
function collectRecommendationData() {
    const config = siteConfiguration.value;
    const group = state.investmentResult?.scenario_groups?.find(
        g => g.scenario_name === BASE_FORECAST_SCENARIO
    );
    const installedBays = config.installedBays;
    const base = group?.scenarios.find(s => s.bays === installedBays);
    if (!base || !state.forecastResult) {
        return null;
    }
    const forecastRows = forecastRowsByScenario();
    const year10Bays = state.forecastResult.weekly_recommendation?.year10_bays ?? 0;
    return {
        config,
        installedBays,
        base,
        forecastRows,
        options: SiteOptionsService.getOptions(
            group.scenarios, installedBays, config.baysPerCharger, year10Bays
        )
    };
}

// Lower/higher demand results are cached against the investment result they vary
function currentSensitivity() {
    const installedBays = siteConfiguration.value.installedBays;
    if (!state.sensitivity ||
        state.sensitivity.base !== state.investmentResult ||
        state.sensitivity.installedBays !== installedBays) {
        state.sensitivity = { base: state.investmentResult, installedBays, low: null, high: null };
    }
    return state.sensitivity;
}

function scaledProfile(factor) {
    const profile = JSON.parse(JSON.stringify(state.lastProfileConfig));
    if (profile.hourly_editor) {
        Object.keys(profile.hourly_editor.days).forEach(day => {
            profile.hourly_editor.days[day] = profile.hourly_editor.days[day].map(v => v * factor);
        });
    }
    profile.total_sessions = Math.max(1, Math.round(profile.total_sessions * factor));
    return profile;
}

// Starts (or reuses) the lower/higher demand run; resolves when it has finished
function loadSensitivity(caseId) {
    const sensitivity = currentSensitivity();
    if (!sensitivity[caseId]) {
        sensitivity[caseId] = { status: 'loading' };
        sensitivity[caseId].promise = runSensitivity(sensitivity, caseId);
    }
    return sensitivity[caseId].promise;
}

async function runSensitivity(sensitivity, caseId) {
    try {
        const factor = DEMAND_CASES.find(c => c.id === caseId).factor;
        const bays = sensitivity.installedBays;
        const request = buildInvestmentRequest({
            profile: scaledProfile(factor),
            bayMin: bays,
            bayMax: bays,
            bayStep: 1,
            scenarioIds: [BASE_FORECAST_SCENARIO_ID]
        });
        const result = await postJson('/api/investment', request, 'Investment analysis failed');
        Object.assign(sensitivity[caseId], { status: 'ready', scenario: result.scenario_groups[0].scenarios[0] });
    } catch (error) {
        Object.assign(sensitivity[caseId], { status: 'error', error: error.message });
    }
    if (state.sensitivity === sensitivity && state.demandCase === caseId) {
        renderRecommendation();
    }
}

// Runs the lower and higher demand cases in the background after an appraisal
export async function prefetchSensitivity() {
    await loadSensitivity('low');
    await loadSensitivity('high');
}

function renderHeading() {
    const appraisal = state.appraisal;
    recSiteName.textContent = appraisal?.siteName || 'Your site';
    if (!appraisal) {
        recSiteSummary.textContent = '';
        return;
    }
    const sessions = appraisal.weekday === appraisal.weekend
        ? `${appraisal.weekday.toLocaleString('en-GB')} charging sessions a day`
        : `${appraisal.weekday.toLocaleString('en-GB')} charging sessions a day on weekdays, ` +
          `${appraisal.weekend.toLocaleString('en-GB')} at weekends`;
    recSiteSummary.textContent = `${appraisal.siteTypeLabel} · ${sessions}`;
}

function renderProgress() {
    recProgressSteps.replaceChildren(...PROGRESS_STEPS.map((label, index) => {
        const item = document.createElement('li');
        const status = index < progressStep ? 'done' : index === progressStep ? 'active' : 'waiting';
        item.className = `progress-step progress-step-${status}`;
        const marker = document.createElement('span');
        marker.className = 'progress-marker';
        marker.setAttribute('aria-hidden', 'true');
        const text = document.createElement('span');
        text.textContent = label;
        const statusText = document.createElement('span');
        statusText.className = 'visually-hidden';
        statusText.textContent = status === 'done' ? ' (done)' : status === 'active' ? ' (in progress)' : '';
        item.append(marker, text, statusText);
        return item;
    }));
}

function renderDemandToggle(caseId, busy) {
    demandCaseButtons.forEach(button => {
        const active = button.dataset.demandCase === caseId;
        button.setAttribute('aria-pressed', String(active));
        button.classList.toggle('active', active);
    });
    recMetrics.setAttribute('aria-busy', String(busy));
}

function narrativeFor(data, scenario, verdict, caseId) {
    const bays = plural(data.installedBays, 'bay');
    const payback = scenario.discounted_payback_years;
    const prefix = caseId === 'low'
        ? 'If demand is 20% lower than expected, '
        : caseId === 'high' ? 'If demand is 20% higher than expected, ' : '';
    const opening = payback !== null && payback <= HORIZON_YEARS
        ? `${bays} cost ${gbpFormatter.format(scenario.capex)} and earn that back in about ${payback.toFixed(1)} years.`
        : `${bays} cost ${gbpFormatter.format(scenario.capex)} and do not earn that back within ${HORIZON_YEARS} years.`;
    const parts = [
        prefix ? prefix + opening : opening,
        scenario.npv >= 0
            ? `Over ${HORIZON_YEARS} years they add about ${formatCompactGbp(scenario.npv)} of value in today’s money.`
            : `Over ${HORIZON_YEARS} years they lose about ${formatCompactGbp(-scenario.npv)} in today’s money.`,
        servedOutOf100(scenario) >= 99
            ? 'Almost every driver finds a free bay, even at the busiest times.'
            : `${servedOutOf100(scenario)} in every 100 drivers find a free bay.`
    ];

    if (verdict.id === 'not-viable') {
        parts.push('At these costs and this level of demand the site does not pay back. Check the demand estimate and the cost assumptions, or compare the smaller option below.');
    } else if (verdict.id === 'marginal') {
        parts.push(`It takes more than ${InvestmentVerdictService.STRONG_PAYBACK_YEARS} years to earn the money back, so returns depend on demand holding up.`);
    }
    const lean = data.options.find(option => option.id === 'lean');
    if (caseId === 'expected' && lean && lean.scenario.npv > scenario.npv) {
        const leanYear = SiteOptionsService.yearOutgrown(data.forecastRows[BASE_FORECAST_SCENARIO] || [], lean.bays);
        const tradeOff = leanYear === 1
            ? 'it is already short of bays at the busiest times'
            : leanYear
                ? `expected demand outgrows it around Year ${leanYear}`
                : 'it turns more drivers away';
        parts.push(
            `The Lean option (${plural(lean.bays, 'bay')}) costs less and is worth more over ${HORIZON_YEARS} years, but ${tradeOff}.`
        );
    }
    if (caseId === 'high' && servedOutOf100(scenario) < 95 && data.options.some(o => o.id === 'future')) {
        parts.push('At this level of demand, the Future-proof option would turn fewer drivers away.');
    }
    return parts.join(' ');
}

function renderBudgetNote(data, scenario) {
    const budget = state.appraisal?.budget;
    recBudgetNote.classList.toggle('hidden', !budget);
    if (!budget) {
        return;
    }
    const over = scenario.capex > budget;
    recBudgetNote.classList.toggle('budget-over', over);
    if (!over) {
        recBudgetNote.textContent = `Within your ${gbpFormatter.format(budget)} budget.`;
        return;
    }
    const affordable = data.options
        .filter(option => option.scenario.capex <= budget)
        .sort((a, b) => b.bays - a.bays)[0];
    recBudgetNote.textContent = `This is above your ${gbpFormatter.format(budget)} budget. ` + (affordable
        ? `The ${affordable.name} option (${plural(affordable.bays, 'bay')}, ${gbpFormatter.format(affordable.scenario.capex)}) fits within it.`
        : 'None of the options below fits within it.');
}

function metricHtml(label, value, explanation) {
    return `
        <div class="rec-metric">
            <span class="rec-metric-label">${escapeHtml(label)}</span>
            <span class="rec-metric-value">${escapeHtml(value)}</span>
            <span class="rec-metric-explain">${escapeHtml(explanation)}</span>
        </div>`;
}

function renderCard(data) {
    const caseId = state.demandCase;
    let scenario = data.base;
    let pending = false;
    let failed = null;
    if (caseId !== 'expected') {
        const entry = currentSensitivity()[caseId];
        if (!entry) {
            loadSensitivity(caseId);
            pending = true;
        } else if (entry.status === 'loading') {
            pending = true;
        } else if (entry.status === 'error') {
            failed = entry.error;
        } else {
            scenario = entry.scenario;
        }
    }
    renderDemandToggle(caseId, pending);

    const { config, installedBays } = data;
    recTitle.textContent = `Install ${plural(installedBays, 'charging bay')}`;
    recHardware.textContent =
        `${plural(config.chargerCount, 'charger')} at ${config.chargerPowerKw.toLocaleString('en-GB')} kW each` +
        (config.peakPowerKw === null
            ? '.'
            : `, with a peak site load of about ${Math.round(config.peakPowerKw).toLocaleString('en-GB')} kW to plan the grid connection around.`);

    const demand = DEMAND_CASES.find(c => c.id === caseId);
    if (pending || failed) {
        recVerdict.className = 'verdict verdict-pending';
        recVerdict.textContent = pending ? 'Recalculating…' : 'Not available';
        recMetrics.innerHTML = [
            ['Upfront cost', gbpFormatter.format(scenario.capex), `${plural(installedBays, 'bay')} at ${gbpFormatter.format(config.capexPerBay)} each.`],
            ['Pays back in', '…', 'Time to earn the investment back, allowing for the cost of money.'],
            ['10-year value', '…', 'Profit over 10 years after repaying the investment, in today’s money.'],
            ['Drivers who find a free bay', '…', 'In Year 1, across the whole week.']
        ].map(args => metricHtml(...args)).join('');
        recNarrative.textContent = pending
            ? `Recalculating with demand ${demand.label.toLowerCase()}…`
            : `We couldn’t recalculate with demand ${demand.label.toLowerCase()}: ${failed}`;
        recBudgetNote.classList.add('hidden');
        return;
    }

    const verdict = InvestmentVerdictService.classify(scenario, HORIZON_YEARS);
    recVerdict.className = `verdict verdict-${verdict.id}`;
    recVerdict.textContent = verdict.label;
    recMetrics.innerHTML = [
        metricHtml('Upfront cost', gbpFormatter.format(scenario.capex),
            `${plural(installedBays, 'bay')} at ${gbpFormatter.format(config.capexPerBay)} each.`),
        metricHtml('Pays back in', formatPaybackPlain(scenario.discounted_payback_years, HORIZON_YEARS),
            'Time to earn the investment back, allowing for the cost of money.'),
        metricHtml('10-year value', formatCompactGbp(scenario.npv), scenario.npv >= 0
            ? 'Profit over 10 years after repaying the investment, in today’s money.'
            : 'Loss over 10 years after repaying the investment, in today’s money.'),
        metricHtml('Drivers who find a free bay', `${servedOutOf100(scenario)} in 100`,
            'In Year 1, across the whole week. The rest arrive when every bay is busy.')
    ].join('');
    recNarrative.textContent = narrativeFor(data, scenario, verdict, caseId);
    renderBudgetNote(data, scenario);
}

function renderAssumptions() {
    const config = siteConfiguration.value;
    recAssumptions.textContent =
        `Assumes ${gbpFormatter.format(config.capexPerBay)} per bay installed, ` +
        `${formatPence(config.grossMarginPerKwh)} profit per kWh sold, ` +
        `${gbpFormatter.format(config.opexPerBay)} running cost per bay a year ` +
        `and a cost of money of ${config.discountRate}% a year.`;
}

function renderOptions(data) {
    const budget = state.appraisal?.budget;
    const expectedRows = data.forecastRows[BASE_FORECAST_SCENARIO] || [];
    recOptions.innerHTML = data.options.map(option => {
        const s = option.scenario;
        const verdict = InvestmentVerdictService.classify(s, HORIZON_YEARS);
        const outgrown = SiteOptionsService.yearOutgrown(expectedRows, option.bays);
        const growth = outgrown === 1
            ? 'Below the size the busiest days need.'
            : outgrown
                ? `Expected demand outgrows it around Year ${outgrown}.`
                : `Enough for expected growth to Year ${HORIZON_YEARS}.`;
        const recommended = option.id === 'balanced';
        const overBudget = budget && s.capex > budget;
        return `
            <article class="option-card${recommended ? ' option-card-recommended' : ''}">
                <div class="option-card-header">
                    <h3>${escapeHtml(option.name)}</h3>
                    ${recommended ? '<span class="option-tag">Recommended</span>' : ''}
                </div>
                <p class="option-bays">${escapeHtml(plural(option.bays, 'bay'))}</p>
                <p class="option-summary">${escapeHtml(OPTION_SUMMARIES[option.id])} ${escapeHtml(growth)}</p>
                <div class="option-chips">
                    <span class="verdict verdict-small verdict-${verdict.id}">${escapeHtml(verdict.label)}</span>
                    ${overBudget ? '<span class="option-over-budget">Over budget</span>' : ''}
                </div>
                <dl class="option-figures">
                    <div><dt>Upfront cost</dt><dd>${escapeHtml(gbpFormatter.format(s.capex))}</dd></div>
                    <div><dt>Pays back in</dt><dd>${escapeHtml(formatPaybackPlain(s.discounted_payback_years, HORIZON_YEARS))}</dd></div>
                    <div><dt>10-year value</dt><dd>${escapeHtml(formatCompactGbp(s.npv))}</dd></div>
                    <div><dt>Drivers turned away</dt><dd>${escapeHtml(formatDriversTurnedAway(s.lost_sessions_per_day))}</dd></div>
                </dl>
            </article>`;
    }).join('');
}

function niceAxisMax(value) {
    const step = value <= 12 ? 2 : value <= 30 ? 5 : value <= 60 ? 10 : 20;
    return { max: Math.max(step, Math.ceil(value / step) * step), step };
}

// SVG line chart of bays needed per year for each growth case against the installed bays
function outlookChartSvg(series, installedBays, expansionYear) {
    const width = 640;
    const height = 280;
    const plot = { left: 44, right: 16, top: 32, bottom: 44 };
    const allValues = series.flatMap(s => s.values);
    const { max, step } = niceAxisMax(Math.max(installedBays, ...allValues));
    const x = year => plot.left + ((year - 1) / (HORIZON_YEARS - 1)) * (width - plot.left - plot.right);
    const y = value => plot.top + (1 - value / max) * (height - plot.top - plot.bottom);
    const bottom = y(0);

    const gridLines = [];
    for (let tick = 0; tick <= max; tick += step) {
        gridLines.push(
            `<line x1="${plot.left}" y1="${y(tick)}" x2="${width - plot.right}" y2="${y(tick)}" stroke="${tick === 0 ? '#b9c2bd' : '#edf0ee'}"/>` +
            `<text x="${plot.left - 8}" y="${y(tick) + 4}" text-anchor="end">${tick}</text>`
        );
    }
    const yearLabels = Array.from({ length: HORIZON_YEARS }, (_, i) => i + 1)
        .map(year => `<text x="${x(year)}" y="${height - 20}" text-anchor="middle">${year}</text>`);
    yearLabels.push(
        `<text x="${(plot.left + width - plot.right) / 2}" y="${height - 2}" text-anchor="middle">Year</text>`,
        `<text x="${plot.left - 8}" y="${plot.top - 18}" text-anchor="end">Bays</text>`
    );
    const lines = series.map(s => {
        const points = s.values.map((value, i) => `${x(i + 1).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
        return `<polyline points="${points}" fill="none" stroke="${s.color}" stroke-width="${s.emphasis ? 3.5 : 3}" stroke-linejoin="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`;
    });
    let marker = '';
    const expected = series.find(s => s.emphasis);
    if (expansionYear && expected) {
        const mx = x(expansionYear);
        const my = y(expected.values[expansionYear - 1]);
        const anchor = expansionYear > 7 ? 'end' : 'start';
        const dx = anchor === 'end' ? -10 : 10;
        marker = `<circle cx="${mx}" cy="${my}" r="6" fill="#fff" stroke="#0b6e5f" stroke-width="3"/>` +
            `<text x="${mx + dx}" y="${my - 10}" text-anchor="${anchor}" class="outlook-marker-label">More bays needed ~Year ${expansionYear}</text>`;
    }

    const describe = series.map(s => `${s.label}: ${s.values[0]} bays in Year 1, ${s.values[HORIZON_YEARS - 1]} by Year ${HORIZON_YEARS}`).join('. ');
    return `
        <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(`Bays needed each year. ${describe}. ${installedBays} bays installed.`)}">
            <rect x="${plot.left}" y="${y(installedBays)}" width="${width - plot.left - plot.right}" height="${bottom - y(installedBays)}" fill="#e3f1ec"/>
            <g class="outlook-axis">${gridLines.join('')}${yearLabels.join('')}</g>
            <line x1="${plot.left}" y1="${y(installedBays)}" x2="${width - plot.right}" y2="${y(installedBays)}" stroke="#16211c" stroke-width="2"/>
            ${lines.join('')}
            ${marker}
        </svg>`;
}

// Bays needed by each year: the most needed in any year so far. Smooths
// year-to-year simulation noise; capacity built for a peak stays needed.
function baysNeededByYear(rows) {
    return rows.reduce((needed, row) => {
        needed.push(Math.max(Math.ceil(row.required_bays), needed.at(-1) ?? 0));
        return needed;
    }, []);
}

function summariseScenario(scenario) {
    const verdict = InvestmentVerdictService.classify(scenario, HORIZON_YEARS);
    return {
        capex: scenario.capex,
        paybackYears: scenario.discounted_payback_years,
        npv: scenario.npv,
        servedOutOf100: servedOutOf100(scenario),
        lostPerDay: scenario.lost_sessions_per_day,
        verdictId: verdict.id,
        verdictLabel: verdict.label
    };
}

// A self-contained record of the current appraisal (inputs and headline results)
// for saving and comparing, or null if there is no complete, up-to-date result.
// Waits for the lower/higher demand runs so they are included.
export async function buildAppraisalSnapshot() {
    if (!state.appraisal || state.appraisal.stale || state.appraisalRunning || !collectRecommendationData()) {
        return null;
    }
    const investmentResult = state.investmentResult;
    await Promise.all([loadSensitivity('low'), loadSensitivity('high')]);
    const data = collectRecommendationData();
    if (!data || state.investmentResult !== investmentResult) {
        return null;
    }
    const { config, installedBays } = data;
    const expectedRows = data.forecastRows[BASE_FORECAST_SCENARIO] || [];
    const sensitivity = currentSensitivity();
    const demandCase = caseId => (sensitivity[caseId]?.status === 'ready'
        ? summariseScenario(sensitivity[caseId].scenario)
        : null);
    const appraisal = state.appraisal;
    return {
        id: appraisal.id,
        siteName: appraisal.siteName,
        siteTypeId: appraisal.siteTypeId,
        siteTypeLabel: appraisal.siteTypeLabel,
        weekday: appraisal.weekday,
        weekend: appraisal.weekend,
        budget: appraisal.budget,
        assumptions: {
            costPerBay: config.capexPerBay,
            marginPerKwh: config.grossMarginPerKwh,
            opexPerBay: config.opexPerBay,
            discountRate: config.discountRate,
            chargerKw: config.chargerPowerKw,
            baysPerCharger: config.baysPerCharger
        },
        result: {
            bays: installedBays,
            chargers: config.chargerCount,
            peakPowerKw: config.peakPowerKw,
            ...summariseScenario(data.base),
            expansionYear: SiteOptionsService.yearOutgrown(expectedRows, installedBays),
            year10Bays: baysNeededByYear(expectedRows).at(-1) ?? null,
            lowDemand: demandCase('low'),
            highDemand: demandCase('high')
        }
    };
}

function renderOutlook(data) {
    const { installedBays, forecastRows } = data;
    const series = OUTLOOK_SERIES
        .filter(s => forecastRows[s.name]?.length === HORIZON_YEARS)
        .map(s => ({
            ...s,
            label: GROWTH_CASE_LABELS[s.name],
            emphasis: s.name === BASE_FORECAST_SCENARIO,
            values: baysNeededByYear(forecastRows[s.name])
        }));
    const expected = series.find(s => s.emphasis);
    const fast = series.find(s => s.name === 'Accelerated Adoption (upside)');
    const expectedRows = forecastRows[BASE_FORECAST_SCENARIO] || [];
    const expansionYear = SiteOptionsService.yearOutgrown(expectedRows, installedBays);

    recOutlookTitle.textContent = `Will ${plural(installedBays, 'bay')} be enough in future?`;
    let text;
    if (expected && expansionYear) {
        const year10 = expected.values[HORIZON_YEARS - 1];
        text = `If EV use grows as expected, this site will need more bays from about Year ${expansionYear}, ` +
            `rising to ${year10} by Year ${HORIZON_YEARS}. Plan the grid connection and parking layout so ` +
            `${plural(year10 - installedBays, 'more bay')} can be added later.`;
    } else {
        text = `If EV use grows as expected, ${plural(installedBays, 'bay')} stay enough for all ${HORIZON_YEARS} years.`;
    }
    if (fast && fast.values[HORIZON_YEARS - 1] > installedBays) {
        text += ` With fast growth, it could need ${fast.values[HORIZON_YEARS - 1]} by Year ${HORIZON_YEARS}.`;
    }
    recOutlookText.textContent = text;
    recOutlookChart.innerHTML = series.length ? outlookChartSvg(series, installedBays, expansionYear) : '';
}

function renderSaveControls() {
    const appraisal = state.appraisal;
    const canSave = Boolean(appraisal) && !appraisal.stale && !state.appraisalRunning && !failureMessage;
    saveAppraisalBtn.classList.toggle('hidden', !canSave);
    saveAppraisalBtn.textContent = appraisal?.savedAt ? 'Update saved appraisal' : 'Save appraisal';
    recSaveStatus.classList.toggle('hidden', !canSave || !appraisal.savedAt);
    if (canSave && appraisal.savedAt) {
        const when = new Date(appraisal.savedAt).toLocaleString('en-GB', {
            day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });
        recSaveStatusText.textContent = `Saved ${when}.`;
    }
}

export function renderRecommendation() {
    renderHeading();
    renderSaveControls();
    recStaleNotice.classList.toggle('hidden', !state.appraisal?.stale);

    const running = state.appraisalRunning;
    recProgress.classList.toggle('hidden', !running);
    if (running) {
        renderProgress();
        recError.classList.remove('show');
        recContent.classList.add('hidden');
        return;
    }

    const data = failureMessage ? null : collectRecommendationData();
    if (!data) {
        recError.textContent = failureMessage
            ? `We couldn’t finish the appraisal: ${failureMessage}`
            : 'The figures are still being calculated. Open the detailed workings or run a new appraisal.';
        recError.classList.add('show');
        recContent.classList.add('hidden');
        return;
    }

    recError.classList.remove('show');
    recContent.classList.remove('hidden');
    renderCard(data);
    renderAssumptions();
    renderOptions(data);
    renderOutlook(data);
}

export function initRecommendation() {
    demandCaseButtons.forEach(button => {
        button.addEventListener('click', () => {
            state.demandCase = button.dataset.demandCase;
            renderRecommendation();
        });
    });
    printSummaryBtn.addEventListener('click', () => window.print());
    onViewShown('recommendation', renderRecommendation);
}
