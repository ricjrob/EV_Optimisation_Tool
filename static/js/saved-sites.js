// Saved appraisals and the side-by-side site comparison. Appraisals are kept in
// this browser's localStorage (inputs plus a snapshot of the headline results), so
// comparing sites needs no recalculation.
import {
    saveAppraisalBtn,
    saveDialog,
    saveDialogForm,
    saveNameInput,
    saveDialogError,
    saveDialogCancelBtn,
    savedStatus,
    savedEmpty,
    savedListSection,
    savedTableBody,
    savedSelectionHint,
    compareBtn,
    comparisonSection,
    comparisonNotice,
    comparisonTable,
    printComparisonBtn
} from './dom.js';
import { state } from './state.js';
import { escapeHtml, gbpFormatter, formatCompactGbp, formatPaybackPlain } from './format.js';
import { buildAppraisalSnapshot, renderRecommendation } from './recommendation.js';
import { openSavedAppraisal } from './appraisal.js';
import { onViewShown } from './views.js';

const STORAGE_KEY = 'ev-site-appraisal.saved-sites.v1';
const MAX_COMPARE = 4;
const HORIZON_YEARS = 10;

const selectedForComparison = new Set();

// ---- Storage --------------------------------------------------------------

export function loadSavedSites() {
    try {
        const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        return Array.isArray(parsed)
            ? parsed.filter(site => site && typeof site.id === 'string' && site.result)
            : [];
    } catch {
        return [];
    }
}

function storeSavedSites(sites) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sites));
}

// Adds a new saved site or replaces the one with the same id; returns the record
function upsertSavedSite(record) {
    const sites = loadSavedSites().filter(site => site.id !== record.id);
    sites.unshift(record);
    storeSavedSites(sites);
    return record;
}

function deleteSavedSite(id) {
    storeSavedSites(loadSavedSites().filter(site => site.id !== id));
    selectedForComparison.delete(id);
}

// ---- Formatting -----------------------------------------------------------

function formatSessions(site) {
    return site.weekday === site.weekend
        ? `${site.weekday.toLocaleString('en-GB')} a day`
        : `${site.weekday.toLocaleString('en-GB')} weekdays, ${site.weekend.toLocaleString('en-GB')} weekends`;
}

function formatSavedDate(iso) {
    return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function verdictHtml(verdictId, label) {
    return `<span class="verdict verdict-small verdict-${escapeHtml(verdictId)}">${escapeHtml(label)}</span>`;
}

function formatPence(poundsPerKwh) {
    return poundsPerKwh < 1 ? `${Math.round(poundsPerKwh * 100)}p` : `£${poundsPerKwh.toFixed(2)}`;
}

function valuePerPound(result) {
    return result.capex > 0 ? result.npv / result.capex : null;
}

function demandCaseText(summary) {
    if (!summary) {
        return 'Not available';
    }
    return `${formatPaybackPlain(summary.paybackYears, HORIZON_YEARS)} · ${formatCompactGbp(summary.npv)}`;
}

// ---- Saving from the recommendation screen ---------------------------------

function showSaveDialogError(message) {
    saveDialogError.textContent = message;
    saveNameInput.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function openSaveDialog() {
    const appraisal = state.appraisal;
    if (!appraisal) {
        return;
    }
    saveNameInput.value = appraisal.siteName || `${appraisal.siteTypeLabel} site`;
    showSaveDialogError('');
    saveDialog.showModal();
    saveNameInput.select();
}

async function saveCurrentAppraisal(event) {
    event.preventDefault();
    const name = saveNameInput.value.trim();
    if (!name) {
        showSaveDialogError('Enter a name so you can find this site later.');
        saveNameInput.focus();
        return;
    }
    saveDialog.close();

    saveAppraisalBtn.disabled = true;
    saveAppraisalBtn.textContent = 'Saving…';
    try {
        const snapshot = await buildAppraisalSnapshot();
        if (!snapshot) {
            throw new Error('The recommendation changed while saving. Please try again.');
        }
        const savedAt = new Date().toISOString();
        upsertSavedSite({ ...snapshot, siteName: name, savedAt });
        state.appraisal.siteName = name;
        state.appraisal.savedAt = savedAt;
    } catch (error) {
        const message = error instanceof DOMException
            ? 'This browser could not store the appraisal (storage may be full or turned off).'
            : error.message;
        window.alert(`Could not save the appraisal. ${message}`);
    } finally {
        saveAppraisalBtn.disabled = false;
        renderRecommendation();
    }
}

// ---- Saved sites screen -----------------------------------------------------

function setSavedStatus(message) {
    savedStatus.textContent = message;
}

function renderSelectionControls(sites) {
    const count = selectedForComparison.size;
    compareBtn.disabled = count < 2;
    savedSelectionHint.textContent = count === 0
        ? `Select 2 to ${MAX_COMPARE} sites to compare them side by side.`
        : count === 1
            ? 'Select at least one more site to compare.'
            : `${count} sites selected${count === MAX_COMPARE ? ` (the most you can compare at once)` : ''}.`;
    savedTableBody.querySelectorAll('input[type="checkbox"]').forEach(box => {
        box.disabled = !box.checked && count >= MAX_COMPARE;
    });
    if (sites.length < 2) {
        savedSelectionHint.textContent = 'Save at least two sites to compare them.';
    }
}

function renderSavedList() {
    const sites = loadSavedSites();
    // Forget selections for sites that no longer exist
    [...selectedForComparison].forEach(id => {
        if (!sites.some(site => site.id === id)) {
            selectedForComparison.delete(id);
        }
    });

    savedEmpty.classList.toggle('hidden', sites.length > 0);
    savedListSection.classList.toggle('hidden', sites.length === 0);
    if (sites.length === 0) {
        comparisonSection.classList.add('hidden');
        return;
    }

    savedTableBody.innerHTML = sites.map(site => {
        const r = site.result;
        const id = escapeHtml(site.id);
        const name = escapeHtml(site.siteName);
        return `
            <tr>
                <td class="saved-select">
                    <input type="checkbox" id="compare-${id}" data-site-id="${id}"${selectedForComparison.has(site.id) ? ' checked' : ''}>
                    <label for="compare-${id}" class="visually-hidden">Compare ${name}</label>
                </td>
                <th scope="row">
                    <span class="saved-name">${name}</span>
                    <span class="saved-meta">${escapeHtml(site.siteTypeLabel)} · ${escapeHtml(formatSessions(site))}</span>
                </th>
                <td>${verdictHtml(r.verdictId, r.verdictLabel)}</td>
                <td>${escapeHtml(r.bays)}</td>
                <td>${escapeHtml(gbpFormatter.format(r.capex))}</td>
                <td>${escapeHtml(formatPaybackPlain(r.paybackYears, HORIZON_YEARS))}</td>
                <td>${escapeHtml(formatCompactGbp(r.npv))}</td>
                <td>${escapeHtml(formatSavedDate(site.savedAt))}</td>
                <td class="saved-actions">
                    <button type="button" class="link-button" data-open-site="${id}">Open<span class="visually-hidden"> ${name}</span></button>
                    <button type="button" class="link-button link-button-danger" data-delete-site="${id}">Delete<span class="visually-hidden"> ${name}</span></button>
                </td>
            </tr>`;
    }).join('');
    renderSelectionControls(sites);
}

// One comparison row: label plus a cell per site; `best` marks the winning cells
function comparisonRow(label, sites, cell, { best = null, hint = '' } = {}) {
    const bestIds = best ? best(sites) : new Set();
    const cells = sites.map(site => {
        const isBest = bestIds.has(site.id);
        return `<td${isBest ? ' class="comparison-best"' : ''}>${cell(site)}${isBest ? ' <span class="best-tag">Best</span>' : ''}</td>`;
    }).join('');
    const hintHtml = hint ? `<span class="comparison-hint">${escapeHtml(hint)}</span>` : '';
    return `<tr><th scope="row">${escapeHtml(label)}${hintHtml}</th>${cells}</tr>`;
}

// Ids of the sites with the highest (or lowest) value; none if all are equal or missing
function bestBy(valueOf, { lowest = false } = {}) {
    return sites => {
        const values = sites.map(site => ({ id: site.id, value: valueOf(site) }))
            .filter(item => item.value !== null && item.value !== undefined && Number.isFinite(item.value));
        if (values.length < 2) {
            return new Set();
        }
        const target = lowest
            ? Math.min(...values.map(item => item.value))
            : Math.max(...values.map(item => item.value));
        const winners = values.filter(item => item.value === target);
        return winners.length === values.length ? new Set() : new Set(winners.map(item => item.id));
    };
}

function assumptionsDiffer(sites) {
    const keys = ['costPerBay', 'marginPerKwh', 'opexPerBay', 'discountRate'];
    return keys.some(key => new Set(sites.map(site => site.assumptions?.[key])).size > 1);
}

function renderComparison() {
    const sites = loadSavedSites().filter(site => selectedForComparison.has(site.id));
    if (sites.length < 2) {
        comparisonSection.classList.add('hidden');
        return;
    }
    // A payback that never happens counts as the worst for "best" marking
    const paybackOf = site => site.result.paybackYears ?? Infinity;

    const header = `<thead><tr><td></td>${sites.map(site => `
        <th scope="col">
            <span class="saved-name">${escapeHtml(site.siteName)}</span>
            <span class="saved-meta">Saved ${escapeHtml(formatSavedDate(site.savedAt))}</span>
        </th>`).join('')}</tr></thead>`;
    const rows = [
        comparisonRow('Verdict', sites, s => verdictHtml(s.result.verdictId, s.result.verdictLabel)),
        comparisonRow('Site type', sites, s => escapeHtml(s.siteTypeLabel)),
        comparisonRow('Charging sessions', sites, s => escapeHtml(formatSessions(s))),
        comparisonRow('Bays to install', sites, s => escapeHtml(
            `${s.result.bays} (${s.result.chargers} × ${s.assumptions.chargerKw} kW chargers)`)),
        comparisonRow('Upfront cost', sites, s => escapeHtml(gbpFormatter.format(s.result.capex))),
        comparisonRow('Pays back in', sites, s => escapeHtml(formatPaybackPlain(s.result.paybackYears, HORIZON_YEARS)),
            { best: bestBy(paybackOf, { lowest: true }) }),
        comparisonRow('10-year value', sites, s => escapeHtml(formatCompactGbp(s.result.npv)),
            { best: bestBy(s => s.result.npv) }),
        comparisonRow('Value per £1 invested', sites, s => {
            const ratio = valuePerPound(s.result);
            return ratio === null ? 'n/a' : escapeHtml(`${ratio < 0 ? '−' : ''}£${Math.abs(ratio).toFixed(2)}`);
        }, { best: bestBy(s => valuePerPound(s.result)), hint: '10-year value divided by upfront cost. Fairer between sites of different sizes.' }),
        comparisonRow('Drivers who find a free bay', sites, s => escapeHtml(`${s.result.servedOutOf100} in 100`),
            { best: bestBy(s => s.result.servedOutOf100) }),
        comparisonRow('Peak site load', sites, s => escapeHtml(s.result.peakPowerKw === null
            ? 'n/a'
            : `${Math.round(s.result.peakPowerKw).toLocaleString('en-GB')} kW`)),
        comparisonRow('More bays needed from', sites, s => escapeHtml(s.result.expansionYear
            ? `About Year ${s.result.expansionYear} (${s.result.year10Bays} bays by Year ${HORIZON_YEARS})`
            : `Not within ${HORIZON_YEARS} years`), { hint: 'If EV use grows as expected.' }),
        comparisonRow('If demand is 20% lower', sites, s => escapeHtml(demandCaseText(s.result.lowDemand)),
            { hint: 'Pays back in · 10-year value' }),
        comparisonRow('If demand is 20% higher', sites, s => escapeHtml(demandCaseText(s.result.highDemand)),
            { hint: 'Pays back in · 10-year value' }),
        comparisonRow('Budget', sites, s => escapeHtml(s.budget
            ? `${gbpFormatter.format(s.budget)} (${s.result.capex > s.budget ? 'over budget' : 'within budget'})`
            : 'None set')),
        comparisonRow('Cost assumptions', sites, s => escapeHtml(
            `${gbpFormatter.format(s.assumptions.costPerBay)} per bay, ${formatPence(s.assumptions.marginPerKwh)} profit per kWh, ` +
            `${gbpFormatter.format(s.assumptions.opexPerBay)} a year running cost, ${s.assumptions.discountRate}% cost of money`))
    ];
    comparisonTable.innerHTML = `<caption class="visually-hidden">Comparison of selected sites</caption>${header}<tbody>${rows.join('')}</tbody>`;
    comparisonNotice.classList.toggle('hidden', !assumptionsDiffer(sites));
    comparisonSection.classList.remove('hidden');
}

function handleTableClick(event) {
    const openId = event.target.closest('[data-open-site]')?.dataset.openSite;
    const deleteId = event.target.closest('[data-delete-site]')?.dataset.deleteSite;
    const site = loadSavedSites().find(s => s.id === (openId || deleteId));
    if (!site) {
        return;
    }
    if (openId) {
        openSavedAppraisal(site);
        return;
    }
    if (window.confirm(`Delete the saved appraisal for “${site.siteName}”? This can’t be undone.`)) {
        deleteSavedSite(site.id);
        if (state.appraisal?.id === site.id) {
            delete state.appraisal.savedAt;
        }
        setSavedStatus(`Deleted ${site.siteName}.`);
        renderSavedList();
        renderComparison();
        compareBtn.focus();
    }
}

function handleSelectionChange(event) {
    const box = event.target.closest('input[data-site-id]');
    if (!box) {
        return;
    }
    if (box.checked) {
        selectedForComparison.add(box.dataset.siteId);
    } else {
        selectedForComparison.delete(box.dataset.siteId);
    }
    renderSelectionControls(loadSavedSites());
    // Keep an open comparison in step with the selection
    if (!comparisonSection.classList.contains('hidden')) {
        renderComparison();
    }
}

export function initSavedSites() {
    saveAppraisalBtn.addEventListener('click', openSaveDialog);
    saveDialogForm.addEventListener('submit', saveCurrentAppraisal);
    saveDialogCancelBtn.addEventListener('click', () => saveDialog.close());
    saveNameInput.addEventListener('input', () => showSaveDialogError(''));

    savedTableBody.addEventListener('click', handleTableClick);
    savedTableBody.addEventListener('change', handleSelectionChange);
    compareBtn.addEventListener('click', () => {
        renderComparison();
        comparisonSection.scrollIntoView({ block: 'start' });
        comparisonSection.querySelector('h2')?.focus({ preventScroll: true });
    });
    printComparisonBtn.addEventListener('click', () => window.print());

    onViewShown('saved', () => {
        setSavedStatus('');
        renderSavedList();
        renderComparison();
    });
}
