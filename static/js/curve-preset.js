import {
    configurationTabs,
    configTabDemand,
    configTabCurve,
    configTabScenarios,
    curveParameterGrid,
    resetCurvePresetBtn
} from './dom.js';
import { state, CURVE_PARAMETERS } from './state.js';

function renderCurvePresetEditor() {
    curveParameterGrid.replaceChildren();
    CURVE_PARAMETERS.forEach(parameter => {
        const group = document.createElement('div');
        group.className = 'form-group';
        const label = document.createElement('label');
        label.htmlFor = `curve-${parameter.key}`;
        label.textContent = parameter.label;
        const input = document.createElement('input');
        input.id = `curve-${parameter.key}`;
        input.type = 'number';
        input.value = String(state.curvePreset[parameter.key]);
        input.step = String(parameter.step);
        if (parameter.min !== undefined) input.min = String(parameter.min);
        if (parameter.max !== undefined) input.max = String(parameter.max);
        input.addEventListener('change', () => {
            const value = Number(input.value);
            if (Number.isFinite(value)) state.curvePreset[parameter.key] = value;
        });
        const help = document.createElement('small');
        help.textContent = parameter.help;
        group.append(label, input, help);
        curveParameterGrid.appendChild(group);
    });
}

export function setConfigurationTab(tab) {
    state.activeConfigTab = tab;
    configurationTabs.forEach(button => button.classList.toggle('active', button.dataset.configTab === tab));
    configTabDemand.classList.toggle('hidden', tab !== 'demand');
    configTabCurve.classList.toggle('hidden', tab !== 'curve');
    configTabScenarios.classList.toggle('hidden', tab !== 'scenarios');
}

export function getCurvePresetForApi() {
    const preset = {};
    for (const parameter of CURVE_PARAMETERS) {
        const value = Number(state.curvePreset[parameter.key]);
        if (!Number.isFinite(value)) return null;
        preset[parameter.key] = value;
    }
    return preset;
}

export function initCurvePresetEditor() {
    configurationTabs.forEach(button => {
        button.addEventListener('click', () => setConfigurationTab(button.dataset.configTab));
    });
    resetCurvePresetBtn.addEventListener('click', () => {
        state.curvePreset = Object.fromEntries(CURVE_PARAMETERS.map(parameter => [parameter.key, parameter.value]));
        renderCurvePresetEditor();
    });
    renderCurvePresetEditor();
    setConfigurationTab(state.activeConfigTab);
}
