import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { collectMortgageRates, mortgageCollectorInternals, parseBankOfCanada, parseBankOfEngland, parseBancoCentralBrasil, parseBancoDeMexico, parseBankOfKorea, parseBcrp, parseEcbMir, parseFreddieMac, parseRba, parseSouthAfricanReserveBank, parseStatisticsNorway } from '../src/mortgage-collectors.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import { mortgageQuotes, mortgageRateSummary, queryMortgageRates, type RatesSnapshot } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { createMcpServer } from '../src/mcp.js';
import { buildApp } from '../src/server.js';

const fixture = (name: string) => readFileSync(new URL(`fixtures/mortgage/${name}`, import.meta.url), 'utf8');
const collectedAt = '2026-12-28T02:00:00.000Z';

afterEach(() => vi.unstubAllGlobals());

describe('mortgage-rate parsers', () => {
  it('reads ECB housing-loan averages and labels fixation periods without using a policy rate', () => {
    const quotes = parseEcbMir(fixture('ecb-mir-total.csv'), fixture('ecb-mir-fixation.csv'), collectedAt);
    const germany = quotes.find((quote) => quote.country === 'DE' && quote.rate_type === 'mixed');
    expect(germany).toMatchObject({ country_name: 'Germany', source: 'ecb', rate: 4.26, observed_at: '2026-10-31T00:00:00.000Z', figure_kind: 'national_average' });
    expect(quotes.find((quote) => quote.country === 'BG' && quote.product.includes('all fixation'))).toMatchObject({ rate: 2.43 });
    expect(quotes.some((quote) => quote.country === 'BG' && quote.observed_at.startsWith('2025-'))).toBe(false);
    expect(quotes.find((quote) => quote.country === 'DE' && quote.rate_type === 'variable')?.measure).toMatch(/not a central-bank policy rate/);
    expect(quotes.every((quote) => quote.measure && quote.loan_type && quote.source_url.includes('ecb.europa.eu'))).toBe(true);
    expect(new Set(quotes.map((quote) => quote.country)).size).toBeGreaterThan(20);
  });

  it('reads the latest Freddie Mac 30-year and 15-year survey averages', () => {
    const quotes = parseFreddieMac(fixture('freddie-pmms.csv'), collectedAt);
    expect(quotes.find((quote) => quote.term_months === 360)).toMatchObject({ country: 'US', rate: 7.21, rate_type: 'fixed', observed_at: '2026-12-24T00:00:00.000Z', figure_kind: 'lender_survey' });
    expect(quotes.find((quote) => quote.term_months === 180)).toMatchObject({ rate: 6.59, rate_type: 'fixed' });
    expect(quotes.some((quote) => quote.product.includes('5/1'))).toBe(false);
  });

  it('keeps Bank of England quoted and effective mortgage rates distinct from Bank Rate', () => {
    const quotes = parseBankOfEngland(fixture('boe-mortgage.csv'), collectedAt);
    expect(quotes.find((quote) => quote.product.startsWith('2-year fixed mortgage, 75%'))).toMatchObject({ country: 'GB', rate: 5.3, rate_type: 'fixed', observed_at: '2026-11-30T00:00:00.000Z', figure_kind: 'quoted_average' });
    expect(quotes.find((quote) => quote.product === 'New mortgages, all types')).toMatchObject({ rate: 4.7, observed_at: '2026-10-31T00:00:00.000Z', figure_kind: 'effective_average' });
    expect(quotes.find((quote) => quote.rate_type === 'variable' && quote.figure_kind === 'quoted_average')?.measure).toMatch(/not Bank Rate/);
    expect(quotes.every((quote) => !/bank rate/i.test(quote.product))).toBe(true);
  });

  it('labels Bank of Canada figures as posted conventional mortgage rates', () => {
    const quotes = parseBankOfCanada(fixture('boc-mortgage.json'), collectedAt);
    expect(quotes.find((quote) => quote.term_months === 60)).toMatchObject({ country: 'CA', rate: 6.19, rate_type: 'fixed', figure_kind: 'posted_rate', observed_at: '2026-12-23T00:00:00.000Z' });
    expect(quotes).toHaveLength(3);
    expect(quotes.every((quote) => quote.measure.includes('posted offer rate') && quote.measure.includes('not the Bank of Canada policy rate'))).toBe(true);
  });

  it('reads RBA housing lending averages for new and outstanding owner-occupier loans', () => {
    const quotes = parseRba(fixture('rba-f6.csv'), collectedAt);
    expect(quotes.find((quote) => quote.product.startsWith('New owner-occupier housing loans'))).toMatchObject({ country: 'AU', rate: 6.5, observed_at: '2026-10-31T00:00:00.000Z' });
    expect(quotes.find((quote) => quote.rate_type === 'variable' && quote.product.includes('owner-occupier'))).toMatchObject({ rate: 6.5 });
    expect(quotes.every((quote) => quote.measure.includes('not the RBA cash rate'))).toBe(true);
  });

  it('reads Statistics Norway household housing-loan averages by fixation period', () => {
    const quotes = parseStatisticsNorway(fixture('ssb-10748.json'), collectedAt);
    expect(quotes.find((quote) => quote.rate_type === 'mixed')).toMatchObject({ country: 'NO', rate: 5.39, observed_at: '2026-10-31T00:00:00.000Z' });
    expect(quotes.find((quote) => quote.rate_type === 'variable')).toMatchObject({ rate: 5.39 });
    expect(quotes.find((quote) => quote.rate_type === 'fixed')).toMatchObject({ rate: 5.59 });
  });

  it('reads Banco Central do Brasil housing-finance averages and keeps them distinct from Selic', () => {
    const payload = JSON.parse(fixture('bcb-housing.json')) as Record<string, unknown>;
    const quotes = parseBancoCentralBrasil({
      '20774': JSON.stringify(payload['20774']),
      '20772': JSON.stringify(payload['20772']),
      '20773': JSON.stringify(payload['20773'])
    }, collectedAt);
    expect(quotes.find((quote) => quote.product.includes('all directed credit'))).toMatchObject({ country: 'BR', rate: 10.85, observed_at: '2026-11-30T00:00:00.000Z', figure_kind: 'national_average' });
    expect(quotes.find((quote) => quote.product.includes('market rates'))).toMatchObject({ rate: 14.45 });
    expect(quotes.every((quote) => quote.measure.includes('not the Selic policy rate'))).toBe(true);
  });

  it('reads the Banco de México standard 15-year fixed mortgage indicator', () => {
    const quotes = parseBancoDeMexico(fixture('banxico-cf303.html'), collectedAt);
    expect(quotes).toHaveLength(1);
    expect(quotes[0]).toMatchObject({ country: 'MX', rate: 11.29, rate_type: 'fixed', term_months: 180, observed_at: '2026-10-31T00:00:00.000Z', figure_kind: 'quoted_average' });
    expect(quotes[0]?.measure).toMatch(/not the Banco de México policy rate/);
  });

  it('reads the BCRP average bank mortgage rate in soles', () => {
    const quotes = parseBcrp(fixture('bcrp-mortgage.json'), collectedAt);
    expect(quotes[0]).toMatchObject({ country: 'PE', rate: 7.47376207158789, observed_at: '2026-11-30T00:00:00.000Z' });
    expect(quotes[0]?.measure).toMatch(/not the BCRP policy rate/);
  });

  it('reads Bank of Korea new housing-loan averages by fixed and variable type', () => {
    const payload = JSON.parse(fixture('bok-housing.json')) as Record<string, unknown>;
    const quotes = parseBankOfKorea({
      BECBLA0302: JSON.stringify(payload.BECBLA0302),
      BECBLA030201: JSON.stringify(payload.BECBLA030201),
      BECBLA030202: JSON.stringify(payload.BECBLA030202)
    }, collectedAt);
    expect(quotes.find((quote) => quote.rate_type === 'mixed')).toMatchObject({ country: 'KR', rate: 4.96, observed_at: '2026-11-30T00:00:00.000Z' });
    expect(quotes.find((quote) => quote.rate_type === 'fixed')).toMatchObject({ rate: 5.01 });
    expect(quotes.find((quote) => quote.rate_type === 'variable')).toMatchObject({ rate: 4.91 });
    expect(quotes.every((quote) => quote.measure.includes('not the Bank of Korea base rate'))).toBe(true);
  });

  it('reads South African Reserve Bank household mortgage averages and not the prime rate', () => {
    const quotes = parseSouthAfricanReserveBank(readFileSync(new URL('fixtures/mortgage/sarb-kbp1-mbd.zip', import.meta.url)), collectedAt);
    expect(quotes.find((quote) => quote.rate_type === 'variable')).toMatchObject({ country: 'ZA', rate: 10.21, observed_at: '2026-09-30T00:00:00.000Z' });
    expect(quotes.find((quote) => quote.rate_type === 'fixed')).toMatchObject({ rate: 10.26 });
    expect(quotes.every((quote) => quote.measure.includes('not the SARB policy rate') && quote.measure.includes('not the prime lending rate'))).toBe(true);
  });

  it('fails closed on malformed official payloads instead of inventing rates', () => {
    expect(() => parseEcbMir('KEY,FREQ\n', 'KEY,FREQ\n', collectedAt)).toThrow(/no current housing-loan rates|no observations/);
    expect(() => parseFreddieMac('date,pmms30\n', collectedAt)).toThrow(/no current/);
    expect(() => parseBankOfEngland('SERIES,DESCRIPTION\n', collectedAt)).toThrow(/DATE header/);
    expect(() => parseBankOfCanada('{"observations":[]}', collectedAt)).toThrow(/no observations/);
    expect(() => parseRba('Title,A\n', collectedAt)).toThrow(/Series ID/);
    expect(() => parseStatisticsNorway('{}', collectedAt)).toThrow(/malformed/);
    expect(() => parseBancoCentralBrasil({ '20774': '[]' }, collectedAt)).toThrow(/no observations|no current/);
    expect(() => parseBancoDeMexico('<html></html>', collectedAt)).toThrow(/missing/);
    expect(() => parseBcrp('{"periods":[]}', collectedAt)).toThrow(/no observations/);
    expect(() => parseBankOfKorea({ BECBLA0302: '{"StatisticSearch":{"row":[]}}' }, collectedAt)).toThrow(/no observations|no current/);
    expect(() => parseSouthAfricanReserveBank(Buffer.from('not-a-zip'), collectedAt)).toThrow(/Zip|central directory/);
  });
});

describe('mortgage-rate collection and snapshot', () => {
  it('collects from recorded fixtures and never needs a live source in tests', async () => {
    const bcb = JSON.parse(fixture('bcb-housing.json')) as Record<string, unknown>;
    const bok = JSON.parse(fixture('bok-housing.json')) as Record<string, unknown>;
    const bodies: Record<string, string | Buffer> = {
      'A2C.A.R.A.2250': fixture('ecb-mir-total.csv'),
      'A2C.F+I+O+P': fixture('ecb-mir-fixation.csv'),
      'freddiemac.com': fixture('freddie-pmms.csv'),
      'bankofengland.co.uk': fixture('boe-mortgage.csv'),
      'bankofcanada.ca': fixture('boc-mortgage.json'),
      'rba.gov.au': fixture('rba-f6.csv'),
      'data.ssb.no': fixture('ssb-10748.json'),
      'bcdata.sgs.20774': JSON.stringify(bcb['20774']),
      'bcdata.sgs.20772': JSON.stringify(bcb['20772']),
      'bcdata.sgs.20773': JSON.stringify(bcb['20773']),
      'banxico.org.mx': fixture('banxico-cf303.html'),
      'bcrp.gob.pe': fixture('bcrp-mortgage.json'),
      'BECBLA030201': JSON.stringify(bok.BECBLA030201),
      'BECBLA030202': JSON.stringify(bok.BECBLA030202),
      'BECBLA0302': JSON.stringify(bok.BECBLA0302),
      'resbank.co.za': readFileSync(new URL('fixtures/mortgage/sarb-kbp1-mbd.zip', import.meta.url))
    };
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
      const url = String(input);
      const body = Object.entries(bodies).find(([key]) => url.includes(key))?.[1];
      if (!body) throw new Error(`unexpected live URL ${url}`);
      return new Response(typeof body === 'string' ? body : new Uint8Array(body), { status: 200 });
    }));
    const { snapshot, results } = await collectMortgageRates(collectedAt);
    expect(results.every((result) => result.status === 'success')).toBe(true);
    expect(snapshot.generated_at).toBe(collectedAt);
    expect(snapshot.quotes.length).toBeGreaterThan(80);
    expect(new Set(mortgageQuotes(snapshot).map((quote) => quote.country)).size).toBeGreaterThan(30);
    expect(mortgageQuotes(snapshot).some((quote) => quote.country === 'BR')).toBe(true);
    expect(mortgageQuotes(snapshot).some((quote) => quote.country === 'MX')).toBe(true);
    expect(mortgageQuotes(snapshot).some((quote) => quote.country === 'PE')).toBe(true);
    expect(mortgageQuotes(snapshot).some((quote) => quote.country === 'KR')).toBe(true);
    expect(mortgageQuotes(snapshot).some((quote) => quote.country === 'ZA')).toBe(true);
    expect(mortgageQuotes(snapshot).every((quote) => quote.country && quote.rate > 0 && quote.measure && quote.source && quote.source_url && quote.observed_at && quote.terms)).toBe(true);
    expect(mortgageQuotes(snapshot).some((quote) => /policy rate|Bank Rate|cash rate|federal funds/i.test(quote.product))).toBe(false);
  });

  it('records a failed source without fabricating quotes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('blocked', { status: 403 })));
    const { snapshot, results } = await collectMortgageRates(collectedAt);
    expect(snapshot.quotes).toHaveLength(0);
    expect(results.every((result) => result.status === 'failed')).toBe(true);
  });

  it('loads the committed timestamped snapshot and keeps ranking neutral', () => {
    const snapshot = loadMortgageSnapshot();
    expect(snapshot.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(snapshot.quotes.length).toBeGreaterThan(80);
    const germany = queryMortgageRates(snapshot, { country: 'de' });
    expect(germany.length).toBeGreaterThan(0);
    expect(germany.every((quote) => quote.country === 'DE')).toBe(true);
    const summary = mortgageRateSummary(snapshot, { country: 'US' });
    expect(summary.ranking).toContain('No country, lender, or source is ranked above another');
    expect(summary.advice_boundary).toContain('not financial advice');
    expect(summary.quotes.map((quote) => `${quote.country}|${quote.source}|${quote.product}`)).toEqual([...summary.quotes.map((quote) => `${quote.country}|${quote.source}|${quote.product}`)].sort());
  });

  it('rejects invalid country and rate-type filters', () => {
    const snapshot: RatesSnapshot = { generated_at: collectedAt, quotes: [] };
    expect(() => queryMortgageRates(snapshot, { country: 'USA' })).toThrow(/ISO/);
    expect(() => queryMortgageRates(snapshot, { rate_type: 'tracker' })).toThrow(/rate_type/);
  });
});

describe('mortgage-rate interfaces', () => {
  it('exposes the same official quotes through MCP', async () => {
    const db = openDatabase(':memory:'); seed(db);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createMcpServer(db, { allowWrites: false });
    const client = new Client({ name: 'mortgage-test', version: '1' });
    await server.connect(serverTransport); await client.connect(clientTransport);
    const called = await client.callTool({ name: 'get_mortgage_rates', arguments: { country: 'US' } });
    const data = called.structuredContent as any;
    expect(data.kind).toBe('mortgage_rate');
    expect(data.quotes.length).toBeGreaterThan(0);
    expect(data.quotes[0]).toMatchObject({ kind: 'mortgage_rate', source_url: expect.stringMatching(/^https:/), observed_at: expect.any(String), measure: expect.any(String), rate_type: expect.any(String) });
    await client.close(); await server.close();
  });

  it('returns 400 for an invalid mortgage country filter', async () => {
    const db = openDatabase(':memory:'); seed(db);
    const app = buildApp(db, { readOnly: true });
    const response = await app.inject({ url: '/v1/mortgages?country=USA' });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

void mortgageCollectorInternals;
