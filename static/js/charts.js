// Canvas chart renderers. Pure drawing code: no application state is read here.

// Matches the --app-* tokens in style.css (canvas cannot use CSS variables directly)
export const CHART_COLORS = {
    accent: '#0b6e5f',
    secondary: '#c2410c',
    neutral: '#6b7771',
    ink: '#16211c',
    muted: '#4a5852',
    grid: '#edf0ee',
    axis: '#b9c2bd',
    surface: '#ffffff'
};

// One look per forecast scenario, shared by every chart that shows them
export const FORECAST_SERIES_STYLES = {
    'Government Policy Drift (downside)': { color: CHART_COLORS.neutral, dash: '7 5' },
    'Steady Mandate (base case)': { color: CHART_COLORS.accent, dash: null },
    'Accelerated Adoption (upside)': { color: CHART_COLORS.secondary, dash: null }
};

const FONT_FAMILY = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const LABEL_FONT = `12px ${FONT_FAMILY}`;
const TITLE_FONT = `600 12px ${FONT_FAMILY}`;

// Sizes a canvas to its container's content box, scaled for the device pixel
// ratio so charts stay sharp on retina displays, and clears it.
function prepareCanvas(canvas, height) {
    const container = canvas.parentElement;
    const style = getComputedStyle(container);
    const available = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const width = Math.max(280, available);
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = CHART_COLORS.surface;
    ctx.fillRect(0, 0, width, height);
    return { ctx, width };
}

function setDash(ctx, dash) {
    ctx.setLineDash(dash ? dash.split(' ').map(Number) : []);
}

function drawBaseline(ctx, plot, width, height) {
    ctx.strokeStyle = CHART_COLORS.axis;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plot.left, height - plot.bottom);
    ctx.lineTo(width - plot.right, height - plot.bottom);
    ctx.stroke();
}

// Bar with a rounded top, anchored square to the baseline
function drawBar(ctx, x, y, width, height) {
    if (height <= 0) {
        return;
    }
    const radius = Math.min(4, width / 2, height);
    ctx.fillStyle = CHART_COLORS.accent;
    ctx.beginPath();
    ctx.moveTo(x, y + height);
    ctx.lineTo(x, y + radius);
    ctx.arcTo(x, y, x + radius, y, radius);
    ctx.lineTo(x + width - radius, y);
    ctx.arcTo(x + width, y, x + width, y + radius, radius);
    ctx.lineTo(x + width, y + height);
    ctx.fill();
}

// Draws line-and-label legend entries from the left, wrapping when out of room
function drawLegend(ctx, entries, left, right) {
    ctx.font = LABEL_FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let x = left;
    let y = 12;
    entries.forEach(({ label, color, dash }) => {
        const entryWidth = 30 + ctx.measureText(label).width;
        if (x > left && x + entryWidth > right) {
            x = left;
            y += 20;
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        setDash(ctx, dash);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 24, y);
        ctx.stroke();
        setDash(ctx, null);
        ctx.fillStyle = CHART_COLORS.ink;
        ctx.fillText(label, x + 30, y);
        x += entryWidth + 18;
    });
    return y + 12;
}

// Bay requirements bar chart
export function drawChart(results) {
    const canvas = document.getElementById('chart-canvas');
    const height = 360;
    const { ctx, width } = prepareCanvas(canvas, height);

    const plot = {
        top: 28,
        right: 20,
        bottom: 72,
        left: 74
    };

    const maxBays = Math.max(...results.map(r => r.bays_ci_high ?? r.bays_needed));
    const chartMax = Math.max(1, maxBays);
    const plotWidth = width - plot.left - plot.right;
    const plotHeight = height - plot.top - plot.bottom;
    const dataWidth = plotWidth / 24;
    const scaleY = plotHeight / (chartMax * 1.1);
    const xTickStep = dataWidth < 22 ? 2 : 1;

    // Draw grid lines
    ctx.strokeStyle = CHART_COLORS.grid;
    ctx.lineWidth = 1;
    for (let i = 0; i <= chartMax; i++) {
        const y = height - plot.bottom - (i * scaleY);
        ctx.beginPath();
        ctx.moveTo(plot.left, y);
        ctx.lineTo(width - plot.right, y);
        ctx.stroke();

        // Y-axis labels
        ctx.fillStyle = CHART_COLORS.muted;
        ctx.font = LABEL_FONT;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(i.toString(), plot.left - 18, y);
    }

    // Draw bars (median bays needed, with 95% CI error bars around the mean)
    results.forEach((row, index) => {
        const x = plot.left + (index * dataWidth) + (dataWidth * 0.12);
        const barWidth = dataWidth * 0.8;
        const barHeight = row.bays_needed * scaleY;
        const y = height - plot.bottom - barHeight;

        drawBar(ctx, x, y, barWidth, barHeight);

        // 95% CI error bar around the mean
        if (typeof row.bays_ci_low === 'number' && typeof row.bays_ci_high === 'number') {
            const ciX = x + barWidth / 2;
            const ciLowY = height - plot.bottom - (row.bays_ci_low * scaleY);
            const ciHighY = height - plot.bottom - (row.bays_ci_high * scaleY);
            const capWidth = barWidth * 0.3;

            ctx.strokeStyle = CHART_COLORS.ink;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(ciX, ciLowY);
            ctx.lineTo(ciX, ciHighY);
            ctx.moveTo(ciX - capWidth / 2, ciLowY);
            ctx.lineTo(ciX + capWidth / 2, ciLowY);
            ctx.moveTo(ciX - capWidth / 2, ciHighY);
            ctx.lineTo(ciX + capWidth / 2, ciHighY);
            ctx.stroke();
        }

        // Hour label
        if (index % xTickStep === 0) {
            ctx.fillStyle = CHART_COLORS.muted;
            ctx.font = TITLE_FONT;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(index.toString(), x + barWidth / 2, height - plot.bottom + 10);
        }
    });

    drawBaseline(ctx, plot, width, height);

    // Y-axis label
    ctx.save();
    ctx.translate(24, height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.font = TITLE_FONT;
    ctx.textAlign = 'center';
    ctx.fillText('Bays needed', 0, 0);
    ctx.restore();

    // X-axis label
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.font = TITLE_FONT;
    ctx.textAlign = 'center';
    ctx.fillText('Hour of day', width / 2, height - 18);
}

// Histogram chart for distributions tab
export function drawHistogram(canvasId, samples, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) {
        return;
    }
    const { binSize, minVal, maxVal, xLabel, yLabel, formatter, statFormatter } = options;

    const height = 300;
    const { ctx, width } = prepareCanvas(canvas, height);

    const plot = { top: 32, right: 20, bottom: 62, left: 54 };

    const numBins = Math.max(1, Math.ceil((maxVal - minVal) / binSize));
    const bins = Array(numBins).fill(0);
    samples.forEach(v => {
        const idx = Math.min(numBins - 1, Math.floor((v - minVal) / binSize));
        if (idx >= 0) {
            bins[idx]++;
        }
    });

    const maxCount = bins.reduce((m, v) => Math.max(m, v), 1);
    const plotWidth = width - plot.left - plot.right;
    const plotHeight = height - plot.top - plot.bottom;
    const barW = plotWidth / numBins;
    const scaleY = plotHeight / maxCount;

    const yStep = Math.max(1, Math.ceil(maxCount / 5));
    ctx.strokeStyle = CHART_COLORS.grid;
    ctx.lineWidth = 1;
    for (let y = 0; y <= maxCount; y += yStep) {
        const yPos = height - plot.bottom - y * scaleY;
        ctx.beginPath();
        ctx.moveTo(plot.left, yPos);
        ctx.lineTo(width - plot.right, yPos);
        ctx.stroke();
        ctx.fillStyle = CHART_COLORS.muted;
        ctx.font = LABEL_FONT;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(y), plot.left - 6, yPos);
    }

    bins.forEach((count, i) => {
        if (count === 0) {
            return;
        }
        const x = plot.left + i * barW;
        const bh = count * scaleY;
        const y = height - plot.bottom - bh;
        drawBar(ctx, x + 1, y, Math.max(1, barW - 2), bh);
    });

    const labelStep = numBins <= 12 ? 1 : Math.ceil(numBins / 12);
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.font = LABEL_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    bins.forEach((_, i) => {
        if (i % labelStep === 0) {
            const x = plot.left + (i + 0.5) * barW;
            ctx.fillText(formatter(minVal + i * binSize), x, height - plot.bottom + 8);
        }
    });

    drawBaseline(ctx, plot, width, height);

    ctx.save();
    ctx.translate(16, height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.font = TITLE_FONT;
    ctx.textAlign = 'center';
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();

    ctx.fillStyle = CHART_COLORS.muted;
    ctx.font = TITLE_FONT;
    ctx.textAlign = 'center';
    ctx.fillText(xLabel, width / 2, height - 14);

    if (samples.length > 0) {
        const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
        const sorted = [...samples].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        ctx.fillStyle = CHART_COLORS.muted;
        ctx.font = LABEL_FONT;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText(`n=${samples.length}  mean: ${statFormatter(mean)}  median: ${statFormatter(median)}`, width - plot.right, plot.top - 20);
    }
}

// Multi-series line chart for investment scenarios (null values render as gaps)
export function drawInvestmentLineChart(canvasId, scenarios, seriesDefs, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || scenarios.length === 0) {
        return;
    }
    const height = 300;
    const { ctx, width } = prepareCanvas(canvas, height);

    const plot = { top: 40, right: 20, bottom: 52, left: 58 };
    if (seriesDefs.length > 1) {
        plot.top = drawLegend(ctx, seriesDefs, plot.left, width - plot.right) + 24;
    }

    const allValues = [];
    seriesDefs.forEach(def => {
        scenarios.forEach(s => {
            const v = s[def.key];
            if (typeof v === 'number' && isFinite(v)) {
                allValues.push(v);
            }
        });
    });

    if (allValues.length === 0) {
        ctx.fillStyle = CHART_COLORS.muted;
        ctx.font = LABEL_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('No data for these assumptions', width / 2, height / 2);
        return;
    }

    const maxY = Math.max(...allValues);
    const yLow = Math.min(0, ...allValues);
    const yHigh = maxY > 0 ? maxY * 1.15 : 1;

    const xValues = scenarios.map(s => s.bays);
    const xMin = Math.min(...xValues);
    const xMax = Math.max(...xValues);
    const plotWidth = width - plot.left - plot.right;
    const plotHeight = height - plot.top - plot.bottom;
    const scaleX = xMax > xMin ? plotWidth / (xMax - xMin) : 0;
    const scaleY = plotHeight / (yHigh - yLow);

    const xPos = bays => xMax > xMin
        ? plot.left + (bays - xMin) * scaleX
        : plot.left + plotWidth / 2;
    const yPos = v => height - plot.bottom - (v - yLow) * scaleY;

    // Gridlines and y-axis labels
    const yTicks = 5;
    ctx.strokeStyle = CHART_COLORS.grid;
    ctx.lineWidth = 1;
    for (let i = 0; i <= yTicks; i++) {
        const v = yLow + (yHigh - yLow) * (i / yTicks);
        const y = yPos(v);
        ctx.beginPath();
        ctx.moveTo(plot.left, y);
        ctx.lineTo(width - plot.right, y);
        ctx.stroke();
        ctx.fillStyle = CHART_COLORS.muted;
        ctx.font = LABEL_FONT;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(options.yFormatter(v), plot.left - 6, y);
    }

    // Recommended bay count marker
    if (typeof options.recommendedBays === 'number' &&
        options.recommendedBays >= xMin && options.recommendedBays <= xMax) {
        const x = xPos(options.recommendedBays);
        ctx.strokeStyle = CHART_COLORS.ink;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(x, plot.top);
        ctx.lineTo(x, height - plot.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = CHART_COLORS.ink;
        ctx.font = TITLE_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('recommended', x, plot.top - 4);
    }

    // Series lines and point markers
    seriesDefs.forEach(def => {
        ctx.strokeStyle = def.color;
        ctx.lineWidth = 2.5;
        setDash(ctx, def.dash);
        ctx.beginPath();
        let pen = false;
        scenarios.forEach(s => {
            const v = s[def.key];
            if (typeof v !== 'number' || !isFinite(v)) {
                pen = false;
                return;
            }
            const x = xPos(s.bays);
            const y = yPos(v);
            if (pen) {
                ctx.lineTo(x, y);
            } else {
                ctx.moveTo(x, y);
                pen = true;
            }
        });
        ctx.stroke();
        setDash(ctx, null);

        scenarios.forEach(s => {
            const v = s[def.key];
            if (typeof v !== 'number' || !isFinite(v)) {
                return;
            }
            ctx.fillStyle = def.color;
            ctx.beginPath();
            ctx.arc(xPos(s.bays), yPos(v), 4, 0, Math.PI * 2);
            ctx.fill();
        });
    });

    drawBaseline(ctx, plot, width, height);

    // X-axis ticks and label
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.font = LABEL_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    xValues.forEach(bays => {
        ctx.fillText(String(bays), xPos(bays), height - plot.bottom + 8);
    });
    ctx.font = TITLE_FONT;
    ctx.fillText('Number of bays', width / 2, height - 14);

    // Y-axis label
    ctx.save();
    ctx.translate(16, height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.font = TITLE_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.yLabel, 0, 0);
    ctx.restore();
}

// Multi-series line chart for 10-year scenario forecasts (x = year)
export function drawScenarioLineChart(canvasId, scenarioGroups, valueKey, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || scenarioGroups.length === 0) {
        return;
    }
    const height = 300;
    const { ctx, width } = prepareCanvas(canvas, height);

    const plot = { top: 36, right: 20, bottom: 40, left: 50 };
    const legendEntries = scenarioGroups.map(group => ({
        ...group,
        label: group.name.replace(/ \(.*\)$/, '')
    }));
    plot.top = drawLegend(ctx, legendEntries, plot.left, width - plot.right) + 12;

    const allValues = [];
    const allYears = [];
    scenarioGroups.forEach(group => {
        group.points.forEach(point => {
            allValues.push(point[valueKey]);
            allYears.push(point.year);
        });
    });

    if (allValues.length === 0) {
        ctx.fillStyle = CHART_COLORS.muted;
        ctx.font = LABEL_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('No forecast data', width / 2, height / 2);
        return;
    }

    const yLow = Math.min(0, ...allValues);
    const yHigh = Math.max(...allValues) * 1.15 || 1;
    const xMin = Math.min(...allYears);
    const xMax = Math.max(...allYears);
    const plotWidth = width - plot.left - plot.right;
    const plotHeight = height - plot.top - plot.bottom;
    const scaleX = xMax > xMin ? plotWidth / (xMax - xMin) : 0;
    const scaleY = plotHeight / (yHigh - yLow || 1);

    const xPos = year => xMax > xMin ? plot.left + (year - xMin) * scaleX : plot.left + plotWidth / 2;
    const yPos = v => height - plot.bottom - (v - yLow) * scaleY;

    // Gridlines and y-axis labels
    const yTicks = 5;
    ctx.strokeStyle = CHART_COLORS.grid;
    ctx.lineWidth = 1;
    for (let i = 0; i <= yTicks; i++) {
        const v = yLow + (yHigh - yLow) * (i / yTicks);
        const y = yPos(v);
        ctx.beginPath();
        ctx.moveTo(plot.left, y);
        ctx.lineTo(width - plot.right, y);
        ctx.stroke();
        ctx.fillStyle = CHART_COLORS.muted;
        ctx.font = LABEL_FONT;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(options.yFormatter(v), plot.left - 6, y);
    }

    // X-axis year labels
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.font = LABEL_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let year = xMin; year <= xMax; year++) {
        ctx.fillText(`Y${year}`, xPos(year), height - plot.bottom + 6);
    }

    // Series lines and point markers
    scenarioGroups.forEach(group => {
        ctx.strokeStyle = group.color;
        ctx.lineWidth = 2.5;
        setDash(ctx, group.dash);
        ctx.beginPath();
        group.points.forEach((point, idx) => {
            const x = xPos(point.year);
            const y = yPos(point[valueKey]);
            if (idx === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        });
        ctx.stroke();
        setDash(ctx, null);

        ctx.fillStyle = group.color;
        group.points.forEach(point => {
            ctx.beginPath();
            ctx.arc(xPos(point.year), yPos(point[valueKey]), 4, 0, Math.PI * 2);
            ctx.fill();
        });
    });
}
