# Northstar Operations Dashboard

A responsive operations dashboard backed by the assignment's `service-usage.json` dataset. The API serves the included data after normalization; the dashboard does not use generated sample figures.

## Run locally

Requires Node.js 18 or newer. From the project directory:

```sh
node --version
npm start
```

Open http://localhost:3000. No install or build step is needed because the app uses only Node's built-in modules.

## Project structure

- `server.js` — HTTP API and static-file server.
- `src/usageData.js` — JSON loading, validation, normalization, aggregation, and filtering.
- `data/service-usage.json` — assignment data file.
- `public/index.html` — page structure.
- `public/css/styles.css` — responsive styles.
- `public/js/app.js` — dashboard rendering, filters, settings, chart, and CSV export.
- `tests/data.test.js` — data and UI regression tests.

## What the operations view shows

The overview summarizes requests, error rate, and reported cost. The chart shows daily request volume. The breakdown can be filtered by service, region, and date range, and includes requests, errors, error rate, mean daily reported p95 latency, and cost. The p95 display averages the available daily p95 reports for a service/region; it is not recalculated from individual requests. CSV export uses the current filters.

## Data cleanup and source notes

The data-quality callout in the dashboard reports the issues found in the loaded file. The loader validates calendar dates, skips rows without a valid service/region or positive request count, clamps errors to the request count, normalizes service and region names to lowercase, removes exact duplicate rows, and aggregates records by date/service/region. A grouped p95 keeps the highest reported value; missing p95 remains unavailable. Negative costs are retained as reported rather than silently removed.

In this dataset, the duplicate payments row on 2026-10-12 is removed; the `Payments-API` capitalization variant on 2026-10-19 is normalized and combined with `payments-api`; missing p95 values are shown as unavailable; the negative search cost on 2026-10-09 is retained; and the missing web-gateway service/day is called out without inventing a row.

The API is `GET /api/usage`, with optional `service`, `region`, `from`, and `to` query parameters. Dates use `YYYY-MM-DD`.

## Tests

Run the built-in Node test suite with:

```sh
npm test
```