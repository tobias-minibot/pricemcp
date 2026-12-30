import { describe, expect, it } from 'vitest';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { loadFxSnapshot } from '../src/fx-snapshot.js';
import { loadInflationSnapshot } from '../src/inflation-snapshot.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import { storedMortgageQuotesForCountry } from '../src/compare.js';
import { countryListPage, countryListPath, countriesWithStoredMortgageRates, parseMortgageOnlyFilter } from '../src/country-list.js';
import { knownCountries, missingPublishedMortgageRateText } from '../src/country-page.js';
import { mortgageQuotes } from '../src/rates.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

const snapshots = () => ({
  fx: loadFxSnapshot(),
  mortgages: loadMortgageSnapshot(),
  inflation: loadInflationSnapshot(),
  costOfLiving: loadCostOfLivingSnapshot()
});

describe('country list helpers', () => {
  it('parses the stored-mortgage filter and builds a shareable country-list path', () => {
    expect(parseMortgageOnlyFilter('1')).toBe(true);
    expect(parseMortgageOnlyFilter('only')).toBe(true);
    expect(parseMortgageOnlyFilter('')).toBe(false);
    expect(parseMortgageOnlyFilter('no')).toBe(false);
    expect(countryListPath()).toBe('/countries');
    expect(countryListPath({ q: 'Japan' })).toBe('/countries?q=Japan');
    expect(countryListPath({ mortgage: '1' })).toBe('/countries?mortgage=1');
    expect(countryListPath({ q: 'yen', mortgage: '1' })).toBe('/countries?q=yen&mortgage=1');
  });
});

describe('country list consumer view', () => {
  it('lists countries and says plainly when no published mortgage rate is stored', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const catalog = knownCountries(data);
    const withMortgage = countriesWithStoredMortgageRates(data.mortgages);
    expect(catalog.some((country) => country.code === 'JP')).toBe(true);
    expect(withMortgage.has('JP')).toBe(false);
    expect(withMortgage.has('US')).toBe(true);
    expect(storedMortgageQuotesForCountry(data.mortgages, 'JP')).toEqual([]);

    const page = await app.inject({ url: '/countries', headers: { host: 'pricemcp.test' } });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Browse countries and their published mortgage rates.');
    expect(page.body).toContain('Show only countries with a stored published mortgage rate');
    expect(page.body).toContain('data-country="JP"');
    expect(page.body).toContain('data-country="US"');
    expect(page.body).toContain(missingPublishedMortgageRateText('Japan'));
    expect(page.body).toContain('href="/country/JP"');
    expect(page.body).toContain('See rates for Japan together');
    expect(page.body).toContain('A published mortgage rate is stored for United States.');
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    expect(page.body).toContain(usMortgage.product);
    expect(page.body).toContain(usMortgage.source_name);
    expect(page.body).toContain('lender survey');
    expect(page.body).toContain('not a central-bank policy rate');
    expect(page.body).toContain('without ranking one above another');
    expect(page.body).toContain('not personal financial advice');
    expect(page.body).toContain('Skip to content');
    expect(page.body).not.toContain('Bloomberg');
    expect(page.body).not.toMatch(/policy rate[^<]{0,40}\d+\.\d+%/i);
    await app.close();
  });

  it('lets someone show only countries that have a stored published mortgage rate', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const withMortgage = [...countriesWithStoredMortgageRates(data.mortgages)].sort();
    const page = await app.inject({ url: '/countries?mortgage=1' });

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('checked');
    expect(page.body).toContain('Showing only countries with a stored published mortgage rate');
    expect(page.body).toContain('data-country="US"');
    expect(page.body).toContain('data-country="DE"');
    expect(page.body).not.toContain('data-country="JP"');
    expect(page.body).not.toContain(missingPublishedMortgageRateText('Japan'));
    expect(page.body).not.toContain('href="/country/JP"');
    for (const code of withMortgage) {
      expect(page.body).toContain(`data-country="${code}"`);
    }
    expect(mortgageQuotes(data.mortgages).every((quote) => quote.kind === 'mortgage_rate')).toBe(true);
    await app.close();
  });

  it('keeps the missing-rate statement on a searched country that has no stored published mortgage rate', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const japan = await app.inject({ url: '/countries?q=Japan' });
    expect(japan.statusCode).toBe(200);
    expect(japan.body).toContain('data-country="JP"');
    expect(japan.body).toContain(missingPublishedMortgageRateText('Japan'));
    expect(japan.body).not.toContain('data-country="US"');
    expect(japan.body).not.toContain('Freddie Mac');

    const filteredJapan = await app.inject({ url: '/countries?q=Japan&mortgage=1' });
    expect(filteredJapan.statusCode).toBe(200);
    expect(filteredJapan.body).toContain('No countries with a stored published mortgage rate matched “Japan”');
    expect(filteredJapan.body).toContain('PriceMCP does not invent a missing rate');
    expect(filteredJapan.body).not.toContain('data-country="JP"');
    expect(filteredJapan.body).not.toContain('Freddie Mac');

    const missing = await app.inject({ url: '/countries?q=Narnia' });
    expect(missing.body).toContain('No countries matched “Narnia”');
    expect(missing.body).toContain('PriceMCP does not invent a missing rate');
    await app.close();
  });

  it('says on a country page that no published mortgage rate is stored instead of inventing one', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const japan = await app.inject({ url: '/country/JP' });
    expect(japan.statusCode).toBe(200);
    expect(japan.body).toContain(missingPublishedMortgageRateText('Japan'));
    expect(japan.body).toContain('No stored official mortgage rate is available for Japan');
    expect(japan.body).toContain('href="/countries"');
    expect(japan.body).not.toContain('Freddie Mac');
    expect(japan.body).not.toMatch(/Rate: \d+\.\d+%/);

    const argentina = await app.inject({ url: '/country/AR' });
    expect(argentina.body).toContain(missingPublishedMortgageRateText('Argentina'));
    expect(argentina.body).not.toContain('Freddie Mac');

    const unitedStates = await app.inject({ url: '/country/US' });
    expect(unitedStates.body).not.toContain(missingPublishedMortgageRateText('United States'));
    expect(unitedStates.body).toContain('30-year fixed-rate mortgage');
    await app.close();
  });

  it('links the rates home screen to the country list', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const home = await app.inject({ url: '/' });
    expect(home.body).toContain('href="/countries"');
    expect(home.body).toContain('Browse countries');
    const rendered = countryListPage(snapshots());
    expect(rendered).toContain('/countries');
    await app.close();
  });
});
