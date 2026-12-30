// The detailed workings view: the full model behind the recommendation.
import { detailedBackBtn } from './dom.js';
import { state } from './state.js';
import { refreshBayResults } from './bays.js';
import { runForecastScenarios, forecastHardwareIsStale } from './forecast.js';
import { handleInvestmentAnalysis } from './investment.js';
import { onViewShown } from './views.js';

function redrawActiveTab() {
    refreshBayResults();
    // Re-selecting the active results tab re-renders its charts at their visible size
    document.querySelector('.results-tab.active')?.click();
}

// The appraisal runs only what the recommendation needs; fill in the rest here.
async function completeAnalyses() {
    if (!state.resultSet || state.appraisalRunning) {
        return;
    }
    if (forecastHardwareIsStale()) {
        await runForecastScenarios({ cascade: false });
    }
    if (state.investmentResultPartial) {
        await handleInvestmentAnalysis();
    }
    redrawActiveTab();
}

export function initDetailedView() {
    onViewShown('detailed', () => {
        detailedBackBtn.classList.toggle('hidden', !state.appraisal);
        requestAnimationFrame(redrawActiveTab);
        completeAnalyses();
    });
}
