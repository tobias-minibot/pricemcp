import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { collectRateHistory, rateHistoryCollectorInternals } from '../src/rate-history-collectors.js';
import { loadRateHistorySnapshot } from '../src/rate-history-snapshot.js';
import { changeVersusPreviousObservation, findHistorySeries, findQuoteForPath, ratePath } from '../src/rate-history.js';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { loadFxSnapshot } from '../src/fx-snapshot.js';
import { loadInflationSnapshot } from '../src/inflation-snapshot.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import { costOfLivingQuotes, exchangeQuotes, inflationQuotes, mortgageQuotes } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';

const fxFixture = (name: string) => readFileSync(new URL(`fixtures/fx/${name}`, import.meta.url), 'utf8');
const mortgageFixture = (name: string) => readFileSync(new URL(`fixtures/mortgage/${name}`, import.meta.url), 'utf8');
const inflationFixture = (name: string) => readFileSync(new URL(`fixtures/inflation/${name}`, import.meta.url), 'utf8');
const costFixture = (name: string) => readFileSync(new URL(`fixtures/cost-of-living/${name}`, import.meta.url), 'utf8');
const historyFixture = (name: string) => readFileSync(new URL(`fixtures/history/${name}`, import.meta.url), 'utf8');
const collectedAt = '2026-12-28T12:00:00.000Z';

afterEach(() => vi.unstubAllGlobals());

describe('rate-history parsers', () => {
  it('reads earlier ECB, CNB, NBP, Bank of Canada, RBA, Fed, and Norges observations without inventing points', () => {
    const ecb = rateHistoryCollectorInternals.parseEcbFxHistory(historyFixture('ecb-eurofxref-hist.xml'), collectedAt);
    expect(ecb.get('fx:ecb:EUR:USD')?.length).toBeGreaterThan(1);
    expect(ecb.get('fx:ecb:EUR:USD')?.some((point) => point.value === 1.1269)).toBe(true);

    const cnb = rateHistoryCollectorInternals.parseCnbYearHistory(historyFixture('cnb-year-2026.txt'), collectedAt);
    expect(cnb.get('fx:cnb:USD:CZK')?.length).toBeGreaterThan(1);
    expect(cnb.get('fx:cnb:JPY:CZK')?.at(-1)?.value).toBeCloseTo(0.14124, 6);

    const nbp = rateHistoryCollectorInternals.parseNbpHistory([historyFixture('nbp-table-a-range.json')], collectedAt, 'A');
    expect(nbp.get('fx:nbp:USD:PLN')?.map((point) => point.value)).toEqual([4.1458, 4.142, 4.1351, 4.1542]);

    const boc = rateHistoryCollectorInternals.parseBankOfCanadaFxHistory(fxFixture('boc-fx-daily.json'), collectedAt);
    expect(boc.get('fx:bank-of-canada:USD:CAD')!.length).toBeGreaterThan(1);

    const rba = rateHistoryCollectorInternals.parseRbaFxHistory(fxFixture('rba-f11.1.csv'), collectedAt);
    expect(rba.get('fx:rba:AUD:CNY')!.length).toBeGreaterThan(1);
    expect(rba.has('fx:rba:AUD:USD')).toBe(false);

    const fed = rateHistoryCollectorInternals.parseFedHistory(fxFixture('fed-h10.csv'), collectedAt);
    expect(fed.get('fx:federal-reserve:EUR:USD')!.length).toBeGreaterThan(1);

    const norges = rateHistoryCollectorInternals.parseNorgesHistory(fxFixture('norges-exr.csv'), collectedAt);
    expect(norges.get('fx:norges-bank:JPY:NOK')?.length).toBeGreaterThan(0);
  });

  it('keeps mortgage history labeled as published housing-loan series, not policy rates', () => {
    const freddie = rateHistoryCollectorInternals.parseFreddieHistory(mortgageFixture('freddie-pmms.csv'), collectedAt);
    expect(freddie.get('mortgage:freddie-mac:US:30-year-fixed-rate-mortgage')!.length).toBeGreaterThan(1);
    expect(freddie.get('mortgage:freddie-mac:US:30-year-fixed-rate-mortgage')!.at(-1)?.value).toBe(7.21);

    const boe = rateHistoryCollectorInternals.parseBankOfEnglandHistory(mortgageFixture('boe-mortgage.csv'), collectedAt);
    expect(boe.get('mortgage:bank-of-england:GB:2-year-fixed-mortgage-75-ltv')!.length).toBeGreaterThan(1);

    const boc = rateHistoryCollectorInternals.parseBankOfCanadaMortgageHistory(mortgageFixture('boc-mortgage.json'), collectedAt);
    expect(boc.get('mortgage:bank-of-canada:CA:posted-5-year-conventional-mortgage')!.length).toBeGreaterThan(1);

    const rba = rateHistoryCollectorInternals.parseRbaMortgageHistory(mortgageFixture('rba-f6.csv'), collectedAt);
    expect(rba.get('mortgage:rba:AU:new-owner-occupier-housing-loans-all-types')!.length).toBeGreaterThan(1);

    const ecb = rateHistoryCollectorInternals.parseEcbMirHistory(mortgageFixture('ecb-mir-total.csv'), mortgageFixture('ecb-mir-fixation.csv'), collectedAt);
    expect(ecb.get('mortgage:ecb:DE:new-housing-loans-all-fixation-periods')!.length).toBeGreaterThan(0);

    const ssb = rateHistoryCollectorInternals.parseStatisticsNorwayHistory(mortgageFixture('ssb-10748.json'), collectedAt);
    expect(ssb.get('mortgage:statistics-norway:NO:new-loans-secured-on-dwellings-all-fixation-periods')![0]?.value).toBe(5.39);

    const bcbPayload = JSON.parse(mortgageFixture('bcb-housing.json')) as Record<string, unknown>;
    const bcb = rateHistoryCollectorInternals.parseBancoCentralBrasilHistory({
      '20774': JSON.stringify(bcbPayload['20774']),
      '20772': JSON.stringify(bcbPayload['20772']),
      '20773': JSON.stringify(bcbPayload['20773'])
    }, collectedAt);
    expect(bcb.get('mortgage:banco-central-brasil:BR:new-household-real-estate-financing-all-directed-credit')!.length).toBeGreaterThan(1);
    expect(rateHistoryCollectorInternals.bcbHistoryUrl('20774', collectedAt)).toContain('dataInicial=01/01/2021');
    expect(rateHistoryCollectorInternals.bcbHistoryUrl('20774', collectedAt)).not.toContain('ultimos/60');

    const banxico = rateHistoryCollectorInternals.parseBancoDeMexicoHistory(mortgageFixture('banxico-cf303.html'), collectedAt);
    expect(banxico.get('mortgage:banco-de-mexico:MX:standard-15-year-fixed-rate-peso-mortgage-average-nominal-rate')!.length).toBeGreaterThan(1);

    const bcrp = rateHistoryCollectorInternals.parseBcrpHistory(mortgageFixture('bcrp-mortgage.json'), collectedAt);
    expect(bcrp.get('mortgage:bcrp:PE:bank-mortgage-loans-in-soles-average-rate')!.length).toBeGreaterThan(1);

    const bokPayload = JSON.parse(mortgageFixture('bok-housing.json')) as Record<string, unknown>;
    const bok = rateHistoryCollectorInternals.parseBankOfKoreaHistory({
      BECBLA0302: JSON.stringify(bokPayload.BECBLA0302),
      BECBLA030201: JSON.stringify(bokPayload.BECBLA030201),
      BECBLA030202: JSON.stringify(bokPayload.BECBLA030202)
    }, collectedAt);
    expect(bok.get('mortgage:bank-of-korea:KR:new-household-housing-loans-all-types')!.length).toBeGreaterThan(1);
    expect(rateHistoryCollectorInternals.bokHistoryUrls('BECBLA0302', collectedAt).length).toBeGreaterThan(1);
    expect(rateHistoryCollectorInternals.bokHistoryUrls('BECBLA0302', collectedAt).every((url) => url.includes('/1/10/'))).toBe(true);

    const sarb = rateHistoryCollectorInternals.parseSouthAfricanReserveBankHistory(readFileSync(new URL('fixtures/mortgage/sarb-kbp1-mbd.zip', import.meta.url)), collectedAt);
    expect(sarb.get('mortgage:south-african-reserve-bank:ZA:household-mortgage-advances-flexible-rate')!.length).toBeGreaterThan(1);
  });

  it('keeps inflation and cost-of-living history tied to the published measure and year', () => {
    const hicp = rateHistoryCollectorInternals.parseEurostatHicpHistory(inflationFixture('eurostat-hicp-rch-a.json'), collectedAt);
    expect(hicp.get('inflation:eurostat:DE:hicp-all-items')!.length).toBeGreaterThan(1);

    const oecd = rateHistoryCollectorInternals.parseOecdCpiHistory(inflationFixture('oecd-cpi-c2018.csv'), inflationFixture('oecd-cpi-legacy.csv'), collectedAt);
    expect(oecd.get('inflation:oecd:US:cpi-all-items')!.length).toBeGreaterThan(1);

    const ons = rateHistoryCollectorInternals.parseOnsHistory(inflationFixture('ons-cpi-annual-rate.json'), collectedAt);
    expect(ons.get('inflation:ons:GB:cpi-all-items')!.length).toBeGreaterThan(1);

    const ibge = rateHistoryCollectorInternals.parseIbgeHistory(inflationFixture('ibge-ipca-12m.json'), collectedAt);
    expect(ibge.get('inflation:ibge:BR:ipca-all-items')!.map((point) => point.value)).toEqual([4.58, 4.63, 4.82]);

    const worldBankInflation = rateHistoryCollectorInternals.parseWorldBankInflationHistory(
      [inflationFixture('worldbank-inflation-p1.json'), inflationFixture('worldbank-inflation-p2.json')],
      inflationFixture('worldbank-countries.json'),
      collectedAt
    );
    expect(worldBankInflation.get('inflation:world-bank:JP:cpi-all-items')!.length).toBeGreaterThan(1);

    const oecdPli = rateHistoryCollectorInternals.parseOecdPriceLevelHistory(costFixture('oecd-ppp-pli.csv'), collectedAt);
    expect(oecdPli.get('cost-of-living:oecd:US')!.every((point) => point.value === 1 || point.period)).toBe(true);

    const eurostatPli = rateHistoryCollectorInternals.parseEurostatPriceLevelHistory(costFixture('eurostat-pli-a01.json'), collectedAt);
    expect(eurostatPli.get('cost-of-living:eurostat:US')!.some((point) => Math.abs(point.value - 1) < 1e-9)).toBe(true);

    const worldBankPli = rateHistoryCollectorInternals.parseWorldBankPriceLevelHistory(
      [costFixture('worldbank-prvt-pli-p1.json'), costFixture('worldbank-prvt-pli-p2.json')],
      [costFixture('worldbank-gdp-pli-p1.json'), costFixture('worldbank-gdp-pli-p2.json')],
      costFixture('worldbank-countries.json'),
      collectedAt,
      costOfLivingQuotes(loadCostOfLivingSnapshot())
    );
    expect(worldBankPli.get('cost-of-living:world-bank:JP')!.length).toBeGreaterThan(1);
  });

  it('fails closed on malformed history payloads instead of inventing rates', () => {
    expect(() => rateHistoryCollectorInternals.parseEcbFxHistory('<xml></xml>', collectedAt)).toThrow(/no observation dates/);
    expect(() => rateHistoryCollectorInternals.parseCnbYearHistory('nope', collectedAt)).toThrow(/header/);
    expect(() => rateHistoryCollectorInternals.parseFreddieHistory('date,pmms30\n', collectedAt)).toThrow(/no mortgage products|no observations/);
    expect(() => rateHistoryCollectorInternals.parseOnsHistory('{"months":[]}', collectedAt)).toThrow(/no monthly/);
    expect(() => rateHistoryCollectorInternals.parseBancoCentralBrasilHistory({ '20774': '[]' }, collectedAt)).toThrow(/no housing-finance/);
    expect(() => rateHistoryCollectorInternals.parseBancoDeMexicoHistory('<html></html>', collectedAt)).toThrow(/missing/);
    expect(() => rateHistoryCollectorInternals.parseBcrpHistory('{"periods":[]}', collectedAt)).toThrow(/no observations/);
    expect(() => rateHistoryCollectorInternals.parseBankOfKoreaHistory({ BECBLA0302: '{"StatisticSearch":{"row":[]}}' }, collectedAt)).toThrow(/no housing-loan/);
    expect(() => rateHistoryCollectorInternals.parseSouthAfricanReserveBankHistory(Buffer.from('not-a-zip'), collectedAt)).toThrow(/Zip|central directory/);
  });
});

describe('rate-history collection and pages', () => {
  it('collects history from recorded fixtures and never needs a live source in tests', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
      const url = String(input);
      const body =
        url.includes('eurofxref-hist') ? historyFixture('ecb-eurofxref-hist.xml')
        : url.includes('FX_RATES_DAILY') ? fxFixture('boc-fx-daily.json')
        : url.includes('year.txt') ? historyFixture('cnb-year-2026.txt')
        : url.includes('tables/A/') ? historyFixture('nbp-table-a-range.json')
        : url.includes('tables/B/') ? historyFixture('nbp-table-b-range.json')
        : url.includes('norges-bank') ? fxFixture('norges-exr.csv')
        : url.includes('f11.1-data.csv') ? fxFixture('rba-f11.1.csv')
        : url.includes('federalreserve.gov') ? fxFixture('fed-h10.csv')
        : url.includes('A2C.A.R.A.2250') ? mortgageFixture('ecb-mir-total.csv')
        : url.includes('A2C.F+I+O+P') ? mortgageFixture('ecb-mir-fixation.csv')
        : url.includes('freddiemac.com') ? mortgageFixture('freddie-pmms.csv')
        : url.includes('bankofengland.co.uk') ? mortgageFixture('boe-mortgage.csv')
        : url.includes('V80691333') ? mortgageFixture('boc-mortgage.json')
        : url.includes('f6-data.csv') ? mortgageFixture('rba-f6.csv')
        : url.includes('data.ssb.no') ? mortgageFixture('ssb-10748.json')
        : url.includes('bcdata.sgs.20774') ? JSON.stringify(JSON.parse(mortgageFixture('bcb-housing.json'))['20774'])
        : url.includes('bcdata.sgs.20772') ? JSON.stringify(JSON.parse(mortgageFixture('bcb-housing.json'))['20772'])
        : url.includes('bcdata.sgs.20773') ? JSON.stringify(JSON.parse(mortgageFixture('bcb-housing.json'))['20773'])
        : url.includes('banxico.org.mx') ? mortgageFixture('banxico-cf303.html')
        : url.includes('bcrp.gob.pe') ? mortgageFixture('bcrp-mortgage.json')
        : url.includes('BECBLA030201') ? JSON.stringify(JSON.parse(mortgageFixture('bok-housing.json')).BECBLA030201)
        : url.includes('BECBLA030202') ? JSON.stringify(JSON.parse(mortgageFixture('bok-housing.json')).BECBLA030202)
        : url.includes('BECBLA0302') ? JSON.stringify(JSON.parse(mortgageFixture('bok-housing.json')).BECBLA0302)
        : url.includes('resbank.co.za') ? readFileSync(new URL('fixtures/mortgage/sarb-kbp1-mbd.zip', import.meta.url))
        : url.includes('prc_hicp_minr') ? inflationFixture('eurostat-hicp-rch-a.json')
        : url.includes('DF_PRICES_C2018_ALL') ? inflationFixture('oecd-cpi-c2018.csv')
        : url.includes('DF_PRICES_ALL') ? inflationFixture('oecd-cpi-legacy.csv')
        : url.includes('ons.gov.uk') ? inflationFixture('ons-cpi-annual-rate.json')
        : url.includes('ibge.gov.br') ? inflationFixture('ibge-ipca-12m.json')
        : url.includes('FP.CPI.TOTL.ZG') && url.includes('page=2') ? inflationFixture('worldbank-inflation-p2.json')
        : url.includes('FP.CPI.TOTL.ZG') ? inflationFixture('worldbank-inflation-p1.json')
        : url.includes('prc_ppp_ind_1') ? costFixture('eurostat-pli-a01.json')
        : url.includes('DSD_PPP@DF_PPP') ? costFixture('oecd-ppp-pli.csv')
        : url.includes('PA.NUS.PRVT.PLI') && url.includes('page=2') ? costFixture('worldbank-prvt-pli-p2.json')
        : url.includes('PA.NUS.PRVT.PLI') ? costFixture('worldbank-prvt-pli-p1.json')
        : url.includes('PA.NUS.GDP.PLI') && url.includes('page=2') ? costFixture('worldbank-gdp-pli-p2.json')
        : url.includes('PA.NUS.GDP.PLI') ? costFixture('worldbank-gdp-pli-p1.json')
        : url.includes('api.worldbank.org/v2/country?') ? inflationFixture('worldbank-countries.json')
        : null;
      if (!body) throw new Error(`unexpected live URL ${url}`);
      return new Response(typeof body === 'string' ? body : new Uint8Array(body), { status: 200 });
    }));
    const { snapshot, results } = await collectRateHistory(collectedAt);
    expect(results.some((result) => result.status === 'success')).toBe(true);
    expect(snapshot.series.length).toBeGreaterThan(50);
    expect(snapshot.series.some((series) => series.kind === 'exchange_rate' && series.points.length > 1)).toBe(true);
    expect(snapshot.series.some((series) => series.kind === 'mortgage_rate' && series.points.length > 1)).toBe(true);
    expect(snapshot.series.some((series) => series.kind === 'inflation' && series.points.length > 1)).toBe(true);
    expect(snapshot.series.some((series) => series.kind === 'cost_of_living' && series.points.length > 1)).toBe(true);
    expect(snapshot.series.every((series) => series.source && series.source_url && series.terms && series.points.every((point) => Number.isFinite(point.value)))).toBe(true);
  });

  it('records a failed source without fabricating history', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('blocked', { status: 403 })));
    const { snapshot, results } = await collectRateHistory(collectedAt);
    expect(results.every((result) => result.status === 'failed')).toBe(true);
    expect(snapshot.series.every((series) => series.points.length === 1)).toBe(true);
  }, 20_000);
});

describe('consumer rate pages', () => {
  const setup = () => {
    const db = openDatabase(':memory:');
    seed(db);
    return db;
  };

  it('links each home-screen rate to a page with source, labels, and a history chart when observations exist', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const home = await app.inject({ url: '/' });
    expect(home.body).toContain('See how this rate has changed');
    expect(home.body).toContain('/rates/mortgage/freddie-mac/US/30-year-fixed-rate-mortgage');

    const mortgage = mortgageQuotes(loadMortgageSnapshot()).find((quote) => quote.source === 'freddie-mac' && quote.term_months === 360)!;
    const fx = exchangeQuotes(loadFxSnapshot()).find((quote) => quote.base === 'USD' && quote.quote === 'JPY')!;
    const inflation = inflationQuotes(loadInflationSnapshot()).find((quote) => quote.country === 'US' && quote.source === 'oecd')!;
    const cost = costOfLivingQuotes(loadCostOfLivingSnapshot()).find((quote) => quote.country === 'JP' && quote.source === 'world-bank')!;

    const mortgagePage = await app.inject({ url: ratePath(mortgage) });
    expect(mortgagePage.statusCode).toBe(200);
    expect(mortgagePage.body).toContain('How this has changed');
    expect(mortgagePage.body).toContain('lender survey');
    expect(mortgagePage.body).toContain('not the federal funds rate');
    expect(mortgagePage.body).toContain('Freddie Mac');
    expect(mortgagePage.body).toContain('not personal financial advice');

    const fxPage = await app.inject({ url: ratePath(fx) });
    expect(fxPage.statusCode).toBe(200);
    expect(fxPage.body).toContain(`${fx.base} to ${fx.quote}`);
    expect(fxPage.body).toContain(fx.source_name);

    const ecbEuro = exchangeQuotes(loadFxSnapshot()).find((quote) => quote.source === 'ecb' && quote.base === 'EUR' && quote.quote === 'USD')!;
    const laterHistory = await app.inject({ url: ratePath(ecbEuro) });
    expect(laterHistory.statusCode).toBe(200);
    expect(laterHistory.body).toContain('The figure above is the stored current quote dated');
    expect(laterHistory.body).toContain('later official observations');

    const inflationPage = await app.inject({ url: ratePath(inflation) });
    expect(inflationPage.statusCode).toBe(200);
    expect(inflationPage.body).toContain('What this measures');
    expect(inflationPage.body).toContain('year over year');

    const costPage = await app.inject({ url: ratePath(cost) });
    expect(costPage.statusCode).toBe(200);
    expect(costPage.body).toContain('not a precise personal budget');
    expect(costPage.body).toContain(cost.period);
    expect(costPage.body).toContain('purchasing power');

    const missing = await app.inject({ url: '/rates/fx/ecb/EUR/ZZZ' });
    expect(missing.statusCode).toBe(404);
    expect(missing.body).toContain('does not invent a missing rate');
    await app.close();
  });

  it('loads the committed history snapshot and keeps ranking neutral', async () => {
    const snapshot = loadRateHistorySnapshot();
    expect(snapshot.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(snapshot.series.length).toBeGreaterThan(200);
    expect(snapshot.series.some((series) => series.points.length > 1)).toBe(true);
    const mortgage = mortgageQuotes(loadMortgageSnapshot()).find((quote) => quote.source === 'freddie-mac' && quote.term_months === 360)!;
    const series = findHistorySeries(snapshot, mortgage);
    expect(series?.points.length).toBeGreaterThan(1);
    expect(findQuoteForPath({
      fx: loadFxSnapshot(),
      mortgages: loadMortgageSnapshot(),
      inflation: loadInflationSnapshot(),
      costOfLiving: loadCostOfLivingSnapshot()
    }, 'mortgage', { source: 'freddie-mac', country: 'US', product: '30-year-fixed-rate-mortgage' })).toBeTruthy();
    expect(changeVersusPreviousObservation(series!.points, { observed_at: mortgage.observed_at, value: mortgage.rate })).toBeTruthy();
    const storedPoint = series!.points.find((point) => point.observed_at.slice(0, 10) === mortgage.observed_at.slice(0, 10))!;
    expect(changeVersusPreviousObservation([storedPoint], { observed_at: mortgage.observed_at, value: mortgage.rate })).toBeNull();

    const app = buildApp(setup(), { readOnly: true });
    const history = await app.inject({ url: '/v1/rate-history?kind=mortgage_rate&source=freddie-mac&country=US' });
    expect(history.statusCode).toBe(200);
    expect(history.json().ranking).toContain('No country, currency, or source is ranked');
    expect(history.json().series.length).toBeGreaterThan(0);
    const page = await app.inject({ url: ratePath(mortgage) });
    expect(page.body).toContain('<svg');
    expect(page.body).toContain('Recent official observations');
    await app.close();
  });
});
