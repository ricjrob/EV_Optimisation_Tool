export const gbpFormatter = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 0
});

const HTML_ESCAPES = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
};

// Escapes text for interpolation into HTML (element content or quoted attribute values).
export function escapeHtml(value) {
    if (value === null || value === undefined) {
        return '';
    }
    return String(value).replace(/[&<>"']/g, char => HTML_ESCAPES[char]);
}

export function formatPaybackYears(value, horizon) {
    if (value === null || value === undefined) {
        return 'Never';
    }
    if (value > horizon) {
        return `>${horizon} yrs`;
    }
    return `${value.toFixed(1)} yrs`;
}

// £1.2m / £720k / £950 for headline values; negatives keep their sign
export function formatCompactGbp(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return 'n/a';
    }
    const sign = value < 0 ? '−' : '';
    const abs = Math.abs(value);
    if (abs >= 1e6) {
        return `${sign}£${(abs / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}m`;
    }
    if (abs >= 1e4) {
        return `${sign}£${Math.round(abs / 1e3)}k`;
    }
    return `${sign}${gbpFormatter.format(abs)}`;
}

// "6.3 years" or "Not within 10 years"
export function formatPaybackPlain(value, horizon) {
    if (value === null || value === undefined || value > horizon) {
        return `Not within ${horizon} years`;
    }
    return `${value.toFixed(1)} years`;
}

// Parses money typed with optional £ sign and thousands separators; NaN if invalid
export function parseMoney(text) {
    const cleaned = String(text ?? '').replace(/[£,\s]/g, '');
    return cleaned === '' ? NaN : Number(cleaned);
}

// Groups thousands for display in a text input (120000 -> "120,000")
export function formatMoneyInput(value) {
    return Number.isFinite(value)
        ? value.toLocaleString('en-GB', { maximumFractionDigits: 2 })
        : '';
}
