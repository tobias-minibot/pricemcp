import { describe, expect, it } from 'vitest';
import { loadFxSnapshot } from '../src/fx-snapshot.js';
import {
  convertWithLatestStoredRates,
  currencyConvertPage,
  formatMoney,
  latestStoredQuotesForPair,
  parseConvertAmount,
  parseCurrencyCode
} from '../src/currency-convert.js';
import { exchangeQuotes, type ExchangeRateQuote, type RatesSnapshot } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';
import { countriesUsingCurrency } from '../src/rates-search.js';
import { knownCountries } from '../src/country-page.js';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { loadInflationSnapshot } from '../src/inflation-snapshot.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

const quote = (overrides: Partial<ExchangeRateQuote>): ExchangeRateQuote => ({
  kind: 'exchange_rate',
  source: 'ecb',
  source_name: 'European Central Bank',
  source_url: 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',
  attribution: 'Source: European Central Bank.',
  terms: 'ECB euro foreign exchange reference rates are published for information only.',
  collected_at: '2026-12-28T00:18:47.931Z',
  observed_at: '2026-12-24T00:00:00.000Z',
  base: 'EUR',
  quote: 'USD',
  rate: 1.0695,
  published_rate: 1.0695,
  published_unit: 1,
  ...overrides
});

describe('currency converter helpers', () => {
  it('parses a consumer amount and currency without inventing unusable values', () => {
    expect(parseConvertAmount('')).toMatchObject({ amount: 100, valid: true });
    expect(parseConvertAmount('250.5')).toMatchObject({ amount: 250.5, valid: true });
    expect(parseConvertAmount('1,250.50')).toMatchObject({ amount: 1250.5, valid: true });
    expect(parseConvertAmount('0').valid).toBe(false);
    expect(parseConvertAmount('-20').valid).toBe(false);
    expect(parseConvertAmount('lots').valid).toBe(false);
    expect(parseConvertAmount('1000000001').valid).toBe(false);
    expect(parseCurrencyCode('', 'USD', 'from')).toMatchObject({ code: 'USD', valid: true });
    expect(parseCurrencyCode('eur', 'USD', 'to')).toMatchObject({ code: 'EUR', valid: true });
    expect(parseCurrencyCode('US', 'USD', 'from').valid).toBe(false);
  });

  it('uses the latest stored quote for each source and inverts a published opposite pair', () => {
    const snapshot: RatesSnapshot = {
      generated_at: '2026-12-28T00:18:47.931Z',
      quotes: [
        quote({ observed_at: '2026-12-20T00:00:00.000Z', rate: 1.05, published_rate: 1.05 }),
        quote({ observed_at: '2026-12-24T00:00:00.000Z', rate: 1.0695, published_rate: 1.0695 }),
        quote({
          source: 'federal-reserve',
          source_name: 'Federal Reserve',
          source_url: 'https://www.federalreserve.gov/releases/h10/current/default.htm',
          observed_at: '2026-12-18T00:00:00.000Z',
          rate: 1.0693,
          published_rate: 1.0693
        })
      ]
    };
    const latest = latestStoredQuotesForPair(snapshot, 'USD', 'EUR');
    expect(latest.map((item) => item.source)).toEqual(['ecb', 'federal-reserve']);
    expect(latest[0]).toMatchObject({ observed_at: '2026-12-24T00:00:00.000Z', rate: 1.0695 });
    const results = convertWithLatestStoredRates(snapshot, 100, 'USD', 'EUR');
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ inverted: true, from: 'USD', to: 'EUR' });
    expect(results[0]!.converted).toBeCloseTo(100 / 1.0695, 10);
    expect(results[1]!.converted).toBeCloseTo(100 / 1.0693, 10);
    expect(convertWithLatestStoredRates(snapshot, 100, 'GBP', 'JPY')).toEqual([]);
  });
});

describe('currency converter consumer view', () => {
  it('converts an amount with the latest stored official rate and shows source and date', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const snapshot = loadFxSnapshot();
    const usdEur = latestStoredQuotesForPair(snapshot, 'USD', 'EUR');
    expect(usdEur.length).toBeGreaterThan(1);
    const page = await app.inject({ url: '/convert?amount=100&from=USD&to=EUR' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Convert money with a stored official rate.');
    expect(page.body).toContain('Amount to convert');
    expect(page.body).toContain('From currency');
    expect(page.body).toContain('To currency');
    expect(page.body).toContain(formatMoney(100, 'USD'));
    expect(page.body).toContain('Sources are listed without ranking one above another');
    expect(page.body).toContain('not a bank’s customer price');
    expect(page.body).toContain('not financial advice');
    expect(page.body).toContain('does not invent a cross rate');
    expect(page.body).not.toContain('Bloomberg');
    for (const stored of usdEur) {
      const converted = stored.base === 'USD' ? 100 * stored.rate : 100 / stored.rate;
      expect(page.body).toContain(formatMoney(converted, 'EUR'));
      expect(page.body).toContain(stored.source_name);
      expect(page.body).toContain(`data-source="${stored.source}"`);
      expect(page.body).toContain(new Date(stored.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    }
    const sourceOrder = [...page.body.matchAll(/data-source="([^"]+)"/g)].map((match) => match[1]);
    expect(sourceOrder).toEqual(usdEur.map((item) => item.source));
    await app.close();
  });

  it('uses a published direct quote, keeps same-currency amounts unchanged, and refuses missing pairs', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const snapshot = loadFxSnapshot();
    const gbpCad = exchangeQuotes(snapshot).find((item) => item.base === 'GBP' && item.quote === 'CAD');
    expect(gbpCad).toBeTruthy();
    const direct = await app.inject({ url: '/convert?amount=50&from=gbp&to=cad' });
    expect(direct.statusCode).toBe(200);
    expect(direct.body).toContain(formatMoney(50 * gbpCad!.rate, 'CAD'));
    expect(direct.body).toContain('This conversion uses the published GBP to CAD rate.');
    expect(direct.body).toContain(gbpCad!.source_name);
    expect(direct.body).toContain(gbpCad!.terms);

    const same = await app.inject({ url: '/convert?amount=25&from=JPY&to=JPY' });
    expect(same.body).toContain('No exchange rate is needed');
    expect(same.body).toContain(formatMoney(25, 'JPY'));

    const missing = await app.inject({ url: '/convert?amount=100&from=USD&to=TRY' });
    expect(missing.body).toContain('No stored official exchange rate covers USD to TRY');
    expect(missing.body).toContain('PriceMCP does not invent a cross rate or a missing quote');
    expect(missing.body).not.toContain('Latest stored rate from this source');

    const invalid = await app.inject({ url: '/convert?amount=nope&from=US&to=EURO' });
    expect(invalid.body).toContain('Enter an amount greater than zero');
    expect(invalid.body).toContain('Choose a 3-letter from currency code');
    expect(invalid.body).toContain('id="convert-error"');
    expect(invalid.body).not.toContain('Latest stored rate from this source');

    const empty = currencyConvertPage({ generated_at: '', quotes: [] }, { amount: '25', from: 'USD', to: 'EUR' });
    expect(empty).toContain('PriceMCP does not invent missing rates');
    await app.close();
  });

  it('links the rates home screen to the currency converter', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const home = await app.inject({ url: '/' });
    expect(home.body).toContain('href="/convert"');
    expect(home.body).toContain('Convert currency');
    const convert = await app.inject({ url: '/convert' });
    expect(convert.statusCode).toBe(200);
    expect(convert.body).toContain('href="/"');
    expect(convert.body).toContain('Swap currencies');
    await app.close();
  });

  it('links a conversion result to the countries that use each currency', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const snapshot = loadFxSnapshot();
    const catalog = knownCountries({
      fx: snapshot,
      mortgages: loadMortgageSnapshot(),
      inflation: loadInflationSnapshot(),
      costOfLiving: loadCostOfLivingSnapshot()
    });
    const usdCountries = countriesUsingCurrency('USD', catalog);
    const eurCountries = countriesUsingCurrency('EUR', catalog);
    const jpyCountries = countriesUsingCurrency('JPY', catalog);
    expect(usdCountries.map((country) => country.code)).toContain('US');
    expect(eurCountries.map((country) => country.code)).toEqual(expect.arrayContaining(['DE', 'FR', 'EA']));
    expect(jpyCountries.map((country) => country.code)).toEqual(['JP']);
    expect(usdCountries.map((country) => country.name)).toEqual([...usdCountries.map((country) => country.name)].sort((a, b) => a.localeCompare(b)));

    const usdEur = latestStoredQuotesForPair(snapshot, 'USD', 'EUR');
    expect(usdEur.length).toBeGreaterThan(0);
    const page = await app.inject({ url: '/convert?amount=100&from=USD&to=EUR' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Countries that use these currencies');
    expect(page.body).toContain('Open countries that use the US dollar');
    expect(page.body).toContain('Open countries that use the euro');
    expect(page.body).toContain('href="/country/US"');
    expect(page.body).toContain('href="/country/DE"');
    expect(page.body).toContain('href="/country/FR"');
    expect(page.body).toContain('without ranking one above another');
    expect(page.body).toContain('Each conversion above still shows the stored official rate, with its source and date.');
    expect(page.body).not.toContain('href="/country/JP"');
    expect(page.body).not.toContain('Bloomberg');
    for (const stored of usdEur) {
      expect(page.body).toContain(stored.source_name);
      expect(page.body).toContain(new Date(stored.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    }
    const usdNav = page.body.match(/aria-label="Countries that use the US dollar">([\s\S]*?)<\/nav>/);
    const eurNav = page.body.match(/aria-label="Countries that use the euro">([\s\S]*?)<\/nav>/);
    expect(usdNav?.[1]).toBeTruthy();
    expect(eurNav?.[1]).toBeTruthy();
    expect([...usdNav![1]!.matchAll(/href="\/country\/([^"]+)"/g)].map((match) => match[1])).toEqual(usdCountries.map((country) => country.code));
    expect([...eurNav![1]!.matchAll(/href="\/country\/([^"]+)"/g)].map((match) => match[1])).toEqual(eurCountries.map((country) => country.code));

    const japan = await app.inject({ url: '/convert?amount=50&from=USD&to=JPY' });
    expect(japan.body).toContain('href="/country/JP"');
    expect(japan.body).toContain('Open countries that use the Japanese yen');
    const japanPage = await app.inject({ url: '/country/JP' });
    expect(japanPage.statusCode).toBe(200);
    expect(japanPage.body).toContain('Japan');
    expect(japanPage.body).toContain('What one US dollar is worth here');

    const same = await app.inject({ url: '/convert?amount=25&from=JPY&to=JPY' });
    expect(same.body).toContain('No exchange rate is needed');
    expect(same.body).toContain('href="/country/JP"');
    expect(same.body).toContain('Countries that use the Japanese yen (JPY)');

    const missing = await app.inject({ url: '/convert?amount=100&from=USD&to=TRY' });
    expect(missing.body).toContain('No stored official exchange rate covers USD to TRY');
    expect(missing.body).toContain('PriceMCP does not invent a cross rate or a missing quote');
    expect(missing.body).not.toContain('Latest stored rate from this source');
    expect(missing.body).toContain('If this conversion has no stored official rate, PriceMCP does not invent one.');
    expect(missing.body).toContain('href="/country/US"');
    expect(missing.body).toContain('href="/country/TR"');

    const invalid = await app.inject({ url: '/convert?amount=nope&from=US&to=EURO' });
    expect(invalid.body).not.toContain('Countries that use these currencies');
    await app.close();
  });
});
