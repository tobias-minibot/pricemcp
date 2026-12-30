import { describe, expect, it } from 'vitest';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { loadFxSnapshot } from '../src/fx-snapshot.js';
import { loadInflationSnapshot } from '../src/inflation-snapshot.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import {
  compareCountryPath,
  compareFiguresPlainText,
  comparePage,
  compareSharePath,
  costDefinitionFlag,
  inflationDefinitionFlag,
  mortgageDefinitionFlag,
  parseCompareKind,
  storedCostQuotesForCountry,
  storedInflationQuotesForCountry,
  storedMortgageQuotesForCountry
} from '../src/compare.js';
import { convertWithLatestStoredRates } from '../src/currency-convert.js';
import { costOfLivingQuotes, inflationQuotes, mortgageQuotes, type CostOfLivingQuote, type InflationQuote, type MortgageRateQuote } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

const mortgage = (overrides: Partial<MortgageRateQuote>): MortgageRateQuote => ({
  kind: 'mortgage_rate',
  source: 'freddie-mac',
  source_name: 'Freddie Mac',
  source_url: 'https://www.freddiemac.com/pmms',
  attribution: 'Source: Freddie Mac.',
  terms: 'Freddie Mac Primary Mortgage Market Survey.',
  collected_at: '2026-12-28T02:06:19.414Z',
  observed_at: '2026-12-24T00:00:00.000Z',
  geography: 'US',
  country: 'US',
  country_name: 'United States',
  product: '30-year fixed-rate mortgage',
  loan_type: 'Prime conventional conforming home purchase, 80% loan-to-value',
  rate: 7.21,
  rate_unit: 'percent',
  rate_type: 'fixed',
  measure: 'Freddie Mac Primary Mortgage Market Survey national average of lender rates on 30-year fixed-rate mortgages.',
  figure_kind: 'lender_survey',
  term_months: 360,
  ...overrides
});

describe('compare helpers', () => {
  it('parses the comparison kind and flags unlike mortgage definitions', () => {
    expect(parseCompareKind('')).toBe('mortgages');
    expect(parseCompareKind('currencies')).toBe('currencies');
    expect(parseCompareKind('fx')).toBe('currencies');
    expect(parseCompareKind('cost-of-living')).toBe('cost');

    const us = mortgage({});
    const canada = mortgage({
      source: 'bank-of-canada',
      source_name: 'Bank of Canada',
      country: 'CA',
      country_name: 'Canada',
      product: 'Posted 5-year conventional mortgage',
      loan_type: 'Conventional mortgage posted by the major chartered banks',
      figure_kind: 'posted_rate',
      rate: 6.19,
      term_months: 60
    });
    const germany = mortgage({
      source: 'ecb',
      source_name: 'European Central Bank',
      country: 'DE',
      country_name: 'Germany',
      product: 'New housing loans, all fixation periods',
      loan_type: 'House purchase, new business',
      figure_kind: 'national_average',
      rate_type: 'mixed',
      rate: 3.7
    });
    const france = mortgage({
      ...germany,
      country: 'FR',
      country_name: 'France',
      rate: 3.4
    });

    const unlike = mortgageDefinitionFlag([
      { name: 'United States', quotes: [us] },
      { name: 'Canada', quotes: [canada] }
    ]);
    expect(unlike.differs).toBe(true);
    expect(unlike.title).toContain('not the same kind of figure');
    expect(unlike.summaries.join(' ')).toContain('lender survey');
    expect(unlike.summaries.join(' ')).toContain('posted rate');

    const similar = mortgageDefinitionFlag([
      { name: 'Germany', quotes: [germany] },
      { name: 'France', quotes: [france] }
    ]);
    expect(similar.differs).toBe(false);
    expect(similar.title).toContain('same kind of mortgage figures');
  });

  it('flags inflation and cost-of-living comparisons when the measure or year differs', () => {
    const usInflation: InflationQuote = {
      kind: 'inflation',
      source: 'oecd',
      source_name: 'OECD',
      source_url: 'https://data.oecd.org',
      attribution: 'Source: OECD.',
      terms: 'OECD CPI.',
      collected_at: '2026-12-28T04:11:55.367Z',
      observed_at: '2026-11-30T00:00:00.000Z',
      published_at: '2026-12-16T00:00:00.000Z',
      geography: 'US',
      country: 'US',
      country_name: 'United States',
      index: 'CPI all-items',
      measure: 'Headline national CPI inflation, year over year: the all-items consumer price index in this month compared with the same month a year earlier.',
      period: '2026-11',
      value: 3.6,
      unit: 'percent'
    };
    const germanyInflation: InflationQuote = {
      ...usInflation,
      country: 'DE',
      country_name: 'Germany',
      index: 'HICP all-items',
      measure: 'Headline HICP inflation, annual rate of change: the all-items Harmonised Index of Consumer Prices in this month compared with the same month a year earlier.',
      value: 2.7
    };
    const inflationFlag = inflationDefinitionFlag([
      { name: 'United States', quotes: [usInflation] },
      { name: 'Germany', quotes: [germanyInflation] }
    ]);
    expect(inflationFlag.differs).toBe(true);
    expect(inflationFlag.title).toContain('do not all measure the same thing');

    const usCost: CostOfLivingQuote = {
      kind: 'cost_of_living',
      source: 'world-bank',
      source_name: 'World Bank',
      source_url: 'https://data.worldbank.org/indicator/PA.NUS.PRVT.PLI?locations=US',
      attribution: 'Source: World Bank.',
      terms: 'World Bank price level indexes.',
      collected_at: '2026-12-28T06:08:04.604Z',
      observed_at: '2025-12-31T00:00:00.000Z',
      published_at: '2026-12-16T00:00:00.000Z',
      geography: 'US',
      country: 'US',
      country_name: 'United States',
      measure: 'Purchasing power parity price level for household consumption, 2025: World Bank price level index.',
      period: '2025',
      price_level_index: 100,
      published_price_level_index: 100,
      published_base: 'United States = 100',
      usd_purchasing_power: 1,
      value: 1,
      unit: 'usd_purchasing_power',
      reference_currency: 'USD'
    };
    const otherCost: CostOfLivingQuote = {
      ...usCost,
      country: 'AD',
      country_name: 'Andorra',
      measure: 'Purchasing power parity price level for GDP, 2024: World Bank GDP price level index.',
      period: '2024',
      usd_purchasing_power: 1.44,
      value: 1.44
    };
    const costFlag = costDefinitionFlag([
      { name: 'United States', quotes: [usCost] },
      { name: 'Andorra', quotes: [otherCost] }
    ]);
    expect(costFlag.differs).toBe(true);
    expect(costFlag.detail).toContain('not a precise personal budget');

    const mixedUs: CostOfLivingQuote = {
      ...usCost,
      source: 'oecd',
      source_name: 'OECD',
      measure: 'Purchasing power parity price level for actual individual consumption, 2024: OECD comparative price level.',
      period: '2024'
    };
    const mixedJapan: CostOfLivingQuote = {
      ...mixedUs,
      country: 'JP',
      country_name: 'Japan',
      usd_purchasing_power: 1.61,
      value: 1.61
    };
    const mixedFlag = costDefinitionFlag([
      { name: 'United States', quotes: [usCost, mixedUs] },
      { name: 'Japan', quotes: [{ ...usCost, country: 'JP', country_name: 'Japan', usd_purchasing_power: 1.45, value: 1.45 }, mixedJapan] }
    ]);
    expect(mixedFlag.differs).toBe(true);
    expect(mixedFlag.title).toContain('do not all use the same measure or year');
  });
});

describe('compare consumer view', () => {
  it('puts several countries’ mortgage rates side by side and flags unlike definitions', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const page = await app.inject({ url: '/compare?kind=mortgages&c1=US&c2=GB&c3=CA' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Compare mortgage rates across countries.');
    expect(page.body).toContain('United States');
    expect(page.body).toContain('United Kingdom');
    expect(page.body).toContain('Canada');
    expect(page.body).toContain('30-year fixed-rate mortgage');
    expect(page.body).toContain('Posted 5-year conventional mortgage');
    expect(page.body).toContain('lender survey');
    expect(page.body).toContain('posted rate');
    expect(page.body).toContain('These mortgage rates are not the same kind of figure.');
    expect(page.body).toContain('not a central-bank policy rate');
    expect(page.body).toContain('Freddie Mac');
    expect(page.body).toContain('Bank of Canada');
    expect(page.body).toContain('not personal financial advice');
    expect(page.body).not.toContain('Bloomberg');
    const us = storedMortgageQuotesForCountry(loadMortgageSnapshot(), 'US');
    expect(us.length).toBeGreaterThan(0);
    expect(page.body).toContain(us[0]!.source_name);
    expect(page.body).toContain(new Date(us[0]!.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    const order = [...page.body.matchAll(/<article class="compare-card" data-code="([^"]+)"/g)].map((match) => match[1]);
    expect(order).toEqual(['US', 'GB', 'CA']);
    await app.close();
  });

  it('compares inflation, cost of living, and currencies without inventing missing figures', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const inflation = await app.inject({ url: '/compare?kind=inflation&countries=US,JP,DE' });
    expect(inflation.statusCode).toBe(200);
    expect(inflation.body).toContain('Compare inflation across countries.');
    expect(inflation.body).toContain('What this measures');
    expect(inflation.body).toContain('year over year');
    expect(inflation.body).toContain('Japan');
    expect(inflation.body).toContain('Germany');
    const usInflation = storedInflationQuotesForCountry(loadInflationSnapshot(), 'US')[0]!;
    expect(inflation.body).toContain(usInflation.measure);
    expect(inflation.body).toContain(usInflation.source_name);

    const cost = await app.inject({ url: '/compare?kind=cost&c1=US&c2=JP&c3=AD' });
    expect(cost.statusCode).toBe(200);
    expect(cost.body).toContain('Compare cost of living across countries.');
    expect(cost.body).toContain('What 1 US dollar is worth here');
    expect(cost.body).toContain('not a precise personal budget');
    expect(cost.body).toContain('These cost-of-living figures do not all use the same measure or year.');
    expect(cost.body).not.toContain('does not treat unlike mortgage products');
    const japanCost = storedCostQuotesForCountry(loadCostOfLivingSnapshot(), 'JP')[0]!;
    expect(cost.body).toContain(japanCost.measure);
    expect(cost.body).toContain(japanCost.period);

    const fx = await app.inject({ url: '/compare?kind=currencies&base=USD&currencies=EUR,JPY,GBP' });
    expect(fx.statusCode).toBe(200);
    expect(fx.body).toContain('Compare currencies side by side.');
    expect(fx.body).toContain('1 USD =');
    expect(fx.body).toContain('JPY — Japanese yen');
    expect(fx.body).toContain('GBP — British pound');
    expect(fx.body).toContain('not a bank’s customer price');
    const eur = convertWithLatestStoredRates(loadFxSnapshot(), 1, 'USD', 'EUR');
    expect(eur.length).toBeGreaterThan(0);
    expect(fx.body).toContain(eur[0]!.quote.source_name);

    const missingCountry = await app.inject({ url: '/compare?kind=mortgages&c1=US&c2=JP' });
    expect(missingCountry.body).toContain('No stored official mortgage rate is available for Japan');
    expect(missingCountry.body).toContain('PriceMCP does not invent missing rates');
    expect(missingCountry.body).toContain('data-code="JP"');

    const missingPair = await app.inject({ url: '/compare?kind=currencies&base=USD&c1=EUR&c2=TRY' });
    expect(missingPair.body).toContain('No stored official exchange rate covers USD to TRY');
    expect(missingPair.body).toContain('does not invent a cross rate');

    const invalid = await app.inject({ url: '/compare?kind=mortgages&c1=Narnia&c2=US' });
    expect(invalid.body).toContain('is not a country code PriceMCP can compare');
    expect(invalid.body).toContain('id="compare-error"');

    const empty = comparePage({
      fx: { generated_at: '', quotes: [] },
      mortgages: { generated_at: '', quotes: [] },
      inflation: { generated_at: '', quotes: [] },
      costOfLiving: { generated_at: '', quotes: [] }
    }, { kind: 'mortgages', c1: 'US', c2: 'GB' });
    expect(empty).toContain('PriceMCP does not invent missing rates');
    await app.close();
  });

  it('links the rates home screen to the comparison view', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const home = await app.inject({ url: '/' });
    expect(home.body).toContain('href="/compare"');
    expect(home.body).toContain('Compare countries');
    const compare = await app.inject({ url: '/compare' });
    expect(compare.statusCode).toBe(200);
    expect(compare.body).toContain('href="/"');
    expect(compare.body).toContain('United States');
    expect(compare.body).toContain('Canada');
    const listed = mortgageQuotes(loadMortgageSnapshot()).map((quote) => quote.country);
    expect(listed).toContain('US');
    expect(inflationQuotes(loadInflationSnapshot()).some((quote) => quote.country === 'JP')).toBe(true);
    expect(costOfLivingQuotes(loadCostOfLivingSnapshot()).some((quote) => quote.country === 'JP')).toBe(true);
    await app.close();
  });

  it('lets people copy or share a link to the comparison they built', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const mortgagePath = compareSharePath('mortgages', ['US', 'GB', 'CA']);
    expect(mortgagePath).toBe('/compare?kind=mortgages&c1=US&c2=GB&c3=CA');

    const built = await app.inject({ url: '/compare?kind=mortgages&c1=US&c2=GB&c3=CA', headers: { host: 'pricemcp.test' } });
    expect(built.statusCode).toBe(200);
    expect(built.body).toContain('Share this comparison');
    expect(built.body).toContain('Copy link');
    expect(built.body).toContain(`data-share-url="${mortgagePath.replace(/&/g, '&amp;')}"`);
    expect(built.body).toContain(`rel="canonical" href="http://pricemcp.test${mortgagePath.replace(/&/g, '&amp;')}"`);
    expect(built.body).toContain('Each figure still shows its source, date, and what it measures.');
    expect(built.body).toContain('United States');
    expect(built.body).toContain('United Kingdom');
    expect(built.body).toContain('Canada');

    const sharedMortgage = await app.inject({ url: mortgagePath });
    expect(sharedMortgage.statusCode).toBe(200);
    expect(sharedMortgage.body).toContain('Compare mortgage rates across countries.');
    expect([...sharedMortgage.body.matchAll(/<article class="compare-card" data-code="([^"]+)"/g)].map((match) => match[1])).toEqual(['US', 'GB', 'CA']);
    const usMortgage = storedMortgageQuotesForCountry(loadMortgageSnapshot(), 'US')[0]!;
    expect(sharedMortgage.body).toContain(usMortgage.source_name);
    expect(sharedMortgage.body).toContain(usMortgage.measure);
    expect(sharedMortgage.body).toContain(new Date(usMortgage.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    expect(sharedMortgage.body).toContain('lender survey');
    expect(sharedMortgage.body).toContain('not a central-bank policy rate');

    const fromList = await app.inject({ url: '/compare?kind=inflation&countries=US,JP,DE' });
    const inflationPath = compareSharePath('inflation', ['US', 'JP', 'DE']);
    expect(fromList.body).toContain(`data-share-url="${inflationPath.replace(/&/g, '&amp;')}"`);
    const sharedInflation = await app.inject({ url: inflationPath });
    expect([...sharedInflation.body.matchAll(/<article class="compare-card" data-code="([^"]+)"/g)].map((match) => match[1])).toEqual(['US', 'JP', 'DE']);
    const usInflation = storedInflationQuotesForCountry(loadInflationSnapshot(), 'US')[0]!;
    expect(sharedInflation.body).toContain(usInflation.measure);
    expect(sharedInflation.body).toContain('year over year');
    expect(sharedInflation.body).toContain(usInflation.source_name);

    const costPath = compareSharePath('cost', ['US', 'JP']);
    const builtCost = await app.inject({ url: '/compare?kind=cost&c1=US&c2=JP' });
    expect(builtCost.body).toContain(`data-share-url="${costPath.replace(/&/g, '&amp;')}"`);
    const sharedCost = await app.inject({ url: costPath });
    expect(sharedCost.body).toContain('What 1 US dollar is worth here');
    expect(sharedCost.body).toContain('not a precise personal budget');
    const japanCost = storedCostQuotesForCountry(loadCostOfLivingSnapshot(), 'JP')[0]!;
    expect(sharedCost.body).toContain(japanCost.measure);
    expect(sharedCost.body).toContain(japanCost.period);
    expect(sharedCost.body).toContain(japanCost.source_name);

    const fxPath = compareSharePath('currencies', ['EUR', 'JPY', 'GBP'], 'USD');
    expect(fxPath).toBe('/compare?kind=currencies&base=USD&c1=EUR&c2=JPY&c3=GBP');
    const builtFx = await app.inject({ url: '/compare?kind=currencies&base=USD&currencies=EUR,JPY,GBP' });
    expect(builtFx.body).toContain(`data-share-url="${fxPath.replace(/&/g, '&amp;')}"`);
    const sharedFx = await app.inject({ url: fxPath });
    expect(sharedFx.body).toContain('Compare currencies side by side.');
    expect(sharedFx.body).toContain('1 USD =');
    expect([...sharedFx.body.matchAll(/<article class="compare-card" data-code="([^"]+)"/g)].map((match) => match[1])).toEqual(['EUR', 'JPY', 'GBP']);
    const eur = convertWithLatestStoredRates(loadFxSnapshot(), 1, 'USD', 'EUR');
    expect(eur.length).toBeGreaterThan(0);
    expect(sharedFx.body).toContain(eur[0]!.quote.source_name);
    expect(sharedFx.body).toContain(new Date(eur[0]!.quote.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));

    const defaults = await app.inject({ url: '/compare' });
    expect(defaults.body).toContain(`data-share-url="${mortgagePath.replace(/&/g, '&amp;')}"`);

    const withoutContext = comparePage({
      fx: loadFxSnapshot(),
      mortgages: loadMortgageSnapshot(),
      inflation: loadInflationSnapshot(),
      costOfLiving: loadCostOfLivingSnapshot()
    }, { kind: 'mortgages', c1: 'US', c2: 'JP' });
    expect(withoutContext).toContain(`data-share-url="${compareSharePath('mortgages', ['US', 'JP']).replace(/&/g, '&amp;')}"`);
    expect(withoutContext).toContain('No stored official mortgage rate is available for Japan');
    expect(withoutContext).toContain('PriceMCP does not invent missing rates');
    await app.close();
  });

  it('links each compared country to its own page with the figures shown together', async () => {
    const app = buildApp(setup(), { readOnly: true });
    expect(compareCountryPath('us')).toBe('/country/US');

    const mortgages = await app.inject({ url: '/compare?kind=mortgages&c1=US&c2=GB&c3=CA' });
    expect(mortgages.statusCode).toBe(200);
    expect(mortgages.body).toContain('href="/country/US"');
    expect(mortgages.body).toContain('href="/country/GB"');
    expect(mortgages.body).toContain('href="/country/CA"');
    expect(mortgages.body).toContain('See rates for United States together');
    expect(mortgages.body).toContain('See rates for United Kingdom together');
    expect(mortgages.body).toContain('See rates for Canada together');
    expect(mortgages.body).toContain('Open a country name to see that country’s mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power.');
    const usMortgage = storedMortgageQuotesForCountry(loadMortgageSnapshot(), 'US')[0]!;
    expect(mortgages.body).toContain(usMortgage.source_name);
    expect(mortgages.body).toContain(usMortgage.measure);
    expect(mortgages.body).toContain(new Date(usMortgage.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    expect(mortgages.body).toContain('lender survey');
    expect(mortgages.body).toContain('not a central-bank policy rate');

    const usPage = await app.inject({ url: '/country/US' });
    expect(usPage.statusCode).toBe(200);
    expect(usPage.body).toContain('Mortgage rates');
    expect(usPage.body).toContain('Exchange rate against the US dollar');
    expect(usPage.body).toContain('Inflation');
    expect(usPage.body).toContain('Cost of living');
    expect(usPage.body).toContain('What one US dollar is worth here');
    expect(usPage.body).toContain(usMortgage.source_name);
    expect(usPage.body).toContain(usMortgage.measure);
    expect(usPage.body).toContain('year over year');
    expect(usPage.body).toContain('not a precise personal budget');
    const usInflation = storedInflationQuotesForCountry(loadInflationSnapshot(), 'US')[0]!;
    expect(usPage.body).toContain(usInflation.measure);
    expect(usPage.body).toContain(usInflation.source_name);
    const usCost = storedCostQuotesForCountry(loadCostOfLivingSnapshot(), 'US')[0]!;
    expect(usPage.body).toContain(usCost.measure);
    expect(usPage.body).toContain(`year ${usCost.period}`);
    expect(usPage.body).toContain(usCost.source_name);

    const inflation = await app.inject({ url: '/compare?kind=inflation&c1=US&c2=JP&c3=DE' });
    expect(inflation.body).toContain('href="/country/JP"');
    expect(inflation.body).toContain('See rates for Japan together');
    expect(inflation.body).toContain(usInflation.measure);
    expect(inflation.body).toContain('year over year');
    const japanPage = await app.inject({ url: '/country/JP' });
    expect(japanPage.statusCode).toBe(200);
    expect(japanPage.body).toContain('Japan');
    expect(japanPage.body).toContain('USD → JPY');
    expect(japanPage.body).toContain('What one US dollar is worth here');
    const japanInflation = storedInflationQuotesForCountry(loadInflationSnapshot(), 'JP')[0]!;
    expect(japanPage.body).toContain(japanInflation.measure);
    expect(japanPage.body).toContain(japanInflation.source_name);
    expect(japanPage.body).toContain(new Date(japanInflation.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));

    const cost = await app.inject({ url: '/compare?kind=cost&c1=US&c2=JP' });
    expect(cost.body).toContain('href="/country/US"');
    expect(cost.body).toContain('href="/country/JP"');
    expect(cost.body).toContain('See rates for Japan together');
    expect(cost.body).toContain('not a precise personal budget');
    const japanCost = storedCostQuotesForCountry(loadCostOfLivingSnapshot(), 'JP')[0]!;
    expect(cost.body).toContain(japanCost.measure);
    expect(cost.body).toContain(japanCost.period);
    expect(cost.body).toContain(japanCost.source_name);

    const missingMortgage = await app.inject({ url: '/compare?kind=mortgages&c1=US&c2=JP' });
    expect(missingMortgage.body).toContain('No stored official mortgage rate is available for Japan');
    expect(missingMortgage.body).toContain('PriceMCP does not invent missing rates');
    expect(missingMortgage.body).toContain('href="/country/JP"');
    expect(missingMortgage.body).toContain('See rates for Japan together');

    const shared = await app.inject({ url: compareSharePath('mortgages', ['US', 'GB', 'CA']) });
    expect(shared.body).toContain('href="/country/US"');
    expect(shared.body).toContain('href="/country/GB"');
    expect(shared.body).toContain('href="/country/CA"');
    expect(shared.body).toContain(usMortgage.source_name);
    expect(shared.body).toContain(usMortgage.measure);

    const currencies = await app.inject({ url: '/compare?kind=currencies&base=USD&c1=EUR&c2=JPY' });
    expect(currencies.body).toContain('Compare currencies side by side.');
    expect(currencies.body).not.toContain('See rates for Euro together');
    expect(currencies.body).not.toContain('See rates for Japanese yen together');
    expect(currencies.body).not.toContain('href="/country/');
    await app.close();
  });

  it('lets people copy a country comparison as plain text, including source, date, and what each figure measures', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = {
      fx: loadFxSnapshot(),
      mortgages: loadMortgageSnapshot(),
      inflation: loadInflationSnapshot(),
      costOfLiving: loadCostOfLivingSnapshot()
    };
    const unescape = (value: string) => value
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const copiedText = (html: string) => {
      const match = html.match(/<textarea[^>]*id="compare-figures-text"[^>]*>([\s\S]*?)<\/textarea>/);
      return match ? unescape(match[1]!) : '';
    };

    const mortgageQuery = { kind: 'mortgages', c1: 'US', c2: 'GB', c3: 'CA' };
    const mortgageText = compareFiguresPlainText(data, mortgageQuery);
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    const gbMortgage = storedMortgageQuotesForCountry(data.mortgages, 'GB')[0]!;
    const caMortgage = storedMortgageQuotesForCountry(data.mortgages, 'CA')[0]!;
    expect(mortgageText).toContain('Compare mortgage rates for United States, United Kingdom, and Canada');
    expect(mortgageText).toContain(usMortgage.product);
    expect(mortgageText).toContain(usMortgage.measure);
    expect(mortgageText).toContain('lender survey');
    expect(mortgageText).toContain('fixed');
    expect(mortgageText).toContain('not a central-bank policy rate');
    expect(mortgageText).toContain(`Source: ${usMortgage.source_name}`);
    expect(mortgageText).toContain(`Date: ${new Date(usMortgage.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`);
    expect(mortgageText).toContain(`Source: ${gbMortgage.source_name}`);
    expect(mortgageText).toContain(gbMortgage.measure);
    expect(mortgageText).toContain(`Source: ${caMortgage.source_name}`);
    expect(mortgageText).toContain('posted rate');
    expect(mortgageText).toContain('These mortgage rates are not the same kind of figure.');
    expect(mortgageText).toContain('not personal financial advice');
    expect(mortgageText).not.toContain('Bloomberg');
    const mortgageOrder = ['United States', 'United Kingdom', 'Canada'].map((name) => mortgageText.indexOf(`\n${name}\n`));
    expect(mortgageOrder[0]).toBeGreaterThan(-1);
    expect(mortgageOrder[1]).toBeGreaterThan(mortgageOrder[0]!);
    expect(mortgageOrder[2]).toBeGreaterThan(mortgageOrder[1]!);

    const mortgagePage = await app.inject({ url: '/compare?kind=mortgages&c1=US&c2=GB&c3=CA' });
    expect(mortgagePage.statusCode).toBe(200);
    expect(mortgagePage.body).toContain('Copy these figures');
    expect(mortgagePage.body).toContain('Copy figures');
    expect(mortgagePage.body).toContain('href="#copy-figures"');
    expect(mortgagePage.body).toContain('id="compare-figures-text"');
    expect(mortgagePage.body).toContain('aria-live="polite"');
    expect(mortgagePage.body).toContain('data-copy-figures-button');
    expect(copiedText(mortgagePage.body)).toBe(mortgageText);
    expect(mortgagePage.body).toContain(usMortgage.source_name);
    expect(mortgagePage.body).toContain(usMortgage.measure);

    const missingQuery = { kind: 'mortgages', c1: 'US', c2: 'JP' };
    const missingText = compareFiguresPlainText(data, missingQuery);
    expect(missingText).toContain(usMortgage.measure);
    expect(missingText).toContain(`Source: ${usMortgage.source_name}`);
    expect(missingText).toContain('No stored official mortgage rate is available for Japan');
    expect(missingText).toContain('PriceMCP does not invent missing rates');
    const japanBlock = missingText.slice(missingText.lastIndexOf('\nJapan\n'));
    expect(japanBlock).toContain('No stored official mortgage rate is available for Japan');
    expect(japanBlock).not.toMatch(/Rate: \d+\.\d+%/);
    const missingPage = await app.inject({ url: '/compare?kind=mortgages&c1=US&c2=JP' });
    expect(copiedText(missingPage.body)).toBe(missingText);
    expect(missingPage.body).toContain('No stored official mortgage rate is available for Japan');

    const inflationQuery = { kind: 'inflation', c1: 'US', c2: 'JP', c3: 'DE' };
    const inflationText = compareFiguresPlainText(data, inflationQuery);
    const usInflation = storedInflationQuotesForCountry(data.inflation, 'US')[0]!;
    const japanInflation = storedInflationQuotesForCountry(data.inflation, 'JP')[0]!;
    expect(inflationText).toContain(usInflation.measure);
    expect(inflationText).toContain('year over year');
    expect(inflationText).toContain(`Source: ${usInflation.source_name}`);
    expect(inflationText).toContain(`Date: ${new Date(usInflation.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`);
    expect(inflationText).toContain(japanInflation.measure);
    expect(inflationText).toContain(`Source: ${japanInflation.source_name}`);
    const inflationPage = await app.inject({ url: '/compare?kind=inflation&c1=US&c2=JP&c3=DE' });
    expect(copiedText(inflationPage.body)).toBe(inflationText);

    const costQuery = { kind: 'cost', c1: 'US', c2: 'JP' };
    const costText = compareFiguresPlainText(data, costQuery);
    const usCost = storedCostQuotesForCountry(data.costOfLiving, 'US')[0]!;
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(costText).toContain('What 1 US dollar is worth here');
    expect(costText).toContain(usCost.measure);
    expect(costText).toContain(`Year: ${usCost.period}`);
    expect(costText).toContain(`Source: ${usCost.source_name}`);
    expect(costText).toContain(japanCost.measure);
    expect(costText).toContain(`Year: ${japanCost.period}`);
    expect(costText).toContain(`Source: ${japanCost.source_name}`);
    expect(costText).toContain('not a precise personal budget');
    const costPage = await app.inject({ url: '/compare?kind=cost&c1=US&c2=JP' });
    expect(copiedText(costPage.body)).toBe(costText);

    const fxQuery = { kind: 'currencies', base: 'USD', c1: 'EUR', c2: 'JPY' };
    const fxText = compareFiguresPlainText(data, fxQuery);
    const eur = convertWithLatestStoredRates(data.fx, 1, 'USD', 'EUR');
    expect(eur.length).toBeGreaterThan(0);
    expect(fxText).toContain('1 USD =');
    expect(fxText).toContain(`Source: ${eur[0]!.quote.source_name}`);
    expect(fxText).toContain(`Date: ${new Date(eur[0]!.quote.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`);
    expect(fxText).toContain('quoted conversion, not a bank’s customer price');
    expect(fxText).toContain('not purchasing power');
    const fxPage = await app.inject({ url: '/compare?kind=currencies&base=USD&c1=EUR&c2=JPY' });
    expect(copiedText(fxPage.body)).toBe(fxText);

    const missingPairText = compareFiguresPlainText(data, { kind: 'currencies', base: 'USD', c1: 'EUR', c2: 'TRY' });
    expect(missingPairText).toContain('No stored official exchange rate covers USD to TRY');
    expect(missingPairText).toContain('does not invent a cross rate');
    expect(missingPairText).not.toContain('USD → TRY');
    const missingPairPage = await app.inject({ url: '/compare?kind=currencies&base=USD&c1=EUR&c2=TRY' });
    expect(copiedText(missingPairPage.body)).toBe(missingPairText);

    const emptyText = compareFiguresPlainText({
      fx: { generated_at: '', quotes: [] },
      mortgages: { generated_at: '', quotes: [] },
      inflation: { generated_at: '', quotes: [] },
      costOfLiving: { generated_at: '', quotes: [] }
    }, { kind: 'mortgages', c1: 'US', c2: 'GB' });
    expect(emptyText).toContain('PriceMCP does not invent missing rates');
    expect(emptyText).not.toMatch(/Rate: \d+\.\d+%/);

    const shared = await app.inject({ url: compareSharePath('mortgages', ['US', 'GB', 'CA']) });
    expect(copiedText(shared.body)).toBe(mortgageText);
    await app.close();
  });
});
