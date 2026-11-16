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
