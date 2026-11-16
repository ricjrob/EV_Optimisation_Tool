import {
    tabBayRequirements,
    tabDistributions,
    tabInvestment,
    tabForecast,
    tabPowerConfig,
    tabExecutive
} from './dom.js';
import { state } from './state.js';
import { renderForecastResult } from './forecast.js';
import { renderInvestmentResult } from './investment.js';
import { renderPowerNeeds, renderPowerSimulationResult } from './power.js';
import { renderExecutiveSummary } from './executive.js';

export function initResultsTabs() {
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
