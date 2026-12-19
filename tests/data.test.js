const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  cleanUsageRows,
  filterRows,
  getUsage,
  allRows,
  services,
  regions,
  dateRange,
  dataQuality,
} = require('../src/usageData');

const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const appScript = fs.readFileSync(path.join(__dirname, '../public/js/app.js'), 'utf8');
const styles = fs.readFileSync(path.join(__dirname, '../public/css/styles.css'), 'utf8');

test('loader uses the assignment dataset with its expected coverage', () => {
  assert.equal(dateRange.from, '2026-10-01');
  assert.equal(dateRange.to, '2026-10-30');
  assert.equal(services.length, 8);
  assert.equal(regions.length, 4);
  assert.ok(allRows.length > 0);
});

test('known source rough edges are recorded during normalization', () => {
  assert.equal(dataQuality.exactDuplicateRowsIgnored, 1);
  assert.equal(dataQuality.serviceNameVariantsMerged, 1);
  assert.equal(dataQuality.negativeCostRows, 1);
  assert.equal(dataQuality.missingServiceDays, 1);
  assert.ok(dataQuality.missingLatencyRows > 0);
});

test('cleanUsageRows removes exact duplicates, normalizes names, and aggregates records', () => {
  const input = [
    { date: '2025-01-01', service: 'Atlas API', region: 'US-EAST-1', requests: 5, errors: 1, p95_ms: null, cost_usd: 4 },
    { date: '2025-01-01', service: 'atlas api', region: 'us-east-1', requests: 5, errors: 1, p95_ms: null, cost_usd: 4 },
    { date: '2025-01-01', service: 'atlas api', region: 'us-east-1', requests: 3, errors: 0, p95_ms: 50, cost_usd: -2 },
    { date: '2025-02-30', service: 'atlas api', region: 'us-east-1', requests: 1, errors: 0, p95_ms: 20, cost_usd: 1 },
  ];

  const result = cleanUsageRows(input);
  assert.equal(result.rows.length, 1);
  assert.deepEqual(result.rows[0], {
    date: '2025-01-01',
    service: 'atlas api',
    region: 'us-east-1',
    requests: 8,
    errors: 1,
    p95_ms: 50,
    cost_usd: 2,
    source_rows: 2,
  });
  assert.equal(result.dataQuality.exactDuplicateRowsIgnored, 1);
  assert.equal(result.dataQuality.serviceNameVariantsMerged, 1);
  assert.equal(result.dataQuality.negativeCostRows, 1);
});

test('cleanUsageRows rejects invalid request counts and keeps unavailable latency null', () => {
  const result = cleanUsageRows([
    { date: '2025-01-01', service: 'jobs', region: 'eu-west-1', requests: 10, errors: 15, p95_ms: null, cost_usd: 3 },
    { date: '2025-01-01', service: 'jobs', region: 'eu-west-1', requests: 0, errors: 0, p95_ms: 1, cost_usd: 0 },
  ]);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].errors, 10);
  assert.equal(result.rows[0].p95_ms, null);
  assert.equal(result.dataQuality.missingLatencyRows, 1);
});

test('filterRows uses inclusive dates and can filter by service and region', () => {
  const rows = [
    { date: '2025-01-01', service: 'api', region: 'us-east-1' },
    { date: '2025-01-02', service: 'api', region: 'eu-west-1' },
    { date: '2025-01-02', service: 'worker', region: 'us-east-1' },
    { date: '2025-01-03', service: 'api', region: 'us-east-1' },
  ];
  assert.deepEqual(filterRows(rows, { service: 'api', region: 'eu-west-1', from: '2025-01-02', to: '2025-01-02' }), [rows[1]]);
  assert.deepEqual(filterRows(rows, { service: 'all', from: '2025-01-02', to: '2025-01-02' }), [rows[1], rows[2]]);
});

test('API payload exposes dataset filters and quality notes', () => {
  const payload = getUsage({ service: 'payments-api', from: '2026-10-01', to: '2026-10-01' });
  assert.ok(payload.rows.every(row => row.service === 'payments-api' && row.date === '2026-10-01'));
  assert.deepEqual(payload.services, services);
  assert.deepEqual(payload.regions, regions);
  assert.equal(payload.source, 'service-usage.json');
  assert.equal(payload.dataQuality.exactDuplicateRowsIgnored, 1);
});

test('page assets are split and sidebar links point to real sections', () => {
  for (const section of ['overview', 'services', 'reports', 'settings']) {
    assert.ok(html.includes(`href="#${section}"`));
    assert.ok(html.includes(`id="${section}"`));
  }
  assert.ok(html.includes('href="/css/styles.css"'));
  assert.ok(html.includes('src="/js/app.js"'));
  assert.equal(html.includes('<style>'), false);
  assert.equal(html.includes('<script>'), false);
  assert.ok(appScript.includes("localStorage.setItem('watchThreshold'"));
  assert.ok(styles.includes('@media (max-width: 600px)'));
});