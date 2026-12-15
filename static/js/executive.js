import {
    installedBaysInput,
    forecastBayCountInput,
    powerNumChargersInput,
    powerMaxKwInput,
    powerBaysPerChargerInput,
    hardwareDependencyChain,
    tabExecutive,
    executiveSummaryContent,
    siteSummaryBays,
    siteSummaryChargers,
    siteSummaryPower,
    siteSummaryService,
    siteSummaryIrr,
    siteSummaryNpv
} from './dom.js';
import { gbpFormatter, escapeHtml, formatPaybackYears } from './format.js';
import { state, siteConfiguration } from './state.js';
import { ExecutiveSummaryService, ForecastInfrastructureService } from './planning-services.js';

// Subscriber for siteConfiguration: refreshes the site summary strip and linked inputs
export function renderSiteConfiguration(config) {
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

export function renderExecutiveSummary() {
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
            <div class="executive-metric"><span>Capex</span><strong>${gbpFormatter.format(financial.capex)}</strong></div>
            <div class="executive-metric"><span>Annual cash flow</span><strong>${gbpFormatter.format(financial.annual_net_cashflow)}</strong></div>
            <div class="executive-metric"><span>IRR</span><strong>${financial.irr_pct === null ? 'n/a' : `${financial.irr_pct.toFixed(1)}%`}</strong></div>
            <div class="executive-metric"><span>NPV</span><strong>${gbpFormatter.format(financial.npv)}</strong></div>
            <div class="executive-metric"><span>Discounted payback</span><strong>${formatPaybackYears(financial.discounted_payback_years, 10)}</strong></div>`
        : '<p class="investment-note">Financial evaluation is pending.</p>';

    executiveSummaryContent.innerHTML = `
        <div class="executive-grid">
            <section class="app-card executive-card">
                <h4>Capacity</h4>
                <div class="executive-metric"><span>Recommended bays</span><strong>${escapeHtml(config.recommendedBays)}</strong></div>
                <div class="executive-metric"><span>Installed bays</span><strong>${escapeHtml(config.installedBays)}</strong></div>
                <div class="executive-metric"><span>Service level</span><strong>${config.serviceLevel === null ? 'n/a' : `${(config.serviceLevel * 100).toFixed(1)}%`}</strong></div>
                <div class="executive-metric"><span>Served sessions</span><strong>${config.servedSessions === null ? 'n/a' : `${config.servedSessions.toFixed(1)}/day`}</strong></div>
                <div class="executive-metric"><span>Lost sessions</span><strong>${config.lostSessions === null ? 'n/a' : `${config.lostSessions.toFixed(1)}/day`}</strong></div>
            </section>
            <section class="app-card executive-card">
                <h4>Infrastructure</h4>
                <div class="executive-metric"><span>Chargers required (Year 1)</span><strong>${escapeHtml(config.chargerCount ?? 'n/a')}</strong></div>
                <div class="executive-metric"><span>Chargers required (Year 10 base case)</span><strong>${year10Infrastructure ? escapeHtml(year10Infrastructure.requiredChargers) : 'Pending forecast'}</strong></div>
                <div class="executive-metric"><span>Charger rating</span><strong>${escapeHtml(config.chargerPowerKw)} kW</strong></div>
                <div class="executive-metric"><span>Peak site load (Year 1)</span><strong>${year10Infrastructure?.year1PeakSiteLoadKw == null ? 'Pending forecast' : `${year10Infrastructure.year1PeakSiteLoadKw.toFixed(1)} kW`}</strong></div>
                <div class="executive-metric"><span>Peak site load (Year 10 base case)</span><strong>${year10Infrastructure?.year10PeakSiteLoadKw == null ? 'Pending forecast' : `${year10Infrastructure.year10PeakSiteLoadKw.toFixed(1)} kW`}</strong></div>
                <div class="executive-metric"><span>Additional peak site load by Year 10</span><strong>${year10Infrastructure?.additionalPeakSiteLoadKw == null ? 'Pending forecast' : `${year10Infrastructure.additionalPeakSiteLoadKw > 0 ? '+' : ''}${year10Infrastructure.additionalPeakSiteLoadKw.toFixed(1)} kW`}</strong></div>
                <div class="executive-metric"><span>Daily energy</span><strong>${config.dailyEnergyKwh === null ? 'Pending' : `${config.dailyEnergyKwh.toFixed(0)} kWh`}</strong></div>
            </section>
            <section class="app-card executive-card">
                <h4>Financial</h4>
                ${financialHtml}
            </section>
        </div>
        <section class="app-card executive-card">
            <h4>Year 10 scenario risk</h4>
            <div class="table-wrapper">
                <table>
                    <thead><tr><th>Scenario</th><th>Demand</th><th>Required bays</th><th>Installed bays</th><th>Service level</th><th>Lost sessions</th></tr></thead>
                    <tbody>${riskRows.map(row => `
                        <tr><td>${escapeHtml(row.scenario_name)}</td><td>${row.total_sessions.toFixed(0)}/day</td><td>${Math.ceil(row.required_bays)}</td><td>${escapeHtml(config.installedBays)}</td><td>${(row.service_level * 100).toFixed(1)}%</td><td>${row.queue_length.toFixed(1)}/day</td></tr>
                    `).join('')}</tbody>
                </table>
            </div>
        </section>
        <section class="recommendation-narrative">
            <h4>Recommendation</h4>
            <p>${escapeHtml(ExecutiveSummaryService.createNarrative(config, riskRows))}</p>
        </section>
    `;
}
