import {
    powerP90Val,
    powerP95Val,
    powerP99Val,
    powerDetailNote,
    powerNumChargersInput,
    powerMaxKwInput,
    powerBaysPerChargerInput,
    runPowerSimBtn,
    powerSimError,
    powerSimResults
} from './dom.js';
import { escapeHtml } from './format.js';
import { state, siteConfiguration, timers } from './state.js';
import { postJson } from './api.js';
import { triggerAction } from './bus.js';
import { buildSelectedDayProfile } from './distribution.js';
import { handleInvestmentAnalysis } from './investment.js';
import { PowerSizingService } from './planning-services.js';

function showPowerSimError(message) {
    powerSimError.textContent = message;
    powerSimError.classList.add('show');
}

function clearPowerSimError() {
    powerSimError.classList.remove('show');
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

    clearTimeout(timers.power);
    timers.power = setTimeout(handlePowerSimulation, 250);
    clearTimeout(timers.financial);
    timers.financial = setTimeout(handleInvestmentAnalysis, 250);
    if (state.forecastResult) {
        clearTimeout(timers.forecast);
        timers.forecast = setTimeout(() => triggerAction('forecast:run'), 250);
    }
}

export async function handlePowerSimulation() {
    clearPowerSimError();
    try {
        runPowerSimBtn.disabled = true;
        runPowerSimBtn.textContent = 'Simulating...';
        await requestPowerSimulation();
    } catch (error) {
        showPowerSimError('Power simulation error: ' + error.message);
    } finally {
        runPowerSimBtn.disabled = false;
        runPowerSimBtn.textContent = 'Refresh power & charger simulation';
    }
}

// Simulates the current charger design against the selected day; throws on failure.
export async function requestPowerSimulation() {
    if (!state.lastProfileConfig) {
        throw new Error('Please click "Calculate" first to generate the site demand profile');
    }

    const hardware = updateHardwareConfiguration();
    if (!hardware) {
        throw new Error('Number of chargers, bays per charger, and charger power must be valid positive numbers.');
    }
    siteConfiguration.update(hardware);

    const requestData = {
        profile: buildSelectedDayProfile(),
        charger_config: {
            num_chargers: hardware.chargerCount,
            max_kw_per_charger: hardware.chargerPowerKw,
            bays_per_charger: hardware.baysPerCharger
        }
    };

    const result = await postJson('/api/power-simulation', requestData, 'Power simulation failed');
    state.peakPowerNeeds = result.peak_power_needs;
    state.powerSimulationResult = result.charger_simulation;
    siteConfiguration.update({
        peakPowerKw: result.charger_simulation.peak_power_kw,
        gridRequirementKw: result.charger_simulation.peak_power_kw,
        dailyEnergyKwh: result.charger_simulation.total_energy_kwh
    });

    renderPowerNeeds(result.peak_power_needs);
    renderPowerSimulationResult(result.charger_simulation);
}

export function renderPowerNeeds(needs) {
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

export function renderPowerSimulationResult(sim) {
    if (!sim) {
        powerSimResults.classList.add('hidden');
        powerSimResults.replaceChildren();
        return;
    }

    powerSimResults.classList.remove('hidden');
    powerSimResults.innerHTML = `
        <h3>Power and charger simulation</h3>
        <div class="rec-metrics">
            <div class="rec-metric">
                <span class="rec-metric-label">Sessions extended</span>
                <span class="rec-metric-value">${escapeHtml(sim.delayed_sessions)}</span>
                <span class="rec-metric-explain">${escapeHtml(sim.delayed_sessions_pct)}% of total sessions</span>
            </div>
            <div class="rec-metric">
                <span class="rec-metric-label">Average dwell time</span>
                <span class="rec-metric-value">${sim.avg_constrained_dwell_min.toFixed(1)} min</span>
                <span class="rec-metric-explain">vs ${sim.avg_unconstrained_dwell_min.toFixed(1)} min baseline</span>
            </div>
            <div class="rec-metric">
                <span class="rec-metric-label">Average dwell extension</span>
                <span class="rec-metric-value">+${sim.avg_dwell_extension_min.toFixed(1)} min</span>
                <span class="rec-metric-explain">+${sim.avg_extension_for_delayed_min.toFixed(1)} min for extended sessions</span>
            </div>
            <div class="rec-metric">
                <span class="rec-metric-label">Max dwell extension</span>
                <span class="rec-metric-value">+${sim.max_dwell_extension_min.toFixed(1)} min</span>
                <span class="rec-metric-explain">Longest session delay</span>
            </div>
        </div>
        <h4>Hardware and load balancing</h4>
        <dl class="power-facts">
            <div><dt>Deployed hardware</dt><dd>${escapeHtml(sim.num_chargers)} × ${escapeHtml(sim.max_kw_per_charger)} kW chargers (${escapeHtml(sim.bays_per_charger)} bays per charger, ${escapeHtml(sim.total_bays)} bays in total)</dd></div>
            <div><dt>Power-capped operating time</dt><dd>${sim.power_capped_minutes.toFixed(1)} min/day</dd></div>
            <div><dt>Peak site power drawn</dt><dd>${sim.peak_power_kw.toFixed(1)} kW</dd></div>
            <div><dt>Total energy delivered</dt><dd>${sim.total_energy_kwh.toFixed(1)} kWh/day</dd></div>
        </dl>
    `;
}

export function initPowerTab() {
    runPowerSimBtn.addEventListener('click', handlePowerSimulation);
    powerNumChargersInput.addEventListener('change', handleHardwareDesignChange);
    powerBaysPerChargerInput.addEventListener('change', handleHardwareDesignChange);
    powerMaxKwInput.addEventListener('change', handleHardwareDesignChange);
}
