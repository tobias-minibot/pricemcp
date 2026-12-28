import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { loadFxSnapshot } from '../src/fx-snapshot.js';
import { loadInflationSnapshot } from '../src/inflation-snapshot.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import { consumerHomePage } from '../src/consumer-home.js';
import { quoteFreshness, snapshotFreshness } from '../src/rates-freshness.js';
import { mergeRatesRefresh, refreshRatesKind, refreshRatesSnapshots } from '../src/rates-refresh.js';
import { validateRatesSnapshot } from '../src/rates-validate.js';
import { exchangeRateSummary, type ExchangeRateQuote, type RatesSnapshot } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
  delete process.env.PRICEMCP_FX_SNAPSHOT;
});

const collectedAt = '2026-12-28T12:00:00.000Z';

const fxQuote = (overrides: Partial<ExchangeRateQuote> = {}): ExchangeRateQuote => ({
  kind: 'exchange_rate',
  source: 'ecb',
  source_name: 'European Central Bank',
  source_url: 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',
  attribution: 'Source: European Central Bank.',
  terms: 'ECB euro foreign exchange reference rates.',
  collected_at: collectedAt,
  observed_at: '2026-12-24T00:00:00.000Z',
  base: 'EUR',
  quote: 'USD',
  rate: 1.0695,
  published_rate: 1.0695,
  published_unit: 1,
  ...overrides
});

const bocQuote = (overrides: Partial<ExchangeRateQuote> = {}): ExchangeRateQuote => fxQuote({
  source: 'bank-of-canada',
  source_name: 'Bank of Canada',
  source_url: 'https://www.bankofcanada.ca/valet/observations/group/FX_RATES_DAILY/json',
  attribution: 'Source: Bank of Canada.',
  terms: 'Bank of Canada exchange rates are indicative daily averages.',
  base: 'USD',
  quote: 'CAD',
  rate: 1.4339,
  published_rate: 1.4339,
  ...overrides
});

function tempSnapshot(snapshot: RatesSnapshot): string {
  const directory = mkdtempSync(join(tmpdir(), 'pricemcp-rates-'));
  directories.push(directory);
  const path = join(directory, 'fx.json');
  writeFileSync(path, `${JSON.stringify(snapshot, null, 2)}\n`);
  return path;
}

describe('rates snapshot validation and freshness', () => {
  it('accepts the committed official snapshots', () => {
    expect(() => validateRatesSnapshot(loadFxSnapshot(), 'exchange_rate')).not.toThrow();
    expect(() => validateRatesSnapshot(loadMortgageSnapshot(), 'mortgage_rate')).not.toThrow();
    expect(() => validateRatesSnapshot(loadInflationSnapshot(), 'inflation')).not.toThrow();
    expect(() => validateRatesSnapshot(loadCostOfLivingSnapshot(), 'cost_of_living')).not.toThrow();
  });

  it('rejects invented or incomplete quotes instead of treating them as live', () => {
    expect(() => validateRatesSnapshot({
      generated_at: collectedAt,
      quotes: [fxQuote({ rate: 0, source_url: 'http://example.test/rates' })]
    }, 'exchange_rate')).toThrow(/https|greater than zero/);
    expect(() => validateRatesSnapshot({
      generated_at: collectedAt,
      quotes: [{ ...fxQuote(), source: '', terms: '' } as ExchangeRateQuote]
    }, 'exchange_rate')).toThrow(/source|terms/);
  });

  it('marks an old exchange-rate observation as stale rather than current', () => {
    const snapshot: RatesSnapshot = { generated_at: collectedAt, quotes: [fxQuote({ observed_at: '2026-12-01T00:00:00.000Z' })] };
    const freshness = quoteFreshness(snapshot, snapshot.quotes[0]!, new Date('2026-12-28T12:00:00.000Z'));
    expect(freshness.status).toBe('stale');
    expect(freshness.notice).toMatch(/older than PriceMCP treats as current/);
    expect(snapshotFreshness(snapshot, new Date('2026-12-28T12:00:00.000Z')).status).toBe('stale');
  });

  it('marks quotes from a failed source even when the stored observation is recent', () => {
    const snapshot: RatesSnapshot = {
      generated_at: collectedAt,
      quotes: [fxQuote()],
      sources: [{
        source: 'ecb',
        source_name: 'European Central Bank',
        status: 'failed',
        collected_at: collectedAt,
        last_success_at: '2026-12-27T00:00:00.000Z',
        quote_count: 1,
        errors: ['HTTP 503']
      }]
    };
    expect(quoteFreshness(snapshot, snapshot.quotes[0]!, new Date(collectedAt)).status).toBe('refresh_failed');
    const summary = exchangeRateSummary(snapshot, { base: 'EUR', quote: 'USD' });
    expect(summary.freshness.failed_sources).toEqual(['ecb']);
    expect(summary.quotes[0]?.freshness.status).toBe('refresh_failed');
  });
});

describe('rates refresh path', () => {
  it('keeps last stored quotes from a failed source and marks that source', async () => {
    const previous: RatesSnapshot = {
      generated_at: '2026-12-27T00:00:00.000Z',
      quotes: [fxQuote({ collected_at: '2026-12-27T00:00:00.000Z' }), bocQuote({ collected_at: '2026-12-27T00:00:00.000Z' })]
    };
    const path = tempSnapshot(previous);
    const result = await refreshRatesKind({
      kind: 'exchange_rate',
      path,
      collectedAt,
      now: new Date(collectedAt),
      collect: async () => ({
        snapshot: { generated_at: collectedAt, quotes: [bocQuote()] },
        results: [
          { source: 'ecb', status: 'failed', quotes: [], errors: ['HTTP 503'] },
          { source: 'bank-of-canada', status: 'success', quotes: [bocQuote()], errors: [] }
        ]
      })
    });
    expect(result.wrote).toBe(true);
    expect(result.failed_sources).toEqual(['ecb']);
    expect(result.retained_sources).toEqual(['ecb']);
    const written = JSON.parse(readFileSync(path, 'utf8')) as RatesSnapshot;
    expect(written.quotes.some((quote) => quote.source === 'ecb' && quote.kind === 'exchange_rate' && quote.rate === 1.0695)).toBe(true);
    expect(written.sources?.find((source) => source.source === 'ecb')).toMatchObject({ status: 'failed', quote_count: 1 });
    expect(written.sources?.find((source) => source.source === 'bank-of-canada')).toMatchObject({ status: 'success' });
    expect(quoteFreshness(written, written.quotes.find((quote) => quote.source === 'ecb')!, new Date(collectedAt)).status).toBe('refresh_failed');
  });

  it('does not invent quotes when a failed source has no previous snapshot', () => {
    const merged = mergeRatesRefresh({
      kind: 'exchange_rate',
      previous: { generated_at: '', quotes: [] },
      collected: { generated_at: collectedAt, quotes: [] },
      collectedAt,
      results: [{ source: 'ecb', status: 'failed', quotes: [], errors: ['blocked'] }]
    });
    expect(merged.snapshot.quotes).toEqual([]);
    expect(merged.failed_sources).toEqual(['ecb']);
  });

  it('refuses a successful collector payload that fails validation', async () => {
    const path = tempSnapshot({ generated_at: collectedAt, quotes: [fxQuote()] });
    const result = await refreshRatesKind({
      kind: 'exchange_rate',
      path,
      collectedAt,
      collect: async () => ({
        snapshot: { generated_at: collectedAt, quotes: [fxQuote({ rate: -1 })] },
        results: [{ source: 'ecb', status: 'success', quotes: [fxQuote({ rate: -1 })], errors: [] }]
      })
    });
    expect(result.failed_sources).toEqual(['ecb']);
    expect(result.retained_sources).toEqual(['ecb']);
    expect(result.snapshot.quotes[0]).toMatchObject({ rate: 1.0695 });
  });

  it('refreshes every rates kind from injected collectors and never needs a live source', async () => {
    const fxPath = tempSnapshot({ generated_at: collectedAt, quotes: [fxQuote()] });
    const mortgagePath = join(fxPath, '..', 'mortgage.json');
    const inflationPath = join(fxPath, '..', 'inflation.json');
    const costPath = join(fxPath, '..', 'cost.json');
    writeFileSync(mortgagePath, `${JSON.stringify({ generated_at: collectedAt, quotes: [] })}\n`);
    writeFileSync(inflationPath, `${JSON.stringify({ generated_at: collectedAt, quotes: [] })}\n`);
    writeFileSync(costPath, `${JSON.stringify({ generated_at: collectedAt, quotes: [] })}\n`);
    const report = await refreshRatesSnapshots({
      collectedAt,
      now: new Date(collectedAt),
      paths: { exchange_rate: fxPath, mortgage_rate: mortgagePath, inflation: inflationPath, cost_of_living: costPath },
      collectors: {
        exchange_rate: async () => ({
          snapshot: { generated_at: collectedAt, quotes: [fxQuote()] },
          results: [{ source: 'ecb', status: 'success', quotes: [fxQuote()], errors: [] }]
        }),
        mortgage_rate: async () => ({ snapshot: { generated_at: collectedAt, quotes: [] }, results: [{ source: 'freddie-mac', status: 'failed', quotes: [], errors: ['blocked'] }] }),
        inflation: async () => ({ snapshot: { generated_at: collectedAt, quotes: [] }, results: [{ source: 'ons', status: 'failed', quotes: [], errors: ['blocked'] }] }),
        cost_of_living: async () => ({ snapshot: { generated_at: collectedAt, quotes: [] }, results: [{ source: 'oecd', status: 'failed', quotes: [], errors: ['blocked'] }] })
      }
    });
    expect(report.status).toBe('degraded');
    expect(report.kinds.find((item) => item.kind === 'exchange_rate')?.wrote).toBe(true);
    expect(report.kinds.find((item) => item.kind === 'mortgage_rate')?.wrote).toBe(false);
  });
});

describe('consumer freshness labels', () => {
  it('shows a failed source as not current on the home screen and JSON API', async () => {
    const snapshot: RatesSnapshot = {
      generated_at: collectedAt,
      quotes: [fxQuote(), bocQuote()],
      sources: [
        { source: 'ecb', source_name: 'European Central Bank', status: 'failed', collected_at: collectedAt, last_success_at: collectedAt, quote_count: 1, errors: ['HTTP 503'] },
        { source: 'bank-of-canada', source_name: 'Bank of Canada', status: 'success', collected_at: collectedAt, last_success_at: collectedAt, quote_count: 1, errors: [] }
      ]
    };
    const path = tempSnapshot(snapshot);
    process.env.PRICEMCP_FX_SNAPSHOT = path;
    const page = consumerHomePage({
      fx: snapshot,
      mortgages: { generated_at: '', quotes: [] },
      inflation: { generated_at: '', quotes: [] },
      costOfLiving: { generated_at: '', quotes: [] }
    }, 'EUR');
    expect(page).toContain('could not refresh this source');
    expect(page).toContain('not presented as current');
    expect(page).toContain('1.0695');
    const home = consumerHomePage({
      fx: snapshot,
      mortgages: { generated_at: '', quotes: [] },
      inflation: { generated_at: '', quotes: [] },
      costOfLiving: { generated_at: '', quotes: [] }
    });
    expect(home).toContain('US dollar / euro');
    expect(home).toContain('could not refresh this source');

    const db = openDatabase(':memory:');
    seed(db);
    const app = buildApp(db, { readOnly: true });
    const api = await app.inject({ url: '/v1/fx?base=EUR&quote=USD' });
    expect(api.statusCode).toBe(200);
    expect(api.json().freshness.failed_sources).toContain('ecb');
    expect(api.json().quotes[0].freshness.status).toBe('refresh_failed');
    await app.close();
  });
});
