// The site appraisal screen: three plain questions plus optional assumptions,
// then one run of the demand, forecast, power and financial models.
import {
    appraisalForm,
    siteNameInput,
    siteTypeOptions,
    weekdaySessionsInput,
    weekendSessionsInput,
    budgetInput,
    advancedAssumptions,
    assumptionCostPerBayInput,
    assumptionMarginInput,
    assumptionOpexInput,
    assumptionDiscountInput,
    assumptionChargerKwInput,
    assumptionBaysPerChargerInput,
    getRecommendationBtn,
    appraisalError,
    changeAssumptionsBtn,
    simulationRunsInput,
    invCostPerBayInput,
    invMarginKwhInput,
    invOpexBayInput,
    invDiscountRateInput,
    powerMaxKwInput,
    powerBaysPerChargerInput
} from './dom.js';
import {
    state,
    siteConfiguration,
    SITE_TYPES,
    PRESETS,
    APPRAISAL_SIMULATION_RUNS,
    APPRAISAL_SEED,
    MAX_APPRAISAL_SESSIONS,
    BASE_FORECAST_SCENARIO_ID
} from './state.js';
import { escapeHtml, parseMoney, formatMoneyInput } from './format.js';
import { setWeekProfile } from './distribution.js';
import { runCalculation } from './bays.js';
import { requestForecastScenarios } from './forecast.js';
import { requestPowerSimulation } from './power.js';
import { requestInvestmentAnalysis } from './investment.js';
import { showView, onViewShown, setViewAvailable } from './views.js';
import {
    setProgressStep,
    setRecommendationError,
    renderRecommendation,
    prefetchSensitivity
} from './recommendation.js';

const MONEY_INPUTS = [budgetInput, assumptionCostPerBayInput, assumptionOpexInput];
const ADVANCED_INPUTS = [
    assumptionCostPerBayInput,
    assumptionMarginInput,
    assumptionOpexInput,
    assumptionDiscountInput,
    assumptionChargerKwInput,
    assumptionBaysPerChargerInput
];

function sparklinePoints(values) {
    const max = Math.max(...values, 1);
    return values
        .map((value, i) => `${((i / (values.length - 1)) * 120).toFixed(1)},${(34 - (value / max) * 30).toFixed(1)}`)
        .join(' ');
}

function renderSiteTypeOptions() {
    siteTypeOptions.innerHTML = SITE_TYPES.map((type, index) => `
        <label class="site-type-card">
            <input type="radio" name="site-type" value="${escapeHtml(type.id)}"${index === 0 ? ' checked' : ''}>
            <svg viewBox="0 0 120 36" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <polyline points="${sparklinePoints(PRESETS[type.preset])}"/>
            </svg>
            <span class="site-type-label">${escapeHtml(type.label)}</span>
            <span class="site-type-hint">${escapeHtml(type.hint)}</span>
        </label>`).join('');
}

function selectedSiteType() {
    const checked = siteTypeOptions.querySelector('input[name="site-type"]:checked');
    return SITE_TYPES.find(type => type.id === checked?.value) || SITE_TYPES[0];
}

// Shows (or clears) the message under a field and marks it invalid for assistive tech
function setFieldError(input, message) {
    const error = document.getElementById(`${input.id}-error`);
    if (error) {
        error.textContent = message;
    }
    if (message) {
        input.setAttribute('aria-invalid', 'true');
    } else {
        input.removeAttribute('aria-invalid');
    }
}

function readSessions(input, { fallback = null, dayLabel }) {
    const raw = input.value.trim();
    if (raw === '' && fallback !== null) {
        return { value: fallback };
    }
    if (raw === '') {
        return { error: `Enter how many charging sessions you expect on a ${dayLabel}.` };
    }
    const value = Number(raw.replace(/,/g, ''));
    if (!Number.isInteger(value) || value < 1) {
        return { error: 'Enter a whole number of sessions, 1 or more.' };
    }
    if (value > MAX_APPRAISAL_SESSIONS) {
        return { error: `Enter ${MAX_APPRAISAL_SESSIONS.toLocaleString('en-GB')} sessions a day or fewer.` };
    }
    return { value };
}

function readNumber(input, { parse = Number, min, max, integer = false, message }) {
    const raw = input.value.trim();
    const value = parse(raw);
    const valid = raw !== '' && Number.isFinite(value) &&
        (min === undefined || value >= min) &&
        (max === undefined || value <= max) &&
        (!integer || Number.isInteger(value));
    return valid ? { value } : { error: message };
}

// Validates the form; returns the appraisal inputs or null (with errors shown)
function readAppraisalInputs() {
    const invalid = [];
    const field = (input, result) => {
        setFieldError(input, result.error || '');
        if (result.error) {
            invalid.push(input);
        }
        return result.value;
    };

    const weekday = field(weekdaySessionsInput, readSessions(weekdaySessionsInput, { dayLabel: 'weekday' }));
    const weekend = field(weekendSessionsInput, readSessions(weekendSessionsInput, {
        dayLabel: 'weekend day',
        fallback: weekday ?? 1
    }));
    const budget = budgetInput.value.trim() === ''
        ? (setFieldError(budgetInput, ''), null)
        : field(budgetInput, readNumber(budgetInput, {
            parse: parseMoney, min: 1, message: 'Enter a budget in pounds, for example 500,000.'
        }));
    const assumptions = {
        costPerBay: field(assumptionCostPerBayInput, readNumber(assumptionCostPerBayInput, {
            parse: parseMoney, min: 1, message: 'Enter the installed cost of one bay in pounds.'
        })),
        marginPerKwh: field(assumptionMarginInput, readNumber(assumptionMarginInput, {
            parse: parseMoney, min: 0, max: 10, message: 'Enter the profit per kWh in pounds, for example 0.26.'
        })),
        opexPerBay: field(assumptionOpexInput, readNumber(assumptionOpexInput, {
            parse: parseMoney, min: 0, message: 'Enter the yearly running cost per bay in pounds (0 or more).'
        })),
        discountRate: field(assumptionDiscountInput, readNumber(assumptionDiscountInput, {
            min: 0, max: 50, message: 'Enter a percentage between 0 and 50.'
        })),
        chargerKw: field(assumptionChargerKwInput, readNumber(assumptionChargerKwInput, {
            min: 10, max: 1000, message: 'Enter a charger power between 10 and 1,000 kW.'
        })),
        baysPerCharger: field(assumptionBaysPerChargerInput, readNumber(assumptionBaysPerChargerInput, {
            min: 1, max: 8, integer: true, message: 'Enter a whole number between 1 and 8.'
        }))
    };

    if (invalid.length > 0) {
        if (invalid.some(input => ADVANCED_INPUTS.includes(input))) {
            advancedAssumptions.open = true;
        }
        invalid[0].focus();
        return null;
    }

    const siteType = selectedSiteType();
    return {
        siteName: siteNameInput.value.trim(),
        siteTypeId: siteType.id,
        siteTypeLabel: siteType.label,
        preset: siteType.preset,
        weekday,
        weekend,
        budget,
        assumptions
    };
}

// The detailed view's inputs are the model's single source of truth for assumptions
function syncAssumptionsFromModel() {
    assumptionCostPerBayInput.value = formatMoneyInput(Number(invCostPerBayInput.value));
    assumptionMarginInput.value = invMarginKwhInput.value;
    assumptionOpexInput.value = formatMoneyInput(Number(invOpexBayInput.value));
    assumptionDiscountInput.value = invDiscountRateInput.value;
    assumptionChargerKwInput.value = powerMaxKwInput.value;
    assumptionBaysPerChargerInput.value = powerBaysPerChargerInput.value;
}

function applyAssumptions(assumptions) {
    invCostPerBayInput.value = String(assumptions.costPerBay);
    invMarginKwhInput.value = String(assumptions.marginPerKwh);
    invOpexBayInput.value = String(assumptions.opexPerBay);
    invDiscountRateInput.value = String(assumptions.discountRate);
    powerMaxKwInput.value = String(assumptions.chargerKw);
    powerBaysPerChargerInput.value = String(assumptions.baysPerCharger);
    siteConfiguration.update({
        capexPerBay: assumptions.costPerBay,
        grossMarginPerKwh: assumptions.marginPerKwh,
        opexPerBay: assumptions.opexPerBay,
        discountRate: assumptions.discountRate,
        chargerPowerKw: assumptions.chargerKw,
        baysPerCharger: assumptions.baysPerCharger,
        userOverrodeBays: false
    });
}

// Set when a saved appraisal is reopened, so the run keeps its identity
let reopenedSite = null;

function newAppraisalId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function runAppraisal(event) {
    event.preventDefault();
    const reopened = reopenedSite;
    reopenedSite = null;
    if (state.appraisalRunning) {
        return;
    }
    appraisalError.classList.remove('show');
    const inputs = readAppraisalInputs();
    if (!inputs) {
        return;
    }

    applyAssumptions(inputs.assumptions);
    setWeekProfile(inputs.preset, inputs.weekday, inputs.weekend);
    simulationRunsInput.value = String(APPRAISAL_SIMULATION_RUNS);
    state.appraisal = {
        id: reopened?.id ?? newAppraisalId(),
        ...(reopened ? { savedAt: reopened.savedAt } : {}),
        siteName: inputs.siteName,
        siteTypeId: inputs.siteTypeId,
        siteTypeLabel: inputs.siteTypeLabel,
        weekday: inputs.weekday,
        weekend: inputs.weekend,
        budget: inputs.budget,
        stale: false
    };
    state.demandCase = 'expected';
    state.appraisalRunning = true;
    getRecommendationBtn.disabled = true;
    setViewAvailable('recommendation', true);
    setProgressStep(0);
    showView('recommendation');

    const steps = [
        () => runCalculation({ autoForecast: false, seed: APPRAISAL_SEED }),
        () => requestForecastScenarios({ cascade: false }),
        () => requestPowerSimulation(),
        // The base case is enough for the recommendation; the detailed view
        // completes the other growth scenarios when it is opened.
        () => requestInvestmentAnalysis({ scenarioIds: [BASE_FORECAST_SCENARIO_ID] })
    ];
    try {
        for (let i = 0; i < steps.length; i++) {
            setProgressStep(i);
            await steps[i]();
        }
        state.appraisalRunning = false;
        renderRecommendation();
        prefetchSensitivity();
    } catch (error) {
        state.appraisalRunning = false;
        setRecommendationError(error.message);
    } finally {
        state.appraisalRunning = false;
        getRecommendationBtn.disabled = false;
    }
}

// Fills the form from a saved appraisal and runs it again (the fixed seed gives
// the same figures unless the model or its defaults have changed)
export function openSavedAppraisal(site) {
    siteNameInput.value = site.siteName;
    const typeInput = siteTypeOptions.querySelector(`input[value="${CSS.escape(site.siteTypeId)}"]`);
    if (typeInput) {
        typeInput.checked = true;
    }
    weekdaySessionsInput.value = String(site.weekday);
    weekendSessionsInput.value = site.weekend === site.weekday ? '' : String(site.weekend);
    budgetInput.value = site.budget ? formatMoneyInput(site.budget) : '';
    const a = site.assumptions;
    assumptionCostPerBayInput.value = formatMoneyInput(a.costPerBay);
    assumptionMarginInput.value = String(a.marginPerKwh);
    assumptionOpexInput.value = formatMoneyInput(a.opexPerBay);
    assumptionDiscountInput.value = String(a.discountRate);
    assumptionChargerKwInput.value = String(a.chargerKw);
    assumptionBaysPerChargerInput.value = String(a.baysPerCharger);
    reopenedSite = site;
    appraisalForm.requestSubmit();
}

export function initAppraisal() {
    renderSiteTypeOptions();
    syncAssumptionsFromModel();

    MONEY_INPUTS.forEach(input => {
        input.addEventListener('blur', () => {
            const value = parseMoney(input.value);
            if (Number.isFinite(value)) {
                input.value = formatMoneyInput(value);
            }
        });
    });
    [weekdaySessionsInput, weekendSessionsInput, budgetInput, ...ADVANCED_INPUTS].forEach(input => {
        input.addEventListener('input', () => setFieldError(input, ''));
    });

    appraisalForm.addEventListener('submit', runAppraisal);
    changeAssumptionsBtn.addEventListener('click', () => {
        showView('appraisal');
        advancedAssumptions.open = true;
        assumptionCostPerBayInput.focus();
    });
    onViewShown('appraisal', () => {
        if (!state.appraisalRunning) {
            syncAssumptionsFromModel();
        }
    });
}
