import {
    totalSessionsGroup,
    totalSessionsInput,
    simulationRunsInput,
    normalizeBtn,
    modeSessionsBtn,
    modeProportionBtn,
    dayTabs,
    copyFromDay,
    compareToggle,
    compareDay,
    linkedToggle,
    barsTrack,
    hourLabels,
    hourGrid,
    distTotalLabel,
    distSum,
    resetDistributionBtn,
    presetButtons
} from './dom.js';
import { state, DAYS, HOURS, PRESETS } from './state.js';
import { getJson } from './api.js';
import { showError, showSuccess, clearError } from './messages.js';

function hourLabel(hour) {
    const period = hour < 12 ? 'am' : 'pm';
    const display = hour % 12 === 0 ? 12 : hour % 12;
    return `${display}${period}`;
}

function normalizeToSum(values, targetSum) {
    const sum = values.reduce((a, b) => a + b, 0);
    if (sum <= 0) {
        return values.map(() => targetSum / values.length);
    }
    return values.map(v => (v / sum) * targetSum);
}

function parseTotalSessionsInput() {
    const value = parseInt(totalSessionsInput.value, 10);
    if (Number.isNaN(value)) {
        return 0;
    }
    return Math.max(0, value);
}

export function getActiveValues() {
    return state.dayValues[state.activeDay];
}

function updateActiveValues(mutator) {
    const current = getActiveValues();
    const nextValues = typeof mutator === 'function' ? mutator(current.slice()) : mutator.slice();

    if (state.linked) {
        DAYS.forEach(day => {
            state.dayValues[day] = nextValues.slice();
        });
    } else {
        state.dayValues[state.activeDay] = nextValues;
    }
}

function setHourValue(hour, rawValue) {
    const parsed = parseFloat(rawValue);
    const safeValue = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
    updateActiveValues(prev => {
        const next = prev.slice();
        next[hour] = state.mode === 'sessions' ? Math.round(safeValue) : safeValue;
        return next;
    });
    renderDistributionEditor();
}

function getScaleMax(values, ghostValues) {
    const maxMain = Math.max(...values, 0);
    const maxGhost = ghostValues ? Math.max(...ghostValues, 0) : 0;
    const base = Math.max(maxMain, maxGhost, 0);
    return state.mode === 'proportion' ? Math.max(base, 20) : Math.max(base, 5);
}

function createDayOption(day) {
    const option = document.createElement('option');
    option.value = day;
    option.textContent = day;
    return option;
}

function renderDayTabs() {
    dayTabs.replaceChildren();
    DAYS.forEach(day => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `day-tab ${state.activeDay === day ? 'active' : ''}`;
        button.textContent = day;
        button.addEventListener('click', () => {
            state.activeDay = day;
            if (state.ghostDay === day) {
                state.ghostDay = null;
            }
            renderDistributionEditor();
        });
        dayTabs.appendChild(button);
    });
}

function renderCopyControls() {
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'choose day...';
    copyFromDay.replaceChildren(placeholder);
    DAYS.filter(day => day !== state.activeDay).forEach(day => {
        copyFromDay.appendChild(createDayOption(day));
    });

    if (state.ghostDay && state.ghostDay === state.activeDay) {
        state.ghostDay = null;
    }

    compareDay.replaceChildren();
    DAYS.filter(day => day !== state.activeDay).forEach(day => {
        compareDay.appendChild(createDayOption(day));
    });

    if (!state.ghostDay) {
        compareDay.classList.add('hidden');
        compareToggle.textContent = 'Compare';
    } else {
        compareDay.classList.remove('hidden');
        compareToggle.textContent = `Comparing: ${state.ghostDay}`;
        compareDay.value = state.ghostDay;
    }

    copyFromDay.disabled = state.linked;
    compareToggle.disabled = state.linked;
    compareDay.disabled = state.linked;

    linkedToggle.textContent = state.linked ? 'Same every day' : 'Customized by day';
    linkedToggle.classList.toggle('active', state.linked);
}

function renderBars() {
    const activeValues = getActiveValues();
    const ghostValues = state.ghostDay ? state.dayValues[state.ghostDay] : null;
    const scaleMax = getScaleMax(activeValues, ghostValues);

    barsTrack.replaceChildren();

    HOURS.forEach(hour => {
        const value = activeValues[hour];
        const barPct = scaleMax > 0 ? Math.min(100, (value / scaleMax) * 100) : 0;
        const ghostValue = ghostValues ? ghostValues[hour] : null;
        const ghostPct = ghostValue !== null && scaleMax > 0 ? Math.min(100, (ghostValue / scaleMax) * 100) : 0;

        const col = document.createElement('div');
        col.className = 'bar-col';
        col.dataset.hour = String(hour);

        if (ghostValue !== null) {
            const ghost = document.createElement('div');
            ghost.className = 'bar-ghost';
            ghost.style.height = `${ghostPct}%`;
            col.appendChild(ghost);
        }

        const bar = document.createElement('div');
        const maxValue = Math.max(...activeValues);
        bar.className = `bar-fill ${value > 0 && value === maxValue ? 'peak' : ''}`;
        bar.style.height = `${barPct}%`;
        bar.title = `${hourLabel(hour)}: ${state.mode === 'proportion' ? value.toFixed(1) + '%' : Math.round(value)}`;
        col.appendChild(bar);

        col.addEventListener('mousedown', event => {
            state.draggingHour = hour;
            updateBarFromPointer(event.clientY);
        });

        barsTrack.appendChild(col);
    });
}

function renderHourLabels() {
    hourLabels.replaceChildren();
    HOURS.forEach(hour => {
        const el = document.createElement('div');
        el.className = 'hour-label';
        el.textContent = hour % 3 === 0 ? hourLabel(hour) : '';
        hourLabels.appendChild(el);
    });
}

function renderHourGrid() {
    const values = getActiveValues();
    hourGrid.replaceChildren();

    HOURS.forEach(hour => {
        const wrap = document.createElement('div');
        wrap.className = 'hour-input-wrap';

        const label = document.createElement('label');
        label.className = 'hour-input-label';
        label.textContent = hourLabel(hour);

        const input = document.createElement('input');
        input.className = 'hour-input';
        input.type = 'number';
        input.min = '0';
        input.max = state.mode === 'proportion' ? '100' : '';
        input.step = '1';
        input.value = state.mode === 'proportion' ? values[hour].toFixed(1) : String(Math.round(values[hour]));
        input.setAttribute('aria-label', state.mode === 'proportion' ? `${hourLabel(hour)} percentage` : `${hourLabel(hour)} sessions`);
        input.addEventListener('change', e => {
            setHourValue(hour, e.target.value);
        });

        const inputRow = document.createElement('div');
        inputRow.className = 'hour-input-row';
        inputRow.appendChild(input);

        if (state.mode === 'proportion') {
            const suffix = document.createElement('span');
            suffix.className = 'hour-input-suffix';
            suffix.textContent = '%';
            inputRow.appendChild(suffix);
        }

        wrap.appendChild(label);
        wrap.appendChild(inputRow);
        hourGrid.appendChild(wrap);
    });
}

function renderSummary() {
    const values = getActiveValues();
    const total = values.reduce((a, b) => a + b, 0);

    if (state.mode === 'proportion') {
        totalSessionsInput.value = String(Math.max(1, Math.round(state.totalSessions)));
        distTotalLabel.textContent = 'Total across 24 hours';
        distSum.textContent = `${total.toFixed(1)}%`;
        distSum.classList.toggle('error', Math.abs(total - 100) > 0.5);
    } else {
        distTotalLabel.textContent = 'Total sessions';
        distSum.textContent = `${Math.round(total)} sessions`;
        distSum.classList.remove('error');
        if (total > 0) {
            state.totalSessions = Math.round(total);
        }
    }

    totalSessionsGroup.classList.toggle('hidden', state.mode !== 'proportion');
    normalizeBtn.classList.toggle('hidden', state.mode !== 'proportion');
    modeSessionsBtn.classList.toggle('active', state.mode === 'sessions');
    modeProportionBtn.classList.toggle('active', state.mode === 'proportion');
}

function renderDistributionEditor() {
    renderDayTabs();
    renderCopyControls();
    renderBars();
    renderHourLabels();
    renderHourGrid();
    renderSummary();
}

function updateBarFromPointer(clientY) {
    if (state.draggingHour === null) {
        return;
    }

    const column = barsTrack.querySelector(`[data-hour="${state.draggingHour}"]`);
    if (!column) {
        return;
    }

    const activeValues = getActiveValues();
    const ghostValues = state.ghostDay ? state.dayValues[state.ghostDay] : null;
    const scaleMax = getScaleMax(activeValues, ghostValues);
    const rect = column.getBoundingClientRect();
    const fromBottom = rect.bottom - clientY;
    const ratio = Math.min(1, Math.max(0, fromBottom / rect.height));
    const newValue = ratio * scaleMax;
    setHourValue(state.draggingHour, state.mode === 'proportion' ? newValue.toFixed(1) : Math.round(newValue));
}

function applyPreset(preset) {
    if (!PRESETS[preset]) {
        return;
    }

    let nextValues = PRESETS[preset].slice();
    if (state.mode === 'proportion') {
        nextValues = normalizeToSum(nextValues, 100);
    }

    updateActiveValues(nextValues);
    renderDistributionEditor();
}

function resetDistribution() {
    const target = state.mode === 'proportion' ? 100 : Math.max(state.totalSessions, 100);
    updateActiveValues(HOURS.map(() => target / 24));
    renderDistributionEditor();
}

function normalizeDistribution() {
    if (state.mode !== 'proportion') {
        return;
    }
    updateActiveValues(values => normalizeToSum(values, 100));
    renderDistributionEditor();
    showSuccess('Distribution normalized to 100%');
}

// Fills the week from one arrival pattern: weekdays and weekends scaled to their
// own daily session totals. The busiest day becomes the active day.
export function setWeekProfile(preset, weekdaySessions, weekendSessions) {
    const shape = PRESETS[preset];
    const shapeTotal = shape.reduce((a, b) => a + b, 0);
    const scaled = total => shape.map(v => (v / shapeTotal) * total);

    state.mode = 'sessions';
    state.linked = weekdaySessions === weekendSessions;
    state.ghostDay = null;
    DAYS.forEach(day => {
        const isWeekend = day === 'Sat' || day === 'Sun';
        state.dayValues[day] = scaled(isWeekend ? weekendSessions : weekdaySessions);
    });
    state.activeDay = weekendSessions > weekdaySessions ? 'Sat' : 'Mon';
    state.totalSessions = Math.max(weekdaySessions, weekendSessions);
    renderDistributionEditor();
}

export function exportHourlyEditorPayload() {
    const days = {};
    DAYS.forEach(day => {
        days[day] = state.dayValues[day].map(v => Number(v));
    });
    return {
        mode: state.mode,
        linked: state.linked,
        active_day: state.activeDay,
        days
    };
}

export function getActiveDayDistributionForApi() {
    const values = getActiveValues();
    const sum = values.reduce((a, b) => a + b, 0);
    if (sum <= 0) {
        return null;
    }
    return values.map(v => v / sum);
}

// Profile payload for the day chosen in the results day picker, based on the last calculated profile
export function buildSelectedDayProfile() {
    const profile = { ...state.lastProfileConfig };
    if (profile.hourly_editor) {
        profile.hourly_editor = { ...profile.hourly_editor, active_day: state.selectedResultDay };
    }
    const selectedDayValues = state.dayValues[state.selectedResultDay] || getActiveValues();
    const selectedDaySum = selectedDayValues.reduce((a, b) => a + b, 0);
    if (selectedDaySum > 0) {
        profile.hourly_dist = selectedDayValues.map(v => v / selectedDaySum);
    }
    return profile;
}

export function getEffectiveTotalSessions() {
    if (state.mode === 'sessions') {
        const sum = getActiveValues().reduce((a, b) => a + b, 0);
        const inferred = Math.round(sum);
        if (inferred > 0) {
            state.totalSessions = inferred;
        }
        return inferred;
    }

    const enteredTotal = parseTotalSessionsInput();
    if (enteredTotal > 0) {
        state.totalSessions = enteredTotal;
    }
    return Math.max(1, Math.round(state.totalSessions));
}

export function getEffectiveSimulationRuns() {
    const entered = Math.round(Number(simulationRunsInput.value));
    const clamped = Math.min(1000, Math.max(1, isNaN(entered) ? 1 : entered));
    simulationRunsInput.value = String(clamped);
    return clamped;
}

export async function loadExample() {
    try {
        const data = await getJson('/api/example', 'Failed to load example');
        const totalSessions = data.profile.total_sessions;
        const sessionsValues = data.profile.hourly_dist.map(v => v * totalSessions);

        state.mode = 'sessions';
        state.linked = true;
        state.activeDay = 'Mon';
        state.ghostDay = null;
        DAYS.forEach(day => {
            state.dayValues[day] = sessionsValues.slice();
        });

        state.totalSessions = totalSessions;

        renderDistributionEditor();
        clearError();
        showSuccess('Example configuration loaded');
    } catch (error) {
        showError('Failed to load example: ' + error.message);
    }
}

export function initDistributionEditor() {
    totalSessionsInput.addEventListener('change', () => {
        const entered = parseTotalSessionsInput();
        if (entered > 0) {
            state.totalSessions = entered;
            totalSessionsInput.value = String(entered);
        } else {
            totalSessionsInput.value = String(Math.max(1, Math.round(state.totalSessions)));
        }
    });

    simulationRunsInput.addEventListener('change', () => {
        getEffectiveSimulationRuns();
    });

    modeSessionsBtn.addEventListener('click', () => {
        if (state.mode === 'sessions') {
            return;
        }
        const target = Math.max(state.totalSessions, 1);
        DAYS.forEach(day => {
            state.dayValues[day] = normalizeToSum(state.dayValues[day], target);
        });
        state.mode = 'sessions';
        renderDistributionEditor();
    });

    modeProportionBtn.addEventListener('click', () => {
        if (state.mode === 'proportion') {
            return;
        }
        DAYS.forEach(day => {
            state.dayValues[day] = normalizeToSum(state.dayValues[day], 100);
        });
        state.mode = 'proportion';
        renderDistributionEditor();
    });

    linkedToggle.addEventListener('click', () => {
        if (!state.linked) {
            const snapshot = state.dayValues[state.activeDay].slice();
            DAYS.forEach(day => {
                state.dayValues[day] = snapshot.slice();
            });
        }
        state.linked = !state.linked;
        if (state.linked) {
            state.ghostDay = null;
        }
        renderDistributionEditor();
    });

    copyFromDay.addEventListener('change', event => {
        const source = event.target.value;
        if (!source || source === state.activeDay) {
            return;
        }
        state.dayValues[state.activeDay] = state.dayValues[source].slice();
        copyFromDay.value = '';
        renderDistributionEditor();
    });

    compareToggle.addEventListener('click', () => {
        if (state.linked) {
            return;
        }
        if (state.ghostDay) {
            state.ghostDay = null;
        } else {
            state.ghostDay = DAYS.find(day => day !== state.activeDay) || null;
        }
        renderDistributionEditor();
    });

    compareDay.addEventListener('change', event => {
        state.ghostDay = event.target.value || null;
        renderDistributionEditor();
    });

    presetButtons.forEach(button => {
        button.addEventListener('click', () => applyPreset(button.dataset.preset));
    });

    resetDistributionBtn.addEventListener('click', resetDistribution);
    normalizeBtn.addEventListener('click', normalizeDistribution);

    document.addEventListener('mousemove', event => {
        if (state.draggingHour === null) {
            return;
        }
        updateBarFromPointer(event.clientY);
    });

    document.addEventListener('mouseup', () => {
        state.draggingHour = null;
    });

    renderDistributionEditor();
}
