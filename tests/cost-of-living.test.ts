import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { collectCostOfLiving, costOfLivingCollectorInternals, parseEurostatPriceLevels, parseOecdPriceLevels, parseWorldBankPriceLevels } from '../src/cost-of-living-collectors.js';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { costOfLivingQuotes, costOfLivingSummary, queryCostOfLiving, type RatesSnapshot } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { createMcpServer } from '../src/mcp.js';
import { buildApp } from '../src/server.js';

const fixture = (name: string) => readFileSync(new URL(`fixtures/cost-of-living/${name}`, import.meta.url), 'utf8');
const collectedAt = '2026-12-28T04:10:00.000Z';

afterEach(() => vi.unstubAllGlobals());

describe('cost-of-living parsers', () => {
  it('computes what one US dollar is worth from World Bank household price levels and uses GDP only as a labeled fallback', () => {
    const quotes = parseWorldBankPriceLevels(
      [fixture('worldbank-prvt-pli-p1.json'), fixture('worldbank-prvt-pli-p2.json')],
      [fixture('worldbank-gdp-pli-p1.json'), fixture('worldbank-gdp-pli-p2.json')],
      fixture('worldbank-countries.json'),
      collectedAt
    );
    const us = quotes.find((quote) => quote.country === 'US');
    const india = quotes.find((quote) => quote.country === 'IN');
    const argentina = quotes.find((quote) => quote.country === 'AR');
    expect(us).toMatchObject({ source: 'world-bank', period: '2025', price_level_index: 100, usd_purchasing_power: 1, published_base: 'United States = 100' });
    expect(india?.measure).toMatch(/household consumption/);
    expect(india?.usd_purchasing_power).toBeCloseTo(100 / 22.4541944933588, 10);
    expect(argentina?.measure).toMatch(/GDP price level index/);
    expect(argentina?.measure).toMatch(/Household consumption price levels were not published/);
    expect(argentina?.usd_purchasing_power).toBeCloseTo(100 / 45.8178978252592, 10);
    expect(quotes.some((quote) => quote.country === '1W' || quote.country_name === 'World')).toBe(false);
    expect(quotes.every((quote) => quote.country.length === 2 && quote.measure && quote.period && quote.source_url.startsWith('https://') && quote.published_at.startsWith('2026-12-16'))).toBe(true);
    expect(quotes.length).toBeGreaterThan(170);
  });

  it('reads OECD actual-individual-consumption price levels against the United States and skips aggregates', () => {
    const quotes = parseOecdPriceLevels(fixture('oecd-ppp-pli.csv'), collectedAt);
    expect(quotes.find((quote) => quote.country === 'US')).toMatchObject({ source: 'oecd', period: '2024', price_level_index: 100, usd_purchasing_power: 1 });
    expect(quotes.find((quote) => quote.country === 'DE')).toMatchObject({ price_level_index: 71.5 });
    expect(quotes.find((quote) => quote.country === 'DE')?.usd_purchasing_power).toBeCloseTo(100 / 71.5, 10);
    expect(quotes.find((quote) => quote.country === 'CH')?.measure).toMatch(/actual individual consumption/);
    expect(quotes.some((quote) => ['OECD', 'EU', 'EA'].includes(quote.country))).toBe(false);
    expect(new Set(quotes.map((quote) => quote.country)).size).toBeGreaterThan(35);
  });

  it('rebases Eurostat EU27 price levels to the United States and keeps the published EU base', () => {
    const quotes = parseEurostatPriceLevels(fixture('eurostat-pli-a01.json'), collectedAt);
    const us = quotes.find((quote) => quote.country === 'US');
    const germany = quotes.find((quote) => quote.country === 'DE');
    expect(us).toMatchObject({ source: 'eurostat', period: '2025', published_price_level_index: 143.4, published_base: 'EU27_2020 = 100', price_level_index: 100, usd_purchasing_power: 1 });
    expect(germany).toMatchObject({ period: '2025', published_price_level_index: 108.3, country_name: 'Germany' });
    expect(germany?.price_level_index).toBeCloseTo((108.3 / 143.4) * 100, 10);
    expect(germany?.usd_purchasing_power).toBeCloseTo(143.4 / 108.3, 10);
    expect(germany?.measure).toMatch(/rebased to the United States = 100/);
    expect(quotes.find((quote) => quote.country === 'GB')).toMatchObject({ country_name: 'United Kingdom' });
    expect(quotes.find((quote) => quote.country === 'EA')).toMatchObject({ country_name: 'Euro area' });
    expect(quotes.every((quote) => quote.published_at.startsWith('2026-12-17'))).toBe(true);
    expect(new Set(quotes.map((quote) => quote.country)).size).toBeGreaterThan(30);
  });

  it('fails closed on malformed official payloads instead of inventing price levels', () => {
    expect(() => parseEurostatPriceLevels('{}', collectedAt)).toThrow(/malformed/);
    expect(() => parseOecdPriceLevels('STRUCTURE\n', collectedAt)).toThrow(/no current|no observations|header missing|United States/);
    expect(() => parseWorldBankPriceLevels(['[]'], ['[]'], '{"bad":true}', collectedAt)).toThrow(/malformed/);
  });
});

describe('cost-of-living collection and snapshot', () => {
  it('collects from recorded fixtures and never needs a live source in tests', async () => {
    const bodies: Record<string, string> = {
      'prc_ppp_ind_1': fixture('eurostat-pli-a01.json'),
      'DSD_PPP@DF_PPP': fixture('oecd-ppp-pli.csv'),
      'api.worldbank.org/v2/country?': fixture('worldbank-countries.json'),
      'PA.NUS.PRVT.PLI': fixture('worldbank-prvt-pli-p1.json'),
      'PA.NUS.GDP.PLI': fixture('worldbank-gdp-pli-p1.json')
    };
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
      const url = String(input);
      let body = Object.entries(bodies).find(([key]) => url.includes(key))?.[1];
      if (url.includes('PA.NUS.PRVT.PLI') && url.includes('page=2')) body = fixture('worldbank-prvt-pli-p2.json');
      if (url.includes('PA.NUS.GDP.PLI') && url.includes('page=2')) body = fixture('worldbank-gdp-pli-p2.json');
      if (!body) throw new Error(`unexpected live URL ${url}`);
      return new Response(body, { status: 200 });
    }));
    const { snapshot, results } = await collectCostOfLiving(collectedAt);
    expect(results.every((result) => result.status === 'success')).toBe(true);
    expect(snapshot.generated_at).toBe(collectedAt);
    expect(snapshot.quotes.length).toBeGreaterThan(200);
    expect(new Set(costOfLivingQuotes(snapshot).map((quote) => quote.country)).size).toBeGreaterThan(170);
    expect(costOfLivingQuotes(snapshot).every((quote) => quote.country && quote.measure && quote.period && quote.source && quote.source_url && quote.observed_at && quote.published_at && quote.terms && Number.isFinite(quote.usd_purchasing_power) && Number.isFinite(quote.price_level_index))).toBe(true);
    const us = costOfLivingQuotes(snapshot).filter((quote) => quote.country === 'US');
    expect(us.length).toBeGreaterThan(0);
    expect(us.every((quote) => quote.usd_purchasing_power === 1)).toBe(true);
  });

  it('records a failed source without fabricating quotes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('blocked', { status: 403 })));
    const { snapshot, results } = await collectCostOfLiving(collectedAt);
    expect(snapshot.quotes).toHaveLength(0);
    expect(results.every((result) => result.status === 'failed')).toBe(true);
  });

  it('loads the committed timestamped snapshot and keeps ranking neutral', () => {
    const snapshot = loadCostOfLivingSnapshot();
    expect(snapshot.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(snapshot.quotes.length).toBeGreaterThan(200);
    const germany = queryCostOfLiving(snapshot, { country: 'de' });
    expect(germany.length).toBeGreaterThan(0);
    expect(germany.every((quote) => quote.country === 'DE')).toBe(true);
    const summary = costOfLivingSummary(snapshot, { country: 'US' });
    expect(summary.ranking).toContain('No country or source is ranked above another');
    expect(summary.advice_boundary).toContain('not a precise personal budget');
    expect(summary.advice_boundary).toContain('not financial advice');
    expect(summary.quotes.every((quote) => quote.measure && quote.period && quote.usd_purchasing_power === 1)).toBe(true);
    expect(summary.quotes.map((quote) => `${quote.country}|${quote.source}|${quote.measure}`)).toEqual([...summary.quotes.map((quote) => `${quote.country}|${quote.source}|${quote.measure}`)].sort());
  });

  it('rejects invalid country filters', () => {
    const snapshot: RatesSnapshot = { generated_at: collectedAt, quotes: [] };
    expect(() => queryCostOfLiving(snapshot, { country: 'USA' })).toThrow(/ISO/);
  });
});

describe('cost-of-living interfaces', () => {
  it('exposes the same official quotes through MCP', async () => {
    const db = openDatabase(':memory:'); seed(db);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createMcpServer(db, { allowWrites: false });
    const client = new Client({ name: 'cost-of-living-test', version: '1' });
    await server.connect(serverTransport); await client.connect(clientTransport);
    const called = await client.callTool({ name: 'get_cost_of_living', arguments: { country: 'IN' } });
    const data = called.structuredContent as any;
    expect(data.kind).toBe('cost_of_living');
    expect(data.quotes.length).toBeGreaterThan(0);
    expect(data.quotes[0]).toMatchObject({ kind: 'cost_of_living', source_url: expect.stringMatching(/^https:/), observed_at: expect.any(String), measure: expect.any(String), period: expect.any(String), published_at: expect.any(String), usd_purchasing_power: expect.any(Number) });
    await client.close(); await server.close();
  });

  it('returns 400 for an invalid cost-of-living country filter', async () => {
    const db = openDatabase(':memory:'); seed(db);
    const app = buildApp(db, { readOnly: true });
    const response = await app.inject({ url: '/v1/cost-of-living?country=USA' });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

void costOfLivingCollectorInternals;
