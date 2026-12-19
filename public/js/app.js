const selectors = {
  service: document.querySelector('#serviceFilter'),
  region: document.querySelector('#regionFilter'),
  from: document.querySelector('#fromDate'),
  to: document.querySelector('#toDate'),
  metrics: document.querySelector('#metrics'),
  period: document.querySelector('#periodLabel'),
  note: document.querySelector('#dataNote'),
  chart: document.querySelector('#chart svg'),
  chartContainer: document.querySelector('#chart'),
  tooltip: document.querySelector('#chartTooltip'),
  chartSummary: document.querySelector('#chartSummary'),
  insight: document.querySelector('#insight'),
  serviceList: document.querySelector('#serviceList'),
  tableBody: document.querySelector('#tableBody'),
  rowCount: document.querySelector('#rowCount'),
  updatedAt: document.querySelector('#updatedAt'),
  threshold: document.querySelector('#thresholdInput'),
  saveSettings: document.querySelector('#saveSettings'),
  settingsSaved: document.querySelector('#settingsSaved'),
  export: document.querySelector('#exportButton'),
};

const numberFormat = new Intl.NumberFormat('en-US');
const currencyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const percent = value => `${(value * 100).toFixed(2)}%`;
const formatNumber = value => numberFormat.format(Math.round(value));
const formatMoney = value => value == null ? '—' : currencyFormat.format(value);
const formatLatency = value => value == null ? '—' : `${Math.round(value)} ms`;
const formatDate = value => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

let usagePayload = null;
let alertThreshold = Number(localStorage.getItem('watchThreshold')) || 1.5;
selectors.threshold.value = alertThreshold;

function populateSelect(select, values, label) {
  select.innerHTML = `<option value="all">All ${label}</option>${values.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}`;
}

function getVisibleRows() {
  if (!usagePayload) return [];
  const { service, region, from, to } = selectors;
  return usagePayload.rows.filter(row =>
    (service.value === 'all' || row.service === service.value) &&
    (region.value === 'all' || row.region === region.value) &&
    (!from.value || row.date >= from.value) &&
    (!to.value || row.date <= to.value)
  );
}

function summarize(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.service}|${row.region}`;
    const summary = groups.get(key) || {
      service: row.service,
      region: row.region,
      requests: 0,
      errors: 0,
      cost: 0,
      costRows: 0,
      latencyTotal: 0,
      latencyRows: 0,
    };
    summary.requests += row.requests;
    summary.errors += row.errors;
    if (row.cost_usd !== null) {
      summary.cost += row.cost_usd;
      summary.costRows += 1;
    }
    if (row.p95_ms !== null) {
      summary.latencyTotal += row.p95_ms;
      summary.latencyRows += 1;
    }
    groups.set(key, summary);
  }
  return [...groups.values()].map(summary => ({
    ...summary,
    errorRate: summary.requests ? summary.errors / summary.requests : 0,
    cost: summary.costRows ? summary.cost : null,
    averageP95: summary.latencyRows ? summary.latencyTotal / summary.latencyRows : null,
  }));
}

function metricCard(label, value, footnote, icon, isWarning = false) {
  return `
    <article class="metric-card">
      <div class="metric-label">${label}<span class="metric-icon" aria-hidden="true">${icon}</span></div>
      <div class="metric-value">${value}</div>
      <div class="metric-foot"><strong class="${isWarning ? 'bad' : ''}">${footnote}</strong></div>
    </article>`;
}

function renderMetrics(rows, summaries) {
  const requests = summaries.reduce((total, item) => total + item.requests, 0);
  const errors = summaries.reduce((total, item) => total + item.errors, 0);
  const knownCosts = summaries.filter(item => item.cost !== null);
  const cost = knownCosts.reduce((total, item) => total + item.cost, 0);
  const errorRate = requests ? errors / requests : 0;
  const dates = [...new Set(rows.map(row => row.date))].sort();
  selectors.period.textContent = dates.length ? `${formatDate(dates[0])} – ${formatDate(dates[dates.length - 1])}` : 'No dates selected';
  selectors.metrics.innerHTML = [
    metricCard('Total requests', formatNumber(requests), 'Across selected services', '↗'),
    metricCard('Error rate', percent(errorRate), errorRate > 0.01 ? 'Above 1% target' : 'Within 1% target', '◉', errorRate > 0.01),
    metricCard('Reported cost', formatMoney(knownCosts.length ? cost : null), 'Source-reported USD', '$'),
  ].join('');
}

function renderChart(rows) {
  const totalsByDay = new Map();
  rows.forEach(row => totalsByDay.set(row.date, (totalsByDay.get(row.date) || 0) + row.requests));
  const points = [...totalsByDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  if (!points.length) {
    selectors.chart.innerHTML = '';
    selectors.chartSummary.innerHTML = '<span>No usage in this range.</span>';
    return;
  }

  const width = 640;
  const height = 190;
  const left = 38;
  const right = 8;
  const top = 12;
  const bottom = 26;
  const maxValue = Math.max(...points.map(point => point[1])) * 1.12 || 1;
  const x = index => left + (width - left - right) * (points.length < 2 ? 0.5 : index / (points.length - 1));
  const y = value => top + (height - top - bottom) * (1 - value / maxValue);
  const linePath = points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point[1]).toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${x(points.length - 1)},${height - bottom} L${x(0)},${height - bottom} Z`;
  const grid = [0, 0.5, 1].map(fraction => {
    const value = Math.round(maxValue * fraction);
    const yPosition = y(value);
    return `<line class="chart-gridline" x1="${left}" y1="${yPosition}" x2="${width}" y2="${yPosition}"/><text class="chart-axis-label" x="0" y="${yPosition + 3}">${value >= 1000 ? `${(value / 1000).toFixed(0)}k` : value}</text>`;
  }).join('');
  const labelIndexes = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  const labels = labelIndexes.map(index => {
    const anchor = index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle';
    return `<text class="chart-axis-label" text-anchor="${anchor}" x="${x(index)}" y="${height - 4}">${formatDate(points[index][0])}</text>`;
  }).join('');

  selectors.chart.setAttribute('viewBox', `0 0 ${width} ${height}`);
  selectors.chart.innerHTML = `
    <defs><linearGradient id="requestArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#72b598" stop-opacity=".24"/><stop offset="1" stop-color="#72b598" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path class="chart-area" d="${areaPath}"/><path class="chart-line" d="${linePath}"/>
    ${points.map((point, index) => `<circle cx="${x(index)}" cy="${y(point[1])}" r="8" fill="transparent" data-index="${index}"/>`).join('')}${labels}`;

  selectors.chart.querySelectorAll('circle').forEach(circle => {
    circle.addEventListener('pointermove', event => {
      const point = points[Number(circle.dataset.index)];
      const bounds = selectors.chartContainer.getBoundingClientRect();
      selectors.tooltip.style.display = 'block';
      selectors.tooltip.style.left = `${event.clientX - bounds.left + 8}px`;
      selectors.tooltip.style.top = `${event.clientY - bounds.top - 30}px`;
      selectors.tooltip.textContent = `${formatDate(point[0])} · ${formatNumber(point[1])} requests`;
    });
    circle.addEventListener('pointerleave', () => { selectors.tooltip.style.display = 'none'; });
  });

  const totalRequests = points.reduce((total, point) => total + point[1], 0);
  const peak = points.reduce((highest, point) => point[1] > highest[1] ? point : highest);
  selectors.chartSummary.innerHTML = `<span>Daily average<strong>${formatNumber(totalRequests / points.length)}</strong></span><span>Peak day<strong>${formatDate(peak[0])}</strong></span><span>Days shown<strong>${points.length}</strong></span>`;
}

function renderServiceHealth(summaries) {
  const byService = new Map();
  for (const item of summaries) {
    const aggregate = byService.get(item.service) || { service: item.service, requests: 0, errors: 0 };
    aggregate.requests += item.requests;
    aggregate.errors += item.errors;
    byService.set(item.service, aggregate);
  }
  const ranked = [...byService.values()].map(item => ({
    ...item,
    errorRate: item.requests ? item.errors / item.requests : 0,
  })).sort((a, b) => b.errorRate - a.errorRate);
  const maxRate = Math.max(...ranked.map(item => item.errorRate), alertThreshold / 100);

  selectors.serviceList.innerHTML = ranked.length ? ranked.map(item => {
    const warning = item.errorRate > alertThreshold / 100;
    const width = Math.min(100, item.errorRate / maxRate * 100);
    return `
      <div class="service-row">
        <div><div class="service-name">${escapeHtml(item.service)}</div><div class="service-status ${warning ? 'watch' : ''}">${warning ? 'Needs a look' : 'Healthy'}</div></div>
        <div class="service-value">${percent(item.errorRate)}</div>
        <div class="bar-track"><div class="bar-fill ${warning ? 'watch' : ''}" style="width:${width}%"></div></div>
      </div>`;
  }).join('') : '<div class="empty-state">No services in this range.</div>';

  const highest = ranked[0];
  if (!highest) {
    selectors.insight.innerHTML = '<div class="insight-mark">i</div><div><strong>No usage in this range</strong><p>Widen the dates or select more services and regions.</p></div>';
  } else if (highest.errorRate > alertThreshold / 100) {
    selectors.insight.innerHTML = `<div class="insight-mark">↗</div><div><strong>Reliability watch · ${escapeHtml(highest.service)}</strong><p>${percent(highest.errorRate)} of requests failed, the highest selected service error rate. Review its recent changes and dependencies.</p></div>`;
  } else {
    selectors.insight.innerHTML = `<div class="insight-mark">✓</div><div><strong>Services are within the watch threshold</strong><p>No selected service exceeded ${alertThreshold.toFixed(1)}% errors for this period.</p></div>`;
  }
}

function renderTable(summaries) {
  const ordered = [...summaries].sort((a, b) => b.requests - a.requests);
  selectors.rowCount.textContent = `${ordered.length} service/region groups`;
  selectors.tableBody.innerHTML = ordered.length ? ordered.map(item => {
    const warning = item.errorRate > alertThreshold / 100;
    return `
      <tr>
        <td>${escapeHtml(item.service)}</td>
        <td>${escapeHtml(item.region)}</td>
        <td class="numeric">${formatNumber(item.requests)}</td>
        <td class="numeric">${formatNumber(item.errors)}</td>
        <td class="numeric">${percent(item.errorRate)}</td>
        <td class="numeric">${formatLatency(item.averageP95)}</td>
        <td class="numeric">${formatMoney(item.cost)}</td>
      </tr>`;
  }).join('') : '<tr><td colspan="7" class="empty-state">No usage found. Adjust your filters.</td></tr>';
}

function render() {
  const rows = getVisibleRows();
  const summaries = summarize(rows);
  renderMetrics(rows, summaries);
  renderChart(rows);
  renderServiceHealth(summaries);
  renderTable(summaries);
}

function updateDataNote(payload) {
  const quality = payload.dataQuality;
  const notes = [];
  if (quality.exactDuplicateRowsIgnored) notes.push(`${quality.exactDuplicateRowsIgnored} exact duplicate row${quality.exactDuplicateRowsIgnored === 1 ? '' : 's'} removed`);
  if (quality.serviceNameVariantsMerged) notes.push(`${quality.serviceNameVariantsMerged} service-name capitalization variant merged`);
  if (quality.missingLatencyRows) notes.push(`${quality.missingLatencyRows} missing p95 value${quality.missingLatencyRows === 1 ? '' : 's'} shown as unavailable`);
  if (quality.negativeCostRows) notes.push(`${quality.negativeCostRows} negative cost value${quality.negativeCostRows === 1 ? '' : 's'} retained as reported`);
  if (quality.missingServiceDays) notes.push(`${quality.missingServiceDays} service/day combination${quality.missingServiceDays === 1 ? '' : 's'} missing`);
  const start = payload.dateRange.from ? formatDate(payload.dateRange.from) : '—';
  const end = payload.dateRange.to ? formatDate(payload.dateRange.to) : '—';
  selectors.note.textContent = `${payload.source} · ${start}–${end}${notes.length ? ` · Data cleanup: ${notes.join('; ')}.` : ''}`;
}

function exportCsv() {
  const rows = getVisibleRows();
  const columns = ['date', 'service', 'region', 'requests', 'errors', 'p95_ms', 'cost_usd'];
  const quote = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const csv = [columns.join(','), ...rows.map(row => columns.map(column => quote(row[column])).join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'service-usage-export.csv';
  link.click();
  URL.revokeObjectURL(url);
}

async function loadUsage() {
  try {
    const response = await fetch('/api/usage');
    if (!response.ok) throw new Error(`Usage API returned ${response.status}`);
    usagePayload = await response.json();
    populateSelect(selectors.service, usagePayload.services, 'services');
    populateSelect(selectors.region, usagePayload.regions, 'regions');
    selectors.from.value = usagePayload.dateRange.from || '';
    selectors.to.value = usagePayload.dateRange.to || '';
    updateDataNote(usagePayload);
    render();
  } catch (error) {
    selectors.note.textContent = 'Could not load the usage dataset. Start the server with npm start.';
    selectors.metrics.innerHTML = `<div class="error-state">${escapeHtml(error.message)}</div>`;
  }
}

[selectors.service, selectors.region, selectors.from, selectors.to].forEach(control => control.addEventListener('change', render));
selectors.export.addEventListener('click', exportCsv);
selectors.saveSettings.addEventListener('click', () => {
  const value = Number(selectors.threshold.value);
  if (!Number.isFinite(value) || value < 0.1 || value > 20) {
    selectors.settingsSaved.textContent = 'Enter a threshold from 0.1% to 20%.';
    return;
  }
  alertThreshold = value;
  localStorage.setItem('watchThreshold', String(value));
  selectors.settingsSaved.textContent = 'Saved';
  render();
});
document.querySelectorAll('.workspace-nav .nav-item').forEach(link => link.addEventListener('click', () => {
  document.querySelectorAll('.workspace-nav .nav-item').forEach(item => item.classList.remove('active'));
  link.classList.add('active');
}));
loadUsage();