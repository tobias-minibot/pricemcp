import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { collectExchangeRates, fxCollectorInternals, parseBankOfCanada, parseCnb, parseEcb, parseFedH10, parseNbp, parseNorges, parseRba } from '../src/fx-collectors.js';
import { loadFxSnapshot } from '../src/fx-snapshot.js';
import { exchangeQuotes, exchangeRateSummary, queryExchangeRates, type RatesSnapshot } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { createMcpServer } from '../src/mcp.js';
import { buildApp } from '../src/server.js';

const fixture = (name: string) => readFileSync(new URL(`fixtures/fx/${name}`, import.meta.url), 'utf8');
const collectedAt = '2026-12-28T00:17:00.000Z';

afterEach(() => vi.unstubAllGlobals());

describe('exchange-rate parsers', () => {
  it('reads ECB euro reference rates with EUR as the published base', () => {
    const quotes = parseEcb(fixture('ecb-eurofxref-daily.xml'), collectedAt);
    expect(quotes).toHaveLength(29);
    expect(quotes.find((quote) => quote.quote === 'USD')).toMatchObject({ base: 'EUR', quote: 'USD', rate: 1.0695, source: 'ecb', observed_at: '2026-12-24T00:00:00.000Z' });
    expect(quotes.every((quote) => quote.source_url.includes('ecb.europa.eu') && quote.terms.includes('ECB'))).toBe(true);
  });

  it('normalizes CNB published units without dropping the original amount', () => {
    const quotes = parseCnb(fixture('cnb-daily.json'), collectedAt);
    const yen = quotes.find((quote) => quote.base === 'JPY');
    expect(yen).toMatchObject({ quote: 'CZK', published_rate: 14.164, published_unit: 100, rate: 0.14164, observed_at: '2026-12-23T00:00:00.000Z' });
    expect(quotes.find((quote) => quote.base === 'USD')).toMatchObject({ rate: 22.915, published_unit: 1 });
  });

  it('reads NBP tables A and B as PLN quotes', () => {
    const tableA = parseNbp(fixture('nbp-table-a.json'), collectedAt, 'A');
    const tableB = parseNbp(fixture('nbp-table-b.json'), collectedAt, 'B');
    expect(tableA.find((quote) => quote.base === 'USD')).toMatchObject({ quote: 'PLN', rate: 4.1542, source: 'nbp' });
    expect(tableB.length).toBeGreaterThan(100);
    expect(tableB.some((quote) => quote.base === 'KES')).toBe(true);
  });

  it('reads the latest Bank of Canada observation in CAD per foreign unit', () => {
    const quotes = parseBankOfCanada(fixture('boc-fx-daily.json'), collectedAt);
    expect(quotes.find((quote) => quote.base === 'USD')).toMatchObject({ quote: 'CAD', rate: 1.4339, observed_at: '2026-12-24T00:00:00.000Z' });
  });

  it('normalizes Norges Bank hundred-unit quotes and drops stale or calculated series', () => {
    const quotes = parseNorges(fixture('norges-exr.csv'), collectedAt);
    expect(quotes.find((quote) => quote.base === 'JPY')).toMatchObject({ quote: 'NOK', published_unit: 100, published_rate: 6.1512 });
    expect(quotes.find((quote) => quote.base === 'JPY')!.rate).toBeCloseTo(0.061512);
    expect(quotes.find((quote) => quote.base === 'CHF')).toMatchObject({ published_rate: 1148.77, published_unit: 100 });
    expect(quotes.find((quote) => quote.base === 'CHF')!.rate).toBeCloseTo(11.4877);
    expect(quotes.some((quote) => ['RUB', 'HRK', 'BGN', 'XDR', 'TWI'].includes(quote.base))).toBe(false);
  });

  it('keeps only RBA-authored exchange rates and skips third-party or empty series', () => {
    const quotes = parseRba(fixture('rba-f11.1.csv'), collectedAt);
    expect(quotes.find((quote) => quote.quote === 'CNY')).toMatchObject({ base: 'AUD', rate: 4.3563, source: 'rba' });
    expect(quotes.some((quote) => quote.quote === 'USD' || quote.quote === 'SDR' || quote.quote === 'AED' || quote.quote === 'ZAR')).toBe(false);
  });

  it('preserves Federal Reserve H.10 quote direction, including USD-per-currency series', () => {
    const quotes = parseFedH10(fixture('fed-h10.csv'), collectedAt);
    expect(quotes.find((quote) => quote.base === 'EUR' && quote.quote === 'USD')).toMatchObject({ rate: 1.0693, observed_at: '2026-12-18T00:00:00.000Z' });
    expect(quotes.find((quote) => quote.base === 'USD' && quote.quote === 'JPY')).toMatchObject({ rate: 161.67 });
    expect(quotes.find((quote) => quote.quote === 'VES' || quote.base === 'VES')).toBeTruthy();
  });

  it('fails closed on malformed official payloads instead of inventing rates', () => {
    expect(() => parseEcb('<xml></xml>', collectedAt)).toThrow(/observation date/);
    expect(() => parseCnb('{"rates":[]}', collectedAt)).toThrow(/no rates/);
    expect(() => parseNbp('[]', collectedAt, 'A')).toThrow(/malformed/);
    expect(() => parseBankOfCanada('{"observations":[]}', collectedAt)).toThrow(/no observations/);
    expect(() => parseNorges('FREQ;BASE_CUR\n', collectedAt)).toThrow(/missing/);
    expect(() => parseRba('Title,A$1=USD\n', collectedAt)).toThrow(/missing/);
    expect(() => parseFedH10('Series Description,Euro\n', collectedAt)).toThrow(/missing/);
  });
});

describe('exchange-rate collection and snapshot', () => {
  it('collects from recorded fixtures and never needs a live source in tests', async () => {
    const bodies: Record<string, string> = {
      'eurofxref-daily.xml': fixture('ecb-eurofxref-daily.xml'),
      'bankofcanada.ca': fixture('boc-fx-daily.json'),
      'api.cnb.cz': fixture('cnb-daily.json'),
      'tables/A': fixture('nbp-table-a.json'),
      'tables/B': fixture('nbp-table-b.json'),
      'norges-bank.no': fixture('norges-exr.csv'),
      'rba.gov.au': fixture('rba-f11.1.csv'),
      'federalreserve.gov': fixture('fed-h10.csv')
    };
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
      const url = String(input);
      const body = Object.entries(bodies).find(([key]) => url.includes(key))?.[1];
      if (!body) throw new Error(`unexpected live URL ${url}`);
      return new Response(body, { status: 200 });
    }));
    const { snapshot, results } = await collectExchangeRates(collectedAt);
    expect(results.every((result) => result.status === 'success')).toBe(true);
    expect(snapshot.generated_at).toBe(collectedAt);
    expect(snapshot.quotes.length).toBeGreaterThan(200);
    const currencies = new Set(exchangeQuotes(snapshot).flatMap((quote) => [quote.base, quote.quote]));
    expect(currencies.size).toBeGreaterThan(100);
    expect(exchangeQuotes(snapshot).every((quote) => quote.source && quote.source_url && quote.observed_at && quote.rate > 0)).toBe(true);
  });

  it('records a failed source without fabricating quotes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('blocked', { status: 403 })));
    const { snapshot, results } = await collectExchangeRates(collectedAt);
    expect(snapshot.quotes).toHaveLength(0);
    expect(results.every((result) => result.status === 'failed')).toBe(true);
  });

  it('loads the committed timestamped snapshot and keeps ranking neutral', () => {
    const snapshot = loadFxSnapshot();
    expect(snapshot.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(snapshot.quotes.length).toBeGreaterThan(200);
    const usdEur = queryExchangeRates(snapshot, { base: 'usd', quote: 'eur' });
    expect(usdEur.length).toBeGreaterThan(0);
    expect(usdEur.every((quote) => (quote.base === 'USD' && quote.quote === 'EUR') || (quote.base === 'EUR' && quote.quote === 'USD'))).toBe(true);
    const summary = exchangeRateSummary(snapshot, { base: 'USD' });
    expect(summary.ranking).toContain('No source is ranked above another');
    expect(summary.quotes.map((quote) => quote.source)).toEqual([...summary.quotes.map((quote) => quote.source)].sort());
  });

  it('rejects invalid currency filters', () => {
    const snapshot: RatesSnapshot = { generated_at: collectedAt, quotes: [] };
    expect(() => queryExchangeRates(snapshot, { base: 'US' })).toThrow(/ISO/);
  });
});

describe('exchange-rate interfaces', () => {
  it('exposes the same official quotes through MCP', async () => {
    const db = openDatabase(':memory:'); seed(db);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createMcpServer(db, { allowWrites: false });
    const client = new Client({ name: 'fx-test', version: '1' });
    await server.connect(serverTransport); await client.connect(clientTransport);
    const called = await client.callTool({ name: 'get_exchange_rates', arguments: { base: 'EUR', quote: 'USD' } });
    const data = called.structuredContent as any;
    expect(data.kind).toBe('exchange_rate');
    expect(data.quotes.length).toBeGreaterThan(0);
    expect(data.quotes[0]).toMatchObject({ kind: 'exchange_rate', source_url: expect.stringMatching(/^https:/), observed_at: expect.any(String) });
    await client.close(); await server.close();
  });

  it('returns 400 for an invalid FX currency filter', async () => {
    const db = openDatabase(':memory:'); seed(db);
    const app = buildApp(db, { readOnly: true });
    const response = await app.inject({ url: '/v1/fx?base=US' });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

void fxCollectorInternals;
