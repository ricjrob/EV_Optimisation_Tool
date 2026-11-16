import { scenarioParameterBlocks } from './dom.js';
import { escapeHtml } from './format.js';
import { state, FORECAST_SCENARIOS } from './state.js';

// Editable assumptions for the three 10-year forecast scenarios (Scenarios configuration tab).
export function renderForecastScenarioEditor() {
    scenarioParameterBlocks.replaceChildren();
    FORECAST_SCENARIOS.forEach(scenario => {
        const config = state.forecastScenarioConfigs[scenario.id];
        const id = escapeHtml(scenario.id);
        const block = document.createElement('section');
        block.className = 'scenario-parameter-block';
        block.innerHTML = `
            <h4>${escapeHtml(scenario.name)}</h4>
            <p>${escapeHtml(scenario.description)}</p>
            <div class="scenario-parameter-grid">
                <div class="form-group">
                    <label for="${id}-phase-one-years">Initial growth period (years)</label>
                    <input id="${id}-phase-one-years" type="number" min="1" max="10" step="1" value="${escapeHtml(config.growth_phase_one_years)}">
                    <small>The remaining years use the later growth rate.</small>
                </div>
                <div class="form-group">
                    <label for="${id}-phase-one-rate">Initial annual growth (%)</label>
                    <input id="${id}-phase-one-rate" type="number" min="-99" max="100" step="0.1" value="${escapeHtml(config.growth_phase_one_rate_pct)}">
                    <small>Compounded annual session growth in the initial period.</small>
                </div>
                <div class="form-group">
                    <label for="${id}-phase-two-rate">Later annual growth (%)</label>
                    <input id="${id}-phase-two-rate" type="number" min="-99" max="100" step="0.1" value="${escapeHtml(config.growth_phase_two_rate_pct)}">
                    <small>Compounded annual growth for the remaining years.</small>
                </div>
                <div class="form-group">
                    <label for="${id}-speed-uplift">Annual charging-speed uplift (%)</label>
                    <input id="${id}-speed-uplift" type="number" min="0" max="1000" step="0.01" value="${escapeHtml(config.charging_speed_uplift_pct)}">
                    <small>Raises the vehicle charging-power curve; lower dwell time follows from faster charging.</small>
                </div>
                <div class="form-group">
                    <label for="${id}-dwell-variance">Dwell-time variability</label>
                    <select id="${id}-dwell-variance">
                        <option value="low">Low</option>
                        <option value="moderate">Moderate</option>
                        <option value="high">High</option>
                    </select>
                    <small>Higher variability increases uncertainty in bay demand.</small>
                </div>
                <div class="form-group">
                    <label for="${id}-clustering">Arrival clustering factor</label>
                    <input id="${id}-clustering" type="number" min="0.1" max="5" step="0.01" value="${escapeHtml(config.clustering_factor)}">
                    <small>1.00 retains today's profile; higher values concentrate the peak.</small>
                </div>
            </div>
        `;
        block.querySelector(`#${scenario.id}-dwell-variance`).value = config.dwell_time_variance;
        const bindings = [
            ['phase-one-years', 'growth_phase_one_years'],
            ['phase-one-rate', 'growth_phase_one_rate_pct'],
            ['phase-two-rate', 'growth_phase_two_rate_pct'],
            ['speed-uplift', 'charging_speed_uplift_pct'],
            ['dwell-variance', 'dwell_time_variance'],
            ['clustering', 'clustering_factor']
        ];
        bindings.forEach(([inputSuffix, key]) => {
            const input = block.querySelector(`#${scenario.id}-${inputSuffix}`);
            input.addEventListener('change', () => {
                const value = input.type === 'select-one' ? input.value : Number(input.value);
                if (typeof value === 'string' || Number.isFinite(value)) {
                    state.forecastScenarioConfigs[scenario.id][key] = value;
                }
            });
        });
        scenarioParameterBlocks.appendChild(block);
    });
}

export function getForecastScenarioConfigsForApi() {
    const configs = {};
    for (const scenario of FORECAST_SCENARIOS) {
        const config = state.forecastScenarioConfigs[scenario.id];
        if (!Number.isInteger(config.growth_phase_one_years) ||
            !Number.isFinite(config.growth_phase_one_rate_pct) ||
            !Number.isFinite(config.growth_phase_two_rate_pct) ||
            !Number.isFinite(config.charging_speed_uplift_pct) ||
            !Number.isFinite(config.clustering_factor)) {
            return null;
        }
        configs[scenario.id] = { ...config };
    }
    return configs;
}
