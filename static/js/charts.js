// Canvas chart renderers. Pure drawing code: no application state is read here.

// Bay requirements bar chart. Canvases are sized for the device pixel ratio so charts stay sharp on retina displays.
export function drawChart(results) {
    const canvas = document.getElementById('chart-canvas');
    const ctx = canvas.getContext('2d');

    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(320, rect.width - 24);
    const height = 360;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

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

    // Clear canvas
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, width, height);

    // Draw grid lines
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;
    for (let i = 0; i <= chartMax; i++) {
        const y = height - plot.bottom - (i * scaleY);
        ctx.beginPath();
        ctx.moveTo(plot.left, y);
        ctx.lineTo(width - plot.right, y);
        ctx.stroke();

        // Y-axis labels
        ctx.fillStyle = '#666';
        ctx.font = '12px sans-serif';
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

        // Bar gradient
        const gradient = ctx.createLinearGradient(0, y, 0, height - plot.bottom);
        gradient.addColorStop(0, '#667eea');
        gradient.addColorStop(1, '#764ba2');

        ctx.fillStyle = gradient;
        ctx.fillRect(x, y, barWidth, barHeight);

        // 95% CI error bar around the mean
        if (typeof row.bays_ci_low === 'number' && typeof row.bays_ci_high === 'number') {
            const ciX = x + barWidth / 2;
            const ciLowY = height - plot.bottom - (row.bays_ci_low * scaleY);
            const ciHighY = height - plot.bottom - (row.bays_ci_high * scaleY);
            const capWidth = barWidth * 0.3;

            ctx.strokeStyle = '#1f1147';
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
            ctx.fillStyle = '#333';
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(index.toString(), x + barWidth / 2, height - plot.bottom + 10);
        }
    });

    // Draw axes
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plot.left, plot.top);
    ctx.lineTo(plot.left, height - plot.bottom);
    ctx.lineTo(width - plot.right, height - plot.bottom);
    ctx.stroke();

    // Y-axis label
    ctx.save();
    ctx.translate(24, height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#333';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Bays Needed', 0, 0);
    ctx.restore();

    // X-axis label
    ctx.fillStyle = '#333';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Hour of Day', width / 2, height - 18);
}

// Histogram chart for distributions tab
export function drawHistogram(canvasId, samples, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) {
        return;
    }
    const ctx = canvas.getContext('2d');
    const { binSize, minVal, maxVal, xLabel, yLabel, gradientTop, gradientBottom, formatter, statFormatter } = options;

    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(280, rect.width - 32);
    const height = 280;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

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

    ctx.fillStyle = '#f9f9f9';
    ctx.fillRect(0, 0, width, height);

    const yStep = Math.max(1, Math.ceil(maxCount / 5));
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;
    for (let y = 0; y <= maxCount; y += yStep) {
        const yPos = height - plot.bottom - y * scaleY;
        ctx.beginPath();
        ctx.moveTo(plot.left, yPos);
        ctx.lineTo(width - plot.right, yPos);
        ctx.stroke();
        ctx.fillStyle = '#666';
        ctx.font = '11px sans-serif';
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
        const gradient = ctx.createLinearGradient(0, y, 0, height - plot.bottom);
        gradient.addColorStop(0, gradientTop);
        gradient.addColorStop(1, gradientBottom);
        ctx.fillStyle = gradient;
        ctx.fillRect(x + 1, y, Math.max(1, barW - 2), bh);
    });

    const labelStep = numBins <= 12 ? 1 : Math.ceil(numBins / 12);
    ctx.fillStyle = '#333';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    bins.forEach((_, i) => {
        if (i % labelStep === 0) {
            const x = plot.left + (i + 0.5) * barW;
            ctx.fillText(formatter(minVal + i * binSize), x, height - plot.bottom + 8);
        }
    });

    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plot.left, plot.top);
    ctx.lineTo(plot.left, height - plot.bottom);
    ctx.lineTo(width - plot.right, height - plot.bottom);
    ctx.stroke();

    ctx.save();
    ctx.translate(16, height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#333';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();

    ctx.fillStyle = '#333';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(xLabel, width / 2, height - 14);

    if (samples.length > 0) {
        const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
        const sorted = [...samples].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        ctx.fillStyle = '#667eea';
        ctx.font = '10px sans-serif';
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
    const ctx = canvas.getContext('2d');

    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(280, rect.width - 32);
    const height = 280;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const plot = { top: 40, right: 20, bottom: 52, left: 58 };

    ctx.fillStyle = '#f9f9f9';
    ctx.fillRect(0, 0, width, height);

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
        ctx.fillStyle = '#666';
        ctx.font = '13px sans-serif';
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
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;
    for (let i = 0; i <= yTicks; i++) {
        const v = yLow + (yHigh - yLow) * (i / yTicks);
        const y = yPos(v);
        ctx.beginPath();
        ctx.moveTo(plot.left, y);
        ctx.lineTo(width - plot.right, y);
        ctx.stroke();
        ctx.fillStyle = '#666';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(options.yFormatter(v), plot.left - 6, y);
    }

    // Recommended bay count marker
    if (typeof options.recommendedBays === 'number' &&
        options.recommendedBays >= xMin && options.recommendedBays <= xMax) {
        const x = xPos(options.recommendedBays);
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(x, plot.top);
        ctx.lineTo(x, height - plot.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#059669';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('recommended', x, plot.top - 4);
    }

    // Series lines and point markers
    seriesDefs.forEach(def => {
        ctx.strokeStyle = def.color;
        ctx.lineWidth = 2;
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

        scenarios.forEach(s => {
            const v = s[def.key];
            if (typeof v !== 'number' || !isFinite(v)) {
                return;
            }
            ctx.fillStyle = def.color;
            ctx.beginPath();
            ctx.arc(xPos(s.bays), yPos(v), 3, 0, Math.PI * 2);
            ctx.fill();
        });
    });

    // Axes
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plot.left, plot.top);
    ctx.lineTo(plot.left, height - plot.bottom);
    ctx.lineTo(width - plot.right, height - plot.bottom);
    ctx.stroke();

    // X-axis ticks and label
    ctx.fillStyle = '#333';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    xValues.forEach(bays => {
        ctx.fillText(String(bays), xPos(bays), height - plot.bottom + 8);
    });
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('Number of Bays', width / 2, height - 14);

    // Y-axis label
    ctx.save();
    ctx.translate(16, height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#333';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.yLabel, 0, 0);
    ctx.restore();

    // Legend (top-right, built right to left)
    let legendX = width - plot.right;
    for (let i = seriesDefs.length - 1; i >= 0; i--) {
        const def = seriesDefs[i];
        ctx.font = '10px sans-serif';
        const labelWidth = ctx.measureText(def.label).width;
        ctx.fillStyle = '#333';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(def.label, legendX, plot.top - 22);
        legendX -= labelWidth + 8;
        ctx.strokeStyle = def.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(legendX - 14, plot.top - 22);
        ctx.lineTo(legendX, plot.top - 22);
        ctx.stroke();
        legendX -= 14 + 14;
    }
}

// Multi-series line chart for 10-year scenario forecasts (x = year)
export function drawScenarioLineChart(canvasId, scenarioGroups, valueKey, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || scenarioGroups.length === 0) {
        return;
    }
    const ctx = canvas.getContext('2d');

    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(280, rect.width - 32);
    const height = 280;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const plot = { top: 36, right: 20, bottom: 40, left: 50 };

    ctx.fillStyle = '#f9f9f9';
    ctx.fillRect(0, 0, width, height);

    const allValues = [];
    const allYears = [];
    scenarioGroups.forEach(group => {
        group.points.forEach(point => {
            allValues.push(point[valueKey]);
            allYears.push(point.year);
        });
    });

    if (allValues.length === 0) {
        ctx.fillStyle = '#666';
        ctx.font = '13px sans-serif';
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
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;
    for (let i = 0; i <= yTicks; i++) {
        const v = yLow + (yHigh - yLow) * (i / yTicks);
        const y = yPos(v);
        ctx.beginPath();
        ctx.moveTo(plot.left, y);
        ctx.lineTo(width - plot.right, y);
        ctx.stroke();
        ctx.fillStyle = '#666';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(options.yFormatter(v), plot.left - 6, y);
    }

    // X-axis year labels
    ctx.fillStyle = '#666';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let year = xMin; year <= xMax; year++) {
        ctx.fillText(`Y${year}`, xPos(year), height - plot.bottom + 6);
    }

    // Series lines and point markers
    scenarioGroups.forEach(group => {
        ctx.strokeStyle = group.color;
        ctx.lineWidth = 2;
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

        ctx.fillStyle = group.color;
        group.points.forEach(point => {
            ctx.beginPath();
            ctx.arc(xPos(point.year), yPos(point[valueKey]), 3, 0, Math.PI * 2);
            ctx.fill();
        });
    });

    // Legend
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let legendX = plot.left;
    const legendY = 16;
    scenarioGroups.forEach(group => {
        ctx.fillStyle = group.color;
        ctx.fillRect(legendX, legendY - 5, 10, 10);
        ctx.fillStyle = '#333';
        ctx.fillText(group.name.replace(/ \(.*\)$/, ''), legendX + 14, legendY);
        legendX += ctx.measureText(group.name).width + 30;
    });
}
