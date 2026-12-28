import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { collectInflationRates, inflationCollectorInternals, parseEurostatHicp, parseIbgeIpca, parseOecdCpi, parseOnsCpi, parseWorldBankInflation } from '../src/inflation-collectors.js';
import { loadInflationSnapshot } from '../src/inflation-snapshot.js';
import { inflationQuotes, inflationRateSummary, queryInflationRates, type RatesSnapshot } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { createMcpServer } from '../src/mcp.js';
import { buildApp } from '../src/server.js';

const fixture = (name: string) => readFileSync(new URL(`fixtures/inflation/${name}`, import.meta.url), 'utf8');
const collectedAt = '2026-12-28T04:10:00.000Z';

afterEach(() => vi.unstubAllGlobals());

describe('inflation-rate parsers', () => {
  it('reads Eurostat headline HICP annual rates and skips discontinued UK and US series', () => {
    const quotes = parseEurostatHicp(fixture('eurostat-hicp-rch-a.json'), collectedAt);
    expect(quotes.find((quote) => quote.country === 'DE')).toMatchObject({ country_name: 'Germany', source: 'eurostat', value: 2.7, period: '2026-11', observed_at: '2026-11-30T00:00:00.000Z', unit: 'percent' });
    expect(quotes.find((quote) => quote.country === 'EA')).toMatchObject({ country_name: 'Euro area', value: 3.7 });
    expect(quotes.find((quote) => quote.country === 'GR')).toMatchObject({ country_name: 'Greece', value: 4.4 });
    expect(quotes.some((quote) => quote.country === 'GB' || quote.country === 'US')).toBe(false);
    expect(quotes.every((quote) => quote.measure.includes('Headline HICP') && quote.published_at.startsWith('2026-12-17'))).toBe(true);
    expect(new Set(quotes.map((quote) => quote.country)).size).toBeGreaterThan(30);
  });

  it('reads OECD national CPI year-over-year rates and skips aggregates', () => {
    const quotes = parseOecdCpi(fixture('oecd-cpi-c2018.csv'), fixture('oecd-cpi-legacy.csv'), collectedAt);
    expect(quotes.find((quote) => quote.country === 'US')).toMatchObject({ source: 'oecd', period: '2026-11', unit: 'percent' });
    expect(quotes.find((quote) => quote.country === 'JP')).toMatchObject({ value: 2.5, period: '2026-11' });
    expect(quotes.find((quote) => quote.country === 'DE')?.measure).toMatch(/year over year/);
    expect(quotes.some((quote) => ['OECD', 'G20', 'G7'].includes(quote.country))).toBe(false);
    expect(quotes.every((quote) => quote.measure.includes('Headline national CPI'))).toBe(true);
    expect(new Set(quotes.map((quote) => quote.country)).size).toBeGreaterThan(35);
  });

  it('reads the latest ONS UK CPI annual rate and labels it as CPI rather than CPIH', () => {
    const quotes = parseOnsCpi(fixture('ons-cpi-annual-rate.json'), collectedAt);
    expect(quotes).toHaveLength(1);
    expect(quotes[0]).toMatchObject({ country: 'GB', value: 3.6, period: '2026-11', source: 'ons', published_at: '2026-12-16T00:00:00.000Z' });
    expect(quotes[0]?.measure).toMatch(/CPI, not CPIH/);
  });

  it('reads Brazil IPCA 12-month accumulated inflation from IBGE', () => {
    const quotes = parseIbgeIpca(fixture('ibge-ipca-12m.json'), collectedAt);
    expect(quotes[0]).toMatchObject({ country: 'BR', value: 4.82, period: '2026-11', source: 'ibge' });
    expect(quotes[0]?.measure).toMatch(/12-month/);
  });

  it('keeps World Bank annual inflation distinct from monthly CPI and drops aggregates', () => {
    const quotes = parseWorldBankInflation(
      [fixture('worldbank-inflation-p1.json'), fixture('worldbank-inflation-p2.json')],
      fixture('worldbank-countries.json'),
      collectedAt
    );
    expect(quotes.find((quote) => quote.country === 'US')).toMatchObject({ period: '2024', source: 'world-bank' });
    expect(quotes.find((quote) => quote.country === 'US')?.measure).toMatch(/Annual average consumer-price inflation for 2024/);
    expect(quotes.find((quote) => quote.country === 'US')?.measure).toMatch(/not a monthly year-over-year CPI print/);
    expect(quotes.some((quote) => quote.country === '1W' || quote.country_name === 'World')).toBe(false);
    expect(quotes.every((quote) => quote.country.length === 2 && quote.published_at.startsWith('2026-12-16'))).toBe(true);
    expect(quotes.length).toBeGreaterThan(150);
  });

  it('fails closed on malformed official payloads instead of inventing rates', () => {
    expect(() => parseEurostatHicp('{}', collectedAt)).toThrow(/malformed/);
    expect(() => parseOecdCpi('STRUCTURE\n', 'STRUCTURE\n', collectedAt)).toThrow(/no current|no observations|header missing/);
    expect(() => parseOnsCpi('{"months":[]}', collectedAt)).toThrow(/no monthly/);
    expect(() => parseIbgeIpca('[]', collectedAt)).toThrow(/malformed/);
    expect(() => parseWorldBankInflation(['[]'], '{"bad":true}', collectedAt)).toThrow(/malformed/);
  });
});

describe('inflation-rate collection and snapshot', () => {
  it('collects from recorded fixtures and never needs a live source in tests', async () => {
    const bodies: Record<string, string> = {
      'prc_hicp_minr': fixture('eurostat-hicp-rch-a.json'),
      'DSD_PRICES_COICOP2018': fixture('oecd-cpi-c2018.csv'),
      'DSD_PRICES@DF_PRICES_ALL': fixture('oecd-cpi-legacy.csv'),
      'ons.gov.uk': fixture('ons-cpi-annual-rate.json'),
      'servicodados.ibge.gov.br': fixture('ibge-ipca-12m.json'),
      'api.worldbank.org/v2/country?': fixture('worldbank-countries.json'),
      'page=2': fixture('worldbank-inflation-p2.json'),
      'FP.CPI.TOTL.ZG': fixture('worldbank-inflation-p1.json')
    };
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
      const url = String(input);
      const body = Object.entries(bodies).find(([key]) => url.includes(key))?.[1];
      if (!body) throw new Error(`unexpected live URL ${url}`);
      return new Response(body, { status: 200 });
    }));
    const { snapshot, results } = await collectInflationRates(collectedAt);
    expect(results.every((result) => result.status === 'success')).toBe(true);
    expect(snapshot.generated_at).toBe(collectedAt);
    expect(snapshot.quotes.length).toBeGreaterThan(200);
    expect(new Set(inflationQuotes(snapshot).map((quote) => quote.country)).size).toBeGreaterThan(150);
    expect(inflationQuotes(snapshot).every((quote) => quote.country && quote.measure && quote.period && quote.source && quote.source_url && quote.observed_at && quote.published_at && quote.terms && Number.isFinite(quote.value))).toBe(true);
  });

  it('records a failed source without fabricating quotes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('blocked', { status: 403 })));
    const { snapshot, results } = await collectInflationRates(collectedAt);
    expect(snapshot.quotes).toHaveLength(0);
    expect(results.every((result) => result.status === 'failed')).toBe(true);
  });

  it('loads the committed timestamped snapshot and keeps ranking neutral', () => {
    const snapshot = loadInflationSnapshot();
    expect(snapshot.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(snapshot.quotes.length).toBeGreaterThan(200);
    const germany = queryInflationRates(snapshot, { country: 'de' });
    expect(germany.length).toBeGreaterThan(0);
    expect(germany.every((quote) => quote.country === 'DE')).toBe(true);
    const summary = inflationRateSummary(snapshot, { country: 'US' });
    expect(summary.ranking).toContain('No country or source is ranked above another');
    expect(summary.advice_boundary).toContain('not financial advice');
    expect(summary.quotes.every((quote) => quote.measure && quote.period)).toBe(true);
    expect(summary.quotes.map((quote) => `${quote.country}|${quote.source}|${quote.measure}`)).toEqual([...summary.quotes.map((quote) => `${quote.country}|${quote.source}|${quote.measure}`)].sort());
  });

  it('rejects invalid country filters', () => {
    const snapshot: RatesSnapshot = { generated_at: collectedAt, quotes: [] };
    expect(() => queryInflationRates(snapshot, { country: 'USA' })).toThrow(/ISO/);
  });
});

describe('inflation-rate interfaces', () => {
  it('exposes the same official quotes through MCP', async () => {
    const db = openDatabase(':memory:'); seed(db);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createMcpServer(db, { allowWrites: false });
    const client = new Client({ name: 'inflation-test', version: '1' });
    await server.connect(serverTransport); await client.connect(clientTransport);
    const called = await client.callTool({ name: 'get_inflation_rates', arguments: { country: 'US' } });
    const data = called.structuredContent as any;
    expect(data.kind).toBe('inflation');
    expect(data.quotes.length).toBeGreaterThan(0);
    expect(data.quotes[0]).toMatchObject({ kind: 'inflation', source_url: expect.stringMatching(/^https:/), observed_at: expect.any(String), measure: expect.any(String), period: expect.any(String), published_at: expect.any(String) });
    await client.close(); await server.close();
  });

  it('returns 400 for an invalid inflation country filter', async () => {
    const db = openDatabase(':memory:'); seed(db);
    const app = buildApp(db, { readOnly: true });
    const response = await app.inject({ url: '/v1/inflation?country=USA' });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

void inflationCollectorInternals;
