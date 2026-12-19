const fs = require('node:fs');
const path = require('node:path');

const DATA_PATH = path.join(__dirname, '..', 'data', 'service-usage.json');

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function cleanUsageRows(input) {
  if (!Array.isArray(input)) throw new TypeError('Usage data must be a JSON array.');

  const uniqueRows = new Map();
  const serviceSpellings = new Map();
  let duplicateRowsIgnored = 0;

  for (const source of input) {
    if (!source || !isValidDate(source.date)) continue;
    const originalService = typeof source.service === 'string' ? source.service.trim() : '';
    const service = originalService.toLowerCase();
    const region = typeof source.region === 'string' ? source.region.trim().toLowerCase() : '';
    const requests = Number(source.requests);
    const errorsValue = Number(source.errors);

    if (!service || !region || !Number.isFinite(requests) || requests <= 0) continue;
    if (!Number.isFinite(errorsValue)) continue;

    if (!serviceSpellings.has(service)) serviceSpellings.set(service, new Set());
    serviceSpellings.get(service).add(originalService);

    const errors = Math.max(0, Math.min(requests, errorsValue));
    const p95Value = source.p95_ms == null ? null : Number(source.p95_ms);
    const p95_ms = p95Value !== null && Number.isFinite(p95Value) && p95Value >= 0 ? p95Value : null;
    const costValue = source.cost_usd == null ? null : Number(source.cost_usd);
    const cost_usd = costValue !== null && Number.isFinite(costValue) ? costValue : null;
    const normalized = { date: source.date, service, region, requests, errors, p95_ms, cost_usd };
    const signature = JSON.stringify(normalized);

    if (uniqueRows.has(signature)) {
      duplicateRowsIgnored += 1;
      continue;
    }
    uniqueRows.set(signature, normalized);
  }

  const grouped = new Map();
  for (const row of uniqueRows.values()) {
    const key = `${row.date}|${row.service}|${row.region}`;
    const aggregate = grouped.get(key) || {
      date: row.date,
      service: row.service,
      region: row.region,
      requests: 0,
      errors: 0,
      p95_ms: null,
      cost_usd: 0,
      costRecords: 0,
      sourceRows: 0,
    };
    aggregate.requests += row.requests;
    aggregate.errors += row.errors;
    aggregate.sourceRows += 1;
    if (row.p95_ms !== null) aggregate.p95_ms = aggregate.p95_ms === null ? row.p95_ms : Math.max(aggregate.p95_ms, row.p95_ms);
    if (row.cost_usd !== null) {
      aggregate.cost_usd += row.cost_usd;
      aggregate.costRecords += 1;
    }
    grouped.set(key, aggregate);
  }

  const rows = [...grouped.values()].map(row => ({
    date: row.date,
    service: row.service,
    region: row.region,
    requests: row.requests,
    errors: row.errors,
    p95_ms: row.p95_ms,
    cost_usd: row.costRecords ? Number(row.cost_usd.toFixed(2)) : null,
    source_rows: row.sourceRows,
  })).sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service) || a.region.localeCompare(b.region));

  const serviceDays = new Set(rows.map(row => `${row.date}|${row.service}`));
  const allDates = [...new Set(rows.map(row => row.date))];
  const allServices = [...new Set(rows.map(row => row.service))];
  let missingServiceDays = 0;
  for (const date of allDates) {
    for (const service of allServices) {
      if (!serviceDays.has(`${date}|${service}`)) missingServiceDays += 1;
    }
  }

  return {
    rows,
    dataQuality: {
      exactDuplicateRowsIgnored: duplicateRowsIgnored,
      serviceNameVariantsMerged: [...serviceSpellings.values()].reduce((count, spellings) => count + spellings.size - 1, 0),
      missingLatencyRows: rows.filter(row => row.p95_ms === null).length,
      negativeCostRows: [...uniqueRows.values()].filter(row => row.cost_usd !== null && row.cost_usd < 0).length,
      missingServiceDays,
    },
  };
}

function loadDataset(filePath = DATA_PATH) {
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return cleanUsageRows(parsed);
}

const dataset = loadDataset();
const allRows = dataset.rows;
const services = [...new Set(allRows.map(row => row.service))].sort();
const regions = [...new Set(allRows.map(row => row.region))].sort();
const dates = allRows.map(row => row.date).sort();
const dateRange = dates.length ? { from: dates[0], to: dates[dates.length - 1] } : { from: null, to: null };

function filterRows(rows, { service, region, from, to } = {}) {
  return rows.filter(row =>
    (!service || service === 'all' || row.service === service.toLowerCase()) &&
    (!region || region === 'all' || row.region === region.toLowerCase()) &&
    (!from || row.date >= from) &&
    (!to || row.date <= to)
  );
}

function getUsage(filters = {}) {
  return {
    rows: filterRows(allRows, filters),
    services,
    regions,
    dateRange,
    dataQuality: dataset.dataQuality,
    source: 'service-usage.json',
  };
}

module.exports = { cleanUsageRows, filterRows, getUsage, allRows, services, regions, dateRange, dataQuality: dataset.dataQuality };