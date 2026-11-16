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

    const requestData = {
        profile: buildSelectedDayProfile(),
        charger_config: {
            num_chargers: numChargers,
            max_kw_per_charger: maxKw,
            bays_per_charger: baysPerCharger
        }
    };

    try {
        runPowerSimBtn.disabled = true;
        runPowerSimBtn.textContent = 'Simulating...';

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
    } catch (error) {
        showPowerSimError('Power simulation error: ' + error.message);
    } finally {
        runPowerSimBtn.disabled = false;
        runPowerSimBtn.textContent = 'Refresh Power & Charger Simulation';
    }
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
        <div class="results-summary-grid" style="grid-template-columns: repeat(4, minmax(0, 1fr));">
            <div class="summary-box" style="background: linear-gradient(135deg, #10b981 0%, #059669 100%);">
                <h3>Sessions Extended</h3>
                <div class="summary-value" style="font-size: 2.2em;">${escapeHtml(sim.delayed_sessions)}</div>
                <small style="opacity: 0.9;">${escapeHtml(sim.delayed_sessions_pct)}% of total sessions</small>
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
                <div><strong>Deployed Hardware:</strong> ${escapeHtml(sim.num_chargers)} × ${escapeHtml(sim.max_kw_per_charger)} kW chargers (${escapeHtml(sim.bays_per_charger)} bays/charger = ${escapeHtml(sim.total_bays)} total bays)</div>
                <div><strong>Power-Capped Operating Time:</strong> ${sim.power_capped_minutes.toFixed(1)} mins/day</div>
                <div><strong>Peak Site Power Drawn:</strong> ${sim.peak_power_kw.toFixed(1)} kW</div>
                <div><strong>Total Energy Delivered:</strong> ${sim.total_energy_kwh.toFixed(1)} kWh/day</div>
            </div>
        </div>
    `;
}

export function initPowerTab() {
    runPowerSimBtn.addEventListener('click', handlePowerSimulation);
    powerNumChargersInput.addEventListener('change', handleHardwareDesignChange);
    powerBaysPerChargerInput.addEventListener('change', handleHardwareDesignChange);
    powerMaxKwInput.addEventListener('change', handleHardwareDesignChange);
}
